// SPDX-License-Identifier: GPL-3.0-or-later
import { extractOpeningEvidence } from "./dwg-openings.js?v=native-opening-returns";

const boundsOf = (points) => [0, 1, 0, 1].map((axis, index) =>
  (index < 2 ? Math.min : Math.max)(...points.map((point) => point[axis])));
export function paddedDwgViewBox([left, top, width, height]) {
  const pad = Math.max(width, height) * 0.015;
  return [left - pad, top - pad, width + 2 * pad, height + 2 * pad];
}

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const centerOf = ([x, z, right, bottom]) => [(x + right) / 2, (z + bottom) / 2];
const inBox = (point, box, padding = 0) => point.every((value, axis) =>
  value >= box[axis] - padding && value <= box[axis + 2] + padding);
const cadPoint = (p) => [p?.x, p?.y];
const glazingLayer = (layer) => /(?:^|[-_ ])(?:window|glazing|glazed)(?:$|[-_ ])|玻璃|窗线|窗框|外窗/i.test(layer ?? "");
const regularPlane = (e) => !e.extrusionDirection?.x && !e.extrusionDirection?.y && !(e.extrusionDirection?.z < 0);
const lineAxis = ([a, b]) => {
  const [x, z] = a.map((value, axis) => Math.abs(b[axis] - value));
  return x >= 4 && z < 1 ? 0 : z >= 4 && x < 1 ? 1 : -1;
};

function pathOf(entity) {
  if (entity.type === "LINE") return [entity.startPoint, entity.endPoint].filter(Boolean);
  return entity.type === "LWPOLYLINE" && entity.vertices?.length <= 1024 ? entity.vertices : [];
}

function pathEdges(vertices, closed) {
  const points = closed ? [...vertices, vertices[0]] : vertices;
  return points.slice(1).map((point, i) => [points[i], point]);
}

