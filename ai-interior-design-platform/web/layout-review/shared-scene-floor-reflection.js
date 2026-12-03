import * as THREE from "./vendor/three.module.min.js";
import { LOCAL_SPECULAR_MAPS_END } from "./shared-scene-specular.js";

const upward = new THREE.Vector3(0, 1, 0);
const projectionToTexture = new THREE.Matrix4().set(
  0.5, 0, 0, 0.5,
  0, 0.5, 0, 0.5,
  0, 0, 0.5, 0.5,
  0, 0, 0, 1,
);

const fragment = `
  varying vec4 vFloorReflection;
  uniform sampler2D sharedFloorImage;
  uniform float sharedFloorVisible;
  void blendFloorRadiance(PhysicalMaterial surface, vec3 surfaceNormal, vec3 flatNormal,
      inout vec3 baseRadiance, inout vec3 coatRadiance) {
    if (sharedFloorVisible < 0.5 || vFloorReflection.w <= 0.0) return;
    vec2 uv = vFloorReflection.xy / vFloorReflection.w;
    uv += (surfaceNormal.xy - flatNormal.xy) * 0.010;
    vec2 edgeDistance = min(uv, 1.0 - uv);
    float visibility = smoothstep(0.0, 0.04, min(edgeDistance.x, edgeDistance.y));
    if (visibility <= 0.0) return;
    float bodyMip = clamp(surface.roughness * 10.0 + vFloorReflection.w * 0.075, 0.8, 5.8);
    vec3 floorRadiance = textureLod(sharedFloorImage, uv, bodyMip).rgb;
    baseRadiance = mix(baseRadiance, floorRadiance, visibility);
    #ifdef USE_CLEARCOAT
      float coatMip = clamp(surface.clearcoatRoughness * 13.0 + vFloorReflection.w * 0.10, 0.45, 5.0);
      vec3 floorCoat = textureLod(sharedFloorImage, uv, coatMip).rgb;
      coatRadiance = mix(coatRadiance, floorCoat, visibility);
    #endif
  }
`;

export function createSharedFloorReflection(model) {
  const receivers = [];
  const materials = new Set();
  const bounds = new THREE.Box3();
  model.updateMatrixWorld(true);
  model.traverse((object) => {
    if (!object.isMesh) return;
    const polished = [].concat(object.material).filter(
      (material) => material.isMeshStandardMaterial && material.userData.shared_surface_role === "polished_floor",
    );
    if (!polished.length) return;
    polished.forEach((material) => materials.add(material));
    receivers.push(object);
    bounds.expandByObject(object);
  });
  if (!receivers.length || bounds.isEmpty() || bounds.max.y - bounds.min.y > 0.08) return null;

  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: true,
  });
  const textureProjection = { value: new THREE.Matrix4() };
  const visible = { value: 0 };
  const mirror = new THREE.PerspectiveCamera();
  const planeHeight = bounds.max.y;
  const clipPlane = new THREE.Plane();
  const clip = new THREE.Vector4();
  const farCorner = new THREE.Vector4();
  const forward = new THREE.Vector3();
  const look = new THREE.Vector3();
  const frustum = new THREE.Frustum();
  const projection = new THREE.Matrix4();
  const previousMaterials = new Map();
  for (const material of materials) {
    const compile = material.onBeforeCompile;
    const program = material.customProgramCacheKey;
    const cacheKey = program.call(material);
    previousMaterials.set(material, { compile, program });
    material.customProgramCacheKey = () => `${cacheKey}:shared-floor-reflection-v2`;
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer);
      shader.uniforms.sharedFloorProjection = textureProjection;
      shader.uniforms.sharedFloorImage = { value: target.texture };
      shader.uniforms.sharedFloorVisible = visible;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>
          varying vec4 vFloorReflection;
          uniform mat4 sharedFloorProjection;`)
        .replace("#include <worldpos_vertex>", `#include <worldpos_vertex>
          vFloorReflection = sharedFloorProjection * modelMatrix * vec4(transformed, 1.0);`);
      const lightMaps = shader.fragmentShader.includes(LOCAL_SPECULAR_MAPS_END)
        ? LOCAL_SPECULAR_MAPS_END
        : "#include <lights_fragment_maps>";
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", `${fragment}\nvoid main() {`)
        .replace(lightMaps, `${lightMaps}
          #if defined(RE_IndirectSpecular)
            blendFloorRadiance(material, normal, nonPerturbedNormal, radiance, clearcoatRadiance);
          #endif`);
    };
    material.needsUpdate = true;
  }

  return {
    async prepare(renderer, world, camera) {
      // Offscreen passes have a linear output shader, distinct from the canvas.
      const previous = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      try {
        await renderer.compileAsync(world, camera);
      } finally {
        renderer.setRenderTarget(previous);
      }
    },
    suppress() {
      visible.value = 0;
    },
    resize(width, height) {
      const scale = Math.min(0.56, 768 / Math.max(width, height));
      target.setSize(Math.max(2, Math.round(width * scale)), Math.max(2, Math.round(height * scale)));
    },

    capture(renderer, world, camera) {
      visible.value = 0;
      camera.updateMatrixWorld();
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      if (camera.position.y <= planeHeight ||
          !frustum.setFromProjectionMatrix(projection).intersectsBox(bounds)) return;

      mirror.position.copy(camera.position);
      mirror.position.y = 2 * planeHeight - mirror.position.y;
      camera.getWorldDirection(forward).reflect(upward);
      mirror.up.copy(upward).applyQuaternion(camera.quaternion).reflect(upward);
      mirror.lookAt(look.copy(mirror.position).add(forward));
      mirror.far = camera.far;
      mirror.updateMatrixWorld(true);
      mirror.projectionMatrix.copy(camera.projectionMatrix);
      textureProjection.value.copy(projectionToTexture)
        .multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse);

      // Move the reflection camera’s near plane to the floor. The original
      // camera and all furniture matrices remain untouched.
      clipPlane.set(upward, -planeHeight - 0.002).applyMatrix4(mirror.matrixWorldInverse);
      clip.set(clipPlane.normal.x, clipPlane.normal.y, clipPlane.normal.z, clipPlane.constant);
      const elements = mirror.projectionMatrix.elements;
      farCorner.set(
        (Math.sign(clip.x) + elements[8]) / elements[0],
        (Math.sign(clip.y) + elements[9]) / elements[5],
        -1,
        (1 + elements[10]) / elements[14],
      );
      const divisor = clip.dot(farCorner);
      if (Math.abs(divisor) < 0.00001) return;
      clip.multiplyScalar(2 / divisor);
      [elements[2], elements[6], elements[10], elements[14]] = [clip.x, clip.y, clip.z + 1, clip.w];
      mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();

      const currentTarget = renderer.getRenderTarget();
      const currentVisibility = receivers.map((receiver) => receiver.visible);
      receivers.forEach((receiver) => { receiver.visible = false; });
      try {
        renderer.setRenderTarget(target);
        renderer.render(world, mirror);
        visible.value = 1;
      } finally {
        renderer.setRenderTarget(currentTarget);
        receivers.forEach((receiver, index) => { receiver.visible = currentVisibility[index]; });
      }
    },

    dispose() {
      target.dispose();
      for (const [material, { compile, program }] of previousMaterials) {
        material.onBeforeCompile = compile;
        material.customProgramCacheKey = program;
      }
    },
  };
}
