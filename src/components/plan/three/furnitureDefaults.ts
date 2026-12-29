import type { PlacedItem } from "@/lib/plan";

/** Where a piece's underside sits by default (mm): wall units and hoods hang, counter-top items sit on the worktop. */
export function defaultElevationMm(model: PlacedItem["model"]) {
  if (model === "kitchen-wall") return 1450;
  if (model === "chimney") return 1500;
  if (model === "open-shelf") return 1550;
  if (model === "microwave" || model === "kitchen-props") return 850;
  return 0;
}
