"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/studio", label: "Dashboard", exact: true },
  { href: "/studio/enquiries", label: "Enquiries" },
  { href: "/studio/clients", label: "Clients" },
  { href: "/studio/projects", label: "Projects" },
];

export function StudioNav({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  const all = isAdmin ? [...links, { href: "/studio/staff", label: "Staff" }] : links;
  return (
    <nav aria-label="Studio" className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:pb-0">
      {all.map((l) => {
        const active = "exact" in l && l.exact ? pathname === l.href : pathname.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={`rounded-sm px-3 py-2 text-sm font-semibold whitespace-nowrap transition ${
              active ? "bg-ivory/12 text-ivory" : "text-ivory/70 hover:bg-ivory/5 hover:text-ivory"
            }`}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
