import { GLTFLoader } from "./vendor/addons/loaders/GLTFLoader.js";
import { makeOxfordPillow } from "./shared-scene-pillowcase.js";
import { applyCottonRelief, loadCottonRelief } from "./shared-scene-cotton-relief.js";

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

function dressCover(T,cover,deck,item,fabric,facing,index) {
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

}

// A filled duvet bends over a rounded mattress. Distance to its perimeter is
// continuous around the foot corners, so the fabric can gather there without
// turning into two intersecting vertical sheets.
function dressMasterBed(T, cover, deck, cotton, lining, knit) {
  cover.geometry.computeBoundingBox();
  const head = cover.geometry.boundingBox.min.z, foot = deck.max.z;
  const length = foot - head, half = (deck.max.x - deck.min.x) / 2;
  const middle = (deck.max.x + deck.min.x) / 2;
  const radius = .065, corner = .095;

  function gatheredFold(across, along, width, reach, lift) {
    return lift * gauss(along / reach)
      * (gauss(across / width) - .38 * gauss((across - 1.45 * width) / width));
  }

  function clothPoint(x, z, offset = 0) {
    const t = (z - head) / length;
    const qx = Math.abs(x) - (half - corner - radius);
    const qz = z - (foot - corner - radius);
    const dx = Math.max(0, qx), dz = Math.max(0, qz);
    const distance = Math.hypot(dx, dz);
    const d = Math.max(0, distance - corner);
    const nx = Math.sign(x) * dx / (distance || 1);
    const nz = dz / (distance || 1);
    const bend = Math.min(d / radius, Math.PI / 2);
    const back = d - radius * Math.sin(bend);
    const down = radius * (1 - Math.cos(bend)) + Math.max(0, d - radius * Math.PI / 2);
    const sideGrip = Math.pow(Math.min(1, Math.abs(x) / half), 3);
    const footGrip = Math.max(0, Math.min(1, (t - .65) / .42));
    const sideWave = Math.sin(z * 19 + 2.2 * x + .85 * Math.sin(9 * z));
    const endWave = Math.sin(x * 18 - 3 * t + .95 * Math.sin(7 * x));
    // Long soft buckles above the bed, and shorter compression wrinkles
    // near the gripped side edges. Leave a broad quiet patch in the middle.
    let lift = .048 + .043 * gauss(x / (.83 * half)) * gauss((t - .45) / .54);
    lift += gatheredFold(z - head - .40 - .14 * x - .06 * x*x, x + .22, .047, .55, .032)
      + gatheredFold(z - head - .56 + .25 * x + .10 * x*x, x - .46, .031, .37, .026)
      + gatheredFold(x - .49 + .45 * (z - foot) + .11 * Math.sin(4*t), t - .72, .050, .32, .038)
      + gatheredFold(x + .66 - .30 * (z - head), t - .28, .029, .29, .021);
    lift += sideGrip * (.010 * sideWave + .006 * Math.sin(34*z - 7*t + x))
      + footGrip * (.011 * endWave + .004 * Math.sin(32*x + 5*t));
    // The upholstered base projects past the mattress. Let the hem fall
    // outside its rail even at the innermost point of a gravity-driven fold.
    const gravity = Math.min(1, d / .19);
    const pleats = Math.sin(z*43 + 2.3*Math.sin(6*z) + 3*gravity)*Math.abs(nx)
      + Math.sin(x*39 - 2*Math.sin(8*x) - 4*gravity)*nz;
    const flute = gravity * (.053 + .014 * (sideWave*Math.abs(nx) + endWave*nz)
      + .008*pleats);
    const outward = Math.sin(bend) * (offset + flute);
    return [middle + x + nx * (outward - back),
      deck.max.y + lift - down + Math.cos(bend) * offset,
      z + nz * (outward - back)];
  }

  const fullWidth = half + .29;
  const xAt = u => (2 * u - 1) * fullWidth;
  const start = x => head + .020 * Math.sin(x*4.7) + .020*x;
  const end = x => foot + .215 + .018 * Math.sin(x*8 + .6) - .013*Math.cos(x*15);
  cover.geometry = fabricMesh(T, 144, 110, (u, v) => {
    const boundary = .032 * Math.sin(9*v+.7) + .021 * Math.sin(18*v-1.3);
    const x = xAt(u) + boundary*Math.pow(Math.abs(2*u-1), 4);
    const z = start(x) + (end(x) - start(x)) * v;
    return [...clothPoint(x,z), x,z];
  }, .28);
  cover.material = cotton;

  function addLayer(name, material, widthSteps, depthSteps, sample, span) {
    const layer = new T.Mesh(fabricMesh(T, widthSteps, depthSteps, sample, span), material);
    layer.name = name;
    layer.castShadow = layer.receiveShadow = true;
    cover.add(layer);
  }

  addLayer("主卧 · 棉被翻领", lining, 128, 28, (u, v) => {
    const x = xAt(u) * .997;
    const reach = .235 + .032 * Math.sin(3.8*x - .3) + .03*x;
    const turn = Math.min(1, v/.86);
    const curl = Math.max(0, (v-.86)/.14) * Math.PI;
    const z = start(x) + turn * reach + .012*Math.sin(curl);
    const crown = .005 + .029 * Math.sin(turn*Math.PI*.87)
      + gatheredFold(z-start(x)-.13-.12*x, x-.31, .027, .47, .014);
    const gap = crown * (1 - .75*(1-Math.cos(curl))/2);
    return [...clothPoint(x,z,gap), x,z];
  }, .28);

  // The throw is folded lengthwise, then laid slightly askew across the foot.
  // Its two long ridges twist and die away independently. Its hanging end
  // follows the same duvet as the upper surface, including at oblique views.
  function throwPoint(u, v, edgeDepth = 0) {
    const x = -half - .070 + u*(2*half + .452)
      + .013*Math.sin(7*v+1.5*u)*Math.pow(u,3);
    const z = head + length*.68 + .095*x/half
      + .030*Math.sin(4.1*x+.4) + v*(.45+.052*Math.sin(3*x-.7));
    const firstFold = .031 * gauss((v-.21-.055*Math.sin(2.7*x))/.080)
      * (.54+.46*gauss((x-.22)/.62));
    const secondFold = .022 * gauss((v-.56+.09*Math.sin(2*x+.3))/.092)
      * (.48+.52*gauss((x+.26)/.58));
    const broad = .006 * gauss((v-.79+.08*x)/.19);
    const edging = .005 * (gauss(v/.040) + gauss((v-1)/.043));
    // The two layers use different wefts and grids. Allow a folded knit
    // hem at the bed rail, where the offset is nearly horizontal and a
    // clearance measured only in height would expose the cotton underneath.
    const overhang = Math.max(Math.abs(x)-half+.08, z-foot+.08);
    const clearance = .009 + .021 * clamp(overhang/.18,0,1);
    const thickness = clearance + firstFold + secondFold + broad + edging;
    const point = clothPoint(x, z, thickness - edgeDepth);
    return [...point, x,z];
  }
  addLayer("主卧 · 燕麦针织搭毯", knit, 144, 54, (u,v)=>throwPoint(u,v), .38);
  // Joined front binding prevents the visible edge from disappearing against
  // the duvet when viewed close to mattress height.
  addLayer("主卧 · 搭毯包边", knit, 144, 1, (u,v)=>throwPoint(u,1,.004*v), .38);
}

