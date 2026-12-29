/**
 * Lines and shortcuts for the two guides. G is the taller one in the green sweatshirt; S carries the
 * drawing tablet. Edit the copy here.
 */

export type GuideId = "G" | "S";

export type Line = {
  who: GuideId;
  text: string;
};

/** Said once, as they walk in on the home page. */
export const INTRO: Line[] = [
  { who: "G", text: "Hi! We're your guides at Aganira iSpaces." },
  { who: "S", text: "Point at anything in the studio and we'll show you around." },
  { who: "G", text: "Click either of us for shortcuts around the site." },
];

export const SHORTCUT_LINE: Record<GuideId, string> = {
  G: "Where shall we go?",
  S: "I can take you to any of these.",
};

/** Section ids on the home page. */
export const SHORTCUTS = [
  { id: "services", label: "Services" },
  { id: "studio", label: "How we design" },
  { id: "themes", label: "Themes" },
  { id: "process", label: "Process" },
  { id: "contact", label: "Consult" },
] as const;

/** What the guides walk over to and point at: anything marked, plus links and buttons. */
export const TARGETS = "[data-mascot-target], [data-mascot], a[href], button";

/** Fired by the 3D studio when a prop is hovered, so a guide can point at it. */
export type GuidePointDetail = { x: number; y: number; tip?: string; id: string } | null;
export const GUIDE_POINT_EVENT = "aganira:guide-point";
