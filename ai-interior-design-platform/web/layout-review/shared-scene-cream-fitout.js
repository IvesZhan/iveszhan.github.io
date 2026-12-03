import { applyGroundContact } from "./shared-scene-floor-occlusion.js";
import { makeFrontLoadWasher } from "./front-load-washer.js";
import { containsPoint } from "./scene.js";

// Finish the saved V2 layout in metres. Cabinet fronts face local +Z.
const nameOf = (node) => node.userData.name || node.name;
const finishAsset = (file) => new URL(`./assets/finishes/${file}.jpg`, import.meta.url).href;
const creamWall = 0xffe8d4;
const creamCeiling = 0xffefdf;

function roundedOutline(THREE, width, depth, radius, entry = null) {
  const shape = new THREE.Shape();
  const x = width / 2, y = depth / 2;
  const r = Math.min(radius, x, y);
  shape.moveTo(-x + r, -y);
  shape.lineTo(x - r, -y);
  shape.quadraticCurveTo(x, -y, x, -y + r);
  if (entry) {
    shape.lineTo(x, entry.end);
    shape.lineTo(entry.left, entry.end);
    shape.lineTo(entry.left, y);
  } else {
    shape.lineTo(x, y - r);
    shape.quadraticCurveTo(x, y, x - r, y);
  }
  shape.lineTo(-x + r, y);
  shape.quadraticCurveTo(-x, y, -x, y - r);
  shape.lineTo(-x, -y + r);
  shape.quadraticCurveTo(-x, -y, -x + r, -y);
  return shape;
}

function slab(THREE, parent, width, depth, height, radius, material, y, x = 0, z = 0) {
  const outline = roundedOutline(THREE, width, depth, radius);
  const bevel = 0.002;
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: height - 2 * bevel, bevelEnabled: true, bevelThickness: bevel,
    bevelSize: bevel, bevelSegments: 3, curveSegments: 10,
  });
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y + bevel, z);
  parent.add(mesh);
  return mesh;
}

function cabinet(THREE, model, item, finishes, count, floating) {
  const { widthM: w, depthM: d, heightM: h } = item;
  const group = new THREE.Group();
  group.name = item.name;
  group.userData.v2_item_id = item.id;
  group.position.set(item.center[0], item.bottomM, item.center[1]);
  group.rotation.y = -item.rotationRad;
  model.add(group);
  const bottom = floating ? 0.095 : 0.058;
  if (!floating) slab(THREE, group, w - 0.09, d - 0.07, bottom, 0.04, finishes.toe, 0);
  const top = h - 0.022;
  slab(THREE, group, w - 0.016, d - 0.040, top - bottom, 0.038, finishes.enamel, bottom, 0, -0.015);
  // Set the grip rail behind the fronts so it reads as a narrow recess
  // even at an oblique angle. Its ends stop short of the finished sides.
  slab(THREE, group, w - 0.046, 0.009, 0.025, 0.003, finishes.toe, top - 0.024, 0, d / 2 - 0.031);
  const panelWidth = (w - 0.006) / count;
  for (let i = 0; i < count; i++) {
    const x = (i + 0.5 - count / 2) * panelWidth;
    slab(THREE, group, panelWidth - 0.007, 0.043, top - bottom - 0.022, 0.019,
      finishes.enamel, bottom + 0.003, x, d / 2 - 0.023);
  }
  const cap = slab(THREE, group, w, d, 0.022, 0.045, finishes.stone, top);
  // ExtrudeGeometry's top UVs are local metres, so the slab veins retain their scale.
  cap.name = item.name + " · 薄石台面";
  if (item.editorType === "cabinet" && count === 3) {
    const lamp = new THREE.Group();
    lamp.position.set(w * 0.31, h, 0);
    group.add(lamp);
    const turn = (profile, material) => {
      lamp.add(new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r,y]) => new THREE.Vector2(r,y)), 56), material));
    };
    turn([[0,0],[0.073,0],[0.082,0.014],[0.085,0.056],[0.076,0.102],[0.049,0.147],[0.034,0.166],[0.032,0.201],[0,0.201]], finishes.pottery);
    turn([[0.03,0.194],[0.146,0.194],[0.148,0.202],[0.143,0.223],[0.13,0.247],[0.10,0.272],[0.065,0.287],[0.022,0.293],[0,0.294]], finishes.opal);
  }
}

