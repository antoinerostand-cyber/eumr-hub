import "./globals.css";
import Link from "next/link";
import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth";
import { logout } from "@/server/actions";

export const metadata: Metadata = {
  title: "EUMR Implementation Knowledge Hub (private prototype)",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

const NAV: [string, string][] = [
  ["/", "Dashboard"], ["/issues", "Issues"], ["/communities", "Communities"], ["/solutions", "Solutions"],
  ["/pilots", "Pilots"], ["/regulations", "Regulations"], ["/evidence", "Evidence"], ["/organisations", "Organisations"],
  ["/monthly", "Monthly review"], ["/charts", "Charts"], ["/actions", "Actions"], ["/review", "Review"], ["/changes", "Changes"], ["/reports", "Reports"],
];

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">Skip to content</a>
        {user && (
          <header className="top">
            <div className="bar">
              <Link href="/" className="brand">EUMR Implementation Knowledge Hub<small>PRIVATE PROTOTYPE · RESEARCH WORKSPACE</small></Link>
              <nav aria-label="Main">
                {NAV.map(([href, l]) => <Link key={href} href={href}>{l}</Link>)}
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
