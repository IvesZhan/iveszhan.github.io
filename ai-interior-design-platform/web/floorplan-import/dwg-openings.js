// SPDX-License-Identifier: GPL-3.0-or-later
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const pointAt = (axis, along, fixed) => axis === 0 ? [along, fixed] : [fixed, along];
const interval = (values) => [Math.min(...values), Math.max(...values)];
const span = ({ low, high }) => high - low;
const tagged = (layer, kind) => kind === "window"
  ? /(?:^|[-_ ])(?:window|glazing|glazed)(?:$|[-_ ])|外窗|窗框/i.test(layer ?? "")
  : /(?:^|[-_ ])door(?:$|[-_ ])|门扇|门框/i.test(layer ?? "");

const guardLayer = (layer) => /(?:^|[-_ ])(?:guard(?:rail)?|railing|balustrade)(?:$|[-_ ])|护栏|栏杆/i.test(layer ?? "");
const fullHeightLayer = (layer) => /落地窗|落地玻璃|全高玻璃|全高窗|floor[ _-]*to[ _-]*ceiling|full[ _-]*height[ _-]*(?:window|glaz)/i.test(layer ?? "");

function makeRails(paths, merge = true) {
  const buckets = [new Map(), new Map()];
  for (const { points, closed, layer, vertices } of paths) {
    const ring = closed ? [...points, points[0]] : points;
    for (let i = 1; i < ring.length; i++) {
      if (vertices[i - 1].bulge) continue;
      const [a, b] = [ring[i - 1], ring[i]];
      const [dx, dz] = a.map((value, axis) => Math.abs(value - b[axis]));
      const axis = dx >= 0.4 && dz <= 0.10 ? 0 : dz >= 0.4 && dx <= 0.10 ? 1 : -1;
      if (axis < 0) continue;
      const fixed = (a[1 - axis] + b[1 - axis]) / 2;
      const key = Math.round(fixed * 5);
      const [low, high] = interval([a[axis], b[axis]]);
      const band = buckets[axis].get(key) ?? [];
      const fullHeight = fullHeightLayer(layer);
      band.push({ fixed, low, high, window: tagged(layer, "window") || fullHeight, fullHeight, guard: guardLayer(layer) });
      buckets[axis].set(key, band);
    }
  }
  return buckets.map((bands) => [...bands.values()].flatMap((band) => {
    const rows = [];
    for (const rail of band.sort((a, b) => a.low - b.low || b.high - a.high)) {
      const last = merge ? rows.at(-1) : null;
      if (last && last.window === rail.window && last.guard === rail.guard && last.fullHeight === rail.fullHeight && rail.low <= last.high + 0.5) {
        last.high = Math.max(last.high, rail.high);
      } else rows.push(rail);
    }
    return rows;
  }).sort((a, b) => a.fixed - b.fixed));
}

