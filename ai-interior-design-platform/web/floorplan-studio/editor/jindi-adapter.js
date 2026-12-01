const toMillimeters = (meters) => Math.round(meters * 1000);
const mmPoint = (point) => point.map(toMillimeters);
const midpoint = (low, high) => (low + high) / 2;
const materials = new Set(["wood", "walnut", "tile800", "tile600", "marble", "antislip", "terrazzo", "carpet"]);

function roomCenter(points) {
  const [x, y] = points.reduce(([x, y], [px, py]) => [x + px, y + py], [0, 0]);
  return [x / points.length, y / points.length];
}

export function offsetGlazingPath({ points, miters }, offset) {
  return points.map(([x, y], i) => [x + miters[i][0] * offset, y + miters[i][1] * offset]);
}

function curvedGlazing(opening, walls) {
  const points = opening.curve.points.map(mmPoint);
  const normals = points.slice(1).map(([x, y], i) => {
    const dx = x - points[i][0], dy = y - points[i][1];
    const length = Math.hypot(dx, dy);
    if (length === 0) throw new Error("弧形窗轮廓含重复节点。");
    return [-dy / length, dx / length];
  });
  const miters = points.map((_, i) => {
    const [x0, y0] = normals[Math.max(0, i - 1)];
    const [x1, y1] = normals[Math.min(i, normals.length - 1)];
    const scale = Math.max(.5, 1 + x0 * x1 + y0 * y1);
    return [(x0 + x1) / scale, (y0 + y1) / scale];
  });
  const wall = walls.get(opening.wallId);
  const arcWalls = opening.curve.wallIds.map((id) => walls.get(id));
  const thickness = toMillimeters(Math.max(...arcWalls.map(({ thicknessM }) => thicknessM)));
  const profile = { points, miters };
  const outer = offsetGlazingPath(profile, thickness / 2);
  const inner = offsetGlazingPath(profile, -thickness / 2);
  return {
    ...profile,
    id: opening.id,
    sill: opening.sillM,
    head: opening.sillM + opening.heightM,
    wallHeight: wall.heightM,
    wallThickness: toMillimeters(wall.thicknessM),
    outline: [...outer, ...inner.slice().reverse()],
    guides: [-1, 1].map((direction) => offsetGlazingPath(profile, thickness * direction / 6)),
    segmentBounds: points.slice(1).map((_, i) => {
      const corners = [outer[i], inner[i], outer[i + 1], inner[i + 1]];
      const xs = corners.map(([x]) => x), ys = corners.map(([, y]) => y);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    }),
  };
}

function architecturalOpening(opening, rect, vertical, rooms, plane, low, high, entranceId) {
  const { id, name, kind, roomIds, sillM: sill, heightM: height } = opening;
  const room = rooms.find(({ id }) => id === roomIds[0]);
  if (kind === "window") {
    const inwardSign = Math.sign((room?.at[vertical ? 0 : 1] ?? plane + 1) - plane) || 1;
    const inward = vertical ? [inwardSign, 0] : [0, inwardSign];
    const system = opening.glazingSystem ? { glazingSystem: opening.glazingSystem } : {};
    return { group: "windows", value: [...rect, { id, sill, head: sill + height, roomId: room?.id, inward, ...system }] };
  }
  if (kind === "passage" || opening.doorType !== "hinged" && opening.doorType !== "sliding") {
    return { group: "passages", value: { rect, height, sill, ...(id === "living-laundry-open" && { continuousFloor: true }) } };
  }
  if (opening.doorType === "sliding") {
    const value = { rect, v: vertical, height, sill };
    if (opening.slidePark === "start") {
      const axis = vertical ? 1 : 0;
      const direction = opening.segment[0][axis] < opening.segment[1][axis] ? -1 : 1;
      const toward = rooms.find(({ id }) => id === roomIds[1]);
      const crossedAxis = 1 - axis;
      const side = Math.sign((toward?.at[crossedAxis] ?? plane + 1) - plane) || 1;
      const wallDepth = rect[crossedAxis + 2] - rect[crossedAxis];
      const center = plane + side * (wallDepth / 2 + 26);
      const frame = toMillimeters(opening.frameThicknessM ?? .022);
      const inner = (direction < 0 ? low : high) - direction * Math.min(16, frame);
      const outer = inner + direction * (high - low - 18);
      const orientedRect = (a, b, depth) => vertical
        ? [center - depth / 2, Math.min(a, b), center + depth / 2, Math.max(a, b)]
        : [Math.min(a, b), center - depth / 2, Math.max(a, b), center + depth / 2];
      value.parkedPanel = {
        rect: orientedRect(inner, outer, 29),
        track: orientedRect(outer + direction * 14, direction < 0 ? high : low, 45),
        frame,
      };
    }
    return { group: "slides", value };
  }
  if (!opening.hinge || !opening.swingSide) return { group: "passages", value: { rect, height, sill } };

  const variableAxis = vertical ? 1 : 0;
  const pin = opening.segment[opening.hinge === "start" ? 0 : 1][variableAxis];
  const end = opening.segment[opening.hinge === "start" ? 1 : 0][variableAxis];
  const direction = Math.sign(end - pin);
  const hingeAxis = direction > 0 ? low : high;
  const h = vertical ? [plane, hingeAxis] : [hingeAxis, plane];
  const c = vertical ? [0, direction] : [direction, 0];
  return { group: "doors", value: { name, rect, h, c, o: opening.swingSide, len: high - low, entry: id === entranceId, height, sill } };
}

