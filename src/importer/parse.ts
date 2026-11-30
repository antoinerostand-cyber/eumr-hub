/** Pure parsing helpers for the workbook importer. No I/O; unit-tested in tests/unit. */

/** Status of a question on the single scale (label or code as written by the platform export); null = not assessed / empty. */
export const READINESS_LABELS: Record<string, string> = {
  open: "open", "candidate solutions": "candidate_solutions", candidate_solutions: "candidate_solutions", "under validation": "under_validation",
  under_validation: "under_validation", "partially resolved": "partially_resolved", partially_resolved: "partially_resolved", resolved: "resolved",
};
export function parseReadiness(raw: string | null | undefined): { code: string | null; ok: boolean } {
  const s = String(raw ?? "").trim().toLowerCase();
  if (!s || s === "not assessed") return { code: null, ok: true };
  const code = READINESS_LABELS[s];
  return code ? { code, ok: true } : { code: null, ok: false };
}

/** "Status" column of a platform export: "Active" or "Retired — <note>"; undefined when the column is absent. */
export function parseStatus(raw: string | null | undefined): { active: boolean; retired_note: string | null } | undefined {
  if (raw === undefined) return undefined;
  const s = String(raw ?? "").trim();
  if (!/^retired/i.test(s)) return { active: true, retired_note: null };
  return { active: false, retired_note: s.replace(/^retired\s*[—–-]?\s*/i, "") || null };
}

/** Split a list cell on commas/semicolons, trimming blanks. */
export function splitList(raw: string | null | undefined, sep: RegExp = /[,;]/): string[] {
  if (raw == null) return [];
  return String(raw)
    .split(sep)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Parse an issue-ID list such as "01,02,05" or a range "01–22" (en dash, em dash or hyphen).
 * Range endpoints and members are validated against `canonical`; anything unknown is reported, never guessed.
 */
export function parseIssueIds(raw: string | null | undefined, canonical: string[]): { ids: string[]; unknown: string[] } {
  const ids: string[] = [];
  const unknown: string[] = [];
  for (const token of splitList(raw)) {
    const range = token.match(/^(\d{2,})\s*[–—-]\s*(\d{2,})$/);
    if (range) {
      const [a, b] = [range[1], range[2]];
      if (!canonical.includes(a) || !canonical.includes(b)) {
        unknown.push(token);
        continue;
      }
      const lo = Number(a), hi = Number(b);
      for (const c of canonical) if (Number(c) >= lo && Number(c) <= hi) ids.push(c);
      continue;
    }
    if (canonical.includes(token)) ids.push(token);
    else unknown.push(token);
  }
  return { ids: [...new Set(ids)], unknown };
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
  january: 1, february: 2, march: 3, april: 4, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
};

/**
 * Extract a structured date from free text ("13 Jun 2024", "Oct 2026", "2026 edition").
 * Only unambiguous single dates are parsed; text with several dates or qualifiers keeps precision
 * reduced or "unknown". The original text is always preserved separately.
 */
export function parsePublicationDate(raw: string | null | undefined): { date: string | null; precision: "day" | "month" | "year" | "unknown" } {
  if (!raw) return { date: null, precision: "unknown" };
  const s = String(raw).trim();
  const pad = (n: number) => String(n).padStart(2, "0");
  let m = s.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
  if (m && MONTHS[m[2].toLowerCase()]) {
    const d = Number(m[1]), mo = MONTHS[m[2].toLowerCase()], y = Number(m[3]);
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCDate() === d) return { date: `${y}-${pad(mo)}-${pad(d)}`, precision: "day" };
  }
  m = s.match(/^([A-Za-z]+)\s+(\d{4})$/);
  if (m && MONTHS[m[1].toLowerCase()]) return { date: `${m[2]}-${pad(MONTHS[m[1].toLowerCase()])}-01`, precision: "month" };
  m = s.match(/^(\d{4})(\s+(edition|programme))?$/i);
  if (m) return { date: `${m[1]}-01-01`, precision: "year" };
  return { date: null, precision: "unknown" };
}

/** Normalise whitespace for comparisons only (never for stored text). */
export const norm = (s: string) => s.replace(/\s+/g, " ").trim();

/** Heuristic flag for personal names (e.g. "Jane Doe and John Roe") in free text. */
export function looksLikePersonalNames(s: string | null | undefined): boolean {
  if (!s) return false;
  return /\b[A-Z][a-z]+ [A-Z][a-z]+(?:,| and) [A-Z][a-z]+ [A-Z][a-z]+\b/.test(s);
}

/** Classify an organisation row conservatively. Only structural signals are used; everything else is "unreviewed". */
export function classifyEntity(name: string, category: string | null): "group" | "cohort" | "unreviewed" {
  if (/\bcohort\b/i.test(category ?? "")) return "cohort";
  if (/\s\/\s/.test(name)) return "group";
  return "unreviewed";
}

/** Stable JSON for hashing (sorted keys). */
export function stableStringify(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`).join(",")}}`;
}
