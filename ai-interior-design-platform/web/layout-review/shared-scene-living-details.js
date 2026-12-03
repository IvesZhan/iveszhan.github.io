import { finishJoinery } from "./shared-scene-joinery.js?v=jindi-entry-finishes";
import { fitCreamLivingRooms } from "./shared-scene-cream-fitout.js?v=jindi-entry-finishes";
import { applyBedroomFinishes } from "./shared-scene-bedroom-finishes.js?v=study-contact";
import { addWholeHomeFurnishings } from "./shared-scene-added-furnishings.js?v=jindi-entry-finishes";
import { fitCityEnvironment } from "./shared-scene-city-environment.js";

const profile = "jindi-v2-cream";
const sofaId = "starter_item_001";

const signedPower = (value, exponent) => Math.sign(value) * Math.abs(value) ** exponent;
const sourceName = (node) => node.userData.name || node.name;

function applyLivingFinishes(materials) {
  materials.get("V2 Cream · Oat furniture enamel")?.color.setHex(0xe7d7c6);
  const ceiling = materials.get("V2 · 客厅暗槽暖白反光");
  if (ceiling) ceiling.emissiveIntensity *= 0.68;
}

function fitLivingWindow(model, layout) {
  const window = layout.openings.find(opening => opening.id === "living-south-window");
  if (!window) return;
  const [start, end] = window.segment.slice().sort(([x], [nextX]) => x - nextX);
  const [startX, wallZ] = start;
  const endX = end[0];

  model.traverse(node => {
    const name = sourceName(node);
    if (name === "XHome south-window linen · sofa side") node.visible = false;
    if (name !== "V2 skirting finish" || !node.isMesh) return;

    // Move the bevelled end of the south skirting to the glazing jamb.
    const geometry = node.geometry;
    const positions = geometry.getAttribute("position");
    for (let index = 0; index < positions.count; index += 1) {
      const offsetX = positions.getX(index) - startX;
      const inset = wallZ - positions.getZ(index);
      if (offsetX >= -0.0001 && offsetX <= 0.004 && inset >= 0.086 && inset <= 0.099) {
        positions.setX(index, endX + offsetX);
      }
    }
    positions.needsUpdate = true;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  });
}

function tintedCloth(source, color) {
  const material = source.clone();
  material.color.multiply(material.color.clone().setHex(color));
  return material;
}

function pipedEdge(THREE, points, radius, material) {
  const curve = new THREE.CatmullRomCurve3(points, true, "centripetal");
  return new THREE.Mesh(new THREE.TubeGeometry(curve, points.length * 2, radius, 5, true), material);
}

