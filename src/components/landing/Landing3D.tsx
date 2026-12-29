"use client";

import { useEffect, useState } from "react";

function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/**
 * The home page's opening: a blueprint of a 4BHK that draws itself, then rises into a furnished home
 * as you scroll and tours four rooms, with the guides G and S showing you around. Without WebGL it is
 * a plain headline.
 */
export default function Landing3D() {
  const [mode, setMode] = useState<"pending" | "3d" | "flat">("pending");

  useEffect(() => {
    if (!hasWebGL()) {
      setMode("flat");
      return;
    }
    setMode("3d");
    let stop: (() => void) | undefined;
    let cancelled = false;
    import("./engine").then(({ startLanding }) => {
      if (!cancelled) stop = startLanding();
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);

  return (
    <section id="journey" className={`l3 ${mode === "flat" ? "l3-flat" : ""}`} aria-label="From floor plan to finished home">
      <div className="stage">
        <canvas
          id="scene"
          role="img"
          aria-label="A 4BHK floor plan drawn as a blueprint that rises into a furnished 3D home as you scroll. Two guides, Naaveen and Karthik, show you around the furniture."
        />

        <div className="hero-copy" id="heroCopy">
          <p className="l3-label">Interior design studio · India</p>
          <h1>
            Spaces, thoughtfully drawn. <em>Beautifully lived.</em>
          </h1>
          <p className="sub">Residential • Commercial • Modular Kitchens • Wardrobes • Turnkey</p>
        </div>
        <div className="cue" id="cue" aria-hidden="true">
          Scroll to step inside
          <i />
        </div>

        <div className="caption" id="caption" aria-live="polite">
          <p className="l3-label" id="capLabel" />
          <h2 id="capTitle" />
          <p id="capText" />
          <div className="rule" />
        </div>
        <div className="hint" id="hint">
          Hover or tap the furniture · Naaveen and Karthik will tell you about it
        </div>

        <div className="items" id="items" role="toolbar" aria-label="Furniture to explore. Press Enter to hear about a piece." />
      </div>
    </section>
  );
}
