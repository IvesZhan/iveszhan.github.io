import { parseDesignBrief } from "./design-brief.js";
import { applyFurnitureRequirements, buildInitialLayout } from "./realtime-scene.js?v=studio-version-save";
import { stylePalettes } from "./style-palettes.js";

const initialFloors = {
  modern: "tile800", wood: "wood", vintage: "walnut", modern_luxury: "marble", italian: "marble",
  wabi_sabi: "tile600", new_chinese: "walnut", french: "wood", scandinavian: "wood", industrial: "terrazzo", american: "walnut",
};

function applyInitialFinishes(layout, source, styleId) {
  if (!Object.hasOwn(initialFloors, styleId)) return;
  const floor = initialFloors[styleId];
  const [, wood, textile, trim] = stylePalettes[styleId];
  const importedItems = new Set((source.items ?? []).map(({ id }) => id));

  for (const room of layout.rooms) {
    if (room.editorMaterial || room.excludeFromRoutes) continue;
    const name = `${room.name} ${room.id}`;
    if (/卫|浴|bath|toilet/i.test(name)) room.editorMaterial = "antislip";
    else if (/厨房|kitchen/i.test(name)) room.editorMaterial = "tile800";
    else if (/卧|儿童|bedroom/i.test(name)) room.editorMaterial = floor === "walnut" ? "walnut" : "wood";
    else room.editorMaterial = floor;
  }

  for (const item of layout.items) {
    if (item.editorColor || importedItems.has(item.id) || item.editorType === "toilet") continue;
    const kind = `${item.editorType ?? ""} ${item.name}`;
    const color = /地毯|rug/i.test(kind) ? trim : /沙发|床(?!头)|椅|sofa|\bbed\b|chair/i.test(kind) ? textile : wood;
    item.editorColor = `#${color.toString(16).padStart(6, "0")}`;
  }
}

export function planRealtimeDesign(source, brief, styleId) {
  const initial = buildInitialLayout(source);
  const requirements = parseDesignBrief(brief, initial);
  const { layout, applied, needsReview } = applyFurnitureRequirements(initial, requirements.directives);
  applyInitialFinishes(layout, source, styleId);
  return {
    layout,
    design: { schema: "realtime-design/v1", applied, needsReview: [...requirements.needsReview, ...needsReview] },
  };
}
