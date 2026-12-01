import { containsPoint } from "./scene.js";

export function roomFurniture(layout, room) {
  return layout.items.filter((item) => item.roomId === room.id || (!item.roomId && containsPoint(item.center, room.polygon)));
}

export function creamAssetKey(item, models) {
  const label = `${item.name} ${item.id}`;
  if (item.editorType === "rug" || (!item.editorType && /地毯|\brug\b/i.test(label))) return "rug";
  for (const [key, asset] of Object.entries(models)) {
    if (key === "dining-table" && item.shape === "round") continue;
    if (asset.exclude && new RegExp(asset.exclude, "i").test(label)) continue;
    if (item.editorType ? asset.editorTypes.includes(item.editorType) : new RegExp(asset.match, "i").test(label)) return key;
  }
  return null;
}

export function missingRoomAssets(layout, room, models) {
  const items = roomFurniture(layout, room);
  const missing = new Set();
  let hasFurniture = false;
  for (const item of items) {
    const key = creamAssetKey(item, models);
    if (!key) missing.add(item.name);
    else if (key !== "rug" && key !== "plant") hasFurniture = true;
  }
  if (missing.size) return `高清渲染还缺少对应模型：${[...missing].join("、")}。`;
  const circulation = /过道|走廊|通道|电梯厅|阳台|hallway|corridor|balcony|loggia/i.test(room.name);
  return hasFurniture || circulation ? "" : "请先在工作台布置本房间的主要家具并保存。";
}
