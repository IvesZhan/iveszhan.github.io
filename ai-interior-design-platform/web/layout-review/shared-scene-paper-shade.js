// Reshape the dining pendant within its installed envelope. The paper bows
// slightly between its hoops, which also cast a soft line through the paper.
export function fitDiningPaperShade(T, shade) {
  shade.geometry.computeBoundingBox();
  const box = shade.geometry.boundingBox;
  const center = box.getCenter(new T.Vector3()), size = box.getSize(new T.Vector3());
  const points = [], tint = [], indices = [];
  const pearl = new T.Color(0xfff4e6), rib = new T.Color(0xb3a18b), dye = new T.Color();
  const rows = 132, sides = 96;
  for (let row = 0; row <= rows; row++) {
    const t = row/rows;
    const theta = .118 + (Math.PI - .125)*t;
    for (let col = 0; col < sides; col++) {
      const phi = col/sides*2*Math.PI;
      const course = t*11 + .038*Math.sin(3*phi + 2*t) * Math.sin(Math.PI*t);
      const gap = course - Math.round(course);
      const hoop = Math.exp(-gap*gap/.019);
      const radius = Math.pow(Math.sin(theta),.82)*(1-.011*hoop);
      const y = -Math.sign(Math.cos(theta))*Math.pow(Math.abs(Math.cos(theta)),.88);
      points.push(center.x + size.x*.5*radius*Math.sin(phi), center.y + size.y*.5*y,
        center.z + size.z*.5*radius*Math.cos(phi));
      dye.copy(pearl).lerp(rib,.24*hoop + .024*(1+Math.cos(8*phi)));
      tint.push(dye.r,dye.g,dye.b);
      if (row < rows) {
        const a = row*sides+col, b = row*sides+(col+1)%sides;
        indices.push(a,b,a+sides,b,b+sides,a+sides);
      }
    }
  }
  const shell = new T.BufferGeometry();
  shell.setAttribute("position",new T.Float32BufferAttribute(points,3));
  shell.setAttribute("color",new T.Float32BufferAttribute(tint,3));
  shell.setIndex(indices);
  shell.computeVertexNormals();
  shade.geometry = shell;
  shade.material = new T.MeshStandardMaterial({name:"餐厅 · 暖白环骨纸罩",vertexColors:true,
    side:T.DoubleSide,roughness:.94,emissive:0xffe8cb,emissiveIntensity:.16});
}
