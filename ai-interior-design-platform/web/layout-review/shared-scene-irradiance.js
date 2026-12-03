import * as THREE from "./vendor/three.module.min.js";
import { containsPoint, getLayoutBounds } from "./scene.js";
import { RectAreaLightUniformsLib } from "./vendor/addons/lights/RectAreaLightUniformsLib.js";
import { buildRoomBounce, skySegments } from "./shared-scene-daylight-bounce.js?v=single-cotton";

const schema = "shared-interior-irradiance/v1";
const bandCount = 9;
const portalReach = 1.05;
const worldPosition = `
  vec4 sharedProbePosition = vec4(transformed, 1.0);
  #ifdef USE_BATCHING
    sharedProbePosition = batchingMatrix * sharedProbePosition;
  #endif
  #ifdef USE_INSTANCING
    sharedProbePosition = instanceMatrix * sharedProbePosition;
  #endif
  vSharedProbePosition = (modelMatrix * sharedProbePosition).xyz;
`;
const lightingShader = `
  varying vec3 vSharedProbePosition;
  uniform sampler2D sharedProbeField;
  uniform sampler2D sharedRoomField;
  uniform vec4 sharedProbeBounds;
  uniform vec2 sharedProbeSize;
  uniform float sharedFieldBands;
  vec3 readSharedProbeBand(vec2 cell, float band) {
    return texture2D(sharedProbeField, vec2(
      (cell.x + 0.5) / sharedProbeSize.x,
      (cell.y + 0.5 + band * sharedProbeSize.y) / (sharedFieldBands * sharedProbeSize.y)
    )).rgb;
  }
  vec2 sharedProbeCell(vec2 position) {
    vec2 normalized = clamp((position - sharedProbeBounds.xy) * sharedProbeBounds.zw, vec2(0.0), vec2(1.0));
    return normalized * (sharedProbeSize - 1.0);
  }
  float getSharedProbeRoom(vec2 worldPosition) {
    return texture2D(sharedRoomField, (sharedProbeCell(worldPosition) + 0.5) / sharedProbeSize).r;
  }
  float measuredBounceFloor(vec3 dcBand) {
    // Keep extremely dark planar faces readable using only the local measured
    // near-isotropic component. The limit cannot brighten a daylight wash.
    return clamp(dot(dcBand, vec3(0.2126, 0.7152, 0.0722)) * (0.886227 * 0.26), 0.0, 0.38);
  }
  vec3 getSharedProbeIrradiance(vec3 normal) {
    vec2 cell = sharedProbeCell(vSharedProbePosition.xz);
    vec3 dc = readSharedProbeBand(cell, 0.0);
    vec3 n = inverseTransformDirection(normal, viewMatrix);
    vec3 result = dc * 0.886227;
    result += readSharedProbeBand(cell, 1.0) * (1.023328 * n.y);
    result += readSharedProbeBand(cell, 2.0) * (1.023328 * n.z);
    result += readSharedProbeBand(cell, 3.0) * (1.023328 * n.x);
    result += readSharedProbeBand(cell, 4.0) * (0.858086 * n.x * n.y);
    result += readSharedProbeBand(cell, 5.0) * (0.858086 * n.y * n.z);
    result += readSharedProbeBand(cell, 6.0) * (0.743125 * n.z * n.z - 0.247708);
    result += readSharedProbeBand(cell, 7.0) * (0.858086 * n.x * n.z);
    result += readSharedProbeBand(cell, 8.0) * (0.429043 * (n.x * n.x - n.y * n.y));
    return max(result, vec3(measuredBounceFloor(dc)));
  }
`;

const roomBounceShader = `
  vec3 readRoomBounceLayer(vec2 cell, vec3 n, float band) {
    return readSharedProbeBand(cell, band) + n.x * readSharedProbeBand(cell, band + 1.0) +
      n.y * readSharedProbeBand(cell, band + 2.0) + n.z * readSharedProbeBand(cell, band + 3.0);
  }
  vec3 readRoomBounce(vec2 side, vec3 n) {
    vec2 cell = sharedProbeCell(side);
    float t = clamp((vSharedProbePosition.y - 0.65) / 1.4, 0.0, 1.0);
    return max(vec3(0.0), mix(readRoomBounceLayer(cell, n, 9.0), readRoomBounceLayer(cell, n, 13.0), t));
  }
`;

function validVector(vector) {
  return Array.isArray(vector) && vector.length === 3 &&
    vector.every((value) => Number.isFinite(value) && Math.abs(value) <= 1000);
}

function squaredDistance(x, z, [otherX, , otherZ]) {
  return (x - otherX) ** 2 + (z - otherZ) ** 2;
}

function segmentDistance(x, z, [[x0, z0], [x1, z1]]) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const length = dx * dx + dz * dz;
  const fraction = length ? THREE.MathUtils.clamp(((x - x0) * dx + (z - z0) * dz) / length, 0, 1) : 0;
  return Math.hypot(x - x0 - fraction * dx, z - z0 - fraction * dz);
}

