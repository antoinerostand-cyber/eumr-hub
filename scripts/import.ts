/**
 * Usage:
 *   npm run import -- --file data/RP_EUMR_Implementation_Register.xlsx            (dry-run, default)
 *   npm run import -- --file data/RP_EUMR_Implementation_Register.xlsx --commit   (explicit commit)
 *   add --verbose to print every log line; --report <path> to save the markdown report
 */
import fs from "node:fs";
import { loadEnv } from "./env";
import { formatSummary, runImport } from "../src/importer/apply";

loadEnv();

function arg(name: string) {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function main() {
  const file = arg("--file") ?? "data/RP_EUMR_Implementation_Register.xlsx";
  if (!fs.existsSync(file)) throw new Error(`Workbook not found: ${file}`);
  const s = await runImport({ file, commit: process.argv.includes("--commit"), connectionString: process.env.DATABASE_OWNER_URL! });
  const text = formatSummary(s, process.argv.includes("--verbose"));
  console.log(text);
  const report = arg("--report");
  if (report) fs.writeFileSync(report, formatSummary(s, true) + "\n");
  if (!s.committed && process.argv.includes("--commit")) process.exit(2);
  if (!process.argv.includes("--commit")) console.log("\nDry-run only. Re-run with --commit to apply.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
