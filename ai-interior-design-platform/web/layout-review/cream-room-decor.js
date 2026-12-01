import { containsPoint, isDiningTable } from "./scene.js";

export function decorWall(scene, room, item, halfWidth, axis = null) {
  const [x, z] = item.center;
  const poses = [];
  for (const wall of scene.walls) {
    const [ax, az] = wall.start;
    const dx = wall.end[0] - ax;
    const dz = wall.end[1] - az;
    const length = Math.hypot(dx, dz);
    if (length < halfWidth * 2 + 0.2) continue;
    const u = dx / length;
    const v = dz / length;
    if (axis && Math.abs(axis[0] * u + axis[1] * v) < .9) continue;
    const along = (x - ax) * u + (z - az) * v;
    if (along < halfWidth + 0.1 || along > length - halfWidth - 0.1) continue;
    const distance = (x - ax) * -v + (z - az) * u;
    if (Math.abs(distance) > 0.88 || Math.abs(distance) < wall.thicknessM / 2) continue;
    const intersectsOpening = scene.openings.some((opening) => {
      if (opening.wallId !== wall.id || opening.excludedReason) return false;
      const [start, end] = opening.segment.map(([px, pz]) => (px - ax) * u + (pz - az) * v).sort((a, b) => a - b);
      return start < along + halfWidth + 0.08 && end > along - halfWidth - 0.08;
    });
    if (intersectsOpening) continue;
    const side = Math.sign(distance);
    const probe = wall.thicknessM / 2 + 0.12;
    if (!containsPoint([ax + along * u - v * probe * side, az + along * v + u * probe * side], room.polygon)) continue;
    const inset = wall.thicknessM / 2 + 0.008;
    poses.push({
      point: [ax + along * u - v * inset * side, az + along * v + u * inset * side],
      wallHeight: wall.heightM, angle: Math.atan2(dz, dx) + (side === -1 ? Math.PI : 0), distance: Math.abs(distance),
    });
  }
  return poses.sort((a, b) => a.distance - b.distance)[0];
}

const finishes = {
  frame: { color: "#c5b29a", roughness: .68, metalness: .12 },
  plaster: { color: "#eee8dc", roughness: .94, metalness: 0 },
  relief: { color: "#e3d9c9", roughness: .91, metalness: 0 },
  ceramic: { color: "#cbbcaf", roughness: .49, metalness: 0 },
  shade: { color: "#e4d9c7", roughness: .73, metalness: 0 },
  cord: { color: "#93897b", roughness: .62, metalness: .12 },
  diffuser: { color: "#fff3df", roughness: .69, metalness: 0, emission: .35 },
};

function mesh(id, roomId, material, vertices, triangles, smooth = false) {
  return { id, roomId, material, smooth, triangles,
    vertices: vertices.map(point => point.map(value => +value.toFixed(5))) };
}

// Closed or hollow surfaces of revolution. At a pole all faces share one vertex.
function turned(id, roomId, material, [x, y, z], profile, segments = 40) {
  const vertices = [], triangles = [];
  let previous;
  for (const [radius, height] of profile) {
    const ring = [];
    for (let i = 0; i < (radius ? segments : 1); i++) {
      const angle = i * 2 * Math.PI / segments;
      ring.push(vertices.length);
      vertices.push([x + radius * Math.sin(angle), y + height, z + radius * Math.cos(angle)]);
    }
    if (previous) {
      for (let i = 0; i < segments; i++) {
        const j = (i + 1) % segments;
        const a = previous[i % previous.length], b = previous[j % previous.length];
        const c = ring[j % ring.length], d = ring[i % ring.length];
        if (a !== b) triangles.push([a, b, c]);
        if (c !== d) triangles.push([a, c, d]);
      }
    }
    previous = ring;
  }
  return mesh(id, roomId, material, vertices, triangles, true);
}

function addBowl(meshes, room, table) {
  const radius = Math.min(.14, .23 * Math.min(table.widthM, table.depthM));
  if (radius < .048 || table.bottomM + table.heightM > 1.1) return;
  const profile = [[0,0],[.37,0],[.40,.035],[.52,.065],[.76,.185],[.95,.34],
    [1,.405],[.995,.43],[.962,.44],[.934,.414],[.86,.335],[.70,.222],[.50,.132],[.29,.099],[0,.095]];
  meshes.push(turned(room.id + "/tea-bowl", room.id, "ceramic",
    [table.center[0], table.bottomM + table.heightM, table.center[1]], profile.map(p => p.map(v => v * radius)), 32));
}

