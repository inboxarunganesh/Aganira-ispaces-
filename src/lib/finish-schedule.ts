/**
 * The finish schedule: for each room, what goes on the walls, floor and
 * ceiling, the shutter laminates, worktops, veneer and upholstery, with the
 * colour of each. Shared by the presentation PDF and the Excel schedule.
 */
import { accentLabels, ceilingLabels, defaultRoomDesign, finishOf, type RoomDesign } from "./finishes";
import { roomDimensions, roomAreaM2, mmPerPx, SQFT_PER_M2, type PlanData } from "./plan";

export type ScheduleRow = { item: string; finish: string; colour: string | null };
export type RoomSchedule = { floor: string; room: string; size: string | null; areaSqft: number | null; rows: ScheduleRow[]; notes: string };

const kelvinNames: Record<number, string> = { 2700: "warm (2700K)", 3000: "warm white (3000K)", 4000: "neutral (4000K)", 6000: "cool (6000K)" };

export function roomScheduleRows(d: RoomDesign): ScheduleRow[] {
  const f = (id: string, fb: string) => finishOf(id, fb);
  const row = (item: string, id: string, fb: string): ScheduleRow => {
    const x = f(id, fb);
    return { item, finish: x.name, colour: x.colour };
  };
  const rows: ScheduleRow[] = [row("Walls", d.wall, "paint-ivory"), row("Floor", d.floor, "floor-beige-marble")];
  if (d.accent.style !== "none") {
    const x = f(d.accent.finish, "paint-ivory");
    rows.push({ item: `Feature wall (wall ${d.accent.edge + 1})`, finish: `${accentLabels[d.accent.style]}: ${x.name}`, colour: x.colour });
  }
  const c = d.ceiling;
  const lights = [c.type === "peripheral" || c.type === "tray" ? (c.cove ? "cove LED strip" : null) : null, c.downlights ? "recessed downlights" : null, c.fan ? "ceiling fan" : null].filter(Boolean).join(", ");
  rows.push({ item: "Ceiling", finish: `${ceilingLabels[c.type]}${c.type !== "plain" && c.type !== "rafters" ? `, ${c.dropMm} mm drop` : ""}`, colour: c.type === "wood-panel" || c.type === "rafters" ? f(d.veneer, "veneer-walnut").colour : "#f6f4f0" });
  if (lights) rows.push({ item: "Lighting", finish: `${lights}; ${kelvinNames[c.kelvin] ?? `${c.kelvin}K`}`, colour: null });
  rows.push(row("Shutters", d.laminate, "lam-cream"), row("Second shade", d.laminate2, "lam-latte"), row("Worktop / tops", d.worktop, "stone-crema"), row("Veneer (doors, panels)", d.veneer, "veneer-walnut"), row("Upholstery", d.fabric, "fab-ivory-boucle"));
  return rows;
}

export function planSchedule(planName: string, plan: PlanData): RoomSchedule[] {
  const mmPx = mmPerPx(plan);
  return plan.rooms.map((r) => {
    const d = plan.design.rooms[r.id] ?? defaultRoomDesign(r.type, plan.design.roomThemes[r.id] ?? plan.design.theme);
    const area = roomAreaM2(r, mmPx);
    return { floor: planName, room: r.name, size: roomDimensions(r, mmPx), areaSqft: area === null ? null : Math.round(area * SQFT_PER_M2), rows: roomScheduleRows(d), notes: d.notes };
  });
}
