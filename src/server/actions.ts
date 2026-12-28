"use server";
/**
 * All mutations. Each action: authenticates, runs inside withUser() so RLS applies, validates input
 * against allow-lists, and redirects. Authorisation is enforced by the database, not by the UI.
 */
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { withSystem, withUser, WORKSPACES, WS_COOKIE } from "@/lib/db";
import { clearThrottle, getCurrentUser, requireUser, SESSION_COOKIE, throttle } from "@/lib/auth";
import { hashPassword, newToken, passwordPolicyError, sha256, verifyPassword } from "@/lib/passwords";
import { ENTITIES, parseEntityForm } from "@/lib/entities";
import { loadVocab } from "@/lib/vocab";
import { allocateCode, createRecord, insertRow, safeError, updateRow, type Sharing } from "@/lib/records";
import { LINKS } from "@/lib/links";

const back = (path: string, params: Record<string, string>) => {
  const [p, hash] = path.split("#");
  const u = new URL(p, "http://x");
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u.pathname + u.search + (hash ? `#${hash}` : "");
};
const safePath = (p: FormDataEntryValue | null, fallback = "/") => {
  const s = typeof p === "string" ? p : "";
  return s.startsWith("/") && !s.startsWith("//") ? s : fallback;
};
const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v.trim() : "";
};
const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);

// ------------------------------------------------------------------ authentication
export async function login(form: FormData) {
  const email = str(form, "email").toLowerCase();
  const password = String(form.get("password") ?? "");
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const key = `${ip}|${email}`;
  if (!throttle(key)) redirect("/login?error=throttled");
  const found = await withSystem(async (db) => (await db.query("select * from app.auth_lookup($1)", [email])).rows[0]);
  const ok = verifyPassword(password, found?.password_hash) && found?.status === "active";
  if (!ok) redirect("/login?error=invalid");
  clearThrottle(key);
  const token = newToken();
  const ttl = Number(process.env.SESSION_TTL_HOURS ?? 12);
  await withSystem((db) => db.query("select app.create_session($1,$2,$3)", [found.user_id, sha256(token), ttl]));
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: "strict", secure: process.env.COOKIE_SECURE === "true", path: "/", maxAge: ttl * 3600,
  });
  redirect("/");
}

export async function logout() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await withSystem((db) => db.query("select app.end_session($1)", [sha256(token)]));
  jar.delete(SESSION_COOKIE);
  redirect("/login");
}

export async function acceptInvitation(form: FormData) {
  const token = str(form, "token");
  const pw = String(form.get("password") ?? "");
  if (pw !== String(form.get("confirm") ?? "")) redirect(`/invite/${encodeURIComponent(token)}?error=mismatch`);
  const policy = passwordPolicyError(pw);
  if (policy) redirect(`/invite/${encodeURIComponent(token)}?error=policy`);
  try {
    await withSystem((db) => db.query("select app.accept_invitation($1,$2)", [sha256(token), hashPassword(pw)]));
  } catch {
    redirect(`/invite/${encodeURIComponent(token)}?error=invalid`);
  }
  redirect("/login?accepted=1");
}

// ------------------------------------------------------------------ workspace switch (Oil & Gas / Coal)
const WS_TABLES = new Set(["issues", "sources", "organisations", "solutions", "regulatory_precedents", "pilots", "evidence_items", "investigation_actions", "legal_instruments", "commission_cases"]);

export async function setWorkspace(form: FormData) {
  await requireUser();
  const ws = str(form, "ws");
  if (!(WORKSPACES as readonly string[]).includes(ws)) redirect("/");
  (await cookies()).set(WS_COOKIE, ws, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.COOKIE_SECURE === "true", maxAge: 60 * 60 * 24 * 365 });
  // stay on the same kind of page (a list or the charts), never on a record of the other workspace
  const ret = safePath(form.get("_return"));
  const top = "/" + (ret.split("?")[0].split("/")[1] ?? "");
  const listable = ["/", "/issues", "/communities", "/solutions", "/pilots", "/regulations", "/evidence", "/organisations", "/monthly", "/charts", "/actions", "/review", "/changes", "/reports", "/search", "/proposals", "/committee", "/help"];
  revalidatePath("/", "layout");
  redirect(listable.includes(top) ? top : "/");
}