function fitCove(THREE, model, nodes, lights) {
  const lid = nodes.get("客厅 ceiling");
  const dining = nodes.get("餐厅 ceiling");
  const entry = nodes.get("玄关 ceiling");
  const oldLip = nodes.get("客厅吊顶 · 杏白圆角浅边");
  if (!lid || !dining || !oldLip) return;
  const original = new THREE.Box3().setFromObject(lid);
  const bounds = original.clone().expandByObject(dining);
  const { x: w, z: d } = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const inset = 0.25, radius = 0.30;
  // Relocate the four upward-facing emitters with the joinery. Otherwise
  // the former dining-side strip still paints a line across the new ceiling.
  for (const light of lights) {
    const [x, y, z] = light.position;
    if (light.roomId !== "living" || y < center.y - 0.09 || light.dimensions[1] > 0.05) continue;
    const alongX = Math.abs(x - center.x) < 0.1;
    light.position = alongX
      ? [center.x, y, z < (original.min.z + original.max.z) / 2 ? bounds.min.z + inset : bounds.max.z - inset]
      : [x < center.x ? bounds.min.x + inset : bounds.max.x - inset, y, center.z];
    light.dimensions = [(alongX ? w : d) - 2 * (inset + radius), light.dimensions[1]];
    light.radiance *= 0.46;
    light.color = [1, 0.96, 0.89];
  }
  // Carry the flat underside through the foyer. A separate ceiling above
  // this plane leaves the dining soffit edge crossing the rounded wall top.
  const entryBounds = entry && new THREE.Box3().setFromObject(entry);
  const extension = entryBounds && {
    left: entryBounds.min.x - center.x,
    end: center.z - entryBounds.min.z,
  };
  const rim = roundedOutline(THREE, w, d, 0.01, extension);
  const opening = roundedOutline(THREE, w - 2 * inset, d - 2 * inset, radius);
  rim.holes.push(new THREE.Path(opening.getPoints(16).reverse()));
  const plaster = new THREE.MeshStandardMaterial({ color: creamCeiling, roughness: 0.94 });
  const geometry = new THREE.ExtrudeGeometry(rim, { depth: 0.044, bevelEnabled: true,
    bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 3, curveSegments: 14 });
  geometry.rotateX(-Math.PI / 2);
  const lip = new THREE.Mesh(geometry, plaster);
  lip.position.copy(center);
  lip.position.y -= 0.084;
  model.add(lip);
  if (entryBounds) {
    geometry.computeBoundingBox();
    const underside = lip.position.y + geometry.boundingBox.min.y;
    entry.position.y += underside - entryBounds.min.y;
    entry.visible = false;
  }

  // The concealed strip washes the lid above the reveal. The glow follows
  // the same rounded opening on all four sides, including the corners.
  plaster.userData.neutralPaint = true;
  plaster.userData.paintFill = [.42, .33, .27];
  const ceiling = plaster.clone();
  const lidGeometry = new THREE.PlaneGeometry(w, d);
  lidGeometry.rotateX(Math.PI / 2);
  const face = new THREE.Mesh(lidGeometry, ceiling);
  face.position.copy(center);
  model.add(face);
  ceiling.customProgramCacheKey = () => "cream-cove-lid";
  ceiling.onBeforeCompile = (shader) => {
    shader.uniforms.coveHalf = { value: new THREE.Vector2(w / 2 - inset, d / 2 - inset) };
    shader.uniforms.coveRadius = { value: radius };
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 covePoint;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\ncovePoint = position.xz;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>",
      "#include <common>\nvarying vec2 covePoint; uniform vec2 coveHalf; uniform float coveRadius;")
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        vec2 q = abs(covePoint) - coveHalf + coveRadius;
        float edge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - coveRadius;
        totalEmissiveRadiance += vec3(0.61, 0.52, 0.40) * exp(-abs(edge + 0.012) / 0.065);`);
  };
  lid.visible = dining.visible = oldLip.visible = false;
}

async function paveSharedRooms(THREE, model, layout, nodes) {
  const loader = new THREE.TextureLoader();
  const [map, normal, roughness] = await Promise.all(["apricot-porcelain-800-color", "apricot-porcelain-800-normal", "apricot-porcelain-800-roughness"].map(async (file) => {
    try { return await loader.loadAsync(finishAsset(file)); } catch { return null; }
  }));
  for (const texture of [map, normal, roughness].filter(Boolean)) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 8;
    texture.repeat.setScalar(1 / 1.60);
  }
  if (map) map.colorSpace = THREE.SRGBColorSpace;
  const porcelain = new THREE.MeshPhysicalMaterial({
    map, normalMap: normal, normalScale: new THREE.Vector2(0.65, 0.65),
    color: map ? 0xe6dcd4 : 0xd7cec3, roughnessMap: roughness, roughness: roughness ? 1 : 0.34,
    clearcoat: 0.32, clearcoatRoughness: 0.22,
  });
  porcelain.userData.shared_surface_role = "polished_floor";
  porcelain.name = "V2 · 杏白柔光通铺砖";
  applyGroundContact(THREE, porcelain);
  const rug = nodes.get("地毯");
  if (rug?.material?.isMeshStandardMaterial) applyGroundContact(THREE, rug.material);
  const coverage = layout.rooms.filter((room) => room.editorMaterial === "tile800");
  for (const room of coverage) {
    const base = nodes.get(room.name + " floor");
    if (!base) continue;
    const outline = new THREE.Shape(room.polygon.map(([x,z]) => new THREE.Vector2(x,-z)));
    const geometry = new THREE.ShapeGeometry(outline);
    geometry.rotateX(-Math.PI / 2);
    const floor = new THREE.Mesh(geometry, porcelain);
    floor.name = room.name + " · 800 通铺";
    model.add(floor);
    base.visible = false;
  }
  // The source GLB holds individually cut tiles, plus grout planes. Replace both
  // for the same tile800 rooms; alternate workbench finishes remain untouched.
  const center = new THREE.Vector3();
  const box = new THREE.Box3();
  for (const [name, node] of nodes) {
    if (!/^Porcelain tile(?:$|[. ·])/.test(name)) continue;
    box.setFromObject(node).getCenter(center);
    if (coverage.some((room) => containsPoint([center.x, center.z], room.polygon))) node.visible = false;
  }
}

function placeSavedFurniture(THREE, nodes, items, stone) {
  const legacyParts = {
    fmwxk1c4z1: ["地毯"],
    fmwxk1fpo2: ["茶几小陶盘"],
    fmwxk1j8p3: ["电视柜.006","电视柜.007"],
    fmwym66cz1: ["石质圆台面","锥形实石柱腿","书封底","书封面","书脊","书页","哑光陶瓷马克杯","圆弧杯把"],
  };
  const sideTop = nodes.get("石质圆台面");

  // Measure the saved GLB anchor, so a newly compiled GLB and an earlier
  // one both reach the workbench pose. Accessories rotate about their host.
  function moveAssembly(id, anchor) {
    const item = items.get(id);
    const legacy = legacyParts[id] || [];
    const selected = new Set([...nodes.values()].filter(node => node.userData.v2_item_id === id ||
      node.userData.decor_parent_v2_item_id === id || legacy.includes(nameOf(node))));
    if (!item) {
      for (const node of selected) node.visible = false;
      return;
    }
    if (!anchor) return;
    const center = anchor.getWorldPosition(new THREE.Vector3());
    const across = new THREE.Vector3(1, 0, 0).applyQuaternion(anchor.getWorldQuaternion(new THREE.Quaternion()));
    const yaw = -item.rotationRad - Math.atan2(-across.z, across.x);
    const target = new THREE.Matrix4().makeTranslation(item.center[0], 0, item.center[1])
      .multiply(new THREE.Matrix4().makeRotationY(yaw))
      .multiply(new THREE.Matrix4().makeTranslation(-center.x, 0, -center.z));
    for (const node of selected) {
      let parent = node.parent;
      while (parent && !selected.has(parent)) parent = parent.parent;
      if (parent) continue;
      node.updateWorldMatrix(true, false);
      const pose = new THREE.Matrix4().copy(node.parent.matrixWorld).invert()
        .multiply(target).multiply(node.matrixWorld);
      pose.decompose(node.position, node.quaternion, node.scale);
      node.updateWorldMatrix(false, true);
    }
  }
  moveAssembly("starter_item_001", nodes.get("沙发 · 悬浮包布底座"));
  moveAssembly("fmwxk1c4z1", nodes.get("地毯"));
  moveAssembly("fmwxk1fpo2", nodes.get("V2 茶几 fmwxk1fpo2 · inset plinth"));
  moveAssembly("fmwxk1j8p3", nodes.get("V2 电视柜 fmwxk1j8p3 · recessed toe kick"));
  moveAssembly("fmwym66cz1", sideTop);
  moveAssembly("starter_item_006", nodes.get("儿童房 · 杏色软包床架"));
  const childHeadboard = nodes.get("儿童房 · 圆角床头");
  const childMattress = nodes.get("儿童房 · 床垫");
  if (childHeadboard?.isMesh && childMattress?.isMesh) {
    const geometry = childHeadboard.geometry.clone();
    geometry.computeBoundingBox();
    childMattress.geometry.computeBoundingBox();
    const board = geometry.boundingBox;
    const mattress = childMattress.geometry.boundingBox;
    const width = mattress.max.x - mattress.min.x + 0.012;
    const back = board.min.z;
    // Keep the rear face against the wall and leave 6 mm of upholstery either side of the mattress.
    geometry.translate(0, 0, -back)
      .scale(width / (board.max.x - board.min.x), 1, 0.90)
      .translate(0, 0, back);
    childHeadboard.geometry = geometry;
  }
  moveAssembly("fmwxk48g625", nodes.get("儿童房 · 书椅坐垫"));
  for (const id of ["v2-guest-second-nightstand", "v2-flex-second-nightstand"]) {
    if (!items.has(id)) moveAssembly(id);
  }
  for (const node of nodes.values()) {
    if (/薄橡木台面(?:\.\d+)?$/.test(nameOf(node)) && items.get(node.userData.v2_item_id)?.editorType === "nightstand") {
      moveAssembly(node.userData.v2_item_id, node);
    }
  }
  // The early source also has a second, untagged set of coffee-table books
  // underneath the final two bound books. Keep only the authored final set.
  const hasBoundBooks = [...nodes.values()].some(node =>
    node.userData.decor_parent_v2_item_id === "fmwxk1fpo2" && nameOf(node).includes("书本"));
  if (hasBoundBooks) for (const node of nodes.values()) {
    if (!node.userData.v2_item_id && !node.userData.decor_parent_v2_item_id &&
        /^(书封底|书封面|书脊|书页)\.00[12]$/.test(nameOf(node))) node.visible = false;
  }
  if (stone) {
    // Match the stone top and lower tray across the living-room reference views.
    for (const node of nodes.values()) {
      if (node === sideTop || node.userData.v2_item_id === "fmwxk1fpo2" &&
          /rounded white-oak tabletop$|lower rounded oak tray$|recessed glazing of tray$|inset plinth$/.test(nameOf(node))) {
        node.material = stone;
      }
    }
  }
}

function setWallFaceFinishes(THREE, node, finishes, selectFinish) {
  const geometry = node.geometry.clone();
  const positions = geometry.getAttribute("position");
  const normals = geometry.getAttribute("normal");
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(node.matrixWorld);
  const direction = new THREE.Vector3();
  const center = new THREE.Vector3();
  const vertex = new THREE.Vector3();
  const indexAt = index => geometry.index?.getX(index) ?? index;
  const count = geometry.index?.count ?? positions.count;
  geometry.clearGroups();
  let changed = false;
  for (let index = 0; index < count; index += 3) {
    direction.fromBufferAttribute(normals, indexAt(index)).applyNormalMatrix(normalMatrix);
    center.set(0, 0, 0);
    for (let corner = 0; corner < 3; corner++) {
      center.add(vertex.fromBufferAttribute(positions, indexAt(index + corner)));
    }
    center.multiplyScalar(1 / 3).applyMatrix4(node.matrixWorld);
    const materialIndex = selectFinish(direction, center);
    changed ||= materialIndex !== 0;
    const group = geometry.groups.at(-1);
    if (group?.materialIndex === materialIndex) group.count += 3;
    else geometry.addGroup(index, 3, materialIndex);
  }
  if (!changed) {
    geometry.dispose();
    return;
  }
  const materials = [node.material, ...finishes];
  const indices = [...new Set(geometry.groups.map(group => group.materialIndex))];
  for (const group of geometry.groups) group.materialIndex = indices.indexOf(group.materialIndex);
  node.geometry = geometry;
  node.material = indices.map(index => materials[index]);
}

function joinPublicWalls(THREE, model, layout, nodes) {
  const walls = new Map(layout.walls.map(wall => [wall.id, wall]));
  const corners = [
    ["wall_016", "wall_027", "室内分隔.021", "室内分隔.007", -1],
    ["wall_016", "wall_004", "室内分隔.005", "室内分隔.008", 1],
    ["wall_017", "wall-child-laundry", "V2 architecture · wall wall-child-laundry.002", "室内分隔.008", -1],
  ];
  const point = new THREE.Vector3();
  const skirting = nodes.get("V2 skirting finish");
  const laundrySkirting = nodes.get("洗晒区隔墙 · 踢脚线.001");
  const trimEdits = new Map();
  for (const trim of [skirting, laundrySkirting]) {
    if (trim?.isMesh) trimEdits.set(trim, []);
  }
  for (const [sideId, crossId, endWall, sideWall, outside] of corners) {
    const side = walls.get(sideId);
    const cross = walls.get(crossId);
    if (!side || !cross) continue;
    const [x, z] = cross.end;
    const outerX = x + side.thicknessM / 2;
    const returnZ = z - outside * cross.thicknessM / 2;
    trimEdits.get(skirting)?.push(["z", z, "x", outerX, returnZ - outside * .006]);
    trimEdits.get(crossId === "wall-child-laundry" ? laundrySkirting : skirting)
      ?.push(["x", x, "z", returnZ, outerX]);
    // Complete the corner with the perpendicular shell, then trim the other
    // shell to its far edge so coplanar faces meet without overlapping.
    for (const [name, axis, at, to] of [
      [endWall, "x", x, outerX],
      [sideWall, "z", z, z + outside * cross.thicknessM / 2],
    ]) {
      const node = nodes.get(name);
      if (!node?.isMesh) continue;
      const geometry = node.geometry.clone();
      const positions = geometry.getAttribute("position");
      const inverse = node.matrixWorld.clone().invert();
      for (let index = 0; index < positions.count; index++) {
        point.fromBufferAttribute(positions, index).applyMatrix4(node.matrixWorld);
        if (Math.abs(point[axis] - at) > .003) continue;
        point[axis] = to;
        point.applyMatrix4(inverse);
        positions.setXYZ(index, point.x, point.y, point.z);
      }
      positions.needsUpdate = true;
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      node.geometry = geometry;
    }
  }

  // Keep the bevel at each end of the trim and carry it to the new wall return.
  for (const [trim, edits] of trimEdits) {
    const geometry = trim.geometry.clone();
    const positions = geometry.getAttribute("position");
    const inverse = trim.matrixWorld.clone().invert();
    for (let index = 0; index < positions.count; index++) {
      point.fromBufferAttribute(positions, index).applyMatrix4(trim.matrixWorld);
      const edit = edits.find(([axis, end, across, face]) =>
        Math.abs(point[axis] - end) < .003 && Math.abs(point[across] - face) < .012);
      if (!edit) continue;
      const [axis, end, , , target] = edit;
      point[axis] += target - end;
      point.applyMatrix4(inverse);
      positions.setXYZ(index, point.x, point.y, point.z);
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    trim.geometry = geometry;
  }

  const diningWall = nodes.get("外墙.003");
  const livingWall = nodes.get("V2 architecture · wall wall_009");
  if (!diningWall?.isMesh || !livingWall?.isMesh) return;
  const bounds = new THREE.Box3().setFromObject(diningWall).expandByObject(livingWall);
  const size = bounds.getSize(new THREE.Vector3());
  // The two solid runs touch, but the exported meshes have separate caps
  // and different plaster UV scales. Give their shared face one surface.
  const geometry = new THREE.BoxGeometry(size.x, size.y, size.z);
  const positions = geometry.getAttribute("position");
  const normals = geometry.getAttribute("normal");
  const uv = geometry.getAttribute("uv");
  for (let index = 0; index < positions.count; index++) {
    if (Math.abs(normals.getX(index)) < .95) continue;
    uv.setXY(index, normals.getX(index) * positions.getZ(index), positions.getY(index));
  }
  const wall = new THREE.Mesh(geometry, livingWall.material);
  wall.name = "客餐厅 · 通长电视墙";
  model.worldToLocal(bounds.getCenter(wall.position));
  model.add(wall);
  wall.updateWorldMatrix(false, false);
  nodes.set(wall.name, wall);
  diningWall.visible = livingWall.visible = false;
}

function fitKitchenCorner(THREE, model, layout, nodes) {
  const diningSide = nodes.get("室内分隔.010");
  const entrySide = nodes.get("室内分隔.015");
  const diningOpening = layout.openings.find(opening => opening.id === "kitchen-dining");
  const entryOpening = layout.openings.find(opening => opening.id === "kitchen-entry");
  const diningWall = layout.walls.find(wall => wall.id === diningOpening?.wallId);
  const entryWall = layout.walls.find(wall => wall.id === entryOpening?.wallId);
  if (!diningSide?.isMesh || !entrySide?.isMesh || !diningWall || !entryWall) return;

  const [x, z] = diningWall.end;
  const left = diningOpening.segment[1][0] - x;
  const back = entryOpening.segment[1][1] - z;
  const halfX = entryWall.thicknessM / 2;
  const halfZ = diningWall.thicknessM / 2;
  const radius = .14;
  const centerX = halfX - radius;
  const centerZ = halfZ - radius;

  // One closed footprint replaces the two intersecting wall ends. The arc
  // is tangent to both public faces and stops before either sliding jamb.
  function buildPier(height, base, offset, material, name) {
    const outline = new THREE.Shape();
    outline.moveTo(left, halfZ);
    outline.lineTo(-halfX, halfZ);
    outline.lineTo(-halfX, -back);
    outline.lineTo(halfX + offset, -back);
    outline.absarc(centerX, -centerZ, radius + offset, 0, -Math.PI / 2, true);
    outline.lineTo(left, -(halfZ + offset));
    outline.closePath();
    const geometry = new THREE.ExtrudeGeometry(outline, {depth: height, bevelEnabled: false, curveSegments: 16});
    geometry.rotateX(-Math.PI / 2);
    const {position, normal, uv} = geometry.attributes;
    for (let index = 0; index < position.count; index++) {
      if (Math.abs(normal.getY(index)) > .5) continue;
      const dx = position.getX(index) - centerX;
      const dz = position.getZ(index) - centerZ;
      if (dx >= -.0001 && dz >= -.0001 && Math.abs(Math.hypot(dx, dz) - radius - offset) < .0001) {
        const turn = Math.atan2(dz, dx);
        normal.setXYZ(index, Math.cos(turn), 0, Math.sin(turn));
        uv.setXY(index, centerZ + turn * (radius + offset), position.getY(index));
      }
    }
    const pier = new THREE.Mesh(geometry, material);
    pier.name = name;
    pier.position.set(x, base, z);
    model.add(pier);
    pier.updateWorldMatrix(false, false);
    nodes.set(name, pier);
  }

  buildPier(diningWall.heightM, 0, 0, diningSide.material, "厨房与玄关 · 弧形墙角");
  diningSide.visible = entrySide.visible = false;

  const skirting = nodes.get("V2 skirting finish");
  if (!skirting?.isMesh) return;
  const geometry = skirting.geometry.clone();
  const positions = geometry.getAttribute("position");
  const indices = [];
  const point = new THREE.Vector3();
  const at = index => geometry.index?.getX(index) ?? index;
  for (let i = 0; i < (geometry.index?.count ?? positions.count); i += 3) {
    const triangle = [at(i), at(i + 1), at(i + 2)];
    const replaced = triangle.every(index => {
      point.fromBufferAttribute(positions, index).applyMatrix4(skirting.matrixWorld);
      const px = point.x - x;
      const pz = point.z - z;
      return px >= left - .003 && px <= .003 && Math.abs(pz - halfZ) < .012 ||
        pz >= back - .003 && pz <= .003 && Math.abs(px - halfX) < .012;
    });
    if (!replaced) indices.push(...triangle);
  }
  geometry.setIndex(indices);
  skirting.geometry = geometry;
  buildPier(.059, .001, .007, skirting.material, "厨房与玄关 · 弧形踢脚线");
}

function fitContinuousPaint(THREE, layout, nodes, lights) {
  const rooms = layout.rooms.filter(room =>
    ["entry", "living", "dining", "kitchen", "laundry", "hall", "master", "guest", "flex", "child"].includes(room.id));
  if (!rooms.length) return;

  for (const light of lights) {
    if (light.roomId === "hall") {
      light.color = [1, .974, .929];
      light.radiance *= .88;
    }
  }

  const plaster = nodes.get("室内分隔.004")?.material;
  if (!plaster?.isMeshStandardMaterial) return;
  const finish = plaster.clone();
  finish.name = "大成乐府 · 奶油白矿物漆";
  finish.map = null;
  finish.color.setHex(creamWall);
  Object.assign(finish.userData, {
    neutralPaint: true, paintFill: [.46, .35, .29], continuousPaint: true, interiorWallPaint: true,
  });

  const finishes = [finish];
  const finishByRoom = new Map();
  for (const [id, name, color] of [
    ["master", "主卧 · 暖象牙白", 0xf7ecdc],
    ["guest", "次卧一 · 亚麻米白", 0xf6ebda],
    ["flex", "次卧二 · 灰绿米白", 0xf1efe2],
    ["child", "儿童房 · 柔和米白", 0xf8ecdf],
  ]) {
    const paint = finish.clone();
    paint.name = name;
    paint.color.setHex(color);
    paint.userData.paintFill = [.24, .185, .14];
    finishes.push(paint);
    finishByRoom.set(id, finishes.length);
  }

  const ceiling = new THREE.MeshStandardMaterial({
    name: "大成乐府 · 杏白顶漆", color: creamCeiling, roughness: .91, side: THREE.DoubleSide,
  });
  Object.assign(ceiling.userData, {neutralPaint: true, paintFill: [.38, .31, .26], continuousPaint: true});
  const bedroomCeiling = ceiling.clone();
  bedroomCeiling.userData.paintFill = [.25, .22, .18];
  for (const room of layout.rooms) {
    const lid = nodes.get(room.name + " ceiling");
    if (lid?.isMesh && lid.visible && !room.excludeFromRoutes) {
      lid.material = finishByRoom.has(room.id) ? bedroomCeiling : ceiling;
    }
  }

  const publicJunctions = new Set([
    "室内分隔.005", "室内分隔.021", "V2 architecture · wall wall-child-laundry.002",
  ]);
  const lintels = new Set(layout.openings.filter(opening =>
    opening.roomIds.some(id => rooms.some(room => room.id === id))).map(opening => "Above " + opening.id));
  for (const [name, node] of nodes) {
    if (!node.isMesh || node.material?.name !== plaster.name || !node.geometry.hasAttribute("normal")) continue;
    const atJunction = publicJunctions.has(name);
    setWallFaceFinishes(THREE, node, finishes, (normal, point) => {
      if (atJunction && normal.x > .95) return 1;
      if (normal.y < -.95 && lintels.has(name)) return 1;
      if (Math.abs(normal.y) >= .5) return 0;
      const sample = [point.x + .135 * normal.x, point.z + .135 * normal.z];
      const room = rooms.find(room => containsPoint(sample, room.polygon));
      return room ? finishByRoom.get(room.id) ?? 1 : 0;
    });
  }
}

async function fitSofaWall(THREE, layout, nodes) {
  const partition = layout.walls.find(wall => wall.id === "wall_017");
  const painting = nodes.get("沙发墙 · 原创矿物画");
  if (!partition || !painting) return;
  const centerZ = (partition.start[1] + partition.end[1]) / 2;
  const original = new THREE.Box3().setFromObject(painting).getCenter(new THREE.Vector3());
  const offset = new THREE.Vector3(0, 0, centerZ - original.z);
  for (const node of nodes.values()) {
    if (node.userData.render_detail !== "decor.calm_linen_art") continue;
    const world = node.getWorldPosition(new THREE.Vector3()).add(offset);
    node.position.copy(node.parent.worldToLocal(world));
  }
  const texture = await new THREE.TextureLoader().loadAsync(finishAsset("magnolia-ivory-relief"));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  texture.anisotropy = 8;
  const material = painting.material.clone();
  material.map = texture;
  material.bumpMap = texture;
  material.bumpScale = 0.0012;
  material.roughness = 0.93;
  painting.material = material;
}

export async function fitCreamLivingRooms(THREE, model, layout, stone, lights) {
  // Balance the authored pendant and broad fill for the daytime window exposure.
  for (const light of lights) {
    if (light.roomId === "dining") light.radiance *= light.dimensions[0] > 1 ? 0.22 : 0.32;
  }
  const nodes = new Map();
  model.traverse((node) => { nodes.set(nameOf(node), node); });
  const items = new Map(layout.items.map((item) => [item.id,item]));
  placeSavedFurniture(THREE, nodes, items, stone);
  const washer = items.get("v2-laundry-washer");
  if (washer) {
    for (const node of nodes.values()) {
      if (node.userData.v2_item_id === washer.id) node.visible = false;
    }
    const replacement = makeFrontLoadWasher(THREE, washer.widthM, washer.depthM, washer.heightM);
    replacement.name = washer.name;
    replacement.userData.v2_item_id = washer.id;
    replacement.position.set(washer.center[0], washer.bottomM, washer.center[1]);
    replacement.rotation.y = -washer.rotationRad;
    model.add(replacement);
  }
  const plant = items.get("fmwxk1tcn6");
  const planter = nodes.get("Ficus ceramic planter");
  if (plant && planter) {
    const center = new THREE.Box3().setFromObject(planter).getCenter(new THREE.Vector3());
    for (const [name,part] of nodes) {
      if (["Ficus ceramic planter", "Ficus potting soil", "Ficus trunk and branchlets", "Botanical Ficus foliage"].includes(name)) {
        part.position.x += plant.center[0] - center.x;
        part.position.z += plant.center[1] - center.z;
      }
    }
  }
  const enamel = new THREE.MeshPhysicalMaterial({color:0xe0d6c9, roughness:0.53, clearcoat:0.16, clearcoatRoughness:0.48});
  const finishes = { enamel, stone:stone || enamel,
    toe:new THREE.MeshStandardMaterial({color:0xb1a393, roughness:0.67}),
    pottery:new THREE.MeshStandardMaterial({color:0xbcb09e, roughness:0.64}),
    opal:new THREE.MeshStandardMaterial({color:0xfff4df, emissive:0xffdfad, emissiveIntensity:0.28, roughness:0.43}),
  };
  for (const [id, count, floating] of [["fmwxk2unc13",3,false],["fmwxk1j8p3",3,true],["fmwym6uyc3",2,false]]) {
    const item = items.get(id);
    if (!item) continue;
    for (const [name, node] of nodes) {
      if (node.userData.v2_item_id === id || (id === "fmwym6uyc3" &&
          /^(杏白漆柜身|柜体下方小橡木脚|柜面|薄边平开柜门|古铜小拉手|门缝内阴影)(?:$|\.\d+$)/.test(name))) node.visible = false;
    }
    cabinet(THREE, model, item, finishes, count, floating);
  }
  fitCove(THREE, model, nodes, lights);
  joinPublicWalls(THREE, model, layout, nodes);
  fitKitchenCorner(THREE, model, layout, nodes);
  fitContinuousPaint(THREE, layout, nodes, lights);
  await Promise.all([paveSharedRooms(THREE, model, layout, nodes), fitSofaWall(THREE, layout, nodes)]);
}
