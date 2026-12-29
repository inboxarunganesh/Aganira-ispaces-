"use client";

import { useTransition } from "react";
import { Button } from "@/components/studio/ui";

/** Runs a quotation action, optionally after a confirmation. */
export function QuoteStatusButton({
  action,
  label,
  confirm,
  variant = "primary",
}: {
  action: () => Promise<void>;
  label: string;
  confirm?: string;
  variant?: "primary" | "accent" | "ghost" | "danger";
}) {
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      variant={variant}
      disabled={pending}
      onClick={() => {
        if (confirm && !window.confirm(confirm)) return;
        start(() => action());
      }}
    >
      {pending ? "Working…" : label}
    </Button>
  );
}
