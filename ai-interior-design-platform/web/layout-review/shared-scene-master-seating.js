// Upholster the two seats from their fixed workbench footprints. +Z faces forward.
// Cushion coordinates are a dressmaker's flat pattern: X/Y on the face, Z loft.
function cushion(T, width, height, depth, corner, fabric, thread, name, shape) {
  const vertices = [], uvs = [], faces = [], frontSeam = [], rearSeam = [];
  const steps = 96;
  const layers = [
    [.50, -.504], [.22, -.502], [.014, -.50], [.006, -.44], [.001, -.27], [0, -.10],
    [.001, .14], [.003, .30], [.008, .409], [.014, .46], [.026, .485], [.045, .495],
    [.22, .50], [.50, .50],
  ];
  function sample(x, y, z) {
    const point = new T.Vector3(x, y, z);
    shape?.(point);
    return point;
  }
  for (const [row, [inset, loft]] of layers.entries()) {
    const inner = row < 2 || row >= layers.length-2;
    const border = row < 2 ? .014 : .045;
    const x = inner ? (width/2-border)*(1-inset) : width/2-inset;
    const y = inner ? (height/2-border)*(1-inset) : height/2-inset;
    const r = Math.min(inner ? corner*(1-inset) : corner-inset*.48, x*.85, y*.85);
    const path = new T.Shape();
    path.moveTo(-x + r, -y); path.lineTo(x - r, -y); path.quadraticCurveTo(x, -y, x, -y + r);
    path.lineTo(x, y - r); path.quadraticCurveTo(x, y, x-r, y);
    path.lineTo(-x+r, y); path.quadraticCurveTo(-x, y, -x, y-r);
    path.lineTo(-x, -y+r); path.quadraticCurveTo(-x, -y, -x+r, -y);
    const points = path.getSpacedPoints(steps);
    for (let i = 0; i < steps; i++) {
      const p = points[i], previous = points[(i+steps-1)%steps], next = points[(i+1)%steps];
      const point = sample(p.x, p.y, depth*loft);
      vertices.push(point.x, point.y, point.z);
      // Lay the boxing over the side before meeting the face. The weave therefore
      // follows the round-over instead of stretching down a vertical UV line.
      const normal = new T.Vector2(next.y-previous.y, previous.x-next.x).normalize();
      const returnWidth = inner ? 0 : depth * (.50 - Math.abs(loft));
      uvs.push((p.x + normal.x*returnWidth)/.31, (p.y + normal.y*returnWidth)/.31);
      if (row === 9) frontSeam.push(point);
      if (row === 2) rearSeam.push(point);
      if (!row) continue;
      const a=(row-1)*steps+i, b=(row-1)*steps+(i+1)%steps;
      faces.push(a,b,a+steps,b,b+steps,a+steps);
    }
  }
  const first = vertices.length/3 - steps;
  const center = vertices.length/3;
  const frontCenter = sample(0, 0, depth*.50), rearCenter = sample(0, 0, -depth*.50);
  vertices.push(...frontCenter.toArray(), ...rearCenter.toArray());
  uvs.push(0,0,0,0);
  for (let i=0; i<steps; i++) {
    const next=(i+1)%steps;
    faces.push(first+i,first+next,center,next,i,center+1);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uvs,2));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  const part = new T.Mesh(geometry, fabric);
  part.name = name;
  for (const seam of [frontSeam,rearSeam]) {
    const piping = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(seam,true), steps, .0016, 6, true), thread);
    piping.name = "同色包芯嵌线";
    part.add(piping);
  }
  return part;
}

