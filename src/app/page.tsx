import Landing3D from "@/components/landing/Landing3D";
import { EnquiryForm } from "@/components/site/EnquiryForm";
import { Reveal } from "@/components/site/Reveal";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { BackToTop } from "@/components/site/BackToTop";

const services = [
  {
    title: "Complete home interiors",
    body: "End-to-end design for every kind of home: apartments, villas, independent houses and more, from space planning to the final styled shelf.",
    icon: "M4 20V9l8-5 8 5v11M9 20v-6h6v6",
  },
  {
    title: "Kitchens & wardrobes",
    body: "Made-to-measure modular kitchens, wardrobes and storage, detailed to the millimetre and built to last.",
    icon: "M4 4h16v16H4zM4 10h16M10 10v10M7 7h.01M17 7h.01",
  },
  {
    title: "Commercial interiors",
    body: "Offices, workspaces, studios and retail, planned for how your team works and built to the same standard as our homes.",
    icon: "M4 21V5h10v16M14 9h6v12M3 21h18M7 9h2M7 13h2M7 17h2M17 13h1M17 17h1",
  },
  {
    title: "Turnkey execution",
    body: "One accountable team for civil work, carpentry, finishes and handover, with clear timelines and site updates.",
    icon: "M4 17l5-5 4 4 7-8M15 8h5v5",
  },
];

const studioSteps = [
  ["We trace your floor plan", "Share a drawing, PDF or photo of your plan. Our designers redraw walls, doors and windows to scale."],
  ["We model each room in 3D", "Review accurate rooms with your designer and compare finishes, themes and lighting moods."],
  ["Furniture that truly fits", "Every piece from our catalogue is checked against walls, doors and walkways before you approve it."],
  ["An itemised quotation", "You receive a clear quote with materials and quantities, as a PDF or spreadsheet."],
];

/** Palettes for eight design themes. */
const themes = [
  { name: "Chettinad", note: "Pillar green, teak, Athangudi ochre, temple gold", colors: ["#3f7a32", "#382213", "#9e5a1d", "#c29b5d"] },
  { name: "Rajasthan", note: "Sandstone, brass, saffron, rosewood", colors: ["#eac89b", "#ba7531", "#d8642f", "#6e370c"] },
  { name: "Kerala", note: "Teak, terracotta, lime plaster, black oxide", colors: ["#612e18", "#a86c4c", "#dbbea8", "#220905"] },
  { name: "Coastal", note: "Sea blue, linen, driftwood, jute", colors: ["#3f8fb0", "#dbe3e6", "#bcb7ae", "#a8875e"] },
  { name: "Contemporary", note: "Concrete, brick, sage, walnut", colors: ["#dad7ce", "#b5603a", "#6b7a4f", "#663e1e"] },
  { name: "Japandi", note: "Pale oak, paper, moss, smoked oak", colors: ["#b29e85", "#e8e2d6", "#4b5a3a", "#69482d"] },
  { name: "Italian", note: "Marble, gilt, travertine, walnut", colors: ["#e3e4e0", "#c9a54a", "#a09482", "#3c2d1d"] },
  { name: "Mughal", note: "Ivory marble, emerald, inlay gold, Mughal red", colors: ["#efe9dc", "#1f5c45", "#b8913b", "#7a2e2e"] },
];

const process = [
  ["Consult", "We listen to how you live, what you love and what you need the space to do."],
  ["Measure", "A detailed site survey so every drawing starts from accurate dimensions."],
  ["Quote", "A transparent, itemised quotation with no surprises later."],
  ["Design", "Layouts, 3D views and a material palette, refined with you in our design studio."],
  ["Build", "Our craftsmen and site team execute to the drawings, with regular progress updates."],
  ["Handover", "A styled, snag-free home and the care guide to keep it beautiful."],
];

