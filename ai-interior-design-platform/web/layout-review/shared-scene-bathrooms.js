const showerIds = new Set(["fmwxk4sew29", "fmwxk51p232"]);
const publicToiletId = "fmwxk4vak30";
const slidingHeight = 2.06;
const leafThickness = 0.018;

// V3 wet/dry boundaries in metres, inside the finished room faces.
const enclosures = [
  { id: "public-shower-slider", name: "公卫磨砂移门", axis: "x", wallAt: -8.94, ends: [2.99, 4.52],
    showerMount: [2.967, -9.30], showerYaw: Math.PI / 2 },
  { id: "master-shower-slider", name: "主卫磨砂移门", axis: "z", wallAt: 0.992, ends: [-6.31, -4.74], stacksAtStart: true,
    showerMount: [0.49, -4.729], showerYaw: Math.PI },
];

function segment(enclosure, start, end, offset = 0) {
  const cross = enclosure.wallAt + offset;
  const point = value => enclosure.axis === "x" ? [value, cross] : [cross, value];
  return { start: point(start), end: point(end), thicknessM: leafThickness };
}

export function prepareSharedBathrooms(scene) {
  const ids = new Set(scene.items.map(item => item.id));
  if (![publicToiletId, ...showerIds].every(id => ids.has(id))) return null;
  const previousToilet = scene.items.find(item => item.id === publicToiletId);
  const toilet = { ...previousToilet, center: [4.17, -8.58], rotationRad: Math.PI / 2 };
  scene.items = scene.items.filter(item => !showerIds.has(item.id))
    .map(item => item.id === toilet.id ? toilet : item);
  const doors = enclosures.map(enclosure => {
    const [start, end] = enclosure.ends;
    const middle = (start + end) / 2;
    const fixed = enclosure.stacksAtStart ? [start, middle + 0.012] : [middle - 0.012, end];
    const closed = enclosure.stacksAtStart ? [middle, end] : [start, middle];
    const opened = enclosure.stacksAtStart ? [start, middle] : [middle, end];
    return {
      ...enclosure,
      fixed: segment(enclosure, ...fixed, -0.016),
      closed: segment(enclosure, ...closed, 0.016),
      opened: segment(enclosure, ...opened, 0.016),
      heightM: slidingHeight,
      initiallyOpen: true,
    };
  });
  return { doors, previousToilet, toilet };
}

function addShowerFixture(T, model, door, nickel, nozzles) {
  const fixture = new T.Group();
  fixture.name = `${door.name} · 开口侧墙装花洒`;
  fixture.position.set(door.showerMount[0], 0, door.showerMount[1]);
  fixture.rotation.y = door.showerYaw;
  model.add(fixture);

  function cylinder(radius, length, [x, y, z], rotationX = 0, rotationZ = 0, material = nickel) {
    const mesh = new T.Mesh(new T.CylinderGeometry(radius, radius, length, 32), material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rotationX, 0, rotationZ);
    fixture.add(mesh);
  }

  function pipe(points, radius, steps) {
    const curve = new T.CatmullRomCurve3(points.map(point => new T.Vector3(...point)));
    fixture.add(new T.Mesh(new T.TubeGeometry(curve, steps, radius, 10), nickel));
  }

  for (const x of [-0.079, 0.079]) {
    cylinder(0.031, 0.012, [x, 1.04, 0.009], Math.PI / 2);
    cylinder(0.015, 0.058, [x, 1.04, 0.041], Math.PI / 2);
  }
  cylinder(0.022, 0.226, [0, 1.04, 0.073], 0, Math.PI / 2);
  cylinder(0.025, 0.019, [0.114, 1.04, 0.073], 0, Math.PI / 2);
  cylinder(0.023, 0.012, [0, 1.84, 0.009], Math.PI / 2);
  cylinder(0.011, 0.062, [0, 1.84, 0.042], Math.PI / 2);
  pipe([[0, 1.04, 0.073], [0, 1.55, 0.073], [0, 2.09, 0.073],
    [0, 2.16, 0.105], [0, 2.166, 0.20], [0, 2.166, 0.31], [0, 2.134, 0.325]], 0.010, 48);
  cylinder(0.111, 0.015, [0, 2.126, 0.325]);
  cylinder(0.102, 0.004, [0, 2.117, 0.325], 0, 0, nozzles);
  cylinder(0.027, 0.012, [0.145, 1.45, 0.009], Math.PI / 2);
  cylinder(0.013, 0.087, [0.145, 1.45, 0.055], Math.PI / 2);
  cylinder(0.012, 0.14, [0.145, 1.49, 0.105], -0.26);
  cylinder(0.029, 0.012, [0.145, 1.568, 0.092], Math.PI / 2 - 0.26);
  cylinder(0.024, 0.003, [0.145, 1.571, 0.101], Math.PI / 2 - 0.26, 0, nozzles);
  pipe([[-0.05, 1.02, 0.073], [-0.07, 0.74, 0.084], [-0.04, 0.46, 0.095],
    [0.08, 0.39, 0.105], [0.19, 0.56, 0.094], [0.18, 1.15, 0.101], [0.145, 1.42, 0.124]], 0.0055, 48);
}