function probeWeights(x, z, candidates, gain) {
  const weights = candidates.map((probe) => 1 / (0.36 + squaredDistance(x, z, probe.position)));
  const total = weights.reduce((sum, value) => sum + value, 0);
  return candidates.map((probe, index) => [probe, gain * weights[index] / total]);
}

function lightingField(scene, probes, openRoomIds, relitRooms, cream, ceilingLights) {
  const { minX, minZ, maxX, maxZ } = getLayoutBounds(scene);
  const spanX = Math.max(maxX - minX, 0.1);
  const spanZ = Math.max(maxZ - minZ, 0.1);
  const width = THREE.MathUtils.clamp(Math.ceil(spanX / 0.18) + 1, 2, 96);
  const height = THREE.MathUtils.clamp(Math.ceil(spanZ / 0.18) + 1, 2, 96);
  const rooms = new Uint8Array(width * height * 2);
  const roomNumbers = new Map(scene.rooms.map(({ id }, index) => [id, index + 1]));
  const byRoom = new Map();
  for (const probe of probes) {
    const list = byRoom.get(probe.roomId) ?? [];
    list.push(probe);
    byRoom.set(probe.roomId, list);
  }
  // A labelled dining area and its adjoining living area share one air volume.
  // Interpolate their probes together and let direct fixture light cross the open edge.
  const openRooms = new Set(openRoomIds);
  const sharedProbes = probes.filter((probe) => openRooms.has(probe.roomId));
  if (sharedProbes.length) {
    const sharedNumber = roomNumbers.get(sharedProbes[0].roomId);
    for (const id of openRooms) {
      if (!roomNumbers.has(id)) continue;
      byRoom.set(id, sharedProbes);
      roomNumbers.set(id, sharedNumber);
    }
  }
  const sky = cream ? skyOpenings(scene, probes, roomNumbers, openRoomIds) : [];
  const bounceFields = new Map();
  for (const room of scene.rooms) {
    const panes = sky.filter(pane => pane.roomId === room.id);
    const borrowed = panes.some(pane => pane.borrowed);
    if (!borrowed && !panes.some(pane => pane.corner)) continue;
    const bounce = buildRoomBounce(scene, room, panes, borrowed ? ceilingLights?.get(room.id) : null);
    if (bounce) bounceFields.set(room.id, bounce);
  }
  const fieldBands = bandCount + (bounceFields.size ? 8 : 0);
  const data = new Uint16Array(width * height * fieldBands * 4);
  const passages = scene.openings.filter(({ kind, roomIds }) =>
    kind !== "window" && roomIds.length === 2 && roomIds.every((id) => byRoom.has(id)));
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const x = minX + spanX * i / (width - 1);
      const z = minZ + spanZ * j / (height - 1);
      const room = scene.rooms.find(({ polygon }) => containsPoint([x, z], polygon));
      const maskIndex = (j * width + i) * 2;
      rooms[maskIndex] = roomNumbers.get(room?.id) ?? 0;
      // Separate daylight-led bedrooms from the fully lit wet rooms.
      if (relitRooms.has(room?.id)) rooms[maskIndex + 1] = room.id.endsWith("-bath") ? 254 : 128;
      const bounce = bounceFields.get(room?.id);
      if (bounce) {
        // The low bit marks rooms with a reconstructed diffuse daylight field.
        rooms[maskIndex + 1] |= 1;
        for (const [layer, y] of [0.65, 2.05].entries()) {
          const coefficients = bounce(x, y, z);
          for (let band = 0; band < 4; band++) {
            const offset = (width * (height * (bandCount + layer * 4 + band) + j) + i) * 4;
            for (let c = 0; c < 3; c++) data[offset + c] = THREE.DataUtils.toHalfFloat(coefficients[band * 3 + c]);
          }
        }
      }
      const primary = byRoom.get(room?.id) ?? [];
      let selected = primary;
      let secondary = [];
      let portalBlend = 0;
      if (primary.length) {
        for (const passage of passages) {
          if (!passage.roomIds.includes(room.id) || passage.roomIds.every((id) => openRooms.has(id))) continue;
          const distance = segmentDistance(x, z, passage.segment);
          const blend = 0.5 * (Math.max(0, 1 - distance / portalReach)) ** 2;
          if (blend <= portalBlend) continue;
          portalBlend = blend;
          secondary = byRoom.get(passage.roomIds.find((id) => id !== room.id));
        }
      } else {
        const nearest = probes.reduce((first, next) =>
          squaredDistance(x, z, first.position) <= squaredDistance(x, z, next.position) ? first : next);
        selected = [nearest];
      }
      // Unprobed areas get a reduced nearest sample. Crossing an actual portal blends
      // its two room profiles, while closed wall boundaries keep the room-local field.
      const fallbackGain = primary.length ? 1 : 0.40;
      const weighted = [
        ...probeWeights(x, z, selected, fallbackGain * (1 - portalBlend)),
        ...probeWeights(x, z, secondary, portalBlend),
      ];
      for (let band = 0; band < bandCount; band++) {
        const offset = (width * (height * band + j) + i) * 4;
        for (let channel = 0; channel < 3; channel++) {
          const coefficient = weighted.reduce((sum, [probe, weight]) => sum + probe.coefficients[band][channel] * weight, 0);
          data[offset + channel] = THREE.DataUtils.toHalfFloat(coefficient);
        }
      }
    }
  }
  const texture = new THREE.DataTexture(data, width, height * fieldBands, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const roomTexture = new THREE.DataTexture(rooms, width, height, THREE.RGFormat, THREE.UnsignedByteType);
  roomTexture.minFilter = THREE.NearestFilter;
  roomTexture.magFilter = THREE.NearestFilter;
  roomTexture.needsUpdate = true;
  return {
    texture,
    roomTexture,
    sky, fieldBands,
    hasRoomBounce: bounceFields.size > 0,
    bounds: new THREE.Vector4(minX, minZ, 1 / spanX, 1 / spanZ),
    size: new THREE.Vector2(width, height),
  };
}

