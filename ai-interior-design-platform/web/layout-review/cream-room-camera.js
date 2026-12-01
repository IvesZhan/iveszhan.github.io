import { containsPoint, getLayoutBounds } from "./scene.js";
import { roomFurniture } from "./cream-assets.js";
import { createWalkNavigation } from "./walk-navigation.js";

function blocksView(item, x, y, z) {
  if (y < item.bottomM || y > item.bottomM + item.heightM) return false;
  const angle = Number.isFinite(item.editorRotationDeg) ? item.editorRotationDeg * Math.PI / 180 : item.rotationRad;
  const c = Math.cos(angle), s = Math.sin(angle);
  const dx = x - item.center[0], dz = z - item.center[1];
  return Math.abs(dx * c + dz * s) <= item.widthM / 2 && Math.abs(dz * c - dx * s) <= item.depthM / 2;
}

// Metric Y-up coordinates are consumed unchanged by the preview and the cloud job.
export function planCreamRoomCamera(layout, roomId) {
  const room = layout.rooms.find((entry) => entry.id === roomId && !entry.excludeFromRoutes);
  if (!room) throw new Error("当前版本中找不到这个室内空间。");
  const navigation = createWalkNavigation(layout, { includeDoorLeaves: true });
  const usable = (point) => containsPoint(point, room.polygon) && navigation.canOccupy(point);
  const items = roomFurniture(layout, room);
  const heights = layout.walls.map((wall) => wall.heightM).filter((h) => h > 1.9).sort((a, b) => a - b);
  const ceiling = heights[Math.floor(heights.length / 2)] || 2.7;
  function canUsePose(pose) {
    if (!pose) return false;
    const [x, y, z] = pose.positionM;
    if (y < .3 || y > ceiling - .12 || !usable([x, z])) return false;
    const [tx, ty, tz] = pose.targetM;
    const distance = Math.hypot(tx - x, ty - y, tz - z);
    if (distance < .1) return false;
    // A stored camera may deliberately look through a doorway. Only reject a blocked foreground.
    const reach = Math.min(distance * .85, 1.15);
    for (let step = 1; step <= 12; step++) {
      const t = reach / distance * step / 12;
      if (items.some((item) => blocksView(item, x + (tx - x) * t, y + (ty - y) * t, z + (tz - z) * t))) return false;
    }
    return true;
  }
  for (const view of layout.viewpoints || []) {
    if (view.roomId !== roomId) continue;
    for (const pose of [view.walkView, view]) {
      if (canUsePose(pose)) {
        return { position: pose.positionM, target: pose.targetM, verticalFov: pose.verticalFovDeg ?? 52 };
      }
    }
  }

  const { minX, maxX, minZ, maxZ } = getLayoutBounds({ rooms: [room], walls: [] });
  const candidates = [];
  for (const u of [.10, .22, .36, .50, .64, .78, .90]) {
    for (const v of [.10, .22, .36, .50, .64, .78, .90]) {
      const point = [minX + (maxX - minX) * u, minZ + (maxZ - minZ) * v];
      if (usable(point)) candidates.push(point);
    }
  }
  if (!candidates.length) throw new Error("房间里找不到可取景的位置，请在工作台检查家具间距。");

  const subject = items.find((item) => /沙发|双人床|单人床|sofa|^bed$/i.test(item.editorType || item.name))
    || items.find((item) => /餐桌|书桌|浴室柜|台盆|橱柜|dining|table|desk|vanity|counter/i.test(item.editorType || item.name))
    || items.find((item) => item.heightM + item.bottomM > .5);
  const center = [(minX + maxX) / 2, (minZ + maxZ) / 2];
  const target = subject?.center || (containsPoint(center, room.polygon) ? center : candidates[Math.floor(candidates.length / 2)]);
  const eye = 1.48;
  const targetHeight = subject ? Math.min(1.30, Math.max(.80, subject.bottomM + subject.heightM * .77)) : 1.18;
  const foreground = items.filter((item) => item !== subject && item.heightM + item.bottomM > targetHeight);
  function score(point) {
    const dx = target[0] - point[0], dz = target[1] - point[1];
    const distance = Math.hypot(dx, dz);
    if (distance < .45) return -Infinity;
    // Keep the frame inside a concave room and out of tall joinery.
    for (let step = 1; step < 16; step++) {
      const t = step / 16;
      const x = point[0] + dx * t, z = point[1] + dz * t;
      if (!containsPoint([x, z], room.polygon)) return -Infinity;
      const h = eye + (targetHeight - eye) * t;
      if (foreground.some((item) => blocksView(item, x, h, z))) return -Infinity;
    }
    const angle = subject?.rotationRad ?? 0;
    const diagonal = Math.abs((dx * Math.cos(angle) + dz * Math.sin(angle)) * (dz * Math.cos(angle) - dx * Math.sin(angle))) / (distance * distance);
    if (!subject) return Math.min(distance, 3.8) + diagonal * .4;
    const idealDistance = Math.max(2.1, Math.min(4.4, Math.max(subject.widthM, subject.depthM) * 1.65));
    let composition = -Math.abs(distance - idealDistance) + diagonal * .75;
    if (/sofa|沙发/i.test(subject.editorType || subject.name)) {
      // The saved sofa's back is along its long edge. Look at the upholstery from the seating side.
      const coffee = items.find((item) => /coffeetable|茶几/i.test(item.editorType || item.name));
      if (coffee) {
        const fx = coffee.center[0] - target[0], fz = coffee.center[1] - target[1];
        composition += 2.7 * (-dx * fx - dz * fz) / (distance * Math.max(.01, Math.hypot(fx, fz)));
      }
    }
    return composition;
  }
  let position, best = -Infinity;
  for (const candidate of candidates) {
    const value = score(candidate);
    if (value > best) { position = candidate; best = value; }
  }
  if (!position) throw new Error("当前家具遮住了房间机位，请调整摆放或保存可用机位。");
  return { position: [position[0], eye, position[1]], target: [target[0], targetHeight, target[1]], verticalFov: 55 };
}
