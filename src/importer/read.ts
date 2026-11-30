/**
 * Minimal, namespace-aware SpreadsheetML (.xlsx) reader.
 *
 * Why not ExcelJS: the supplied workbook is produced by the Open XML SDK (prefixed `x:` elements,
 * absolute relationship targets, UTF-8 BOM), which ExcelJS cannot read. This reader uses JSZip and
 * fast-xml-parser with namespace prefixes removed, keeps every text cell as a STRING (leading zeros
 * preserved), never evaluates formulas and reads columns by header NAME, not by position.
 */
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { XMLParser } from "fast-xml-parser";

export type CellValue = string | number | null;
export type RawRow = { sheet: string; row: number; values: Record<string, CellValue> };
export type SheetData = { name: string; headerRow: number; headers: string[]; rows: RawRow[]; formulaCells: string[]; mergedRanges: string[] };
export type WorkbookData = { sheets: Map<string, SheetData>; sheetNames: string[]; packageNotes: string[] };

type XNode = Record<string, unknown>;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
  textNodeName: "#text",
  isArray: (name) => ["sheet", "Relationship", "row", "c", "si", "r", "mergeCell"].includes(name),
});

const asArray = <T>(v: T | T[] | undefined): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);

/** Text content of a string node, a <t> node, or a node containing runs <r><t/></r>. */
export function textOf(node: unknown): string {
  if (node == null) return "";
  if (typeof node === "string") return node;
  if (typeof node === "number") return String(node);
  const n = node as XNode;
  if (n["#text"] !== undefined) return String(n["#text"]);
  if (n["t"] !== undefined) return textOf(n["t"]);
  if (n["r"] !== undefined) return asArray(n["r"] as XNode[]).map((r) => textOf(r)).join("");
  return "";
}

/** "AB12" -> { col: 28, row: 12 } */
export function decodeAddress(a: string): { col: number; row: number } {
  const m = a.match(/^([A-Z]+)(\d+)$/);
  if (!m) throw new Error(`bad cell address ${a}`);
  let col = 0;
  for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64);
  return { col, row: Number(m[2]) };
}

