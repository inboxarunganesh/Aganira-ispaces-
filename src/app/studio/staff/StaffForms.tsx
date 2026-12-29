"use client";

import { useActionState, useTransition, useState } from "react";
import { Button, FormMessage, inputClass, labelClass } from "@/components/studio/ui";
import { createStaff, resetStaffPassword, setStaffActive, setStaffRole, type ActionState } from "../actions";

/** Shows a one-time password once, with a copy button. */
function Secret({ state }: { state: ActionState }) {
  const [copied, setCopied] = useState(false);
  if (!state.secret) return null;
  return (
    <div className="mt-3 rounded-sm border border-bronze/40 bg-bronze/10 p-3">
      <p className="text-xs font-semibold text-bronze-deep">One-time password (shown only now)</p>
      <div className="mt-1.5 flex items-center gap-3">
        <code className="font-mono text-base tracking-wider text-ink">{state.secret}</code>
        <button
          type="button"
          className="text-xs font-semibold text-olive hover:underline"
          onClick={() => navigator.clipboard.writeText(state.secret!).then(() => setCopied(true))}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

export function CreateStaffForm() {
  const [state, action, pending] = useActionState(createStaff, { status: "idle" } as ActionState);
  return (
    <form action={action} className="space-y-4">
      <label className={labelClass}>
        Full name
        <input name="name" required className={inputClass} />
      </label>
      <label className={labelClass}>
        Work email
        <input name="email" type="email" required className={inputClass} />
      </label>
      <label className={labelClass}>
        Role
        <select name="role" defaultValue="designer" className={inputClass}>
          <option value="designer">Designer: enquiries, clients and projects</option>
          <option value="admin">Admin: also manages staff accounts</option>
        </select>
      </label>
      <Button type="submit" disabled={pending}>
        {pending ? "Creating…" : "Create account"}
      </Button>
      <FormMessage state={state} />
      <Secret state={state} />
    </form>
  );
}

export function StaffRowActions({ id, active, role, isSelf }: { id: string; active: boolean; role: "admin" | "designer"; isSelf: boolean }) {
  const [state, setState] = useState<ActionState>({ status: "idle" });
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionState>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    start(async () => setState(await fn()));
  };
  if (isSelf) return <p className="text-xs text-ink-soft">This is you</p>;
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" className="!px-3 !py-1.5 text-xs" disabled={pending} onClick={() => run(() => resetStaffPassword(id), "Reset this password? They'll be signed out everywhere.")}>
          Reset password
        </Button>
        <Button
          variant="ghost"
          className="!px-3 !py-1.5 text-xs"
          disabled={pending}
          onClick={() => run(() => setStaffRole(id, role === "admin" ? "designer" : "admin"))}
        >
          Make {role === "admin" ? "designer" : "admin"}
        </Button>
        <Button
          variant={active ? "danger" : "ghost"}
          className="!px-3 !py-1.5 text-xs"
          disabled={pending}
          onClick={() => run(() => setStaffActive(id, !active), active ? "Deactivate this account? They'll be signed out immediately." : undefined)}
        >
          {active ? "Deactivate" : "Reactivate"}
        </Button>
      </div>
      <div className="mt-2">
        <FormMessage state={state} />
        <Secret state={state} />
      </div>
    </div>
  );
}
