// Incoming light through an opening also lights the rest of the room
// after striking the plaster, ceiling and floor. Integrate that first diffuse
// bounce in scene metres. The walk samples the result at any camera position.
import { containsPoint } from "./scene.js";

const spacing = 0.44;
const plaster = [0.74, 0.7, 0.63];
const oak = [0.44, 0.35, 0.27];
const ceiling = [0.84, 0.82, 0.78];
const skyTint = [0.91, 0.97, 1.0];

export function skySegments(opening) {
  const points = opening.curve?.points;
  if (!points) return [opening.segment];
  const segments = [];
  // Four spans reproduce a quarter-circle to within 12 mm at a 600 mm radius.
  const spans = Math.min(4, points.length - 1);
  for (let i = 0; i < spans; i++) {
    const start = Math.round((i * (points.length - 1)) / spans);
    const end = Math.round(((i + 1) * (points.length - 1)) / spans);
    segments.push([points[start], points[end]]);
  }
  return [...segments, opening.segment];
}

function buildSkySamples(windows) {
  const samples = [];
  for (const { edge, sky } of windows) {
    const dx = edge.z - edge.x,
      dz = edge.w - edge.y;
    const length = Math.hypot(dx, dz),
      height = sky.y - sky.x;
    const columns = Math.max(1, Math.ceil(length / spacing)),
      rows = Math.ceil(height / spacing);
    for (let i = 0; i < columns; i++)
      for (let j = 0; j < rows; j++) {
        const u = (i + 0.5) / columns;
        samples.push({
          x: edge.x + u * dx,
          y: sky.x + ((j + 0.5) / rows) * height,
          z: edge.y + u * dz,
          nx: -dz / length,
          nz: dx / length,
          area: (length * height) / (columns * rows),
          radiance: sky.w / Math.PI,
        });
      }
  }
  return samples;
}

function coversSurface(item, x, y, z) {
  if (y < item.bottomM - 0.03 || y > item.bottomM + item.heightM + 0.03) return false;
  const dx = x - item.center[0],
    dz = z - item.center[1];
  const c = Math.cos(item.rotationRad),
    s = Math.sin(item.rotationRad);
  return Math.abs(c * dx - s * dz) < item.widthM / 2 + 0.03 && Math.abs(s * dx + c * dz) < item.depthM / 2 + 0.03;
}

