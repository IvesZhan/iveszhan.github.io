import { applyGroundContact } from "./shared-scene-floor-occlusion.js";
import { makeFrontLoadWasher } from "./front-load-washer.js";
import { containsPoint } from "./scene.js";

// Finish the saved V2 layout in metres. Cabinet fronts face local +Z.
const nameOf = (node) => node.userData.name || node.name;
const finishAsset = (file) => new URL(`./assets/finishes/${file}.jpg`, import.meta.url).href;

function roundedOutline(THREE, width, depth, radius) {
  const shape = new THREE.Shape();
  const x = width / 2, y = depth / 2;
  const r = Math.min(radius, x, y);
  shape.moveTo(-x + r, -y);
  shape.lineTo(x - r, -y);
  shape.quadraticCurveTo(x, -y, x, -y + r);
  shape.lineTo(x, y - r);
  shape.quadraticCurveTo(x, y, x - r, y);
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
  const rim = roundedOutline(THREE, w, d, 0.01);
  const opening = roundedOutline(THREE, w - 2 * inset, d - 2 * inset, radius);
  rim.holes.push(new THREE.Path(opening.getPoints(16).reverse()));
  const plaster = new THREE.MeshStandardMaterial({ color: 0xf8f5ef, roughness: 0.94 });
  const geometry = new THREE.ExtrudeGeometry(rim, { depth: 0.044, bevelEnabled: true,
    bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 3, curveSegments: 14 });
  geometry.rotateX(-Math.PI / 2);
  const lip = new THREE.Mesh(geometry, plaster);
  lip.position.copy(center);
  lip.position.y -= 0.084;
  model.add(lip);

  // The concealed strip washes the lid above the reveal. The glow follows
  // the same rounded opening on all four sides, including the corners.
  plaster.userData.neutralPaint = true;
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
        totalEmissiveRadiance += vec3(0.61, 0.55, 0.47) * exp(-abs(edge + 0.012) / 0.065);`);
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
    // Use one honed stone finish for the upper tea-table slab and the side
    // table. Keep the oak shelf and legs independent of the stone top.
    for (const node of nodes.values()) {
      if (node === sideTop || node.userData.v2_item_id === "fmwxk1fpo2" &&
          nameOf(node).endsWith("rounded white-oak tabletop")) node.material = stone;
    }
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
    if (node.userData.shared_scene_wall_id === partition.id) {
      // The saved Cycles chart includes shadows of the old sofa and artwork.
      // Use the current shadow casters and room probes on this side only.
      node.userData.liveWallLightingRoom = "living";
      // Give only the sofa-facing triangles the new chalk-white finish. The
      // original warm plaster and its normal texture still serve the bedroom.
      const original = node.material;
      const chalk = original.clone();
      chalk.name = "沙发墙 · 杏白矿物涂层";
      chalk.map = null;
      chalk.color.setHex(0xf5efe6);
      chalk.userData.neutralPaint = true;
      chalk.dithering = true;
      // Sample the room in front of this finish. A probe grid cell is about
      // as wide as the partition and can otherwise blend in the bedroom.
      chalk.userData.probeSampleOffset = [partition.thicknessM, 0];
      const geometry = node.geometry.clone();
      const normals = geometry.getAttribute("normal");
      const normalMatrix = new THREE.Matrix3().getNormalMatrix(node.matrixWorld);
      const direction = new THREE.Vector3();
      const count = geometry.index?.count ?? normals.count;
      geometry.clearGroups();
      for (let i = 0; i < count; i += 3) {
        direction.fromBufferAttribute(normals, geometry.index?.getX(i) ?? i).applyNormalMatrix(normalMatrix);
        const index = direction.x > 0.95 ? 1 : 0;
        const last = geometry.groups.at(-1);
        if (last && last.materialIndex === index) last.count += 3;
        else geometry.addGroup(i, 3, index);
      }
      node.geometry = geometry;
      node.material = [original, chalk];
    }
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
  await Promise.all([paveSharedRooms(THREE, model, layout, nodes), fitSofaWall(THREE, layout, nodes)]);
}