// ------------------------------------------------------------------ entity create / update
export async function saveEntity(form: FormData) {
  const user = await requireUser();
  const type = str(form, "_type");
  const id = str(form, "_id");
  const spec = ENTITIES[type];
  if (!spec) redirect("/?error=unknown");
  const isCreate = id === "";
  const returnTo = safePath(form.get("_return"), isCreate ? "/" : "/");
  let target = returnTo;
  try {
    target = await withUser(user.id, async (db) => {
      const vocab = await loadVocab(db);
      const { values, errors } = parseEntityForm(spec, form, vocab, isCreate);
      if (errors.length) throw Object.assign(new Error(errors.join(" | ")), { userMessage: errors.join(" | ") });
      if (isCreate) {
        const sharing: Sharing = str(form, "_sharing") === "restricted" ? "restricted" : "team";
        const rid = await createRecord(db, spec.table, sharing);
        const code = await allocateCode(db, spec, values);
        // omit empty values so database defaults (e.g. jurisdiction 'EU', 'not_assessed') apply
        const provided = Object.fromEntries(Object.entries(values).filter(([, x]) => x !== null && x !== undefined));
        // new top-level records belong to the workspace selected in the header (questions follow their parent issue)
        const ws = WS_TABLES.has(spec.table) ? { workspace: (await db.query("select app.current_ws() as w")).rows[0].w } : {};
        await insertRow(db, spec.table, rid, { ...provided, ...ws, code });
        // optional links supplied with the create form (e.g. evidence → issues 03 and 19)
        for (const issueId of form.getAll("_link_issue").map(String).filter(isUuid)) {
          const linkKind = type === "evidence" ? "evidence_issue" : type === "solution" ? "solution_issue" : type === "pilot" ? "pilot_issue" : type === "precedent" ? "precedent_issue" : null;
          if (!linkKind) continue;
          const spec2 = LINKS[linkKind];
          const lid = await createRecord(db, spec2.table, sharing);
          const extra: Record<string, unknown> = linkKind === "evidence_issue" ? { stance: ["supports", "contradicts", "context"].includes(str(form, "_stance")) ? str(form, "_stance") : "context" } : {};
          await insertRow(db, spec2.table, lid, { [spec2.a]: rid, [spec2.b]: issueId, ...extra });
        }
        for (const sourceId of form.getAll("_link_source").map(String).filter(isUuid)) {
          const linkKind = type === "evidence" ? "evidence_source" : type === "solution" ? "solution_source" : null;
          if (!linkKind) continue;
          const spec2 = LINKS[linkKind];
          const lid = await createRecord(db, spec2.table, sharing);
          await insertRow(db, spec2.table, lid, { [spec2.a]: rid, [spec2.b]: sourceId, locator: str(form, "_locator") || null });
        }
        return spec.path(code);
      }
      // update: readiness changes require a rationale and create an assessment history entry
      if ((type === "issue" || type === "sub_issue") && "readiness" in values) {
        const cur = await db.query(`select readiness, code from app.${spec.table} where id=$1`, [id]);
        if (!cur.rowCount) throw Object.assign(new Error("not found"), { userMessage: "Record not available." });
        if (cur.rows[0].readiness !== values.readiness) {
          const rationale = str(form, "_readiness_rationale");
          if (!rationale) throw Object.assign(new Error("rationale"), { userMessage: "A rationale is required when readiness changes." });
          const aid = await createRecord(db, "assessments", "team");
          await insertRow(db, "assessments", aid, {
            [type === "issue" ? "issue_id" : "sub_issue_id"]: id, dimension: "readiness", value: values.readiness,
            previous_value: cur.rows[0].readiness, rationale, scope: str(form, "_readiness_scope") || null, assessor_id: user.id,
            approval_state: type === "issue" && values.readiness_approval === "approved" ? "approved" : "provisional",
          });
        }
      }
      const n = await updateRow(db, spec.table, id, values);
      if (!n) throw Object.assign(new Error("denied"), { userMessage: "You are not authorised to edit this record." });
      const code = (await db.query(`select code from app.${spec.table} where id=$1`, [id])).rows[0]?.code;
      return code ? spec.path(code) : returnTo;
    });
  } catch (e) {
    const msg = (e as { userMessage?: string }).userMessage ?? safeError(e);
    redirect(back(returnTo, { error: msg }));
  }
  revalidatePath("/", "layout");
  redirect(back(target, { saved: "1" }));
}

