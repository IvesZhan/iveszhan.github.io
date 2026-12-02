// The pigment sits in the oak pores. Mix in linear light before the room's
// diffuse and specular lighting so the finish works in both shade and sun.
export function applyWoodWash(THREE, material, pigment, coverage) {
  const previous = material.onBeforeCompile;
  const priorKey = material.customProgramCacheKey();
  const color = new THREE.Color(pigment);
  material.customProgramCacheKey = () => priorKey + ":wood-wash";
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.uniforms.woodWash = { value: new THREE.Vector4(color.r, color.g, color.b, coverage) };
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec4 woodWash;")
      .replace("#include <map_fragment>", "#include <map_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb, woodWash.rgb, woodWash.a);");
  };
}
