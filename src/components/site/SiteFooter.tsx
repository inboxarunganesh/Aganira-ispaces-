import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { navLinks } from "@/lib/brand";

export function SiteFooter() {
  return (
    <footer className="bg-olive-deep text-ivory/75">
      <div className="mx-auto grid max-w-7xl gap-12 px-4 py-16 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="md:self-center">
          <Logo tone="light" large />
        </div>
        <div>
          <p className="eyebrow text-bronze-light">Explore</p>
          <ul className="mt-4 space-y-2 text-sm">
            {navLinks.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="hover:text-ivory">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="eyebrow text-bronze-light">Work with us</p>
          <ul className="mt-4 space-y-2 text-sm">
            <li>
              <Link href="/#studio" className="hover:text-ivory">
                How we design
              </Link>
            </li>
            <li>
              <Link href="/#contact" className="hover:text-ivory">
                Book a consultation
              </Link>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-ivory/10">
        <p className="mx-auto max-w-7xl px-4 py-6 text-xs text-ivory/50 sm:px-8">
          © {new Date().getFullYear()} Aganira iSpaces. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
