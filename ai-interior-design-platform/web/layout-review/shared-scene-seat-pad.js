// Sewn seat and back cushions follow the dimensions and local axes of the
// workbench chair. The back cups its sitter, with the greatest depth at the sides.
export function tailorStudyPad(T, pad, seat, thread) {
  pad.geometry.computeBoundingBox();
  const box = pad.geometry.boundingBox, size = box.getSize(new T.Vector3());
  const center = box.getCenter(new T.Vector3());
  const height = seat ? size.z : size.y, thickness = seat ? size.y : size.z;
  const positions = [], indices = [], perimeter = [];
  const rings = 24, steps = 72;
  function softened(value, exponent) {
    return Math.sign(value) * Math.pow(Math.abs(value), exponent);
  }
  for (let j = 0; j <= rings; j++) {
    const latitude = (j / rings - .5) * Math.PI;
    const radius = Math.pow(Math.max(0, Math.cos(latitude)), .48);
    for (let i = 0; i < steps; i++) {
      const angle = i * 2 * Math.PI / steps;
      const u = radius * softened(Math.cos(angle), .43);
      const v = radius * softened(Math.sin(angle), .43);
      const crown = thickness * .5 * softened(Math.sin(latitude), .72);
      const bend = seat ? -.008 * (1-u*u) * (1-v*v) : .029 * u*u + .008 * v;
      const pt = seat ? new T.Vector3(u*size.x/2, crown+bend, -v*height/2)
        : new T.Vector3(u*size.x/2, v*height/2, crown+bend);
      pt.add(center);
      positions.push(pt.x,pt.y,pt.z);
      if (j === rings / 2) perimeter.push(pt);
      if (j < rings) {
        const a = j*steps+i, b = j*steps+(i+1)%steps;
        indices.push(a,b,a+steps,b,b+steps,a+steps);
      }
    }
  }
  const shell = new T.BufferGeometry();
  shell.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  shell.setIndex(indices);
  shell.computeVertexNormals();
  pad.geometry = shell;
  const edge = new T.CatmullRomCurve3(perimeter,true);
  const welt = new T.Mesh(new T.TubeGeometry(edge,steps*2,.0017,6,true),thread);
  welt.name = "儿童书椅 · 同色滚边";
  pad.add(welt);
}
