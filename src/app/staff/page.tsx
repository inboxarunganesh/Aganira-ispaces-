import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/brand/Logo";
import { currentStaff } from "@/lib/session";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Staff sign-in", robots: { index: false, follow: false } };

export default async function LoginPage() {
  if (await currentStaff()) redirect("/studio");
  return (
    <main className="flex min-h-svh items-center justify-center bg-linen px-4 py-16">
      <div className="w-full max-w-sm">
        <Link href="/" aria-label="Aganira iSpaces home" className="mb-10 flex justify-center">
          <Logo />
        </Link>
        <div className="bg-white p-8 ring-1 ring-ink/8">
          <p className="eyebrow text-bronze">Staff only</p>
          <h1 className="font-display mt-2 mb-6 text-3xl text-ink">Design studio sign-in</h1>
          <LoginForm />
        </div>
        <p className="mt-6 text-center text-xs text-ink-soft">Accounts are created by an Aganira administrator.</p>
      </div>
    </main>
  );
}
