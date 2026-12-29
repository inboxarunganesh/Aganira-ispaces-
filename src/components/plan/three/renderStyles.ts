/**
 * Rendering styles for the studio's outputs (rendered images and 360° panoramas). A style only sets
 * the light and the camera's exposure; the model's geometry, materials and camera are never changed.
 */
export type RenderStyle = {
  id: string;
  label: string;
  note: string;
  /** Room lights on and a dark sky (the scene's night mode). */
  night: boolean;
  /** Sky seen through the windows: zenith and horizon colours. */
  sky: [string, string];
  /** How strongly the sky lights the rooms. */
  skyStrength: number;
  exposure: number;
  /** Swatch for the picker. */
  swatch: string;
};

export const renderStyles: RenderStyle[] = [
  { id: "daylight", label: "Bright daylight", note: "Clear, neutral midday light: true colours for finish approvals.", night: false, sky: ["#d6e6f7", "#f4efe6"], skyStrength: 2.6, exposure: 1.15, swatch: "linear-gradient(135deg,#dfeaf6,#f6f0e4)" },
  { id: "golden", label: "Golden hour", note: "Low, warm sun and honeyed tones: the most inviting look for clients.", night: false, sky: ["#f2c58f", "#ffe7c4"], skyStrength: 2.2, exposure: 1.1, swatch: "linear-gradient(135deg,#f0b46a,#ffe2b8)" },
  { id: "studio", label: "Soft white studio", note: "Even, shadowless white light, like a catalogue shoot.", night: false, sky: ["#ffffff", "#f3f1ed"], skyStrength: 3.4, exposure: 1.25, swatch: "linear-gradient(135deg,#ffffff,#e9e6e0)" },
  { id: "evening", label: "Warm evening", note: "Dusk outside, every room light on: cove strips and downlights glow.", night: true, sky: ["#2b3a5c", "#6b5a6e"], skyStrength: 0.45, exposure: 1.2, swatch: "linear-gradient(135deg,#2b3a5c,#d9a066)" },
  { id: "night", label: "Moody night", note: "Dark sky, pools of warm light: dramatic and intimate.", night: true, sky: ["#0a0d16", "#0d0b09"], skyStrength: 0.15, exposure: 1.25, swatch: "linear-gradient(135deg,#0a0d16,#7a5230)" },
];

export const styleById = (id: string) => renderStyles.find((s) => s.id === id) ?? renderStyles[0];
