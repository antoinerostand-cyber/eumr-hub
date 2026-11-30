/** Locate PostgreSQL client tools (pg_dump / pg_restore) on Linux, macOS and Windows. */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

export function findPgTool(name: "pg_dump" | "pg_restore"): string {
  const exe = process.platform === "win32" ? `${name}.exe` : name;
  // 1. explicit folder, e.g. PG_BIN=C:\Program Files\PostgreSQL\17\bin
  if (process.env.PG_BIN && fs.existsSync(path.join(process.env.PG_BIN, exe))) return path.join(process.env.PG_BIN, exe);
  // 2. standard Windows installer folders, newest version first (client must not be older than the server)
  if (process.platform === "win32") {
    for (const base of [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], "C:\\Program Files"].filter(Boolean) as string[]) {
      const root = path.join(base, "PostgreSQL");
      if (!fs.existsSync(root)) continue;
      const versions = fs.readdirSync(root).filter((v) => fs.existsSync(path.join(root, v, "bin", exe))).sort((a, b) => parseFloat(b) - parseFloat(a));
      if (versions.length) return path.join(root, versions[0], "bin", exe);
    }
  }
  // 3. PATH
  try {
    const found = execFileSync(process.platform === "win32" ? "where" : "which", [name], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).split(/\r?\n/)[0].trim();
    if (found) return found;
  } catch { /* not on PATH */ }
  throw new Error(`${name} not found. Install PostgreSQL client tools or set PG_BIN to the folder that contains ${exe} (e.g. C:\\Program Files\\PostgreSQL\\17\\bin).`);
}

/** Connection settings passed through the environment, so the password never appears on a command line. */
export function pgEnv(url: string): NodeJS.ProcessEnv {
  const u = new URL(url);
  return {
    ...process.env, PGHOST: u.hostname, PGPORT: u.port || "5432", PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password), PGDATABASE: u.pathname.slice(1),
  };
}
