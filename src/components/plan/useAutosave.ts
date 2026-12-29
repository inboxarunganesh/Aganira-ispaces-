"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { savePlanData, type SaveResult } from "@/app/studio/plans/actions";
import type { PlanData } from "@/lib/plan";

export type SaveState = { state: "saved" | "dirty" | "saving" | "error" | "conflict"; at?: string; message?: string };

/**
 * Saves the plan a moment after it stops changing, using the plan's revision
 * so a save never silently overwrites someone else's newer work.
 */
export function useAutosave(planId: string, initialRevision: number, initialData: PlanData, plan: PlanData, paused: boolean) {
  const [save, setSave] = useState<SaveState>({ state: "saved" });
  const revision = useRef(initialRevision);
  const lastSaved = useRef(JSON.stringify(initialData));

  const doSave = useCallback(
    async (data: PlanData) => {
      const json = JSON.stringify(data);
      if (json === lastSaved.current) return setSave((s) => (s.state === "conflict" ? s : { state: "saved", at: s.at }));
      setSave((s) => ({ state: "saving", at: s.at }));
      let res: SaveResult;
      try {
        res = await savePlanData(planId, revision.current, data);
      } catch {
        return setSave({ state: "error", message: "Couldn't reach the server. Your changes are kept here; we'll retry." });
      }
      if (res.ok) {
        revision.current = res.revision;
        lastSaved.current = json;
        setSave({ state: "saved", at: res.savedAt });
      } else {
        setSave({ state: res.reason === "conflict" ? "conflict" : "error", message: res.message });
      }
    },
    [planId],
  );

  useEffect(() => {
    if (save.state === "conflict" || paused) return;
    if (JSON.stringify(plan) === lastSaved.current) return;
    setSave((s) => (s.state === "saving" ? s : { state: "dirty", at: s.at }));
    const t = setTimeout(() => doSave(plan), 1200);
    return () => clearTimeout(t);
  }, [plan, paused, doSave, save.state]);

  useEffect(() => {
    if (save.state !== "error") return;
    const t = setTimeout(() => doSave(plan), 5000);
    return () => clearTimeout(t);
  }, [save.state, plan, doSave]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (JSON.stringify(plan) !== lastSaved.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [plan]);

  /** Saves right away (e.g. "Save and next room"); resolves once the save has finished. */
  const saveNow = useCallback(() => doSave(plan), [doSave, plan]);
  return { ...save, saveNow };
}