function addPendant(meshes, room, table, ceiling) {
  const radius = Math.min(.34, Math.max(.18, .35 * Math.min(table.widthM, table.depthM)));
  const body = radius * .53;
  const base = Math.min(ceiling - body - .10, table.bottomM + table.heightM + .83);
  if (base < table.bottomM + table.heightM + .59) return;
  const [x, z] = table.center;
  function part(name, finish, anchor, profile, segments) {
    meshes.push(turned(room.id + "/pendant-" + name, room.id, finish, [x, anchor, z], profile, segments));
  }
  // A spun shade with an inset opal diffuser, a separate flex and ceiling rose.
  part("shade", "shade", base, [[.88,0],[.978,.02],[1,.12],[.992,.41],[.954,.57],
    [.79,.72],[.51,.89],[.29,.974],[.11,1],[0,1]].map(([r,h]) => [r * radius,h * body]), 40);
  part("diffuser", "diffuser", base + .0025, [[0,0],[radius * .9,0]], 40);
  part("flex", "cord", base + body, [[.0035,0],[.0035,ceiling - base - body - .022]], 12);
  part("rose", "frame", ceiling - .023, [[0,0],[.045,0],[.048,.003],[.048,.023]], 24);
}

function addArt(meshes, room, sofa, layout) {
  const width = Math.min(1.54, Math.max(sofa.widthM, sofa.depthM) * .59);
  if (width < .65) return;
  const angle = sofa.rotationRad + (sofa.widthM < sofa.depthM ? Math.PI / 2 : 0);
  const pose = decorWall(layout, room, sofa, width / 2, [Math.cos(angle), Math.sin(angle)]);
  if (!pose) return;
  const wallHeight = pose.wallHeight;
  const height = width * .54;
  const middle = Math.max(1.48, sofa.bottomM + sofa.heightM + height / 2 + .20);
  if (middle + height / 2 > wallHeight - .14) return;
  const c = Math.cos(pose.angle), s = Math.sin(pose.angle);
  const world = ([u,v,n]) => [pose.point[0] + u*c - n*s, middle + v, pose.point[1] + u*s + n*c];
  function panel(name, finish, w, h, back, front) {
    const verts = [back, front].flatMap(n => [[-w,-h],[w,-h],[w,h],[-w,h]].map(([u,v]) => world([u/2,v/2,n])));
    const quads = [[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]];
    meshes.push(mesh(room.id + "/art-" + name, room.id, finish, verts, quads.flatMap(([a,b,d,e]) => [[a,b,d],[a,d,e]])));
  }
  panel("frame", "frame", width,height,0,.025);
  panel("ground", "plaster", width-.018,height-.018,.025,.028);
  // Curved plaster relief, two hand-shaped ribbons with feathered ends.
  for (const [i, offset] of [-.10,.115].entries()) {
    const verts = [], tris = [];
    for (let j = 0; j <= 32; j++) {
      const t = j / 32, taper = .025 + .975 * Math.sin(Math.PI * t) ** .8;
      const u = (-.413 + .81 * t + i * .012) * width;
      const v = (offset + .36 * (t-.5) + .096 * Math.sin(2*Math.PI*t + .36*i)) * height;
      for (const [dy, depth] of [[-.085,0],[.012,.008],[.083,.001]]) verts.push(world([u,v+dy*height*taper,.029+i*.001+depth*taper]));
      if (j) for (const a of [3*j-3,3*j-2]) tris.push([a,a+3,a+4],[a,a+4,a+1]);
    }
    meshes.push(mesh(room.id + "/art-relief-" + i, room.id, i ? "plaster" : "relief", verts, tris, true));
  }
}

export function buildCreamRoomDecor(layout) {
  const meshes = [];
  const heights = layout.walls.map(w => w.heightM).sort((a,b) => a-b);
  const ceiling = heights[Math.floor(heights.length / 2)] ?? 2.7;
  for (const room of layout.rooms) {
    if (room.excludeFromRoutes) continue;
    const items = layout.items.filter(item => item.roomId === room.id || (!item.roomId && containsPoint(item.center, room.polygon)));
    const sofa = items.find(item => item.editorType === "sofa" || /沙发|\bsofa\b/i.test(item.name));
    if (sofa) addArt(meshes, room, sofa, layout);
    const table = items.find(item => item.editorType === "table" || /餐桌|饭桌|dining[-_ ]?table/i.test(item.name)
      || (!item.editorType && item.shape && isDiningTable(item) && /餐厅|dining/i.test(room.name)));
    if (table && !items.some(item => /餐吊灯|吊灯|pendant/i.test(item.name))) addPendant(meshes, room, table, ceiling);
    const coffee = items.find(item => item.editorType === "coffeetable" || /茶几|coffee[-_ ]?table/i.test(item.name));
    if (coffee) {
      const cluttered = items.some(item => item !== coffee && item.bottomM >= coffee.bottomM + coffee.heightM - .025
        && item.bottomM < coffee.bottomM + coffee.heightM + .14 && Math.hypot(item.center[0] - coffee.center[0], item.center[1] - coffee.center[1]) < .18);
      if (!cluttered) addBowl(meshes, room, coffee);
    }
  }
  return { schema: "cream-room-decor/v1", materials: finishes, meshes };
}
