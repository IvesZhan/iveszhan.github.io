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
const slidingLayer = (layer) => /推拉门|移门|sliding[ _-]*door/i.test(layer ?? "");
const passageLayer = (layer) => /开放洞口|无门洞口|通道开口|(?:^|[-_ ])(?:passage|cased[ _-]*opening)(?:$|[-_ ])/i.test(layer ?? "");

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

function windowTracks(rails, paths, rawRails) {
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
      let outer = hasLayer ? [first, last] : [-1, 1].map((direction) => {
        const edge = direction < 0 ? first : last;
        const options = parallel.filter((rail) => !rail.guard && (rail.fixed - edge.fixed) * direction >= 0.8 &&
          Math.abs(rail.fixed - edge.fixed) <= 12 && rail.low <= first.low + 0.8 && rail.high >= first.high - 0.8);
        return options.sort((a, b) => Math.abs(a.fixed - edge.fixed) - Math.abs(b.fixed - edge.fixed))[0]
          ?? (group.length >= 3 ? edge : null);
      });
      const [low, high] = [first.low, first.high];
      const explicit = rawRails[axis].filter((rail) => !rail.guard && Math.abs(rail.fixed - first.fixed) <= 18 &&
        Math.abs(rail.low - low) <= 1.3 && Math.abs(rail.high - high) <= 1.3);
      const frame = explicit.flatMap((left, i) => explicit.slice(i + 1).flatMap((right) => {
        const depth = right.fixed - left.fixed;
        if (depth < 4 || depth > 18 || ![1 / 3, 2 / 3].every((fraction) => group.some((rail) =>
          Math.abs((rail.fixed - left.fixed) / depth - fraction) <= 0.10))) return [];
        const cap = [low, high].some((edge) => cross.some((rail) => Math.abs(rail.fixed - edge) <= 2.8 &&
          rail.low <= left.fixed + 1.1 && rail.high >= right.fixed - 1.1));
        return cap ? [[left, right]] : [];
      }))[0];
      if (frame) outer = frame;
      if (outer.some((rail) => !rail || rail.guard)) continue;
      const [left, right] = outer;
      const capAt = (edge, tolerance) => cross.some((rail) =>
        Math.abs(rail.fixed - edge) <= tolerance && rail.low <= left.fixed + 1.1 && rail.high >= right.fixed - 1.1);
      const caps = [low, high].every((edge) => capAt(edge, 1.0));
      const continues = (lane, edge, index) =>
        parallel.some((rail) => Math.abs(rail.fixed - lane.fixed) <= 0.7 &&
          (index ? rail.low <= edge + 1.5 && rail.high >= edge + 4 : rail.low <= edge - 4 && rail.high >= edge - 1.5));
      const continuation = outer.every((lane) => [low, high].every((edge, index) => continues(lane, edge, index)));
      const depth = right.fixed - left.fixed;
      const innerTracks = group.filter((rail) => rail.fixed > left.fixed + 1 && rail.fixed < right.fixed - 1);
      const sashSpacing = depth >= 4 && depth <= 18 &&
        [1 / 3, 2 / 3].every((fraction) =>
          innerTracks.some(({ fixed }) => Math.abs((fixed - left.fixed) / depth - fraction) <= 0.12));
      const steppedFrame = sashSpacing &&
        [low, high].some((edge) => capAt(edge, 1.4)) &&
        [low, high].every((edge, index) => capAt(edge, 1.4) || outer.some((lane) => continues(lane, edge, index)));
      const curveAt = (edge) => new Set(curvedEnds.filter((point) =>
        Math.abs(point[axis] - edge) <= 1.3 && point[1 - axis] >= left.fixed - 0.4 && point[1 - axis] <= right.fixed + 0.4)
        .map((point) => Math.round(point[1 - axis]))).size >= 2;
      const continuousGlazing = high - low >= 110 && depth >= 4 && depth <= 18 &&
        group.length + outer.filter((rail) => !group.includes(rail)).length >= 4 &&
        [low, high].some((edge) => capAt(edge, 3.0)) && [low, high].every((edge) => capAt(edge, 3.0) || curveAt(edge));
      if (!hasLayer && !continuousGlazing && !steppedFrame && !frame && (!continuation || !caps || depth > 23)) continue;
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
            const near = (face, edge, direction, tolerance = 1.1, extension = 9) => rails[axis].some((r) =>
              Math.abs(r.fixed - face) <= tolerance && (direction < 0 ? r.high >= edge - 6 && r.low <= edge - extension :
                r.low <= edge + 6 && r.high >= edge + extension));
            const outer = faces.some((face) => near(face, low, -1) && near(face, high, 1)) &&
              faces.every((face) => near(face, low, -1) || near(face, high, 1));
            // A jamb drawn as separate pieces can expose only the inside section of the frame.
            const stepped = faces.some((face) => near(face, low, -1, 2.6, 6) && near(face, high, 1, 2.6, 6)) &&
              faces.every((face) => near(face, low, -1, 2.6, 6) || near(face, high, 1, 2.6, 6));
            if ((!outer && !stepped) || faces.every((face) => hasRail(rails[axis], face, low + 3, high - 3))) continue;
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

function splineDoorTracks(paths, rails, splines, doors) {
  const leaves = paths.filter(({ closed }) => closed).map(({ points, layer }) => leafEnds(points, tagged(layer, "door"))).filter(Boolean);
  const result = [];
  for (const [a, controlA, controlB, b] of splines) {
    for (const [tip, nearTip, nearLatch, latch] of [[a, controlA, controlB, b], [b, controlB, controlA, a]]) {
      const axis = Math.abs(nearTip[0] - tip[0]) >= Math.abs(nearTip[1] - tip[1]) ? 0 : 1;
      const fixed = 1 - axis;
      const span = latch[axis] - tip[axis];
      const depth = tip[fixed] - latch[fixed];
      if (Math.abs(span) < 17 || Math.abs(span) > 105 || Math.abs(depth / span) < 0.62 || Math.abs(depth / span) > 1.6 ||
          Math.abs(nearTip[fixed] - tip[fixed]) > 1.4 || Math.abs(nearLatch[axis] - latch[axis]) > 1.4 ||
          ![(nearTip[axis] - tip[axis]) / span, (nearLatch[fixed] - latch[fixed]) / depth]
            .every((part) => part >= 0.34 && part <= 0.70)) continue;
      const pin = pointAt(axis, tip[axis], latch[fixed]);
      if (!leaves.some((ends) => ends.some((point, i) => distance(point, pin) <= 2.1 && distance(ends[1 - i], tip) <= 2.1))) continue;
      const jamb = (point, tolerance) => rails[fixed].filter((rail) =>
        Math.abs(rail.fixed - point[axis]) <= tolerance && spanOfJamb(rail, pin[fixed]))
        .sort((u, v) => Math.abs(u.fixed - point[axis]) - Math.abs(v.fixed - point[axis]))[0];
      const hinge = jamb(pin, 2.4);
      const stop = jamb(latch, 5.8);
      if (!hinge || !stop || hinge === stop || Math.abs(hinge.low - stop.low) > 1.5 || Math.abs(hinge.high - stop.high) > 1.5) continue;
      const plane = (hinge.low + hinge.high + stop.low + stop.high) / 4;
      const segment = [pointAt(axis, hinge.fixed, plane), pointAt(axis, stop.fixed, plane)];
      if (doors.some(([u, v]) => distance(u, segment[0]) + distance(v, segment[1]) < 7) ||
          result.some((other) => distance(other.segment[0], segment[0]) < 4)) continue;
      result.push({ kind: "door", doorType: "hinged", segment, tip });
      break;
    }
  }
  return result;
}

function spanOfJamb(rail, fixed) {
  return span(rail) >= 3.5 && span(rail) <= 28 && rail.low <= fixed + 1.5 && rail.high >= fixed - 1.5;
}

function slidingTracks(paths, rails) {
  const panels = paths.flatMap(({ closed, box, points, vertices, layer }) => {
    if (!closed || points.length < 4 || points.length > 12 || vertices.some(({ bulge }) => bulge)) return [];
    const spans = [box[2] - box[0], box[3] - box[1]];
    const axis = spans[0] >= spans[1] ? 0 : 1;
    if (spans[axis] < 16 || spans[axis] > 115 || spans[1 - axis] < 0.65 || spans[1 - axis] > 3.3) return [];
    if (points.some((p) => !p.some((value, i) => Math.abs(value - box[i]) <= 0.22 || Math.abs(value - box[i + 2]) <= 0.22))) return [];
    return [{ axis, low: box[axis], high: box[axis + 2],
      faces: [box[1 - axis], box[3 - axis]], tagged: slidingLayer(layer) }];
  }).sort((a, b) => Number(b.tagged) - Number(a.tagged)).slice(0, 600);
  const tracks = panels.flatMap((panel, index) => panels.slice(index + 1).flatMap((other) => {
    if (panel.axis !== other.axis || Math.max(panel.faces[0], other.faces[0]) - Math.min(panel.faces[1], other.faces[1]) > 2.6 ||
        Math.abs(panel.faces[0] - other.faces[0]) < 0.75 ||
        Math.abs(panel.low - other.low) < 4 || Math.abs(span(panel) / span(other) - 1) > 0.25 ||
        Math.min(panel.high, other.high) - Math.max(panel.low, other.low) < 0.35 * Math.min(span(panel), span(other))) return [];
    const { axis } = panel;
    const panelLow = Math.min(panel.low, other.low);
    const panelHigh = Math.max(panel.high, other.high);
    const faceLow = Math.min(panel.faces[0], other.faces[0]);
    const faceHigh = Math.max(panel.faces[1], other.faces[1]);
    if (faceHigh - faceLow > 10) return [];
    const guide = rails[axis].filter((rail) =>
      !rail.guard && rail.fixed >= faceLow - 2.8 && rail.fixed <= faceHigh + 2.8);
    if (!guide.some((rail) => rail.low <= panelLow + 1.5 && rail.high >= panelHigh - 1.5) &&
        !panel.tagged && !other.tagged) return [];
    let low = panelLow;
    let high = panelHigh;
    for (const rail of guide) {
      if (rail.low >= panelLow - 12 && rail.low < low && rail.high >= panelLow - 0.5) low = rail.low;
      if (rail.high <= panelHigh + 12 && rail.high > high && rail.low <= panelHigh + 0.5) high = rail.high;
    }
    const boundaries = guide.filter((rail) => rail.low <= panelLow + 1.5 && rail.high >= panelHigh - 1.5 &&
      span(rail) <= 250);
    const fullTrack = boundaries.flatMap((rail, i) => boundaries.slice(i + 1).flatMap((otherRail) => {
      if (Math.abs(rail.fixed - otherRail.fixed) < 4 || Math.abs(rail.fixed - otherRail.fixed) > 16 ||
          Math.abs(rail.low - otherRail.low) > 9 || Math.abs(rail.high - otherRail.high) > 9) return [];
      const trackLow = Math.max(rail.low, otherRail.low);
      const trackHigh = Math.min(rail.high, otherRail.high);
      if (trackLow > panelLow + 1.5 || trackHigh < panelHigh - 1.5 || trackHigh - trackLow > 240 ||
          Math.min(Math.abs(panelLow - trackLow), Math.abs(trackHigh - panelHigh)) > 3 ||
          Math.max(panelLow - trackLow, trackHigh - panelHigh) < 14) return [];
      return [{ low: trackLow, high: trackHigh }];
    })).sort((a, b) => span(a) - span(b))[0];
    if (fullTrack) ({ low, high } = fullTrack);
    const fixed = (faceLow + faceHigh) / 2;
    return [{ kind: "door", doorType: "sliding", segment: [pointAt(axis, low, fixed), pointAt(axis, high, fixed)],
      tagged: panel.tagged || other.tagged }];
  }));
  return tracks.sort((a, b) => Number(b.tagged) - Number(a.tagged) || distance(...b.segment) - distance(...a.segment))
    .filter(({ segment }, i, all) => !all.slice(0, i).some((entry) =>
      segment.every((point, j) => distance(point, entry.segment[j]) < 12)));
}

function taggedPassages(paths) {
  return paths.filter(({ layer }) => passageLayer(layer))
    .flatMap(({ points, vertices }) => {
      if (points.length !== 2 || vertices.some(({ bulge }) => bulge)) return [];
      const [a, b] = points;
      const moves = a.map((value, axis) => Math.abs(value - b[axis]));
      return Math.min(...moves) <= 0.35 && Math.max(...moves) >= 18 && Math.max(...moves) <= 150
        ? [{ kind: "passage", segment: points }] : [];
    });
}

function doorwayReturns(doors, rails) {
  return doors.flatMap(([hinge, latch, tip], index) => {
    const axis = Math.abs(hinge[0] - latch[0]) >= Math.abs(hinge[1] - latch[1]) ? 0 : 1;
    const fixed = 1 - axis;
    const face = hinge[fixed];
    const extendsAway = tip[fixed] > face ? -1 : 1;
    const choices = [hinge, latch].flatMap((jamb, end) => rails[fixed].flatMap((rail) => {
      if (Math.abs(rail.fixed - jamb[axis]) > 6.2 || span(rail) < 22 || span(rail) > 86) return [];
      const [start, finish] = extendsAway > 0 ? [rail.low, rail.high] : [rail.high, rail.low];
      if (Math.abs(start - face) > 5.5) return [];
      const intoWall = Math.sign(jamb[axis] - (end ? hinge : latch)[axis]);
      const cap = rails[axis].some((line) => Math.abs(line.fixed - finish) < 1.4 &&
        (intoWall > 0 ? line.low <= rail.fixed + 1.4 && line.high >= rail.fixed + 13
          : line.high >= rail.fixed - 1.4 && line.low <= rail.fixed - 13));
      return cap ? [{ door: index, end, far: pointAt(fixed, finish, rail.fixed), score: Math.abs(start - face) + Math.abs(rail.fixed - jamb[axis]) }] : [];
    })).sort((a, b) => a.score - b.score);
    if (!choices.length) return [];
    const best = choices[0];
    if (choices.some((entry) => entry.score - best.score < 1.5 && (entry.end !== best.end || distance(entry.far, best.far) > 4))) return [];
    return [best];
  });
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

export function extractOpeningEvidence(paths, arcs, splines = []) {
  const rails = makeRails(paths);
  const rawRails = makeRails(paths, false);
  const windows = windowTracks(rails, paths, rawRails);
  const showers = showersNearWindows(paths, rails, windows);
  const round = (point) => point.map((value) => Math.round(value * 10) / 10);
  const doors = doorTracks(paths, rails, rawRails, arcs);
  return {
    doors: doors.map((opening) => opening.map(round)),
    doorwayReturns: doorwayReturns(doors, rails).map(({ door, end, far }) => ({ door, end, far: round(far) })),
    windows: windows.map(({ axis, low, high, faces, profile }) => {
      const fixed = (faces[0] + faces[1]) / 2;
      return { segment: [pointAt(axis, low, fixed), pointAt(axis, high, fixed)].map(round), thickness: round(faces), ...(profile ? { profile } : {}) };
    }),
    showers: showers.map(({ index, box, fittings }) => ({ window: index, bounds: round(box), ...(fittings ? { fittings: round(fittings) } : {}) })),
    symbols: [...splineDoorTracks(paths, rawRails, splines, doors), ...slidingTracks(paths, rails), ...taggedPassages(paths)]
      .slice(0, 60).map(({ segment, tip, ...symbol }) => ({
        ...symbol, segment: segment.map(round), ...(tip ? { tip: round(tip) } : {}),
      })),
  };
}
