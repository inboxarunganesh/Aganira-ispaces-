"use client";

import { useActionState } from "react";
import { Button, FormMessage, inputClass, labelClass, projectTypeLabels } from "@/components/studio/ui";
import type { Client, Project } from "@/db/schema";
import { projectStatuses } from "@/db/schema";
import type { ActionState } from "./actions";

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;
const idle: ActionState = { status: "idle" };

export function ClientForm({ action, initial, submitLabel }: { action: Action; initial?: Partial<Client>; submitLabel: string }) {
  const [state, formAction, pending] = useActionState(action, idle);
  return (
    <form key={state.savedAt ?? 0} action={formAction} className="grid gap-4 sm:grid-cols-2">
      <label className={`${labelClass} sm:col-span-2`}>
        Name
        <input name="name" required defaultValue={initial?.name ?? ""} className={inputClass} />
      </label>
      <label className={labelClass}>
        Email
        <input name="email" type="email" defaultValue={initial?.email ?? ""} className={inputClass} />
      </label>
      <label className={labelClass}>
        Phone
        <input name="phone" type="tel" defaultValue={initial?.phone ?? ""} className={inputClass} />
      </label>
      <label className={labelClass}>
        City
        <input name="city" defaultValue={initial?.city ?? ""} className={inputClass} />
      </label>
      <label className={labelClass}>
        Address
        <input name="address" defaultValue={initial?.address ?? ""} className={inputClass} />
      </label>
      <label className={`${labelClass} sm:col-span-2`}>
        Notes
        <textarea name="notes" rows={3} defaultValue={initial?.notes ?? ""} className={inputClass} />
      </label>
      <div className="flex items-center gap-4 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
        <FormMessage state={state} />
      </div>
    </form>
  );
}

type StaffOption = { id: string; name: string };

export function ProjectForm({
  action,
  staff,
  initial,
  submitLabel,
  withStatus = false,
}: {
  action: Action;
  staff: StaffOption[];
  initial?: Partial<Project>;
  submitLabel: string;
  withStatus?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, idle);
  return (
    <form key={state.savedAt ?? 0} action={formAction} className="grid gap-4 sm:grid-cols-2">
      <label className={`${labelClass} sm:col-span-2`}>
        Project name
        <input name="name" required defaultValue={initial?.name ?? ""} placeholder="e.g. Anna Nagar apartment" className={inputClass} />
      </label>
      <label className={labelClass}>
        Type
        <select name="type" defaultValue={initial?.type ?? "full-home"} className={inputClass}>
          {Object.entries(projectTypeLabels).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <label className={labelClass}>
        Designer
        <select name="designerId" defaultValue={initial?.designerId ?? ""} className={inputClass}>
          <option value="">Unassigned</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      {withStatus && (
        <label className={labelClass}>
          Status
          <select name="status" defaultValue={initial?.status ?? "draft"} className={`${inputClass} capitalize`}>
            {projectStatuses.map((s) => (
              <option key={s} value={s}>
                {s.replace("-", " ")}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className={`${labelClass} ${withStatus ? "" : "sm:col-span-2"}`}>
        Site address
        <input name="siteAddress" defaultValue={initial?.siteAddress ?? ""} className={inputClass} />
      </label>
      {withStatus && (
        <label className={`${labelClass} sm:col-span-2`}>
          Notes
          <textarea name="notes" rows={5} defaultValue={initial?.notes ?? ""} className={inputClass} />
        </label>
      )}
      <div className="flex items-center gap-4 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
