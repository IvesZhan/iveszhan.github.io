import * as THREE from "./vendor/three.module.min.js";
import { GLTFLoader } from "./vendor/addons/loaders/GLTFLoader.js";
import { getLayoutBounds, loadLayoutScene } from "./scene.js";
import { createWalkNavigation } from "./walk-navigation.js?v=bath-walk";
import { planWalkRoute } from "./walk-route.js";
import { attachSharedSceneIrradiance } from "./shared-scene-irradiance.js?v=jindi-room-finish";
import { bakeFloorOcclusion } from "./shared-scene-floor-occlusion.js?v=study-contact";
import { createSharedFloorReflection } from "./shared-scene-floor-reflection.js?v=responsive-lighting";
import { addLivingDetails } from "./shared-scene-living-details.js?v=jindi-room-finish";
import { addSharedBathroomDoors, prepareSharedBathrooms } from "./shared-scene-bathrooms.js?v=wall-shower";
import { createSharedSpecularProbe, prepareRoomSpecular } from "./shared-scene-specular.js?v=responsive-lighting";
import { loadBakedLighting } from "./shared-scene-baked-light.js";

const directionKeys = new Map([
  ["KeyW", "forward"], ["ArrowUp", "forward"],
  ["KeyS", "back"], ["ArrowDown", "back"],
  ["KeyA", "left"], ["ArrowLeft", "left"],
  ["KeyD", "right"], ["ArrowRight", "right"],
]);
const vertical = new THREE.Vector3(0, 1, 0);
const walkingSpeed = 1.65;
const isVector = (value, size) => Array.isArray(value) && value.length === size && value.every(Number.isFinite);

