// The visible panorama needs much more angular detail than the diffuse HDR
// probe. Sample the photograph directly, without a prefiltered cube map.
export const WINDOW_EXTERIOR_YAW = 0.83;

export function createWindowExterior(THREE, renderer, scene, { yaw = WINDOW_EXTERIOR_YAW, invalidate } = {}) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: false,
    uniforms: {
      panorama: { value: null },
      bearing: { value: new THREE.Vector2(Math.cos(yaw), Math.sin(yaw)) },
    },
    vertexShader: `
      varying vec3 heading;
      void main() {
        heading = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = clip.xyww;
      }`,
    fragmentShader: `
      #include <common>
      varying vec3 heading;
      uniform vec2 bearing;
      uniform sampler2D panorama;
      void main() {
        vec3 d = normalize(heading);
        vec3 ray = vec3(bearing.x*d.x - bearing.y*d.z, d.y, bearing.y*d.x + bearing.x*d.z);
        gl_FragColor = texture2D(panorama, equirectUv(ray));
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), material);
  sky.name = "通用户外日景";
  sky.frustumCulled = false;
  sky.renderOrder = -1000;
  sky.visible = false;
  sky.userData.excludeWalkOcclusion = true;
  scene.add(sky);
  let enabled = false, disposed = false, loading;
  return {
    setVisible(value) {
      enabled = value;
      sky.visible = enabled && Boolean(material.uniforms.panorama.value);
      if (!enabled || disposed || loading) return;
      const fullSize = renderer.capabilities.maxTextureSize >= 8192 && !window.matchMedia("(pointer: coarse)").matches;
      const size = fullSize ? "8k" : "4k";
      const url = new URL(`./assets/environment/kloofendal-view-${size}.webp`, import.meta.url);
      loading = new THREE.TextureLoader().loadAsync(url.href).then(texture => {
        if (disposed) { texture.dispose(); return; }
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = THREE.RepeatWrapping;
        material.uniforms.panorama.value = texture;
        sky.visible = enabled;
        invalidate?.();
      }).catch(() => { /* Neutral daylight remains visible while offline. */ });
    },
    ready() { return loading; },
    dispose() {
      disposed = true;
      sky.removeFromParent();
      material.uniforms.panorama.value?.dispose();
      sky.geometry.dispose();
      material.dispose();
    },
  };
}