function dimensionTraces(entities, lines, grid, unitCode, gridSpans) {
  const axisLines = lines.slice(0, 25000).flatMap((line) => {
    const axis = lineAxis(line);
    if (axis < 0) return [];
    const sorted = [...line].sort((a, b) => a[axis] - b[axis]);
    return [{ axis, line: sorted, span: sorted[1][axis] - sorted[0][axis] }];
  });
  const labels = entities.filter((e) => ["TEXT", "MTEXT"].includes(e.type)).slice(0, 800).flatMap((e) => {
    const [label] = (e.text ?? "").match(/^\s*[1-9]\d{2,4}\s*$/) ?? [];
    if (!label || !e.insertionPoint) return [];
    return [{ mm: Number(label), point: grid(cadPoint(e.insertionPoint)) }];
  });
  const traced = labels.flatMap(({ mm, point }) => axisLines.flatMap(({ axis, line: [a, b], span }) => {
    if (span < 240 || Math.abs(point[axis] - (a[axis] + b[axis]) / 2) >= Math.min(65, span * 0.095) ||
        Math.abs(point[1 - axis] - a[1 - axis]) < 2 || Math.abs(point[1 - axis] - a[1 - axis]) > 18) return [];
    const ticked = [a, b].map((end) => axisLines.find(({ axis: tickAxis, line: tick, span: tickSpan }) =>
      tickAxis === 1 - axis && tickSpan <= 65 && inBox(end, boundsOf(tick), 3.5)));
    if (ticked.some((tick) => !tick)) return [];
    const line = [a, b].map((end, i) => end.map((value, j) => j === axis ? ticked[i].line[0][axis] : value));
    const length = line[1][axis] - line[0][axis];
    return [{ axis, line, mm, ratio: mm / length / gridSpans[axis] }];
  }));
  const agreement = traced.flatMap((x) => x.axis === 0 ? traced.flatMap((z) => z.axis === 1 &&
    Math.abs(x.ratio / z.ratio - 1) < 0.025 ? [{ ratio: (x.ratio + z.ratio) / 2, area: x.mm * z.mm }] : []) : [])
    .sort((a, b) => b.area - a.area)[0];
  const corroborated = agreement ? traced.filter(({ ratio }) => Math.abs(ratio / agreement.ratio - 1) < 0.025) : [];
  const units = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000 }[unitCode];
  const measured = units ? entities.flatMap((e) => {
    if (e.type !== "DIMENSION" || !["AcDbAlignedDimension", "AcDbRotatedDimension"].includes(e.subclassMarker) ||
        e.text?.trim() && e.text.trim() !== "<>" || !e.subDefinitionPoint1 || !e.subDefinitionPoint2 || !e.definitionPoint) return [];
    const endpoints = [e.subDefinitionPoint1, e.subDefinitionPoint2].map(cadPoint);
    const axis = lineAxis(endpoints.map(grid));
    if (axis < 0 || Math.abs(e.measurement / Math.abs(endpoints[1][axis] - endpoints[0][axis]) - 1) > 0.015) return [];
    const fixed = grid(cadPoint(e.definitionPoint))[1 - axis];
    const line = endpoints.map(grid).sort((a, b) => a[axis] - b[axis]).map((point) =>
      axis === 0 ? [point[0], fixed] : [fixed, point[1]]);
    const span = line[1][axis] - line[0][axis];
    return span >= 240 ? [{ axis, line, span, mm: Math.round(e.measurement * units) }] : [];
  }) : [];
  // A pair of traced, printed totals takes precedence over unscaled construction dimensions.
  const pool = corroborated.length ? corroborated : measured;
  return [0, 1].flatMap((axis) => {
    const candidates = pool.filter((entry) => entry.axis === axis);
    candidates.sort((a, b) => (b.line[1][axis] - b.line[0][axis]) - (a.line[1][axis] - a.line[0][axis]));
    const best = candidates[0];
    if (!best || best.mm < 2000 || best.mm > 80000 ||
        candidates.some(({ line, mm }) => {
          const span = line[1][axis] - line[0][axis];
          const bestSpan = best.line[1][axis] - best.line[0][axis];
          return span > bestSpan * 0.75 && Math.abs(mm / span / (best.mm / bestSpan) - 1) > 0.03;
        })) return [];
    const [a, b] = best.line.map((point) => point.map(Math.round));
    return [{ segment: [a, b], label: String(best.mm), confidence: 1 }];
  });
}

function bulgeTrack(a, b, continued, grid) {
  const bulge = a.bulge;
  if (!(Math.abs(bulge) >= 0.24 && Math.abs(bulge) <= 0.62) || !continued) return null;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const factor = (1 - bulge ** 2) / (4 * bulge);
  const center = [(a.x + b.x) / 2 - dy * factor, (a.y + b.y) / 2 + dx * factor];
  const angle = Math.atan2(a.y - center[1], a.x - center[0]);
  const middleAngle = angle + 2 * Math.atan(bulge);
  const radius = distance(center, cadPoint(a));
  const middle = [center[0] + radius * Math.cos(middleAngle), center[1] + radius * Math.sin(middleAngle)];
  const samples = [cadPoint(a), middle, cadPoint(b)].map(grid);
  if (continued === "before") samples.reverse();
  return { samples, center: grid(center), radius: distance(grid(center), samples[0]) };
}

function circularTracks(entities, lines, grid) {
  const arcs = entities.filter((e) => e.type === "ARC" && e.center && e.radius > 0).slice(0, 200);
  return arcs.flatMap((arc) => {
    const sweep = (arc.endAngle - arc.startAngle + Math.PI * 2) % (Math.PI * 2);
    if (sweep < 0.95 || sweep > 2.2) return [];
    const origin = cadPoint(arc.center);
    const pointAt = (angle) => grid([origin[0] + arc.radius * Math.cos(angle), origin[1] + arc.radius * Math.sin(angle)]);
    const [a, middle, b] = [0, 0.5, 1].map((part) => pointAt(arc.startAngle + sweep * part));
    const center = grid(origin);
    const lead = [a, b].map((point) => lines.some(([p, q]) => {
      const length = distance(p, q);
      if (length < 12 || (distance(p, point) > 1.2 && distance(q, point) > 1.2)) return false;
      const dot = (q[0] - p[0]) * (point[0] - center[0]) + (q[1] - p[1]) * (point[1] - center[1]);
      return Math.abs(dot) / (length * distance(point, center)) < 0.07;
    }));
    if (!lead.includes(true)) return [];
    return [{ samples: lead[1] ? [a, middle, b] : [b, middle, a], center, radius: distance(center, a), tagged: glazingLayer(arc.layer) }];
  });
}

