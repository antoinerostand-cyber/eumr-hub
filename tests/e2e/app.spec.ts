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

test("dashboard: key figures, status map, deadline timeline and late list for the latest closed month", async ({ page }) => {
  await login(page, "researcher@example.org");
  await expect(page.locator("select[name=month]")).toHaveValue("2026-11");
  await expect(page.locator(".kpis")).not.toContainText("51/55");
  await expect(page.locator("a.btn", { hasText: "Monthly report" })).toHaveAttribute("href", "/charts?month=2026-11&c=1&c=6&c=8&c=9");
  await expect(page.locator(".kpis")).toContainText("should already have started");
  await expect(page.locator("h2").nth(0)).toContainText("1 · Status of each question");
  await expect(page.locator(".story").first()).toContainText("51 of 55 questions reviewed (4 not assessed). 0 resolved, 4 partially resolved, 12 under validation, 33 with candidate solutions and 2 open.");
  await expect(page.locator("h2").nth(1)).toContainText("2 · Deadlines and back-planning");
  await expect(page.locator("figure[aria-label='Deadline timeline']")).toContainText("Commission implementing acts");
  await expect(page.locator("h2").nth(2)).toContainText("3 · Steps by month — 2027");
  await expect(page.locator("figure[aria-label='Year plan 2027'] svg[role=img]")).toContainText("07.01");
  await expect(page.locator("main")).not.toContainText("27 Nov baseline");
  await expect(page.locator(".counts")).toContainText("19 issues");
  await expect(page.locator(".counts")).toContainText("95 role mappings"); // 110 minus the 5 of #21 (now in coal) and the 10 of the removed #05 and #17
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: "docs/screenshots/dashboard-v2.png", fullPage: true });
  await page.goto("/communities");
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
  await page.locator("label", { hasText: "19 – Registries to transfer information from producers to importers" }).locator("input").check();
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
  await page.goto("/review");
  await expect(page.locator("main")).toContainText("E2E: readiness should be Open");

  // no grade at issue level: the issue form has no readiness field (statuses are per question)
  await page.goto("/issues/03");
  await page.click("text=Edit issue");
  await expect(page.locator("#f-readiness")).toHaveCount(0);
  await expect(page.locator("#rr")).toHaveCount(0);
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
  await expect(page.locator(".counts")).toContainText("0 issues");
  await expect(page.locator(".counts")).toContainText("0 questions");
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

test("v04 charts: November baseline, seven charts, export agrees with the screen", async ({ page }) => {
  await login(page, "coordinator@example.org");
  await page.goto("/charts");
  await expect(page.locator(".chart-section h2")).toHaveCount(10); // 9 charts + notes
  await expect(page.locator(".chart-section h2").first()).toContainText("Status of each question — 2026-11");
  // chart 1 cell for 07.01 (accreditation, renumbered D43): one status and its setting; keyboard-focusable link to the detail
  const cell = page.locator("section.map-section svg a[href='/questions/07.01?month=2026-11']");
  await expect(cell).toContainText("Open");
  await expect(cell).not.toContainText("Accreditation ·"); // the setting is no longer shown in the chart (D45)
  await expect(cell).not.toContainText("OPEN CONDITION");
  await cell.focus();
  await expect(cell).toBeFocused();
  await expect(page.locator(".key-messages")).toContainText("no review on record");
  const csv = await (await page.request.get("/export/month?month=2026-11&format=csv")).text();
  expect(csv).toContain("Status: Open 2 · Candidate solutions 33 · Under validation 12 · Partially resolved 4 · Resolved 0 · Not assessed 4");
  expect(csv).not.toContain("Full-test");
  expect(csv).toMatch(/2026-11,07\.01,07,Measurement & Verification,[\s\S]*?,Open,Accreditation,/);
  expect(csv).toContain("Test scope for non-EU production regions"); // merged criterion keeps both component tests
  const pdf = await page.pdf({ format: "A4", printBackground: true });
  expect(pdf.byteLength).toBeGreaterThan(10_000);
  await logout(page);
  await login(page, "contributor.b@example.org");
  await page.goto("/charts");
  await expect(page.locator(".story").first()).toContainText("0 of 0 questions reviewed");
});