export function adaptJindiDesign(source) {
  if (source?.schema !== "layout-review/v1" || !source.walls?.length || !Array.isArray(source.rooms)) {
    throw new Error("户型数据格式无效。");
  }
  const rooms = source.rooms.map((room) => {
    const poly = room.polygon.map(mmPoint);
    const mat = materials.has(room.editorMaterial) ? room.editorMaterial : "tile800";
    return { id: room.id, name: room.name, poly, mat, at: roomCenter(poly), counted: !room.excludeFromRoutes };
  });
  const architecture = { walls: [], windows: [], curvedWindows: [], doors: [], slides: [], passages: [] };
  const wallsById = new Map(source.walls.map((wall) => [wall.id, wall]));
  const openingByWall = new Map();
  const curvedWallIds = new Set();
  for (const opening of source.openings) {
    if (!opening.wallId || opening.excludedReason) continue;
    if (!openingByWall.has(opening.wallId)) openingByWall.set(opening.wallId, []);
    openingByWall.get(opening.wallId).push(opening);
    if (opening.kind === "window" && opening.curve?.kind === "arc") {
      architecture.curvedWindows.push(curvedGlazing(opening, wallsById));
      opening.curve.wallIds.forEach((id) => curvedWallIds.add(id));
    }
  }

  const extents = architecture.curvedWindows.flatMap((window) => window.segmentBounds);
  const centerLines = [];
  for (const wall of source.walls) {
    const [x0, y0] = mmPoint(wall.start);
    const [x1, y1] = mmPoint(wall.end);
    centerLines.push([x0, y0], [x1, y1]);
    if (curvedWallIds.has(wall.id)) continue;
    const vertical = x0 === x1;
    if (!vertical && y0 !== y1) throw new Error("当前编辑器支持正交墙线，含斜墙的户型可继续使用空间校对。");
    const axis = vertical ? 1 : 0;
    const start = vertical ? Math.min(y0, y1) : Math.min(x0, x1);
    const end = vertical ? Math.max(y0, y1) : Math.max(x0, x1);
    const plane = vertical ? x0 : y0;
    const halfThickness = toMillimeters(wall.thicknessM) / 2;
    const wallKind = ["b", "n", "low"].includes(wall.editorKind) ? wall.editorKind : "e";
    const rect = (a, b) => vertical
      ? [plane - halfThickness, a, plane + halfThickness, b]
      : [a, plane - halfThickness, b, plane + halfThickness];
    extents.push(rect(start, end));
    const indexed = (openingByWall.get(wall.id) ?? []).map((opening) => {
      const [a, b] = opening.segment.map((point) => toMillimeters(point[axis])).sort((a, b) => a - b);
      return { opening, a, b };
    }).sort((a, b) => a.a - b.a);
    let cursor = start;
    for (const { opening, a, b } of indexed) {
      const low = Math.max(cursor, a);
      const high = Math.min(end, b);
      if (high <= low) continue;
      if (low > cursor) architecture.walls.push([...rect(cursor, low), wallKind, wall.heightM]);
      const { group, value } = architecturalOpening(opening, rect(low, high), vertical, rooms, plane, low, high, source.entranceId);
      architecture[group].push(value);
      cursor = high;
    }
    if (end > cursor) architecture.walls.push([...rect(cursor, end), wallKind, wall.heightM]);
  }

  const [[minX, minY], [maxX, maxY]] = [
    [Math.min(...extents.map(([x]) => x)), Math.min(...extents.map(([, y]) => y))],
    [Math.max(...extents.map(([, , x]) => x)), Math.max(...extents.map(([, , , y]) => y))],
  ];
  const furniture = source.items.map((item) => {
    const [cx, cy] = mmPoint(item.center);
    return {
      id: item.id, type: item.editorType ?? "cabinet", name: item.name, cx, cy,
      w: toMillimeters(item.widthM), d: toMillimeters(item.depthM),
      rot: item.editorRotationDeg ?? Math.round(item.rotationRad * 180 / Math.PI),
      color: item.editorColor ?? "#d6c2a6",
      elevation: ["tvstand", "dryingrack"].includes(item.editorType) ? item.bottomM : 0,
    };
  });
  const bounds = { x: minX - 1070, y: minY - 1040, w: maxX - minX + 1790, h: maxY - minY + 1760 };
  const dimensionExtent = {
    minX: Math.min(...centerLines.map(([x]) => x)),
    maxX: Math.max(...centerLines.map(([x]) => x)),
    minY: Math.min(...centerLines.map(([, y]) => y)),
    maxY: Math.max(...centerLines.map(([, y]) => y)),
  };
  return {
    ...architecture, rooms, furniture, bounds, dimensionExtent, extent: { minX, minY, maxX, maxY },
    center: [midpoint(minX, maxX), midpoint(minY, maxY)],
    ceiling: source.source?.ceilingHeightM ?? 2.8,
    walkFrames: Object.fromEntries((source.viewpoints ?? []).map((frame) =>
      [frame.roomId, frame.walkView ?? frame])),
  };
}