function windowTracks(rails, paths) {
  const curvedEnds = paths.flatMap(({ vertices, points }) => vertices.flatMap((vertex, i) =>
    Math.abs(vertex.bulge ?? 0) >= 0.22 && points[i + 1] ? [points[i], points[i + 1]] : []));
  return rails.flatMap((parallel, axis) => {
    const cross = rails[1 - axis];
    const bars = parallel.filter((rail) => !rail.guard && span(rail) >= (rail.window ? 7 : 12) && span(rail) <= 600);
    const accepted = [];
    for (const first of bars) {
      if (accepted.some((window) => window.tracks.includes(first))) continue;
      const group = bars.filter((rail) => rail.fixed >= first.fixed - 0.15 && rail.fixed <= first.fixed + 36 &&
        Math.abs(rail.low - first.low) <= 1.1 && Math.abs(rail.high - first.high) <= 1.1)
        .filter((rail, index, list) => !index || rail.fixed - list[index - 1].fixed >= 0.8);
      const last = group.at(-1);
      if (group.length < 2 || last.fixed - first.fixed < 2) continue;
      const hasLayer = group.filter((rail) => rail.window).length >= 2;
      const outer = hasLayer ? [first, last] : [-1, 1].map((direction) => {
        const edge = direction < 0 ? first : last;
        const options = parallel.filter((rail) => !rail.guard && (rail.fixed - edge.fixed) * direction >= 0.8 &&
          Math.abs(rail.fixed - edge.fixed) <= 12 && rail.low <= first.low + 0.8 && rail.high >= first.high - 0.8);
        return options.sort((a, b) => Math.abs(a.fixed - edge.fixed) - Math.abs(b.fixed - edge.fixed))[0]
          ?? (group.length >= 3 ? edge : null);
      });
      if (outer.some((rail) => !rail || rail.guard)) continue;
      const [left, right] = outer;
      const [low, high] = [first.low, first.high];
      const capAt = (edge, tolerance) => cross.some((rail) =>
        Math.abs(rail.fixed - edge) <= tolerance && rail.low <= left.fixed + 1.1 && rail.high >= right.fixed - 1.1);
      const caps = [low, high].every((edge) => capAt(edge, 1.0));
      const continuation = outer.every((lane) => [low, high].every((edge, index) =>
        parallel.some((rail) => Math.abs(rail.fixed - lane.fixed) <= 0.7 &&
          (index ? rail.low <= edge + 1.5 && rail.high >= edge + 4 : rail.low <= edge - 4 && rail.high >= edge - 1.5))));
      const depth = right.fixed - left.fixed;
      const curveAt = (edge) => new Set(curvedEnds.filter((point) =>
        Math.abs(point[axis] - edge) <= 1.3 && point[1 - axis] >= left.fixed - 0.4 && point[1 - axis] <= right.fixed + 0.4)
        .map((point) => Math.round(point[1 - axis]))).size >= 2;
      const continuousGlazing = high - low >= 110 && depth >= 4 && depth <= 18 &&
        group.length + outer.filter((rail) => !group.includes(rail)).length >= 4 &&
        [low, high].some((edge) => capAt(edge, 3.0)) && [low, high].every((edge) => capAt(edge, 3.0) || curveAt(edge));
      if (!hasLayer && !continuousGlazing && (!continuation || !caps || depth > 23)) continue;
      const guard = parallel.some((rail) => rail.guard && rail.fixed >= left.fixed - 15 && rail.fixed <= right.fixed + 15 &&
        Math.min(rail.high, high) - Math.max(rail.low, low) >= (high - low) * 0.70);
      const profile = group.some((rail) => rail.fullHeight) || guard ? "guarded-glazing"
        : continuousGlazing ? "long-glazing" : undefined;
      accepted.push({ axis, low, high, faces: [left.fixed, right.fixed], tracks: group, profile });
    }
    return accepted;
  }).slice(0, 65);
}

function hasRail(rails, fixed, low, high, tolerance = 0.9) {
  return rails.some((rail) => Math.abs(rail.fixed - fixed) <= tolerance &&
    rail.low <= low + 1.1 && rail.high >= high - 1.1);
}

function leafEnds(points, knownLayer) {
  if (points.length < 4 || points.length > 12) return null;
  let length = 0;
  let ends;
  for (const [i, a] of points.entries()) {
    for (const b of points.slice(i + 1)) {
      const size = distance(a, b);
      if (size > length) {
        length = size;
        ends = [a, b];
      }
    }
  }
  if (length < 12 || length > 110) return null;
  const [a, b] = ends;
  const width = Math.max(...points.map(([x, z]) =>
    Math.abs((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])) / length));
  return width >= 0.35 && width <= Math.min(5, length * (knownLayer ? 0.25 : 0.10)) ? ends : null;
}