export const colName = (n: number) => {
  let s = "";
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

function resolveTarget(baseDir: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  return path.posix.normalize(path.posix.join(baseDir, target));
}

async function readXml(zip: JSZip, name: string): Promise<XNode | null> {
  const f = zip.file(name);
  if (!f) return null;
  let s = await f.async("string");
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  return parser.parse(s) as XNode;
}

type Cell = { value: CellValue; formula: boolean; cached: CellValue };
type Grid = Map<number, Map<number, Cell>>;

export async function readSheets(buf: Buffer): Promise<{ sheets: Map<string, Grid>; merged: Map<string, string[]>; order: string[]; notes: string[] }> {
  const zip = await JSZip.loadAsync(buf);
  const notes: string[] = [];
  const rels = await readXml(zip, "_rels/.rels");
  const officeDoc = asArray((rels?.["Relationships"] as XNode)?.["Relationship"] as XNode[]).find((r) =>
    String(r["@_Type"]).endsWith("/officeDocument"),
  );
  if (!officeDoc) throw new Error("Not a SpreadsheetML package: officeDocument relationship missing");
  if (String(officeDoc["@_Target"]).startsWith("/")) notes.push("Package uses absolute relationship targets (supported)");
  const wbPath = resolveTarget("", String(officeDoc["@_Target"]));
  const wbDir = path.posix.dirname(wbPath);
  const wbXml = await readXml(zip, wbPath);
  const wbRels = await readXml(zip, `${wbDir}/_rels/${path.posix.basename(wbPath)}.rels`);
  const relMap = new Map<string, XNode>();
  for (const r of asArray((wbRels?.["Relationships"] as XNode)?.["Relationship"] as XNode[])) relMap.set(String(r["@_Id"]), r);

  // shared strings (may be empty when the producer writes inline/plain strings)
  const sstRel = [...relMap.values()].find((r) => String(r["@_Type"]).endsWith("/sharedStrings"));
  const shared: string[] = [];
  if (sstRel) {
    const sst = await readXml(zip, resolveTarget(wbDir, String(sstRel["@_Target"])));
    for (const si of asArray((sst?.["sst"] as XNode)?.["si"] as XNode[])) shared.push(textOf(si));
  }

  const sheets = new Map<string, Grid>();
  const merged = new Map<string, string[]>();
  const order: string[] = [];
  const sheetEls = asArray(((wbXml?.["workbook"] as XNode)?.["sheets"] as XNode)?.["sheet"] as XNode[]);
  for (const s of sheetEls) {
    const name = String(s["@_name"]);
    const rid = String(s["@_id"]);
    const rel = relMap.get(rid);
    if (!rel) {
      notes.push(`Sheet "${name}": relationship ${rid} missing`);
      continue;
    }
    const ws = await readXml(zip, resolveTarget(wbDir, String(rel["@_Target"])));
    const worksheet = ws?.["worksheet"] as XNode;
    const grid: Grid = new Map();
    for (const row of asArray((worksheet?.["sheetData"] as XNode)?.["row"] as XNode[])) {
      for (const c of asArray(row["c"] as XNode[])) {
        const { col, row: rn } = decodeAddress(String(c["@_r"]));
        const t = String(c["@_t"] ?? "n");
        const hasFormula = c["f"] !== undefined;
        const raw = c["v"] === undefined ? undefined : textOf(c["v"]);
        let value: CellValue = null;
        let cached: CellValue = null;
        if (hasFormula) {
          // cached result written by the spreadsheet application; read for reconciliation only, never computed
          if (t === "str" || t === "e") cached = raw ?? null;
          else if (t === "s" && raw !== undefined) cached = shared[Number(raw)] ?? null;
          else if (t === "b") cached = raw === "1" ? "TRUE" : "FALSE";
          else if (raw !== undefined && raw !== "") cached = Number.isFinite(Number(raw)) ? Number(raw) : raw;
        }
        if (!hasFormula) {
          if (t === "s" && raw !== undefined) value = shared[Number(raw)] ?? null;
          else if (t === "inlineStr") value = textOf(c["is"]);
          else if (t === "str" || t === "e" || t === "d") value = raw ?? null;
          else if (t === "b") value = raw === "1" ? "TRUE" : "FALSE";
          else if (raw !== undefined && raw !== "") value = Number.isFinite(Number(raw)) ? Number(raw) : raw;
        }
        if (!grid.has(rn)) grid.set(rn, new Map());
        grid.get(rn)!.set(col, { value, formula: hasFormula, cached });
      }
    }
    merged.set(name, asArray((worksheet?.["mergeCells"] as XNode)?.["mergeCell"] as XNode[]).map((m) => String(m["@_ref"])));
    sheets.set(name, grid);
    order.push(name);
  }
  return { sheets, merged, order, notes };
}

/**
 * `referenceSheets`: sheets whose formula cells are reported with their CACHED results (as produced by the
 * spreadsheet application). Used only to reconcile the app's own calculations; formulas are never executed.
 */
export async function readWorkbookBuffer(buf: Buffer, expected: Record<string, string[]>, referenceSheets: string[] = []): Promise<WorkbookData> {
  const { sheets: grids, merged, order, notes } = await readSheets(buf);
  const sheets = new Map<string, SheetData>();
  for (const name of order) {
    const grid = grids.get(name)!;
    const formulaCells: string[] = [];
    for (const [r, cols] of grid) for (const [c, cell] of cols) if (cell.formula) formulaCells.push(`${colName(c)}${r}`);
    const req = expected[name];
    const mergedRanges = merged.get(name) ?? [];
    if (!req) {
      sheets.set(name, { name, headerRow: 0, headers: [], rows: [], formulaCells, mergedRanges });
      continue;
    }
    let headerRow = -1;
    const maxRow = Math.max(0, ...grid.keys());
    for (let r = 1; r <= Math.min(10, maxRow); r++) {
      const texts = new Set([...(grid.get(r)?.values() ?? [])].map((c) => (typeof c.value === "string" ? c.value.trim() : "")));
      if (req.every((h) => texts.has(h))) {
        headerRow = r;
        break;
      }
    }
    if (headerRow === -1) {
      sheets.set(name, { name, headerRow: -1, headers: [], rows: [], formulaCells, mergedRanges });
      continue;
    }
    const cols = new Map<number, string>();
    for (const [c, cell] of grid.get(headerRow)!) if (typeof cell.value === "string" && cell.value.trim()) cols.set(c, cell.value.trim());
    const rows: RawRow[] = [];
    for (let r = headerRow + 1; r <= maxRow; r++) {
      const line = grid.get(r);
      if (!line) continue;
      const values: Record<string, CellValue> = {};
      let any = false;
      for (const [c, h] of cols) {
        const cell = line.get(c);
        const v = (cell?.formula && referenceSheets.includes(name) ? cell.cached : cell?.value) ?? null;
        values[h] = typeof v === "string" && v.trim() === "" ? null : v;
        if (values[h] != null) any = true;
      }
      if (any) rows.push({ sheet: name, row: r, values });
    }
    sheets.set(name, { name, headerRow, headers: [...cols.values()], rows, formulaCells, mergedRanges });
  }
  return { sheets, sheetNames: order, packageNotes: notes };
}

export const readWorkbook = (file: string, expected: Record<string, string[]>, referenceSheets: string[] = []) =>
  readWorkbookBuffer(fs.readFileSync(file), expected, referenceSheets);
