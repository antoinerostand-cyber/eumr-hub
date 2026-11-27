import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { login } from "@/server/actions";

const ERRORS: Record<string, string> = {
  invalid: "Sign-in failed. Check your e-mail and password.",
  throttled: "Too many attempts. Try again in 15 minutes.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  if (await getCurrentUser()) redirect("/");
  const sp = await searchParams;
  return (
    <div style={{ maxWidth: 420, margin: "60px auto" }}>
      <h1>EUMR Implementation Knowledge Hub</h1>
      <p className="lede">Private, invitation-only research workspace. Accounts are created by invitation.</p>
      {sp.error && <p className="flash err" role="alert">{ERRORS[sp.error] ?? "Sign-in failed."}</p>}
      {sp.accepted && <p className="flash ok">Password set. You can now sign in.</p>}
      <form action={login} className="card">
        <div className="field"><label htmlFor="email">E-mail</label><input id="email" name="email" type="email" autoComplete="username" required /></div>
        <div className="field" style={{ marginTop: 10 }}><label htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete="current-password" required /></div>
        <div className="actions"><button type="submit">Sign in</button></div>
      </form>
      <p className="small muted">The platform is not a regulator, certification scheme or registry. It does not certify compliance.</p>
    </div>
  );
}
