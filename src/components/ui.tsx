import Link from "next/link";
import type { ReactNode } from "react";
import { renderMarkdown } from "@/lib/markdown";
import { label, labels, type VocabMap } from "@/lib/vocab";

export function Readiness({ v, code, approval }: { v: VocabMap; code: string | null; approval?: string | null }) {
  const c = code ?? "not_assessed";
  const def = v.get("readiness")?.find((t) => t.code === c)?.definition ?? undefined;
  return (
    <span>
      <span className={`badge r-${c}`} title={def}>{label(v, "readiness", c)}</span>
      {approval !== "approved" && <> <span className="badge prov" title="Not yet approved by a reviewer">provisional</span></>}
    </span>
  );
}

export function VBadge({ v, vocab, code }: { v: VocabMap; vocab: string; code: string | null | undefined }) {
  const text = label(v, vocab, code);
  const def = v.get(vocab)?.find((t) => t.code === code)?.definition ?? undefined;
  return <span className={`badge ${!code || code === "not_assessed" || code === "unknown" ? "r-not_assessed" : ""}`} title={def}>{text}</span>;
}

export function VList({ v, vocab, codes }: { v: VocabMap; vocab: string; codes: string[] | null | undefined }) {
  if (!codes || !codes.length) return <span className="unknown">Not assessed</span>;
  return <span>{labels(v, vocab, codes)}</span>;
}

export function Access({ level }: { level: string }) {
  return <span className={`badge ${level}`}>{level === "internal" ? "Internal – research team" : level === "restricted" ? "Restricted" : "Contributor community"}</span>;
}

export function Text({ children, md }: { children?: string | null; md?: boolean }) {
  if (!children) return <span className="unknown">Unknown / not recorded</span>;
  if (md) return <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(children) }} />;
  return <span style={{ whiteSpace: "pre-wrap" }}>{children}</span>;
}

export function Flash({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const err = typeof sp.error === "string" ? sp.error : null;
  const saved = typeof sp.saved === "string" ? sp.saved : null;
  if (err) return <p className="flash err" role="alert">{err}</p>;
  if (saved) return <p className="flash ok" role="status">{saved === "challenge" ? "Challenge recorded and queued for review. The assessment was not changed." : "Saved."}</p>;
  return null;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="unknown">{children}</p>;
}

export function CodeLink({ href, code }: { href: string; code: string }) {
  return <Link className="code" href={href}>{code}</Link>;
}

export function Codes({ codes, base }: { codes: string[]; base: string }) {
  if (!codes?.length) return <span className="unknown">none linked</span>;
  return (
    <span>
      {codes.map((c, i) => (
        <span key={c}>{i > 0 && ", "}<Link className="code" href={`${base}/${c}`}>{c}</Link></span>
      ))}
    </span>
  );
}

export const fmtDate = (d: string | Date | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : "—");

export type SP = Record<string, string | string[] | undefined>;
export const one = (sp: SP, k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
export const filtersFrom = (sp: SP, keys: string[]) => Object.fromEntries(keys.map((k) => [k, one(sp, k)]).filter(([, v]) => v));
export const qs = (f: Record<string, string | undefined>) => {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) u.set(k, v);
  const s = u.toString();
  return s ? `?${s}` : "";
};

/** Multiline source list: public http(s) links rendered as links; private library links never exposed as public sources. */
export function SourceList({ text }: { text: string | null | undefined }) {
  const items = (text ?? "").split(/\n+/).map((s) => s.trim()).filter(Boolean);
  if (!items.length) return <span className="unknown">No source recorded</span>;
  return (
    <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
      {items.map((u, k) => {
        if (/chatgpt\.com\/library/i.test(u)) return <li key={k}><span className="badge restricted">private reference</span> stakeholder material held privately; not a public source</li>;
        const ok = /^https?:\/\//i.test(u);
        return <li key={k}>{ok ? <a href={u} target="_blank" rel="noopener noreferrer nofollow">{u.replace(/^https?:\/\//, "").slice(0, 90)}</a> : u}</li>;
      })}
    </ul>
  );
}
