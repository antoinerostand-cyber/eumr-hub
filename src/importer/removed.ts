/** Remove the codes of removed issues from a comma-separated list of issue IDs ("01,05,17" → "01"), keeping its separator. */
export function stripIssueCodes(raw: string | null | undefined, removed: Set<string>): string | null {
  if (raw == null) return null;
  const sep = /,\s/.test(raw) ? ", " : ",";
  const parts = raw.split(",").map((x) => x.trim()).filter(Boolean);
  const kept = parts.filter((x) => !removed.has(x));
  return kept.length === parts.length ? raw : kept.join(sep) || null;
}
