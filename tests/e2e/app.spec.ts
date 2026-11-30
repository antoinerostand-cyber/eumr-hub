import { expect, test, type Page } from "@playwright/test";

const PW = "local-demo-password";

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", PW);
  await Promise.all([page.waitForURL("/"), page.click("button[type=submit]")]);
}
async function logout(page: Page) {
  await page.click("text=Sign out");
  await page.waitForURL("/login");
}

test.describe.configure({ mode: "serial" });

test("anonymous access is blocked; public pages disabled by default", async ({ page, request }) => {
  await page.goto("/issues/03");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator("body")).not.toContainText("Certification attribute transfer");
  expect((await request.get("/public", { maxRedirects: 0 })).status()).toBe(404);
  expect((await request.get("/export/issues?format=csv", { maxRedirects: 0 })).status()).toBe(307);
  await page.goto("/login");
  await page.fill("#email", "researcher@example.org");
  await page.fill("#password", "wrong-password-123");
  await page.click("button[type=submit]");
  await expect(page.locator(".flash.err")).toContainText("Sign-in failed");
});

test("dashboard defaults to the latest closed month and keeps the 27 Nov baseline as history", async ({ page }) => {
  await login(page, "researcher@example.org");
  await expect(page.locator("h2").first()).toContainText("Implementation stage — 2026-11");
  await expect(page.locator(".story").first()).toContainText("61 of 63 active questions reviewed (2 not assessed)");
  await expect(page.locator("main")).toContainText("Issue readiness — 27 Nov baseline (historical)");
  const total = page.locator("tbody tr").filter({ has: page.locator("th", { hasText: /^Total$/ }) });
  await expect(total.locator("td")).toHaveText(["2", "17", "1", "1", "0", "21"]); // #21 (coal) moved to the coal workspace
  await expect(page.locator(".grid4")).toContainText("21");
  await expect(page.locator(".grid4")).toContainText("63");
  await expect(page.locator(".grid4")).toContainText("105"); // 110 role mappings minus the 5 of #21, now in coal
  await page.getByRole("link", { name: "Commercial & Supply Chain", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("Commercial & Supply Chain");
});

test("researcher works on #03: views, adds one evidence record linked to #03 and #19, challenges without overwriting", async ({ page }) => {
  await login(page, "researcher@example.org");
  await page.goto("/issues/03");
  await expect(page.locator("h1")).toContainText("Certification attribute transfer");
  for (const s of ["03.01", "Problem owner", "Solution provider", "Operational user", "Independent evaluator", "Decision authority", "What remains unproven", "R05", "SOL-001", "PIL-001"]) {
    await expect(page.locator("main")).toContainText(s);
  }
  await page.click("text=Contribute evidence");
  await expect(page.locator("h1")).toHaveText("New evidence item");
  await page.fill("textarea[name=claim]", "E2E synthetic observation on registry retirement controls");
  await page.fill("input[name=locator]", "Section 4, p. 12");
  await expect(page.locator('input[name="_link_issue"]').nth(2)).toBeChecked(); // #03 preselected
  await page.locator("label", { hasText: "19 – Reporting systems and interoperability" }).locator("input").check();
  await page.selectOption("select[name=_link_source]", { label: "R05 – Commission Recommendation (EU) 2026/1834, model clauses and complex supply chains" });
  await page.click("button:has-text('Create evidence item')");
  await expect(page).toHaveURL(/\/evidence\/items\/EV-\d{4}\?saved=1/);
  const code = (await page.locator("h1 .code").textContent())!.trim();
  await expect(page.locator("main")).toContainText("#03");
  await expect(page.locator("main")).toContainText("#19");

  // persists across sessions and appears once on both issues
  await logout(page);
  await login(page, "researcher@example.org");
  for (const i of ["03", "19"]) {
    await page.goto(`/issues/${i}`);
    await expect(page.locator("main")).toContainText(code);
  }
  await page.goto("/evidence?tab=items");
  await expect(page.locator("tbody tr", { hasText: "E2E synthetic observation" })).toHaveCount(1);

  // challenge is queued; assessment unchanged
  await page.goto("/issues/03");
  await page.click("text=Record a challenge to this assessment");
  await page.fill("#cf", "readiness");
  await page.fill("#cs", "E2E: readiness should be Open for unknown-origin volumes");
  await page.click("button:has-text('Submit challenge')");
  await expect(page.locator(".flash.ok")).toContainText("assessment was not changed");
  await expect(page.locator(".lede").first()).toContainText("Candidate solutions");
  await page.goto("/review");
  await expect(page.locator("main")).toContainText("E2E: readiness should be Open");

  // readiness change requires a rationale and is recorded in history
  await page.goto("/issues/03");
  await page.click("text=Edit issue");
  await page.selectOption("#f-readiness", "under_validation");
  await page.click("button:has-text('Save changes')");
  await expect(page.locator(".flash.err")).toContainText("rationale is required");
  await page.selectOption("#f-readiness", "under_validation");
  await page.fill("#rr", "E2E rationale: pilot testing reported for defined LNG scope");
  await page.click("button:has-text('Save changes')");
  await expect(page).toHaveURL(/\/issues\/03\?saved=1/);
  await expect(page.locator("main")).toContainText("E2E rationale");
});

test("Trace & Claim vs Book & Claim comparison keeps limitations visible; pilot not shown as accepted", async ({ page }) => {
  await login(page, "researcher@example.org");
  await page.goto("/solutions/compare?c=SOL-001&c=SOL-009");
  const t = page.locator("table");
  await expect(t).toContainText("Trace & Claim actual LNG cargo pilot");
  await expect(t).toContainText("Open Book & Claim scheme and interoperability");
  await expect(t).toContainText("unknown-producer use case not demonstrated");
  await expect(t).toContainText("no regulatory decision recorded");
  await expect(t).toContainText("Validation sought");
  await page.goto("/pilots/PIL-001");
  await expect(page.locator(".notice")).toContainText("not shown as accepted");
  await expect(page.locator(".notice")).toContainText("not evidence of global emission reductions");
});

test("regulatory leads filter by jurisdiction and issue; crosswalk stays unreviewed", async ({ page }) => {
  await login(page, "researcher@example.org");
  await page.goto("/regulations?jurisdiction=Alberta&issue=12");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("research lead");
  await page.goto("/regulations?kind=documented");
  await expect(page.locator("tbody tr")).toHaveCount(0);
  await page.goto("/new/requirement");
  await page.fill("input[name=instrument]", "Regulation (EU) 2024/1787");
  await page.fill("input[name=provision]", "Article 27(1)");
  await page.click("button:has-text('Create')");
  await expect(page).toHaveURL(/crosswalk/);
  await expect(page.locator("tr", { hasText: "Article 27(1)" })).toContainText("unreviewed");
});

test("reports and exports use authorised values, IDs and filters", async ({ page }) => {
  await login(page, "researcher@example.org");
  await page.goto("/reports/issue/03");
  await expect(page.locator("article")).toContainText("CONFIDENTIAL");
  await expect(page.locator("article")).toContainText("[R05]");
  await expect(page.locator("article")).toContainText("not a legal compliance determination");
  await page.goto("/reports/executive");
  await expect(page.locator("article")).toContainText("No compliance percentage");
  const res = await page.request.get("/export/issues?community=CSC&format=csv");
  expect(res.status()).toBe(200);
  expect(res.headers()["cache-control"]).toContain("no-store");
  const csv = await res.text();
  expect(csv).toContain("Filters: community=CSC");
  expect(csv).toMatch(/\r\n01,Producer identification/);
  expect(csv).not.toContain("Measurement & Verification");
  const x = await page.request.get("/export/sub-issues?format=xlsx");
  expect(x.headers()["content-type"]).toContain("spreadsheetml");
});

test("unrelated contributor sees nothing: no records, titles, counts or direct-URL access", async ({ page }) => {
  await login(page, "contributor.b@example.org");
  await expect(page.locator(".grid4")).not.toContainText("22");
  await page.goto("/issues");
  await expect(page.locator("tbody tr")).toHaveCount(0);
  for (const u of ["/issues/03", "/evidence/items/EV-0001", "/solutions/SOL-001", "/reports/issue/03"]) {
    const r = await page.goto(u);
    expect(r!.status()).toBe(404);
  }
  await page.goto("/search?q=E2E synthetic observation");
  await expect(page.locator("main")).toContainText("No accessible results");
  const csv = await (await page.request.get("/export/evidence?format=csv")).text();
  expect(csv).not.toContain("E2E synthetic");
});

test("administrator manages accounts but cannot read content", async ({ page }) => {
  await login(page, "admin@example.org");
  await page.goto("/admin");
  await expect(page.locator("h1")).toHaveText("Administration");
  await page.fill("input[name=email]", "invitee@example.org");
  await page.fill("input[name=display_name]", "Invited Researcher");
  await page.click("button:has-text('Create invitation')");
  const link = (await page.locator(".flash.ok code").textContent())!;
  expect(link).toMatch(/\/invite\/[A-Za-z0-9_-]{40,}/);
  const r = await page.goto("/issues/03");
  expect(r!.status()).toBe(404);
  await logout(page);
  await page.goto(new URL(link).pathname);
  await page.fill("#p1", "a-long-enough-password");
  await page.fill("#p2", "a-long-enough-password");
  await page.click("button:has-text('Set password')");
  await expect(page).toHaveURL(/accepted=1/);
  await page.fill("#email", "invitee@example.org");
  await page.fill("#password", "a-long-enough-password");
  await page.click("button[type=submit]");
  await expect(page).toHaveURL("/");
});

test("private pages are not cacheable; security headers present", async ({ page }) => {
  await login(page, "researcher@example.org");
  const r = await page.goto("/issues");
  const h = r!.headers();
  expect(h["cache-control"]).toContain("no-store");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
});

test("accessibility and mobile sanity", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await login(page, "researcher@example.org");
  for (const u of ["/", "/issues", "/issues/03", "/solutions", "/evidence", "/new/evidence"]) {
    await page.goto(u);
    expect(await page.locator("h1").count()).toBe(1);
    expect(await page.getAttribute("html", "lang")).toBe("en");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `horizontal overflow on ${u}`).toBeLessThanOrEqual(1);
    const unlabeled = await page.evaluate(() =>
      [...document.querySelectorAll("input:not([type=hidden]), select, textarea")].filter((el) => {
        const id = el.getAttribute("id");
        return !el.closest("label") && !el.getAttribute("aria-label") && !(id && document.querySelector(`label[for="${id}"]`)) && !el.closest("[role=group][aria-labelledby]");
      }).length);
    expect(unlabeled, `unlabelled controls on ${u}`).toBe(0);
  }
  await ctx.close();
});

