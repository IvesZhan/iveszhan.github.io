// The floor PNG contains linear visibility in RGB. The reflection archive stores
// the exact prefiltered half-float GPU texels, in bottom-up texture row order.
import * as THREE from "./vendor/three.module.min.js";

async function loadReflections(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("无法读取反射贴图");
  const blob = await response.blob();
  const magic = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  const buffer = magic[0] === 0x1f && magic[1] === 0x8b
    ? await new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()
    : await blob.arrayBuffer();
  const headerSize = new DataView(buffer).getUint32(0, true);
  const start = 4 + headerSize;
  const index = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, headerSize)));
  for (const [width, height, offset] of Object.values(index)) {
    if (![width, height, offset].every(Number.isSafeInteger) || width <= 0 || height <= 0 ||
        offset < 0 || (start + offset) % 2 || start + offset + width * height * 8 > buffer.byteLength)
      throw new Error("反射贴图数据不完整");
  }
  return position => {
    const entry = index[position.join(",")];
    if (!entry) return null;
    const [width, height, offset] = entry;
    const pixels = new Uint16Array(buffer, start + offset, width * height * 4);
    const texture = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
    texture.mapping = THREE.CubeUVReflectionMapping;
    texture.colorSpace = THREE.LinearSRGBColorSpace;
    texture.minFilter = texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  };
}

export async function loadBakedLighting(files, modelUrl) {
  if (!files) return {};
  const [floor, reflectionAt] = await Promise.all([
    new THREE.TextureLoader().loadAsync(new URL(files.floorContact, modelUrl).href).catch(() => null),
    loadReflections(new URL(files.reflections, modelUrl)).catch(() => null),
  ]);
  if (floor) {
    floor.generateMipmaps = false;
    floor.minFilter = THREE.LinearFilter;
  }
  return {floor, reflectionAt};
}
