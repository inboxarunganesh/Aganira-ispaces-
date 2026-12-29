"use server";

import { AuthError } from "next-auth";
import { signIn } from "@/auth";

export type LoginState = { status: "idle" | "error"; message?: string; email?: string };

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").slice(0, 200);
  try {
    await signIn("credentials", {
      email: formData.get("email"),
      password: formData.get("password"),
      redirectTo: "/studio",
    });
    return { status: "idle" };
  } catch (err) {
    if (err instanceof AuthError) {
      const locked = "code" in err && err.code === "locked";
      return {
        status: "error",
        email,
        message: locked
          ? "Too many attempts. This account is locked for 15 minutes; ask an admin if you need help sooner."
          : "That email and password don't match an active staff account.",
      };
    }
    throw err; // includes the redirect on success
  }
}
