// Integrate the fraction of diffuse skylight blocked by the placed furniture.
// All samples use metres in the room, so a camera move costs no extra passes.
import * as THREE from "./vendor/three.module.min.js";

export function bakeFloorOcclusion(renderer, model, bounds) {
  const range = new THREE.Vector4(...bounds);
  const width = Math.ceil((range.z - range.x) * 72);
  const height = Math.ceil((range.w - range.y) * 72);
  if (Math.min(width, height) < 1 || Math.max(width, height) > 1536) return null;
  const sampleCount = 32;
  const ray = new THREE.Vector2();
  const silhouette = new THREE.ShaderMaterial({
    uniforms: { extent: { value: range }, ray: { value: ray } },
    side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: `
      uniform vec4 extent;
      uniform vec2 ray;
      varying float altitude;
      void main() {
        vec3 point = (modelMatrix * vec4(position, 1.0)).xyz;
        altitude = point.y;
        vec2 uv = (point.xz - ray * altitude - extent.xy) / (extent.zw - extent.xy);
        gl_Position = vec4(2.0 * uv - 1.0, 0.0, 1.0);
      }`,
    fragmentShader: `
      varying float altitude;
      uniform vec2 ray;
      void main() {
        if (altitude < 0.001) discard;
        float distanceM = altitude * length(vec3(ray, 1.0));
        gl_FragColor = vec4(1.0 - smoothstep(0.05, 1.5, distanceM));
      }`,
  });
  const casters = new THREE.Scene();
  const box = new THREE.Box3();
  model.updateMatrixWorld(true);
  model.traverseVisible((mesh) => {
    if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh) return;
    let furniture = mesh;
    while (furniture && !furniture.userData.v2_item_id && !furniture.userData.decor_parent_v2_item_id) {
      furniture = furniture.parent;
    }
    if (!furniture) return;
    if ([].concat(mesh.material).every((m) => m.transparent || m.isMeshBasicMaterial || m.userData.floorOcclusion)) return;
    mesh.geometry.computeBoundingBox();
    box.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
    if (box.min.y > 1.5 || box.max.x < range.x - 1.5 || box.min.x > range.z + 1.5 ||
        box.max.z < range.y - 1.5 || box.min.z > range.w + 1.5) return;
    const proxy = new THREE.Mesh(mesh.geometry, silhouette);
    proxy.matrixAutoUpdate = false;
    proxy.matrix.copy(mesh.matrixWorld);
    proxy.frustumCulled = false;
    casters.add(proxy);
  });
  const options = { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const mask = new THREE.WebGLRenderTarget(width, height, options);
  const average = new THREE.WebGLRenderTarget(width, height, options);
  const copy = new THREE.ShaderMaterial({
    uniforms: { mask: { value: mask.texture }, weight: { value: 1 / sampleCount } },
    vertexShader: "varying vec2 coord; void main(){ coord=uv; gl_Position=vec4(position.xy,0.,1.); }",
    fragmentShader: "uniform sampler2D mask; uniform float weight; varying vec2 coord; void main(){ gl_FragColor=vec4(texture2D(mask,coord).r * weight); }",
    transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor, depthTest: false, depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), copy);
  quad.frustumCulled = false;
  const sum = new THREE.Scene();
  sum.add(quad);
  const camera = new THREE.Camera();
  const savedColor = renderer.getClearColor(new THREE.Color());
  const savedAlpha = renderer.getClearAlpha();
  const savedTarget = renderer.getRenderTarget();
  const autoClear = renderer.autoClear;
  try {
    renderer.autoClear = false;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(average);
    renderer.clearColor();
    for (let i = 0; i < sampleCount; i++) {
      const u = (i + 0.5) / sampleCount;
      const slope = Math.sqrt(u / (1 - u));
      const angle = i * Math.PI * (3 - Math.sqrt(5));
      ray.set(slope * Math.cos(angle), slope * Math.sin(angle));
      renderer.setRenderTarget(mask);
      renderer.clearColor();
      renderer.render(casters, camera);
      renderer.setRenderTarget(average);
      renderer.render(sum, camera);
    }
  } catch (error) {
    average.dispose();
    throw error;
  } finally {
    renderer.setRenderTarget(savedTarget);
    renderer.setClearColor(savedColor, savedAlpha);
    renderer.autoClear = autoClear;
    silhouette.dispose();
    copy.dispose();
    quad.geometry.dispose();
    mask.dispose();
  }
  return average;
}

export function applyGroundContact(THREE, material) {
  const contact = {
    texture: { value: null },
    extent: { value: new THREE.Vector4(0, 0, 1, 1) },
  };
  material.userData.floorOcclusion = contact;
  material.customProgramCacheKey = () => "cream-ground-contact";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.floorOcclusion = contact.texture;
    shader.uniforms.floorExtent = contact.extent;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vPavingMeters;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPavingMeters = (modelMatrix * vec4(position, 1.0)).xz;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vPavingMeters; uniform sampler2D floorOcclusion; uniform vec4 floorExtent;")
      .replace("#include <aomap_fragment>", `#include <aomap_fragment>
        vec2 uvFloor = (vPavingMeters - floorExtent.xy) / (floorExtent.zw - floorExtent.xy);
        if (all(greaterThanEqual(uvFloor, vec2(0.0))) && all(lessThanEqual(uvFloor, vec2(1.0)))) {
          reflectedLight.indirectDiffuse *= 1.0 - 0.88 * texture2D(floorOcclusion, uvFloor).r;
        }`);
  };
}