function doorTracks(paths, rails, rawRails, arcs) {
  const leaves = paths.filter(({ closed }) => closed).flatMap(({ points, layer }) => {
    const knownLayer = tagged(layer, "door");
    const ends = leafEnds(points, knownLayer);
    return ends ? [{ ends, tagged: knownLayer }] : [];
  }).slice(0, 400);
  const doors = [];
  for (const arc of arcs) {
    const taggedArc = tagged(arc.layer, "door");
    const leaf = leaves.find(({ ends }) => ends.some((end, i) => distance(arc.center, end) <= 2.5 &&
      arc.tips.some((tip) => distance(tip, ends[1 - i]) <= 5)));
    if (!leaf) continue;
    const tip = arc.tips.find((tip) => leaf.ends.some((end) => distance(tip, end) <= 5));
    const closed = arc.tips.find((point) => point !== tip);
    const axis = Math.abs(closed[0] - arc.center[0]) >= Math.abs(closed[1] - arc.center[1]) ? 0 : 1;
    if (Math.abs(closed[1 - axis] - arc.center[1 - axis]) > 1.1 ||
        Math.abs(tip[1 - axis] - arc.center[1 - axis]) < 6) continue;
    const [low, high] = interval([arc.center[axis], closed[axis]]);
    const jambs = [low, high].every((at) => rails[1 - axis].some((rail) =>
      Math.abs(rail.fixed - at) <= 1.1 && span(rail) >= 2 && span(rail) <= 28 &&
      rail.low <= arc.center[1 - axis] + 2 && rail.high >= arc.center[1 - axis] - 2));
    if (taggedArc && leaf.tagged || jambs) doors.push([arc.center, closed, tip]);
  }
  for (const { ends } of leaves) {
    for (const [index, pin] of ends.entries()) {
      const tip = ends[1 - index];
      for (const axis of [0, 1]) {
        if (Math.abs(pin[1 - axis] - tip[1 - axis]) < 7) continue;
        const jambs = rawRails[1 - axis].filter((rail) => span(rail) >= 3.5 && span(rail) <= 21 &&
          pin[1 - axis] >= rail.low - 1.8 && pin[1 - axis] <= rail.high + 1.8);
        const pins = jambs.filter((rail) => Math.abs(rail.fixed - pin[axis]) <= 3.2);
        for (const hinge of pins) {
          const other = jambs.filter((rail) => Math.abs(rail.low - hinge.low) < 1 && Math.abs(rail.high - hinge.high) < 1 &&
            Math.abs(Math.abs(rail.fixed - hinge.fixed) / distance(pin, tip) - 1) < 0.13);
          for (const latch of other) {
            const [low, high] = interval([hinge.fixed, latch.fixed]);
            const fixed = (hinge.low + hinge.high) / 2;
            const faces = [hinge.low, hinge.high];
            const near = (face, edge, direction) => rails[axis].some((r) =>
              Math.abs(r.fixed - face) <= 1.1 && (direction < 0 ? r.high >= edge - 6 && r.low <= edge - 9 :
                r.low <= edge + 6 && r.high >= edge + 9));
            const outer = faces.some((face) => near(face, low, -1) && near(face, high, 1)) &&
              faces.every((face) => near(face, low, -1) || near(face, high, 1));
            if (!outer || [hinge.low, hinge.high].some((face) => hasRail(rails[axis], face, low + 3, high - 3))) continue;
            const starts = [pointAt(axis, hinge.fixed, fixed), pointAt(axis, latch.fixed, fixed)];
            if (doors.some(([a, b]) => distance(a, starts[0]) + distance(b, starts[1]) < 9)) continue;
            doors.push([...starts, tip]);
          }
        }
      }
    }
  }
  return doors.slice(0, 60);
}

const areaOf = ([x, z, r, b]) => (r - x) * (b - z);
const enclosed = ([x, z], [l, t, r, b], tol = 0) => x >= l - tol && x <= r + tol && z >= t - tol && z <= b + tol;

