"use client";

import { useActionState } from "react";
import { Button, FormMessage, inputClass, labelClass } from "@/components/studio/ui";
import { login, type LoginState } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, { status: "idle" });
  return (
    <form action={action} className="space-y-5">
      <label className={labelClass}>
        Email
        <input name="email" type="email" required autoComplete="username" defaultValue={state.email} className={inputClass} />
      </label>
      <label className={labelClass}>
        Password
        <input name="password" type="password" required autoComplete="current-password" className={inputClass} />
      </label>
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
