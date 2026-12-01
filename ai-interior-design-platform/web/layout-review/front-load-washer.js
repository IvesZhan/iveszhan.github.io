// Metre-scale front loader. The door faces local +Z in both workbench and walk views.
export function makeFrontLoadWasher(T, width, depth, height, color = 0xecebe6) {
  const group = new T.Group();
  group.scale.set(width / 0.60, height / 0.88, depth / 0.63);
  const enamel = new T.MeshPhysicalMaterial({color, roughness:0.34, clearcoat:0.4, clearcoatRoughness:0.23});
  const steel = new T.MeshStandardMaterial({color:0xa6aba9, metalness:0.52, roughness:0.29, side:T.DoubleSide});
  const rubber = new T.MeshStandardMaterial({color:0x4f5252, roughness:0.73, side:T.DoubleSide});
  const trim = new T.MeshStandardMaterial({color:0x353b3d, metalness:0.23, roughness:0.27, side:T.DoubleSide});
  const glass = new T.MeshPhysicalMaterial({color:0xa7b6b7, transparent:true, opacity:0.30,
    roughness:0.10, clearcoat:1, clearcoatRoughness:0.08, depthWrite:false, side:T.DoubleSide});
  const doorY = 0.414;

  function mesh(name, geometry, material, x, y, z) {
    const part = new T.Mesh(geometry, material);
    part.name = name;
    material.userData.applianceFinish = true;
    part.position.set(x, y, z);
    part.castShadow = !material.transparent;
    part.receiveShadow = true;
    group.add(part);
    return part;
  }
  function roundedFace(w, h, r) {
    const x=w/2, y=h/2, shape=new T.Shape();
    shape.moveTo(-x+r,-y); shape.lineTo(x-r,-y); shape.quadraticCurveTo(x,-y,x,-y+r);
    shape.lineTo(x,y-r); shape.quadraticCurveTo(x,y,x-r,y); shape.lineTo(-x+r,y);
    shape.quadraticCurveTo(-x,y,-x,y-r); shape.lineTo(-x,-y+r); shape.quadraticCurveTo(-x,-y,-x+r,-y);
    return shape;
  }
  function casing(name, shape, thickness, mat, x, y, z, bevel) {
    return mesh(name,new T.ExtrudeGeometry(shape,{depth:thickness,curveSegments:24,bevelEnabled:true,
      bevelThickness:bevel,bevelSize:bevel,bevelSegments:3}),mat,x,y,z);
  }
  function turned(name, section, mat, x, y, z) {
    const geo = new T.LatheGeometry(section.map(([radius,offset]) => new T.Vector2(radius,offset)),80);
    geo.rotateX(Math.PI/2);
    return mesh(name,geo,mat,x,y,z);
  }
  function printTexture(w,h,paint) {
    const canvas=document.createElement("canvas");
    canvas.width=w; canvas.height=h;
    paint(canvas.getContext("2d"));
    const texture=new T.CanvasTexture(canvas);
    texture.colorSpace=T.SRGBColorSpace;
    texture.anisotropy=4;
    return texture;
  }

  const front=0.277;
  const shell=roundedFace(.586,.832,.018);
  const opening=new T.Path();
  opening.absarc(0,doorY-.453,.198,0,Math.PI*2,true);
  shell.holes.push(opening);
  casing("烤漆机壳与门洞",shell,.577,enamel,0,.453,front-.577,.006);
  casing("内收踢脚",roundedFace(.553,.032,.008),.548,rubber,0,.022,-.286,.003);
  casing("顶盖折边",roundedFace(.592,.012,.004),.59,enamel,0,.871,-.306,.002);

  // Shallow pressed channels stiffen both side panels. Keep them inside
  // the footprint and leave clearance at the top for the folded lid.
  for (const side of [-1,1]) {
    for (let i=0;i<3;i++) {
      const groove=new T.CatmullRomCurve3([
        new T.Vector3(side*.298,.225,-.212+i*.074),
        new T.Vector3(side*.298,.353,-.142+i*.074),
        new T.Vector3(side*.298,.547,-.188+i*.074),
        new T.Vector3(side*.298,.667,-.100+i*.074),
      ]);
      mesh("侧板冲压加强筋",new T.TubeGeometry(groove,24,.002,6,false),enamel,0,0,0);
    }
  }
  turned("银灰外圈",[[.194,.002],[.213,.001],[.219,.009],[.217,.017],[.207,.023],[.193,.019]],steel,0,doorY,front);
  turned("深色舷窗门框",[[.193,.001],[.208,.018],[.204,.027],[.195,.032],[.172,.032],[.162,.023],[.162,.012]],trim,0,doorY,front);
  turned("折叠橡胶门封",[[.194,-.075],[.193,-.029],[.178,-.015],[.168,.011],[.153,.009],[.147,-.009],[.158,-.031],[.155,-.054]],rubber,0,doorY,front);
  const perforations=printTexture(512,256,ctx=>{
    ctx.fillStyle="#afbab9";ctx.fillRect(0,0,512,256);
    for(let row=0;row<16;row++) for(let col=-1;col<32;col++){
      const x=(col+(row%2)*.5)*16, y=row*16+8;
      ctx.fillStyle="#d1d7d4";ctx.beginPath();ctx.arc(x,y+.7,2.8,0,Math.PI*2);ctx.fill();
      ctx.fillStyle="#596363";ctx.beginPath();ctx.arc(x,y,2.2,0,Math.PI*2);ctx.fill();
    }
  });
  const drum=steel.clone();drum.map=perforations;
  turned("冲孔不锈钢内筒",[[.160,-.040],[.165,-.06],[.162,-.17],[.144,-.187],[.132,-.189],[.123,-.181],[.116,-.177],[.105,-.182],[.081,-.185],[.057,-.175],[.032,-.158],[0,-.156]],drum,0,doorY,front);
  // Shallow formed ribs are visible through the tinted window when viewed obliquely.
  for(let i=0;i<3;i++){
    const a=i*Math.PI*2/3;
    const rib=mesh("内筒提升筋",new T.SphereGeometry(1,16,10),steel,.149*Math.cos(a),doorY+.149*Math.sin(a),front-.108);
    rib.scale.set(.024,.010,.067);rib.rotation.z=a+Math.PI/2;
  }
  turned("弧面烟灰玻璃",[[.001,.033],[.055,.032],[.105,.029],[.143,.023],[.161,.012]],glass,0,doorY,front);
  const handle = new T.TorusGeometry(.188,.007,8,20,.55);
  handle.rotateZ(-.275);
  mesh("舷窗侧拉手",handle,trim,0,doorY,front+.027);

  casing("投放盒暗缝",roundedFace(.168,.065,.005),.003,rubber,-.191,.785,front+.004,.001);
  casing("洗涤剂抽屉",roundedFace(.162,.060,.004),.005,enamel,-.191,.786,front+.007,.001);
  casing("抽屉指槽",roundedFace(.113,.006,.003),.001,trim,-.191,.765,front+.013,.0005);
  turned("程序旋钮金属滚边",[[0,0],[.034,0],[.036,.005],[.034,.016],[.031,.018],[0,.018]],steel,-.033,.783,front+.006);
  mesh("旋钮刻线",new T.BoxGeometry(.002,.011,.002),trim,-.033,.803,front+.025);
  const dialLegend=printTexture(512,320,ctx=>{
    ctx.clearRect(0,0,512,320);
    ctx.fillStyle="#545956"; ctx.font="22px sans-serif";ctx.textBaseline="middle";
    for (const [i,label] of ["棉麻","混合","快洗","漂洗","脱水","羊毛"].entries()) {
      const a=(-150+i*60)*Math.PI/180;
      const x=Math.cos(a),y=Math.sin(a);
      ctx.beginPath();ctx.arc(256+88*x,160+88*y,3.5,0,Math.PI*2);ctx.fill();
      ctx.textAlign=x<0?"right":"left";ctx.fillText(label,256+105*x,160+105*y);
    }
  });
  const legend=new T.MeshStandardMaterial({map:dialLegend,transparent:true,depthWrite:false,roughness:0.8});
  mesh("程序刻度丝印",new T.PlaneGeometry(.203,.127),legend,-.033,.783,front+.007);
  const display=printTexture(640,160,ctx=>{
    ctx.fillStyle="#2e3738";ctx.fillRect(0,0,640,160);
    ctx.fillStyle="#d5e3dd";ctx.font="500 77px monospace";ctx.fillText("0:48",35,100);
    ctx.font="26px sans-serif";ctx.fillText("40°     800",333,88);
    ctx.fillStyle="#b2bcb8";ctx.font="17px sans-serif";ctx.fillText("温度           转速",335,122);
  });
  const screen=new T.MeshStandardMaterial({map:display,roughness:.25,metalness:.08});
  mesh("洗涤状态面板",new T.PlaneGeometry(.167,.046),screen,.164,.785,front+.009);
  turned("检修盖细缝",[[.039,0],[.041,0],[.041,.001],[.039,.001]],rubber,.194,.115,front+.007);
  return group;
}
