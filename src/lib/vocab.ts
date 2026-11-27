import type { Db } from "./db";

export type Term = { vocab: string; code: string; label: string; definition: string | null; sort_order: number };
export type VocabMap = Map<string, Term[]>;

export async function loadVocab(db: Db): Promise<VocabMap> {
  const r = await db.query<Term>("select vocab, code, label, definition, sort_order from app.vocab_terms where active order by vocab, sort_order, code");
  const m: VocabMap = new Map();
  for (const t of r.rows) {
    if (!m.has(t.vocab)) m.set(t.vocab, []);
    m.get(t.vocab)!.push(t);
  }
  return m;
}

export function label(v: VocabMap, vocab: string, code: string | null | undefined): string {
  if (code == null || code === "") return "Not assessed";
  return v.get(vocab)?.find((t) => t.code === code)?.label ?? code;
}

export function labels(v: VocabMap, vocab: string, codes: string[] | null | undefined): string {
  if (!codes || codes.length === 0) return "Not assessed";
  return codes.map((c) => label(v, vocab, c)).join("; ");
}

export const isValid = (v: VocabMap, vocab: string, code: string) => !!v.get(vocab)?.some((t) => t.code === code);