export function buildRoomBounce(scene, room, windows, ceilingLight) {
  const apertures = scene.openings.filter((opening) => opening.roomIds.includes(room.id));
  const furniture = scene.items.filter((item) => item.roomId === room.id);
  const wallHeights = apertures.map((o) => scene.walls.find((w) => w.id === o.wallId)?.heightM || 0);
  const height = Math.max(...wallHeights);
  if (!height || !windows.length) return null;
  const samples = buildSkySamples(windows);
  const patches = [];
  const lampColor = ceilingLight?.color.toArray();
  function add(x, y, z, nx, ny, nz, area, albedo) {
    if (furniture.some((item) => coversSurface(item, x + nx * 0.09, y + ny * 0.04, z + nz * 0.09))) return;
    let incident = 0;
    for (const pane of samples) {
      const dx = pane.x - x,
        dy = pane.y - y,
        dz = pane.z - z;
      const distance2 = dx * dx + dy * dy + dz * dz;
      const projection = Math.max(0, nx * dx + ny * dy + nz * dz) * Math.abs(pane.nx * dx + pane.nz * dz);
      incident +=
        (pane.radiance * pane.area * projection) / Math.max(distance2 * distance2, (pane.area / Math.PI) ** 2);
    }
    // The downward diffuser lights the walls and floor first. Only that
    // reflected light belongs in the field; the live area light supplies direct light.
    let lampIncident = 0;
    if (ceilingLight) {
      const dx = ceilingLight.position.x - x, dy = ceilingLight.position.y - y, dz = ceilingLight.position.z - z;
      const d2 = dx*dx + dy*dy + dz*dz;
      const projected = Math.max(0, nx*dx + ny*dy + nz*dz) * Math.max(0, dy);
      const surface = ceilingLight.width * ceilingLight.height;
      lampIncident = ceilingLight.intensity * surface * projected / Math.max(d2*d2, (surface/Math.PI)**2);
    }
    if (incident + lampIncident <= .001) return;
    const radiance = albedo.map((a, c) => a / Math.PI * (incident * skyTint[c] +
      (lampColor ? lampIncident * lampColor[c] : 0)));
    patches.push({ x, y, z, nx, ny, nz, area, radiance });
  }

  const polygon = room.polygon;
  const xs = polygon.map((p) => p[0]),
    zs = polygon.map((p) => p[1]);
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    z0 = Math.min(...zs),
    z1 = Math.max(...zs);
  const cols = Math.ceil((x1 - x0) / spacing),
    rows = Math.ceil((z1 - z0) / spacing);
  const cellArea = ((x1 - x0) * (z1 - z0)) / (cols * rows);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const x = x0 + ((i + 0.5) * (x1 - x0)) / cols,
        z = z0 + ((j + 0.5) * (z1 - z0)) / rows;
      if (!containsPoint([x, z], polygon)) continue;
      add(x, 0, z, 0, 1, 0, cellArea, oak);
      add(x, height, z, 0, -1, 0, cellArea, ceiling);
    }
  // A window, door or glass return is never a secondary plaster emitter.
  const holes = apertures.flatMap((o) =>
    skySegments(o).map(([a, b]) => {
      const dx = b[0] - a[0],
        dz = b[1] - a[1],
        length = Math.hypot(dx, dz);
      return { a, nx: dx / length, nz: dz / length, length, y0: o.sillM, y1: o.sillM + o.heightM };
    }),
  );
  for (let i = 0; i < polygon.length; i++) {
    const [ax, az] = polygon[i],
      [bx, bz] = polygon[(i + 1) % polygon.length];
    const dx = bx - ax,
      dz = bz - az,
      length = Math.hypot(dx, dz);
    if (length < 0.001) continue;
    const cx = (ax + bx) / 2,
      cz = (az + bz) / 2;
    const side = containsPoint([cx - (dz / length) * 0.015, cz + (dx / length) * 0.015], polygon) ? 1 : -1;
    const across = Math.ceil(length / spacing),
      up = Math.ceil(height / spacing);
    for (let k = 0; k < across; k++)
      for (let j = 0; j < up; j++) {
        const x = ax + ((k + 0.5) / across) * dx,
          y = ((j + 0.5) / up) * height,
          z = az + ((k + 0.5) / across) * dz;
        const inOpening = holes.some((h) => {
          const rx = x - h.a[0],
            rz = z - h.a[1],
            projection = rx * h.nx + rz * h.nz;
          return (
            y >= h.y0 &&
            y <= h.y1 &&
            projection >= -0.01 &&
            projection <= h.length + 0.01 &&
            Math.abs(rx * h.nz - rz * h.nx) < 0.035
          );
        });
        if (!inOpening)
          add(x, y, z, (-side * dz) / length, 0, (side * dx) / length, (length * height) / (across * up), plaster);
      }
  }

  // First-order coefficients of max(dot(n, wi), 0), evaluated at two heights.
  return (x, y, z) => {
    const result = new Float32Array(12);
    for (const patch of patches) {
      const dx = patch.x - x,
        dy = patch.y - y,
        dz = patch.z - z;
      const distance2 = dx * dx + dy * dy + dz * dz;
      if (distance2 < 1e-6) continue;
      const distance = Math.sqrt(distance2);
      const facing = Math.max(0, -(dx * patch.nx + dy * patch.ny + dz * patch.nz) / distance);
      const omega = (patch.area * facing) / (distance2 + patch.area / Math.PI);
      for (let c = 0; c < 3; c++) {
        const weight = omega * patch.radiance[c];
        result[c] += 0.25 * weight;
        result[c + 3] += (0.5 * weight * dx) / distance;
        result[c + 6] += (0.5 * weight * dy) / distance;
        result[c + 9] += (0.5 * weight * dz) / distance;
      }
    }
    return result;
  };
}
