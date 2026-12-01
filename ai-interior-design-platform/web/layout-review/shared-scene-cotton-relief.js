// Atlas rectangles follow the cutting patterns in build_master_cotton_relief.py.
// Each layer's original UVs describe the cloth before it was draped, in 28 cm tiles.
const patterns = {
  Duvet:    [0, 0, 2048, 1440, -1.30, 1.30, -.66, 1.34],
  Turnback: [0, 1440, 2048, 240, -1.30, 1.30, -.64, -.10],
  leftCase: [0, 1680, 1024, 368, -.46, .46, -.27, .27],
  rightCase:[1024, 1680, 1024, 368, -.46, .46, -.27, .27],
};

export async function loadCottonRelief(T) {
  const url = new URL("./assets/finishes/master-cotton-relief.png", import.meta.url);
  const texture = await new T.TextureLoader().loadAsync(url.href).catch(() => null);
  if (texture) {
    texture.flipY = false;
    texture.anisotropy = 8;
  }
  return texture;
}

export function applyCottonRelief(T, material, texture, layer) {
  if (!texture || !material.normalMap || !patterns[layer]) return;
  const [x,y,w,h,xmin,xmax,zmin,zmax] = patterns[layer];
  const sx = w/2048/(xmax-xmin), sz = h/2048/(zmax-zmin);
  const transform = new T.Vector4(.28*sx, .28*sz, x/2048-xmin*sx, y/2048-zmin*sz);
  const previous = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + ":cotton-relief";
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.uniforms.cottonPattern = {value: texture};
    shader.uniforms.cottonCut = {value: transform};
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform vec4 cottonCut; varying vec2 vCottonPattern;")
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvCottonPattern = uv*cottonCut.xy + cottonCut.zw;");
    const normals = T.ShaderChunk.normal_fragment_maps.replace("mapN.xy *= normalScale;", `
      vec3 crease = texture2D(cottonPattern, vCottonPattern).rgb * 2.0 - 1.0;
      mapN.xy = mapN.xy * normalScale + mapN.z * crease.xy / max(crease.z, .15);
    `);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D cottonPattern; varying vec2 vCottonPattern;")
      .replace("#include <normal_fragment_maps>", normals);
  };
  // This additional sampler is released by the scene's texture disposal pass.
  material.cottonPattern = texture;
}
