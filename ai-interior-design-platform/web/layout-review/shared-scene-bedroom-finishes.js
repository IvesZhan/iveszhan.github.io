import { applyGroundContact } from "./shared-scene-floor-occlusion.js";

import { dressSavedBeds } from "./shared-scene-bedding.js?v=jindi-child-study";
import { finishBedroomBedside } from "./shared-scene-master-bedside.js?v=study-oak";
import { applyWoodWash } from "./shared-scene-wood-wash.js";

async function bedroomOak(THREE) {
  const loader = new THREE.TextureLoader();
  const textures = await Promise.all(["color", "normal", "roughness"].map(channel =>
    loader.loadAsync(new URL(`./assets/finishes/oak-plank-${channel}.jpg`, import.meta.url).href).catch(() => null)));
  const [map, normalMap, roughnessMap] = textures;
  if (!map) {
    textures.forEach(texture => texture?.dispose());
    return null;
  }
  for (const texture of textures.filter(Boolean)) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 8;
  }
  map.colorSpace = THREE.SRGBColorSpace;
  const oak = new THREE.MeshStandardMaterial({ name: "卧室 · 哑光浅橡木地板", map, normalMap, roughnessMap,
    normalScale: new THREE.Vector2(0.24, 0.24), roughness: roughnessMap ? 0.93 : 0.65 });
  applyGroundContact(THREE, oak);
  const limed = oak.clone();
  limed.name = "卧室 · 浅麦色白橡木";
  limed.normalScale.setScalar(.12);
  applyGroundContact(THREE, limed);
  applyWoodWash(THREE, limed, 0xefdfc8, .58);
  return { oak, limed };
}