// ------------------------------------------------------------------ links
export async function addLink(form: FormData) {
  const user = await requireUser();
  const kind = str(form, "_kind");
  const spec = LINKS[kind];
  const returnTo = safePath(form.get("_return"));
  const a = str(form, "a"), b = str(form, "b");
  if (!spec || !isUuid(a) || !isUuid(b)) redirect(back(returnTo, { error: "Select a record to link." }));
  try {
    await withUser(user.id, async (db) => {
      const values: Record<string, unknown> = { [spec.a]: a, [spec.b]: b, ...(spec.fixed ?? {}) };
      for (const k of spec.extra ?? []) {
        const v = str(form, k);
        if (!v) continue;
        if (spec.enums?.[k] && !spec.enums[k].includes(v)) throw new Error("invalid");
        values[k] = v.slice(0, 5000);
      }
      const sharing: Sharing = str(form, "_sharing") === "restricted" ? "restricted" : "team";
      const lid = await createRecord(db, spec.table, sharing);
      await insertRow(db, spec.table, lid, values);
    });
  } catch (e) {
    redirect(back(returnTo, { error: safeError(e) }));
  }
  revalidatePath("/", "layout");
  redirect(back(returnTo, { saved: "1" }));
}

export async function removeLink(form: FormData) {
  const user = await requireUser();
  const spec = LINKS[str(form, "_kind")];
  const id = str(form, "_id");
  const returnTo = safePath(form.get("_return"));
  if (!spec || !isUuid(id)) redirect(returnTo);
  let n = 0;
  try {
    n = await withUser(user.id, async (db) => {
      await db.query("select app.log_event('link.remove', $1, $2)", [spec.table, id]);
      return (await db.query(`delete from app.${spec.table} where id = $1`, [id])).rowCount ?? 0;
    });
  } catch (e) {
    redirect(back(returnTo, { error: safeError(e) }));
  }
  redirect(back(returnTo, n ? { saved: "1" } : { error: "You are not authorised to remove this link." }));
}

// ------------------------------------------------------------------ challenges (never overwrite the assessment)
export async function createChallenge(form: FormData) {
  const user = await requireUser();
  const targetCol = str(form, "_target_col");
  const targetId = str(form, "_target_id");
  const returnTo = safePath(form.get("_return"));
  if (!["issue_id", "sub_issue_id", "solution_id", "pilot_id"].includes(targetCol) || !isUuid(targetId)) redirect(returnTo);
  const statement = str(form, "statement");
  if (!statement) redirect(back(returnTo, { error: "A challenge statement is required." }));
  try {
    await withUser(user.id, async (db) => {
      const sharing: Sharing = str(form, "_sharing") === "restricted" ? "restricted" : "team";
      const id = await createRecord(db, "challenges", sharing);
      const code = (await db.query("select app.next_code('CH',4,'-') as c")).rows[0].c;
      await insertRow(db, "challenges", id, {
        code, [targetCol]: targetId, statement, target_field: str(form, "target_field") || null,
        evidence: str(form, "evidence") || null, proposed_correction: str(form, "proposed_correction") || null,
        conflict_declaration: str(form, "conflict_declaration") || null,
      });
      await db.query("update app.records set review_status = 'submitted' where id = $1", [id]);
    });
  } catch (e) {
    redirect(back(returnTo, { error: safeError(e) }));
  }
  redirect(back(returnTo, { saved: "challenge" }));
}

