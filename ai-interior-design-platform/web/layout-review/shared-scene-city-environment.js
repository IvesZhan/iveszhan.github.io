// The V2 surround has a calibrated perspective crop toward the river. Preserve
// that bearing; the other sides use the source's equirectangular projection.
function fitCityProjection(THREE, geometry) {
  geometry.computeBoundingSphere();
  const {center} = geometry.boundingSphere;
  const point = new THREE.Vector3();
  const positions = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < positions.count; ++i) {
    point.fromBufferAttribute(positions, i).sub(center).normalize();
    const azimuth = Math.atan2(-point.x, point.z);
    // Keep the registered river view. Spread its horizontal offset across the
    // rest of the dome; ending the blend at 108° compressed side-view UVs to
    // 23% of the source angular scale and smeared buildings through side panes.
    const preserved = 1 - THREE.MathUtils.smoothstep(Math.abs(azimuth), Math.PI * 0.30, Math.PI);
    const registeredHeight = 1 - THREE.MathUtils.smoothstep(Math.abs(azimuth), Math.PI * 0.30, Math.PI * 0.60);
    if (preserved === 1) continue;
    const registeredU = uv.getX(i);
    let longitude = 0.5 + azimuth / (2 * Math.PI);
    // The two vertices at the wrap share a position but not their UV.
    longitude += Math.round(registeredU - longitude);
    const latitude = Math.acos(THREE.MathUtils.clamp(point.y, -1, 1)) / Math.PI;
    uv.setXY(i, THREE.MathUtils.lerp(longitude, registeredU, preserved),
      THREE.MathUtils.lerp(latitude, uv.getY(i), registeredHeight));
  }
  uv.needsUpdate = true;
}

// Join only the two narrow strips of city at the north meridian. A least-cost
// boundary follows similar pixels down the skyline instead of double-exposing
// façades through a wide crossfade.
function joinNorthMeridian(texture, THREE) {
  const source = texture.image;
  const width = source.width, height = source.height;
  if (width < 256 || width !== height * 2) return;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", {willReadFrequently: true});
  if (!ctx) return;
  ctx.drawImage(source, 0, 0);
  const strip = Math.max(8, Math.round(width * 0.012));
  const left = ctx.getImageData(0, 0, strip, height);
  const right = ctx.getImageData(width - strip, 0, strip, height);
  const span = 2 * strip;
  const leftColumn = [], rightColumn = [];
  for (let x = 0; x < span; ++x) {
    const u = x / (span - 1);
    leftColumn.push(Math.round(u * u * (strip - 1)));
    rightColumn.push(Math.round(u * (2 - u) * (strip - 1)));
  }
  const history = new Int8Array(span * height);
  let previous = new Float32Array(span), current = new Float32Array(span);
  const margin = Math.ceil(span / 5);
  const end = span - margin;
  for (let y = 0; y < height; ++y) {
    for (let x = margin; x < end; ++x) {
      const a = 4 * (y * strip + leftColumn[x]);
      const b = 4 * (y * strip + rightColumn[x]);
      let best = x;
      if (x > margin && previous[x-1] + 3 < previous[best]) best = x-1;
      if (x+1 < end && previous[x+1] + 3 < previous[best]) best = x+1;
      let difference = 0;
      for (let c = 0; c < 3; ++c) difference += Math.abs(left.data[a+c] - right.data[b+c]);
      current[x] = previous[best] + difference + 3 * Math.abs(best-x);
      history[y * span + x] = best-x;
    }
    [current, previous] = [previous, current];
  }
  let boundary = margin;
  for (let x = margin+1; x < end; ++x) if (previous[x] < previous[boundary]) boundary = x;
  const joined = ctx.createImageData(span, height);
  for (let y = height-1; y >= 0; --y) {
    for (let x = 0; x < span; ++x) {
      const a = 4 * (y * strip + leftColumn[x]), b = 4 * (y * strip + rightColumn[x]);
      const at = 4 * (y * span + x), mix = THREE.MathUtils.smoothstep(x-boundary, -2, 2);
      for (let c = 0; c < 3; ++c) joined.data[at+c] = THREE.MathUtils.lerp(right.data[b+c], left.data[a+c], mix);
      joined.data[at+3] = 255;
    }
    boundary += history[y * span + boundary];
  }
  ctx.putImageData(joined, width-strip, 0, 0, 0, strip, height);
  ctx.putImageData(joined, -strip, 0, strip, 0, strip, height);
  texture.source = new THREE.Source(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.needsUpdate = true;
}

export function fitCityEnvironment(THREE, model) {
  model.traverse(node => {
    if (!node.isMesh || node.userData.exterior_projection !== "equirectangular surround" ||
        node.userData.correctedCityProjection || !node.material.map) return;
    fitCityProjection(THREE, node.geometry);
    joinNorthMeridian(node.material.map, THREE);
    node.userData.correctedCityProjection = true;
  });
}
