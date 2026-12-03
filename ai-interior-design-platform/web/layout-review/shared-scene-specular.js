import * as THREE from "./vendor/three.module.min.js";
import { containsPoint } from "./scene.js";

export const LOCAL_SPECULAR_MAPS_END = "// Shared scene local specular maps complete.";

const resolution = 128;
const lightsMaps = "#include <lights_fragment_maps>";
const lightsEnd = THREE.ShaderChunk.lights_fragment_end;
const specularOnlyLightsEnd = lightsEnd.replace(
  /RE_IndirectSpecular\( radiance,[^;]+;/,
  `vec3 sharedDiffuseBeforeSpecular = reflectedLight.indirectDiffuse;
  $&
  reflectedLight.indirectDiffuse = sharedDiffuseBeforeSpecular;`,
);
const probePositionDeclaration = "varying vec2 vSharedSpecularPosition;";
const readProbePosition = `
  vec4 sharedSpecularPosition = vec4(transformed, 1.0);
  #ifdef USE_BATCHING
    sharedSpecularPosition = batchingMatrix * sharedSpecularPosition;
  #endif
  #ifdef USE_INSTANCING
    sharedSpecularPosition = instanceMatrix * sharedSpecularPosition;
  #endif
  vSharedSpecularPosition = (modelMatrix * sharedSpecularPosition).xz;
`;
const attenuateProbe = `
  #if defined(USE_ENVMAP) && defined(RE_IndirectSpecular)
    vec2 inset = min(vSharedSpecularPosition - sharedSpecularBounds.xy,
                     sharedSpecularBounds.zw - vSharedSpecularPosition);
    float sharedSpecularWeight = smoothstep(0.0, 0.45, min(inset.x, inset.y));
    radiance *= sharedSpecularWeight;
    clearcoatRadiance *= sharedSpecularWeight;
    iblIrradiance *= sharedSpecularWeight;
  #endif
`;

function captureRadiance(renderer, world, position, size) {
  const previous = {
    target: renderer.getRenderTarget(),
    face: renderer.getActiveCubeFace(),
    level: renderer.getActiveMipmapLevel(),
    viewport: renderer.getViewport(new THREE.Vector4()),
    scissor: renderer.getScissor(new THREE.Vector4()),
    scissorTest: renderer.getScissorTest(),
    clearColor: renderer.getClearColor(new THREE.Color()),
    clearAlpha: renderer.getClearAlpha(),
    autoClear: renderer.autoClear,
    autoClearColor: renderer.autoClearColor,
    autoClearDepth: renderer.autoClearDepth,
    autoClearStencil: renderer.autoClearStencil,
    toneMapping: renderer.toneMapping,
    shadowAutoUpdate: renderer.shadowMap.autoUpdate,
    shadowNeedsUpdate: renderer.shadowMap.needsUpdate,
    xrEnabled: renderer.xr.enabled,
  };
  const cube = new THREE.WebGLCubeRenderTarget(size, {
    type: THREE.HalfFloatType,
    colorSpace: THREE.LinearSRGBColorSpace,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: false,
  });
  const pmrem = new THREE.PMREMGenerator(renderer);
  let filtered;
  try {
    const camera = new THREE.CubeCamera(0.045, 512, cube);
    camera.position.fromArray(position);
    renderer.xr.enabled = false;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.autoClear = renderer.autoClearColor = renderer.autoClearDepth = renderer.autoClearStencil = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.setScissorTest(false);
    camera.update(renderer, world);
    filtered = pmrem.fromCubemap(cube.texture);
    return filtered;
  } finally {
    try {
      renderer.toneMapping = previous.toneMapping;
      renderer.autoClear = previous.autoClear;
      renderer.autoClearColor = previous.autoClearColor;
      renderer.autoClearDepth = previous.autoClearDepth;
      renderer.autoClearStencil = previous.autoClearStencil;
      renderer.shadowMap.autoUpdate = previous.shadowAutoUpdate;
      renderer.shadowMap.needsUpdate = previous.shadowNeedsUpdate;
      renderer.xr.enabled = previous.xrEnabled;
      renderer.setClearColor(previous.clearColor, previous.clearAlpha);
      renderer.setViewport(previous.viewport);
      renderer.setScissor(previous.scissor);
      renderer.setScissorTest(previous.scissorTest);
      renderer.setRenderTarget(previous.target, previous.face, previous.level);
    } catch (error) {
      filtered?.dispose();
      throw error;
    } finally {
      cube.dispose();
      pmrem.dispose();
    }
  }
}

/**
 * Capture static, scene-local radiance before installing the live floor reflection.
 * Optional bounds use [minX, minZ, maxX, maxZ] in scene meters.
 */
export function createSharedSpecularProbe({ renderer, world, model, position, intensity = 0.72, bounds,
  materialFilter, receivers, reflectionAt, size = resolution }) {
  if (specularOnlyLightsEnd === lightsEnd ||
      !Array.isArray(position) || position.length !== 3 || !position.every(Number.isFinite) ||
      !Number.isFinite(intensity) || intensity <= 0 || renderer.xr.isPresenting ||
      renderer.getContext().isContextLost() ||
      !(renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float"))) return null;
  if (bounds != null && (!Array.isArray(bounds) || bounds.length !== 4 || !bounds.every(Number.isFinite) ||
      bounds[0] >= bounds[2] || bounds[1] >= bounds[3])) return null;
  const probeBounds = bounds == null ? null : { value: new THREE.Vector4(...bounds) };

  const materials = receivers ?? new Set();
  if (!receivers) model.traverseVisible((object) => {
    if (!object.isMesh) return;
    for (const material of [].concat(object.material || [])) {
      if (material?.isMeshStandardMaterial && !material.envMap && (!materialFilter || materialFilter(material))) materials.add(material);
    }
  });
  if (!materials.size) return null;

  let target;
  try {
    const baked = reflectionAt?.(position);
    target = baked ? {texture: baked, dispose: () => baked.dispose()} : captureRadiance(renderer, world, position, size);
  } catch {
    return null;
  }
  if (renderer.getContext().isContextLost()) {
    target.dispose();
    return null;
  }
  target.texture.name = "Shared scene local specular";

  const restorers = [];
  for (const material of materials) {
    const { envMap, envMapIntensity, onBeforeCompile, customProgramCacheKey } = material;
    const previousKey = customProgramCacheKey.call(material);
    const withSpecular = function (shader, activeRenderer) {
      onBeforeCompile.call(this, shader, activeRenderer);
      if (probeBounds) {
        shader.uniforms.sharedSpecularBounds = probeBounds;
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", `#include <common>\n${probePositionDeclaration}`)
          .replace("#include <worldpos_vertex>", `#include <worldpos_vertex>\n${readProbePosition}`);
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <common>",
          `#include <common>\n${probePositionDeclaration}\nuniform vec4 sharedSpecularBounds;`,
        );
      }
      // The standard specular pass also writes environment diffuse. Isolate
      // that write so the measured indirect field still owns the diffuse term.
      shader.fragmentShader = shader.fragmentShader
        .replace(lightsMaps, `${lightsMaps}\n${probeBounds ? attenuateProbe : ""}\n${LOCAL_SPECULAR_MAPS_END}`)
        .replace("#include <lights_fragment_end>", specularOnlyLightsEnd);
    };
    const specularKey = () => `${previousKey}:shared-specular-probe-v2:${Number(Boolean(probeBounds))}`;
    material.envMap = target.texture;
    material.envMapIntensity = intensity;
    material.onBeforeCompile = withSpecular;
    material.customProgramCacheKey = specularKey;
    material.needsUpdate = true;
    restorers.push(() => {
      if (material.envMap === target.texture) {
        material.envMap = envMap;
        material.envMapIntensity = envMapIntensity;
      }
      if (material.onBeforeCompile === withSpecular) material.onBeforeCompile = onBeforeCompile;
      if (material.customProgramCacheKey === specularKey) material.customProgramCacheKey = customProgramCacheKey;
      material.needsUpdate = true;
    });
  }

  return {
    texture: target.texture,
    dispose() {
      if (!restorers.length) return;
      restorers.splice(0).forEach((restore) => restore());
      target.dispose();
    },
  };
}

// Split reflective finishes by room before the irradiance and shadow shaders
// bind to them. An identical tap mesh in two bathrooms needs two environments.
export function prepareRoomSpecular(renderer, world, model, scene, navigation, publicBounds, reflectionAt) {
  if (!publicBounds || renderer.getContext().isContextLost() ||
      !(renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float"))) return null;
  const rooms = new Map();
  for (const room of scene.rooms) {
    if (room.excludeFromRoutes) continue;
    const view = scene.viewpoints?.find(v => v.roomId === room.id);
    const saved = (view?.walkView ?? view)?.positionM;
    const point = navigation.spawn(room.id, saved ? [saved[0], saved[2]] : null);
    if (!point) continue;
    const [x,z] = point;
    if (x >= publicBounds[0] && z >= publicBounds[1] && x <= publicBounds[2] && z <= publicBounds[3]) continue;
    rooms.set(room.id, { position: [x, saved?.[1] ?? 1.5, z], finishes: new Map() });
  }
  const items = new Map(scene.items.map(i => [i.id,i.roomId]));
  const originals = new Map();
  const reserved = new Set();
  const point = new THREE.Vector3();
  model.updateMatrixWorld(true);
  model.traverseVisible(object => {
    if (!object.isMesh || object.isReflector || object.children.some(c => c.isReflector)) return;
    const eligible = m => m?.isMeshStandardMaterial && !m.envMap && !m.transparent && !m.userData.applianceFinish &&
      !m.userData.floorOcclusion && (m.metalness > .12 || m.roughness < .64 || m.clearcoat > 0);
    const original = object.material;
    const slots = [].concat(original);
    if (!slots.some(eligible)) return;
    let roomId;
    for (let node = object; node && !roomId; node=node.parent) {
      roomId = items.get(node.userData.v2_item_id ?? node.userData.decor_parent_v2_item_id);
    }
    if (!roomId) {
      if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
      object.geometry.boundingBox.getCenter(point).applyMatrix4(object.matrixWorld);
      roomId = scene.rooms.find(room => containsPoint([point.x,point.z],room.polygon))?.id;
    }
    const room = rooms.get(roomId);
    if (!room) return;
    const local = slots.map(material => {
      if (!eligible(material)) return material;
      let instance = room.finishes.get(material);
      if (!instance) {
        instance = material.clone();
        instance.onBeforeCompile = material.onBeforeCompile;
        instance.customProgramCacheKey = material.customProgramCacheKey;
        room.finishes.set(material,instance);
        reserved.add(instance);
      }
      return instance;
    });
    originals.set(object,original);
    object.material = Array.isArray(original) ? local : local[0];
  });
  const captures = new Map();
  return {
    reserved,
    roomIds: rooms.keys(),
    ensure(roomId, beforeCapture) {
      const room = rooms.get(roomId);
      if (!room?.finishes.size || captures.has(roomId)) return;
      beforeCapture?.();
      const result = createSharedSpecularProbe({renderer,world,model,position:room.position,size:64,
        receivers:new Set(room.finishes.values()), reflectionAt, intensity:.80});
      if (result) result.texture.name = "室内环境反射 · "+roomId;
      captures.set(roomId,result);
    },
    dispose() {
      for (const probe of captures.values()) probe?.dispose();
      for (const [object, material] of originals) object.material = material;
      for (const material of reserved) material.dispose();
    },
  };
}