test("v04 charts: November baseline, five charts, export agrees with the screen", async ({ page }) => {
  await login(page, "coordinator@example.org");
  await page.goto("/charts");
  await expect(page.locator(".chart-section h2")).toHaveCount(6); // 5 charts + notes
  await expect(page.locator(".chart-section h2").first()).toContainText("EUMR implementation by sub-issue — 2026-11");
  // chart 1 cell for 07.02: exact stage label, setting and open condition; keyboard-focusable link to the detail
  const cell = page.locator("svg a[href='/questions/07.02?month=2026-11']");
  await expect(cell).toContainText("Procedure specified · Accreditation");
  await expect(cell).toContainText("OPEN CONDITION");
  await cell.focus();
  await expect(cell).toBeFocused();
  await expect(page.locator(".gaps")).toContainText("2Route unresolved");
  await expect(page.locator(".gaps")).toContainText("3Open condition");
  await expect(page.locator(".key-messages")).toContainText("must not be added");
  await expect(page.locator(".key-messages")).toContainText("2 distinct setting(s): LNG cargo (01.01, 02.03, 03.01); Alberta retrofit (20.01)");
  const csv = await (await page.request.get("/export/month?month=2026-11&format=csv")).text();
  expect(csv).toContain("Stages: G Route unresolved 2 · D Design proposed 14 · S Procedure specified 29 · P Fieldwork in progress 4 · U Used in a named setting 12 · R Routine across target scope 0 · X Not assessed 2");
  expect(csv).toContain("Full-test verdicts: NA Not assessed 2 · N1 No route documented 3 · A2 Approach identified 51 · T3 Under test 3 · D4 Demonstrated in a defined case 4 · E5 Established for the defined scope 0");
  expect(csv).toMatch(/2026-11,07\.02,07,Measurement & Verification,[\s\S]*?,S,Procedure specified,Accreditation,[\s\S]*?,N1,No route documented,yes,/);
  expect(csv).toContain("Test scope for non-EU production regions"); // merged criterion keeps both component tests
  const pdf = await page.pdf({ format: "A4", printBackground: true });
  expect(pdf.byteLength).toBeGreaterThan(10_000);
  await logout(page);
  await login(page, "contributor.b@example.org");
  await page.goto("/charts");
  await expect(page.locator(".story").first()).toContainText("0 of 0 active questions reviewed");
});

