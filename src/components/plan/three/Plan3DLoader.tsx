"use client";

import dynamic from "next/dynamic";

/** Loads the 3D view only in the browser, keeping three.js out of the other tabs. */
export const Plan3DLoader = dynamic(() => import("./Plan3D"), {
  ssr: false,
  loading: () => <div className="flex h-full items-center justify-center rounded-sm bg-linen text-sm text-ink-soft">Building the 3D view…</div>,
});
