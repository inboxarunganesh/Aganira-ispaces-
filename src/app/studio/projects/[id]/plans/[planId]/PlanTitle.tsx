"use client";

import { useState, useTransition } from "react";
import { renameFloorPlan } from "@/app/studio/plans/actions";

/** Plan name that turns into an input on click. */
export function PlanTitle({ planId, name }: { planId: string; name: string }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const [saved, setSaved] = useState(name);
  const [pending, start] = useTransition();

  const commit = () => {
    setEditing(false);
    const next = value.trim();
    if (!next || next === saved) return setValue(saved);
    start(async () => {
      const res = await renameFloorPlan(planId, next);
      if (res.status === "success") setSaved(next);
      else setValue(saved);
    });
  };

  if (editing)
    return (
      <input
        autoFocus
        value={value}
        maxLength={60}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") {
            setValue(saved);
            setEditing(false);
          }
        }}
        className="font-display mt-1 w-72 rounded-sm border border-ink/15 bg-white px-2 py-0.5 text-2xl text-ink"
        aria-label="Floor plan name"
      />
    );
  return (
    <h1 className="font-display mt-1 text-2xl text-ink sm:text-3xl">
      <button type="button" onClick={() => setEditing(true)} className="hover:text-olive" title="Rename">
        {saved}
      </button>
      {pending && <span className="ml-2 text-xs text-ink-soft">Saving…</span>}
    </h1>
  );
}

export function DeletePlanButton() {
  return (
    <button
      type="submit"
      className="text-[#8a2a1c] hover:underline"
      onClick={(e) => {
        if (!window.confirm("Delete this floor plan and its tracing? This can't be undone.")) e.preventDefault();
      }}
    >
      Delete plan
    </button>
  );
}
