// Dress the saved bed and both saved tops in their own coordinate frames.
// All additions stay inside the original furniture footprints.
function turned(T, parent, material, profile) {
  const path = profile.map(([radius, height]) => new T.Vector2(radius, height));
  const part = new T.Mesh(new T.LatheGeometry(path, 64), material);
  parent.add(part);
  return part;
}

function book(T, parent, coverMaterial, paperMaterial) {
  const volume = new T.Group();
  volume.name = "床头读物 · 布面精装";
  for (const [w, h, d, x, y, material] of [
    [.122, .0022, .174, 0, .0011, coverMaterial],
    [.117, .019, .168, .0004, .0117, paperMaterial],
    [.122, .0022, .174, 0, .0223, coverMaterial],
    [.003, .021, .174, -.0595, .0117, coverMaterial],
  ]) {
    const part = new T.Mesh(new T.BoxGeometry(w, h, d), material);
    part.position.set(x, y, 0);
    volume.add(part);
  }
  volume.rotation.y = -.09;
  parent.add(volume);
  return volume;
}

function potteryLamp(T, top, materials) {
  const lamp = new T.Group();
  lamp.name = "床头 · 杏白陶瓶布罩灯";
  top.add(lamp);
  // A narrow biscuit foot, rounded shoulder and turned neck catch the side light.
  turned(T, lamp, materials.clay, [
    [.0001, 0], [.044, 0], [.045, .004], [.044, .007], [.052, .014],
    [.062, .031], [.069, .055], [.071, .078], [.070, .095], [.065, .112],
    [.056, .128], [.043, .142], [.030, .153], [.025, .161], [.024, .175], [.016, .178],
  ]);
  turned(T, lamp, materials.metal, [[.012, .174], [.014, .177], [.014, .182], [.009, .184],
    [.009, .238], [.001, .238]]);
  turned(T, lamp, materials.linen, [
    [.109, .170], [.110, .172], [.109, .175], [.061, .305], [.060, .309], [.058, .310],
  ]);
  // Keep the hollow mouth and its rolled rims visible from an adult's eye level.
  turned(T, lamp, materials.lining, [[.058, .310], [.0565, .308], [.0575, .304],
    [.106, .175], [.107, .171], [.109, .170]]);
  const bulb = new T.Mesh(new T.SphereGeometry(.022, 24, 16), materials.diffuser);
  bulb.position.y = .229;
  lamp.add(bulb);
  return lamp;
}

function readingLamp(T, top, materials) {
  const lamp = new T.Group();
  lamp.name = "窗边 · 可调小阅读灯";
  top.add(lamp);
  turned(T, lamp, materials.enamel, [[.0001, .001], [.053, .001], [.057, .004],
    [.057, .009], [.053, .013], [.046, .015], [.001, .015]]);
  turned(T, lamp, materials.metal, [[.0065, .014], [.0065, .021], [.0043, .024],
    [.0043, .225], [.012, .226], [.012, .233], [.004, .235]]);
  const hood = new T.Group();
  hood.position.y = .230;
  hood.rotation.z = .53;
  lamp.add(hood);
  turned(T, hood, materials.enamel, [[.051, -.075], [.052, -.072], [.048, -.060],
    [.036, -.034], [.020, -.011], [.013, .003], [.010, .009], [.001, .011]]);
  const diffuser = new T.Mesh(new T.CircleGeometry(.049, 40), materials.diffuser);
  diffuser.position.y = -.073;
  diffuser.rotation.x = Math.PI / 2;
  hood.add(diffuser);
  return lamp;
}

function roundOutline(T, width, height, radius) {
  const x = width * .5, y = height * .5;
  const r = Math.min(radius, x * .8, y * .8);
  const path = new T.Shape();
  path.moveTo(-x + r, -y);
  path.lineTo(x - r, -y); path.quadraticCurveTo(x, -y, x, -y + r);
  path.lineTo(x, y - r); path.quadraticCurveTo(x, y, x - r, y);
  path.lineTo(-x + r, y); path.quadraticCurveTo(-x, y, -x, y - r);
  path.lineTo(-x, -y + r); path.quadraticCurveTo(-x, -y, -x + r, -y);
  // Equal samples per segment keep the straight long edges planar through each ring.
  return path.getPoints(12).slice(0, -1);
}