function showersNearWindows(paths, rails, windows) {
  const fittings = paths.filter(({ closed, vertices, box }) => closed && vertices.length === 4 &&
    vertices.every(({ bulge }) => Math.abs(bulge) >= 0.37 && Math.abs(bulge) <= 0.46) &&
    box[2] - box[0] >= 2 && box[2] - box[0] <= 10 && box[3] - box[1] >= 2 && box[3] - box[1] <= 10)
    .map(({ box }) => [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]);
  const squareDrains = paths.filter(({ box, closed, points, vertices }) => {
    if (!closed || points.length !== 4 || vertices.some(({ bulge }) => bulge)) return false;
    const w = box[2] - box[0];
    const d = box[3] - box[1];
    return w >= 3 && w <= 14 && d >= 3 && d <= 14 && Math.max(w, d) / Math.min(w, d) < 1.25 &&
      points.every(([x, z]) => [box[0], box[2]].some((a) => Math.abs(a - x) < 0.12) &&
        [box[1], box[3]].some((b) => Math.abs(b - z) < 0.12));
  }).map(({ box }) => [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]);
  return windows.flatMap(({ axis, low, high, faces }, index) => {
    const cross = rails[1 - axis];
    const parallel = rails[axis];
    const proposals = [];
    for (const face of faces) {
      for (const partition of parallel.filter((r) => r.low < low && r.high > high &&
        Math.abs(r.fixed - face) >= 20 && Math.abs(r.fixed - face) <= 90 &&
        parallel.some((other) => Math.abs(other.fixed - r.fixed) >= 0.35 && Math.abs(other.fixed - r.fixed) <= 2.4 &&
          other.low <= low && other.high >= high))) {
        const [from, to] = interval([partition.fixed, face]);
        const returns = cross.filter((rail) => rail.low <= from + 1.6 && rail.high >= to - 1.6 &&
          span(rail) < (to - from) * 1.45 && rail.fixed >= partition.low - 1.4 && rail.fixed <= partition.high + 1.4);
        const before = returns.filter((rail) => rail.fixed < low - 2).sort((a, b) => b.fixed - a.fixed)[0];
        const after = returns.find((rail) => rail.fixed > high + 2);
        if (!before || !after || after.fixed - before.fixed > 105) continue;
        const [l, t] = pointAt(axis, before.fixed, from);
        const [r, b] = pointAt(axis, after.fixed, to);
        const box = [l, t, r, b];
        if (!squareDrains.some((p) => enclosed(p, [l + (r - l) * 0.19, t + (b - t) * 0.19,
          r - (r - l) * 0.19, b - (b - t) * 0.19]))) continue;
        const panel = paths.filter(({ closed, points, box: casing }) => closed && points.length <= 8 &&
          casing[axis + 2] - casing[axis] >= 3 && casing[axis + 2] - casing[axis] <= 15 &&
          casing[3 - axis] - casing[1 - axis] >= 12 &&
          casing[1 - axis] >= from - 2 && casing[3 - axis] <= to + 2 &&
          (casing[axis + 2] <= before.fixed + 1 && casing[axis] >= before.fixed - 18 ||
            casing[axis] >= after.fixed - 1 && casing[axis + 2] <= after.fixed + 18) &&
          fittings.filter((point) => enclosed(point, casing)).length === 2)
          .sort((a, b) => areaOf(a.box) - areaOf(b.box))[0];
        proposals.push({ box, index, fittings: panel?.box });
      }
    }
    return proposals.sort((a, b) => areaOf(a.box) - areaOf(b.box)).slice(0, 1);
  });
}

export function extractOpeningEvidence(paths, arcs) {
  const rails = makeRails(paths);
  const windows = windowTracks(rails, paths);
  const showers = showersNearWindows(paths, rails, windows);
  const round = (point) => point.map((value) => Math.round(value * 10) / 10);
  return {
    doors: doorTracks(paths, rails, makeRails(paths, false), arcs).map((opening) => opening.map(round)),
    windows: windows.map(({ axis, low, high, faces, profile }) => {
      const fixed = (faces[0] + faces[1]) / 2;
      return { segment: [pointAt(axis, low, fixed), pointAt(axis, high, fixed)].map(round), thickness: round(faces), ...(profile ? { profile } : {}) };
    }),
    showers: showers.map(({ index, box, fittings }) => ({ window: index, bounds: round(box), ...(fittings ? { fittings: round(fittings) } : {}) })),
  };
}
