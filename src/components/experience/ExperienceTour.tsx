"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Logo } from "@/components/brand/Logo";
import { finishById } from "@/lib/finishes";
import { stops } from "@/lib/experience-apartment";

const Experience3D = dynamic(() => import("./Experience3D"), {
  ssr: false,
  loading: () => <div className="absolute inset-0 flex items-center justify-center text-sm text-ivory/70">Building the apartment…</div>,
});

/** A finish's swatch colour for the hotspot card. */
const swatch = (id?: string) => (id ? finishById.get(id) : undefined);

export function ExperienceTour() {
  const [started, setStarted] = useState(false);
  const [stop, setStop] = useState(0);
  const [arrived, setArrived] = useState(true);
  const [night, setNight] = useState(false);
  const [hotspot, setHotspot] = useState<number | null>(null);
  const s = stops[stop];
  const h = hotspot !== null ? s.hotspots[hotspot] : null;
  const f = swatch(h?.finish);

  const go = (i: number) => {
    const next = (i + stops.length) % stops.length;
    if (next === stop) return;
    setHotspot(null);
    setArrived(false);
    setStop(next);
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!started) return;
      if (e.key === "ArrowRight") go(stop + 1);
      if (e.key === "ArrowLeft") go(stop - 1);
      if (e.key === "Escape") setHotspot(null);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#14110d] text-ivory">
      <Experience3D stop={stop} night={night} hotspot={hotspot} onHotspot={setHotspot} onArrive={() => setArrived(true)} arrived={arrived && started} />

      {/* Top bar */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start justify-between gap-3 bg-gradient-to-b from-black/60 to-transparent px-4 pt-4 pb-10 sm:px-8">
        <Link href="/" className="pointer-events-auto" aria-label="Aganira iSpaces home">
          <Logo tone="light" />
        </Link>
        <div className="pointer-events-auto flex items-center gap-2">
          <div className="flex rounded-full bg-black/35 p-1 ring-1 ring-white/15 backdrop-blur">
            {[false, true].map((n) => (
              <button key={String(n)} type="button" onClick={() => setNight(n)} aria-pressed={night === n} className={`rounded-full px-3 py-1 text-xs font-semibold transition ${night === n ? "bg-ivory text-ink" : "text-ivory/80 hover:text-ivory"}`} data-testid={n ? "exp-night" : "exp-day"}>
                {n ? "Night" : "Day"}
              </button>
            ))}
          </div>
          <Link href="/#contact" className="hidden rounded-full bg-bronze px-4 py-2 text-xs font-semibold tracking-wide text-ivory transition hover:bg-bronze-deep sm:block">
            Book a consultation
          </Link>
        </div>
      </header>

      {/* Room title */}
      {started && (
        <div className="pointer-events-none absolute top-20 left-4 z-20 max-w-md rounded-sm bg-black/35 px-4 py-3 backdrop-blur-sm sm:left-8" aria-live="polite">
          <p className="text-[0.7rem] font-semibold tracking-[0.25em] text-bronze-light uppercase">Design concept · 4BHK apartment</p>
          <h1 className={`mt-1 font-display text-3xl transition-opacity duration-500 sm:text-4xl ${arrived ? "opacity-100" : "opacity-40"}`} data-testid="exp-title">
            {s.title}
          </h1>
          <p className={`mt-2 text-sm leading-relaxed text-ivory/85 transition-opacity duration-500 ${arrived ? "opacity-100" : "opacity-0"}`}>{s.line}</p>
          {arrived && <p className="mt-3 text-xs text-ivory/60">Tap the glowing points to see the finishes · drag to look around</p>}
        </div>
      )}

      {/* Hotspot card */}
      {h && (
        <aside className="absolute right-4 bottom-36 left-4 z-30 rounded-sm bg-ivory p-4 text-ink shadow-2xl sm:right-8 sm:bottom-auto sm:left-auto sm:top-24 sm:w-80" data-testid="exp-card">
          <div className="flex items-start gap-3">
            {f && <span className="mt-1 h-10 w-10 shrink-0 rounded-sm ring-1 ring-ink/10" style={{ background: f.accent ? `linear-gradient(135deg, ${f.colour} 55%, ${f.accent})` : f.colour }} aria-hidden />}
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-xl leading-tight">{h.title}</h2>
              {f && <p className="mt-0.5 text-xs font-semibold text-bronze-deep">{f.name}</p>}
            </div>
            <button type="button" onClick={() => setHotspot(null)} aria-label="Close" className="-mt-1 -mr-1 px-2 text-lg text-ink-soft hover:text-ink">
              ×
            </button>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-ink-soft">{h.text}</p>
          <Link href={`/#contact`} className="mt-4 inline-block bg-olive px-4 py-2 text-xs font-semibold tracking-wide text-ivory hover:bg-olive-deep" data-testid="exp-enquire">
            Enquire about this
          </Link>
        </aside>
      )}

      {/* Room navigation */}
      {started && (
        <nav aria-label="Rooms" className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/70 to-transparent px-3 pt-10 pb-4 sm:px-8">
          <div className="mx-auto flex max-w-5xl items-center gap-2">
            <button type="button" onClick={() => go(stop - 1)} aria-label="Previous room" className="shrink-0 rounded-full bg-black/40 px-3 py-2 text-sm ring-1 ring-white/20 hover:bg-black/60" data-testid="exp-prev">
              ←
            </button>
            <ol className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
              {stops.map((x, i) => (
                <li key={x.id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => go(i)}
                    aria-current={i === stop ? "step" : undefined}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap ring-1 transition ${i === stop ? "bg-ivory text-ink ring-ivory" : "bg-black/30 text-ivory/85 ring-white/20 hover:bg-black/50"}`}
                    data-testid="exp-room"
                  >
                    {x.title}
                  </button>
                </li>
              ))}
            </ol>
            <button type="button" onClick={() => go(stop + 1)} aria-label="Next room" className="shrink-0 rounded-full bg-bronze px-4 py-2 text-sm font-semibold ring-1 ring-bronze hover:bg-bronze-deep" data-testid="exp-next">
              Next →
            </button>
          </div>
          <p className="mt-2 text-center text-[0.65rem] text-ivory/50">A design concept by Aganira iSpaces, rendered live in your browser. Not a completed project.</p>
        </nav>
      )}

      {/* Welcome */}
      {!started && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-gradient-to-b from-black/40 via-black/55 to-black/75 px-6 text-center">
          <div className="max-w-lg">
            <p className="text-[0.7rem] font-semibold tracking-[0.3em] text-bronze-light uppercase">The Aganira Experience</p>
            <h1 className="mt-3 font-display text-4xl leading-tight sm:text-5xl">Walk through a 4BHK, designed by Aganira</h1>
            <p className="mt-4 text-sm leading-relaxed text-ivory/80">Seven spaces, from the foyer to the kitchen. Glide from room to room, switch between day and night, and tap the glowing points to see the finishes we chose.</p>
            <button type="button" onClick={() => setStarted(true)} className="mt-7 bg-bronze px-7 py-3 text-sm font-semibold tracking-wide text-ivory transition hover:bg-bronze-deep" data-testid="exp-start">
              Enter the apartment
            </button>
            <p className="mt-4 text-xs text-ivory/50">Best on a laptop or a recent phone · a design concept, not a completed project</p>
          </div>
        </div>
      )}
    </div>
  );
}