function curvedTracks(paths, grid, nativeArcs) {
  const tracks = paths.flatMap(({ vertices, edges, layer }) => edges.flatMap(([a, b], i) => {
    if (!a.bulge) return [];
    const leads = [vertices.slice(Math.max(0, i - 4), i), vertices.slice(i + 2, i + 6)];
    const [before, after] = leads.map((neighbors, j) => {
      const end = grid(cadPoint(j ? b : a));
      return neighbors.some((neighbor) => {
        const point = grid(cadPoint(neighbor));
        return distance(point, end) >= 12 && lineAxis([point, end]) >= 0;
      });
    });
    const track = bulgeTrack(a, b, after ? "after" : before ? "before" : "", grid);
    return track && track.radius >= 6 && track.radius <= 100 ? [{ ...track, tagged: glazingLayer(layer) }] : [];
  }));
  // Parallel paths with a common curvature center distinguish curved glazing from a single swing arc.
  const candidates = [...tracks, ...nativeArcs].filter(({ radius, samples }) => radius >= 6 && radius <= 100 &&
    samples.flat().every((value) => value >= 0 && value <= 1000)).slice(0, 300);
  return candidates.filter((track) => candidates.filter((other) => distance(track.center, other.center) < 3 &&
    Math.abs(track.radius - other.radius) >= 1.5 && Math.abs(track.radius - other.radius) <= 16 &&
    track.samples.every((point, i) => distance(point, other.samples[i]) < 18)).length >= (track.tagged ? 1 : 2))
    .map(({ samples }) => samples.map((point) => point.map((value) => Math.round(value * 10) / 10))).slice(0, 32);
}

const types = [
  ["nightstand", /床头柜|\bnight[ _-]?stand\b/i], ["wardrobe", /衣柜|\bwardrobe\b/i],
  ["coffeetable", /茶几|\bcoffee[ _-]?table\b/i], ["roundtable", /圆餐桌|\bround[ _-]?(?:dining[ _-]?)?table\b/i],
  ["table", /餐桌|\bdining[ _-]?table\b/i], ["officechair", /办公椅|\boffice[ _-]?chair\b/i],
  ["armchair", /单人沙发|\barm[ _-]?chair\b/i], ["chair", /椅|\bchair\b/i],
  ["desk", /书桌|办公桌|\bdesk\b/i], ["sofa", /沙发|\bsofa\b/i], ["bed", /床|\bbed\b/i],
  ["plant", /绿植|盆栽|\b(?:plant|planter)\b/i],
];