test("migration: an old link to 07.03 resolves in its own taxonomy; current 07.02 shows S and N1", async ({ page }) => {
  await login(page, "researcher@example.org");
  await page.goto("/sub-issues/07.03");
  await expect(page.locator("h1")).toContainText("Cross-border recognition and oversight");
  await expect(page.locator(".notice")).toContainText("taxonomy v02");
  await page.locator(".notice a").click();
  await expect(page).toHaveURL(/\/questions\/07\.02/);
  await expect(page.locator("main")).toContainText("S · Procedure specified");
  await expect(page.locator("main")).toContainText("N1 · No route documented");
  await expect(page.locator("main")).toContainText("EV-8001"); // linked before the migration, shown via the legacy alias
  await page.goto("/questions/07.03");
  await expect(page.locator("h1")).toContainText("Verification statement and acceptance");
});

test("monthly revisit: open, review against last month's milestone, close with visible coverage", async ({ page }) => {
  await login(page, "coordinator@example.org");
  await page.goto("/monthly");
  await page.fill("input[name=period]", "2026-12");
  await page.click("button:has-text('Open month')");
  await expect(page).toHaveURL(/\/monthly\/2026-12$/);
  await expect(page.locator("main")).toContainText("0 reviewed · 63 outstanding");
  // copy last month into the draft: prefilled, but not yet reviewed
  await page.goto("/monthly/2026-12/01.03?copy=1");
  await expect(page.locator("main")).toContainText("Review a submission identifying the unknown share");
  await page.goto("/monthly/2026-12");
  await expect(page.locator("main")).toContainText("0 reviewed · 63 outstanding");
  await page.goto("/monthly/2026-12/01.03?copy=1");
  await page.check("input[value=no_new_evidence]");
  await page.click("button:has-text('Save review')");
  await expect(page).toHaveURL(/\/monthly\/2026-12\?saved=01\.03/);
  await expect(page.locator("main")).toContainText("1 reviewed · 62 outstanding");
  await expect(page.locator("tr", { hasText: "01.03" })).toContainText("No change recorded");
  // a new event needs a date and a source
  await page.goto("/monthly/2026-12/01.01?copy=1");
  await page.check("input[value=event]");
  await page.selectOption("#impl", "U");
  await page.fill("#src", "");
  await page.click("button:has-text('Save review')");
  await expect(page.locator(".flash.err")).toContainText("date, a source");
  await page.check("input[value=event]");
  await page.selectOption("#impl", "U");
  await page.fill("#ed", "2026-12-12");
  await page.fill("#src", "https://example.org/synthetic-e2e");
  await page.fill("#mn", "SYNTHETIC e2e: ledger inspected");
  await page.click("button:has-text('Save review')");
  await expect(page.locator("tr", { hasText: "01.01" })).toContainText("Stage changed");
  // close with partial coverage
  await page.click("button:has-text('Close month')");
  await expect(page.locator(".flash.err")).toContainText("Only 2/63 questions reviewed");
  await page.check("input[name=confirm_partial]");
  await page.click("button:has-text('Close month')");
  await expect(page.locator(".flash.ok")).toContainText("Month closed");
  await page.goto("/charts?month=2026-12");
  await expect(page.locator(".story").first()).toContainText("2 of 63 active questions reviewed (61 not assessed)");
  await expect(page.locator("svg a[href='/questions/02.02?month=2026-12']")).toContainText("Not assessed");
  await page.goto("/charts?month=2026-11");
  await expect(page.locator(".story").first()).toContainText("61 of 63 active questions reviewed");
});

