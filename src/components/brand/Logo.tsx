/**
 * Aganira iSpaces logo, redrawn as SVG from public/brand/logo-source.jpg so it
 * stays crisp at any size. The "light" tone swaps olive for ivory to sit on
 * dark photography; bronze accents are kept in both tones.
 */
export function LogoMark({ className = "", tone = "dark" }: { className?: string; tone?: "dark" | "light" }) {
  const olive = tone === "dark" ? "var(--color-olive)" : "var(--color-ivory)";
  const bronze = tone === "dark" ? "var(--color-bronze)" : "var(--color-bronze-light)";
  return (
    <svg viewBox="98 362 300 278" className={className} aria-hidden>
      <path d="M103 537 247 374 391 537" fill="none" stroke={olive} strokeWidth="12" strokeLinejoin="miter" />
      <path d="M176 455h142" stroke={olive} strokeWidth="11" />
      <path d="M241 461h12v162h-12z" fill={bronze} />
      <path d="M136 560l13-12v54l-13 12z" fill={bronze} />
      <path d="M358 560l-13-12v54l13 12z" fill={bronze} />
      <path d="M113 622h268v12H113z" fill={olive} />
    </svg>
  );
}

export function Logo({ className = "", tone = "dark", compact = false, large = false }: { className?: string; tone?: "dark" | "light"; compact?: boolean; large?: boolean }) {
  const word = tone === "dark" ? "text-olive" : "text-ivory";
  const accent = tone === "dark" ? "text-bronze" : "text-bronze-light";
  return (
    <span className={`inline-flex items-center ${large ? "gap-4 md:gap-5" : "gap-3"} ${className}`}>
      <LogoMark tone={tone} className={large ? "h-12 w-auto sm:h-14 md:h-[4.5rem]" : "h-9 w-auto"} />
      <span className={`${large ? "h-11 sm:h-12 md:h-16" : "h-8"} w-px ${tone === "dark" ? "bg-bronze" : "bg-bronze-light"}`} aria-hidden />
      <span className={`font-display ${large ? "text-[0.95rem] sm:text-[1.2rem] md:text-[1.45rem]" : "text-[0.95rem]"} font-normal tracking-[0.32em] whitespace-nowrap ${compact ? "hidden sm:inline" : ""}`}>
        <span className={word}>AGANIRA</span> <span className={accent}>iSPACES</span>
      </span>
    </span>
  );
}