function furnitureBlocks(entities, blocks, grid) {
  const byName = new Map(blocks.map((block) => [block.name, block]));
  return entities.filter((e) => e.type === "INSERT").slice(0, 400).flatMap((insert) => {
    const block = byName.get(insert.name);
    const type = types.find(([, pattern]) => pattern.test(insert.name.replace(/_/g, " ")))?.[0];
    if (!type || !block || !insert.insertionPoint || insert.columnCount > 1 || insert.rowCount > 1 ||
        !regularPlane(insert)) return [];
    const outlines = (block.entities ?? []).filter((e) => e.isVisible !== false).slice(0, 120)
      .flatMap((e) => e.type === "CIRCLE" ? [
        { x: e.center.x - e.radius, y: e.center.y - e.radius }, { x: e.center.x + e.radius, y: e.center.y + e.radius },
      ] : pathOf(e).slice(0, 100)).filter((e) => cadPoint(e).every(Number.isFinite));
    if (outlines.length < 2) return [];
    const [left, bottom, right, top] = boundsOf(outlines.map(cadPoint));
    const base = block.basePoint ?? { x: 0, y: 0 };
    // Local +Y is the block front. Reverse winding for mirrored references to preserve its facing.
    const rectangle = [[left, bottom], [right, bottom], [right, top], [left, top]];
    if ((insert.xScale ?? 1) * (insert.yScale ?? 1) < 0) [rectangle[0], rectangle[1], rectangle[2], rectangle[3]] =
      [rectangle[1], rectangle[0], rectangle[3], rectangle[2]];
    const angle = insert.rotation || 0;
    const corners = rectangle.map(([x, y]) => {
      const dx = (x - base.x) * (insert.xScale ?? 1);
      const dy = (y - base.y) * (insert.yScale ?? 1);
      return grid([insert.insertionPoint.x + dx * Math.cos(angle) - dy * Math.sin(angle),
        insert.insertionPoint.y + dx * Math.sin(angle) + dy * Math.cos(angle)]);
    });
    return corners.flat().every((value) => Number.isFinite(value) && value >= 0 && value <= 1000)
      ? [{ type, corners: corners.map((point) => point.map((value) => Math.round(value * 10) / 10)) }] : [];
  }).slice(0, 100);
}

function closingStroke(a, b, axisLines) {
  const axis = lineAxis([a, b]);
  if (axis < 0) return false;
  const fixed = a[1 - axis];
  const start = Math.min(a[axis], b[axis]);
  const end = Math.max(a[axis], b[axis]);
  const rail = axisLines[axis];
  if (!rail) return false;
  const pieces = [];
  for (const offset of [-1, 0, 1]) {
    for (const [low, high, track] of rail.get(Math.round(fixed) + offset) ?? []) {
      if (Math.abs(track - fixed) < 0.6 && low < end + 0.6 && high > start - 0.6 &&
          high - low <= (end - start) * 1.4) pieces.push([low, high]);
    }
  }
  let covered = start;
  for (const [low, high] of pieces.sort((a, b) => a[0] - b[0])) {
    if (low > covered + 0.6) break;
    covered = Math.max(covered, high);
  }
  return covered >= end - 0.6;
}

function pathFootprints(paths, lines) {
  const eligible = paths.filter(({ box }) => {
    const w = box[2] - box[0];
    const d = box[3] - box[1];
    return Math.min(w, d) >= 6 && Math.max(w, d) <= 220;
  });
  const axisLines = [new Map(), new Map()];
  for (const line of lines) {
    const [dx, dz] = line[0].map((value, j) => Math.abs(line[1][j] - value));
    const axis = dx > 0.2 && dz < 0.15 ? 0 : dz > 0.2 && dx < 0.15 ? 1 : -1;
    if (axis < 0) continue;
    const [a, b] = line;
    const fixed = (a[1 - axis] + b[1 - axis]) / 2;
    const key = Math.round(fixed);
    const row = axisLines[axis].get(key) ?? [];
    row.push([Math.min(a[axis], b[axis]), Math.max(a[axis], b[axis]), fixed]);
    axisLines[axis].set(key, row);
  }
  const footprints = eligible.filter(({ points, closed }) => closed || points.length >= 4 &&
    (distance(points[0], points.at(-1)) <= 3 || closingStroke(points[0], points.at(-1), axisLines)));
  const plants = footprints.filter(({ box, points }) => {
    if (points.length < 65) return false;
    const w = box[2] - box[0];
    const d = box[3] - box[1];
    if (Math.min(w, d) < 14 || Math.max(w, d) > 65 || Math.max(w, d) / Math.min(w, d) > 1.25) return false;
    const center = centerOf(box);
    const ellipticalRadii = points.map(([x, z]) => Math.hypot((x - center[0]) * 2 / w, (z - center[1]) * 2 / d));
    if (ellipticalRadii.filter((r) => r >= 0.73 && r <= 1.2).length < points.length * 0.85) return false;
    const inside = eligible.filter((path) => path.points.length >= 7 && path.points.every((point) => inBox(point, box, 0.5)) &&
      path.points.some((point) => distance(point, center) < Math.min(w, d) * 0.3) &&
      path.points.some((point) => distance(point, center) > Math.min(w, d) * 0.35));
    return inside.length >= 5;
  });
  const crossed = footprints.filter(({ box, points, closed }) => {
    if (!closed || points.length !== 4 || Math.abs(box[2] - box[0]) > 85 || Math.abs(box[3] - box[1]) > 85) return false;
    const corners = [[box[0], box[1]], [box[2], box[3]], [box[2], box[1]], [box[0], box[3]]];
    return [0, 2].every((i) => lines.some(([a, b]) => Math.min(distance(a, corners[i]) + distance(b, corners[i + 1]),
      distance(b, corners[i]) + distance(a, corners[i + 1])) < 2));
  });
  const normalized = ({ box }) => box.map((n) => Math.round(n * 10) / 10);
  return { footprints: footprints.slice(0, 500).map(normalized), plants: plants.slice(0, 25).map(normalized),
    crossed: crossed.slice(0, 35).map(normalized) };
}

