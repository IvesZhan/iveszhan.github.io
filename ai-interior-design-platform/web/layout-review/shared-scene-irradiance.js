import*as t from"./vendor/three.module.min.js";import{containsPoint as j,getLayoutBounds as ee}from"./scene.js?v=17d9467ca3cf0522";import{RectAreaLightUniformsLib as q}from"./vendor/addons/lights/RectAreaLightUniformsLib.js";import{buildRoomBounce as re,skySegments as oe}from"./shared-scene-daylight-bounce.js?v=17d9467ca3cf0522";const te="shared-interior-irradiance/v1",H=9,ne=1.05,ae=`
  vec4 sharedProbePosition = vec4(transformed, 1.0);
  #ifdef USE_BATCHING
    sharedProbePosition = batchingMatrix * sharedProbePosition;
  #endif
  #ifdef USE_INSTANCING
    sharedProbePosition = instanceMatrix * sharedProbePosition;
  #endif
  vSharedProbePosition = (modelMatrix * sharedProbePosition).xyz;
`,ie=`
  varying vec3 vSharedProbePosition;
  uniform sampler2D sharedProbeField;
  uniform sampler2D sharedRoomField;
  uniform vec4 sharedProbeBounds;
  uniform vec2 sharedProbeSize;
  uniform float sharedFieldBands;
  vec3 readSharedProbeBand(vec2 cell, float band) {
    return texture2D(sharedProbeField, vec2(
      (cell.x + 0.5) / sharedProbeSize.x,
      (cell.y + 0.5 + band * sharedProbeSize.y) / (sharedFieldBands * sharedProbeSize.y)
    )).rgb;
  }
  vec2 sharedProbeCell(vec2 position) {
    vec2 normalized = clamp((position - sharedProbeBounds.xy) * sharedProbeBounds.zw, vec2(0.0), vec2(1.0));
    return normalized * (sharedProbeSize - 1.0);
  }
  float getSharedProbeRoom(vec2 worldPosition) {
    return texture2D(sharedRoomField, (sharedProbeCell(worldPosition) + 0.5) / sharedProbeSize).r;
  }
  float measuredBounceFloor(vec3 dcBand) {
    // Keep extremely dark planar faces readable using only the local measured
    // near-isotropic component. The limit cannot brighten a daylight wash.
    return clamp(dot(dcBand, vec3(0.2126, 0.7152, 0.0722)) * (0.886227 * 0.26), 0.0, 0.38);
  }
  vec3 getSharedProbeIrradiance(vec3 normal) {
    vec2 cell = sharedProbeCell(vSharedProbePosition.xz);
    vec3 dc = readSharedProbeBand(cell, 0.0);
    vec3 n = inverseTransformDirection(normal, viewMatrix);
    vec3 result = dc * 0.886227;
    result += readSharedProbeBand(cell, 1.0) * (1.023328 * n.y);
    result += readSharedProbeBand(cell, 2.0) * (1.023328 * n.z);
    result += readSharedProbeBand(cell, 3.0) * (1.023328 * n.x);
    result += readSharedProbeBand(cell, 4.0) * (0.858086 * n.x * n.y);
    result += readSharedProbeBand(cell, 5.0) * (0.858086 * n.y * n.z);
    result += readSharedProbeBand(cell, 6.0) * (0.743125 * n.z * n.z - 0.247708);
    result += readSharedProbeBand(cell, 7.0) * (0.858086 * n.x * n.z);
    result += readSharedProbeBand(cell, 8.0) * (0.429043 * (n.x * n.x - n.y * n.y));
    return max(result, vec3(measuredBounceFloor(dc)));
  }
`,se=`
  vec3 readRoomBounceLayer(vec2 cell, vec3 n, float band) {
    return readSharedProbeBand(cell, band) + n.x * readSharedProbeBand(cell, band + 1.0) +
      n.y * readSharedProbeBand(cell, band + 2.0) + n.z * readSharedProbeBand(cell, band + 3.0);
  }
  vec3 readRoomBounce(vec2 side, vec3 n) {
    vec2 cell = sharedProbeCell(side);
    float t = clamp((vSharedProbePosition.y - 0.65) / 1.4, 0.0, 1.0);
    return max(vec3(0.0), mix(readRoomBounceLayer(cell, n, 9.0), readRoomBounceLayer(cell, n, 13.0), t));
  }
`;function G(i){return Array.isArray(i)&&i.length===3&&i.every(o=>Number.isFinite(o)&&Math.abs(o)<=1e3)}function Z(i,o,[m,,s]){return(i-m)**2+(o-s)**2}function le(i,o,[[m,s],[v,y]]){const c=v-m,l=y-s,u=c*c+l*l,B=u?t.MathUtils.clamp(((i-m)*c+(o-s)*l)/u,0,1):0;return Math.hypot(i-m-B*c,o-s-B*l)}function X(i,o,m,s){const v=m.map(c=>1/(.36+Z(i,o,c.position))),y=v.reduce((c,l)=>c+l,0);return m.map((c,l)=>[c,s*v[l]/y])}function ce(i,o,m,s,v,y){const{minX:c,minZ:l,maxX:u,maxZ:B}=ee(i),h=Math.max(u-c,.1),w=Math.max(B-l,.1),f=t.MathUtils.clamp(Math.ceil(h/.18)+1,2,96),r=t.MathUtils.clamp(Math.ceil(w/.18)+1,2,96),g=new Uint8Array(f*r*2),a=new Map(i.rooms.map(({id:e},n)=>[e,n+1])),d=new Map;for(const e of o){const n=d.get(e.roomId)??[];n.push(e),d.set(e.roomId,n)}const A=new Set(m),k=o.filter(e=>A.has(e.roomId));if(k.length){const e=a.get(k[0].roomId);for(const n of A)a.has(n)&&(d.set(n,k),a.set(n,e))}const O=v?me(i,o,a,m):[],R=new Map;for(const e of i.rooms){const n=O.filter(x=>x.roomId===e.id),b=n.some(x=>x.borrowed);if(!b&&!n.some(x=>x.corner))continue;const P=re(i,e,n,b?y?.get(e.id):null);P&&R.set(e.id,P)}const z=H+(R.size?8:0),I=new Uint16Array(f*r*z*4),T=i.openings.filter(({kind:e,roomIds:n})=>e!=="window"&&n.length===2&&n.every(b=>d.has(b)));for(let e=0;e<r;e++)for(let n=0;n<f;n++){const b=c+h*n/(f-1),P=l+w*e/(r-1),x=i.rooms.find(({polygon:F})=>j([b,P],F)),U=(e*f+n)*2;g[U]=a.get(x?.id)??0,s.has(x?.id)&&(g[U+1]=x.id.endsWith("-bath")?254:128);const C=R.get(x?.id);if(C){g[U+1]|=1;for(const[F,_]of[.65,2.05].entries()){const D=C(b,_,P);for(let N=0;N<4;N++){const Y=(f*(r*(H+F*4+N)+e)+n)*4;for(let $=0;$<3;$++)I[Y+$]=t.DataUtils.toHalfFloat(D[N*3+$])}}}const M=d.get(x?.id)??[];let L=M,V=[],E=0;if(M.length)for(const F of T){if(!F.roomIds.includes(x.id)||F.roomIds.every(N=>A.has(N)))continue;const _=le(b,P,F.segment),D=.5*Math.max(0,1-_/ne)**2;D<=E||(E=D,V=d.get(F.roomIds.find(N=>N!==x.id)))}else L=[o.reduce((_,D)=>Z(b,P,_.position)<=Z(b,P,D.position)?_:D)];const K=M.length?1:.4,p=[...X(b,P,L,K*(1-E)),...X(b,P,V,E)];for(let F=0;F<H;F++){const _=(f*(r*F+e)+n)*4;for(let D=0;D<3;D++){const N=p.reduce((Y,[$,Q])=>Y+$.coefficients[F][D]*Q,0);I[_+D]=t.DataUtils.toHalfFloat(N)}}}const W=new t.DataTexture(I,f,r*z,t.RGBAFormat,t.HalfFloatType);W.minFilter=t.LinearFilter,W.magFilter=t.LinearFilter,W.needsUpdate=!0;const S=new t.DataTexture(g,f,r,t.RGFormat,t.UnsignedByteType);return S.minFilter=t.NearestFilter,S.magFilter=t.NearestFilter,S.needsUpdate=!0,{texture:W,roomTexture:S,sky:O,fieldBands:z,hasRoomBounce:R.size>0,bounds:new t.Vector4(c,l,1/h,1/w),size:new t.Vector2(f,r)}}function de(i,o,m){const s=new t.Group;s.name="\u5367\u5BA4\u4E0E\u536B\u751F\u95F4 \xB7 \u6F2B\u5C04\u9876\u706F";const v=new Map,y=new Map,c=new Map;i.updateMatrixWorld(!0),i.traverse(l=>{const u=l.userData.name||l.name;u.endsWith(" ceiling")&&y.set(u,l)});for(const l of o.rooms.filter(u=>m.has(u.id))){const u=i.getObjectByName(l.name+" \xB7 \u5976\u767D\u5E03\u7F69\u5438\u9876\u706F"),B=y.get(l.name+" ceiling");if(!u&&!B)continue;const h=l.id.endsWith("-bath"),w=new t.Box3().setFromObject(u||B),f=w.getCenter(new t.Vector3),r=h?.185:.22;if(f.y=w.min.y-.018,u)u.traverse(d=>{!d.isMesh||!d.material?.emissiveIntensity||d.material.emissive.getHex()===0||(v.set(d,d.material),d.material=d.material.clone(),d.material.emissiveIntensity=2.4)});else{const d=new t.MeshStandardMaterial({color:16513008,roughness:.53,emissive:16774631,emissiveIntensity:2.4}),A=new t.Mesh(new t.CylinderGeometry(r,r-.006,.029,48),d);A.position.copy(f),s.add(A)}const g=r*Math.sqrt(Math.PI),a=new t.RectAreaLight(16773598,h?46:l.id==="child"?38:32,g,g);a.position.copy(f),a.position.y-=.02,a.rotation.x=-Math.PI/2,s.add(a),c.set(l.id,a)}return s.children.length?(t.UniformsLib.LTC_FLOAT_1||q.init(),i.attach(s),{lights:c,dispose(){s.removeFromParent();for(const l of s.children)l.geometry?.dispose(),l.material?.dispose();for(const[l,u]of v)l.material.dispose(),l.material=u}}):null}function me(i,o,m,s){const v=new Set(s),y=new Map;for(const h of o){const[w,f,r]=h.coefficients[0],g=y.get(h.roomId)||[];g.push(.886227*(.2126*w+.7152*f+.0722*r)),y.set(h.roomId,g)}const c=[...v].flatMap(h=>y.get(h)||[]);if(!c.length)return[];const l=h=>h.reduce((w,f)=>w+f,0)/h.length,u=l(c),B=[];for(const h of i.openings){const w=h.id==="child-laundry-door"&&h.roomIds.includes("child")&&h.roomIds.includes("laundry")&&y.has("laundry");if(!w&&(h.kind!=="window"||h.roomIds.length!==1))continue;const f=w?"child":h.roomIds[0];if(v.has(f)||!m.has(f))continue;const r=w?l(y.get("laundry")):u,g=Math.max(0,r-l(y.get(f)||[0]));if(g<.05)continue;const a=!!h.curve,d=g*Math.PI*(a?3.05:1),A=oe(h);for(const[k,[[O,R],[z,I]]]of A.entries()){const T=a&&k<A.length-1,W=d*(T?2.65:1);B.push({edge:new t.Vector4(O,R,z,I),corner:a,borrowed:w,roomId:f,sky:new t.Vector4(h.sillM,h.sillM+h.heightM,m.get(f),W)})}}return B}const he=`
  uniform vec4 sharedSkyEdges[SHARED_SKY_COUNT];
  uniform vec4 sharedSkyData[SHARED_SKY_COUNT];
  vec3 getWindowSkylight(vec3 viewNormal, out float apertureCoverage) {
    vec3 p = vSharedProbePosition;
    vec3 n = inverseTransformDirection(viewNormal, viewMatrix);
    // A wall lies on the room-mask boundary. Select the side that is actually
    // receiving light while evaluating the window at the surface position.
    float room = floor(255.0 * getSharedProbeRoom(p.xz + 0.10 * n.xz) + 0.5);
    float amount = 0.0;
    apertureCoverage = 0.0;
    for (int i = 0; i < SHARED_SKY_COUNT; ++i) {
      vec4 sky = sharedSkyData[i];
      if (sky.z != room) continue;
      vec4 edge = sharedSkyEdges[i];
      vec3 a = vec3(edge.x, sky.x, edge.y) - p;
      vec3 b = vec3(edge.z, sky.x, edge.w) - p;
      vec3 up = vec3(0., sky.y - sky.x, 0.);
      // At the reveal the projected area tends to zero edge-on.
      if (abs(a.x * b.z - a.z * b.x) < 0.00001) continue;
      vec3 c = normalize(b + up), d = normalize(a + up);
      a = normalize(a); b = normalize(b);
      vec3 form = LTC_EdgeVectorFormFactor(a,b) + LTC_EdgeVectorFormFactor(b,c) +
                  LTC_EdgeVectorFormFactor(c,d) + LTC_EdgeVectorFormFactor(d,a);
      if (dot(form, a) < 0.) form = -form;
      float len = length(form);
      apertureCoverage += len;
      float paneIrradiance = sky.w * max((len * len + dot(n, form)) / (len + 1.), 0.);
      #ifdef CLOTH_WINDOW_VISIBILITY
        paneIrradiance *= clothWindowTransmission(form / max(len, 0.000001));
      #endif
      amount += paneIrradiance;
    }
    return amount * vec3(0.91, 0.97, 1.0);
  }
`;function fe(i,o){if(!Array.isArray(o)||!o.length||o.length>24)return null;const m=new t.Group;m.name="\u6765\u81EA\u5171\u7528\u573A\u666F\u7684\u706F\u5E26";for(const s of o){if(!s||!G(s.position)||!G(s.color)||!Array.isArray(s.orientation)||s.orientation.length!==4||!s.orientation.every(c=>Number.isFinite(c)&&Math.abs(c)<=1.001)||!Array.isArray(s.dimensions)||s.dimensions.length!==2||!s.dimensions.every(c=>Number.isFinite(c)&&c>0&&c<=25)||!Number.isFinite(s.radiance)||s.radiance<=0||s.radiance>500)continue;const v=new t.Color().setRGB(...s.color,t.LinearSRGBColorSpace),y=new t.RectAreaLight(v,s.radiance,...s.dimensions);y.position.fromArray(s.position),y.quaternion.fromArray(s.orientation).normalize(),m.add(y)}return m.children.length?(t.UniformsLib.LTC_FLOAT_1||q.init(),i.attach(m),m):null}function ue(i,o,m){if(o?.encoding!=="rgb16f-linear-base64"||!Number.isInteger(o.size)||o.size<256||o.size>1024||typeof o.pixels!="string"||!Array.isArray(o.receivers)||!o.receivers.length||o.receivers.length>384||o.pixels.length!==8*o.size*o.size)return null;const s=new Map;for(const r of o.receivers){if(m.has(r?.roomId))continue;if(typeof r?.object!="string"||![r.origin,r.normal,r.across,r.vertical].every(G)||!Array.isArray(r.rect)||r.rect.length!==4||!r.rect.every(a=>Number.isFinite(a)&&a>=0&&a<=1))return null;const g=s.get(r.object)??[];g.push({roomId:r.roomId,origin:new t.Vector3(...r.origin),normal:new t.Vector3(...r.normal),across:new t.Vector3(...r.across),vertical:new t.Vector3(...r.vertical),rect:r.rect}),s.set(r.object,g)}let v;try{v=atob(o.pixels)}catch{return null}const y=new Uint16Array(o.size*o.size*4);for(let r=0;r<o.size*o.size;r++){const g=r*6;for(let a=0;a<3;a++){const d=g+a*2;y[r*4+a]=v.charCodeAt(d)|v.charCodeAt(d+1)<<8}}const c=new t.DataTexture(y,o.size,o.size,t.RGBAFormat,t.HalfFloatType);c.minFilter=t.LinearFilter,c.magFilter=t.LinearFilter,c.needsUpdate=!0;const l=new Map,u=new Map,B=Array.from({length:3},()=>new t.Vector3),h=Array.from({length:3},()=>new t.Vector3),w=Array.from({length:3},()=>new t.Vector2),f=new t.Vector3;return i.updateWorldMatrix(!0,!0),i.traverse(r=>{if(!r.isMesh)return;const g=s.get(r.userData.name||r.name);if(!g||!r.geometry.hasAttribute("position")||!r.geometry.hasAttribute("normal"))return;const a=r.geometry,d=a.index?a.toNonIndexed():a.clone(),A=d.getAttribute("position"),k=d.getAttribute("normal"),O=new t.Matrix3().getNormalMatrix(r.matrixWorld),R=new Float32Array(A.count*3);let z=0;for(let S=0;S<A.count;S+=3){for(let e=0;e<3;e++)B[e].fromBufferAttribute(A,S+e).applyMatrix4(r.matrixWorld),h[e].fromBufferAttribute(k,S+e).applyNormalMatrix(O);for(const e of g){if(r.userData.liveWallLightingRoom===e.roomId||!B.every((C,M)=>{if(f.subVectors(C,e.origin),h[M].dot(e.normal)<.94||Math.abs(f.dot(e.normal))>.008)return!1;const L=f.dot(e.across),V=f.dot(e.vertical);return w[M].set(L,V),L>=-.01&&L<=1.01&&V>=-.01&&V<=1.01}))continue;const[b,P,x,U]=e.rect;for(let C=0;C<3;C++){const M=w[C],L=(S+C)*3;R[L]=b+x*t.MathUtils.clamp(M.x,0,1),R[L+1]=P+U*t.MathUtils.clamp(M.y,0,1),R[L+2]=1}z++;break}}if(!z){d.dispose();return}const I=r.material,T=S=>S.isMeshStandardMaterial?(u.has(S)||u.set(S,S.clone()),u.get(S)):S,W=Array.isArray(I)?I.map(T):T(I);l.set(r,{geometry:a,material:I}),r.geometry=d,r.geometry.setAttribute("sharedWallAtlas",new t.BufferAttribute(R,3)),r.material=W}),l.size?{texture:c,materials:new Set(u.values()),dispose(){c.dispose();for(const[r,g]of l)r.geometry.dispose(),r.geometry=g.geometry,r.material=g.material;for(const r of u.values())r.dispose()}}:(c.dispose(),null)}function ge(i,o,m){i.uniforms.sharedWallTexture={value:o},i.vertexShader=i.vertexShader.replace("#include <common>",`#include <common>
attribute vec3 sharedWallAtlas;
varying vec3 vSharedWallAtlas;`).replace("#include <worldpos_vertex>",`#include <worldpos_vertex>
vSharedWallAtlas = sharedWallAtlas;`),i.fragmentShader=i.fragmentShader.replace("#include <common>",`#include <common>
varying vec3 vSharedWallAtlas;
uniform sampler2D sharedWallTexture;`).replace("#include <lights_fragment_maps>",`
      #if defined(RE_IndirectDiffuse)
        // The Cycles map carries both direct and indirect diffuse. Keep live
        // mirrors and specular highlights, and avoid counting diffuse twice.
        // These charts predate the installed lanterns. Keep their recesses and
        // gradients but let live fixtures reach the plaster and tile.
        float bakedWeight = smoothstep(0.82, 0.995, vSharedWallAtlas.z) *
          (1.0 - 0.82 * sharedRelit + 0.14 * sharedDaylightBedroom);
        // These charts predate the headboard, prints and bedside dressing.
        // Retain their architectural bounce; let current geometry cast live
        // sun shadows on the lit side of the bedroom wall and reveals.
        if (sharedCornerRoom) bakedWeight *= 0.82;
        if (bakedWeight > 0.0) {
          vec3 baked = texture2D(sharedWallTexture, vSharedWallAtlas.xy).rgb;
          float floor = measuredBounceFloor(readSharedProbeBand(sharedProbeCell(vSharedProbePosition.xz), 0.0));
          baked = max(baked, vec3(floor));
          ${m?"baked = balancePaintIrradiance(baked);":""}
          irradiance = mix(irradiance, baked + sharedWindowFill + sharedRoomBounce, bakedWeight);
          reflectedLight.directDiffuse *= 1.0 - bakedWeight;
        }
      #endif
      #include <lights_fragment_maps>
    `)}const J=t.ShaderChunk.lights_fragment_begin.replace(/(RE_Direct_RectArea\( rectAreaLight,[^;]+;)/,`{
    vec3 sharedAreaWorld = (vec4(rectAreaLight.position, 0.0) * viewMatrix).xyz + cameraPosition;
    float sharedSourceRoom = getSharedProbeRoom(sharedAreaWorld.xz);
    float sharedReceiverRoom = getSharedProbeRoom(vSharedProbePosition.xz);
    if (sharedSourceRoom > 0.0 && abs(sharedSourceRoom - sharedReceiverRoom) < 0.001) {
      #ifdef FLOOR_SOURCE_VISIBILITY
        if (distance(sharedAreaWorld, floorLampCenter) < 0.01) rectAreaLight.color *= floorVisibility.y;
      #endif
      $1
    }
  }`);function be(i,o,m,s=[]){const v=m?.probes,y=new Set(o.rooms.map(({id:e})=>e));if(m?.schema!==te||!Array.isArray(v)||!v.length||v.length>64||!v.every(e=>e&&y.has(e.roomId)&&G(e.position)&&Array.isArray(e.coefficients)&&e.coefficients.length===H&&e.coefficients.every(G)))return null;const c=i.userData.livingDetails==="jindi-v2-cream",l=new Set(c?["guest","flex","public-bath","master-bath"]:[]),u=new Set;c&&o.openings.some(e=>e.id==="child-laundry-door")&&(u.add("child"),l.add("child"));const B=c?de(i,o,l):null,h=o.openings.find(e=>e.id==="child-laundry-door"),w=o.openings.find(e=>e.kind==="window"&&e.roomIds.includes("laundry")),f=e=>{const[[n,b],[P,x]]=e.segment;return Math.hypot(P-n,x-b)*e.heightM},r=h&&w?Math.min(1,f(h)/Math.max(.01,f(w))):1,g=v.map(e=>u.has(e.roomId)?{...e,coefficients:e.coefficients.map(([n,b,P])=>{const x=.2126*n+.7152*b+.0722*P;return[n,b,P].map(U=>r*t.MathUtils.lerp(U,x,.73))})}:e),a=ce(o,g,s,l,c,B?.lights),d=a.sky,A=d.find(e=>e.borrowed),k=B?.lights.get(A?.roomId),O=new Set(u);i.userData.kitchenRefitted&&O.add("kitchen");const R=ue(i,m.wallIrradiance,O),z=new Map,I=Array.isArray(m.roomEmitters)&&m.roomEmitters.length>0,T=Math.max(0,...o.openings.filter(e=>e.kind==="window").map(e=>e.sillM+e.heightM)),W=J.replace("getDirectionalLightInfo( directionalLight, directLight );",`getDirectionalLightInfo( directionalLight, directLight );
     if (inverseTransformDirection(directionalLight.direction, viewMatrix).y > 0.0) {
       directLight.color *= 1.0 - smoothstep(${T.toFixed(3)}, ${(T+.02).toFixed(3)}, vSharedProbePosition.y);
     }`);if(i.traverse(e=>{if(e.isMesh)for(const n of[].concat(e.material||[])){if(!n.isMeshStandardMaterial||z.has(n))continue;const b=n.onBeforeCompile,P=n.customProgramCacheKey(),x=!n.userData.continuousPaint&&R?.materials.has(n),U=I&&T>0&&n.userData.interiorWallPaint,C=!!(n.userData.floorOcclusion&&k),M=n.userData.probeSampleOffset,L=!!n.userData.neutralPaint,V=n.userData.paintFill??0,E=[].concat(V).map(p=>p.toFixed(3)).join(", "),K=n.customProgramCacheKey;z.set(n,{previous:b,previousCache:K}),n.customProgramCacheKey=()=>`${P}:shared-irradiance-v2:${+!!x}:${Number(I)}:${!!M}:${d.length}:${a.hasRoomBounce}:${C}:${L}:${V}:${U?T:0}`,n.onBeforeCompile=(p,F)=>{b.call(n,p,F),L&&(p.fragmentShader=p.fragmentShader.replace("#include <common>",`#include <common>
            vec3 balancePaintIrradiance(vec3 light) {
              float luminance = dot(light, vec3(0.2126, 0.7152, 0.0722));
              return mix(light, vec3(luminance), 0.62) + vec3(${E});
            }`)),p.uniforms.sharedProbeField={value:a.texture},p.uniforms.sharedRoomField={value:a.roomTexture},p.uniforms.sharedProbeBounds={value:a.bounds},p.uniforms.sharedProbeSize={value:a.size},p.uniforms.sharedFieldBands={value:a.fieldBands},d.length&&(p.uniforms.sharedSkyEdges={value:d.map(_=>_.edge)},p.uniforms.sharedSkyData={value:d.map(_=>_.sky)},p.fragmentShader=p.fragmentShader.replace("#include <lights_physical_pars_fragment>",`#include <lights_physical_pars_fragment>
#define SHARED_SKY_COUNT ${d.length}
${he}`)),C&&(p.uniforms.floorLampCenter={value:k.position},p.fragmentShader=p.fragmentShader.replace("#include <common>",`#include <common>
#define FLOOR_SOURCE_VISIBILITY
uniform vec3 floorLampCenter;`)),M&&(p.uniforms.sharedProbeOffset={value:new t.Vector2(...M)}),p.vertexShader=p.vertexShader.replace("#include <common>",`#include <common>
varying vec3 vSharedProbePosition;
            ${M?"uniform vec2 sharedProbeOffset;":""}`).replace("#include <worldpos_vertex>",`#include <worldpos_vertex>
${ae}
            ${M?"vSharedProbePosition.xz += sharedProbeOffset;":""}`),p.fragmentShader=p.fragmentShader.replace("#include <common>",`#include <common>
${ie}
${a.hasRoomBounce?se:""}`).replace("#include <lights_fragment_begin>",`
            #ifdef FLOOR_SOURCE_VISIBILITY
              vec2 floorUV = (vPavingMeters - floorExtent.xy) / (floorExtent.zw - floorExtent.xy);
              vec2 floorVisibility = 1.0 - texture2D(floorOcclusion, floorUV).gb;
            #endif
            ${U?W:I?J:"#include <lights_fragment_begin>"}
            #if defined(RE_IndirectDiffuse)
              float sharedApertureCoverage = 0.0;
              vec3 sharedWindowFill = ${d.length?"getWindowSkylight(geometryNormal, sharedApertureCoverage)":"vec3(0.0)"};
              vec3 sharedNormal = inverseTransformDirection(geometryNormal, viewMatrix);
              vec2 sharedSide = vSharedProbePosition.xz + 0.12 * sharedNormal.xz;
              float sharedLightingZone = texture2D(sharedRoomField, (sharedProbeCell(sharedSide) + 0.5) / sharedProbeSize).g;
              bool sharedBounceRoom = ${a.hasRoomBounce?"mod(floor(255.0 * sharedLightingZone + 0.5), 2.0) > 0.5":"false"};
              bool sharedCornerRoom = sharedBounceRoom && sharedLightingZone < 0.25;
              float sharedRelit = step(0.25, sharedLightingZone);
              float sharedDaylightBedroom = sharedRelit * (1.0 - step(0.75, sharedLightingZone));
              // The old Cycles field contains no bounce from these new opal
              // fixtures. Use a diffuse room fill in addition to the local
              // directional aperture term, including on the window wall.
              float sharedCeilingBounce = mix(1.0, 1.32, clamp(vSharedProbePosition.y / 2.8, 0., 1.));
              vec3 sharedRoomBounce = sharedRelit * sharedCeilingBounce * vec3(1.42, 1.35, 1.24);
              if (sharedDaylightBedroom > 0.0) {
                // The window subtends less sky deeper in the bedroom. Leave a
                // low diffuse floor there so the finite ceiling emitter can
                // shape the pillows and the window can model the duvet folds.
                float daylightBounce = 0.30 + 0.53 * smoothstep(0.0, 0.52, sharedApertureCoverage);
                sharedRoomBounce = daylightBounce * vec3(1.0, 0.97, 0.91);
                sharedWindowFill *= 1.50;
              }
              ${a.hasRoomBounce?`if (sharedCornerRoom) {
                // The interior probe already saw diffuse sky at its capture point.
                // Keep the full aperture correction near the glass, where the
                // visible solid angle grows well beyond the room-centre sample.
                float nearGlass = smoothstep(0.45, 1.15, sharedApertureCoverage);
                sharedWindowFill *= mix(0.54, 1.32, nearGlass) * vec3(1.0, 0.975, 0.935);
                // The measured probe contains interreflection as well. Add the
                // missing part of the computed bounce, preserving sunlit edges.
              }
              if (sharedBounceRoom) {
                float bounceWeight = sharedCornerRoom ? 0.58 : 1.0;
                sharedRoomBounce += bounceWeight * readRoomBounce(sharedSide, sharedNormal);
              }`:""}
              #ifdef FLOOR_SOURCE_VISIBILITY
                sharedWindowFill *= floorVisibility.x;
              #endif
              vec3 measuredFill = getSharedProbeIrradiance(geometryNormal) + sharedWindowFill + sharedRoomBounce;
              irradiance += ${L?"balancePaintIrradiance(measuredFill)":"measuredFill"};
            #endif
          `),x&&ge(p,R.texture,L)},n.needsUpdate=!0}}),!z.size)return a.texture.dispose(),a.roomTexture.dispose(),R?.dispose(),B?.dispose(),null;const S=fe(i,I?m.roomEmitters.filter(e=>!u.has(e?.roomId)):m.linearEmitters);return{borrowedAperture:A,ceilingLight:k,dispose(){S&&S.removeFromParent(),a.texture.dispose(),a.roomTexture.dispose();for(const[e,{previous:n,previousCache:b}]of z)e.onBeforeCompile=n,e.customProgramCacheKey=b,e.needsUpdate=!0;R?.dispose(),B?.dispose()}}}export{be as attachSharedSceneIrradiance};