test("migration: an old link to 07.03 resolves in its own taxonomy; current 07.01 shows its single status; removed 07.03 falls back to the legacy page", async ({ page }) => {
  await login(page, "researcher@example.org");
  await page.goto("/sub-issues/07.03");
  await expect(page.locator("h1")).toContainText("Cross-border recognition and oversight");
  await expect(page.locator(".notice")).toContainText("taxonomy v02");
  await page.locator(".notice a").click();
  await expect(page).toHaveURL(/\/questions\/07\.01/);
  await expect(page.locator(".badge.stage").first()).toHaveText("Open");
  await expect(page.locator("main")).not.toContainText("No route documented");
  await expect(page.locator("main")).toContainText("EV-8001"); // linked before the migration, shown via the legacy alias
  await page.goto("/questions/07.03"); // removed (D43): only the v02 question of that code remains
  await expect(page).toHaveURL(/\/sub-issues\/07\.03/);
  await expect(page.locator("main")).not.toContainText("Verification statement and acceptance");
});

test("monthly revisit: open, review against last month's milestone, close with visible coverage", async ({ page }) => {
  await login(page, "coordinator@example.org");
  await page.goto("/monthly");
  await page.fill("input[name=period]", "2026-12");
  await page.click("button:has-text('Open month')");
  await expect(page).toHaveURL(/\/monthly\/2026-12$/);
  await expect(page.locator("main")).toContainText("0 reviewed · 55 outstanding");
  // copy last month into the draft: prefilled, but not yet reviewed
  await page.goto("/monthly/2026-12/01.03?copy=1");
  await expect(page.locator("main")).toContainText("Review a submission identifying the unknown share");
  await page.goto("/monthly/2026-12");
  await expect(page.locator("main")).toContainText("0 reviewed · 55 outstanding");
  await page.goto("/monthly/2026-12/01.03?copy=1");
  await expect(page.locator("input[name=readiness][value=candidate_solutions]")).toBeChecked(); // copied, not yet saved
  await page.click("button:has-text('Save review')");
  await expect(page).toHaveURL(/\/monthly\/2026-12\?saved=01\.03/);
  await expect(page.locator("main")).toContainText("1 reviewed · 54 outstanding");
  await expect(page.locator("tr", { hasText: "01.03" })).toContainText("Stable");
  // one status per question: 01.01 moves from Under validation to Partially resolved
  await page.goto("/monthly/2026-12/01.01?copy=1");
  await page.check("input[name=readiness][value=partially_resolved]");
  await page.fill("#src", "https://example.org/synthetic-e2e");
  await page.fill("#mn", "SYNTHETIC e2e: ledger inspected");
  await page.click("button:has-text('Save review')");
  await expect(page.locator("tr", { hasText: "01.01" })).toContainText("Progressed");
  // close with partial coverage
  await page.click("button:has-text('Close month')");
  await expect(page.locator(".flash.err")).toContainText("Only 2/55 questions reviewed");
  await page.check("input[name=confirm_partial]");
  await page.click("button:has-text('Close month')");
  await expect(page.locator(".flash.ok")).toContainText("Month closed");
  await page.goto("/charts?month=2026-12");
  await expect(page.locator(".story").first()).toContainText("2 of 55 questions reviewed (53 not assessed)");
  await expect(page.locator(".story").first()).toContainText("1 progressed, 1 stable, 0 regressed");
  await expect(page.locator("section.map-section svg a[href='/questions/02.02?month=2026-12']")).toContainText("Not assessed");
  await page.goto("/charts?month=2026-11");
  await expect(page.locator(".story").first()).toContainText("51 of 55 questions reviewed");
});

