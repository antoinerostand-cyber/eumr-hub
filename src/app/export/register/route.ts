import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { requestWorkspace, withUser } from "@/lib/db";
import { buildRegisterSheets, registerFileName, registerWorkbook } from "@/lib/exportRegister";

/** Full register in the v04 workbook format. RLS applies: only records this user can read are written. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Unauthorised", { status: 401 });
  const ws = await requestWorkspace();
  const sheets = await withUser(user.id, async (db) => {
    const s = await buildRegisterSheets(db, { exportedBy: user.displayName });
    await db.query("select app.log_event('export', 'register', null, jsonb_build_object('sheets', $1::int, 'rows', $2::int))",
      [s.length, s.reduce((a, x) => a + x.rows.length, 0)]);
    return s;
  });
  const buf = await registerWorkbook(sheets);
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${registerFileName(new Date(), ws)}"`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    },
  });
}
