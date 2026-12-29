import Link from "next/link";

export const inputClass =
  "mt-1.5 w-full rounded-sm border border-ink/15 bg-white px-3 py-2.5 text-sm text-ink placeholder:text-ink/35 focus:border-olive focus:ring-1 focus:ring-olive focus:outline-none";
export const labelClass = "block text-sm font-semibold text-ink-soft";

export function PageHeader({ title, eyebrow, actions }: { title: string; eyebrow?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-ink/10 pb-6">
      <div>
        {eyebrow && <p className="eyebrow text-bronze">{eyebrow}</p>}
        <h1 className="font-display mt-2 text-3xl text-ink sm:text-4xl">{title}</h1>
      </div>
      {actions}
    </div>
  );
}

export function Card({ title, children, className = "" }: { title?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-sm bg-white p-5 ring-1 ring-ink/8 sm:p-6 ${className}`}>
      {title && <h2 className="mb-4 text-sm font-semibold tracking-wide text-ink">{title}</h2>}
      {children}
    </section>
  );
}

const buttonStyles = {
  primary: "bg-olive text-ivory hover:bg-olive-deep",
  accent: "bg-bronze text-ivory hover:bg-bronze-deep",
  ghost: "text-ink ring-1 ring-ink/20 hover:bg-linen",
  danger: "text-[#8a2a1c] ring-1 ring-[#8a2a1c]/30 hover:bg-[#8a2a1c]/5",
};

export function Button({
  variant = "primary",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof buttonStyles }) {
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center rounded-sm px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50 ${buttonStyles[variant]} ${className}`}
    />
  );
}

export function ButtonLink({ href, children, variant = "primary" }: { href: string; children: React.ReactNode; variant?: keyof typeof buttonStyles }) {
  return (
    <Link href={href} className={`inline-flex items-center justify-center rounded-sm px-4 py-2.5 text-sm font-semibold transition ${buttonStyles[variant]}`}>
      {children}
    </Link>
  );
}

const badgeTones: Record<string, string> = {
  new: "bg-bronze/15 text-bronze-deep",
  contacted: "bg-olive/10 text-olive",
  converted: "bg-olive text-ivory",
  closed: "bg-ink/8 text-ink-soft",
  draft: "bg-ink/8 text-ink-soft",
  design: "bg-bronze/15 text-bronze-deep",
  quoted: "bg-olive/10 text-olive",
  approved: "bg-olive text-ivory",
  "in-progress": "bg-olive-soft text-ivory",
  completed: "bg-olive-deep text-ivory",
  cancelled: "bg-ink/8 text-ink-soft line-through",
  admin: "bg-olive text-ivory",
  designer: "bg-linen text-ink-soft",
  inactive: "bg-[#8a2a1c]/10 text-[#8a2a1c]",
  sent: "bg-bronze text-ivory",
  rejected: "bg-[#8a2a1c]/10 text-[#8a2a1c]",
  superseded: "bg-ink/8 text-ink-soft",
};

export function Badge({ value, label }: { value: string; label?: string }) {
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${badgeTones[value] ?? "bg-linen text-ink-soft"}`}>
      {label ?? value.replace("-", " ")}
    </span>
  );
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return <p className="rounded-sm border border-dashed border-ink/15 px-6 py-10 text-center text-sm text-ink-soft">{children}</p>;
}

export function FormMessage({ state }: { state: { status: string; message?: string } }) {
  if (!state.message) return null;
  return (
    <p role={state.status === "error" ? "alert" : "status"} className={`text-sm ${state.status === "error" ? "text-[#8a2a1c]" : "text-olive"}`}>
      {state.message}
    </p>
  );
}

const dateFmt = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });
const dateTimeFmt = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
export const formatDate = (d: Date | null | undefined) => (d ? dateFmt.format(d) : "—");
export const formatDateTime = (d: Date | null | undefined) => (d ? dateTimeFmt.format(d) : "—");

export const projectTypeLabels: Record<string, string> = {
  "full-home": "Full home interiors",
  "kitchen-wardrobe": "Kitchen & wardrobes",
  "living-bedroom": "Living & bedrooms",
  "heritage-restoration": "Heritage restoration",
  "home-renovation": "Home renovation",
  commercial: "Commercial / hospitality",
  other: "Other",
};