test("the platform is the reference: edit a question, see it in Changes, download the register in v04 format", async ({ page }) => {
  await login(page, "coordinator@example.org");
  await page.goto("/questions/05.02");
  await page.click("text=Edit question");
  await expect(page).toHaveURL(/\/edit\/question\//);
  await page.fill("#f-assessment_text", "SYNTHETIC e2e: assessment edited in the platform");
  await page.click("button:has-text('Save changes')");
  await expect(page).toHaveURL(/\/questions\/05\.02\?saved=1/);
  await expect(page.locator("main")).toContainText("SYNTHETIC e2e: assessment edited in the platform");
  await page.click("nav >> text=Changes");
  await expect(page.locator("h1")).toContainText("Changes since");
  const card = page.locator(".card", { hasText: "05.02" }).filter({ hasText: "assessment_text" }).first();
  await expect(card).toContainText("SYNTHETIC e2e: assessment edited in the platform");
  await page.goto("/reports");
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("text=Download the register (.xlsx)")]);
  expect(download.suggestedFilename()).toMatch(/^EUMR_Register_export_\d{4}-\d{2}-\d{2}\.xlsx$/);
  const res = await page.request.get("/export/register");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("spreadsheetml");
  expect(res.headers()["cache-control"]).toContain("no-store");
});