// Coordinates are local to the headrail: X along the window, +Z into the room.
function hangPanel(THREE, rail, fabric, left, width, height, waveCount, phase, fullDrop = false) {
  const columns = waveCount * 12, rows = fullDrop ? 48 : 24, xyz = [], uv = [], index = [];
  for (let j = 0; j <= rows; j++) {
    const v = j / rows;
    for (let i = 0; i <= columns; i++) {
      const u = i / columns;
      let a = u * Math.PI * 2 * waveCount + 0.15 * Math.sin(3.1 * v + phase) * v;
      let spread = 1 + 0.10 * v;
      let depth = 0.024 + 0.012 * v;
      if (fullDrop) {
        // A gathered heading fixes the top. The hangs open under their own
        // weight and drift slightly apart towards the weighted lower hem.
        a += 0.48 * Math.sin(9.5 * u + phase)
          + v * (0.65 * Math.sin(7.1*u + 2.2*v) + 0.4 * Math.sin(14*u - 2*v));
        spread += 0.21 * v ** 1.35;
        depth *= 1 + 0.19 * Math.sin(10.5*u + phase) - 0.12 * v;
      }
      xyz.push(left + width * (0.5 + (u - 0.5) * spread),
        -height * v + 0.008 * v ** 3 * Math.sin(a + phase),
        depth * Math.cos(a) + 0.006 * Math.cos(2 * a));
      uv.push((u * width * 1.7) / 0.42, -v * height / 0.42);
      if (j < rows && i < columns) {
        const k = j * (columns + 1) + i;
        index.push(k, k + columns + 1, k + 1, k + 1, k + columns + 1, k + columns + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  const curtain = new THREE.Mesh(g, fabric);
  curtain.name = "收拢亚麻窗帘";
  rail.add(curtain);
}

function romanShade(THREE, rail, fabric, width) {
  const divisions = 24, folds = 5, rows = folds * 10, xyz = [], uv = [], ix = [];
  const length = 0.44;
  for (let j = 0; j <= rows; j++) {
    const v = j / rows;
    for (let i = 0; i <= divisions; i++) {
      const u = i / divisions;
      const turn = Math.PI * folds * v;
      // Lift cords hold the hem locally while the spans between them sag.
      const sag = (0.006 + 0.016 * Math.sin(Math.PI * (2 * u + 0.09)) ** 2) * v;
      const belly = 0.047 * Math.sin(turn) ** 2 * (0.79 + 0.21 * u);
      xyz.push((u - 0.5) * width, -length * v - sag - 0.010 * Math.sin(2 * turn),
        belly + 0.008 * Math.sin(Math.PI * u));
      uv.push(u * width / 0.42, -v * 1.6);
      if (j < rows && i < divisions) {
        const k = j * (divisions + 1) + i;
        ix.push(k, k + divisions + 1, k + 1, k + 1, k + divisions + 1, k + divisions + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(ix);
  g.computeVertexNormals();
  const blind = new THREE.Mesh(g, fabric);
  blind.name = "半收罗马帘";
  rail.add(blind);
}

function finishBedroomWindows(THREE, model, layout, cloth, metal) {
  const walls = new Map(layout.walls.map(wall => [wall.id,wall]));
  for (const opening of layout.openings) {
    if (!["master-south-window","guest-north-window","flex-north-window"].includes(opening.id)) continue;
    const room = layout.rooms.find(r => opening.roomIds.includes(r.id));
    const wall = walls.get(opening.wallId);
    if (!wall || !room) continue;
    const [[ax,az],[bx,bz]] = opening.segment;
    const width = Math.hypot(bx - ax,bz - az);
    if (width < 0.5) continue;
    const midpoint = new THREE.Vector2((ax + bx)/2,(az + bz)/2);
    const toward = new THREE.Vector2(-(bz - az)/width,(bx - ax)/width);
    const center = room.polygon.reduce((sum,[x,z]) => sum.add(new THREE.Vector2(x,z)), new THREE.Vector2())
      .multiplyScalar(1 / room.polygon.length);
    if (center.sub(midpoint).dot(toward) < 0) toward.negate();
    const master = opening.id === "master-south-window";
    const roman = opening.id === "guest-north-window";
    const top = master ? wall.heightM - 0.038 : opening.sillM + opening.heightM + 0.048;
    const inset = wall.thicknessM / 2 + 0.073;
    const rail = new THREE.Group();
    rail.name = room.name + " · 窗轨与布帘";
    rail.position.set(midpoint.x + toward.x * inset, top, midpoint.y + toward.y * inset);
    rail.rotation.y = Math.atan2(toward.x, toward.y);
    model.add(rail);
    const track = new THREE.Mesh(new THREE.BoxGeometry(width + (master ? 0.04 : 0.12),0.022,0.028), metal);
    rail.add(track);
    if (roman) {
      romanShade(THREE, rail, cloth, width + 0.07);
    } else if (master) {
      // Park on the straight jamb at the far end of the view, clear of the curved pane.
      const span = 0.38;
      hangPanel(THREE, rail, cloth, -width / 2 - 0.015, span, top - 0.035, 6, 0.52, true);
    } else {
      const span = Math.min(0.34, width * 0.20);
      const height = top - opening.sillM + 0.025;
      hangPanel(THREE, rail, cloth, -width / 2 - 0.045, span, height, 5, 0.28);
      hangPanel(THREE, rail, cloth, width / 2 - span + 0.045, span, height, 5, 1.74);
    }
  }
}

function ceilingLantern(THREE, ceiling, roomName, linen, brass, opal) {
  const bounds = new THREE.Box3().setFromObject(ceiling);
  const center = bounds.getCenter(new THREE.Vector3());
  const fixture = new THREE.Group();
  fixture.name = roomName + " · 奶白布罩吸顶灯";
  fixture.position.set(center.x,bounds.min.y - 0.005,center.z);
  const master = roomName === "主卧";
  const radius = master ? 0.295 : 0.235;
  const height = master ? 0.205 : 0.147;
  const drop = master ? 0.125 : 0.045;
  const turn = (pts, material) => {
    const g = new THREE.LatheGeometry(pts.map(([r,y])=>new THREE.Vector2(r,y)),96);
    const mesh = new THREE.Mesh(g,material);
    fixture.add(mesh);
    return mesh;
  };
  if (roomName === "儿童房") {
    const housing = new THREE.MeshStandardMaterial({ color: 0xf5eee2, roughness: 0.68 });
    turn([[0.182, -0.084], [0.219, -0.082], [0.228, -0.077], [0.235, -0.064],
      [0.238, -0.042], [0.237, -0.025], [0.230, -0.011], [0.218, -0.001], [0.18, -0.001]], housing);
    turn([[0, -0.086], [0.120, -0.086], [0.175, -0.085], [0.185, -0.084], [0.188, -0.081]], opal);
    return fixture;
  }
  turn([[0.003,-drop],[0.014,-drop],[0.014,-0.023],[0.065,-0.021],[0.068,-0.014],[0.066,-0.002],[0.001,-0.002]],brass);
  const cover = turn([[radius*0.75,-drop-height+0.002],[radius*0.88,-drop-height*0.89],
    [radius*0.98,-drop-height*0.7],[radius,-drop-height*0.51],[radius*0.97,-drop-height*0.29],
    [radius*0.87,-drop-height*0.12],[radius*0.64,-drop],[0.013,-drop]],linen);
  const vertices = cover.geometry.attributes.position;
  for (let i=0;i<vertices.count;i++) {
    const x=vertices.getX(i),z=vertices.getZ(i);
    const pleat = 1 + 0.009 * Math.cos(32 * Math.atan2(z,x));
    vertices.setXYZ(i,x*pleat,vertices.getY(i),z*pleat);
  }
  cover.geometry.computeVertexNormals();
  turn([[0.0001,-drop-height-0.012],[radius*0.54,-drop-height-0.009],[radius*0.76,-drop-height+0.001]],opal);
  return fixture;
}

async function hangBedroomPrints(THREE, model, layout) {
  const image = await new THREE.TextureLoader().loadAsync(new URL("./assets/finishes/cream-still-life-and-leaves.jpg", import.meta.url).href);
  image.colorSpace = THREE.SRGBColorSpace;
  image.anisotropy = 8;
  const frame = new THREE.MeshStandardMaterial({color:0xb7a790, roughness:0.65});
  const mount = new THREE.MeshStandardMaterial({color:0xf4efe6, roughness:0.92});
  const pigment = new THREE.MeshStandardMaterial({map:image,roughness:0.94});
  for (const [roomId, wallId, side, panel] of [["master","wall_038",1,0],["flex","wall_015",-1,1]]) {
    const wall = layout.walls.find(w => w.id === wallId);
    const bed = layout.items.find(i => i.roomId === roomId && i.name === "双人床");
    if (!wall || !bed) continue;
    const group = new THREE.Group();
    group.name = roomId === "master" ? "主卧 · 白陶与梨" : "次卧二 · 鼠尾草叶";
    group.rotation.y = side * Math.PI / 2;
    group.position.set(wall.start[0] + side * (wall.thicknessM / 2 + 0.014), 1.72, bed.center[1]);
    const size = roomId === "master" ? 0.83 : 0.62;
    group.add(new THREE.Mesh(new THREE.BoxGeometry(size,size,0.026), frame));
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(size-.018,size-.018),mount);
    paper.position.z = 0.014;
    group.add(paper);
    const canvas = new THREE.PlaneGeometry(size*.86, size*.86);
    const uv = canvas.getAttribute("uv");
    for (let i=0;i<uv.count;i++) uv.setX(i, .5 * panel + .002 + uv.getX(i)*.496);
    const print = new THREE.Mesh(canvas,pigment);
    print.position.z = 0.015;
    group.add(print);
    model.add(group);
  }
}

export async function applyBedroomFinishes(THREE, model, layout) {
  if (layout) await hangBedroomPrints(THREE, model, layout);
  const nameOf = node => node.userData.name || node.name;
  const meshes = [];
  model.traverse(node => { if (node.isMesh && !Array.isArray(node.material)) meshes.push(node); });
  const beds = meshes.filter(node => /柔软床盖$|灰绿被面$/.test(nameOf(node)));
  if (!beds.length) return;
  const floors = meshes.filter(node => /^(主卧|次卧一|次卧二|儿童房) floor$/.test(nameOf(node)));
  const wood = floors.length ? await bedroomOak(THREE) : null;
  if (wood) for (const floor of floors) {
    const geometry = floor.geometry.clone();
    const xyz = geometry.attributes.position;
    floor.updateWorldMatrix(true, false);
    const world = new THREE.Vector3();
    const uv = new Float32Array(xyz.count * 2);
    for (let i = 0; i < xyz.count; i++) {
      world.fromBufferAttribute(xyz, i).applyMatrix4(floor.matrixWorld);
      uv[i * 2] = world.x / 2.08;
      uv[i * 2 + 1] = world.z / 2.08;
      // Install the oak on top of the subfloor at the same finished
      // elevation as the furniture feet and the adjacent tile800 floor.
      world.y = 0;
      floor.worldToLocal(world);
      xyz.setXYZ(i, world.x, world.y, world.z);
    }
    // The saved sheets have downward winding. The double-sided original concealed
    // that until the finish was changed. Orient each face to the interior.
    const indices = geometry.index ? Array.from(geometry.index.array) :
      Array.from({length: xyz.count}, (_, i) => i);
    for (let i = 0; i < indices.length; i += 3) {
      const a = 2 * indices[i], b = 2 * indices[i + 1], c = 2 * indices[i + 2];
      const upward = (uv[b + 1] - uv[a + 1]) * (uv[c] - uv[a]) -
        (uv[b] - uv[a]) * (uv[c + 1] - uv[a + 1]);
      if (upward < 0) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    floor.geometry = geometry;
    floor.material = nameOf(floor) === "主卧 floor" ? wood.oak : wood.limed;
  }
  const cotton = meshes.find(node => nameOf(node).endsWith("象牙枕"))?.material;
  if (layout && cotton) {
    const cloth = cotton.clone();
    cloth.name = "卧室 · 杏白褶布";
    cloth.color.setHex(0xf3ecdf);
    cloth.side = THREE.DoubleSide;
    cloth.normalScale?.setScalar(0.22);
    const brass = new THREE.MeshStandardMaterial({color:0xb8a797, roughness:0.47, metalness:0.48});
    const opal = new THREE.MeshStandardMaterial({color:0xf5f1e8, roughness:0.65,
      emissive:0xffefd9, emissiveIntensity:0.20, side:THREE.DoubleSide});
    finishBedroomWindows(THREE, model, layout, cloth, brass);
    for (const ceiling of meshes.filter(n => /^(主卧|次卧一|次卧二|儿童房) ceiling$/.test(nameOf(n)))) {
      model.add(ceilingLantern(THREE, ceiling, nameOf(ceiling).split(" ")[0], cloth, brass, opal));
    }
  }
  await dressSavedBeds(THREE, meshes, beds, layout, cotton);
  if (layout) finishBedroomBedside(THREE, meshes, layout);
  // Stone is distinct from the glazed basin, including the vanity encountered from the hall.
  const counters = meshes.filter(n => nameOf(n).endsWith("一体奶白石面"));
  const stone = meshes.find(n => n.material?.name === "V2 Cream · Honed ivory limestone")?.material;
  if (stone) for (const counter of counters) {
    const geometry = counter.geometry.clone();
    const xyz = geometry.attributes.position;
    const uv = new Float32Array(xyz.count * 2);
    for (let i = 0; i < xyz.count; i++) {
      uv[i * 2] = xyz.getX(i) / 0.90;
      uv[i * 2 + 1] = xyz.getZ(i) / 0.90;
    }
    geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    counter.geometry = geometry;
    counter.material = stone;
  }
}
