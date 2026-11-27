/**
 * Spreadsheet-safe export helpers.
 * - Formula injection: any text starting with = + - @ TAB or CR is prefixed with an apostrophe.
 * - Codes are always written as text so leading zeros (e.g. "01", "01.02") survive.
 */
const DANGEROUS = /^[=+\-@\t\r]/;

export function neutralise(v: unknown): string {
  if (v == null) return "";
  const s = Array.isArray(v) ? v.join("; ") : String(v);
  return DANGEROUS.test(s) ? `'${s}` : s;
}

export function toCsv(headers: string[], rows: unknown[][], preamble: string[] = []): string {
  const esc = (s: string) => (/[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = [...preamble.map((p) => esc(neutralise(p))), headers.map((h) => esc(neutralise(h))).join(",")];
  for (const r of rows) lines.push(r.map((c) => esc(neutralise(c))).join(","));
  return "﻿" + lines.join("\r\n") + "\r\n";
}

export async function toXlsx(sheetName: string, headers: string[], rows: unknown[][], preamble: string[] = []): Promise<Buffer> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "EUMR Knowledge Hub (private prototype)";
  const ws = wb.addWorksheet(sheetName.slice(0, 31));
  for (const p of preamble) ws.addRow([neutralise(p)]);
  if (preamble.length) ws.addRow([]);
  const hr = ws.addRow(headers.map(neutralise));
  hr.font = { bold: true };
  for (const r of rows) {
    const row = ws.addRow(r.map((c) => (typeof c === "number" ? c : neutralise(c))));
    row.eachCell((cell) => {
      if (typeof cell.value === "string") cell.numFmt = "@"; // text format keeps leading zeros
    });
  }
  ws.columns.forEach((c) => (c.width = 24));
  return Buffer.from(await wb.xlsx.writeBuffer());
}