// Supply the light emitted by the authored bedroom lanterns. In the small wet
// rooms the corresponding luminaire is a flush opal disk under the ceiling.
function roomFixtures(model, scene, relitRooms) {
  const group = new THREE.Group();
  group.name = "卧室与卫生间 · 漫射顶灯";
  const originals = new Map();
  const ceilings = new Map();
  const lights = new Map();
  model.updateMatrixWorld(true);
  model.traverse(node => {
    const name = node.userData.name || node.name;
    if (name.endsWith(" ceiling")) ceilings.set(name, node);
  });
  for (const room of scene.rooms.filter(r => relitRooms.has(r.id))) {
    const lantern = model.getObjectByName(room.name + " · 奶白布罩吸顶灯");
    const ceiling = ceilings.get(room.name + " ceiling");
    if (!lantern && !ceiling) continue;
    const wet = room.id.endsWith("-bath");
    const bounds = new THREE.Box3().setFromObject(lantern || ceiling);
    const center = bounds.getCenter(new THREE.Vector3());
    const radius = wet ? 0.185 : 0.22;
    center.y = bounds.min.y - 0.018;
    if (!lantern) {
      const surface = new THREE.MeshStandardMaterial({
        color: 0xfbf7f0, roughness: 0.53, emissive: 0xfff5e7, emissiveIntensity: 2.4,
      });
      const diffuser = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius - 0.006, 0.029, 48), surface);
      diffuser.position.copy(center);
      group.add(diffuser);
    } else {
      lantern.traverse(node => {
        if (!node.isMesh || !node.material?.emissiveIntensity || node.material.emissive.getHex() === 0) return;
        // The other bedrooms share this material but have their own exposure.
        originals.set(node, node.material);
        node.material = node.material.clone();
        node.material.emissiveIntensity = 2.4;
      });
    }
    const side = radius * Math.sqrt(Math.PI);
    const light = new THREE.RectAreaLight(0xfff1de, wet ? 46 : room.id === "child" ? 38 : 32, side, side);
    light.position.copy(center);
    light.position.y -= 0.02;
    light.rotation.x = -Math.PI / 2;
    group.add(light);
    lights.set(room.id, light);
  }
  if (!group.children.length) return null;
  if (!THREE.UniformsLib.LTC_FLOAT_1) RectAreaLightUniformsLib.init();
  model.attach(group);
  return {
    lights,
    dispose() {
      group.removeFromParent();
      for (const node of group.children) {
        node.geometry?.dispose();
        node.material?.dispose();
      }
      for (const [node, original] of originals) {
        node.material.dispose();
        node.material = original;
      }
    },
  };
}

