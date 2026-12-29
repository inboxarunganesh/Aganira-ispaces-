import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LogoMark } from "@/components/brand/Logo";
import { currentStaff } from "@/lib/session";
import { signOutAction } from "./actions";
import { StudioNav } from "./StudioNav";

export const metadata: Metadata = {
  title: { default: "Design Studio", template: "%s · Aganira Studio" },
  robots: { index: false, follow: false },
};

export default async function StudioLayout({ children }: { children: React.ReactNode }) {
  const me = await currentStaff();
  if (!me) redirect("/staff");

  return (
    <div className="min-h-svh bg-linen lg:grid lg:grid-cols-[15rem_1fr]">
      <aside className="flex flex-col bg-olive-deep text-ivory lg:sticky lg:top-0 lg:h-svh">
        <div className="flex items-center gap-3 px-5 py-5">
          <LogoMark tone="light" className="h-8 w-auto" />
          <div className="leading-tight">
            <p className="font-display text-sm tracking-[0.28em]">AGANIRA</p>
            <p className="text-[0.65rem] tracking-[0.3em] text-bronze-light">DESIGN STUDIO</p>
          </div>
        </div>
        {!me.mustChangePassword && <StudioNav isAdmin={me.role === "admin"} />}
        <div className="mt-auto border-t border-ivory/10 px-5 py-4 text-sm">
          <p className="font-semibold">{me.name}</p>
          <p className="truncate text-xs text-ivory/60">{me.email}</p>
          <div className="mt-3 flex gap-4 text-xs">
            <a href="/studio/account/password" className="text-ivory/75 hover:text-ivory">
              Change password
            </a>
            <form action={signOutAction}>
              <button type="submit" className="text-ivory/75 hover:text-ivory">
                Sign out
              </button>
            </form>
          </div>
        </div>
      </aside>
      <main className="min-w-0 px-4 py-8 sm:px-8 lg:py-10">{children}</main>
    </div>
  );
}
