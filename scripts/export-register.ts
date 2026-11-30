/**
 * Writes the full register as a v04-format workbook (owner role: everything, no RLS filter).
 *   npm run export:register                    → exports/EUMR_Register_export_<date>.xlsx
 *   npm run export:register -- --out file.xlsx (or: npx tsx scripts/export-register.ts --out file.xlsx)
 */
import fs from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { loadEnv } from "./env";
import { buildRegisterSheets, registerFileName, registerWorkbook } from "../src/lib/exportRegister";

loadEnv();

export async function exportRegister(out: string, connectionString = process.env.DATABASE_OWNER_URL!, workspace = "og") {
  const c = new Client({ connectionString });
  await c.connect();
  try {
    const sheets = await buildRegisterSheets(c as never, { workspace });
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, await registerWorkbook(sheets));
    return sheets;
  } finally {
    await c.end();
  }
}

if (process.argv[1] && process.argv[1].endsWith("export-register.ts")) {
  const i = process.argv.indexOf("--out");
  const w = process.argv.indexOf("--workspace");
  const ws = w > -1 ? process.argv[w + 1] : "og";
  const out = i > -1 ? process.argv[i + 1] : path.join("exports", registerFileName(new Date(), ws));
  exportRegister(out, undefined, ws).then((sheets) => {
    for (const s of sheets) console.log(`${s.name.padEnd(22)} ${s.rows.length} rows`);
    console.log(`\nWritten: ${out}`);
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