// Under overcast sky the opening itself is a broad emitter. A single room
// probe cannot reproduce the falloff from a bright window to a deep bed nook.
// Use the open living space as a daylight reference, and fill only the deficit
// of a dimmer room. Existing sun, fixtures and baked bounce keep their exposure.
function skyOpenings(scene, probes, roomNumbers, openRoomIds) {
  const open = new Set(openRoomIds);
  const levels = new Map();
  for (const probe of probes) {
    const [r, g, b] = probe.coefficients[0];
    const samples = levels.get(probe.roomId) || [];
    samples.push(0.886227 * (0.2126 * r + 0.7152 * g + 0.0722 * b));
    levels.set(probe.roomId, samples);
  }
  const openLevels = [...open].flatMap(id => levels.get(id) || []);
  if (!openLevels.length) return [];
  const mean = samples => samples.reduce((sum, x) => sum + x, 0) / samples.length;
  const daylight = mean(openLevels);
  const result = [];
  for (const aperture of scene.openings) {
    // The child's only daylight comes through the open slider into the
    // glazed laundry. Its jambs limit the solid angle reaching the bed.
    const laundryDoor = aperture.id === "child-laundry-door" && aperture.roomIds.includes("child")
      && aperture.roomIds.includes("laundry") && levels.has("laundry");
    if (!laundryDoor && (aperture.kind !== "window" || aperture.roomIds.length !== 1)) continue;
    const room = laundryDoor ? "child" : aperture.roomIds[0];
    if (open.has(room) || !roomNumbers.has(room)) continue;
    const sourceLevel = laundryDoor ? mean(levels.get("laundry")) : daylight;
    const deficit = Math.max(0, sourceLevel - mean(levels.get(room) || [0]));
    if (deficit < 0.05) continue;
    const corner = Boolean(aperture.curve);
    // The room-centre probe is well behind the corner glazing. Restore the
    // bright broad sky visible around the return without altering the sun or
    // windows in other rooms. Intensity was matched against the design view.
    const radiance = deficit * Math.PI * (corner ? 3.05 : 1.0);
    const segments = skySegments(aperture);
    for (const [index, [[x0, z0], [x1, z1]]] of segments.entries()) {
      // The return faces a different sector of the sky. Fit that sector's
      // radiance separately: it occupies a large angle at the window-side
      // headwall and a very small angle at the wardrobe and the far wall.
      const curvedPane = corner && index < segments.length - 1;
      const paneRadiance = radiance * (curvedPane ? 2.65 : 1.0);
      result.push({
        edge: new THREE.Vector4(x0, z0, x1, z1), corner, borrowed: laundryDoor, roomId: room,
        sky: new THREE.Vector4(aperture.sillM, aperture.sillM + aperture.heightM, roomNumbers.get(room), paneRadiance),
      });
    }
  }
  return result;
}

const skyOpeningShader = `
  uniform vec4 sharedSkyEdges[SHARED_SKY_COUNT];
  uniform vec4 sharedSkyData[SHARED_SKY_COUNT];
  vec3 getWindowSkylight(vec3 viewNormal, out float apertureCoverage) {
    vec3 p = vSharedProbePosition;
    vec3 n = inverseTransformDirection(viewNormal, viewMatrix);
    // A wall lies on the room-mask boundary. Select the side that is actually
    // receiving light while evaluating the window at the surface position.
    float room = floor(255.0 * getSharedProbeRoom(p.xz + 0.10 * n.xz) + 0.5);
    float amount = 0.0;
    apertureCoverage = 0.0;
    for (int i = 0; i < SHARED_SKY_COUNT; ++i) {
      vec4 sky = sharedSkyData[i];
      if (sky.z != room) continue;
      vec4 edge = sharedSkyEdges[i];
      vec3 a = vec3(edge.x, sky.x, edge.y) - p;
      vec3 b = vec3(edge.z, sky.x, edge.w) - p;
      vec3 up = vec3(0., sky.y - sky.x, 0.);
      // At the reveal the projected area tends to zero edge-on.
      if (abs(a.x * b.z - a.z * b.x) < 0.00001) continue;
      vec3 c = normalize(b + up), d = normalize(a + up);
      a = normalize(a); b = normalize(b);
      vec3 form = LTC_EdgeVectorFormFactor(a,b) + LTC_EdgeVectorFormFactor(b,c) +
                  LTC_EdgeVectorFormFactor(c,d) + LTC_EdgeVectorFormFactor(d,a);
      if (dot(form, a) < 0.) form = -form;
      float len = length(form);
      apertureCoverage += len;
      float paneIrradiance = sky.w * max((len * len + dot(n, form)) / (len + 1.), 0.);
      #ifdef CLOTH_WINDOW_VISIBILITY
        paneIrradiance *= clothWindowTransmission(form / max(len, 0.000001));
      #endif
      amount += paneIrradiance;
    }
    return amount * vec3(0.91, 0.97, 1.0);
  }
`;

function attachLinearEmitters(model, lights) {
  if (!Array.isArray(lights) || !lights.length || lights.length > 24) return null;
  const fixtures = new THREE.Group();
  fixtures.name = "来自共用场景的灯带";
  for (const entry of lights) {
    if (!entry || !validVector(entry.position) || !validVector(entry.color) ||
        !Array.isArray(entry.orientation) || entry.orientation.length !== 4 ||
        !entry.orientation.every((value) => Number.isFinite(value) && Math.abs(value) <= 1.001) ||
        !Array.isArray(entry.dimensions) || entry.dimensions.length !== 2 ||
        !entry.dimensions.every((value) => Number.isFinite(value) && value > 0 && value <= 25) ||
        !Number.isFinite(entry.radiance) || entry.radiance <= 0 || entry.radiance > 500) continue;
    const color = new THREE.Color().setRGB(...entry.color, THREE.LinearSRGBColorSpace);
    const strip = new THREE.RectAreaLight(color, entry.radiance, ...entry.dimensions);
    strip.position.fromArray(entry.position);
    strip.quaternion.fromArray(entry.orientation).normalize();
    fixtures.add(strip);
  }
  if (!fixtures.children.length) return null;
  if (!THREE.UniformsLib.LTC_FLOAT_1) RectAreaLightUniformsLib.init();
  model.attach(fixtures);
  return fixtures;
}

