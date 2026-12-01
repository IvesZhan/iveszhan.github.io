// A loose Oxford case has a flat sewn border outside the filled pocket.
// The creases converge near the loaded bottom seam; the upper panel lies smooth.
export function makeOxfordPillow(T, size, phase) {
  const width = size.x, depth = size.z * 1.24, loft = size.y * .95;
  const positions = [], uvs = [], indices = [];
  const across = 84, along = 52;
  const gathers = [
    [-.80, .36, .20], [-.66, -.30, .27], [-.43, .16, .15],
    [-.16, -.23, .20], [.16, .35, .19], [.42, -.22, .27], [.70, .20, .20],
  ];
  for (const face of [1, -1]) {
    const first = positions.length / 3;
    for (let j = 0; j <= along; j++) for (let i = 0; i <= across; i++) {
      const u = 2*i/across - 1, v = 2*j/along - 1;
      const x = width*.5*u*(1 - .021*v*v), z = depth*.5*v*(1 - .043*u*u);
      const dx = (1 - Math.abs(u))*width*.5, dz = (1 - Math.abs(v))*depth*.5;
      const edge = Math.min(dx, dz);
      const band = .020 + .002*Math.sin(4*u + 2*v + phase);
      // Seams hold the filling back so that the corners of the case stay thin.
      const profile = d => {
        const t = Math.max(0,d-band)/.032;
        return 1 - (1+t)*Math.exp(-t);
      };
      const filled = Math.sqrt(profile(dx)*profile(dz));
      const selvedge = .009*Math.sin(2.8*u + phase + .8*v)*v*v
        + .004*Math.cos(6*v + phase)*u*u*u;
      const border = .0028*Math.exp(-Math.pow((edge-band)/.0037, 2));
      let height = .0016 + filled*(.009*Math.cos(3*u-.5)*Math.cos(v*1.9) + loft*(face > 0 ? .71 : .30));
      if (face > 0) {
        const fromFoot = depth*.5 - z;
        let slack = 0;
        for (const [base, slope, reach] of gathers) {
          const drift = .030*Math.sin(5*base + phase);
          const offset = x - width*.5*(base+drift) - slope*fromFoot - .24*fromFoot*fromFoot;
          const spread = .006 + fromFoot*.075;
          const distance = offset/spread;
          const fan = Math.exp(-Math.pow(fromFoot/reach, 2)*2.5);
          slack += fan*(.007*Math.exp(-distance*distance)
            - .0035*Math.exp(-Math.pow(distance-1.55, 2)));
        }
        height += filled*(slack - .014*Math.exp(-6*(u-.09*Math.sin(phase))**2-2.6*v*v));
      }
      // The two panels meet on a single edge, outside the pressed seam.
      positions.push(x, selvedge + face*Math.max(.0005,height-border)*Math.min(1,edge/.012), z);
      uvs.push(x/.28, z/.28);
      if (j === along || i === across) continue;
      const a = first + j*(across+1)+i, b = a+across+1;
      if (face > 0) indices.push(a,b,a+1, a+1,b,b+1);
      else indices.push(a,a+1,b, a+1,b+1,b);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uvs,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
