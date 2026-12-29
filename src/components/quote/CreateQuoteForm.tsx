"use client";

import { useActionState } from "react";
import { Button, FormMessage } from "@/components/studio/ui";
import type { ActionState } from "@/app/studio/actions";

export function CreateQuoteForm({ action, pieces }: { action: (prev: ActionState, fd: FormData) => Promise<ActionState>; pieces: number }) {
  const [state, formAction, pending] = useActionState(action, { status: "idle" } as ActionState);
  return (
    <form action={formAction} className="space-y-3">
      <p className="text-sm text-ink-soft">
        {pieces > 0 ? `Builds lines from the ${pieces} pieces placed in this project's floor plans, grouped by room.` : "No furniture placed yet; you'll start with an empty quotation."}
      </p>
      <label className="flex items-center gap-2 text-sm text-ink-soft">
        <input type="checkbox" name="flooring" defaultChecked className="accent-[#434b1e]" /> Add flooring estimates (room areas)
      </label>
      <label className="flex items-center gap-2 text-sm text-ink-soft">
        <input type="checkbox" name="painting" className="accent-[#434b1e]" /> Add wall painting estimates
      </label>
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} variant="accent">
        {pending ? "Creating…" : "Create quotation"}
      </Button>
    </form>
  );
}