export function extractDwgEvidence(database, viewBox) {
  const [left, top, width, height] = viewBox;
  const gridSpans = [width / 1000, height / 1000];
  const grid = ([x, y]) => [(x - left) / gridSpans[0], (-y - top) / gridSpans[1]];
  const blocks = database.tables?.BLOCK_RECORD?.entries ?? [];
  const model = blocks.find(({ name }) => /^\*Model_Space$/i.test(name));
  const entities = (model?.entities ?? database.entities ?? []).filter((e) => e.isVisible !== false && regularPlane(e)).slice(0, 15000);
  let remainingVertices = 120000;
  const paths = entities.flatMap((entity) => {
    const vertices = pathOf(entity);
    if (vertices.length < 2 || vertices.length > remainingVertices) return [];
    remainingVertices -= vertices.length;
    const points = vertices.map((p) => grid(cadPoint(p)));
    if (!points.flat().every((n) => Number.isFinite(n) && n >= 0 && n <= 1000)) return [];
    const closed = Boolean(entity.flag & 513);
    return [{ layer: entity.layer, vertices, points, box: boundsOf(points), closed, edges: pathEdges(vertices, closed) }];
  });
  const straightEdges = ({ edges }) => edges.filter(([a]) => !a.bulge).map((edge) => edge.map((p) => grid(cadPoint(p))));
  const lines = paths.flatMap(straightEdges);
  const guideLines = paths.filter(({ layer }) => /(?:^|[-_ ])wall(?:$|[-_ ])|墙体|墙线|结构墙/i.test(layer ?? ""))
    .flatMap(straightEdges).filter((segment) => lineAxis(segment) >= 0 && distance(...segment) >= 16)
    .slice(0, 350).map((segment) => segment.map((point) => point.map((value) => Math.round(value * 10) / 10)));
  const arcs = entities.filter(({ type, center, radius }) => type === "ARC" && center && radius > 0).slice(0, 250)
    .map(({ center, radius, startAngle, endAngle, layer }) => ({
      center: grid(cadPoint(center)), layer,
      tips: [startAngle, endAngle].map((angle) => grid([center.x + radius * Math.cos(angle), center.y + radius * Math.sin(angle)])),
    })).filter(({ center, tips }) => [center, ...tips].flat().every((value) => Number.isFinite(value) && value >= 0 && value <= 1000));
  const splines = entities.filter(({ type, degree, controlPoints }) =>
    type === "SPLINE" && degree === 3 && controlPoints?.length === 4).slice(0, 600)
    .map(({ controlPoints }) => controlPoints.map((point) => grid(cadPoint(point))))
    .filter((points) => points.flat().every((value) => Number.isFinite(value) && value >= 0 && value <= 1000));
  return {
    ...extractOpeningEvidence(paths, arcs, splines),
    dimensions: dimensionTraces(entities, lines, grid, database.header?.INSUNITS, gridSpans),
    curves: curvedTracks(paths, grid, circularTracks(entities, lines, grid)),
    guideLines,
    blocks: furnitureBlocks(entities, blocks, grid),
    ...pathFootprints(paths, lines),
  };
}