export function addSharedBathroomDoors(T, model, bathrooms) {
  if (!bathrooms) return new Map();
  const toiletParts = [];
  const privacyGlass = new T.MeshStandardMaterial({ name: "双卫外窗 · 漫射磨砂玻璃",
    color: 0xdbe1e4, emissive: 0xdfe7ed, emissiveIntensity: 0.57, roughness: 0.83, side: T.DoubleSide });
  privacyGlass.userData.transmitsDaylight = true;
  model.traverse(node => {
    const id = node.userData.v2_item_id ?? node.userData.decor_parent_v2_item_id;
    if (showerIds.has(id)) node.visible = false;
    if (id === publicToiletId) toiletParts.push(node);
    const name = node.userData.name || node.name;
    if (node.material?.name === "Clear glass" &&
        (node.userData.shared_scene_window_ids === "public-bath-north-window" || name === "Window pane.006")) {
      node.material = privacyGlass;
    }
  });

  const { previousToilet, toilet, doors } = bathrooms;
  const relocated = new T.Group();
  relocated.name = "公卫 · 干区马桶";
  relocated.position.set(previousToilet.center[0], 0, previousToilet.center[1]);
  model.add(relocated);
  // Parent meshes and fittings move together. Skip children already carried by a tagged ancestor.
  const parts = new Set(toiletParts);
  for (const part of toiletParts) {
    let ancestor = part.parent;
    while (ancestor && !parts.has(ancestor)) ancestor = ancestor.parent;
    if (!ancestor) relocated.attach(part);
  }
  relocated.position.set(toilet.center[0], 0, toilet.center[1]);
  relocated.rotation.y = previousToilet.rotationRad - toilet.rotationRad;

  const opaque = new T.MeshStandardMaterial({ color: 0xe9e4d8, roughness: 0.53 });
  const nickel = new T.MeshStandardMaterial({ color: 0xb0a18a, metalness: 0.5, roughness: 0.36 });
  const nozzles = new T.MeshStandardMaterial({ color: 0x666057, roughness: 0.74 });

  function piece(parent, material, width, height, depth, x, y, z) {
    const mesh = new T.Mesh(new T.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
  }

  return new Map(doors.map(door => {
    addShowerFixture(T, model, door, nickel, nozzles);
    const [start, end] = door.ends;
    const span = end - start;
    const frame = new T.Group();
    frame.name = door.name;
    if (door.axis === "x") frame.position.z = door.wallAt;
    else {
      frame.position.x = door.wallAt;
      frame.rotation.y = -Math.PI / 2;
    }
    model.add(frame);
    const center = (start + end) / 2;
    piece(frame, nickel, span, 0.012, 0.06, center, 0.006, 0);
    piece(frame, nickel, span, 0.038, 0.06, center, slidingHeight + 0.008, 0);
    for (const at of [start, end]) {
      piece(frame, nickel, 0.024, slidingHeight, 0.054, at, slidingHeight / 2, 0);
    }

    const axisIndex = door.axis === "x" ? 0 : 1;
    const trackSide = door.axis === "x" ? 1 : -1;
    const fixedCenter = (door.fixed.start[axisIndex] + door.fixed.end[axisIndex]) / 2;
    const height = slidingHeight - 0.034;
    piece(frame, opaque, span / 2 + 0.012, height, leafThickness, fixedCenter, height / 2 + 0.016, -0.016 * trackSide);

    const node = new T.Group();
    node.name = door.name + " · 活动门扇";
    frame.add(node);
    node.position.z = 0.016 * trackSide;
    const width = span / 2;
    piece(node, opaque, width, height, leafThickness, 0, height / 2 + 0.016, 0);
    for (const edge of [-1, 1]) {
      piece(node, nickel, 0.013, height, leafThickness + 0.004, edge * width / 2, height / 2 + 0.016, 0);
    }
    const handle = (door.stacksAtStart ? 1 : -1) * (width / 2 - 0.063);
    for (const side of [-1, 1]) piece(node, nickel, 0.017, 0.14, 0.023, handle, 1.06, side * 0.018);

    function setOpen(open) {
      const leaf = open ? door.opened : door.closed;
      node.position.x = (leaf.start[axisIndex] + leaf.end[axisIndex]) / 2;
    }
    setOpen(door.initiallyOpen);
    return [door.id, { node, setOpen }];
  }));
}