// ------------------------------------------------------------------ record envelope: review, sharing, disclosure
export async function setReviewStatus(form: FormData) {
  const user = await requireUser();
  const id = str(form, "_id");
  const status = str(form, "review_status");
  const returnTo = safePath(form.get("_return"));
  try {
    const n = await withUser(user.id, async (db) =>
      (await db.query("update app.records set review_status = $2, updated_by = app.current_user_id() where id = $1 and app.can_edit(id)", [id, status])).rowCount ?? 0);
    if (!n) redirect(back(returnTo, { error: "You are not authorised to change the review status." }));
  } catch (e) {
    if ((e as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw e;
    redirect(back(returnTo, { error: safeError(e) }));
  }
  redirect(back(returnTo, { saved: "1" }));
}

export async function grantAccess(form: FormData) {
  const user = await requireUser();
  const id = str(form, "_id");
  const principal = str(form, "principal"); // "user:<uuid>" | "group:<uuid>"
  const level = Number(str(form, "level"));
  const returnTo = `/records/${id}/sharing`;
  const [kind, pid] = principal.split(":");
  if (!isUuid(id) || !isUuid(pid ?? "") || !["user", "group"].includes(kind) || ![1, 2, 3].includes(level)) redirect(back(returnTo, { error: "Invalid grant." }));
  try {
    await withUser(user.id, (db) =>
      db.query(
        `insert into app.record_permissions(record_id, ${kind === "user" ? "user_id" : "group_id"}, level, granted_by) values ($1,$2,$3,app.current_user_id())
         on conflict (record_id, ${kind === "user" ? "user_id" : "group_id"}) where ${kind === "user" ? "user_id" : "group_id"} is not null do update set level = excluded.level`,
        [id, pid, level]));
  } catch (e) {
    redirect(back(returnTo, { error: safeError(e) }));
  }
  redirect(back(returnTo, { saved: "1" }));
}

export async function revokeAccess(form: FormData) {
  const user = await requireUser();
  const id = str(form, "_id");
  const permId = str(form, "_perm");
  const returnTo = `/records/${id}/sharing`;
  let n = 0;
  try {
    n = await withUser(user.id, async (db) => (await db.query("delete from app.record_permissions where id = $1 and record_id = $2", [permId, id])).rowCount ?? 0);
  } catch (e) {
    redirect(back(returnTo, { error: safeError(e) }));
  }
  redirect(back(returnTo, n ? { saved: "1" } : { error: "Not authorised." }));
}

export async function setDisclosure(form: FormData) {
  const user = await requireUser();
  const id = str(form, "_id");
  const returnTo = `/records/${id}/sharing`;
  const access = str(form, "access_level");
  const attr = str(form, "attribution_permission");
  const derived = str(form, "derived_publication_permission");
  const okP = (v: string) => ["not_granted", "granted", "not_applicable"].includes(v);
  if (!["internal", "community", "restricted"].includes(access) || !okP(attr) || !okP(derived)) redirect(back(returnTo, { error: "Invalid value." }));
  try {
    await withUser(user.id, (db) =>
      db.query("update app.records set access_level=$2, attribution_permission=$3, derived_publication_permission=$4 where id=$1", [id, access, attr, derived]));
  } catch (e) {
    redirect(back(returnTo, { error: safeError(e) }));
  }
  redirect(back(returnTo, { saved: "1" }));
}

// ------------------------------------------------------------------ reports
export async function saveReportSnapshot(form: FormData) {
  const user = await requireUser();
  const template = str(form, "template");
  const title = str(form, "title").slice(0, 300);
  const audience = str(form, "audience").slice(0, 200) || "Internal – named recipients";
  const narrative = str(form, "narrative").slice(0, 20000);
  const returnTo = safePath(form.get("_return"), "/reports");
  let code = "";
  try {
    const { buildReport } = await import("@/lib/reports");
    code = await withUser(user.id, async (db) => {
      const report = await buildReport(db, template, str(form, "param"));
      if (!report) throw new Error("report not available");
      const id = await createRecord(db, "report_snapshots", "restricted");
      const c = (await db.query("select app.next_code('RPT',4,'-') as c")).rows[0].c;
      await insertRow(db, "report_snapshots", id, {
        code: c, template, title: title || report.title, audience, parameters: JSON.stringify({ param: str(form, "param") }),
        content: JSON.stringify({ ...report, narrative }), included_record_ids: report.recordIds,
      });
      return c;
    });
  } catch (e) {
    redirect(back(returnTo, { error: safeError(e) }));
  }
  redirect(`/reports/snapshots/${code}`);
}

// ------------------------------------------------------------------ administration (roles never confer content access)
export async function inviteUser(form: FormData) {
  const user = await requireUser();
  const email = str(form, "email").toLowerCase();
  const name = str(form, "display_name");
  const affiliation = str(form, "affiliation") || null;
  const roles = [...new Set(form.getAll("roles").map(String))];
  const allowed = ["coordinator", "researcher", "reviewer", "publisher", "contributor", "importer", "admin", "proposer", "committee"];
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !name || roles.some((r) => !allowed.includes(r))) redirect("/admin?error=Invalid+invitation");
  const token = newToken();
  try {
    await withUser(user.id, async (db) => {
      const u = await db.query<{ id: string }>("insert into app.users(email, display_name, affiliation, status) values ($1,$2,$3,'invited') returning id", [email, name, affiliation]);
      for (const r of roles) await db.query("insert into app.role_grants(user_id, role, granted_by) values ($1,$2,app.current_user_id())", [u.rows[0].id, r]);
      // readers, proposers and committee members read through the Readers group (a role never gives access to content)
      if (str(form, "reader") === "yes" || roles.includes("proposer") || roles.includes("committee")) await db.query("insert into app.group_members(group_id, user_id, added_by) select id, $1, app.current_user_id() from app.groups where slug = 'readers' on conflict do nothing", [u.rows[0].id]);
      await db.query("select app.create_invitation($1,$2,$3)", [u.rows[0].id, sha256(token), 72]);
    });
  } catch (e) {
    redirect(`/admin?error=${encodeURIComponent(safeError(e))}`);
  }
  // shown once to the administrator; no e-mail is sent (no external services in Phase A)
  redirect(`/admin?invite=${encodeURIComponent(token)}`);
}

export async function setUserRole(form: FormData) {
  const user = await requireUser();
  const uid = str(form, "user_id"), role = str(form, "role"), op = str(form, "op");
  try {
    await withUser(user.id, (db) =>
      op === "add"
        ? db.query("insert into app.role_grants(user_id, role, granted_by) values ($1,$2,app.current_user_id()) on conflict do nothing", [uid, role])
        : db.query("delete from app.role_grants where user_id=$1 and role=$2", [uid, role]));
  } catch (e) {
    redirect(`/admin?error=${encodeURIComponent(safeError(e))}`);
  }
  redirect("/admin?saved=1");
}

export async function setUserStatus(form: FormData) {
  const user = await requireUser();
  const uid = str(form, "user_id"), status = str(form, "status");
  if (!["active", "disabled"].includes(status)) redirect("/admin");
  try {
    await withUser(user.id, async (db) => {
      await db.query("update app.users set status=$2 where id=$1 and status in ('active','disabled')", [uid, status]);
      await db.query("select app.log_event('user.status', null, null, jsonb_build_object('user_id', $1::text, 'status', $2::text))", [uid, status]);
    });
  } catch (e) {
    redirect(`/admin?error=${encodeURIComponent(safeError(e))}`);
  }
  redirect("/admin?saved=1");
}

export async function setMembership(form: FormData) {
  const user = await requireUser();
  const gid = str(form, "group_id"), uid = str(form, "user_id"), op = str(form, "op");
  try {
    await withUser(user.id, (db) =>
      op === "add"
        ? db.query("insert into app.group_members(group_id, user_id, added_by) values ($1,$2,app.current_user_id()) on conflict do nothing", [gid, uid])
        : db.query("delete from app.group_members where group_id=$1 and user_id=$2", [gid, uid]));
  } catch (e) {
    redirect(`/admin?error=${encodeURIComponent(safeError(e))}`);
  }
  redirect("/admin?saved=1");
}

export async function createGroup(form: FormData) {
  const user = await requireUser();
  const name = str(form, "name");
  const kind = str(form, "kind");
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  if (!slug || !["team", "community", "organisation", "restricted"].includes(kind)) redirect("/admin?error=Invalid+group");
  try {
    await withUser(user.id, (db) => db.query("insert into app.groups(slug, name, kind, description) values ($1,$2,$3,$4)", [slug, name, kind, str(form, "description") || null]));
  } catch (e) {
    redirect(`/admin?error=${encodeURIComponent(safeError(e))}`);
  }
  redirect("/admin?saved=1");
}

// ------------------------------------------------------------------ publication (disabled publicly by default)
export async function proposeTaxonomyRelease(form: FormData) {
  const user = await requireUser();
  const ids = form.getAll("issue").map(String).filter(isUuid);
  const title = str(form, "title") || "EUMR implementation issue taxonomy";
  if (!ids.length) redirect("/publishing?error=Select+at+least+one+issue");
  let code = "";
  try {
    code = await withUser(user.id, async (db) => {
      // allow-listed public fields only: code, title, lead community name, definition
      const rows = await db.query(
        `select i.id, i.code, i.title, i.definition, c.name as community from app.issues i join app.communities c on c.id = i.lead_community_id
         where i.id = any($1::uuid[]) order by i.code`, [ids]);
      if (rows.rowCount !== ids.length) throw new Error("not authorised");
      const payload = { items: rows.rows.map((r) => ({ type: "issue", code: r.code, title: r.title, body: { community: r.community, definition: r.definition } })) };
      const id = await createRecord(db, "publication_requests", "restricted");
      const c = (await db.query("select app.next_code('PUB',3,'-') as c")).rows[0].c;
      await insertRow(db, "publication_requests", id, {
        code: c, kind: "taxonomy", title, summary: str(form, "summary") || null, payload: JSON.stringify(payload),
        source_record_ids: rows.rows.map((r) => r.id), redaction_notes: str(form, "redaction_notes") || null,
      });
      // other publishers need access to approve
      await db.query(`insert into app.record_permissions(record_id, user_id, level, granted_by)
        select $1, g.user_id, 2, app.current_user_id() from app.role_grants g where g.role='publisher' and g.user_id <> app.current_user_id()`, [id]);
      return c;
    });
  } catch (e) {
    redirect(`/publishing?error=${encodeURIComponent(safeError(e))}`);
  }
  redirect(`/publishing?saved=${code}`);
}

export async function approvePublication(form: FormData) {
  const user = await requireUser();
  const rid = str(form, "_id");
  const statement = str(form, "statement");
  if (!statement) redirect("/publishing?error=An+approval+statement+is+required");
  if (!user.roles.includes("publisher")) redirect("/publishing?error=Publisher+role+required");
  try {
    await withUser(user.id, async (db) => {
      const id = await createRecord(db, "publication_approvals", "team");
      await insertRow(db, "publication_approvals", id, { request_id: rid, approver_id: user.id, statement });
    });
  } catch (e) {
    redirect(`/publishing?error=${encodeURIComponent(safeError(e))}`);
  }
  redirect("/publishing?saved=approved");
}

export async function publishRelease(form: FormData) {
  const user = await requireUser();
  try {
    await withUser(user.id, (db) => db.query("select app.publish_request($1)", [str(form, "_id")]));
  } catch (e) {
    redirect(`/publishing?error=${encodeURIComponent(safeError(e))}`);
  }
  redirect("/publishing?saved=published");
}

export async function withdrawRelease(form: FormData) {
  const user = await requireUser();
  try {
    await withUser(user.id, (db) => db.query("select app.withdraw_release($1)", [str(form, "_id")]));
  } catch (e) {
    redirect(`/publishing?error=${encodeURIComponent(safeError(e))}`);
  }
  redirect("/publishing?saved=withdrawn");
}

export async function whoami() {
  return getCurrentUser();
}

// ------------------------------------------------------------------ Commission acts: dated events (consultation, adoption, OJ… kept separate)
const EVENT_KINDS = ["proposal", "agreement", "consultation", "parliament_position", "council_adoption", "adoption", "oj_publication", "entry_into_force", "application", "other"];
export async function addInstrumentEvent(form: FormData) {
  const user = await requireUser();
  const instrumentId = str(form, "instrument_id");
  const returnTo = safePath(form.get("_return"), "/acts");
  const kind = str(form, "event_kind"), date = str(form, "event_date"), dateStatus = str(form, "date_status");
  if (!isUuid(instrumentId) || !EVENT_KINDS.includes(kind) || !["actual", "planned", "provisional"].includes(dateStatus) || (date && !/^\d{4}-\d{2}-\d{2}$/.test(date))) {
    redirect(back(returnTo, { error: "Choose an event type, a date status and a date as YYYY-MM-DD (or leave the date empty)." }));
  }
  if (dateStatus === "actual" && !date) redirect(back(returnTo, { error: "An actual event needs its date." }));
  try {
    await withUser(user.id, async (db) => {
      const id = await createRecord(db, "instrument_events", "team");
      const url = str(form, "source_url");
      await insertRow(db, "instrument_events", id, { instrument_id: instrumentId, event_kind: kind, event_date: date || null, date_status: dateStatus,
        source_url: url && /^https?:\/\//i.test(url) ? url.slice(0, 1000) : null, note: str(form, "note").slice(0, 2000) || null });
    });
  } catch (e) {
    redirect(back(returnTo, { error: safeError(e) }));
  }
  revalidatePath("/acts", "layout");
  redirect(back(returnTo, { saved: "1" }));
}
