import { describe, expect, it } from "vitest";
import { classifyEntity, looksLikePersonalNames, parseIssueIds, parsePublicationDate, splitList } from "../../src/importer/parse";
import { colName, decodeAddress } from "../../src/importer/read";
import { neutralise, toCsv } from "../../src/lib/csv";
import { renderMarkdown, safeUrl } from "../../src/lib/markdown";
import { verifyPassword, hashPassword, passwordPolicyError } from "../../src/lib/passwords";

const CANON = Array.from({ length: 22 }, (_, i) => String(i + 1).padStart(2, "0"));

describe("issue ID parsing", () => {
  it("expands an en-dash range into the canonical set", () => {
    expect(parseIssueIds("01–22", CANON).ids).toEqual(CANON);
  });
  it("keeps leading zeros and rejects unknown IDs instead of guessing", () => {
    const r = parseIssueIds("01, 05,7,23", CANON);
    expect(r.ids).toEqual(["01", "05"]);
    expect(r.unknown).toEqual(["7", "23"]);
  });
  it("refuses ranges whose endpoints are not canonical", () => {
    expect(parseIssueIds("01-30", CANON).unknown).toEqual(["01-30"]);
  });
  it("splits list cells on commas and semicolons", () => {
    expect(splitList("R01, R05;R14 ,")).toEqual(["R01", "R05", "R14"]);
  });
});

describe("dates", () => {
  it.each([
    ["13 Jun 2024", "2024-06-13", "day"],
    ["Oct 2026", "2026-10-01", "month"],
    ["2026 edition", "2026-01-01", "year"],
    ["22 Sep 2026 update shown", null, "unknown"],
    ["Publication date to confirm", null, "unknown"],
    ["31 Feb 2026", null, "unknown"],
  ])("%s", (raw, date, precision) => {
    expect(parsePublicationDate(raw)).toEqual({ date, precision });
  });
});

describe("entity classification and personal data", () => {
  it("treats multi-name rows as groups, cohorts by category, everything else unreviewed", () => {
    expect(classifyEntity("SLB / Baker Hughes", "Service companies")).toBe("group");
    expect(classifyEntity("UNEP/IMEO", "International institution")).toBe("unreviewed");
    expect(classifyEntity("Importers / traders", "Industry cohort")).toBe("cohort");
  });
  it("flags apparent personal names", () => {
    expect(looksLikePersonalNames("methodology; Jane Doe and John Roe")).toBe(true);
    expect(looksLikePersonalNames("Supply chains, regulation, methodology")).toBe(false);
  });
});

describe("xlsx addressing", () => {
  it("decodes and encodes column letters", () => {
    expect(decodeAddress("AB12")).toEqual({ col: 28, row: 12 });
    expect(colName(28)).toBe("AB");
  });
});

describe("export safety", () => {
  it("neutralises spreadsheet formula injection", () => {
    for (const s of ["=HYPERLINK(\"x\")", "+1", "-2", "@SUM(A1)", "\tcmd"]) expect(neutralise(s).startsWith("'")).toBe(true);
    expect(neutralise("01")).toBe("01");
  });
  it("keeps leading-zero codes as text in CSV", () => {
    const csv = toCsv(["Issue ID"], [["01"], ["01.02"]]);
    expect(csv).toContain("\r\n01\r\n01.02\r\n");
  });
});

describe("rendering safety", () => {
  it("strips scripts and javascript: links from narrative", () => {
    const html = renderMarkdown("Hello <script>alert(1)</script> [x](javascript:alert(1)) **b**");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("javascript:");
    expect(html).toContain("<strong>b</strong>");
  });
  it("only renders http(s) URLs as links", () => {
    expect(safeUrl("https://eur-lex.europa.eu/x")).toBe("https://eur-lex.europa.eu/x");
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("Internal/source attachment – not distributed")).toBeNull();
  });
});

describe("passwords", () => {
  it("hashes with scrypt and verifies", () => {
    const h = hashPassword("correct horse battery");
    expect(h.startsWith("scrypt$")).toBe(true);
    expect(verifyPassword("correct horse battery", h)).toBe(true);
    expect(verifyPassword("wrong", h)).toBe(false);
    expect(verifyPassword("x", null)).toBe(false);
    expect(passwordPolicyError("short")).not.toBeNull();
  });
});
