import { tailorStudyPad } from "./shared-scene-seat-pad.js";
import { applyWoodWash } from "./shared-scene-wood-wash.js";

// Box-map the machined boards in metres. Furniture can be rotated in the
// workbench without rotating its veneer off the board or stretching the edges.
function mapBoard(THREE, mesh, repeatM, directional) {
  const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  const positions = geometry.attributes.position;
  geometry.computeBoundingBox();
  const size = geometry.boundingBox.getSize(new THREE.Vector3());
  const scale = mesh.getWorldScale(new THREE.Vector3());
  size.multiply(scale);
  const axes = [0, 1, 2].sort((a, b) => Math.abs(size.getComponent(b)) - Math.abs(size.getComponent(a)));
  const uv = new Float32Array(positions.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < positions.count; i += 3) {
    a.fromBufferAttribute(positions,i);
    b.fromBufferAttribute(positions,i+1).sub(a);
    c.fromBufferAttribute(positions,i+2).sub(a);
    const normal = b.cross(c);
    const major = [Math.abs(normal.x), Math.abs(normal.y), Math.abs(normal.z)];
    const face = major.indexOf(Math.max(...major));
    const plane = (directional ? axes : [2,0,1]).filter(axis => axis !== face);
    for (let k = i; k < i+3; k++) {
      a.fromBufferAttribute(positions,k).multiply(scale);
      uv[2*k] = a.getComponent(plane[1]) / repeatM;
      uv[2*k+1] = a.getComponent(plane[0]) / repeatM;
    }
  }
  geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  geometry.deleteAttribute('tangent');
  mesh.geometry = geometry;
}

export async function finishJoinery(THREE, model) {
  const loader = new THREE.TextureLoader();
  async function finishMaps(prefix, channels = ['color','normal','roughness']) {
    const maps = await Promise.all(channels.map(async channel => {
      const url = new URL('./assets/finishes/'+prefix+'-'+channel+'.jpg', import.meta.url);
      const texture = await loader.loadAsync(url.href).catch(() => null);
      if (!texture) return null;
      if (channel === 'color') texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = 8;
      return texture;
    }));
    return {map:maps[0],normalMap:maps[1],roughnessMap:maps[2] ?? null};
  }
  const [woodMaps, stoneMaps, twill] = await Promise.all([finishMaps('oak-veneer'),
    finishMaps('ivory-stone'), finishMaps('seat-twill',['color','normal'])]);
  const wood = new THREE.MeshStandardMaterial({name:'奶油风 · 清漆白橡木皮',...woodMaps,
    color:woodMaps.map ? 0xfffaf1 : 0xcebb9e, normalScale:new THREE.Vector2(.17,.17), roughness:.62});
  const entranceWood = wood.clone();
  entranceWood.name = "入户门 · 暖灰胡桃木";
  entranceWood.color.setHex(woodMaps.map ? 0xd9d4cd : 0xb6a08d);
  entranceWood.normalScale.setScalar(.07);
  if (woodMaps.map) applyWoodWash(THREE, entranceWood, 0xb6a08d, .68);
  const studyOak = wood.clone();
  studyOak.name = "儿童房 · 蜜白橡木";
  studyOak.normalScale.setScalar(.09);
  applyWoodWash(THREE, studyOak, 0xf3dab7, .65);
  const stone = new THREE.MeshStandardMaterial({name:'奶油风 · 细磨象牙石',...stoneMaps,
    color:stoneMaps.map ? 0xfffcf7 : 0xe4ddd3, normalScale:new THREE.Vector2(.22,.22), roughness:.57});
  const lacquer = new THREE.MeshPhysicalMaterial({name:'奶油风 · 杏白缎面烤漆',color:0xe8e1d5,
    roughness:.47, clearcoat:.22, clearcoatRoughness:.36});
  const upholstery = new THREE.MeshPhysicalMaterial({name:'儿童房 · 燕麦斜纹软包', ...twill,
    color:0xded0bc, roughness:.94, normalScale:new THREE.Vector2(.72,.72),
    sheen:.17, sheenRoughness:.88, sheenColor:0xe6dac9, specularIntensity:.22});
  const chairCloth = upholstery.clone();
  chairCloth.name = '儿童房 · 灰绿斜纹椅面';
  chairCloth.color.setHex(0xb6c4ac);
  const thread = new THREE.MeshStandardMaterial({color:0x9ba88e,roughness:.94});
  model.updateMatrixWorld(true);
  model.traverseVisible(mesh => {
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    const name = mesh.userData.name || mesh.name;
    const old = mesh.material.name;
    if (name === 'Front door') {
      mesh.material = entranceWood;
      mapBoard(THREE, mesh, 2.3, true);
    } else if (name === '儿童房 · 圆角床头' || name === '儿童房 · 杏色软包床架') {
      mesh.material = upholstery;
      mapBoard(THREE, mesh, .144, false);
    } else if (mesh.userData.studyOak || name.startsWith('儿童房 · 书椅腿')) {
      mesh.material = studyOak;
      mapBoard(THREE, mesh, 1.8, true);
    } else if (old === '儿童房淡杏木' || name === '厨房 · 靠墙放置的浅木砧板' ||
        (name.startsWith('V2 餐椅 ') && /tapered oak leg|rear oak stile|seat timber foundation/.test(name))) {
      mesh.material = wood;
      mapBoard(THREE, mesh, 1.8, true);
    } else if (name === '儿童房 · 灰蓝靠垫' && old === '儿童房烟蓝亚麻') {
      mesh.material = chairCloth;
      mapBoard(THREE, mesh, .144, false);
    } else if (name === '儿童房 · 书椅坐垫' || name === '儿童房 · 书椅软背') {
      tailorStudyPad(THREE, mesh, name.endsWith('坐垫'), thread);
      mesh.material = chairCloth;
      mapBoard(THREE, mesh, .144, false);
    } else if (old === '儿童房杏白柜体') {
      mesh.material = lacquer;
    } else if (old === 'V2 furniture · 淡杏橡木' && /木台面|柜体|桌面|书桌|搁板|抽屉|收踢脚|木底座/.test(name) ||
        old === 'V2 Cream · Honed ivory limestone' && /lower rounded oak tray|recessed glazing of tray/.test(name)) {
      mesh.material = wood;
      mapBoard(THREE,mesh,1.8,true);
    } else if (mesh.userData.honedStone || old === 'V2 Cream · Honed ivory limestone' || /V2 橱柜台面 .*slim countertop/.test(name)) {
      mesh.material = stone;
      mapBoard(THREE,mesh,1.35,false);
    } else if (/^(V2 furniture · 暖白柜门|V2 Cream · Ivory cabinet enamel)$/.test(old)) {
      mesh.material = lacquer;
    }
  });
}
