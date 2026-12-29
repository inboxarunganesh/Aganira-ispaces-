"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Logo } from "@/components/brand/Logo";
import { navLinks } from "@/lib/brand";

export function SiteHeader({ overlay = false }: { overlay?: boolean }) {
  const [solid, setSolid] = useState(!overlay);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!overlay) return;
    // Stay transparent while the studio hero is on screen, then turn solid.
    const onScroll = () => {
      const journey = document.getElementById("journey");
      const end = Math.max(80, journey ? journey.offsetTop + journey.offsetHeight - window.innerHeight : 80);
      setSolid(window.scrollY > end - 10);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [overlay]);

  const light = !solid && !open;

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-colors duration-500 ${
        light ? "bg-gradient-to-b from-olive-deep/50 to-transparent" : "bg-ivory/95 shadow-[0_1px_0_rgba(36,23,15,0.08)] backdrop-blur"
      }`}
    >
      <div className="mx-auto flex h-18 max-w-7xl items-center justify-between px-4 py-3 sm:px-8">
        <Link href="/" aria-label="Aganira iSpaces home">
          <Logo tone={light ? "light" : "dark"} />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-7 lg:flex">
          {navLinks.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={`text-[0.8rem] font-semibold tracking-wide transition ${light ? "text-ivory/85 hover:text-ivory" : "text-ink-soft hover:text-bronze"}`}
            >
              {l.label}
            </Link>
          ))}
          <Link href="/#contact" className="bg-bronze px-4 py-2.5 text-[0.8rem] font-semibold tracking-wide text-ivory transition hover:bg-bronze-deep">
            Book a consultation
          </Link>
        </nav>
        <button
          type="button"
          className={`lg:hidden ${light ? "text-ivory" : "text-ink"}`}
          aria-expanded={open}
          aria-controls="mobile-nav"
          onClick={() => setOpen((o) => !o)}
        >
          <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
          <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
            {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
        </button>
      </div>
      {open && (
        <nav id="mobile-nav" aria-label="Mobile" className="border-t border-ink/10 bg-ivory px-4 pb-6 lg:hidden">
          {navLinks.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="block border-b border-ink/5 py-3.5 font-semibold text-ink">
              {l.label}
            </Link>
          ))}
          <Link href="/#contact" onClick={() => setOpen(false)} className="mt-4 block bg-bronze px-4 py-3 text-center font-semibold text-ivory">
            Book a consultation
          </Link>
        </nav>
      )}
    </header>
  );
}