test("coal workspace: switch, separate counts and charts, coal register export; oil & gas items moved to coal stay as history", async ({ page }) => {
  await login(page, "coordinator@example.org");
  await page.click(".ws-switch >> text=Coal");
  await expect(page.locator("h1")).toContainText("EUMR implementation — Coal");
  await expect(page.locator(".story").first()).toContainText("54 of 54 active questions reviewed");
  await expect(page.locator("main")).toContainText("Synthèse");
  await page.goto("/issues");
  await expect(page.locator("main")).toContainText("C01");
  await expect(page.locator("main")).not.toContainText("Certification attribute transfer");
  await page.goto("/charts");
  await expect(page.locator("h1")).toContainText("Charts — Coal");
  await expect(page.locator(".story").first()).toContainText("1 with the route unresolved");
  const res = await page.request.get("/export/register");
  expect(res.headers()["content-disposition"]).toContain("EUMR_Coal_Register_export_");
  // back to oil & gas: the moved question is history, with its new home stated
  await page.click(".ws-switch >> text=Oil & Gas");
  await page.goto("/questions/21.01");
  await expect(page.locator(".retired-banner")).toContainText("Moved to the Coal workspace");
  await page.goto("/issues/09");
  await expect(page.locator("main")).toContainText("Independent verification and accreditation equivalence");
});

test("Commission implementing acts: list, instrument, separate dated events, linked case", async ({ page }) => {
  await login(page, "coordinator@example.org");
  await page.click("nav >> text=Commission acts");
  await expect(page.locator("h1")).toContainText("Commission implementing acts");
  await expect(page.locator("main")).toContainText("Law in force");
  await expect(page.locator("main")).toContainText("Agreed text (not yet adopted)");
  await expect(page.locator("tr", { hasText: "IA-005" })).toContainText("procedure for countries");
  await expect(page.locator("tr", { hasText: "IA-005" })).toContainText("no case yet");
  await page.click("text=IA-004");
  await expect(page.locator("h1")).toContainText("criteria for sufficiently robust verification");
  await expect(page.locator("main")).toContainText("CASE-003");
  await expect(page.locator("main")).toContainText("Missing document");
  // an adoption is recorded as its own dated event
  await page.click("text=Add an event");
  await page.selectOption("select[name=event_kind]", "consultation");
  await page.fill("input[name=event_date]", "2027-03-01");
  await page.selectOption("select[name=date_status]", "planned");
  await page.fill("input[name=note]", "SYNTHETIC e2e: consultation expected");
  await page.click("button:has-text('Add event')");
  await expect(page.locator("tr", { hasText: "SYNTHETIC e2e" })).toContainText("Planned");
  // the question page points to the act
  await page.goto("/questions/07.02");
  await expect(page.locator("main")).toContainText("Commission acts that will settle this question");
  await expect(page.locator("main")).toContainText("IA-004");
});