// Turn each tapered leg as one smooth shank, with a discreet felt glide against
// the actual floor. Profiles and UV coordinates stay in metres along the grain.
function oakLeg(T, group, oak, felt, bottom, top, radius) {
  const a = new T.Vector3(...bottom), b = new T.Vector3(...top);
  const direction = b.clone().sub(a), length = direction.length();
  const profile = [[.63,0],[.70,.002],[.84,.012],[.87,.032],
    [.96,length*.44],[1,length-.016],[.98,length]];
  const geometry = new T.LatheGeometry(profile.map(([r,y]) => new T.Vector2(r*radius,y)), 28);
  const uv = geometry.attributes.uv;
  for (let i=0; i<uv.count; ++i) {
    uv.setXY(i,uv.getX(i)*Math.PI*2*radius/.7,geometry.attributes.position.getY(i)/.7);
  }
  const leg = new T.Mesh(geometry,oak);
  leg.name = "白橡木锥脚";
  leg.position.copy(a);
  leg.quaternion.setFromUnitVectors(new T.Vector3(0,1,0), direction.normalize());
  group.add(leg);
  const glide = new T.Mesh(new T.CylinderGeometry(radius*.65,radius*.60,.004,20),felt);
  glide.name = "椅脚底毡";
  glide.position.set(a.x,.002,a.z);
  group.add(glide);
}

export function fitMasterSeating(T, items, names, materials, place) {
  const cloth = (materials.get("XHome study · almond linen cushion") ?? materials.get("V2 furniture · 亚麻软包") ?? new T.MeshPhysicalMaterial()).clone();
  cloth.name = "主卧 · 杏灰细麻混纺";
  cloth.color.setHex(cloth.map ? 0xf5ede1 : 0xd8cbb8);
  cloth.roughness = .90;
  cloth.normalScale?.setScalar(.38);
  cloth.sheen=.24; cloth.sheenRoughness=.90;
  const stitch = new T.MeshStandardMaterial({name:"主卧 · 椅面缝线",color:0xb8a78f,roughness:.92});
  const oak = (materials.get("V2 furniture · 淡杏橡木") ?? new T.MeshStandardMaterial()).clone();
  oak.name="主卧 · 蜂蜡白橡木椅脚"; oak.color.setHex(0xbca383); oak.roughness=.59;
  const felt = new T.MeshStandardMaterial({color:0x837d71,roughness:.96});

  for (const id of ["v2-master-window-chair","v2-master-dressing-stool"]) {
    const item = items.get(id);
    if (!item) continue;
    for (const original of names.values()) {
      if (original.isMesh && original.userData.v2_item_id === id) original.visible=false;
    }
    const group = place(id);
    const {widthM:w,depthM:d,heightM:h} = item;
    const chair = id === "v2-master-window-chair";
    const seatTop = chair ? h*.55 : h;
    const seatDepth = chair ? .092 : .082;
    const seatWidth = chair ? w-.065 : w;
    const seatLength = chair ? d*.865 : d;
    const seat = cushion(T,seatWidth,seatLength,seatDepth,.064,cloth,stitch,
      chair ? "窗椅 · 弧边软席" : "梳妆凳 · 软包坐面", point => {
        // A broad pressure hollow leaves the rolled front edge full.
        if (point.z > .01) point.z -= .006*Math.exp(-((point.x/(seatWidth*.33))**2+(point.y/(seatLength*.30))**2));
      });
    seat.rotation.x=-Math.PI/2;
    seat.position.set(0,seatTop-seatDepth*.5,chair ? .020 : 0);
    group.add(seat);

    for (const side of [-1,1]) for (const end of [-1,1]) {
      const top = [side*w*.36,seatTop-seatDepth+.011,end*d*.35];
      const bottom = [side*(w/2-.042),.003,end*(d/2-.039)];
      oakLeg(T,group,oak,felt,bottom,top,chair ? .021 : .017);
    }

    if (!chair) continue;
    const backWidth = w-.009, backHeight = h-seatTop+.029;
    const back = cushion(T,backWidth,backHeight,.078,.056,cloth,stitch,"窗椅 · 围合软靠背", point => {
      const t = point.x/(backWidth*.5);
      point.z += .043*t*t - .105*point.y;
      point.y -= .006*t*t;
    });
    back.position.set(0, h-backHeight*.5, -d*.383);
    group.add(back);

    for (const side of [-1,1]) {
      const length=d*.75;
      const arm = cushion(T,length,.175,.063,.046,cloth,stitch,"窗椅 · 软包扶手", point => {
        const along = point.x/length;
        point.y += side*along*.033;
        point.z += .009*along*along;
      });
      arm.rotation.y=side*Math.PI/2;
      arm.position.set(side*(w*.5-.035),seatTop+.052,-.004);
      group.add(arm);
    }
  }
}
