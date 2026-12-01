import { fitMasterSeating } from "./shared-scene-master-seating.js";
import { finishKitchen } from "./shared-scene-kitchen.js";
import { applyGroundContact } from "./shared-scene-floor-occlusion.js";
import { Reflector } from "./vendor/addons/objects/Reflector.js";

// Whole-home fit-out. Free-standing furniture follows its saved workbench footprint.
// Cabinet accessories share their host's local frame (the cabinet front faces +Z).
export async function addWholeHomeFurnishings(T, model, layout, emitters = []) {
  const items = new Map(layout.items.map(item => [item.id, item]));
  const source = new Map();
  const names = new Map();
  model.traverse(node => {
    names.set(node.userData.name || node.name, node);
    for (const m of [].concat(node.material || [])) source.set(m.name, m);
  });
  const finish = (name, color, roughness, metalness = 0) =>
    source.get(name) ?? new T.MeshStandardMaterial({color, roughness, metalness});
  const oak = finish("V2 furniture · 淡杏橡木", 0xbcab8f, .62);
  const enamel = finish("V2 furniture · 暖白柜门", 0xece4d8, .55);
  const cloth = finish("V2 furniture · 亚麻软包", 0xe1d4c3, .89);
  const cotton = finish("V2 furniture · 象牙床品", 0xeadfcd, .92);
  const brass = finish("V2 furniture · 暖拉丝镍", 0xac9e8c, .42, .58);
  const glaze = finish("V2 furniture · 细釉白陶", 0xece7df, .28);
  const pages = finish("V2 furniture · 手作米白纸", 0xe2daca, .94);

  function place(id, isAccessory = false) {
    const item = items.get(id);
    if (!item) return;
    const group = new T.Group();
    group.name = item.name + (isAccessory ? " · 配件" : "");
    group.userData[isAccessory ? "decor_parent_v2_item_id" : "v2_item_id"] = id;
    group.position.set(item.center[0], item.bottomM, item.center[1]);
    group.rotation.y = -item.rotationRad;
    model.add(group);
    return group;
  }
  function mesh(parent, shape, material, x, y, z) {
    const part = new T.Mesh(shape, material);
    part.position.set(x, y, z);
    parent.add(part);
    return part;
  }
  // Chamfer small edges at their actual size. Use metre-based UVs on end faces.
  function panel(group, material, x, y, z, width, height, depth, radius = .008) {
    const r = Math.min(radius, width / 3, height / 3);
    const bevel = Math.min(.002, r / 2, depth / 4);
    const w = width / 2 - bevel, h = height / 2 - bevel;
    const outline = new T.Shape();
    outline.moveTo(-w+r,-h);
    outline.lineTo(w-r,-h); outline.quadraticCurveTo(w,-h,w,-h+r);
    outline.lineTo(w,h-r); outline.quadraticCurveTo(w,h,w-r,h);
    outline.lineTo(-w+r,h); outline.quadraticCurveTo(-w,h,-w,h-r);
    outline.lineTo(-w,-h+r); outline.quadraticCurveTo(-w,-h,-w+r,-h);
    const geo = new T.ExtrudeGeometry(outline, {depth:depth-bevel*2, bevelSize:bevel,
      bevelThickness:bevel, bevelSegments:2, curveSegments:5});
    geo.translate(0,0,-depth/2+bevel);
    return mesh(group, geo, material, x, y, z);
  }
  function rail(group, material, start, end, r1, r2 = r1) {
    const a = new T.Vector3(...start), b = new T.Vector3(...end);
    const delta = b.clone().sub(a);
    const part = mesh(group, new T.CylinderGeometry(r2,r1,delta.length(),16), material,
      (a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2);
    part.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());
    return part;
  }
  function turned(group, material, x, y, z, profile) {
    return mesh(group,new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),48),material,x,y,z);
  }

  // The older rigid interior leaves share a floor-oak material with the bedrooms.
  // Finish just those leaves and locate each lever opposite the saved hinge.
  const doorFinish = finish("儿童房 · 杏白门套漆",0xe6ddce,.42).clone();
  doorFinish.name = "内门 · 杏白缎光漆";
  doorFinish.normalMap = source.get("Cashmere cabinet doors")?.normalMap ?? null;
  doorFinish.normalScale.setScalar(.075);
  const leverFinish = finish("儿童房 · 雾面暖镍五金",0x897965,.32,.62);
  const hinges = layout.openings.filter(o=>o.doorType==="hinged").map(o=>o.segment[o.hinge==="end"?1:0]);
  for (const [name,leaf] of names) {
    if (!/^Open V2 door leaf(?:\.\d+)?$/.test(name) || !leaf.isMesh) continue;
    leaf.material = doorFinish;
    leaf.geometry.computeBoundingBox();
    const bounds = leaf.geometry.boundingBox;
    const ends = [bounds.min.x,bounds.max.x].map(x=>leaf.localToWorld(new T.Vector3(x,0,0)));
    const hingeDistance = ends.map(end=>Math.min(...hinges.map(([x,z])=>Math.hypot(x-end.x,z-end.z))));
    if (Math.min(...hingeDistance)>.12) continue;
    const latch = hingeDistance[0]<hingeDistance[1] ? 1 : -1;
    const x = (latch>0 ? bounds.max.x : bounds.min.x) - latch*.064;
    const y = bounds.min.y+1.015;
    for (const side of [-1,1]) {
      const z = side>0 ? bounds.max.z : bounds.min.z;
      rail(leaf,leverFinish,[x,y,z],[x,y,z+.008*side],.025);
      rail(leaf,leverFinish,[x,y,z+.008*side],[x,y,z+.046*side],.009);
      rail(leaf,leverFinish,[x+ .007*latch,y,z+.046*side],
        [x-.098*latch,y-.005,z+.049*side],.010,.008);
    }
  }
  function fitMirror(glass, roomId) {
    const room = layout.rooms.find(room => room.id === roomId);
    if (!glass || !room) return;
    glass.geometry.computeBoundingBox();
    const bounds = glass.geometry.boundingBox;
    const center = bounds.getCenter(new T.Vector3());
    const hx = (bounds.max.x - bounds.min.x) / 2 - .008;
    const hy = (bounds.max.y - bounds.min.y) / 2 - .008;
    // The bevel remains in the source model. Only the flat silvered face reflects.
    const r = Math.min(.028,hx/4,hy/4);
    const face = new T.Shape();
    face.moveTo(-hx+r,-hy); face.lineTo(hx-r,-hy); face.quadraticCurveTo(hx,-hy,hx,-hy+r);
    face.lineTo(hx,hy-r); face.quadraticCurveTo(hx,hy,hx-r,hy);
    face.lineTo(-hx+r,hy); face.quadraticCurveTo(-hx,hy,-hx,hy-r);
    face.lineTo(-hx,-hy+r); face.quadraticCurveTo(-hx,-hy,-hx+r,-hy);
    const silver = Reflector.ReflectorShader;
    const mirror = new Reflector(new T.ShapeGeometry(face,8), {
      textureWidth:768,textureHeight:768,multisample:0,color:0xf5f8f6,clipBias:0,
      shader:{...silver, fragmentShader:silver.fragmentShader.replace(
        "blendOverlay( base.rgb, color )","base.rgb * color")},
    });
    mirror.position.set(center.x,center.y,bounds.max.z+.002);
    mirror.name = room.name + " · 实景镜面";
    mirror.material.transparent = true;
    // Where a mirror is visible through another reflector, expose a lightly
    // frosted backing instead of the unlit, nearly metallic source material.
    glass.material = new T.MeshStandardMaterial({color:0xc1c6bd,roughness:.30,metalness:.23});
    const capture = mirror.onBeforeRender.bind(mirror);
    const surface = new T.Vector3(), normal = new T.Vector3(), toEye = new T.Vector3();
    let targetReady = false;
    mirror.onBeforeRender = function(renderer, scene, camera) {
      mirror.getWorldPosition(surface);
      toEye.setFromMatrixPosition(camera.matrixWorld).sub(surface);
      normal.set(0,0,1).transformDirection(mirror.matrixWorld);
      // Include views through an open doorway. Eye position and the silvered
      // face determine visibility, independently of the room polygon.
      const active = !renderer.getRenderTarget() && camera.isPerspectiveCamera &&
        toEye.dot(normal)>0 && toEye.lengthSq()<36;
      mirror.material.colorWrite = mirror.material.depthWrite = active;
      if (active) {
        if (!targetReady) {
          if (!renderer.extensions.has("EXT_color_buffer_float") &&
              !renderer.extensions.has("EXT_color_buffer_half_float")) {
            mirror.getRenderTarget().texture.type = T.UnsignedByteType;
          }
          targetReady = true;
        }
        // The source silvering is millimetres behind the new face. Hide it
        // while sampling from behind, particularly at grazing incidence.
        const wasVisible = glass.visible;
        glass.visible = false;
        try { capture(renderer, scene, camera); }
        finally { glass.visible = wasVisible; }
      }
    };
    mirror.geometry.addEventListener("dispose", () => mirror.getRenderTarget().dispose());
    glass.add(mirror);
  }
  function sewnSeat(group, w, d, top, fabric = cloth) {
    const points = [], uvs = [], indices = [], seam = [];
    // A bulged upholstered perimeter, rolled top edge and barely dished crown.
    // The lower return tucks under the seat board and is invisible in use.
    const rings = [[.91,-.066],[.975,-.060],[1,-.045],[.999,-.027],
      [.987,-.017],[.954,-.009],[.88,-.004],[.69,-.001],[.47,0],[.22,-.001]];
    const steps = 64;
    for (const [row,[radius,y]] of rings.entries()) {
      for (let i=0;i<steps;i++) {
        const theta=i*2*Math.PI/steps;
        const cos=Math.cos(theta), sin=Math.sin(theta);
        const x=Math.sign(cos)*Math.abs(cos)**.48 * w*radius/2;
        const z=Math.sign(sin)*Math.abs(sin)**.48 * d*radius/2;
        points.push(x,y,z);
        if (row===1) seam.push(new T.Vector3(x,y,z));
        uvs.push((x-cos*y)/.36,(z-sin*y)/.36);
        if (!row) continue;
        const k=(row-1)*steps+i, next=(row-1)*steps+(i+1)%steps;
        indices.push(k,k+steps,next, next,k+steps,next+steps);
      }
    }
    const center=points.length/3;
    points.push(0,-.0015,0); uvs.push(0,0);
    for (let i=0;i<steps;i++) {
      const ring=(rings.length-1)*steps;
      indices.push(ring+i,center,ring+(i+1)%steps);
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute("position",new T.Float32BufferAttribute(points,3));
    geometry.setAttribute("uv",new T.Float32BufferAttribute(uvs,2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    mesh(group,geometry,fabric,0,top,0);
    mesh(group,new T.TubeGeometry(new T.CatmullRomCurve3(seam,true),steps,.0018,5,true),
      fabric,0,top,0);
  }
  function shoeSeat(id) {
    const group = place(id);
    if (!group) return;
    const {widthM:w, depthM:d, heightM:h} = items.get(id);
    const margin = .035;
    for (const side of [-1,1]) {
      for (const end of [-1,1]) {
        rail(group,oak,[side*(w/2-margin),.006,end*(d/2-margin)],
          [side*(w/2-.064),h-.078,end*(d/2-.055)],.014,.022);
      }
    }
    panel(group,oak,0,h-.083,0,w-.022,.052,d-.025,.025);
    sewnSeat(group,w,d,h);
    for (const end of [-1,1]) rail(group,oak,[-w/2+.03,.106,end*(d/2-.045)],
      [w/2-.03,.106,end*(d/2-.045)],.012);
    for (let i=0;i<7;i++) {
      panel(group,oak,(i-3)*(w-.10)/6,.124,0,.028,.016,d-.07);
    }
  }
  shoeSeat("v2-entry-shoe-seat");

  // A real pull has a return to the front and space for the hand beneath it.
  // Attach both feet at the existing drill positions on the saved doors.
  for (const node of names.values()) {
    if (node.userData.v2_item_id !== "fmwxk3cu817" || !node.isMesh ||
        !(node.userData.name || node.name).includes("短拉手")) continue;
    node.geometry.computeBoundingBox();
    const front = node.geometry.boundingBox.min.z + 0.0105;
    const hardware = new T.Group();
    hardware.position.copy(node.position);
    hardware.quaternion.copy(node.quaternion);
    node.parent.add(hardware);
    node.visible = false;
    const metal = finish("儿童房 · 雾面暖镍五金", 0x998c79, .42, .57);
    for (const end of [-1, 1]) {
      const y = end * .087;
      rail(hardware,metal,[0,y,front],[0,y,front+.003],.010);
      rail(hardware,metal,[0,y,front+.002],[0,end*.092,front+.031],.0048,.006);
    }
    rail(hardware,metal,[0,-.097,front+.031],[0,.097,front+.031],.006);
  }

  fitMasterSeating(T,items,names,source,place);

  const shoeCabinetId = "fmwxk2y9l14";
  const cabinet = place(shoeCabinetId,true);
  const shell = names.get("V2 玄关柜 "+shoeCabinetId+" · satin carcass");
  if (cabinet && shell) {
    const {widthM:w,depthM:d,heightM:h} = items.get(shoeCabinetId);
    const toe=.074, sill=.828, top=1.245, end=h-.020;
    // Split the old solid tall box. The everyday key ledge has real depth
    // and returns at both ends when viewed from the living room.
    shell.visible=false;
    for (const [name,part] of names) {
      if (name.startsWith("V2 玄关柜 "+shoeCabinetId+" · flush inset door panel")) part.visible=false;
    }
    const shadow = new T.MeshStandardMaterial({color:0xa39685,roughness:.77});
    const pulls = new T.MeshStandardMaterial({color:0x95866f,metalness:.48,roughness:.38});
    const faceZ=d/2-.009, doorSpan=(w-.048)/2;
    for (const [bottom,upper] of [[toe,sill],[top,end]]) {
      panel(cabinet,shadow,0,(bottom+upper)/2,-.009,w-.006,upper-bottom,d-.026);
      for (const side of [-1,1]) {
        const x=side*(doorSpan/2+.002), y=(bottom+upper)/2;
        panel(cabinet,shell.material,x,y,faceZ,doorSpan-.002,upper-bottom-.009,.017,.004);
        const gripX=side*.032, gripY=bottom===toe ? upper-.11 : bottom+.14;
        for (const dy of [-.049,.049]) {
          rail(cabinet,pulls,[gripX,gripY+dy,faceZ+.007],[gripX,gripY+dy,faceZ+.030],.005);
        }
        rail(cabinet,pulls,[gripX,gripY-.055,faceZ+.031],[gripX,gripY+.055,faceZ+.031],.006);
      }
    }
    panel(cabinet,oak,0,(sill+top)/2,-d/2+.009,w-.027,top-sill,.018,.002);
    for (const side of [-1,1]) {
      panel(cabinet,shell.material,side*(w/2-.010),(sill+top)/2,0,.020,top-sill,d,.003);
    }
    panel(cabinet,glaze,0,sill+.012,0,w-.034,.024,d-.017,.004);
    panel(cabinet,oak,0,top-.007,0,w-.036,.014,d-.020,.002);
    const opal = new T.MeshStandardMaterial({color:0xfff4dd,emissive:0xffefd6,emissiveIntensity:1.2});
    panel(cabinet,opal,0,top-.015,d*.29,w-.12,.006,.012,.002);
    cabinet.updateWorldMatrix(true,false);
    const lightAt=cabinet.localToWorld(new T.Vector3(0,top-.021,d*.29));
    const tilt=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-Math.PI/2);
    emitters.push({roomId:"entry",position:lightAt.toArray(),orientation:cabinet.getWorldQuaternion(new T.Quaternion()).multiply(tilt).toArray(),
      dimensions:[w-.12,.022],color:[1,.87,.70],radiance:16});
    turned(cabinet,glaze,-w*.24,sill+.025,.025,[[0,0],[.046,0],[.069,.014],[.075,.025],[.071,.026],[.054,.013],[0,.006]]);
    const entryDoor=names.get("Front door");
    if (entryDoor) {
      entryDoor.geometry.computeBoundingBox();
      const z=entryDoor.geometry.boundingBox.max.z;
      rail(entryDoor,pulls,[0,.506,z],[0,.506,z+.006],.012);
      rail(entryDoor,shadow,[0,.506,z+.006],[0,.506,z+.008],.006);
    }
  }

  const rack = place("v2-guest-luggage-rack");
  if (rack) {
    const {widthM:w,depthM:d,heightM:h} = items.get("v2-guest-luggage-rack");
    // Each X pivots at its centre; webbing is tensioned over two timber rails.
    for (const s of [-1,1]) {
      const x = s*(w/2-.029), z = d/2-.023;
      rail(rack,oak,[x-.011,.016,-z],[x-.011,h-.017,z],.015);
      rail(rack,oak,[x+.011,.016,z],[x+.011,h-.017,-z],.015);
      rail(rack,brass,[x-.030,h/2,0],[x+.030,h/2,0],.012);
      rail(rack,oak,[-w/2+.018,h-.016,s*z],[w/2-.018,h-.016,s*z],.014);
    }
    for (let i=0;i<5;i++) panel(rack,cloth,(i-2)*(w-.17)/4,h-.003,0,.043,.006,d-.019,.002);
  }

  const shelf = place("v2-child-board-books");
  if (shelf) {
    const {widthM:w,depthM:d,heightM:h} = items.get("v2-child-board-books");
    panel(shelf,enamel,0,h/2,-d/2+.010,w-.014,h-.018,.018);
    for (const s of [-1,1]) panel(shelf,enamel,s*(w/2-.012),h/2,0,.024,h,d,.009);
    const covers = [0xbcb1a2,0x9aa79d,0xd4b398,0xb2bcc1,0xd5ccaf];
    for (const [tier,y] of [.062,.386].entries()) {
      panel(shelf,oak,0,y,0,w-.042,.024,d-.015);
      rail(shelf,brass,[-w/2+.012,y+.10,d/2-.02],[w/2-.012,y+.10,d/2-.02],.006);
      for (let i=0;i<3;i++) {
        const cover = new T.MeshStandardMaterial({color:covers[(i+tier*2)%covers.length],roughness:.88});
        const book = new T.Group();
        const width = (w-.105)/3, height = [.197,.251,.213][(i+tier)%3];
        book.position.set((i-1)*(width+.012),y+.021,-d*.09);
        book.rotation.x = -.16 - .038*i;
        shelf.add(book);
        panel(book,pages,0,height/2,0,width-.006,height-.006,.019,.003);
        for (const side of [-1,1]) panel(book,cover,0,height/2,side*.011,width,height,.003,.004);
        panel(book,cover,-width/2+.002,height/2,0,.004,height,.024,.001);
      }
    }
  }

  const closet = place("fmwxk3vdx21",true);
  if (closet) {
    const {widthM:w,depthM:d,heightM:h} = items.get("fmwxk3vdx21");
    // A narrow dressing mirror sits on one door, clear of the central pulls.
    const z = d/2 + .007, width = w*.35, height = h*.65;
    panel(closet,brass,w/4,h*.53,z,width,height,.015,.038);
    const dressingMirror = panel(closet,finish("V2 furniture · 淡茶镜面",0xc8cecb,.14,.82),
      w/4,h*.53,z+.009,width-.012,height-.012,.006,.034);
    fitMirror(dressingMirror, "flex");
  }

  for (const [id,side] of [["fmwxk4y6731",1],["fmwxk57fp34",1],["v2-hall-vanity",1]]) {
    const vanity = place(id,true);
    if (!vanity) continue;
    const {widthM:w,depthM:d,heightM:h} = items.get(id);
    let y = Math.min(.88,h)-.14, x = side*w/2;
    // In the narrow hall the useful hand-towel position is the return wall
    // beside the basin. Keep the controls and the swing of the bath door clear.
    if (id==="v2-hall-vanity") {
      const door = layout.openings.find(o=>o.id==="public-bath-door");
      const wall = door && layout.walls.find(w=>w.id===door.wallId);
      if (wall) {
        const jamb = Math.max(...door.segment.map(p=>p[0]));
        const corner = Math.max(wall.start[0],wall.end[0]);
        vanity.position.set(jamb+(corner-jamb)*.42,0,wall.end[1]+wall.thicknessM/2);
        vanity.rotation.y = -Math.PI/2;
        x=0; y=1.42;
      }
    }
    const railX = x + side*.042, half = Math.min(.144,d*.35);
    for (const z of [-half,half]) rail(vanity,brass,[x-.004*side,y,z],[railX,y,z],.008);
    rail(vanity,brass,[railX,y,-half],[railX,y,half],.008);
    // Continuous cotton draped over the bar; a deeper front hem and small
    // longitudinal folds remain visible from either side.
    const geometry = new T.PlaneGeometry(1,1,22,32);
    const pos = geometry.attributes.position;
    for (let i=0;i<pos.count;i++) {
      const u = pos.getX(i), v = pos.getY(i)+.5;
      const width = half*1.45;
      const angle = Math.PI*Math.min(1,Math.max(0,(v-.45)/.11));
      const drop = v<.45 ? (.45-v)*.49 : Math.max(0,v-.56)*(id==="v2-hall-vanity" ? .90 : .67);
      const fold = .004*Math.sin(u*17+.8*v) + .002*Math.cos(u*27-v);
      pos.setXYZ(i,railX + side*(-Math.cos(angle)*.012+fold*Math.min(1,drop/.08)),
        y+.012*Math.sin(angle)-drop-.003*(u*u),u*width);
    }
    geometry.computeVertexNormals();
    const towel = cotton.clone();
    towel.side = T.DoubleSide;
    mesh(vanity,geometry,towel,0,0,0);
  }
  for (const [name, node] of names) {
    if (name.endsWith(" · 圆角镜面") || name.endsWith(" · 梳妆镜面")) {
      fitMirror(node,items.get(node.userData.decor_parent_v2_item_id)?.roomId);
    }
  }
  // Full-size towels hang on the dry wall opposite each basin, clear of the
  // moving door (the shorter hand towels above stay beside the sink).
  for (const [roomName,x,z,heading] of [
    ["公卫",2.967,-8.54,Math.PI/2], ["主卫",1.54,-4.727,Math.PI],
  ]) {
    if (!names.get(roomName+" floor")) continue;
    const towelRail = new T.Group();
    towelRail.position.set(x,1.42,z);
    towelRail.rotation.y=heading;
    towelRail.name=roomName+" · 干区浴巾架";
    model.add(towelRail);
    for (const side of [-.236,.236]) {
      rail(towelRail,brass,[side,0,0],[side,0,.008],.021);
      rail(towelRail,brass,[side,0,.008],[side,0,.065],.008);
    }
    rail(towelRail,brass,[-.245,0,.065],[.245,0,.065],.009);
    const geometry=new T.PlaneGeometry(1,1,32,44);
    const pos=geometry.attributes.position;
    const uv=geometry.attributes.uv;
    for (let i=0;i<pos.count;i++) {
      const u=pos.getX(i), v=pos.getY(i)+.5;
      const arc=Math.PI*Math.min(1,Math.max(0,(v-.40)/.09));
      const drop=v<.40 ? (.40-v)*.85 : Math.max(0,v-.49)*1.04;
      const fold=Math.min(1,drop/.10)*(.007*Math.cos(15*u)+.003*Math.sin(29*u));
      pos.setXYZ(i,u*.352-.024,.011*Math.sin(arc)-drop,.065-.012*Math.cos(arc)+fold);
      uv.setXY(i,u*.35/.40,v*1.04/.40);
    }
    geometry.computeVertexNormals();
    const terry=cotton.clone();
    terry.color.multiply(new T.Color(roomName==="公卫"?0xdfccad:0xc5c6b9));
    terry.side=T.DoubleSide;
    terry.roughness=.93;
    mesh(towelRail,geometry,terry,0,0,0);
  }

  // The public shower opens towards the basin. Its long side can be secured
  // at the floor and below the window sill, without fixing into the window.
  const publicShower = items.get("fmwxk4sew29");
  const publicWindow = layout.openings.find(o => o.kind === "window" && o.roomIds.includes("public-bath"));
  const windowWall = publicWindow && layout.walls.find(w => w.id === publicWindow.wallId);
  const wetWall = layout.walls.find(w => w.id === "wall_025");
  const nickel = new T.MeshStandardMaterial({name:"公卫 · 缎面镍",color:0xc9c6b9,roughness:.32,metalness:.54});
  if (publicShower && windowWall && wetWall) {
    const northFace = windowWall.start[1] + windowWall.thicknessM / 2;
    const eastFace = wetWall.start[0] - wetWall.thicknessM / 2 - .002;
    for (const [name, part] of names) {
      if (part.userData.v2_item_id !== publicShower.id) continue;
      if (name.includes("极细顶部玻璃边框")) part.visible = false;
      if (name.endsWith("低位石面淋浴盘")) {
        const box = new T.Box3().setFromObject(part);
        const extension = eastFace - .001 - box.max.x;
        if (extension > 0 && extension < .065) {
          part.scale.x *= 1 + extension / (box.max.x - box.min.x);
          part.position.x += extension / 2;
        }
      }
      if (!name.includes("淋浴固定清玻")) continue;
      const box = new T.Box3().setFromObject(part);
      if (box.max.x - box.min.x > box.max.z - box.min.z) {
        part.visible = false;
        continue;
      }
      // New exports contain the same two glazing shoes; these also fit older GLBs.
      if (names.has("公卫 · 淋浴房 · 窗台下墙槽")) continue;
      const channel = new T.Group();
      channel.name = "公卫 · 单片淋浴屏固定件";
      channel.userData.decor_parent_v2_item_id = publicShower.id;
      channel.position.x = (box.min.x + box.max.x) / 2;
      model.add(channel);
      const back = northFace + .001;
      const insideWidth = box.max.x - box.min.x + .002;
      const front = box.max.z + .003;
      const floor = box.min.y;
      const wallTop = Math.min(publicWindow.sillM - .06, box.max.y);
      // Two lips and a web form each U-channel, with an open slot for the glass.
      const lip = .002;
      for (const side of [-1,1]) {
        const x = side * (insideWidth + lip) / 2;
        mesh(channel,new T.BoxGeometry(lip,.020,front-back),nickel,x,floor+.010,(front+back)/2);
        mesh(channel,new T.BoxGeometry(lip,wallTop-floor,.025),nickel,x,(wallTop+floor)/2,back+.0125);
      }
      mesh(channel,new T.BoxGeometry(insideWidth,lip,front-back),nickel,0,floor+lip/2,(front+back)/2);
      mesh(channel,new T.BoxGeometry(insideWidth,wallTop-floor,lip),nickel,0,(wallTop+floor)/2,back+lip/2);
    }
  }
  // Ten-millimetre glass has a polished, slightly green cut edge.
  const glassEdge = new T.MeshStandardMaterial({color:0x839c92,roughness:.19,metalness:.08,
    transparent:true,opacity:.75,depthWrite:false});
  glassEdge.name="淋浴隔断 · 抛光玻璃厚边";
  for (const [name,pane] of names) {
    if (!name.includes("淋浴固定清玻") || !pane.isMesh || !pane.visible) continue;
    const geo = pane.geometry.clone();
    geo.computeBoundingBox();
    const half=geo.boundingBox.getSize(new T.Vector3()).multiplyScalar(.5);
    const center=geo.boundingBox.getCenter(new T.Vector3());
    const longAxis=half.x>half.z ? "x":"z";
    const shortAxis=longAxis==="x" ? "z":"x";
    const normal=geo.attributes.normal, idx=geo.index;
    geo.clearGroups();
    let groupStart=0, last=-1;
    for (let i=0;i<idx.count;i+=3) {
      const facing=shortAxis==="x" ? normal.getX(idx.getX(i)):normal.getZ(idx.getX(i));
      const materialIndex=Math.abs(facing)>.9 ? 0:1;
      if (materialIndex!==last && last!==-1) {
        geo.addGroup(groupStart,i-groupStart,last);
        groupStart=i;
      }
      last=materialIndex;
    }
    geo.addGroup(groupStart,idx.count-groupStart,last);
    const clear=new T.MeshPhysicalMaterial({color:0xd5e5df,roughness:.11,ior:1.52,metalness:0,
      specularIntensity:1,transparent:true,opacity:.16,depthWrite:false});
    const publicPanel = pane.userData.v2_item_id === publicShower?.id;
    clear.name=publicPanel ? "公卫 · 细竖纹淋浴玻璃" : "淋浴隔断 · 低铁清玻";
    clear.customProgramCacheKey=()=>"shower-polished:"+longAxis+(publicPanel?":reeded":"");
    clear.onBeforeCompile=shader=>{
      shader.uniforms.showerExtent={value:new T.Vector2(half[longAxis],half.y)};
      shader.uniforms.showerCenter={value:new T.Vector2(center[longAxis],center.y)};
      shader.vertexShader=shader.vertexShader.replace("#include <common>",
        "#include <common>\nvarying vec2 showerLocal;").replace("#include <begin_vertex>",
        "#include <begin_vertex>\nshowerLocal = vec2(position."+longAxis+", position.y);");
      shader.fragmentShader=shader.fragmentShader.replace("#include <common>",
        "#include <common>\nuniform vec2 showerExtent; uniform vec2 showerCenter; varying vec2 showerLocal;")
        .replace("#include <opaque_fragment>",`
          vec2 inset = showerExtent - abs(showerLocal-showerCenter);
          float d = min(inset.x,inset.y);
          float welt = 1.0-smoothstep(.0007,.0033,d);
          float rim = pow(1.0-clamp(abs(dot(normal,geometryViewDir)),0.0,1.0),4.0);
          diffuseColor.a = min(.61,.115+.38*rim+.32*welt);
          outgoingLight = mix(outgoingLight,vec3(.44,.57,.53),.22*rim+.34*welt);
          ${publicPanel ? `// Filter the 8 mm vertical flutes in the distance.
          float phase = showerLocal.x * 785.398;
          float flute = .5 + .5*cos(phase) * (1.0-smoothstep(.8,3.1,fwidth(phase)));
          diffuseColor.a = max(diffuseColor.a,.14+.15*flute);
          outgoingLight = mix(outgoingLight,vec3(.63,.69,.66),.08+.16*flute);` : ""}
          #include <opaque_fragment>`);
    };
    pane.geometry=geo;
    pane.material=[clear,glassEdge];
  }

  // The authored shower fittings stood at the edge of their tray. Anchor the
  // replacements on the actual finished wall; on the west wall use the pier
  // between the window jamb and the return rather than drilling the glazing.
  for (const [id, wallId, normal] of [["fmwxk4sew29","wall_025",-1],["fmwxk51p232","wall_036",1]]) {
    const shower = items.get(id);
    const wall = layout.walls.find(w=>w.id===wallId);
    if (!shower || !wall) continue;
    if (shower === publicShower && names.has("公卫 · 淋浴房 · 墙侧恒温混水阀")) continue;
    for (const [name,part] of names) {
      if ((part.userData.v2_item_id === id || part.userData.decor_parent_v2_item_id === id) &&
          /控温底板|淋浴升降杆与顶喷臂|圆形拉丝顶喷/.test(name)) part.visible = false;
    }
    const group = new T.Group();
    group.name = shower.name+" · 入墙恒温花洒";
    group.userData.decor_parent_v2_item_id = id;
    const glazing = layout.openings.find(o=>o.wallId===wallId && o.kind==="window");
    const jamb = glazing && Math.max(...glazing.segment.map(p=>p[1]));
    const z = glazing ? Math.max(shower.center[1],jamb+.14) : shower.center[1];
    group.position.set(wall.start[0]+normal*(wall.thicknessM/2+.001),0,z);
    group.rotation.y = normal*Math.PI/2;
    model.add(group);
    if (shower === publicShower) {
      const rubber = new T.MeshStandardMaterial({color:0x595952,roughness:.8});
      const pipe = (a,b,r,r2=r) => rail(group,nickel,a,b,r,r2);
      // The tile face projects 2 mm beyond the structural wall.
      for (const x of [-.075,.075]) {
        pipe([x,1.02,0],[x,1.02,.014],.030,.027);
        pipe([x,1.02,.014],[x,1.02,.087],.014);
      }
      pipe([-.13,1.02,.087],[.13,1.02,.087],.026);
      for (const x of [-.119,.119]) pipe([x-.017,1.02,.087],[x+.017,1.02,.087],.029);
      pipe([0,1.037,.087],[0,2.055,.087],.010);
      pipe([0,1.88,0],[0,1.88,.015],.022);
      pipe([0,1.88,.015],[0,1.88,.087],.009);
      pipe([0,2.055,.087],[0,2.055,.32],.010);
      pipe([0,2.055,.32],[0,2.025,.32],.012);
      turned(group,nickel,0,2.013,.32,[[0,0],[.094,0],[.101,.003],[.101,.010],[.093,.017],[.022,.019],[0,.019]]);
      const sprayFace = new T.MeshStandardMaterial({color:0x938f84,metalness:.28,roughness:.46});
      rail(group,sprayFace,[0,2.011,.32],[0,2.013,.32],.090);

      // The hand spray has its own wall cradle and a hose port underneath the
      // mixer. Separate the two hose legs so the U bend reads from the doorway.
      const grip = [.164,1.42,.090];
      const neck = [.164,1.57,.126];
      pipe([.164,1.51,0],[.164,1.51,.013],.026);
      pipe([.164,1.51,.013],[.164,1.51,.104],.014);
      pipe(grip,neck,.012,.014);
      pipe(neck,[.164,1.603,.141],.017,.031);
      pipe([.164,1.603,.141],[.164,1.614,.147],.031);
      rail(group,rubber,[.164,1.614,.147],[.164,1.616,.148],.027);
      pipe([-.078,1.002,.087],[-.078,.97,.087],.012);
      pipe(grip,[.164,1.394,.084],.011);
      const hose = new T.CatmullRomCurve3([[-.078,.972,.087],[-.083,.83,.108],
        [-.056,.60,.133],[.018,.51,.148],[.091,.53,.146],[.14,.65,.14],
        [.159,.98,.104],[.164,1.396,.084]].map(p=>new T.Vector3(...p)));
      mesh(group,new T.TubeGeometry(hose,70,.0065,10,false),nickel,0,0,0);
      continue;
    }
    for (const x of [-.075,.075]) {
      rail(group,brass,[x,1.01,0],[x,1.01,.016],.028);
      rail(group,brass,[x,1.01,.016],[x,1.01,.060],.014);
    }
    rail(group,brass,[-.115,1.01,.063],[.115,1.01,.063],.025);
    rail(group,brass,[0,1.035,.063],[0,2.045,.063],.009);
    rail(group,brass,[0,2.045,.063],[0,2.045,.263],.009);
    rail(group,brass,[0,2.045,.263],[0,2.019,.263],.011);
    turned(group,brass,0,2.001,.263,[[0,0],[.081,0],[.086,.004],[.086,.013],[.075,.020],[0,.020]]);
    panel(group,brass,.056,1.51,.054,.036,.037,.105);
    rail(group,brass,[.052,1.43,.095],[.052,1.565,.136],.012);
    rail(group,brass,[.052,1.565,.136],[.052,1.59,.146],.030,.034);
    const hose = new T.CatmullRomCurve3([[.073,.986,.065],[.105,.76,.109],
      [.140,.70,.141],[.158,.78,.148],[.052,1.43,.095]].map(p=>new T.Vector3(...p)));
    mesh(group,new T.TubeGeometry(hose,48,.006,8,false),brass,0,0,0);
  }

  const entry = layout.rooms.find(room=>room.id==="entry");
  if (entry) {
    const bound = new T.Box2().setFromPoints(entry.polygon.map(([x,z])=>new T.Vector2(x,z)));
    const midpoint = bound.getCenter(new T.Vector2());
    const lid = names.get("玄关 ceiling");
    if (lid) {
      const y = new T.Box3().setFromObject(lid).min.y;
      const fixture = new T.Group();
      fixture.name = "玄关 · 奶白玻璃吸顶灯";
      fixture.position.set(midpoint.x,y,midpoint.y);
      model.add(fixture);
      turned(fixture,brass,0,0,0,[[.108,-.027],[.112,-.025],[.112,-.009],[.10,-.003]]);
      const opal = new T.MeshStandardMaterial({color:0xf9f0de,roughness:.34,
        emissive:0xf7ebd3,emissiveIntensity:.40});
      turned(fixture,opal,0,0,0,[[0,-.095],[.044,-.092],[.094,-.078],
        [.12,-.056],[.125,-.043],[.12,-.032],[.102,-.025]]);
      emitters.push({roomId:"entry",position:[midpoint.x,y-.096,midpoint.y],
        orientation:[-Math.SQRT1_2,0,0,Math.SQRT1_2],dimensions:[.19,.19],
        color:[1,.893,.745],radiance:11.5});
    }
  }

  const counter = place("fmwxk4isw26",true);
  if (counter) {
    const {widthM:w,depthM:d,heightM:h} = items.get("fmwxk4isw26");
    // Keep the principal workspace between the board and sink available.
    for (const [shift,r,height] of [[.088,.050,.119],[.225,.059,.171]]) {
      const x = w/2-shift, z = -d/2+.107;
      turned(counter,glaze,x,h+.009,z,[[0,0],[r*.84,0],[r,.012],[r,height-.014],[r*.92,height],[0,height]]);
      turned(counter,oak,x,h+.009+height,z,[[0,0],[r*.96,0],[r*.96,.008],[r*.84,.013],[0,.013]]);
    }
  }

  // Only size cabinetry fitted to the kitchen window's host wall. The sink
  // glazing was cut correctly in the shell, but the original cupboard row
  // continued unbroken in front of it.
  const kitchenWindow = layout.openings.find(o => o.id === "kitchen-north-window");
  const row = items.get("fmwxk4isw26");
  if (kitchenWindow && row) {
    const edges = kitchenWindow.segment.map(p=>p[0]).sort((a,b)=>a-b);
    const [x] = row.center;
    const runs = [[x-row.widthM/2,edges[0]-.035],[edges[1]+.035,x+row.widthM/2]];
    const originalLights = names.get("厨房 · 吊柜隐藏灯槽");
    for (const index of [1,2,3,4]) {
      for (const label of ["后墙吊柜","吊柜内扣收边"]) {
        const part = names.get("厨房 · "+label+" "+index);
        if (!part) continue;
        if (index===2 || index===3) { part.visible=false; continue; }
        const [min,max] = runs[index===1?0:1];
        const size = new T.Box3().setFromObject(part).getSize(new T.Vector3()).x;
        if (max<=min || size<=0) { part.visible=false; continue; }
        part.scale.x *= (max-min)/size;
        part.position.x=(min+max)/2;
      }
    }
    if (originalLights) {
      const size = new T.Box3().setFromObject(originalLights).getSize(new T.Vector3()).x;
      if (size>0) {
        for (const [min,max] of runs) {
          if (max<=min) continue;
          const strip=originalLights.clone();
          strip.position.x=(min+max)/2;
          strip.scale.x*=(max-min)/size;
          originalLights.parent.add(strip);
        }
        originalLights.visible=false;
      }
      const index = emitters.findIndex(e => e.roomId === "kitchen" &&
        Math.abs(e.position[1]-originalLights.position.y) < .06 &&
        Math.abs(e.position[2]-originalLights.position.z) < .06 && e.dimensions[1] < .15);
      if (index >= 0) {
        const light = emitters[index];
        emitters.splice(index,1,...runs.filter(([min,max])=>max>min+.04).map(([min,max])=>({
          ...light,position:[(min+max)/2,light.position[1],light.position[2]],
          dimensions:[max-min-.03,light.dimensions[1]]
        })));
      }
    }
  }
  const bathFloors = ["公卫 floor","主卫 floor"].map(name=>names.get(name)).filter(Boolean);
  if (bathFloors.length) {
    const loader = new T.TextureLoader();
    const [map,normalMap,roughnessMap] = await Promise.all(["color","normal","roughness"].map(async channel => {
      const url = new URL("./assets/finishes/wet-tile-"+channel+".jpg",import.meta.url);
      let texture;
      try { texture = await loader.loadAsync(url.href); } catch { return null; }
      texture.wrapS = texture.wrapT = T.RepeatWrapping;
      texture.anisotropy = 8;
      if (channel==="color") texture.colorSpace = T.SRGBColorSpace;
      return texture;
    }));
    const tile = new T.MeshStandardMaterial({map,normalMap,roughnessMap,
      roughness:1,color:0xeee9df,normalScale:new T.Vector2(.65,.65)});
    tile.name = "双卫 · 六百毫米米灰哑光防滑砖";
    const wallTile=tile.clone();
    wallTile.name="双卫 · 米灰哑光淋浴墙砖";
    applyGroundContact(T, tile);
    for (const floor of bathFloors) {
      const geometry = floor.geometry.clone();
      const p = geometry.attributes.position;
      const uv = new Float32Array(p.count*2);
      const world = new T.Vector3();
      floor.updateWorldMatrix(true,false);
      for (let i=0;i<p.count;i++) {
        world.fromBufferAttribute(p,i).applyMatrix4(floor.matrixWorld);
        uv[i*2] = world.x/1.2; uv[i*2+1] = -world.z/1.2;
      }
      // The source oak floor had its four vertices wound towards the space
      // below; its double-sided material used to conceal the inverted slab.
      // Face the finished, normal-mapped surface upwards for reflections too.
      const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
      const index = geometry.getIndex();
      for (let k=0;k<index.count;k+=3) {
        const i=index.getX(k), j=index.getX(k+1), l=index.getX(k+2);
        a.fromBufferAttribute(p,i).applyMatrix4(floor.matrixWorld);
        b.fromBufferAttribute(p,j).applyMatrix4(floor.matrixWorld);
        c.fromBufferAttribute(p,l).applyMatrix4(floor.matrixWorld);
        if (b.sub(a).cross(c.sub(a)).y < 0) {
          index.setX(k+1,l); index.setX(k+2,j);
        }
      }
      geometry.computeVertexNormals();
      geometry.deleteAttribute("tangent");
      geometry.setAttribute("uv",new T.BufferAttribute(uv,2));
      floor.geometry = geometry;
      floor.material = tile;
    }
    for (const [id,normal] of [["wall_025",-1],["wall_036",1]]) {
      const wall = layout.walls.find(w=>w.id===id);
      if (!wall) continue;
      const minZ = Math.min(wall.start[1],wall.end[1]);
      const maxZ = Math.max(wall.start[1],wall.end[1]);
      const x = wall.start[0]+normal*(wall.thicknessM/2+.002);
      const top = wall.heightM;
      const p = [], uvs = [], indices = [];
      function patch(z0,z1,y0,y1) {
        if (z0>=z1 || y0>=y1) return;
        const k = p.length/3;
        for (const [z,y] of [[z0,y0],[z0,y1],[z1,y1],[z1,y0]]) {
          p.push(x,y,z); uvs.push((normal<0?z:-z)/1.2,y/1.2);
        }
        if (normal>0) indices.push(k,k+1,k+2,k,k+2,k+3);
        else indices.push(k,k+2,k+1,k,k+3,k+2);
      }
      const window = layout.openings.find(o=>o.wallId===id && o.kind==="window");
      if (window) {
        const [a,b] = window.segment.map(p=>p[1]).sort((a,b)=>a-b);
        patch(minZ,a,0,top); patch(b,maxZ,0,top);
        patch(a,b,0,window.sillM); patch(a,b,window.sillM+window.heightM,top);
      } else patch(minZ,maxZ,0,top);
      const geo = new T.BufferGeometry();
      geo.setAttribute("position",new T.Float32BufferAttribute(p,3));
      geo.setAttribute("uv",new T.Float32BufferAttribute(uvs,2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const lining = new T.Mesh(geo,wallTile);
      lining.name = "湿区 · "+wall.id+" 淋浴墙砖";
      model.add(lining);
    }
  }
  finishKitchen(T, model, layout, names);
}