/** Each section takes its colours from one of the style photographs; `accent` colours the eyebrow. */
function SectionHeading({ eyebrow, title, intro, accent, light = false }: { eyebrow: string; title: string; intro?: string; accent: string; light?: boolean }) {
  return (
    <div data-reveal className="max-w-2xl">
      <p className="eyebrow" style={{ color: accent }}>
        {eyebrow}
      </p>
      <h2 className={`font-display mt-3 text-4xl leading-[1.05] font-medium sm:text-5xl xl:text-[3.5rem] [@media(max-height:820px)]:sm:text-4xl ${light ? "text-ivory" : "text-ink"}`}>{title}</h2>
      {intro && <p className={`mt-4 text-base leading-relaxed sm:text-lg [@media(max-height:820px)]:sm:text-base ${light ? "text-ivory/75" : "text-ink-soft"}`}>{intro}</p>}
    </div>
  );
}

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main>
        <Landing3D />

        <Reveal>
          {/* Philosophy: Rajasthan sandstone */}
          <section
            className="bg-[#f5e8d0] px-4 py-14 sm:px-8 sm:py-16 lg:flex lg:min-h-[calc(100svh-4.5rem)] lg:items-center lg:py-10"
            data-host-section="philosophy"
            data-host-g="This is how we think about homes: light first, honest materials, and precision."
            data-host-s="Every room is modelled to scale, so what you approve is exactly what we build."
          >
            <div className="mx-auto w-full grid max-w-7xl items-end gap-12 md:grid-cols-[1.2fr_1fr]">
              <SectionHeading
                accent="#b4532a"
                eyebrow="Our philosophy"
                title="Rooted in heritage. Designed for the way you live."
                intro="Aganira iSpaces brings the proportion, light and craft of South Indian architecture into contemporary homes, paired with the precision of modern design tools."
              />
              <ul data-reveal data-perch className="space-y-5 border-l border-[#b4532a]/35 pl-8 text-ink-soft">
                <li data-host-target="Light first: we plan every room around daylight and airflow before anything else.">
                  <span className="font-display text-2xl text-ink">Light first.</span> We plan around daylight and airflow before anything else.
                </li>
                <li data-host-target="Honest materials: solid wood for furniture, and plywood and engineered wood for modular cabinets and storage.">
                  <span className="font-display text-2xl text-ink">Honest materials.</span> Solid wood for furniture; plywood and engineered wood for modular cabinets and storage.
                </li>
                <li data-host-target="Precision: every room is modelled to scale, so there are no surprises on site.">
                  <span className="font-display text-2xl text-ink">Precision.</span> Every room is modelled to scale, so what you approve is what we build.
                </li>
              </ul>
            </div>
          </section>

          {/* Services: Kerala teak */}
          <section
            id="services"
            className="scroll-mt-20 bg-[#2e160b] px-4 py-14 sm:px-8 sm:py-16 lg:flex lg:min-h-[calc(100svh-4.5rem)] lg:items-center lg:py-10"
            data-host-section="services"
            data-host-g="Here's everything we do, from a single kitchen to a whole home or office."
            data-host-s="Hover over any of these and we'll tell you more."
          >
            <div className="mx-auto w-full max-w-7xl">
              <SectionHeading light accent="#f0a46a" eyebrow="What we do" title="Services" intro="From a single kitchen to a complete home or office, one studio from first sketch to final handover." />
              <div data-perch className="mt-10 grid gap-px overflow-hidden bg-[#f0a46a]/20 sm:grid-cols-2 lg:grid-cols-4">
                {services.map((s) => (
                  <article data-reveal key={s.title} data-host-target={`${s.title}: ${s.body}`} className="group bg-[#2e160b] p-8 transition hover:bg-[#3d1e10]">
                    <svg viewBox="0 0 24 24" className="h-9 w-9 text-[#f0a46a]" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden>
                      <path d={s.icon} strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <h3 className="font-display mt-8 text-2xl font-semibold text-[#fbe9d8]">{s.title}</h3>
                    <p className="mt-3 text-sm leading-relaxed text-[#fbe9d8]/70">{s.body}</p>
                  </article>
                ))}
              </div>
            </div>
          </section>

          {/* Design studio: Chettinad pillar green and gold */}
          <section
            id="studio"
            className="scroll-mt-20 bg-[#16301e] px-4 py-14 text-ivory sm:px-8 sm:py-16 lg:flex lg:min-h-[calc(100svh-4.5rem)] lg:items-center lg:py-10"
            data-host-section="studio"
            data-host-first="S"
            data-host-g="You'll see your home in 3D before a single wall is touched."
            data-host-s="This is our design studio: we trace your plan and model every room to scale."
          >
            <div className="mx-auto w-full grid max-w-7xl items-center gap-16 lg:grid-cols-2">
              <div>
                <SectionHeading
                  light
                  accent="#e6c27a"
                  eyebrow="The Aganira design studio"
                  title="See your home in 3D, before a single wall is touched."
                  intro="Our designers use Aganira's in-house design studio to plan every room with you, precisely and to scale."
                />
                <ol data-perch className="mt-8 space-y-5 [@media(max-height:820px)]:mt-5 [@media(max-height:820px)]:space-y-3">
                  {studioSteps.map(([t, b], i) => (
                    <li data-reveal key={t} data-host-target={`${t}. ${b}`} className="grid grid-cols-[3rem_1fr] gap-4">
                      <span className="font-display text-4xl leading-none text-[#e6c27a]">{String(i + 1).padStart(2, "0")}</span>
                      <div>
                        <h3 className="font-semibold text-ivory">{t}</h3>
                        <p className="mt-1 text-sm leading-relaxed text-ivory/65">{b}</p>
                      </div>
                    </li>
                  ))}
                </ol>
                <a
                  data-reveal
                  data-host-point="Book a design consultation right here, and we'll plan your home in 3D with you."
                  href="#contact"
                  className="mt-8 inline-block bg-[#e6c27a] [@media(max-height:820px)]:mt-5 px-7 py-3.5 text-sm font-semibold tracking-wide text-[#16301e] transition hover:bg-[#f0d08e]"
                >
                  Book a design consultation
                </a>
              </div>
              <StudioPreview />
            </div>
          </section>

          {/* Themes: eight palettes */}
          <section
            id="themes"
            className="scroll-mt-20 bg-[#faf6ee] px-4 py-14 sm:px-8 sm:py-16 lg:flex lg:min-h-[calc(100svh-4.5rem)] lg:items-center lg:py-10"
            data-host-section="themes"
            data-host-g="Eight palettes to start from. Chettinad is my favourite!"
            data-host-s="Mine is Japandi: pale oak, paper, moss and smoked oak. Pick one, then make it yours."
          >
            <div className="mx-auto w-full max-w-7xl">
              <SectionHeading accent="#a8822e" eyebrow="Design themes" title="Find your palette." intro="Eight palettes to start from, each with its own character. Pick one, then make it yours with your designer." />
              <div data-perch className="mt-8 grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-4 [@media(max-height:820px)]:mt-5">
                {themes.map((t) => (
                  <article data-reveal key={t.name} data-host-target={`${t.name}: ${t.note}.`} className="bg-white/70 p-2.5 ring-1 ring-ink/5">
                    <div className="grid aspect-[4/3] grid-rows-[3fr_1fr_1fr_1fr] lg:aspect-[16/7] [@media(max-height:820px)]:lg:aspect-[16/6]">
                      {t.colors.map((c) => (
                        <span key={c} style={{ background: c }} />
                      ))}
                    </div>
                    <div className="px-1.5 pt-3 pb-1">
                      <h3 className="font-display text-xl font-semibold text-ink">{t.name}</h3>
                      <p className="mt-1 text-sm text-ink-soft">{t.note}</p>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>

          {/* Process: Japandi oak and moss */}
          <section
            id="process"
            className="scroll-mt-20 bg-[#ece2d1] px-4 py-14 sm:px-8 sm:py-16 lg:flex lg:min-h-[calc(100svh-4.5rem)] lg:items-center lg:py-10"
            data-host-section="process"
            data-host-first="S"
            data-host-g="And one accountable team, all the way from the first chat to handover."
            data-host-s="Six steps, from the first conversation to the day you move in."
          >
            <div className="mx-auto w-full max-w-7xl">
              <SectionHeading accent="#4b5a3a" eyebrow="How we work" title="Six steps, one team." />
              <ol data-perch className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
                {process.map(([t, b], i) => (
                  <li data-reveal key={t} data-host-target={`Step ${i + 1}, ${t}: ${b}`} className="border-t border-[#4b5a3a]/30 pt-6">
                    <span className="eyebrow text-[#4b5a3a]">Step {i + 1}</span>
                    <h3 className="font-display mt-3 text-3xl font-semibold text-ink">{t}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-ink-soft">{b}</p>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          {/* Contact: Italian marble and gilt */}
          <section
            id="contact"
            className="scroll-mt-20 bg-[#f7f3eb] px-4 py-14 sm:px-8 sm:py-16 lg:flex lg:min-h-[calc(100svh-4.5rem)] lg:items-center lg:py-10"
            data-host-section="contact"
            data-host-g="All we need is your floor plan to start."
            data-host-s="Leave your details here for an enquiry, and a designer will call you back."
          >
            <div className="mx-auto w-full grid max-w-7xl gap-16 lg:grid-cols-[1fr_1.3fr]">
              <SectionHeading
                accent="#a8822e"
                eyebrow="Begin"
                title="Let's talk about your home."
                intro="Tell us a little about your space. A designer will get back to you to arrange a consultation."
              />
              <div data-reveal data-perch data-host-target="Leave your details here for an enquiry. A floor plan, even a photo of one, is all we need to start.">
                <EnquiryForm />
              </div>
            </div>
          </section>
        </Reveal>
      </main>
      <SiteFooter />
      <BackToTop />
    </>
  );
}

/** Stylised preview of the studio: a plan with furniture and a fit check. */
function StudioPreview() {
  return (
    <div data-reveal className="relative aspect-square w-full max-w-md justify-self-center xl:max-w-[27rem] [@media(max-height:820px)]:max-w-sm bg-[#10251a] p-6 ring-1 ring-ivory/10 sm:p-10">
      <svg viewBox="0 0 400 400" className="h-full w-full" aria-label="Illustration of a floor plan with furniture placed to scale" role="img">
        <defs>
          <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M20 0H0V20" fill="none" stroke="#faf8f3" strokeOpacity="0.06" />
          </pattern>
        </defs>
        <rect width="400" height="400" fill="url(#grid)" />
        <g fill="none" stroke="#faf8f3" strokeWidth="6" strokeLinecap="square">
          <path d="M30 30h340v340H30z" />
          <path d="M210 30v120M210 200v170M30 220h120M190 220h20" />
        </g>
        <path d="M150 220a40 40 0 0 1 40-40" fill="none" stroke="#cfa761" strokeWidth="1.5" strokeDasharray="4 4" />
        <g fill="#cfa761" fillOpacity="0.85">
          <rect x="240" y="60" width="100" height="40" rx="4" />
          <rect x="262" y="125" width="56" height="34" rx="17" />
          <rect x="60" y="60" width="110" height="80" rx="4" fillOpacity="0.5" />
        </g>
        <g fill="#ad7e36">
          <rect x="60" y="260" width="90" height="70" rx="4" />
        </g>
        <rect x="240" y="270" width="110" height="60" rx="4" fill="none" stroke="#9fbf6a" strokeWidth="2.5" strokeDasharray="6 4" />
        <g fontFamily="var(--font-sans)" fontSize="11" fill="#faf8f3" fillOpacity="0.8">
          <text x="240" y="52">Living · 4.6 × 3.8 m</text>
          <text x="60" y="52">Dining</text>
          <text x="60" y="250">Bedroom</text>
          <text x="240" y="262">Wardrobe fits ✓</text>
        </g>
      </svg>
      <div className="absolute right-4 bottom-4 bg-ivory px-4 py-3 text-ink shadow-lg sm:right-8 sm:bottom-8">
        <p className="eyebrow text-[#9e5a1d]">Live quotation</p>
        <p className="font-display text-xl font-semibold">Itemised quote, ready to download</p>
      </div>
    </div>
  );
}