test("the platform is the reference: edit a question, see it in Changes, download the register in v04 format", async ({ page }) => {
  await login(page, "coordinator@example.org");
  await page.goto("/questions/04.03");
  await page.click("text=Edit question");
  await expect(page).toHaveURL(/\/edit\/question\//);
  await page.fill("#f-assessment_text", "SYNTHETIC e2e: assessment edited in the platform");
  await page.click("button:has-text('Save changes')");
  await expect(page).toHaveURL(/\/questions\/04\.03\?saved=1/);
  await expect(page.locator("main")).toContainText("SYNTHETIC e2e: assessment edited in the platform");
  await page.click("nav >> text=Changes");
  await expect(page.locator("h1")).toContainText("Changes since");
  const card = page.locator(".card", { hasText: "04.03" }).filter({ hasText: "assessment_text" }).first();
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
  await expect(page.locator(".story").first()).toContainText("54 of 54 questions reviewed");
  await expect(page.locator("main")).toContainText("Synthèse");
  await page.goto("/issues");
  await expect(page.locator("main")).toContainText("C01");
  await expect(page.locator("main")).not.toContainText("Certification attribute transfer");
  await page.goto("/charts");
  await expect(page.locator("h1")).toContainText("Charts — Coal");
  await expect(page.locator(".story").first()).toContainText("1 open");
  const res = await page.request.get("/export/register");
  expect(res.headers()["content-disposition"]).toContain("EUMR_Coal_Register_export_");
  // back to oil & gas: the moved question is history, with its new home stated
  await page.click(".ws-switch >> text=Oil & Gas");
  await page.goto("/questions/21.01");
  await expect(page.locator(".retired-banner")).toContainText("Moved to the Coal workspace");
  await page.goto("/issues/09");
  await expect(page.locator("main")).toContainText("Show a non-EU verifier meets EU standards");
});

test("Commission implementing acts: list, instrument, separate dated events, linked case", async ({ page }) => {
  await login(page, "coordinator@example.org");
  await page.click("nav >> text=Commission acts");
  await expect(page.locator("h1")).toContainText("Commission implementing acts");
  await expect(page.locator("main")).toContainText("Law in force");
  await expect(page.locator("main")).toContainText("Agreed text (not yet adopted)");
  await expect(page.locator("tr", { hasText: "IA-005" })).toContainText("procedure for countries");
  await expect(page.locator("tr", { hasText: "IA-005" })).toContainText("no case yet");
  // deadlines of the agreed text, with the previous date where the text gives it
  await expect(page.locator("#deadlines")).toBeVisible();
  await expect(page.locator("table.deadlines tr", { hasText: "Art. 28(1)" })).toContainText("2030-05-31");
  await expect(page.locator("table.deadlines tr", { hasText: "Art. 28(1)" })).toContainText("was 2028-05-31");
  await expect(page.locator("table.deadlines tr", { hasText: "no date specified" })).toContainText("Art. 29(6)");
  await page.locator("table.deadlines").screenshot({ path: "docs/screenshots/deadlines.png" });
  await page.click("td.code >> text=IA-004");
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
  await page.goto("/questions/07.01");
  await expect(page.locator("main")).toContainText("Commission acts that will settle this question");
  await expect(page.locator("main")).toContainText("IA-004");
});

test("status check compares chosen statuses with the linked records", async ({ page }) => {
  await login(page, "coordinator@example.org");
  await page.goto("/charts");
  await page.click("text=Status check: chosen statuses compared with the linked records");
  await expect(page.locator("h1")).toContainText("Status check");
  await page.goto("/charts/check?month=2026-11"); // an earlier test closes a synthetic December
  await expect(page.locator("tr", { hasText: "07.01" })).toContainText("records higher");
  await page.goto("/questions/06.02");
  await expect(page.locator("main")).toContainText("From linked records");
  await expect(page.locator("main")).toContainText("Partially resolved");
});

test("proposals screen: grouped by question, validate and remove", async ({ page }) => {
  await login(page, "coordinator@example.org");
  await page.goto("/review");
  await page.click("text=open the validation screen");
  await expect(page.locator("h1")).toContainText("Proposals to validate");
  await expect(page.locator("main")).toContainText("New solution records");
  const group = page.locator("section.proposal-group", { hasText: "Identify the producer and site behind each cargo" });
  await expect(group).toContainText("PIL-001");
  const before = await group.locator(".proposal-list li").count();
  await group.locator(".proposal-list li").first().locator("button:has-text('Validate')").click();
  await expect(page.locator(".flash.ok")).toContainText("approved");
  const after = await page.locator("section.proposal-group", { hasText: "Identify the producer and site behind each cargo" }).locator(".proposal-list li").count();
  expect(after).toBe(before - 1);
  // a reader cannot decide
  await logout(page);
  await login(page, "reader@example.org");
  await page.goto("/review/proposals");
  await expect(page.locator(".flash.err")).toContainText("only reviewers and coordinators can decide");
  await expect(page.locator("button:has-text('Validate')")).toHaveCount(0);
});

test("back-planning: critical list with deadlines and margins, export", async ({ page }) => {
  await login(page, "coordinator@example.org");
  await page.click("nav >> text=Back-planning");
  await page.goto("/planning?month=2026-11");
  await expect(page.locator("h1")).toContainText("Back-planning");
  const row = page.locator("table.planning tr", { hasText: "07.01" });
  await expect(row).toContainText("2027-12-31");
  await expect(row).toContainText("Art. 28(5)");
  await expect(row).toContainText("2027-06-30");
  await expect(row).toContainText("-11 months");
  await expect(row).toContainText("proposed");
  await page.screenshot({ path: "docs/screenshots/planning.png", fullPage: true });
  await page.goto("/charts?month=2026-11&c=6&c=7");
  await expect(page.locator("main")).toContainText("6. Regulatory deadlines and back-planning");
  await expect(page.locator("main")).toContainText("7. Late and critical questions");
  await page.locator("section.chart-section").first().screenshot({ path: "docs/screenshots/chart6-deadlines.png" });
  await page.goto("/charts?month=2026-11&c=1&c=6&c=8");
  await expect(page.locator(".chart-section h2")).toHaveCount(4); // 3 charts + notes
  await expect(page.locator("main")).toContainText("8. Steps by month (year plan)");
  await page.emulateMedia({ media: "print" });
  await page.pdf({ path: "docs/screenshots/monthly-report-2026-11.pdf", format: "A4", printBackground: true });
  await page.emulateMedia({ media: "screen" });
  await page.goto("/planning?month=2026-11");
  await page.click("text=no deadline");
  await expect(page.locator("table.planning")).toContainText("11.01");
  const res = await page.request.get("/export/planning?month=2026-11&format=xlsx");
  expect(res.status()).toBe(200);
});

test("year plan: what to launch each quarter of 2027, missing pilots, step Gantt, export", async ({ page }) => {
  await login(page, "coordinator@example.org");
  await page.click("nav >> text=Year plan");
  await page.goto("/planning/year?month=2026-11");
  await expect(page.locator("h1")).toContainText("Year plan 2027");
  await expect(page.locator(".plan-cards")).toContainText("Pilots missing");
  const q1 = page.locator("section.quarter[aria-label='Q1 2027']");
  await expect(q1).toContainText("15 to launch");
  await expect(q1).toContainText("Find a solution (3)"); // 07.01, 09.04 and the new 15.02 (D53)
  await expect(q1.locator("li", { hasText: "15.01" })).toContainText("Obtain the Commission act");
  await expect(q1.locator("li", { hasText: "07.02" })).toContainText("no pilot linked");
  await expect(page.locator("figure[aria-label='Year plan 2027'] svg[role=img]")).toContainText("Pilot/test");
  await page.screenshot({ path: "docs/screenshots/year-plan-2027.png", fullPage: true });
  const res = await page.request.get("/export/year-plan?month=2026-11&year=2027&format=csv");
  const csv = await res.text();
  expect(csv).toContain("Year plan 2027 from the review month 2026-11");
  expect(csv).toMatch(/Q1,07\.02,07,/);
});

test("change proposals: a contributor proposes, the committee decides, the monthly report lists the change", async ({ page }) => {
  // the administrator gives a reader the right to propose
  await login(page, "admin@example.org");
  await page.goto("/admin");
  const row = page.locator("tr", { hasText: "reader@example.org" });
  await row.locator("select[name=role]").selectOption("proposer");
  await row.locator("button:has-text('Apply')").click();
  await expect(page.locator("tr", { hasText: "reader@example.org" })).toContainText("proposer");
  await logout(page);

  // the coordinator opens the month and sets the meeting; the deadline follows
  await login(page, "coordinator@example.org");
  await page.goto("/monthly");
  await page.fill("input[name=period]", "2027-01");
  await page.click("button:has-text('Open month')");
  await expect(page).toHaveURL(/\/monthly\/2027-01$/);
  await page.goto("/committee");
  await expect(page.locator("h1")).toContainText("2027-01");
  await page.fill("input[name=meeting]", "2099-01-20");
  await page.click("button:has-text('Save dates')");
  await expect(page.locator("input[name=deadline]")).toHaveValue("2099-01-13");
  await logout(page);

  // two proposals on the same item, one on the status
  await login(page, "reader@example.org");
  await expect(page.locator("nav[aria-label=Main]")).not.toContainText("Committee");
  await page.goto("/questions/02.01");
  await page.click("text=Propose a change");
  await page.click("a[aria-label='Propose: Success criterion']");
  const original = await page.locator("#p-value").inputValue();
  await page.fill("#p-why", "SYNTHETIC reason one");
  await page.click("button:has-text('Send the proposal')"); // unchanged text: refused, nothing typed is lost
  await expect(page.locator(".flash.err")).toContainText("same as the current one");
  await expect(page.locator("#p-why")).toHaveValue("SYNTHETIC reason one");
  await page.fill("#p-value", `${original} SYNTHETIC addition one.`);
  await page.fill("#p-src", "https://example.org/source");
  await page.fill("#p-int", "SYNTHETIC: works for a supplier");
  await page.click("button:has-text('Send the proposal')");
  await expect(page.locator(".flash.ok")).toContainText(/Proposal CP-\d{4} sent/);
  await page.goto("/propose/question/02.01?field=success_criterion");
  await page.fill("#p-value", `${original} SYNTHETIC addition two.`);
  await page.fill("#p-why", "SYNTHETIC reason two");
  await page.click("button:has-text('Send the proposal')");
  await page.goto("/propose/question/02.01?field=readiness");
  await page.selectOption("#p-value", "resolved");
  await page.fill("#p-why", "SYNTHETIC status reason");
  await page.click("button:has-text('Send the proposal')");
  await expect(page.locator(".proposal-card")).toHaveCount(3);
  await page.goto("/committee");
  await expect(page.locator(".flash.err")).toContainText("for committee members");
  await page.goto("/help");
  await expect(page.locator("h1")).toContainText("proposing and validating changes");
  await page.click("text=Français");
  await expect(page.locator("h1")).toContainText("proposer et valider");
  await logout(page);

  // the committee: a stack of two, accepted with a change of wording and settled together
  await login(page, "coordinator@example.org");
  await page.goto("/monthly/2027-01");
  await expect(page.locator(".notice")).toContainText("3 change proposal(s) await a decision");
  await page.goto("/committee");
  await expect(page.locator("h2").first()).toHaveText("To decide (3)");
  const stack = page.locator(".proposal-stack", { hasText: "Success criterion" });
  await expect(stack.locator(".proposal-card")).toHaveCount(2);
  await expect(stack.locator("ins").first()).toContainText("SYNTHETIC addition one.");
  await stack.locator(".proposal-card").first().locator("summary", { hasText: "Give my opinion" }).click();
  await stack.locator(".proposal-card").first().locator("input[value=for]").check();
  await stack.locator(".proposal-card").first().locator("button:has-text('Save my opinion')").click();
  await expect(page.locator(".flash.ok")).toContainText("Opinion saved");
  const first = stack.locator(".proposal-card").first();
  await expect(first).toContainText("In favour · Demo Coordinator");
  await first.locator("summary", { hasText: "Decide on" }).click();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: "docs/screenshots/committee.png", fullPage: true });
  await first.locator("textarea[name=final]").fill(`${original} SYNTHETIC wording retained.`);
  await first.locator("textarea[name=reason]").fill("SYNTHETIC: both additions merged");
  await first.locator("input[name=merge]").check();
  await first.locator("button:has-text('Accept and apply')").click();
  await expect(page.locator(".flash.ok")).toContainText("Accepted.");
  await expect(page.locator("h2").first()).toHaveText("To decide (1)");
  await page.locator("summary:has-text('Decide on')").click();
  await page.locator("textarea[name=reason]").fill("SYNTHETIC: no acceptance on record");
  await page.locator("button:has-text('Postpone')").click();
  await expect(page.locator("main")).toContainText("Postponed (1)");
  await page.goto("/questions/02.01");
  await expect(page.locator("main")).toContainText("SYNTHETIC wording retained.");
  await page.goto("/charts?month=2027-01&c=1&c=6&c=8&c=9");
  const changes = page.locator(".chart-section", { hasText: "9. Changes validated this month" });
  await expect(changes).toContainText("SYNTHETIC: both additions merged");
  await expect(changes).toContainText("2 proposals");
  await expect(changes).not.toContainText("Demo Reader");
  await logout(page);

  // the author reads the decisions
  await login(page, "reader@example.org");
  await page.goto("/proposals");
  await expect(page.locator(".proposal-card", { hasText: "addition one" })).toContainText("accepted with changes");
  await expect(page.locator(".proposal-card", { hasText: "addition two" })).toContainText("settled with another proposal");
  await expect(page.locator(".proposal-card", { hasText: "status reason" })).toContainText("postponed to the next month");

  // an undecided proposal blocks the closing of the month until it is knowingly moved to the next one
  await page.goto("/propose/question/02.02?field=other");
  await page.fill("#p-value", "SYNTHETIC suggestion");
  await page.fill("#p-why", "SYNTHETIC");
  await page.click("button:has-text('Send the proposal')");
  await expect(page.locator(".flash.ok")).toContainText("sent");
  await logout(page);
  await login(page, "coordinator@example.org");
  await page.goto("/monthly/2027-01");
  await page.check("input[name=confirm_partial]");
  await page.click("button:has-text('Close month')");
  await expect(page.locator(".flash.err")).toContainText("1 proposal(s) of this month have not been decided");
  await page.check("input[name=confirm_partial]");
  await page.check("input[name=confirm_pending]");
  await page.click("button:has-text('Close month')");
  await expect(page.locator(".flash.ok")).toContainText("Month closed");
  await page.goto("/committee?month=2027-01");
  await expect(page.locator("main")).toContainText("its decisions are final");
  await expect(page.locator("main")).not.toContainText("To decide (");
});
