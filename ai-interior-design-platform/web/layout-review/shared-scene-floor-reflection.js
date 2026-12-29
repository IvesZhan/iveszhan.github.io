import*as i from"./vendor/three.module.min.js";import{LOCAL_SPECULAR_MAPS_END as V}from"./shared-scene-specular.js?v=17d9467ca3cf0522";const S=new i.Vector3(0,1,0),L=new i.Matrix4().set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1),A=`
  varying vec4 vFloorReflection;
  uniform sampler2D sharedFloorImage;
  uniform float sharedFloorVisible;
  uniform vec3 sharedFloorEye;
  uniform float sharedFloorGain;
  void blendFloorRadiance(PhysicalMaterial surface, vec3 surfaceNormal, vec3 flatNormal,
      inout vec3 baseRadiance, inout vec3 coatRadiance) {
    if (sharedFloorVisible < 0.5 || vFloorReflection.w <= 0.0) return;
    // A secondary mirror sees the floor from a different virtual eye.
    // Retain its environment light instead of sliding the main image over it.
    if (distance(sharedFloorEye, cameraPosition) > .001) return;
    vec2 uv = vFloorReflection.xy / vFloorReflection.w;
    uv += (surfaceNormal.xy - flatNormal.xy) * 0.010;
    vec2 edgeDistance = min(uv, 1.0 - uv);
    float visibility = smoothstep(0.0, 0.04, min(edgeDistance.x, edgeDistance.y));
    if (visibility <= 0.0) return;
    float bodyMip = clamp(surface.roughness * 10.0 + vFloorReflection.w * 0.075, 0.8, 5.8);
    vec3 floorRadiance = textureLod(sharedFloorImage, uv, bodyMip).rgb;
    baseRadiance = mix(baseRadiance, floorRadiance * sharedFloorGain, visibility);
    #ifdef USE_CLEARCOAT
      float coatMip = clamp(surface.clearcoatRoughness * 13.0 + vFloorReflection.w * 0.10, 0.45, 5.0);
      vec3 floorCoat = textureLod(sharedFloorImage, uv, coatMip).rgb;
      coatRadiance = mix(coatRadiance, floorCoat, visibility);
    #endif
  }
`;function D(x,d,C){const b=Array.from({length:8},()=>new i.Vector4),f=new i.Vector4,c=l=>l.y+1.04*l.w;let P,g,p,F;function n(l){const u=l.x/l.w,a=l.y/l.w;P=Math.min(P,u),g=Math.max(g,u),p=Math.min(p,a),F=Math.max(F,a)}return(l,u)=>{if(x.scissorTest=!1,!u)return;P=p=1,g=F=-1;for(let e=0;e<d.length;e++){if(!u.includes(C[e]))continue;const{min:s,max:t}=d[e];for(let r=0;r<8;r++){const o=b[r].set(r&1?t.x:s.x,r&2?t.y:s.y,r&4?t.z:s.z,1).applyMatrix4(l);if(!(c(o)<0)){if(o.w<=1e-4)return;n(o)}}for(let r=0;r<8;r++){const o=b[r],y=c(o);if(!(y<0))for(let M=1;M<=4;M*=2){const E=b[r^M],m=c(E);if(!(m>=0)){if(f.copy(o).lerp(E,y/(y-m)),f.w<=1e-4)return;n(f)}}}}const a=x.width,h=x.height,w=2+1.5*Math.max(a/Math.max(1,a>>6),h/Math.max(1,h>>6)),T=Math.max(0,Math.floor(a*(.48+.5*P)-w)),R=Math.max(0,Math.floor(h*(.48+.5*p)-w)),v=Math.min(a,Math.ceil(a*(.52+.5*g)+w)),j=Math.min(h,Math.ceil(h*(.52+.5*F)+w));v>T&&j>R&&(x.scissor.set(T,R,v-T,j-R),x.scissorTest=T>0||R>0||v<a||j<h)}}function W(x){const d=[],C=[],b=new Set,f=new i.Box3;if(x.updateMatrixWorld(!0),x.traverse(e=>{if(!e.isMesh)return;const s=[].concat(e.material).filter(r=>r.isMeshStandardMaterial&&r.userData.shared_surface_role==="polished_floor");if(!s.length)return;s.forEach(r=>b.add(r)),d.push(e);const t=new i.Box3().setFromObject(e);C.push(t),f.union(t)}),!d.length||f.isEmpty()||f.max.y-f.min.y>.08)return null;const c=new i.WebGLRenderTarget(1,1,{type:i.HalfFloatType,minFilter:i.LinearMipmapLinearFilter,magFilter:i.LinearFilter,generateMipmaps:!0}),P=D(c,C,d),g={value:new i.Matrix4},p={value:0},F={value:new i.Vector3},n=new i.PerspectiveCamera,l=f.max.y,u=new i.Plane,a=new i.Vector4,h=new i.Vector4,w=new i.Vector3,T=new i.Vector3,R=new i.Frustum,v=new i.Matrix4,j=new Map;for(const e of b){const s=e.onBeforeCompile,t=e.customProgramCacheKey,r=t.call(e);j.set(e,{compile:s,program:t}),e.customProgramCacheKey=()=>`${r}:shared-floor-reflection-v2`,e.onBeforeCompile=(o,y)=>{s.call(e,o,y),o.uniforms.sharedFloorProjection=g,o.uniforms.sharedFloorImage={value:c.texture},o.uniforms.sharedFloorVisible=p,o.uniforms.sharedFloorEye=F,o.uniforms.sharedFloorGain={value:e.userData.floorReflectionGain??1},o.vertexShader=o.vertexShader.replace("#include <common>",`#include <common>
          varying vec4 vFloorReflection;
          uniform mat4 sharedFloorProjection;`).replace("#include <worldpos_vertex>",`#include <worldpos_vertex>
          vFloorReflection = sharedFloorProjection * modelMatrix * vec4(transformed, 1.0);`);const M=o.fragmentShader.includes(V)?V:"#include <lights_fragment_maps>";o.fragmentShader=o.fragmentShader.replace("void main() {",`${A}
void main() {`).replace(M,`${M}
          #if defined(RE_IndirectSpecular)
            blendFloorRadiance(material, normal, nonPerturbedNormal, radiance, clearcoatRadiance);
          #endif`)},e.needsUpdate=!0}return{async prepare(e,s,t){const r=e.getRenderTarget();e.setRenderTarget(c);try{await e.compileAsync(s,t)}finally{e.setRenderTarget(r)}},suppress(){p.value=0},resize(e,s){const t=Math.min(.56,768/Math.max(e,s));c.setSize(Math.max(2,Math.round(e*t)),Math.max(2,Math.round(s*t)))},capture(e,s,t,r){if(p.value=0,t.updateMatrixWorld(),v.multiplyMatrices(t.projectionMatrix,t.matrixWorldInverse),t.position.y<=l||!R.setFromProjectionMatrix(v).intersectsBox(f)||!C.some(m=>R.intersectsBox(m)))return;F.value.setFromMatrixPosition(t.matrixWorld),n.position.copy(t.position),n.position.y=2*l-n.position.y,t.getWorldDirection(w).reflect(S),n.up.copy(S).applyQuaternion(t.quaternion).reflect(S),n.lookAt(T.copy(n.position).add(w)),n.far=t.far,n.updateMatrixWorld(!0),n.projectionMatrix.copy(t.projectionMatrix),v.multiplyMatrices(n.projectionMatrix,n.matrixWorldInverse),P(v,r),g.value.multiplyMatrices(L,v),u.set(S,-l-.002).applyMatrix4(n.matrixWorldInverse),a.set(u.normal.x,u.normal.y,u.normal.z,u.constant);const o=n.projectionMatrix.elements;h.set((Math.sign(a.x)+o[8])/o[0],(Math.sign(a.y)+o[9])/o[5],-1,(1+o[10])/o[14]);const y=a.dot(h);if(Math.abs(y)<1e-5)return;a.multiplyScalar(2/y),[o[2],o[6],o[10],o[14]]=[a.x,a.y,a.z+1,a.w],n.projectionMatrixInverse.copy(n.projectionMatrix).invert();const M=e.getRenderTarget(),E=d.map(m=>m.visible);d.forEach(m=>{m.visible=!1});try{return e.setRenderTarget(c),e.render(s,n),p.value=1,c.scissorTest?c.scissor.z*c.scissor.w/(c.width*c.height):1}finally{e.setRenderTarget(M),d.forEach((m,_)=>{m.visible=E[_]})}},dispose(){c.dispose();for(const[e,{compile:s,program:t}]of j)e.onBeforeCompile=s,e.customProgramCacheKey=t}}}export{W as createSharedFloorReflection};