function disposeModel(model) {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  const images = new Set();
  model.traverse(({ geometry, material }) => {
    if (geometry) geometries.add(geometry);
    for (const entry of [].concat(material || [])) {
      materials.add(entry);
      for (const texture of Object.values(entry).filter((value) => value?.isTexture)) {
        textures.add(texture);
        if (typeof texture.image?.close === "function") images.add(texture.image);
      }
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
  textures.forEach((texture) => texture.dispose());
  images.forEach((image) => image.close());
}

function fullyOpenDoor(door) {
  const [x, z] = door.hinge;
  const dx = door.closedTip[0] - x;
  const dz = door.closedTip[1] - z;
  const turn = Math.sign(dx * (door.openTip[1] - z) - dz * (door.openTip[0] - x));
  const openTip = turn === 0 ? door.openTip : [x - turn * dz, z + turn * dx];
  return { ...door, authoredTip: door.openTip, openTip };
}

function bindLegacyDoorPivots(model, scene, doors) {
  const leafNames = new Map([
    ["master-bath-door", "Open V2 door leaf"],
    ["master-door", "Open V2 door leaf.001"],
    ["public-bath-door", "Open V2 door leaf.003"],
    ["flex-door", "Open V2 door leaf.004"],
    ["guest-door", "Open V2 door leaf.005"],
  ]);
  const nodes = new Map();
  model.traverse(node => nodes.set(node.userData.name || node.name, node));
  const registered = new Set(doors.map(door => door.openingId));
  const additional = [];
  for (const opening of scene.openings) {
    if (!leafNames.has(opening.id) || registered.has(opening.id)) continue;
    const leaf = nodes.get(leafNames.get(opening.id));
    if (!leaf?.isMesh) continue;
    leaf.geometry.computeBoundingBox();
    const { min, max } = leaf.geometry.boundingBox;
    const ends = [min.x, max.x].map(x => leaf.localToWorld(new THREE.Vector3(x, 0, (min.z + max.z) / 2)));
    const [start, end] = opening.segment;
    const [jamb, latch] = opening.hinge === "end" ? [end, start] : [start, end];
    const distances = ends.map(p => Math.hypot(p.x - jamb[0], p.z - jamb[1]));
    const hingeIndex = distances[0] <= distances[1] ? 0 : 1;
    if (distances[hingeIndex] > .12) continue;
    const hingePoint = ends[hingeIndex];
    const tip = ends[1 - hingeIndex];
    const width = Math.hypot(tip.x - hingePoint.x, tip.z - hingePoint.z);
    const span = Math.hypot(latch[0] - jamb[0], latch[1] - jamb[1]);
    const hinge = [hingePoint.x, hingePoint.z];
    const closedTip = hinge.map((p, index) => p + (latch[index] - jamb[index]) * width / span);
    const openTip = [tip.x, tip.z];
    const pivot = new THREE.Group();
    pivot.name = `walk-hinge:${opening.id}`;
    model.worldToLocal(pivot.position.copy(hingePoint));
    model.add(pivot);
    pivot.attach(leaf);
    // Keep the existing open pose and use the same leaf geometry for collisions.
    additional.push({
      openingId: opening.id, nodeName: pivot.name, hinge, closedTip, openTip, authoredTip: openTip,
      thicknessM: max.z - min.z, initiallyOpen: true,
    });
  }
  return additional;
}

function bindDoorMeshes(model, doors) {
  const nodes = new Map();
  model.traverse((node) => {
    nodes.set(node.userData.name || node.name, node);
  });
  return new Map(doors.map((door) => {
    const node = nodes.get(door.nodeName);
    if (!node?.parent) throw new Error("漫游模型缺少与门窗配置对应的门扇。");
    const [x, z] = door.hinge;
    const angle = ([tipX, tipZ]) => Math.atan2(tipZ - z, tipX - x);
    const authored = angle(door.authoredTip);
    const axis = vertical.clone().applyQuaternion(node.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
    const authoredPose = node.quaternion.clone();
    const poseAt = tip => authoredPose.clone().premultiply(new THREE.Quaternion().setFromAxisAngle(axis, authored - angle(tip)));
    const openedPose = poseAt(door.openTip);
    const closedPose = poseAt(door.closedTip);
    return [door.openingId, {
      node,
      setOpen(open) { node.quaternion.copy(open ? openedPose : closedPose); },
    }];
  }));
}

function bindLaundrySlider(model, scene) {
  const opening = scene.openings.find(entry => entry.id === "child-laundry-door" && entry.doorType === "sliding");
  if (!opening) return null;
  const parts = [];
  const bounds = new THREE.Box3();
  model.traverse(node => {
    const name = node.userData.name || node.name;
    if (node.isMesh && node.userData.shared_scene_opening_id === opening.id &&
        /^洗晒区移门 · (磨砂玻璃扇|移门竖框|移门横框|拉手)(?:\.\d+)?$/.test(name)) {
      parts.push(node);
      bounds.expandByObject(node);
    }
  });
  if (!parts.length) return null;
  const width = bounds.max.x - bounds.min.x;
  const [jambStart, jambEnd] = opening.segment.map(([x]) => x).sort((a, b) => a - b);
  const parked = bounds.getCenter(new THREE.Vector3());
  // Keep the hanging leaf on the model's existing rail, with room at both jambs.
  const closed = parked.clone();
  closed.x = (jambStart + jambEnd) / 2;
  const segment = midpoint => ({
    start: [midpoint.x - width / 2, midpoint.z],
    end: [midpoint.x + width / 2, midpoint.z],
    thicknessM: bounds.max.z - bounds.min.z,
  });
  const node = new THREE.Group();
  node.name = "洗晒区移门 · 活动门扇";
  model.add(node);
  const openPosition = model.worldToLocal(parked.clone());
  const closedPosition = model.worldToLocal(closed.clone());
  node.position.copy(openPosition);
  for (const part of parts) node.attach(part);
  return {
    door: {
      id: opening.id, opened: segment(parked), closed: segment(closed),
      heightM: opening.heightM, initiallyOpen: true,
    },
    visual: { node, setOpen(open) { node.position.copy(open ? openPosition : closedPosition); } },
  };
}

function softenDaylightShadows(model, sun) {
  // This scene has one shadow-casting directional light with an orthographic
  // shadow camera. Depth separation gives the penumbra width in shadow UVs.
  const camera = sun.shadow.camera;
  const spread = (camera.far - camera.near) / (camera.right - camera.left) * 0.013;
  const disk = Array.from({length: 16}, (_, i) => {
    const radius = Math.sqrt((i + 0.5) / 16);
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    return new THREE.Vector2(radius * Math.cos(angle), radius * Math.sin(angle));
  });
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  const start = chunk.indexOf("#if defined( SHADOWMAP_TYPE_PCF )", chunk.indexOf("float getShadow("));
  const end = chunk.indexOf("#elif defined( SHADOWMAP_TYPE_PCF_SOFT )", start);
  if (start < 0 || end < 0) return;
  const sampled = chunk.slice(0, start) + `#if defined( SHADOWMAP_TYPE_PCF )
    vec2 texel = 1.0 / shadowMapSize;
    float sumDepth = 0.0, blockers = 0.0;
    for (int i = 0; i < 8; i++) {
      vec2 offset = sunDisk[2 * i] * texel * 5.0;
      float depth = unpackRGBAToDepth(texture2D(shadowMap, shadowCoord.xy + offset));
      if (depth < shadowCoord.z) { sumDepth += depth; blockers += 1.0; }
    }
    float gap = max(0.0, shadowCoord.z - sumDepth / max(blockers, 1.0));
    float radius = blockers > 0.0 ? clamp(gap * sunSpread, texel.x, 12.0 * texel.x) : texel.x;
    shadow = 0.0;
    for (int i = 0; i < 16; i++) {
      shadow += texture2DCompare(shadowMap, shadowCoord.xy + radius * sunDisk[i], shadowCoord.z);
    }
    shadow *= 0.0625;
  ` + chunk.slice(end);
  // A grazing ray can hit the same thin fold in the neighbouring shadow texel.
  // Move only the sampling point, leaving the mesh and its cast shadow in place.
  const clothTexel = ((camera.right - camera.left) / sun.shadow.mapSize.x * 1.5).toFixed(5);
  const clothVertex = THREE.ShaderChunk.shadowmap_vertex.replace(
    "directionalLightShadows[ i ].shadowNormalBias",
    "(directionalLightShadows[ i ].shadowNormalBias + " + clothTexel + ")");
  const materials = new Set();
  model.traverseVisible(mesh => {
    for (const m of [].concat(mesh.material || [])) if (m.isMeshStandardMaterial) materials.add(m);
  });
  for (const material of materials) {
    const previous = material.onBeforeCompile;
    const key = material.customProgramCacheKey();
    const thinCloth = material.userData.thinWovenSurface;
    material.customProgramCacheKey = () => key + ":daylight-penumbra" + (thinCloth ? ":cloth-" + clothTexel : "");
    material.onBeforeCompile = (shader, renderer) => {
      previous.call(material, shader, renderer);
      if (thinCloth) shader.vertexShader = shader.vertexShader.replace("#include <shadowmap_vertex>", clothVertex);
      shader.uniforms.sunDisk = {value: disk};
      shader.uniforms.sunSpread = {value: spread};
      shader.fragmentShader = shader.fragmentShader.replace("#include <shadowmap_pars_fragment>",
        "uniform vec2 sunDisk[16]; uniform float sunSpread;\n" + sampled);
    };
    material.needsUpdate = true;
  }
}

function lightModel(world, model, renderer, scene, indirect) {
  world.add(new THREE.HemisphereLight(0xfffaf1, 0xd7caba, indirect ? 0.20 : 1.5));
  const suns = [];
  model.traverse((node) => {
    if (node.isDirectionalLight) suns.push(node);
    if (!node.isMesh) return;
    node.receiveShadow = true;
    node.castShadow = [].concat(node.material).some((material) =>
      !material.transparent && !material.isMeshBasicMaterial && !material.userData.transmitsDaylight);
  });
  const sun = suns[0];
  if (!sun) return;

  const { minX, minZ, maxX, maxZ } = getLayoutBounds(scene);
  const center = new THREE.Vector3((minX + maxX) * 0.5, 1.4, (minZ + maxZ) * 0.5);
  const reach = Math.max(6, Math.hypot(maxX - minX, maxZ - minZ) / 2 + 1.2);
  const incoming = sun.target.getWorldPosition(new THREE.Vector3())
    .sub(sun.getWorldPosition(new THREE.Vector3())).normalize();
  world.attach(sun);
  sun.position.copy(center).addScaledVector(incoming, -reach * 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  sun.shadow.bias = -0.00016;
  sun.shadow.normalBias = 0.025;
  if (model.userData.livingDetails === "jindi-v2-cream") {
    // Preserve the solar bearing recorded in the wall irradiance atlas.
    // The full apartment shares one shadow map. A finer grid resolves the
    // sill and basin edges seen at arm’s length. Cap mobile allocation.
    const shadowSize = Math.min(renderer.capabilities.maxTextureSize,
      matchMedia("(pointer: fine)").matches ? 3072 : 2048);
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    sun.shadow.normalBias = 0.006;
    sun.shadow.radius = 2.0;
    sun.intensity *= 1.52;
  }
  Object.assign(sun.shadow.camera, {
    left: -reach, right: reach, top: reach, bottom: -reach, near: 0.2, far: reach * 4,
  });
  sun.shadow.camera.updateProjectionMatrix();
  if (model.userData.livingDetails === "jindi-v2-cream") softenDaylightShadows(model, sun);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
}

function selectInitialPose(scene, navigation, initialPose) {
  const viewpoint = scene.viewpoints?.find((entry) => entry.roomId === "dining") ?? scene.viewpoints?.[0];
  const source = initialPose ?? viewpoint?.walkView ?? viewpoint;
  const requested = source?.position ?? source?.positionM;
  const target = source?.target ?? source?.targetM;
  const start = isVector(requested, 3) ? [requested[0], requested[2]] : null;
  const position = start && navigation.canOccupy(start)
    ? start
    : navigation.spawn(start ? navigation.roomAt(start)?.id : null, start) ?? navigation.spawn();
  if (!position) throw new Error("户型没有可站立的漫游机位。");
  const vector = isVector(requested, 3) && isVector(target, 3)
    ? target.map((value, index) => value - requested[index]) : [0, 0, -1];
  const fieldOfView = source?.verticalFov ?? source?.verticalFovDeg;
  return {
    position,
    yaw: Math.atan2(-vector[0], -vector[2]),
    pitch: Math.atan2(vector[1], Math.hypot(vector[0], vector[2])),
    fieldOfView: Number.isFinite(fieldOfView) ? THREE.MathUtils.clamp(fieldOfView, 28, 85) : 54,
  };
}

export async function mountSharedSceneWalk(container, {
  layout, modelUrl, modelBuffer, initialPose, onRoomChange, onPositionChange, onStatus,
  doors = [], fixedPanels = [], irradiance, walkPresentation,
} = {}) {
  onStatus?.("正在载入 3D 漫游…");
  const scene = loadLayoutScene(layout);
  const requestedPosition = initialPose?.position ?? initialPose?.positionM;
  const eyeHeight = isVector(requestedPosition, 3) && requestedPosition[1] > 0
    ? requestedPosition[1] : 1.56;
  const bathrooms = prepareSharedBathrooms(scene);
  const bathroomDoors = bathrooms?.doors ?? [];
  const [gltf, baked] = await Promise.all([
    new GLTFLoader().parseAsync(modelBuffer, new URL(".", modelUrl).href),
    loadBakedLighting(walkPresentation?.bakedLighting, modelUrl),
  ]);
  const model = gltf.scene;
  // The finish pass can reposition luminaires; preserve the loaded bundle for remounts.
  const lightField = irradiance?.roomEmitters ? { ...irradiance, roomEmitters: irradiance.roomEmitters.map((light) => ({ ...light })) } : irradiance;
  let navigation;
  let initial;
  let visuals;
  let renderer;
  try {
    const hingedDoors = doors.map(fullyOpenDoor);
    let laundrySlider;
    if (walkPresentation?.livingDetails?.profile === "jindi-v2-cream") {
      hingedDoors.push(...bindLegacyDoorPivots(model, scene, hingedDoors));
      laundrySlider = bindLaundrySlider(model, scene);
    }
    const slidingDoors = laundrySlider ? [...bathroomDoors, laundrySlider.door] : bathroomDoors;
    navigation = createWalkNavigation(scene, {
      eyeHeight, includeDoorLeaves: hingedDoors.length > 0, doorGeometry: hingedDoors,
      fixedPanels: [...fixedPanels, ...bathroomDoors.map(door => door.fixed)], slidingDoors,
    });
    if (hingedDoors.some(({ openingId }) => !navigation.doorLeaf(openingId))) {
      throw new Error("漫游门扇和保存的门洞无法对应。");
    }
    initial = selectInitialPose(scene, navigation, initialPose);
    visuals = bindDoorMeshes(model, hingedDoors);
    if (laundrySlider) visuals.set(laundrySlider.door.id, laundrySlider.visual);
    await addLivingDetails(THREE, model, walkPresentation?.livingDetails, scene, lightField?.roomEmitters ?? []);
    for (const [id, door] of addSharedBathroomDoors(THREE, model, bathrooms)) visuals.set(id, door);
    renderer = new THREE.WebGLRenderer({ antialias: true });
  } catch (error) {
    disposeModel(model);
    baked.floor?.dispose();
    throw error;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = model.userData.livingDetails === "jindi-v2-cream" ? 0.92 : 1.15;
  const world = new THREE.Scene();
  world.background = new THREE.Color(0xece6dc);
  world.add(model);
  for (const [id, visual] of visuals) visual.setOpen(navigation.doorLeaf(id).open);
  const cream = model.userData.livingDetails === "jindi-v2-cream";
  const probe = walkPresentation?.specularProbe;
  const roomSpecular = cream && probe ? prepareRoomSpecular(renderer, world, model, scene, navigation, probe.bounds, baked.reflectionAt) : null;
  const indirect = attachSharedSceneIrradiance(model, scene, lightField, walkPresentation?.livingDetails?.openRoomIds);
  let floorOcclusion;
  if (cream) {
    const { minX, minZ, maxX, maxZ } = getLayoutBounds(scene);
    const floorBounds = [minX, minZ, maxX, maxZ];
    floorOcclusion = baked.floor ? {texture: baked.floor, dispose: () => baked.floor.dispose()} : bakeFloorOcclusion(renderer, model, floorBounds, scene, indirect?.borrowedAperture, indirect?.ceilingLight);
    if (floorOcclusion) model.traverseVisible(({ material }) => {
      for (const entry of [].concat(material || [])) {
        const ground = entry.userData.floorOcclusion;
        if (!ground) continue;
        ground.texture.value = floorOcclusion.texture;
        ground.extent.value.fromArray(floorBounds);
      }
    });
  }
  lightModel(world, model, renderer, scene, indirect);
  const washer = cream && scene.items.find(item => item.id === "v2-laundry-washer");
  let laundrySpecular;
  if (washer && probe) {
    const distance = washer.depthM / 2 + 0.35;
    laundrySpecular = createSharedSpecularProbe({
      renderer, world, model, reflectionAt: baked.reflectionAt, intensity: 0.88,
      position: [washer.center[0] - Math.sin(washer.rotationRad) * distance,
        washer.bottomM + washer.heightM * 0.69, washer.center[1] + Math.cos(washer.rotationRad) * distance],
      materialFilter: material => material.userData.applianceFinish,
    });
  }
  const specular = probe && createSharedSpecularProbe({
    renderer, world, model, reflectionAt: baked.reflectionAt, position: probe.position, bounds: probe.bounds,
    materialFilter: material => !roomSpecular?.reserved.has(material),
  });
  const canRenderReflection = renderer.extensions.has("EXT_color_buffer_float") ||
    renderer.extensions.has("EXT_color_buffer_half_float");
  const floorReflection = canRenderReflection ? createSharedFloorReflection(model) : null;
  const camera = new THREE.PerspectiveCamera(initial.fieldOfView, 1, 0.025, 525);
  camera.rotation.order = "YXZ";

  // Bind the prefiltered room maps before compiling. Entering a doorway then
  // needs neither a six-face render nor a second set of shader permutations.
  if (roomSpecular && baked.reflectionAt) {
    for (const roomId of roomSpecular.roomIds) roomSpecular.ensure(roomId);
  }
  onStatus?.("正在准备漫游材质…");
  await floorReflection?.prepare(renderer, world, camera);
  await renderer.compileAsync(world, camera);

  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "第一人称漫游。全屏摇杆、方向键或 WASD 移动，拖动转向，点击门扇开关门。");
  Object.assign(canvas.style, { display: "block", width: "100%", height: "100%", touchAction: "none" });
  container.append(canvas);

  const eventScope = new AbortController();
  const { signal } = eventScope;
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const heldKeys = new Set();
  let joystickSide = 0;
  let joystickForward = 0;
  let frame = 0;
  let lastFrame;
  let viewDirty = false;
  let position = initial.position;
  let yaw = initial.yaw;
  let pitch = initial.pitch;
  let roomId;
  let pointer;
  let disposed = false;
  let visible = false;
  let idleProbe;

  function reportRoom() {
    const room = navigation.roomAt(position);
    // The doorway strip between two room polygons belongs to the room just left.
    if (!room && roomId) return;
    const next = room?.id ?? null;
    if (next === roomId) return;
    roomId = next;
    onRoomChange?.(roomId, room);
    if (roomSpecular && !baked.reflectionAt && window.requestIdleCallback) {
      window.cancelIdleCallback(idleProbe);
      const adjacent = new Set(scene.openings.filter(opening => opening.kind==="door" && opening.roomIds.includes(next))
        .flatMap(opening => opening.roomIds.filter(id => id!==next)));
      const queue = [...adjacent];
      const warm = () => {
        roomSpecular.ensure(queue.shift(),floorReflection?.suppress);
        if (queue.length) idleProbe = window.requestIdleCallback(warm);
      };
      if (queue.length) idleProbe = window.requestIdleCallback(warm);
    }
  }

  function syncCameraPose() {
    camera.position.set(position[0], eyeHeight, position[1]);
    camera.rotation.set(pitch, yaw, 0);
  }

  function draw() {
    viewDirty = false;
    if (disposed || !visible) return;
    syncCameraPose();
    roomSpecular?.ensure(roomId ?? navigation.roomAt(position)?.id, floorReflection?.suppress);
    floorReflection?.capture(renderer, world, camera);
    renderer.render(world, camera);
  }

  let lastWidth, lastHeight;
  function resize() {
    const wasVisible = visible;
    const { clientWidth: width, clientHeight: height } = container;
    visible = width > 0 && height > 0;
    if (!visible) return;
    if (width === lastWidth && height === lastHeight && wasVisible) return;
    lastWidth = width;
    lastHeight = height;
    renderer.setSize(width, height, false);
    floorReflection?.resize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    draw();
  }

  function readPose() {
    const [x, z] = position;
    const span = Math.cos(pitch);
    return {
      position: [x, eyeHeight, z],
      target: [x - Math.sin(yaw) * span, eyeHeight + Math.sin(pitch), z - Math.cos(yaw) * span],
      verticalFov: camera.fov,
      roomId,
    };
  }

  function movePosition(delta) {
    return applyPosition(navigation.move(position, delta));
  }

  function applyPosition(next) {
    if (next[0] === position[0] && next[1] === position[1]) return false;
    position = next;
    reportRoom();
    onPositionChange?.(...position);
    return true;
  }

  function move(delta) {
    if (disposed || !isVector(delta, 2)) return readPose();
    movePosition(delta);
    draw();
    return readPose();
  }

  function advanceTour(delta, heading, tilt) {
    if (disposed) return readPose();
    if (delta[0] || delta[1]) movePosition(delta);
    yaw = heading;
    pitch = THREE.MathUtils.clamp(tilt, -1.27, 1.27);
    draw();
    return readPose();
  }

  function turn(horizontal, upward) {
    if (disposed || !Number.isFinite(horizontal) || !Number.isFinite(upward)) return;
    yaw += horizontal;
    pitch = THREE.MathUtils.clamp(pitch + upward, -1.27, 1.27);
    viewDirty = true;
    schedule();
  }

  function lookAt(target) {
    if (disposed || !isVector(target, 3)) return readPose();
    const dx = target[0] - position[0];
    const dz = target[2] - position[1];
    const span = Math.hypot(dx, dz);
    if (span < 0.001) return readPose();
    yaw = Math.atan2(-dx, -dz);
    pitch = THREE.MathUtils.clamp(Math.atan2(target[1] - eyeHeight, span), -1.27, 1.27);
    draw();
    return readPose();
  }

  function setViewpoint(view) {
    const candidate = view?.position;
    if (disposed || !isVector(candidate, 3) || !isVector(view.target, 3)) return false;
    const requested = [candidate[0], candidate[2]];
    const next = navigation.canOccupy(requested) ? requested : navigation.spawn(view.roomId, requested);
    if (!next) return false;
    clearInput();
    applyPosition(next);
    if (Number.isFinite(view.verticalFov)) {
      camera.fov = THREE.MathUtils.clamp(view.verticalFov, 28, 85);
      camera.updateProjectionMatrix();
    }
    // Saved viewpoints use slightly different eye heights. Keep walking height
    // fixed and translate the target with the eye to retain the saved pitch.
    lookAt([view.target[0], view.target[1] + eyeHeight - candidate[1], view.target[2]]);
    return true;
  }

  function renderViewImage(view) {
    const fieldOfView = Number.isFinite(view.verticalFov)
      ? THREE.MathUtils.clamp(view.verticalFov, 28, 85)
      : camera.fov;
    const still = new THREE.PerspectiveCamera(fieldOfView, 1.5, camera.near, camera.far);
    still.position.fromArray(view.position);
    still.lookAt(new THREE.Vector3().fromArray(view.target));
    const pixelRatio = renderer.getPixelRatio();
    const canvasSize = renderer.getSize(new THREE.Vector2());
    try {
      roomSpecular?.ensure(view.roomId ?? navigation.roomAt([still.position.x,still.position.z])?.id, floorReflection?.suppress);
      renderer.setPixelRatio(1);
      renderer.setSize(1800, 1200, false);
      floorReflection?.resize(1800, 1200);
      floorReflection?.capture(renderer, world, still);
      renderer.render(world, still);
      return new Promise((resolve, reject) => {
        canvas.toBlob((image) => image ? resolve(image) : reject(new Error("无法保存机位图")), "image/png");
      });
    } finally {
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(canvasSize.x, canvasSize.y, false);
      floorReflection?.resize(canvasSize.x, canvasSize.y);
      draw();
    }
  }

  function setDoorOpen(id, open) {
    const door = visuals.get(id);
    if (disposed || !door || !navigation.setDoorOpen(id, open, position)) return false;
    door.setOpen(open);
    renderer.shadowMap.needsUpdate = true;
    onStatus?.("");
    draw();
    return true;
  }

  function frameStep(time) {
    frame = 0;
    const elapsed = lastFrame === undefined ? 0 : Math.min((time - lastFrame) / 1000, 0.05);
    lastFrame = time;
    const active = new Set([...heldKeys].map(code => directionKeys.get(code)));
    const forward = joystickForward + Number(active.has("forward")) - Number(active.has("back"));
    const side = joystickSide + Number(active.has("right")) - Number(active.has("left"));
    const distance = elapsed * walkingSpeed / Math.max(1, Math.hypot(forward, side));
    if (distance && (forward || side)) {
      const moved = movePosition([(side * Math.cos(yaw) - forward * Math.sin(yaw)) * distance,
        (-side * Math.sin(yaw) - forward * Math.cos(yaw)) * distance]);
      if (moved) viewDirty = true;
    }
    if (viewDirty) draw();
    schedule();
  }

  function schedule() {
    const moving = heldKeys.size > 0 || joystickSide !== 0 || joystickForward !== 0;
    if (!moving) lastFrame = undefined;
    if (!frame && !disposed && (moving || viewDirty)) frame = requestAnimationFrame(frameStep);
  }

  function setWalkVector(side, forward) {
    joystickSide = side;
    joystickForward = forward;
    schedule();
  }

  function clearInput() {
    heldKeys.clear();
    joystickSide = joystickForward = 0;
    lastFrame = undefined;
    if (viewDirty && !disposed) return;
    cancelAnimationFrame(frame);
    frame = 0;
  }

  canvas.addEventListener("keydown", (event) => {
    if (!directionKeys.has(event.code) || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    heldKeys.add(event.code);
    schedule();
  }, { signal });
  window.addEventListener("keyup", (event) => {
    heldKeys.delete(event.code);
    schedule();
  }, { signal });
  canvas.addEventListener("blur", clearInput, { signal });
  window.addEventListener("blur", clearInput, { signal });
  document.addEventListener("visibilitychange", clearInput, { signal });

  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || pointer) return;
    canvas.focus({ preventScroll: true });
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  }, { signal });
  canvas.addEventListener("pointermove", (event) => {
    if (pointer?.id !== event.pointerId) return;
    const { clientX: x, clientY: y } = event;
    if (!pointer.dragged && Math.hypot(x - pointer.startX, y - pointer.startY) < 4) return;
    pointer.dragged = true;
    turn((pointer.x - x) * 0.0045, (pointer.y - y) * 0.0045);
    pointer.x = x;
    pointer.y = y;
  }, { signal });
  canvas.addEventListener("pointerup", (event) => {
    if (pointer?.id !== event.pointerId) return;
    const dragged = pointer.dragged;
    pointer = null;
    if (dragged) return;
    const { left, top, width, height } = canvas.getBoundingClientRect();
    pointerNdc.set((event.clientX - left) / width * 2 - 1, 1 - (event.clientY - top) / height * 2);
    if (viewDirty) {
      syncCameraPose();
      camera.updateMatrixWorld();
    }
    raycaster.setFromCamera(pointerNdc, camera);
    const hit = raycaster.intersectObject(model, true).find(({ object }) => {
      if (!object.isMesh) return false;
      for (let node = object; node; node = node.parent) if (!node.visible) return false;
      return true;
    });
    if (!hit || hit.distance > 2.4) return;
    const registered = [...visuals].find(([, { node }]) => {
      for (let leaf = hit.object; leaf; leaf = leaf.parent) if (leaf === node) return true;
      return false;
    });
    if (!registered) return;
    const [id] = registered;
    if (!setDoorOpen(id, !navigation.doorLeaf(id)?.open)) onStatus?.("门扇附近有遮挡，请退开再试。");
  }, { signal });
  function cancelPointer(event) {
    if (pointer?.id === event.pointerId) pointer = null;
  }
  canvas.addEventListener("pointercancel", cancelPointer, { signal });
  canvas.addEventListener("lostpointercapture", cancelPointer, { signal });

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  resize();
  reportRoom();
  onPositionChange?.(...position);
  onStatus?.("");

  return {
    move, turn, lookAt, setViewpoint, readPose, setWalkVector, clearInput, renderViewImage,
    advanceTour,
    planRoute: (from, to) => planWalkRoute(scene, navigation, from, to),
    openTourDoor: id => navigation.doorLeaf(id)?.open || setDoorOpen(id, true),
    dispose() {
      if (disposed) return;
      disposed = true;
      if (idleProbe !== undefined) window.cancelIdleCallback(idleProbe);
      clearInput();
      eventScope.abort();
      resizeObserver.disconnect();
      floorReflection?.dispose();
      floorOcclusion?.dispose();
      specular?.dispose();
      laundrySpecular?.dispose();
      indirect?.dispose();
      roomSpecular?.dispose();
      disposeModel(model);
      world.traverse((node) => node.shadow?.dispose());
      world.clear();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