function upholsteredHeadboard(T, board) {
  board.geometry.computeBoundingBox();
  const bounds = board.geometry.boundingBox;
  const center = bounds.getCenter(new T.Vector3());
  const size = bounds.getSize(new T.Vector3());
  const front = size.z / 2, width = size.x, height = size.y;
  const points = [], uv = [], ix = [];
  const rings = [
    // width inset, height inset, distance along the local depth
    [.044, .044, -front], [.015, .015, -front + .006], [.003, .003, -front + .021],
    [0, 0, -.002], [.002, .002, front - .026], [.008, .008, front - .014],
    [.016, .016, front - .008], [.030, .030, front - .003],
    [.052, .052, front], [.100, .095, front + .004], [width * .32, height * .32, front + .008],
  ];
  let loop;
  let previousCount = 0;
  for (const [ring, [dx, dy, depth]] of rings.entries()) {
    const outline = roundOutline(T, width - dx * 2, height - dy * 2, .056);
    if (ring === 6) loop = outline.map(p => new T.Vector3(center.x + p.x, center.y + p.y, center.z + depth + .001));
    const offset = points.length / 3;
    for (const [i, p] of outline.entries()) {
      points.push(center.x + p.x, center.y + p.y, center.z + depth);
      uv.push(p.x / .40, p.y / .40);
      if (!ring) continue;
      const a = offset - previousCount + i, b = offset - previousCount + (i + 1) % previousCount;
      const c = offset + i, d = offset + (i + 1) % outline.length;
      ix.push(a, b, c, b, d, c);
    }
    previousCount = outline.length;
  }
  const end = points.length / 3, first = end - previousCount;
  points.push(center.x, center.y, center.z + front + .009, center.x, center.y, center.z - front);
  uv.push(0, 0, 0, 0);
  for (let i = 0; i < previousCount; i++) {
    const next = (i + 1) % previousCount;
    ix.push(first + i, first + next, end, next, i, end + 1);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(ix);
  geometry.computeVertexNormals();
  const original = board.geometry;
  board.geometry = geometry;
  original.dispose();

  const weave = board.material.clone();
  weave.name = "主卧 · 杏白细织床头";
  weave.color.setHex(0xe1d3c3);
  weave.normalScale?.setScalar(.20);
  weave.roughness = .84;
  if ("sheen" in weave) { weave.sheen = .24; weave.sheenRoughness = .80; }
  board.material = weave;
  const seam = new T.CatmullRomCurve3(loop, true, "centripetal");
  const thread = new T.MeshStandardMaterial({color:0xd1c1ad, roughness:.87});
  const welt = new T.Mesh(new T.TubeGeometry(seam, 180, .0019, 6, true), thread);
  welt.name = "软包床头 · 同色滚边";
  board.add(welt);
}

export function finishBedroomBedside(T, meshes, layout) {
  const bed = layout.items.find(item => item.roomId === "master" && item.name === "双人床");

  const nameOf = node => node.userData.name || node.name;
  const board = bed && meshes.find(mesh => mesh.userData.v2_item_id === bed.id && nameOf(mesh).endsWith("收边软包床头"));
  if (board) upholsteredHeadboard(T, board);
  const window = layout.openings.find(opening => opening.id === "master-south-window");
  const tables = layout.items.filter(item => ["master", "guest", "flex"].includes(item.roomId) && item.editorType === "nightstand");
  const windowZ = window && (window.segment[0][1] + window.segment[1][1]) / 2;
  const windowTable = tables.filter(table => table.roomId === "master" && window)
    .sort((a, b) => Math.abs(a.center[1] - windowZ) - Math.abs(b.center[1] - windowZ))[0];
  const linen = new T.MeshStandardMaterial({name:"灯罩 · 杏白细织布", color:0xf0e4cf,
    roughness:.86, normalMap:board?.material.normalMap ?? null, normalScale:new T.Vector2(.10,.10)});
  const materials = {
    linen,
    lining:new T.MeshStandardMaterial({color:0xe9ddca, roughness:.80}),
    clay:new T.MeshPhysicalMaterial({name:"灯座 · 蛋壳釉陶", color:0xe8ddcb, roughness:.48, clearcoat:.18, clearcoatRoughness:.33}),
    metal:new T.MeshStandardMaterial({name:"床灯 · 雾面香槟镍", color:0x9f9076, roughness:.35, metalness:.72}),
    diffuser:new T.MeshStandardMaterial({color:0xf7efe2, roughness:.54}),
    enamel:new T.MeshStandardMaterial({name:"阅读灯 · 燕麦白搪瓷", color:0xe4dbcb, roughness:.46, metalness:.12}),
  };
  for (const table of tables) {
    const top = meshes.find(mesh => mesh.userData.v2_item_id === table.id && /薄橡木台面(?:\.\d+)?$/.test(nameOf(mesh)));
    if (!top) continue;
    // Older exports extended the lacquered carcass up through the oak cap.
    // Seat the cap on the carcass so only wood is visible beneath the lamp.
    const body = meshes.find(mesh => mesh.userData.v2_item_id === table.id && nameOf(mesh).endsWith("圆弧柜身"));
    if (body) {
      const capBox = new T.Box3().setFromObject(top);
      const bodyBox = new T.Box3().setFromObject(body);
      const overlap = bodyBox.max.y - capBox.min.y;
      const height = bodyBox.max.y - bodyBox.min.y;
      if (overlap > .001 && overlap < height) {
        body.scale.y *= (height - overlap) / height;
        body.position.y += bodyBox.min.y - new T.Box3().setFromObject(body).min.y;
      }
    }
    for (const mesh of meshes) {
      if (mesh.userData.decor_parent_v2_item_id === table.id && /迷你灯座|阅读灯立杆|米色褶布小灯罩/.test(nameOf(mesh))) mesh.visible = false;
    }
    top.geometry.computeBoundingBox();
    const surface = new T.Group();
    surface.name = "床头柜 · 台面陈设";
    surface.userData.decor_parent_v2_item_id = table.id;
    surface.position.copy(top.geometry.boundingBox.getCenter(new T.Vector3()));
    surface.position.y = top.geometry.boundingBox.max.y + .0005;
    top.add(surface);
    if (table === windowTable) {
      readingLamp(T, surface, materials).position.set(-table.widthM*.07, 0, -table.depthM*.12);
    } else {
      potteryLamp(T, surface, materials).position.set(-table.widthM*.19, 0, -table.depthM*.09);
      if (table.roomId !== "master") continue;
      const binding = new T.MeshStandardMaterial({color:0xc3af91, roughness:.83});
      const paper = new T.MeshStandardMaterial({color:0xe1d6c1, roughness:.91});
      book(T, surface, binding, paper).position.set(table.widthM*.235, 0, table.depthM*.09);
    }
  }
}
