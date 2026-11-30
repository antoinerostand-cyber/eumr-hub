"use client";
import { usePathname } from "next/navigation";
import { setWorkspace } from "@/server/actions";

/** Oil & Gas / Coal switch. Everything below the header (lists, charts, monthly review, exports) follows the choice. */
export function WorkspaceSwitch({ current, workspaces }: { current: string; workspaces: { key: string; name: string }[] }) {
  const path = usePathname();
  return (
    <form action={setWorkspace} className="ws-switch" aria-label="Workspace">
      <input type="hidden" name="_return" value={path} />
      {workspaces.map((w) => (
        <button key={w.key} type="submit" name="ws" value={w.key} aria-pressed={w.key === current} className={w.key === current ? "on" : ""}>{w.name}</button>
      ))}
    </form>
  );
}
