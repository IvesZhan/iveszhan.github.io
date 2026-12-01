// Fit cooking equipment and splashbacks to the two saved worktop runs.
// Dimensions are in metres. In the cooking group +Z projects from the solid wall.
export function finishKitchen(T, model, layout, names) {
  const westWindow = layout.openings.find(o => o.id === "kitchen-west-window");
  const northWindow = layout.openings.find(o => o.id === "kitchen-north-window");
  const hobRun = layout.items.find(i => i.id === "fmwxk4lap27");
  const sinkRun = layout.items.find(i => i.id === "fmwxk4isw26");
  if (!westWindow || !northWindow || !hobRun || !sinkRun) return;
  const westWall = layout.walls.find(w => w.id === westWindow.wallId);
  const northWall = layout.walls.find(w => w.id === northWindow.wallId);
  const wallX = westWall.start[0] + westWall.thicknessM / 2;
  const wallZ = northWall.start[1] + northWall.thicknessM / 2;
  const [westStart, westEnd] = westWindow.segment.map(p => p[1]).sort((a,b)=>a-b);
  const [northStart, northEnd] = northWindow.segment.map(p => p[0]).sort((a,b)=>a-b);
  const hobEnd = hobRun.center[1] + hobRun.widthM / 2;
  const sinkEnd = sinkRun.center[0] + sinkRun.widthM / 2;
  const worktopY = hobRun.heightM + hobRun.bottomM;
  const applianceWidth = Math.min(.555, hobEnd - .035 - (westEnd + .04));
  if (applianceWidth < .50) return;
  const hobZ = (westEnd + .04 + hobEnd - .035) / 2;
  const steel = new T.MeshStandardMaterial({color:0xb8bab6,roughness:.33,metalness:.65});
  const iron = new T.MeshStandardMaterial({color:0x333735,roughness:.74,metalness:.28});
  const glass = new T.MeshPhysicalMaterial({color:0x202322,roughness:.24,metalness:.1,clearcoat:.42});
  const paint = new T.MeshStandardMaterial({color:0xede9e0,roughness:.45,metalness:.15});
  const stone = new T.MeshStandardMaterial({color:0xe4dfd3,roughness:.50});
  const gasket = new T.MeshStandardMaterial({color:0xb2a99c,roughness:.8});
  const lamp = new T.MeshStandardMaterial({color:0xfff4df,emissive:0xffe2b2,emissiveIntensity:.7});
  const housing = new T.Group();
  housing.name = "厨房 · 双窗厨柜收口";
  model.add(housing);
  const cooker = new T.Group();
  cooker.name = "厨房 · 靠实墙烟灶";
  cooker.position.set(wallX,0,hobZ);
  cooker.rotation.y = Math.PI/2;
  housing.add(cooker);

  function mesh(parent, geometry, material, x, y, z) {
    const part = new T.Mesh(geometry,material);
    part.position.set(x,y,z);
    parent.add(part);
    return part;
  }
  function box(parent, width, height, depth, mat, x, y, z) {
    return mesh(parent,new T.BoxGeometry(width,height,depth),mat,x,y,z);
  }
  function disk(parent, radius, height, mat, x, y, z) {
    return mesh(parent,new T.CylinderGeometry(radius,radius,height,32),mat,x,y,z);
  }
  function ring(parent, radius, wire, mat, x, y, z) {
    const result=mesh(parent,new T.TorusGeometry(radius,wire,8,44),mat,x,y,z);
    result.rotation.x=Math.PI/2;
    return result;
  }
  for (const [name,part] of names) {
    if (/^厨房 · (侧墙挡水板|后墙杏白石材挡板|烟机|双头灶玻璃面|燃气灶炉头圈|灶台炉架|高弧拉丝水龙头|龙头控制拨手)/.test(name)) part.visible=false;
    // These room charts were baked when cupboards and the extractor covered
    // the west window. Keep outside and adjacent-room charts on the same wall.
    if (name === "厨房 ceiling" || [westWall.id,northWall.id,"wall_014","wall_021"].includes(part.userData.shared_scene_wall_id)) {
      part.userData.liveWallLightingRoom="kitchen";
    }
  }

  // The north run stops short of the inside corner in the saved fit-out. Continue
  // only its blind end and rear lip, joining both existing worktops at their level.
  const northBack = sinkRun.center[1] - sinkRun.depthM/2;
  const northFront = sinkRun.center[1] + sinkRun.depthM/2;
  const northCabStart = sinkRun.center[0]-sinkRun.widthM/2;
  const northTop = names.get("V2 橱柜台面 fmwxk4isw26 · slim countertop");
  const topFinish=northTop?.material || stone;
  box(housing,northCabStart-wallX,.03,northFront-wallZ,topFinish,(northCabStart+wallX)/2,worktopY-.015,(northFront+wallZ)/2);
  box(housing,sinkRun.widthM,.03,northBack-wallZ,topFinish,sinkRun.center[0],worktopY-.015,(northBack+wallZ)/2);
  box(housing,northCabStart-wallX-.006,worktopY-.09,northFront-wallZ-.012,paint,
    (northCabStart+wallX)/2,(worktopY+.05)/2,(northFront+wallZ)/2-.006);
  const westBack=hobRun.center[0]-hobRun.depthM/2;
  box(housing,westBack-wallX,.03,hobRun.widthM,topFinish,(westBack+wallX)/2,worktopY-.015,hobRun.center[1]);
  const splashTop=worktopY+.75;
  function panel(west, start, end, top) {
    const h=top-worktopY;
    if (end<=start || h<=0) return;
    const mid=(start+end)/2;
    box(housing,west?.012:end-start,h,west?end-start:.012,stone,
      west?wallX+.006:mid,worktopY+h/2,west?mid:wallZ+.006);
    box(housing,west?.014:end-start,.003,west?end-start:.014,gasket,
      west?wallX+.007:mid,worktopY+.0015,west?mid:wallZ+.007);
  }
  panel(true,wallZ,westStart-.012,splashTop);
  panel(true,westStart-.012,westEnd+.012,westWindow.sillM-.014);
  panel(true,westEnd+.012,hobEnd,splashTop);
  panel(false,wallX+.013,northStart-.012,splashTop);
  panel(false,northStart-.012,northEnd+.012,northWindow.sillM-.014);
  panel(false,northEnd+.012,sinkEnd,splashTop);

  const canopyY=worktopY+.745, width=applianceWidth;
  // Sloped closed metal canopy connected to a slim flue up to the ceiling.
  const profile=new T.Shape();
  profile.moveTo(.018,0);profile.lineTo(.45,0);profile.lineTo(.45,.026);
  profile.lineTo(.25,.133);profile.lineTo(.018,.133);profile.closePath();
  const canopy=new T.ExtrudeGeometry(profile,{depth:width-.006,bevelEnabled:true,bevelThickness:.0025,bevelSize:.0025,bevelSegments:2});
  canopy.rotateY(-Math.PI/2);
  mesh(cooker,canopy,steel,(width-.006)/2,canopyY,0);
  const flueBottom=canopyY+.131;
  box(cooker,.216,westWall.heightM-flueBottom,.19,paint,0,(westWall.heightM+flueBottom)/2,.113);
  box(cooker,width-.018,.019,.013,glass,0,canopyY+.014,.451);
  box(cooker,width*.82,.006,.263,iron,0,canopyY-.001,.205);
  for (let i=0;i<12;i++) box(cooker,width*.80,.007,.008,steel,0,canopyY-.004,.087+i*.021);
  for (const x of [-.17,.17]) box(cooker,.072,.005,.022,lamp,x,canopyY-.002,.388);
  for (let i=0;i<3;i++) {
    const control=disk(cooker,.004,.004,steel,width*.18+i*.022,canopyY+.014,.460);
    control.rotation.x=Math.PI/2;
  }

  const hobDepth=hobRun.depthM*.77;
  const hobCenter=hobRun.center[0]-wallX;
  const baseY=worktopY+.014;
  box(cooker,width-.01,.018,hobDepth,glass,0,baseY,hobCenter);
  const hobY=baseY+.009;
  for (const side of [-1,1]) {
    const x=side*width*.238, z=hobCenter-.032;
    const radius=side<0?.078:.059;
    disk(cooker,radius+.018,.009,steel,x,hobY+.005,z);
    disk(cooker,radius,.022,iron,x,hobY+.019,z);
    ring(cooker,radius-.008,.003,steel,x,hobY+.028,z);
    disk(cooker,radius*.62,.011,iron,x,hobY+.033,z);
    ring(cooker,.106,.0045,iron,x,hobY+.012,z);
    for (let i=0;i<4;i++) {
      const foot=new T.Group();foot.position.set(x,hobY,z);foot.rotation.y=Math.PI/4+i*Math.PI/2;cooker.add(foot);
      box(foot,.012,.040,.019,iron,0,.026,.103);
      box(foot,.014,.012,.054,iron,0,.046,.084);
    }
    const knobZ=hobCenter+hobDepth*.34,knobX=x*.56;
    disk(cooker,.018,.019,steel,knobX,hobY+.011,knobZ);
    box(cooker,.008,.009,.025,iron,knobX,hobY+.023,knobZ);
  }

  // Attach the mixer lever to the body on the rear stone ledge of the basin.
  const sink=names.get("厨房 · 水槽拉丝槽底");
  if (sink) {
    const basin=new T.Box3().setFromObject(sink).getCenter(new T.Vector3());
    const x=basin.x, z=basin.z-.245;
    disk(housing,.030,.011,steel,x,worktopY+.006,z);
    disk(housing,.019,.15,steel,x,worktopY+.082,z);
    const points=[[0,.14],[0,.258],[.023,.325],[.071,.355],[.126,.348],[.163,.311],[.169,.257]].map(
      ([forward,height])=>new T.Vector3(x,worktopY+height,z+forward));
    mesh(housing,new T.TubeGeometry(new T.CatmullRomCurve3(points),36,.012,12,false),steel,0,0,0);
    const hub=disk(housing,.018,.038,steel,x+.025,worktopY+.103,z);
    hub.rotation.z=Math.PI/2;
    const lever=box(housing,.009,.067,.012,steel,x+.041,worktopY+.132,z+.012);
    lever.rotation.x=.28;
  }
  // Small returned pulls sit directly on the cabinet fronts, with working
  // clearance behind them. Limit them to cupboard doors below the kitchen top.
  for (const [name,part] of names) {
    if (!name.includes(" · flush inset door panel") || ![sinkRun.id,hobRun.id].includes(part.userData.v2_item_id)) continue;
    const bounds=new T.Box3().setFromObject(part),c=bounds.getCenter(new T.Vector3());
    const onWest=part.userData.v2_item_id===hobRun.id, y=bounds.max.y-.055;
    const rail = new T.Group();
    rail.position.set(onWest?bounds.max.x:c.x,y,onWest?c.z:bounds.max.z);
    if(onWest) rail.rotation.y=Math.PI/2;
    housing.add(rail);
    for(const x of [-.058,.058])box(rail,.009,.011,.023,steel,x,0,.0115);
    box(rail,.125,.009,.01,steel,0,0,.024);
  }
}
