import { NextResponse, type NextRequest } from "next/server";

export function GET(req: NextRequest) {
  const issue = req.nextUrl.searchParams.get("issue");
  const org = req.nextUrl.searchParams.get("org");
  const url = req.nextUrl.clone();
  url.search = "";
  if (issue && /^\d{2,}$/.test(issue)) url.pathname = `/reports/issue/${issue}`;
  else if (org && /^ORG-\d+$/.test(org)) url.pathname = `/reports/organisation/${org}`;
  else url.pathname = "/reports";
  return NextResponse.redirect(url);
}
