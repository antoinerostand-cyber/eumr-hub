import { withSystem } from "@/lib/db";
import { sha256 } from "@/lib/passwords";
import { acceptInvitation } from "@/server/actions";

const ERRORS: Record<string, string> = {
  mismatch: "Passwords do not match.",
  policy: "Password must be at least 12 characters.",
  invalid: "This invitation is invalid or has expired.",
};

export default async function InvitePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string>> }) {
  const { token } = await params;
  const sp = await searchParams;
  const inv = await withSystem(async (db) => (await db.query("select * from app.invitation_user($1)", [sha256(token)])).rows[0]);
  return (
    <div style={{ maxWidth: 460, margin: "60px auto" }}>
      <h1>Accept invitation</h1>
      {!inv ? (
        <p className="flash err">This invitation is invalid or has expired.</p>
      ) : (
        <>
          <p className="lede">Welcome, {inv.display_name}. Set a password for {inv.email}.</p>
          {sp.error && <p className="flash err" role="alert">{ERRORS[sp.error] ?? "Error."}</p>}
          <form action={acceptInvitation} className="card">
            <input type="hidden" name="token" value={token} />
            <div className="field"><label htmlFor="p1">New password (min. 12 characters)</label><input id="p1" name="password" type="password" autoComplete="new-password" required minLength={12} /></div>
            <div className="field" style={{ marginTop: 10 }}><label htmlFor="p2">Confirm password</label><input id="p2" name="confirm" type="password" autoComplete="new-password" required minLength={12} /></div>
            <div className="actions"><button type="submit">Set password</button></div>
          </form>
        </>
      )}
    </div>
  );
}
