import { fitDiningPaperShade } from "./shared-scene-paper-shade.js";
import { riverbankPrints } from "./shared-scene-riverbank-prints.js";
import { fitMasterSeating } from "./shared-scene-master-seating.js";
import { finishKitchen } from "./shared-scene-kitchen.js?v=jindi-child-kitchen";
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

  const doorFinish = new T.MeshStandardMaterial({ name: "室内门 · 杏白哑光漆", color: 0xf2e9db, roughness: 0.61 });
  const leverFinish = new T.MeshStandardMaterial({ name: "室内门 · 拉丝暖镍", color: 0xb3a48f, roughness: 0.42, metalness: 0.48 });
  const hingedOpenings = layout.openings.filter(opening => opening.doorType === "hinged");
  const hinges = hingedOpenings.map(opening => opening.segment[opening.hinge === "end" ? 1 : 0]);
  for (const [name,leaf] of names) {
    if (!leaf.isMesh) continue;
    if (/^儿童房 · 拉丝执手/.test(name)) leaf.material = leverFinish;
    if (/^(Hinged door (casing|header)|儿童房门套|儿童房 · 杏绒木饰面内开门)/.test(name)) leaf.material = doorFinish;
    if (!/^Open V2 door leaf(?:\.\d+)?$/.test(name)) continue;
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

  // The legacy lining ends behind the wall face. A slim planted architrave
  // bridges each plaster-to-jamb seam without narrowing the saved opening.
  const walls = new Map(layout.walls.map(wall => [wall.id, wall]));
  for (const opening of hingedOpenings) {
    const wall = walls.get(opening.wallId);
    if (!wall || opening.id === "child-door" || opening.id === "front-door") continue;
    const [[x0, z0], [x1, z1]] = opening.segment;
    const width = Math.hypot(x1 - x0, z1 - z0);
    const height = opening.heightM;
    const trimWidth = 0.036;
    const trimDepth = 0.020;
    // Cover the junction by 3 mm while staying inside the existing jamb width.
    const overlap = 0.003;
    const lining = new T.Group();
    lining.name = opening.name + " · 杏白门套收边";
    lining.position.set((x0 + x1) / 2, opening.sillM, (z0 + z1) / 2);
    lining.rotation.y = Math.atan2(z0 - z1, x1 - x0);
    model.add(lining);

    const jambHeight = height - overlap;
    const jamb = new T.BoxGeometry(trimWidth + overlap, jambHeight, trimDepth);
    const lintel = new T.BoxGeometry(width + 2 * trimWidth, trimWidth + overlap, trimDepth);
    for (const side of [-1, 1]) {
      const z = side * (wall.thicknessM / 2 + 0.008 - trimDepth / 2);
      for (const edge of [-1, 1]) {
        mesh(lining, jamb, doorFinish, edge * (width + trimWidth - overlap) / 2, jambHeight / 2, z);
      }
      mesh(lining, lintel, doorFinish, 0, height + (trimWidth - overlap) / 2, z);
    }
  }
  // Bridge the finished tile and the lower timber floor inside the hall jamb.
  const childEntry = layout.openings.find(o => o.id === "child-door");
  const timberFloor = names.get("儿童房 floor");
  const hallFloor = names.get("卧室过道 · 800 通铺");
  if (childEntry && timberFloor && hallFloor) {
    const [[ax, az], [bx, bz]] = childEntry.segment;
    const timber = new T.Box3().setFromObject(timberFloor);
    const tile = new T.Box3().setFromObject(hallFloor);
    const halfDepth = walls.get(childEntry.wallId).thicknessM / 2;
    const across = new T.Vector2(az-bz, bx-ax).normalize();
    const center = timber.getCenter(new T.Vector3());
    if ((center.x-ax)*across.x + (center.z-az)*across.y < 0) across.negate();
    const dx = halfDepth*across.x, dz = halfDepth*across.y;
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute([
      ax-dx,tile.max.y+.001,az-dz, bx-dx,tile.max.y+.001,bz-dz,
      ax,tile.max.y+.001,az, bx,tile.max.y+.001,bz,
      ax+dx,timber.max.y+.001,az+dz, bx+dx,timber.max.y+.001,bz+dz,
    ], 3));
    geometry.setIndex([0,2,1,1,2,3,2,4,3,3,4,5]);
    geometry.computeVertexNormals();
    const sill = mesh(model, geometry, glaze, 0, 0, 0);
    sill.name = "儿童房 · 过道石材收口";
    sill.userData.honedStone = true;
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
    if (!["fmwxk3cu817", "fmwxk41uf23"].includes(node.userData.v2_item_id) || !node.isMesh ||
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

  const pendant = names.get("V2 Dining · Pleated floating paper pendant");
  if (pendant) {
    fitDiningPaperShade(T, pendant);
    const collar = names.get("V2 Dining · Recessed bronze light rim");
    if (collar) collar.material = new T.MeshStandardMaterial({color:0xd5c5ad,metalness:.24,roughness:.6});
  }

  const print = await riverbankPrints(T);
  if (print) {
    for (const [index, suffix] of ["", ".001"].entries()) {
      const mat = names.get("儿童房 · 杏白卡纸" + suffix);
      if (!mat) continue;
      mat.geometry.computeBoundingBox();
      const image = print(mat, index, .222, .288);
      image.rotation.y = Math.PI / 2;
      image.position.x = mat.geometry.boundingBox.max.x + .001;
      for (const motif of ["小幅圆形插画", "小幅点状插画"]) {
        const old = names.get("儿童房 · " + motif + suffix);
        if (old) old.visible = false;
      }
    }
    const mat = names.get("艺术纸");
    const motif = names.get("克制的杏色印花");
    if (mat && motif) {
      const pear = print(mat, 5, .181, .227);
      mat.geometry.computeBoundingBox();
      pear.rotation.y = Math.PI;
      pear.position.z = mat.geometry.boundingBox.min.z - .001;
      motif.visible = false;
    }
  }

  // The small dining cabinet is only 29 cm deep. Set the glazed cups on
  // saucers around the centre of its top and leave the framed print clear.
  const sideboardTop = names.get("奶油矮展示柜 · 薄石台面");
  if (sideboardTop && names.has("低圆手工陶瓶")) {
    sideboardTop.geometry.computeBoundingBox();
    const y = sideboardTop.geometry.boundingBox.max.y;
    const porcelain = new T.MeshStandardMaterial({color:0xe2dfce,roughness:.29});
    const celadon = new T.MeshStandardMaterial({color:0xb1bcab,roughness:.32});
    for (const [x, z, clay] of [[-.068, -.041, porcelain], [.049, .036, celadon]]) {
      turned(sideboardTop,clay,x,y,z,[[.001,.002],[.031,.002],[.060,.009],
        [.064,.012],[.064,.014],[.059,.014],[.037,.006],[.001,.006]]);
      turned(sideboardTop,clay,x,y+.006,z,[[.001,0],[.025,0],[.029,.004],[.038,.038],
        [.041,.064],[.039,.065],[.036,.060],[.032,.031],[.022,.008],[.001,.008]]);
      const handle = new T.CatmullRomCurve3([[.038,.052,0],[.054,.057,0],
        [.059,.041,0],[.051,.026,0],[.035,.022,0]].map(v=>new T.Vector3(...v)));
      mesh(sideboardTop,new T.TubeGeometry(handle,20,.0038,8,false),clay,x,y+.006,z);
    }
  }

  const studyItem = layout.items.find(item => item.roomId === "child" && item.editorType === "desk");
  if (studyItem && names.has("儿童房 · 书桌面")) {
    const desk = place(studyItem.id, true);
    const { widthM: w, depthM: d, heightM: h } = studyItem;
    for (const part of names.values()) {
      if (part.userData.v2_item_id === studyItem.id || part.userData.decor_parent_v2_item_id === studyItem.id ||
          (part.userData.name || part.name) === "儿童房 · 作业本") part.visible = false;
    }
    // Local +Z faces the chair. Keep the entire knee space open below the drawer.
    function deskPart(part) { part.userData.studyOak = true; return part; }
    deskPart(panel(desk, oak, 0, h-.014, 0, w, d, .028, .035)).rotation.x = -Math.PI/2;
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        deskPart(rail(desk, oak, [side*(w/2-.031), .001, end*(d/2-.031)],
          [side*(w/2-.053), h-.026, end*(d/2-.050)], .018, .026));
      }
      deskPart(panel(desk, oak, side*(w/2-.052), h-.055, 0, .028, .061, d-.10));
    }
    deskPart(panel(desk, oak, 0, h-.059, -d/2+.052, w-.11, .069, .022));
    deskPart(panel(desk, oak, 0, h-.060, .002, w-.148, .060, d-.128, .008));
    deskPart(panel(desk, oak, 0, h-.057, d/2-.050, w-.129, .054, .020, .009));
    // A compact adjustable task light sits at the rear corner of the worktop.
    const lamp = new T.Group();
    lamp.position.set(w*.31,h,-d*.25);
    desk.add(lamp);
    const sage = new T.MeshStandardMaterial({color:0xaab5a2,roughness:.52});
    turned(lamp,sage,0,0,0,[[.001,.001],[.059,.001],[.065,.005],[.061,.014],[.048,.019],[.001,.019]]);
    rail(lamp,brass,[.012,.015,0],[.012,.233,0],.006);
    rail(lamp,brass,[.012,.230,0],[-.062,.285,.023],.006);
    const shade = turned(lamp,sage,-.064,.287,.023,[[.001,.004],[.020,.003],
      [.028,-.006],[.056,-.056],[.058,-.064],[.056,-.066],[.052,-.063],[.023,-.010],[.001,-.007]]);
    shade.rotation.z = -.28;
    turned(shade,glaze,0,-.048,0,[[.001,-.012],[.030,-.009],[.044,-.002],[.045,0]]);
    // A slim exercise book has a separate cover and a recessed page block.
    const book = new T.Group();
    book.position.set(-w*.15, h, .02);
    book.rotation.y = .08;
    desk.add(book);
    const cover = new T.MeshStandardMaterial({color:0xcabab0,roughness:.87});
    for (const [y, width, depth, thickness, material] of [
      [.001,.202,.152,.002,cover], [.005,.199,.148,.006,pages], [.009,.202,.152,.002,cover],
    ]) panel(book, material, 0, y, 0, width, depth, thickness, .004).rotation.x = -Math.PI/2;
  }

  const studyChair = layout.items.find(item => item.roomId === "child" && item.editorType === "chair");
  const cushion = names.get("儿童房 · 书椅坐垫");
  const back = names.get("儿童房 · 书椅软背");
  if (studyChair && cushion && back) {
    // The saved upholstered back floats above the seat. Join it to the two
    // rear legs, using the actual pads to locate the tenons.
    const chair = place(studyChair.id, true);
    chair.updateWorldMatrix(true, false);
    const seatBox = new T.Box3().setFromObject(cushion);
    const backBox = new T.Box3().setFromObject(back);
    const seatCenter = chair.worldToLocal(seatBox.getCenter(new T.Vector3()));
    const backCenter = chair.worldToLocal(backBox.getCenter(new T.Vector3()));
    const span = studyChair.widthM * .36;
    for (const side of [-1, 1]) {
      const upright = rail(chair, oak,
        [side*span, seatCenter.y-.03, backCenter.z*.88],
        [side*span, backCenter.y, backCenter.z+.019], .013, .011);
      upright.userData.studyOak = true;
    }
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
        if (print) {
          const face = print(book, 2 + tier*3 + i, width-.008, height-.009);
          face.position.set(0,height/2,.0135);
        }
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

  const entry = layout.rooms.find(room=>room.id==="entry");
  if (entry) {
    const door = names.get("Front door");
    if (door?.isMesh) {
      const frameFinish = new T.MeshStandardMaterial({name:"入户门 · 暖石墨门套",color:0x443d38,roughness:.58});
      const lockFinish = new T.MeshStandardMaterial({name:"入户门 · 哑光枪灰五金",color:0x25282a,roughness:.49,metalness:.32});
      for (const name of ["Hinged door casing.006","Hinged door casing.007","Hinged door header.003"]) {
        const trim = names.get(name);
        if (trim?.isMesh) trim.material = frameFinish;
      }
      for (const name of ["Entry door escutcheon","Entry door lever"]) {
        const part = names.get(name);
        if (part) part.visible = false;
      }

      door.geometry.computeBoundingBox();
      const {min,max} = door.geometry.boundingBox;
      const face = max.z;
      const lockX = min.x + .115;
      const lockY = min.y + 1.04;
      panel(door,lockFinish,lockX,lockY+.052,face+.008,.069,.327,.020,.014);
      panel(door,frameFinish,lockX,lockY+.142,face+.02,.036,.064,.006,.007);
      rail(door,lockFinish,[lockX,lockY,face+.018],[lockX,lockY,face+.068],.012);
      rail(door,lockFinish,[lockX,lockY,face+.068],[lockX+.111,lockY,face+.068],.012,.009);
      const viewerY = min.y + 1.53;
      rail(door,frameFinish,[0,viewerY,face],[0,viewerY,face+.009],.011);
      rail(door,lockFinish,[0,viewerY,face+.009],[0,viewerY,face+.011],.006);
    }

    const bound = new T.Box2().setFromPoints(entry.polygon.map(([x,z])=>new T.Vector2(x,z)));
    const midpoint = bound.getCenter(new T.Vector2());
    const wallFinish = source.get("Warm white mineral plaster")?.clone();
    if (wallFinish) {
      wallFinish.name = "客餐厅与玄关 · 暖白矿物漆";
      wallFinish.color.setHex(0xf5efe6);
      wallFinish.map = null;
      wallFinish.userData.neutralPaint = true;
      for (const name of [
        "外墙.002", "外墙.003", "V2 architecture · wall wall_009",
        "V2 architecture · wall wall_012", "V2 architecture · wall wall_012.001",
        "Above front-door", "Above kitchen-entry", "Above kitchen-dining",
        "室内分隔.005", "室内分隔.007", "室内分隔.008", "室内分隔.009",
        "室内分隔.010", "室内分隔.012", "室内分隔.013", "室内分隔.014", "室内分隔.015",
      ]) {
        const surface = names.get(name);
        if (surface?.isMesh) surface.material = wallFinish;
      }
    }

    const lid = names.get("玄关 ceiling");
    if (lid?.isMesh) {
      lid.material = new T.MeshStandardMaterial({
        name:"玄关 · 柔白顶漆",color:0xf9f7f3,roughness:.91,side:T.DoubleSide,
      });
      lid.material.userData.neutralPaint = true;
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
        color:[1,.956,.884],radiance:12.3});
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
