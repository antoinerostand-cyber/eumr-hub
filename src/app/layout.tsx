import "./globals.css";
import Link from "next/link";
import type { Metadata } from "next";
import { canPropose, getCurrentUser, isCommittee } from "@/lib/auth";
import { logout } from "@/server/actions";
import { requestWorkspace } from "@/lib/db";
import { WorkspaceSwitch } from "@/components/WorkspaceSwitch";

const WS_LIST = [{ key: "og", name: "Oil & Gas" }, { key: "coal", name: "Coal" }];

export const metadata: Metadata = {
  title: "EUMR Implementation Knowledge Hub (private prototype)",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

const NAV: [string, string][] = [
  ["/", "Dashboard"], ["/issues", "Issues"], ["/communities", "Communities"], ["/solutions", "Solutions"],
  ["/pilots", "Pilots"], ["/regulations", "Regulations"], ["/evidence", "Evidence"], ["/organisations", "Organisations"],
  ["/monthly", "Monthly review"], ["/charts", "Charts"], ["/planning", "Back-planning"], ["/planning/year", "Year plan"], ["/acts", "Commission acts"], ["/actions", "Actions"], ["/review", "Review"], ["/changes", "Changes"], ["/reports", "Reports"],
];

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const ws = await requestWorkspace();
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">Skip to content</a>
        {user && (
          <header className="top">
            <div className="bar">
              <Link href="/" className="brand">EUMR Implementation Knowledge Hub<small>PRIVATE PROTOTYPE · {ws === "coal" ? "COAL" : "OIL & GAS"} WORKSPACE</small></Link>
              <WorkspaceSwitch current={ws} workspaces={WS_LIST} />
              <nav aria-label="Main">
                {NAV.map(([href, l]) => <Link key={href} href={href}>{l}</Link>)}
                {canPropose(user) && <Link href="/proposals">My proposals</Link>}
                {isCommittee(user) && <Link href="/committee">Committee</Link>}
                <Link href="/help">Help</Link>
                {user.roles.includes("publisher") && <Link href="/publishing">Publishing</Link>}
                {(user.roles.includes("admin") || user.roles.includes("importer")) && <Link href="/admin">Admin</Link>}
              </nav>
              <form className="search" action="/search" role="search">
                <label className="skip" htmlFor="q">Search</label>
                <input id="q" name="q" placeholder="Search…" />
              </form>
              <div className="user">
                <span>{user.displayName}</span>
                <form action={logout}><button type="submit">Sign out</button></form>
              </div>
            </div>
            <div className="private-band">Invitation-only workspace. Content is provisional, not a compliance determination, and not for public release. No AI or external services are used.</div>
          </header>
        )}
        <main id="main">{children}</main>
      </body>
    </html>
  );
}
