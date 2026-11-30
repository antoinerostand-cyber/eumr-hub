/**
 * Full backup of the database (schema + data + history + audit), on Windows, macOS or Linux.
 *   npm run db:backup                 → backups/eumr-<UTC time>.dump (+ .sha256 + readable Excel copy)
 *   npx tsx scripts/backup.ts --out D:\EUMR-backups
 *   add --no-excel to skip the Excel copy
 * The files contain confidential data: keep them on an encrypted, access-controlled drive, never in git or e-mail.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { loadEnv } from "./env";
import { findPgTool, pgEnv } from "./pgtools";
import { exportRegister } from "./export-register";

loadEnv();

export function sha256File(file: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

export async function backup(outDir: string, opts: { excel?: boolean; url?: string } = {}) {
  const url = opts.url ?? process.env.DATABASE_OWNER_URL!;
  fs.mkdirSync(outDir, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const file = path.join(outDir, `eumr-${stamp}.dump`);
  execFileSync(findPgTool("pg_dump"), ["--format=custom", "--no-owner", `--file=${file}`], { env: pgEnv(url), stdio: "inherit" });
  try { fs.chmodSync(file, 0o600); } catch { /* not supported on Windows */ }
  fs.writeFileSync(`${file}.sha256`, `${sha256File(file)}  ${path.basename(file)}\n`);
  const xlsx: string[] = [];
  if (opts.excel !== false) {
    for (const ws of ["og", "coal"]) {
      const f = path.join(outDir, `eumr-${stamp}-${ws === "coal" ? "coal" : "oil-gas"}-register.xlsx`);
      await exportRegister(f, url, ws);
      xlsx.push(f);
    }
  }
  return { file, xlsx, bytes: fs.statSync(file).size };
}

if (process.argv[1] && process.argv[1].endsWith("backup.ts")) {
  const i = process.argv.indexOf("--out");
  const out = i > -1 ? process.argv[i + 1] : process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : "backups";
  backup(out, { excel: !process.argv.includes("--no-excel") }).then((r) => {
    console.log(`Backup written: ${r.file} (${Math.round(r.bytes / 1024)} KB)`);
    console.log(`Checksum:       ${r.file}.sha256`);
    for (const x of r.xlsx) console.log(`Excel copy:     ${x}`);
    console.log("Keep these files private (they contain the whole register).");
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
