// Bed axes follow the saved model: +X across the mattress, +Z towards its foot.
// Distances and the fabric samples below are in metres.
const gauss = n => Math.exp(-n*n);
const clamp = (x,lo,hi) => Math.min(hi,Math.max(lo,x));

function fabricMesh(T, columns, rows, point, texelSpan) {
  const xyz = [], uv = [], ix = [];
  for (let j=0; j<=rows; ++j) for (let i=0; i<=columns; ++i) {
    const [x,y,z,s,t] = point(i/columns,j/rows);
    xyz.push(x,y,z);
    uv.push(s/texelSpan,t/texelSpan);
    if (i<columns && j<rows) {
      const a = j*(columns+1)+i, b = a+columns+1;
      ix.push(a,b,a+1,a+1,b,b+1);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
  g.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}

function localBounds(T, source, anchor) {
  source.geometry.computeBoundingBox();
  source.updateWorldMatrix(true,false);
  anchor.updateWorldMatrix(true,false);
  const toLocal = anchor.matrixWorld.clone().invert().multiply(source.matrixWorld);
  return source.geometry.boundingBox.clone().applyMatrix4(toLocal);
}

function wrapEdge(distance,edge,radius) {
  const extra = Math.max(0,distance-edge);
  const angle = Math.min(extra/radius,Math.PI/2);
  return [Math.min(distance,edge)+radius*Math.sin(angle),
    radius*(1-Math.cos(angle))+Math.max(0,extra-Math.PI*radius/2)];
}

function dressCover(T,cover,deck,item,fabric,facing,throwFabric,index) {
  cover.geometry.computeBoundingBox();
  const old = cover.geometry.boundingBox;
  const head = old.min.z, foot = deck.max.z;
  const length = foot-head, half = (deck.max.x-deck.min.x)/2, xMid = (deck.max.x+deck.min.x)/2;
  const sideFall = Math.min(.205,half*.26);
  const halfSheet = half+sideFall, endFall=.13;
  const phase = index*.89, mirror = [1,-1,1,-1][index%4];
  function surface(rawX,rawZ) {
    const [span,sideDown] = wrapEdge(Math.abs(rawX),half-.036,.046);
    const [z,footDown] = wrapEdge(rawZ,foot-.028,.036);
    const t = (rawZ-head)/length;
    const x = rawX*mirror;
    // Local compressed seams fan out from one turned-down corner and one
    // foot-side tuck. The broad centre stays plump, with quiet uninterrupted areas.
    const shoulder = gauss((t-.14)/.21);
    const footPull = gauss((t-.73)/.16);
    const ridge = (v,w) => gauss(v/w);
    const diagonal = x-(.43*half-.42*(rawZ-head)+.045*Math.sin(t*6+phase));
    const tuck = x+half*.60-.30*(rawZ-foot)-.043*Math.sin(5*t+phase);
    const wrinkles = shoulder*(.029*ridge(diagonal,.050)-.015*ridge(diagonal-.063,.039)
      +.017*ridge(diagonal+.165+t*.13,.058))
      + footPull*(.028*ridge(tuck,.061)-.013*ridge(tuck+.065,.037));
    const pillowPressure = .013*gauss((t-.02)/.13)*gauss((x+.23*half)/(.55*half));
    const broad = .019*gauss((x-.17*half)/(.65*half))*gauss((t-.48)/.40);
    const body = .028+.028*(1-Math.min(1,Math.abs(rawX/half))**2)+broad+wrinkles-pillowPressure;
    const drop = Math.max(sideDown,footDown)+.14*Math.min(sideDown,footDown);
    const gathered = .006*Math.sin(rawZ*20+2*phase)+.003*Math.cos(rawZ*31-phase);
    const sideWeight = clamp(sideDown/.09,0,1), endWeight=clamp(footDown/.08,0,1);
    const px = xMid+Math.sign(rawX)*(span+sideWeight*gathered);
    return [px, deck.max.y+body-drop, z+.006*endWeight*Math.sin(rawX*18+phase)];
  }
  const rawX = u=>(u*2-1)*halfSheet;
  cover.geometry = fabricMesh(T,104,84,(u,v)=>{
    const x=rawX(u), z=head+(length+endFall)*v;
    return [...surface(x,z),x,z];
  },.40);
  cover.material=fabric;

  function addLayer(name,geometry,material) {
    const sheet = new T.Mesh(geometry,material);
    sheet.name=name;
    sheet.castShadow=sheet.receiveShadow=true;
    cover.add(sheet);
  }
  // Fold the top edge back over the filled quilt. The last rows curl under
  // the lip and touch the body: from the foot it has a real hem silhouette.
  addLayer(item.name+" · 被面翻折",fabricMesh(T,96,26,(u,v)=>{
    const x=rawX(u), lip=head+.19+.032*x/half+.019*Math.sin(x*4+phase);
    const bend=Math.max(0,(v-.86)/.14)*Math.PI;
    const z=head+(lip-head)*Math.min(1,v/.86)+.008*Math.sin(bend);
    const p=surface(x,z);
    p[1]+=.003+.010*Math.sin(Math.min(1,v/.20)*Math.PI/2)+.013*gauss((v-.60)/.20)-.012*(1-Math.cos(bend))/2;
    return [...p,x,z];
  },.40),facing);

  if (item.roomId!=="master" || !throwFabric) return;
  // A loose folded throw occupies one end of the master bed. One edge falls
  // over the duvet while the other rests on top, so it follows the same form.
  addLayer("主卧 · 灰杏针织床尾毯",fabricMesh(T,100,40,(u,v)=>{
    const x=-half*.87+u*(half*.87+halfSheet-.014);
    const z=head+length*.64+.043*x/half+.012*Math.sin(x*9+phase)+v*.36;
    const p=surface(x,z);
    const ridge=gauss((v-.18-.12*u)/.14)*(.012+.015*gauss((u-.55)/.2));
    const roll=.005*gauss((v-.94)/.055)+.004*gauss((v-.025)/.045);
    const sideWeight=clamp((Math.abs(x)-half)/sideFall,0,1);
    p[0]+=Math.sign(x)*sideWeight*.003;
    p[1]+=.006+ridge+roll;
    return [...p,x,z];
  },.28),throwFabric);
}

function pillow(T,part,size,pivotHeight,phase,sleeping,material) {
  const halfX=size.x/2, halfZ=size.z/2;
  const loft = Math.min(sleeping ? .20 : .15, size.y * (sleeping ? 1.35 : 1.19));
  const rings=22, around=96, pos=[],uv=[],indices=[], seam=[];
  const stitched=(radius,theta,top)=>{
    const co=Math.cos(theta),si=Math.sin(theta);
    const x=halfX*Math.sign(co)*Math.abs(co)**.43*radius;
    const z=halfZ*Math.sign(si)*Math.abs(si)**.42*radius;
    // Fill ends a little before the stitched edge. The outer 9–15 mm
    // flange is flattened and wrinkles locally at the pillow's corners.
    const r=Math.min(1,radius/.963);
    const inflate=(1-r**3.9)**.67;
    const shoulder=gauss((radius-.79)/.18);
    const pinch=gauss(Math.sin(theta+.72+phase*.10)*6.3)*shoulder
      +.64*gauss(Math.sin(theta-.84+phase*.08)*8)*shoulder;
    const load=gauss((x/halfX-.10*Math.sin(phase))/.64)*gauss((z/halfZ+.04)/.61);
    const lift=top ? loft*(.67-.12*load-.13*pinch) : -loft*.31;
    const flange=(.007*Math.sin(theta*3+phase)+.003*Math.cos(5*theta))*radius**3;
    return [x,flange+inflate*lift,z];
  };
  for (const top of [true,false]) {
    const first=pos.length/3;
    pos.push(...stitched(0,0,top));uv.push(.5,.5);
    for (let ring=1;ring<=rings;ring++) for(let n=0;n<around;n++) {
      const theta=2*Math.PI*n/around;
      const p=stitched(ring/rings,theta,top);
      pos.push(...p);uv.push(.5+p[0]/.36,.5+p[2]/.36);
      const a=first+1+(ring-1)*around+n, b=first+1+(ring-1)*around+(n+1)%around;
      if (ring===1) indices.push(...(top?[first,b,a]:[first,a,b]));
      else if (top) indices.push(a-around,b-around,a,b-around,b,a);
      else indices.push(a-around,a,b-around,b-around,a,b);
      if (top && ring===rings) seam.push(new T.Vector3(...p));
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(pos,3));
  g.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  g.setIndex(indices);g.computeVertexNormals();
  const trim=new T.TubeGeometry(new T.CatmullRomCurve3(seam,true),around,.0014,4,true);
  const lean=sleeping ? .35+.055*Math.sin(phase) : .57;
  const rumple=.024*Math.sin(phase+0.30);
  g.rotateX(lean);g.rotateY(rumple);trim.rotateX(lean);trim.rotateY(rumple);
  g.computeBoundingBox();
  const adjust=pivotHeight-g.boundingBox.min.y;
  g.translate(0,adjust,0);trim.translate(0,adjust,0);
  part.geometry=g;part.material=material;
  const welt=new T.Mesh(trim,material);welt.name="枕套 · 缝边";part.add(welt);
}

export function dressSavedBeds(T,meshes,beds,layout,cotton) {
  const nameOf=n=>n.userData.name||n.name;
  const saved=new Map((layout?.items||[]).map(i=>[i.id,i]));
  const weave=meshes.find(n=>n.material.name==="XHome · pale oatmeal window linen")?.material.map?.clone();
  if (weave) {
    weave.wrapS=weave.wrapT=T.RepeatWrapping;weave.repeat.set(1,1);weave.offset.set(0,0);
    weave.anisotropy=8;weave.needsUpdate=true;
  }
  const knit=meshes.find(n=>n.material.name.includes("植物纤维针织"))?.material;
  const palette={master:[0xf5eee2,0xfff9ed],guest:[0xebded3,0xfaf4eb],
    flex:[0xd9dfd0,0xf3f3e8],child:[0xd9e5d3,0xfcf7eb]};
  for (const cover of beds) {
    const id=cover.userData.v2_item_id, item=saved.get(id);
    if (!item) continue;
    const parts=meshes.filter(n=>n.userData.v2_item_id===id);
    const mattress=parts.find(n=>/床垫$/.test(nameOf(n)));
    if (!mattress) continue;
    const deck = localBounds(T, mattress, cover);
    const index = Math.max(0, Object.keys(palette).indexOf(item.roomId));
    const [body,lining]=palette[item.roomId]||palette.master;
    const cloth=(cotton||cover.material).clone();
    cloth.name=item.roomId+" · 柔棉被面";
    if (weave) cloth.map=weave;
    cloth.color.setHex(body);cloth.roughness=.89;cloth.normalScale?.setScalar(.27);
    cloth.side=T.DoubleSide;
    const turned=cloth.clone();turned.name=item.roomId+" · 被里";turned.color.setHex(lining);
    let throwFabric;
    if (item.roomId==="master") {
      throwFabric=(knit||cloth).clone();
      throwFabric.name="主卧 · 灰杏针织";throwFabric.color.setHex(knit?0xf7eee0:0xc4b19e);
      throwFabric.side=T.DoubleSide;throwFabric.roughness=.94;
    }
    dressCover(T,cover,deck,item,cloth,turned,throwFabric,index);
    let n=0;
    for (const part of parts) {
      const name=nameOf(part);
      if (/床尾披边|床盖自然垂边|精细翻折|棉被包脚|被角垂褶|临门棉被垂边/.test(name)) part.visible=false;
      const sleeping=/象牙枕(?:\.\d+)?$|米白枕头$/.test(name);
      if (!sleeping && !/腰枕$|灰蓝靠垫$/.test(name)) continue;
      part.geometry.computeBoundingBox();
      const size=part.geometry.boundingBox.getSize(new T.Vector3());
      const supporting = localBounds(T, mattress, part).max.y + (sleeping ? -.001 : .013);
      pillow(T,part,size,supporting,index+1.17*n++,sleeping,sleeping?turned:part.material);
    }
  }
}