function pillow(T,part,size,pivotHeight,phase,sleeping,material,master) {
  if (master && sleeping) {
    const geometry = makeOxfordPillow(T, size, phase);
    geometry.rotateX(.61 + .040*Math.sin(phase));
    geometry.rotateY(.020*Math.sin(phase+.3));
    geometry.computeBoundingBox();
    const board = part.parent?.children.find(node => node.userData.v2_item_id === part.userData.v2_item_id
      && /收边软包床头$|圆角床头$/.test(node.userData.name || node.name));
    const setback = board ? localBounds(T,board,part).max.z - .003 - geometry.boundingBox.min.z : 0;
    geometry.translate(0, pivotHeight - geometry.boundingBox.min.y, setback);
    part.geometry = geometry;
    part.material = material;
    return;
  }
  const halfX=size.x/2, halfZ=size.z/2 * (master ? 1.28 : 1);
  const loft = Math.min(sleeping ? .20 : .15, size.y * (sleeping ? 1.35 : 1.19));
  const rings=22, around=96, pos=[],uv=[],indices=[], seam=[];
  const stitched=(radius,theta,top)=>{
    const co=Math.cos(theta),si=Math.sin(theta);
    const exponent = master ? .33 : .43;
    const x=halfX*Math.sign(co)*Math.abs(co)**exponent*radius;
    const z=halfZ*Math.sign(si)*Math.abs(si)**(master ? .32 : .42)*radius;
    // Fill ends a little before the stitched edge. The outer 9–15 mm
    // flange is flattened and wrinkles locally at the pillow's corners.
    const r=Math.min(1,radius/(master ? .988 : .963));
    const inflate=(1-r**3.9)**.67;
    const shoulder=gauss((radius-.79)/.18);
    const pinch=gauss(Math.sin(theta+.72+phase*.10)*6.3)*shoulder
      +.64*gauss(Math.sin(theta-.84+phase*.08)*8)*shoulder;
    const load=gauss((x/halfX-.10*Math.sin(phase))/.64)*gauss((z/halfZ+.04)/.61);
    const lift=top ? loft*(.67-.12*load-.13*pinch) : -loft*.31;
    const flange=(.007*Math.sin(theta*3+phase)+.003*Math.cos(5*theta))*radius**3;
    if (!master) return [x,flange+inflate*lift,z];
    const lateral = Math.abs(x) / halfX, along = z / halfZ;
    const hem = gauss((lateral - .80) / .21);
    const creases = .015 * hem * Math.sin(12*along + 5*lateral + phase)
      * gauss((along-.07)/.68) + .010*gauss((radius-.69)/.24)
      * gauss((along+.36*lateral-.31)/.13);
    const sidePull = gauss((lateral-.72)/.25) * gauss((along+.17)/.88);
    const channels = Math.sin(17*along + 5*lateral + .7*Math.sin(5*lateral+phase));
    const indent = .021 * gauss((x/halfX+.07*Math.sin(phase))/.73)
      * gauss((along+.10)/.47);
    const tip = Math.pow(lateral, 4) * Math.pow(Math.abs(along), 3);
    const held = top ? creases + .012*sidePull*channels - indent : 0;
    return [x + Math.sign(x)*.023*tip, flange + inflate*(lift + held) + .016*tip,
      z + .009*hem*Math.sin(7*along+phase) + .008*tip*Math.sign(z)];
  };
  for (const top of [true,false]) {
    const first=pos.length/3;
    pos.push(...stitched(0,0,top));uv.push(.5,.5);
    for (let ring=1;ring<=rings;ring++) for(let n=0;n<around;n++) {
      const theta=2*Math.PI*n/around;
      const radius = master ? 1 - (1-ring/rings)**1.36 : ring/rings;
      const p=stitched(radius,theta,top);
      const tile = master ? (sleeping ? .28 : .38) : .36;
      pos.push(...p);uv.push(.5+p[0]/tile,.5+p[2]/tile);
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
  const trim=new T.TubeGeometry(new T.CatmullRomCurve3(seam,true),around,master ? .0007 : .0014,4,true);
  const lean=master ? .83 : (sleeping ? .35+.055*Math.sin(phase) : .57);
  const rumple=.024*Math.sin(phase+0.30);
  g.rotateX(lean);g.rotateY(rumple);trim.rotateX(lean);trim.rotateY(rumple);
  g.computeBoundingBox();
  const adjust=pivotHeight-g.boundingBox.min.y;
  g.translate(0,adjust,0);trim.translate(0,adjust,0);
  part.geometry=g;part.material=material;
  const welt=new T.Mesh(trim,material);welt.name="枕套 · 缝边";part.add(welt);
}

async function bedroomTextileMaps(T, name) {
  const loader = new T.TextureLoader();
  async function load(channel) {
    const file = new URL(`./assets/finishes/${name}-${channel}.jpg`, import.meta.url);
    const texture = await loader.loadAsync(file.href).catch(() => null);
    if (texture) {
      texture.wrapS = texture.wrapT = T.RepeatWrapping;
      texture.anisotropy = 8;
      if (channel === "color") texture.colorSpace = T.SRGBColorSpace;
    }
    return texture;
  }
  return Promise.all([load("color"), load("normal")]);
}

async function loadLumbarCushion() {
  const url = new URL("./assets/models/slouched-lumbar-cushion.glb", import.meta.url);
  const gltf = await new GLTFLoader().loadAsync(url.href).catch(() => null);
  return gltf?.scene.getObjectByProperty("isMesh", true);
}

function clothWithContactLighting(source, geometry) {
  const hasCones = geometry.hasAttribute("_cloth_sky_pos") && geometry.hasAttribute("_cloth_sky_neg");
  const fabric = source.clone();
  fabric.onBeforeCompile = shader => {
    const ambient = "mix(0.55, 1.0, vClothVisibility)";
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        attribute float _cloth_ao;
        varying float vClothVisibility;
        ${hasCones ? `attribute vec4 _cloth_sky_pos, _cloth_sky_neg;
          varying vec3 vClothSkyPos, vClothSkyNeg;` : ""}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vClothVisibility = _cloth_ao;
        ${hasCones ? "vClothSkyPos = _cloth_sky_pos.xyz; vClothSkyNeg = _cloth_sky_neg.xyz;" : ""}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying float vClothVisibility;
        ${hasCones ? `#define CLOTH_WINDOW_VISIBILITY
          varying vec3 vClothSkyPos, vClothSkyNeg;
          float clothWindowTransmission(vec3 direction);` : ""}`)
      // Pale cotton scatters light back into the fold, even when little of
      // the room is visible from the narrow gap under the turnback.
      .replace("#include <aomap_fragment>",
        `#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= ${ambient};`);
    if (hasCones) {
      shader.fragmentShader = shader.fragmentShader.replace("void main() {", `
        #ifndef USE_TRANSMISSION
          uniform mat4 modelMatrix;
        #endif
        float clothWindowTransmission(vec3 direction) {
          // The glazing supplies its direction in world space. Look up its
          // visibility in the bed's axes, independent of camera and scale.
          vec3 local = vec3(dot(direction, normalize(modelMatrix[0].xyz)),
                            dot(direction, normalize(modelMatrix[1].xyz)),
                            dot(direction, normalize(modelMatrix[2].xyz)));
          vec3 cones = mix(vClothSkyNeg, vClothSkyPos, step(vec3(0.), local));
          // aomap_fragment will apply ambient visibility to all indirect
          // light. Replace it for this pane alone so it is never counted twice.
          return dot(local * local, cones) / ${ambient};
        }
        void main() {`);
    }
  };
  fabric.customProgramCacheKey = () => hasCones ? "cloth-window-visibility" : "cloth-contact-visibility";
  return fabric;
}

function fitSimulatedBedding(T, cover, deck, drape, cotton, lining, knit, relief, withThrow, wallZ) {
  if (!drape || !cover.parent) return false;
  const size = drape.userData.mattressSizeMeters;
  if (!Array.isArray(size) || size.length !== 2 ||
      !size.every(value => Number.isFinite(value) && value > 0)) return false;

  const finishes = { Duvet: cotton, Turnback: lining, Throw: knit };
  const hasThrow = drape.children.some(part => part.name.startsWith("Throw"));
  const layers = new Set();
  drape.traverse(part => {
    if (!part.isMesh) return;
    const layer = Object.keys(finishes).find(prefix => part.name.startsWith(prefix));
    if (layer) {
      layers.add(layer);
      if (layer === "Throw" && !withThrow) {
        part.visible = false;
        return;
      }
      // The baked cloth visibility includes the folded throw on the duvet.
      const useBakedContact = !hasThrow || withThrow || layer !== "Duvet";
      part.material = useBakedContact && part.geometry.hasAttribute("_cloth_ao")
        ? clothWithContactLighting(finishes[layer], part.geometry) : finishes[layer].clone();
      applyCottonRelief(T, part.material, relief, layer);
      part.material.userData.thinWovenSurface = true;
      part.castShadow = part.receiveShadow = true;
    }
  });
  if (!layers.has("Duvet") || !layers.has("Turnback") || (withThrow && !layers.has("Throw"))) return false;

  // The asset's origin is the centre of the *mattress top*. The editor's bed
  // footprint includes the upholstered frame and would shift the hanging hem.
  drape.scale.set((deck.max.x - deck.min.x) / size[0], 1, (deck.max.z - deck.min.z) / size[1]);
  drape.position.set((deck.min.x + deck.max.x) / 2, deck.max.y, (deck.min.z + deck.max.z) / 2);
  cover.updateMatrix();
  drape.applyMatrix4(cover.matrix);
  drape.userData.v2_item_id = cover.userData.v2_item_id;
  cover.parent.add(drape);
  if (Number.isFinite(wallZ)) {
    // Tuck only the far hem into the space between mattress and wall.
    // The free side keeps the original simulated folds and falloff.
    const limit = drape.getWorldPosition(new T.Vector3());
    limit.z = wallZ - .006;
    drape.worldToLocal(limit);
    const side = Math.sign(limit.x);
    const edge = size[0] / 2;
    if (Math.abs(limit.x) > edge) drape.traverse(part => {
      if (!part.isMesh || !part.visible) return;
      const source = part.geometry;
      source.computeBoundingBox();
      const hem = side < 0 ? -source.boundingBox.min.x : source.boundingBox.max.x;
      if (hem <= Math.abs(limit.x)) return;
      const geometry = source.clone();
      const positions = geometry.getAttribute("position");
      const foldDepth = (Math.abs(limit.x) - edge) / (hem - edge);
      for (let i = 0; i < positions.count; i++) {
        const distance = side * positions.getX(i);
        if (distance > edge) positions.setX(i, side * (edge + (distance - edge) * foldDepth));
      }
      geometry.computeVertexNormals();
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      part.geometry = geometry;
    });
  }
  cover.visible = false;
  return true;
}

function fitLumbarCushion(T, part, asset, size, support) {
  const geometry = asset.geometry.clone();
  geometry.computeBoundingBox();
  const original = geometry.boundingBox.getSize(new T.Vector3());
  // The asset has a bottom-centred origin and its own backward lean.
  // Fit it to the saved pillow, leaving its two drawn corners asymmetric.
  geometry.scale(size.x/original.x, size.z*1.05/original.y, size.y*1.72/original.z);
  geometry.translate(0,support,0);
  part.geometry = geometry;
  part.material = asset.material;
}

export async function dressSavedBeds(T,meshes,beds,layout,cotton) {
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
  const usesDrapedBedding = roomId => ["master", "guest", "flex", "child"].includes(roomId);
  const childSideWall = layout?.walls.find(wall => wall.id === "wall-child-laundry");
  const loadDrape = file => new GLTFLoader().loadAsync(new URL("./assets/models/" + file, import.meta.url).href)
    .then(gltf => gltf.scene).catch(() => null);
  const hasSingleBed = beds.some(cover => saved.get(cover.userData.v2_item_id)?.roomId === "child");
  const beddingAssets = beds.some(cover => usesDrapedBedding(saved.get(cover.userData.v2_item_id)?.roomId))
    ? await Promise.all([
        bedroomTextileMaps(T, "jersey-bed-cotton"), bedroomTextileMaps(T, "oatmeal-chevron-knit"),
        loadLumbarCushion(), loadDrape("master-bed-drape.glb"), loadCottonRelief(T),
        hasSingleBed ? loadDrape("single-bed-drape.glb") : null
      ])
    : null;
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
    const master = item.roomId === "master";
    let lumbarMaterial, lumbarAsset, cottonRelief;
    const draped = usesDrapedBedding(item.roomId);
    if (draped) {
      const [[cottonMap, cottonNormal], [knitMap, knitNormal], asset, template, relief, single] = beddingAssets;
      const drape = (item.roomId === "child" ? single : template)?.clone(true);
      cottonRelief = relief;
      lumbarAsset = asset;
      cloth.map = turned.map = cottonMap;
      if (cottonNormal) cloth.normalMap = turned.normalMap = cottonNormal;
      cloth.color.setHex(master ? (cottonMap ? 0xfaf4ec : 0xe1ddd4) : body);
      turned.color.setHex(master ? (cottonMap ? 0xfff9f1 : 0xe6e1d7) : lining);
      cloth.normalScale?.setScalar(.89); turned.normalScale?.setScalar(.80);
      cloth.sheen = turned.sheen = .18;
      cloth.sheenRoughness = turned.sheenRoughness = .91;
      cloth.specularIntensity = turned.specularIntensity = .22;
      const throwFabric = (knit || cloth).clone();
      throwFabric.name = item.name + " · 人字针织搭毯";
      throwFabric.map = knitMap; throwFabric.roughnessMap = null;
      if (knitNormal) throwFabric.normalMap = knitNormal;
      throwFabric.color.setHex(item.roomId === "flex" ? 0xe1e2d7 : (knitMap ? 0xfffffd : 0xbbb3a6));
      throwFabric.normalScale?.setScalar(.69);
      throwFabric.side = T.DoubleSide;
      throwFabric.roughness = .95;
      throwFabric.sheen = .16; throwFabric.sheenRoughness = .9;
      throwFabric.specularIntensity = .18;
      if (!lumbarAsset && item.roomId !== "child") {
        lumbarMaterial = throwFabric.clone();
        lumbarMaterial.name = "主卧 · 灰杏针织腰枕";
        const [lumbarMap, lumbarNormal] = await bedroomTextileMaps(T, "oatmeal-bed-knit");
        lumbarMaterial.map = lumbarMap;
        lumbarMaterial.normalMap = lumbarNormal || knit?.normalMap || cloth.normalMap;
        lumbarMaterial.normalScale?.setScalar(1.20);
        lumbarMaterial.color.setHex(lumbarMap ? 0xe0d9d2 : 0xaaa399);
      }
      const wallZ = item.roomId === "child" && childSideWall
        ? childSideWall.start[1] - childSideWall.thicknessM / 2 : undefined;
      if (!fitSimulatedBedding(T, cover, deck, drape, cloth, turned, throwFabric, relief, master || item.roomId === "flex", wallZ)) {
        if (item.roomId === "child") dressCover(T,cover,deck,item,cloth,turned,index);
        else dressMasterBed(T,cover,deck,cloth,turned,throwFabric);
      }
    } else {
      dressCover(T,cover,deck,item,cloth,turned,index);
    }
    let n=0;
    for (const part of parts) {
      const name=nameOf(part);
      if (/床尾披边|床盖自然垂边|精细翻折|棉被包脚|被角垂褶|临门棉被垂边/.test(name)) part.visible=false;
      const sleeping=/象牙枕(?:\.\d+)?$|米白枕头$/.test(name);
      if (!sleeping && !/腰枕$|灰蓝靠垫$/.test(name)) continue;
      part.geometry.computeBoundingBox();
      const size=part.geometry.boundingBox.getSize(new T.Vector3());
      const supporting = localBounds(T, mattress, part).max.y + (sleeping ? -.001 : .013);
      if (lumbarAsset && !sleeping) {
        fitLumbarCushion(T,part,lumbarAsset,size,supporting);
        if (item.roomId === "child") {
          part.material = part.material.clone();
          part.material.name = "儿童房 · 灰绿针织靠枕";
          // The source yarn is dyed taupe. Use the pale cotton base with
          // the cushion's knitted relief so sage stays light in shade.
          part.material.map = cloth.map;
          part.material.color.setHex(0xd0d8c1);
        }
      } else {
        const fabric = sleeping ? (draped ? turned.clone() : turned) : (lumbarMaterial || part.material);
        if (draped && sleeping) applyCottonRelief(T, fabric, cottonRelief, n%2 ? "rightCase" : "leftCase");
        pillow(T,part,size,supporting,index+1.17*n++,sleeping,fabric,draped);
      }
    }
  }
}