function wallIrradianceField(model, input, liveRooms) {
  if (input?.encoding !== "rgb16f-linear-base64" || !Number.isInteger(input.size) ||
      input.size < 256 || input.size > 1024 || typeof input.pixels !== "string" ||
      !Array.isArray(input.receivers) || !input.receivers.length || input.receivers.length > 384 ||
      input.pixels.length !== 8 * input.size * input.size) return null;
  const byObject = new Map();
  for (const patch of input.receivers) {
    if (liveRooms.has(patch?.roomId)) continue;
    if (typeof patch?.object !== "string" || ![patch.origin, patch.normal, patch.across, patch.vertical].every(validVector) ||
        !Array.isArray(patch.rect) || patch.rect.length !== 4 ||
        !patch.rect.every((value) => Number.isFinite(value) && value >= 0 && value <= 1)) return null;
    const charts = byObject.get(patch.object) ?? [];
    charts.push({
      roomId: patch.roomId,
      origin: new THREE.Vector3(...patch.origin),
      normal: new THREE.Vector3(...patch.normal),
      across: new THREE.Vector3(...patch.across),
      vertical: new THREE.Vector3(...patch.vertical),
      rect: patch.rect,
    });
    byObject.set(patch.object, charts);
  }
  let bytes;
  try { bytes = atob(input.pixels); } catch { return null; }
  const data = new Uint16Array(input.size * input.size * 4);
  for (let pixel = 0; pixel < input.size * input.size; pixel++) {
    const src = pixel * 6;
    for (let channel = 0; channel < 3; channel++) {
      const offset = src + channel * 2;
      data[pixel * 4 + channel] = bytes.charCodeAt(offset) | (bytes.charCodeAt(offset + 1) << 8);
    }
  }
  const texture = new THREE.DataTexture(data, input.size, input.size, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const objects = new Map();
  const copies = new Map();
  const points = Array.from({ length: 3 }, () => new THREE.Vector3());
  const normals = Array.from({ length: 3 }, () => new THREE.Vector3());
  const coordinates = Array.from({ length: 3 }, () => new THREE.Vector2());
  const difference = new THREE.Vector3();
  model.updateWorldMatrix(true, true);
  model.traverse((object) => {
    if (!object.isMesh) return;
    const charts = byObject.get(object.userData.name || object.name);
    if (!charts || !object.geometry.hasAttribute("position") || !object.geometry.hasAttribute("normal")) return;
    const geometry = object.geometry;
    const triangles = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    const positions = triangles.getAttribute("position");
    const directions = triangles.getAttribute("normal");
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(object.matrixWorld);
    const values = new Float32Array(positions.count * 3);
    let matched = 0;
    // A triangle must sample one chart. Shared vertices can belong to adjacent
    // charts, where interpolating their UVs would cross unrelated atlas regions.
    for (let index = 0; index < positions.count; index += 3) {
      for (let corner = 0; corner < 3; corner++) {
        points[corner].fromBufferAttribute(positions, index + corner).applyMatrix4(object.matrixWorld);
        normals[corner].fromBufferAttribute(directions, index + corner).applyNormalMatrix(normalMatrix);
      }
      for (const chart of charts) {
        if (object.userData.liveWallLightingRoom === chart.roomId) continue;
        const fits = points.every((point, corner) => {
          difference.subVectors(point, chart.origin);
          if (normals[corner].dot(chart.normal) < 0.94 || Math.abs(difference.dot(chart.normal)) > 0.008) return false;
          const u = difference.dot(chart.across);
          const v = difference.dot(chart.vertical);
          coordinates[corner].set(u, v);
          return u >= -0.01 && u <= 1.01 && v >= -0.01 && v <= 1.01;
        });
        if (!fits) continue;
        const [x, y, w, h] = chart.rect;
        for (let corner = 0; corner < 3; corner++) {
          const uv = coordinates[corner];
          const offset = (index + corner) * 3;
          values[offset] = x + w * THREE.MathUtils.clamp(uv.x, 0, 1);
          values[offset + 1] = y + h * THREE.MathUtils.clamp(uv.y, 0, 1);
          values[offset + 2] = 1;
        }
        matched++;
        break;
      }
    }
    if (!matched) {
      triangles.dispose();
      return;
    }
    const material = object.material;
    const cloneMaterial = (original) => {
      if (!original.isMeshStandardMaterial) return original;
      if (!copies.has(original)) copies.set(original, original.clone());
      return copies.get(original);
    };
    const baked = Array.isArray(material) ? material.map(cloneMaterial) : cloneMaterial(material);
    objects.set(object, { geometry, material });
    object.geometry = triangles;
    object.geometry.setAttribute("sharedWallAtlas", new THREE.BufferAttribute(values, 3));
    object.material = baked;
  });
  if (!objects.size) {
    texture.dispose();
    return null;
  }
  return {
    texture,
    materials: new Set(copies.values()),
    dispose() {
      texture.dispose();
      for (const [object, original] of objects) {
        object.geometry.dispose();
        object.geometry = original.geometry;
        object.material = original.material;
      }
      for (const material of copies.values()) material.dispose();
    },
  };
}

function applyWallShader(shader, texture, neutralPaint) {
  shader.uniforms.sharedWallTexture = { value: texture };
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nattribute vec3 sharedWallAtlas;\nvarying vec3 vSharedWallAtlas;")
    .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvSharedWallAtlas = sharedWallAtlas;");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vSharedWallAtlas;\nuniform sampler2D sharedWallTexture;")
    .replace("#include <lights_fragment_maps>", `
      #if defined(RE_IndirectDiffuse)
        // The Cycles map carries both direct and indirect diffuse. Keep live
        // mirrors and specular highlights, and avoid counting diffuse twice.
        // These charts predate the installed lanterns. Keep their recesses and
        // gradients but let live fixtures reach the plaster and tile.
        float bakedWeight = smoothstep(0.82, 0.995, vSharedWallAtlas.z) *
          (1.0 - 0.82 * sharedRelit + 0.14 * sharedDaylightBedroom);
        // These charts predate the headboard, prints and bedside dressing.
        // Retain their architectural bounce; let current geometry cast live
        // sun shadows on the lit side of the bedroom wall and reveals.
        if (sharedCornerRoom) bakedWeight *= 0.82;
        if (bakedWeight > 0.0) {
          vec3 baked = texture2D(sharedWallTexture, vSharedWallAtlas.xy).rgb;
          float floor = measuredBounceFloor(readSharedProbeBand(sharedProbeCell(vSharedProbePosition.xz), 0.0));
          baked = max(baked, vec3(floor));
          ${neutralPaint ? "baked = balancePaintIrradiance(baked);" : ""}
          irradiance = mix(irradiance, baked + sharedWindowFill + sharedRoomBounce, bakedWeight);
          reflectedLight.directDiffuse *= 1.0 - bakedWeight;
        }
      #endif
      #include <lights_fragment_maps>
    `);
}