function makeThrowPillow(THREE, { width, height, loft, phase }, material, thread) {
  const steps = 64;
  const rings = 22;
  const xyz = [];
  const uv = [];
  const indices = [];
  const outline = [];

  for (const side of [1, -1]) {
    const center = xyz.length / 3;
    xyz.push(0, 0, loft * side);
    uv.push(0.5, 0.5);
    for (let ring = 1; ring <= rings; ring++) {
      const r = ring / rings;
      for (let index = 0; index < steps; index++) {
        const theta = index * Math.PI * 2 / steps;
        const cos = Math.cos(theta);
        const sin = Math.sin(theta);
        const lean = (1 + sin) * 0.5;
        const x = signedPower(cos, 0.46) * r * width / 2 * (1 - 0.045 * lean)
          + 0.010 * sin * r * r;
        const seatPressure = 0.022 * Math.max(0, -sin) ** 5 * (1 - Math.abs(cos));
        const y = signedPower(sin, 0.48) * r * height / 2 + seatPressure * r ** 3;
        const seam = 0.009 * r ** 2 * (Math.sin(theta * 2 + phase) - 0.45 * sin);
        const edgePucker = Math.exp(-Math.pow((r - 0.82) / 0.12, 2));
        const gatheredCorner = Math.exp(-Math.pow((cos - 0.73) / 0.35, 2)) * (1 + sin) * 0.5;
        // Pinch the two sewn covers together at the welt. Short folds form
        // where the filled corners pull against the lower seam.
        const edgeTaper = 1 - THREE.MathUtils.smoothstep(r, 0.91, 1);
        const baseFold = Math.exp(-((r - 0.69) ** 2) / 0.046) *
          Math.max(0, -sin) * Math.sin(13 * theta + 5 * r + phase);
        const wrinkle = 0.009 * edgePucker * gatheredCorner * Math.sin(theta * 19 + r * 9 + phase)
          + 0.009 * baseFold;
        const z = seam + side * (loft * (1 - r ** 2) ** 0.81 + wrinkle * edgeTaper);
        xyz.push(x, y, z);
        uv.push(x / 0.4 + 0.5, y / 0.4 + 0.5);
        if (ring === rings && side === 1) outline.push(new THREE.Vector3(x, y, z));
      }
    }
    function face(a, b, c) {
      if (side === 1) indices.push(a, b, c);
      else indices.push(a, c, b);
    }
    for (let index = 0; index < steps; index++) {
      const next = (index + 1) % steps;
      face(center, center + index + 1, center + next + 1);
      for (let ring = 1; ring < rings; ring++) {
        const inner = center + 1 + (ring - 1) * steps;
        const outer = inner + steps;
        face(inner + index, outer + index, outer + next);
        face(inner + index, outer + next, inner + next);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const pillow = new THREE.Mesh(geometry, material);
  pillow.add(pipedEdge(THREE, outline, 0.0022, thread));
  return pillow;
}

function sewChairUpholstery(THREE, node, { xAxis, yAxis, depthAxis, thread }) {
  const geometry = node.geometry;
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const mid = geometry.boundingBox.getCenter(new THREE.Vector3());
  const half = geometry.boundingBox.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  const ray = new THREE.Raycaster();
  const along = new THREE.Vector3().setComponent(depthAxis, -1).transformDirection(node.matrixWorld);
  const knots = [];

  for (let index = 0; index < 48; index++) {
    const angle = index * Math.PI / 24;
    const origin = mid.clone()
      .setComponent(xAxis, mid.getComponent(xAxis) + 0.89 * half.getComponent(xAxis) * signedPower(Math.cos(angle), 0.55))
      .setComponent(yAxis, mid.getComponent(yAxis) + 0.88 * half.getComponent(yAxis) * signedPower(Math.sin(angle), 0.55))
      .setComponent(depthAxis, max.getComponent(depthAxis) + 0.035);
    ray.set(node.localToWorld(origin), along);
    const [hit] = ray.intersectObject(node, false);
    if (!hit) return;
    const point = node.worldToLocal(hit.point);
    if (point.getComponent(depthAxis) - min.getComponent(depthAxis) < half.getComponent(depthAxis) * 0.2) return;
    point.setComponent(depthAxis, point.getComponent(depthAxis) + 0.0009);
    knots.push(point);
  }
  const seam = pipedEdge(THREE, knots, 0.00145, thread);
  seam.name = "餐椅 · 亚麻明线";
  node.add(seam);
}

function shapeCushion(THREE, node, backrest, index) {
  const geometry = node.geometry;
  const positions = geometry.getAttribute("position");
  const normals = geometry.getAttribute("normal");
  const axis = backrest ? 2 : 1;
  geometry.computeBoundingBox();
  const center = geometry.boundingBox.getCenter(new THREE.Vector3());
  const halfWidth = (geometry.boundingBox.max.x - geometry.boundingBox.min.x) * 0.5;
  const pressure = (point) => {
    const across = (point.x - center.x) / halfWidth;
    const along = backrest ? (point.y - 0.65) / 0.19 : (point.z - 0.10) / 0.35;
    const border = Math.max(0, 1 - across ** 4) * Math.max(0, 1 - along ** 4);
    const faceWeight = backrest
      ? THREE.MathUtils.smoothstep(point.z, -0.18, -0.10)
      : THREE.MathUtils.smoothstep(point.y, 0.46, 0.49);
    // The fill compresses inside each stitched panel. Two short creases
    // fan out from its sides, fading out before the piping.
    const offCenter = (index - 2) * 0.12;
    const hollow = Math.exp(-((across - offCenter) ** 2 / 0.28 + (along + 0.14) ** 2 / 0.55));
    const fan = Math.exp(-((Math.abs(across) - 0.52 - along * 0.20) ** 2 / 0.011 + (along + 0.20) ** 2 / 0.36));
    const compression = -faceWeight * border * ((backrest ? 0.014 : 0.021) * hollow + 0.007 * fan);
    if (index !== 3) return compression;
    const x = point.x - 0.66;
    const distance = backrest ? point.y - 0.64 : point.z - 0.015;
    const face = backrest
      ? THREE.MathUtils.smoothstep(point.z, -0.14, -0.08)
      : THREE.MathUtils.smoothstep(point.y, 0.457, 0.49);
    const pocket = Math.exp(-Math.pow(x / 0.11, 2) - Math.pow(distance / 0.083, 2));
    const recovery = 0.23 * Math.exp(-Math.pow((x - 0.11) / 0.044, 2) - Math.pow(distance / 0.073, 2));
    return compression - (backrest ? 0.008 : 0.006) * face * (pocket - recovery);
  };
  const position = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const sample = new THREE.Vector3();
  const gradient = new THREE.Vector3();
  const step = 0.0005;
  for (let index = 0; index < positions.count; index++) {
    position.fromBufferAttribute(positions, index);
    const depth = pressure(position);
    if (Math.abs(depth) < 0.00004) continue;
    for (let component = 0; component < 3; component++) {
      const coordinate = position.getComponent(component);
      sample.copy(position).setComponent(component, coordinate + step);
      const high = pressure(sample);
      sample.setComponent(component, coordinate - step);
      gradient.setComponent(component, (high - pressure(sample)) / (2 * step));
    }
    normal.fromBufferAttribute(normals, index);
    normal.addScaledVector(gradient, -normal.getComponent(axis) / (1 + gradient.getComponent(axis))).normalize();
    normals.setXYZ(index, normal.x, normal.y, normal.z);
    position.setComponent(axis, position.getComponent(axis) + depth);
    positions.setXYZ(index, position.x, position.y, position.z);
  }
  positions.needsUpdate = true;
  normals.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

export async function addLivingDetails(THREE, model, configuration, layout, lights) {
  if (configuration?.profile !== profile || model.userData.livingDetails === profile) return;
  fitLivingWindow(model, layout);
  const chairs = [];
  const materials = new Map();
  let sofa;
  const panels = [];
  model.traverse((node) => {
    if (!node.isMesh || !node.material?.isMeshStandardMaterial) return;
    materials.set(node.material.name, node.material);
    const name = sourceName(node);
    if (node.userData.v2_item_id === sofaId) {
      if (/软垫 3$/.test(name)) sofa = node;
      const panel = /沙发 · (软垫|靠垫) ([123])$/.exec(name);
      if (panel) panels.push({node, backrest: panel[1] === "靠垫", index: Number(panel[2])});
    }
    if (/^V2 餐椅 /.test(name) && /sculpted linen seat$|swept linen backrest$/.test(name)) chairs.push(node);
  });
  if (!sofa || !panels.some(({ backrest, index }) => backrest && index === 3) || !chairs.length) return;

  model.updateMatrixWorld(true);
  for (const panel of panels) shapeCushion(THREE, panel.node, panel.backrest, panel.index);
  // Let the folds carry the wide highlights, with a quieter yarn sheen.
  sofa.material.sheen *= 0.73;
  sofa.material.color.multiply(new THREE.Color(0xf2eeee));
  for (const map of [sofa.material.map, sofa.material.normalMap, sofa.material.roughnessMap]) {
    if (map) map.anisotropy = 8;
  }
  const linen = tintedCloth(sofa.material, 0xf9f3e9);
  const oat = tintedCloth(sofa.material, 0xe4d9ca);
  const pillowThread = new THREE.MeshStandardMaterial({ color: 0xb8a48d, roughness: 0.94 });
  const chairThread = new THREE.MeshStandardMaterial({ color: 0xcab9a4, roughness: 0.91 });
  const pillows = [
    { width: 0.414, height: 0.398, loft: 0.078, phase: 0.4, material: oat, x: 0.65, z: -0.034, roll: -0.19 },
    { width: 0.382, height: 0.253, loft: 0.061, phase: 1.5, material: linen, x: 0.39, z: 0.080, roll: 0.09 },
  ];
  for (const [index, dimensions] of pillows.entries()) {
    const pillow = makeThrowPillow(THREE, dimensions, dimensions.material, pillowThread);
    pillow.name = `大成乐府 · 亚麻抱枕 ${index + 1}`;
    pillow.position.set(dimensions.x, 0.471 + dimensions.height / 2, dimensions.z);
    pillow.rotation.set(-0.32, -0.10 + index * 0.19, dimensions.roll);
    sofa.add(pillow);
  }
  for (const fabric of new Set(chairs.map(chair => chair.material))) {
    fabric.color.multiply(new THREE.Color(0xe9decd));
    fabric.normalScale.multiplyScalar(.78);
  }
  for (const chair of chairs) {
    const seat = /sculpted linen seat$/.test(sourceName(chair));
    sewChairUpholstery(THREE, chair, { xAxis: 0, yAxis: seat ? 2 : 1, depthAxis: seat ? 1 : 2, thread: chairThread });
  }
  model.userData.livingDetails = profile;
  applyLivingFinishes(materials);
  await fitCreamLivingRooms(THREE, model, layout, materials.get("V2 Cream · Honed ivory limestone"), lights);
  fitCityEnvironment(THREE, model);
  await applyBedroomFinishes(THREE, model, layout);
  await addWholeHomeFurnishings(THREE, model, layout, lights);
  await finishJoinery(THREE, model);
}
