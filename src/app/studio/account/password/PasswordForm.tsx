"use client";

import { useActionState } from "react";
import { Button, FormMessage, inputClass, labelClass } from "@/components/studio/ui";
import { changePassword, type ActionState } from "../../actions";

export function PasswordForm({ minLength }: { minLength: number }) {
  const [state, action, pending] = useActionState(changePassword, { status: "idle" } as ActionState);
  return (
    <form action={action} className="space-y-4">
      <label className={labelClass}>
        Current password
        <input name="current" type="password" required autoComplete="current-password" className={inputClass} />
      </label>
      <label className={labelClass}>
        New password
        <input name="next" type="password" required minLength={minLength} autoComplete="new-password" className={inputClass} />
        <span className="mt-1 block text-xs font-normal text-ink-soft">At least {minLength} characters, with letters and numbers.</span>
      </label>
      <label className={labelClass}>
        Confirm new password
        <input name="confirm" type="password" required minLength={minLength} autoComplete="new-password" className={inputClass} />
      </label>
      <FormMessage state={state} />
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save password"}
      </Button>
    </form>
  );
}