// RectAreaLight is unshadowed in Three. Limit authored interior fixtures to their
// own room, leaving cross-opening fill to the Cycles-measured shared probe field.
const roomScopedLights = THREE.ShaderChunk.lights_fragment_begin.replace(
  /(RE_Direct_RectArea\( rectAreaLight,[^;]+;)/,
  `{
    vec3 sharedAreaWorld = (vec4(rectAreaLight.position, 0.0) * viewMatrix).xyz + cameraPosition;
    float sharedSourceRoom = getSharedProbeRoom(sharedAreaWorld.xz);
    float sharedReceiverRoom = getSharedProbeRoom(vSharedProbePosition.xz);
    if (sharedSourceRoom > 0.0 && abs(sharedSourceRoom - sharedReceiverRoom) < 0.001) {
      #ifdef FLOOR_SOURCE_VISIBILITY
        if (distance(sharedAreaWorld, floorLampCenter) < 0.01) rectAreaLight.color *= floorVisibility.y;
      #endif
      $1
    }
  }`,
);

export function attachSharedSceneIrradiance(model, scene, input, openRoomIds = []) {
  const probes = input?.probes;
  const roomIds = new Set(scene.rooms.map(({ id }) => id));
  if (input?.schema !== schema || !Array.isArray(probes) || !probes.length || probes.length > 64 ||
      !probes.every((probe) => probe && roomIds.has(probe.roomId) && validVector(probe.position) &&
      Array.isArray(probe.coefficients) && probe.coefficients.length === bandCount &&
      probe.coefficients.every(validVector))) return null;

  const cream = model.userData.livingDetails === "jindi-v2-cream";
  const relitRooms = new Set(cream ? ["guest", "flex", "public-bath", "master-bath"] : []);
  const liveRooms = new Set();
  if (cream && scene.openings.some(opening => opening.id === "child-laundry-door")) {
    // The new lintel and wall piers share the same paint and plane. The former
    // separate Cycles charts left a vertical edge between otherwise flush faces.
    liveRooms.add("child");
    relitRooms.add("child");
  }
  const lamps = cream ? roomFixtures(model, scene, relitRooms) : null;
  const laundryDoor = scene.openings.find(opening => opening.id === "child-laundry-door");
  const laundryWindow = scene.openings.find(opening => opening.kind === "window" && opening.roomIds.includes("laundry"));
  const openingArea = opening => {
    const [[x0, z0], [x1, z1]] = opening.segment;
    return Math.hypot(x1 - x0, z1 - z0) * opening.heightM;
  };
  // Child probes predate the laundry partition. Scale the old open-bay
  // ambient by the remaining aperture; the directional term uses that doorway.
  const childAmbient = laundryDoor && laundryWindow
    ? Math.min(1, openingArea(laundryDoor) / Math.max(.01, openingArea(laundryWindow))) : 1;
  const roomProbes = probes.map(probe => {
    if (!liveRooms.has(probe.roomId)) return probe;
    // Preserve measured directional contrast while removing the cast from the old yellow interiors.
    return { ...probe, coefficients: probe.coefficients.map(([r, g, b]) => {
      const level = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      return [r, g, b].map(channel => childAmbient * THREE.MathUtils.lerp(channel, level, 0.73));
    }) };
  });
  const field = lightingField(scene, roomProbes, openRoomIds, relitRooms, cream, lamps?.lights);
  const sky = field.sky;
  const borrowedAperture = sky.find(pane => pane.borrowed);
  const ceilingLight = lamps?.lights.get(borrowedAperture?.roomId);
  // The current kitchen runs and hood replaced the cupboards in the bake.
  // Filter by the receiving face's room, including legacy walls with no wall ID.
  const liveWallRooms = new Set(liveRooms);
  if (model.userData.kitchenRefitted) liveWallRooms.add("kitchen");
  const wallField = wallIrradianceField(model, input.wallIrradiance, liveWallRooms);
  const materials = new Map();
  const scoped = Array.isArray(input.roomEmitters) && input.roomEmitters.length > 0;
  const windowHead = Math.max(0, ...scene.openings.filter(opening => opening.kind === "window")
    .map(opening => opening.sillM + opening.heightM));
  // The shadow filter can sample across the roof edge. Downward sun cannot
  // reach an interior wall above the highest window head in this apartment.
  const interiorWallLights = roomScopedLights.replace("getDirectionalLightInfo( directionalLight, directLight );",
    `getDirectionalLightInfo( directionalLight, directLight );
     if (inverseTransformDirection(directionalLight.direction, viewMatrix).y > 0.0) {
       directLight.color *= 1.0 - smoothstep(${windowHead.toFixed(3)}, ${(windowHead + .02).toFixed(3)}, vSharedProbePosition.y);
     }`);
  model.traverse((object) => {
    if (!object.isMesh) return;
    for (const material of [].concat(object.material || [])) {
      if (!material.isMeshStandardMaterial || materials.has(material)) continue;
      const previous = material.onBeforeCompile;
      const cacheKey = material.customProgramCacheKey();
      const hasWallMap = !material.userData.continuousPaint && wallField?.materials.has(material);
      const constrainDirectSun = scoped && windowHead > 0 && material.userData.interiorWallPaint;
      const sourceVisibility = Boolean(material.userData.floorOcclusion && ceilingLight);
      const offset = material.userData.probeSampleOffset;
      const neutralPaint = Boolean(material.userData.neutralPaint);
      const paintFill = material.userData.paintFill ?? 0;
      const paintFillGLSL = [].concat(paintFill).map(value => value.toFixed(3)).join(", ");
      const previousCache = material.customProgramCacheKey;
      materials.set(material, { previous, previousCache });
      material.customProgramCacheKey = () => `${cacheKey}:shared-irradiance-v2:${Number(Boolean(hasWallMap))}:${Number(scoped)}:${Boolean(offset)}:${sky.length}:${field.hasRoomBounce}:${sourceVisibility}:${neutralPaint}:${paintFill}:${constrainDirectSun ? windowHead : 0}`;
      material.onBeforeCompile = (shader, renderer) => {
        previous.call(material, shader, renderer);
        if (neutralPaint) {
          // Keep the measured luminance and shadows of the old bake while easing its amber cast.
          shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>
            vec3 balancePaintIrradiance(vec3 light) {
              float luminance = dot(light, vec3(0.2126, 0.7152, 0.0722));
              return mix(light, vec3(luminance), 0.62) + vec3(${paintFillGLSL});
            }`);
        }
        shader.uniforms.sharedProbeField = { value: field.texture };
        shader.uniforms.sharedRoomField = { value: field.roomTexture };
        shader.uniforms.sharedProbeBounds = { value: field.bounds };
        shader.uniforms.sharedProbeSize = { value: field.size };
        shader.uniforms.sharedFieldBands = { value: field.fieldBands };
        if (sky.length) {
          shader.uniforms.sharedSkyEdges = {value: sky.map(window => window.edge)};
          shader.uniforms.sharedSkyData = {value: sky.map(window => window.sky)};
          shader.fragmentShader = shader.fragmentShader.replace("#include <lights_physical_pars_fragment>",
            `#include <lights_physical_pars_fragment>\n#define SHARED_SKY_COUNT ${sky.length}\n${skyOpeningShader}`);
        }
        if (sourceVisibility) {
          shader.uniforms.floorLampCenter = { value: ceilingLight.position };
          shader.fragmentShader = shader.fragmentShader.replace("#include <common>",
            "#include <common>\n#define FLOOR_SOURCE_VISIBILITY\nuniform vec3 floorLampCenter;");
        }
        if (offset) shader.uniforms.sharedProbeOffset = { value: new THREE.Vector2(...offset) };
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", `#include <common>\nvarying vec3 vSharedProbePosition;
            ${offset ? "uniform vec2 sharedProbeOffset;" : ""}`)
          .replace("#include <worldpos_vertex>", `#include <worldpos_vertex>\n${worldPosition}
            ${offset ? "vSharedProbePosition.xz += sharedProbeOffset;" : ""}`);
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", `#include <common>\n${lightingShader}\n${field.hasRoomBounce ? roomBounceShader : ""}`)
          .replace("#include <lights_fragment_begin>", `
            #ifdef FLOOR_SOURCE_VISIBILITY
              vec2 floorUV = (vPavingMeters - floorExtent.xy) / (floorExtent.zw - floorExtent.xy);
              vec2 floorVisibility = 1.0 - texture2D(floorOcclusion, floorUV).gb;
            #endif
            ${constrainDirectSun ? interiorWallLights : scoped ? roomScopedLights : "#include <lights_fragment_begin>"}
            #if defined(RE_IndirectDiffuse)
              float sharedApertureCoverage = 0.0;
              vec3 sharedWindowFill = ${sky.length ? "getWindowSkylight(geometryNormal, sharedApertureCoverage)" : "vec3(0.0)"};
              vec3 sharedNormal = inverseTransformDirection(geometryNormal, viewMatrix);
              vec2 sharedSide = vSharedProbePosition.xz + 0.12 * sharedNormal.xz;
              float sharedLightingZone = texture2D(sharedRoomField, (sharedProbeCell(sharedSide) + 0.5) / sharedProbeSize).g;
              bool sharedBounceRoom = ${field.hasRoomBounce
                ? "mod(floor(255.0 * sharedLightingZone + 0.5), 2.0) > 0.5" : "false"};
              bool sharedCornerRoom = sharedBounceRoom && sharedLightingZone < 0.25;
              float sharedRelit = step(0.25, sharedLightingZone);
              float sharedDaylightBedroom = sharedRelit * (1.0 - step(0.75, sharedLightingZone));
              // The old Cycles field contains no bounce from these new opal
              // fixtures. Use a diffuse room fill in addition to the local
              // directional aperture term, including on the window wall.
              float sharedCeilingBounce = mix(1.0, 1.32, clamp(vSharedProbePosition.y / 2.8, 0., 1.));
              vec3 sharedRoomBounce = sharedRelit * sharedCeilingBounce * vec3(1.42, 1.35, 1.24);
              if (sharedDaylightBedroom > 0.0) {
                // The window subtends less sky deeper in the bedroom. Leave a
                // low diffuse floor there so the finite ceiling emitter can
                // shape the pillows and the window can model the duvet folds.
                float daylightBounce = 0.30 + 0.53 * smoothstep(0.0, 0.52, sharedApertureCoverage);
                sharedRoomBounce = daylightBounce * vec3(1.0, 0.97, 0.91);
                sharedWindowFill *= 1.50;
              }
              ${field.hasRoomBounce ? `if (sharedCornerRoom) {
                // The interior probe already saw diffuse sky at its capture point.
                // Keep the full aperture correction near the glass, where the
                // visible solid angle grows well beyond the room-centre sample.
                float nearGlass = smoothstep(0.45, 1.15, sharedApertureCoverage);
                sharedWindowFill *= mix(0.54, 1.32, nearGlass) * vec3(1.0, 0.975, 0.935);
                // The measured probe contains interreflection as well. Add the
                // missing part of the computed bounce, preserving sunlit edges.
              }
              if (sharedBounceRoom) {
                float bounceWeight = sharedCornerRoom ? 0.58 : 1.0;
                sharedRoomBounce += bounceWeight * readRoomBounce(sharedSide, sharedNormal);
              }` : ""}
              #ifdef FLOOR_SOURCE_VISIBILITY
                sharedWindowFill *= floorVisibility.x;
              #endif
              vec3 measuredFill = getSharedProbeIrradiance(geometryNormal) + sharedWindowFill + sharedRoomBounce;
              irradiance += ${neutralPaint ? "balancePaintIrradiance(measuredFill)" : "measuredFill"};
            #endif
          `);
        if (hasWallMap) applyWallShader(shader, wallField.texture, neutralPaint);
      };
      material.needsUpdate = true;
    }
  });
  if (!materials.size) {
    field.texture.dispose();
    field.roomTexture.dispose();
    wallField?.dispose();
    lamps?.dispose();
    return null;
  }
  const fixtures = attachLinearEmitters(model, scoped
    ? input.roomEmitters.filter(light => !liveRooms.has(light?.roomId)) : input.linearEmitters);
  return {
    borrowedAperture,
    ceilingLight,
    dispose() {
      if (fixtures) fixtures.removeFromParent();
      field.texture.dispose();
      field.roomTexture.dispose();
      for (const [material, { previous, previousCache }] of materials) {
        material.onBeforeCompile = previous;
        material.customProgramCacheKey = previousCache;
        material.needsUpdate = true;
      }
      wallField?.dispose();
      lamps?.dispose();
    },
  };
}
