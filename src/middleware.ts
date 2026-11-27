import { NextResponse, type NextRequest } from "next/server";

/**
 * Coarse gate only: no session cookie → redirect to /login. The real authentication and all
 * authorisation happen server-side per request (session lookup + database RLS).
 */
const OPEN = [/^\/login$/, /^\/invite\//, /^\/_next\//, /^\/favicon\.ico$/];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/public")) {
    if (process.env.PUBLIC_SITE_ENABLED !== "true") return new NextResponse("Not found", { status: 404 });
    return NextResponse.next();
  }
  if (OPEN.some((r) => r.test(pathname))) return NextResponse.next();
  if (!req.cookies.get("eumr_session")) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  const res = NextResponse.next();
  // private pages must never be stored by shared caches
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}

export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
