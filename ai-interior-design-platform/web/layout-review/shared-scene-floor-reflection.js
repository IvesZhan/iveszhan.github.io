import*as t from"./vendor/three.module.min.js";import{LOCAL_SPECULAR_MAPS_END as P}from"./shared-scene-specular.js";const v=new t.Vector3(0,1,0),j=new t.Matrix4().set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1),_=`
  varying vec4 vFloorReflection;
  uniform sampler2D sharedFloorImage;
  uniform float sharedFloorVisible;
  void blendFloorRadiance(PhysicalMaterial surface, vec3 surfaceNormal, vec3 flatNormal,
      inout vec3 baseRadiance, inout vec3 coatRadiance) {
    if (sharedFloorVisible < 0.5 || vFloorReflection.w <= 0.0) return;
    vec2 uv = vFloorReflection.xy / vFloorReflection.w;
    uv += (surfaceNormal.xy - flatNormal.xy) * 0.010;
    vec2 edgeDistance = min(uv, 1.0 - uv);
    float visibility = smoothstep(0.0, 0.04, min(edgeDistance.x, edgeDistance.y));
    if (visibility <= 0.0) return;
    float bodyMip = clamp(surface.roughness * 10.0 + vFloorReflection.w * 0.075, 0.8, 5.8);
    vec3 floorRadiance = textureLod(sharedFloorImage, uv, bodyMip).rgb;
    baseRadiance = mix(baseRadiance, floorRadiance, visibility);
    #ifdef USE_CLEARCOAT
      float coatMip = clamp(surface.clearcoatRoughness * 13.0 + vFloorReflection.w * 0.10, 0.45, 5.0);
      vec3 floorCoat = textureLod(sharedFloorImage, uv, coatMip).rgb;
      coatRadiance = mix(coatRadiance, floorCoat, visibility);
    #endif
  }
`;function L(g){const s=[],M=new Set,c=new t.Box3;if(g.updateMatrixWorld(!0),g.traverse(e=>{if(!e.isMesh)return;const a=[].concat(e.material).filter(o=>o.isMeshStandardMaterial&&o.userData.shared_surface_role==="polished_floor");a.length&&(a.forEach(o=>M.add(o)),s.push(e),c.expandByObject(e))}),!s.length||c.isEmpty()||c.max.y-c.min.y>.08)return null;const p=new t.WebGLRenderTarget(1,1,{type:t.HalfFloatType,minFilter:t.LinearMipmapLinearFilter,magFilter:t.LinearFilter,generateMipmaps:!0}),h={value:new t.Matrix4},d={value:0},r=new t.PerspectiveCamera,y=c.max.y,u=new t.Plane,l=new t.Vector4,R=new t.Vector4,F=new t.Vector3,C=new t.Vector3,S=new t.Frustum,w=new t.Matrix4,b=new Map;for(const e of M){const a=e.onBeforeCompile,o=e.customProgramCacheKey,i=o.call(e);b.set(e,{compile:a,program:o}),e.customProgramCacheKey=()=>`${i}:shared-floor-reflection-v2`,e.onBeforeCompile=(n,x)=>{a.call(e,n,x),n.uniforms.sharedFloorProjection=h,n.uniforms.sharedFloorImage={value:p.texture},n.uniforms.sharedFloorVisible=d,n.vertexShader=n.vertexShader.replace("#include <common>",`#include <common>
          varying vec4 vFloorReflection;
          uniform mat4 sharedFloorProjection;`).replace("#include <worldpos_vertex>",`#include <worldpos_vertex>
          vFloorReflection = sharedFloorProjection * modelMatrix * vec4(transformed, 1.0);`);const f=n.fragmentShader.includes(P)?P:"#include <lights_fragment_maps>";n.fragmentShader=n.fragmentShader.replace("void main() {",`${_}
void main() {`).replace(f,`${f}
          #if defined(RE_IndirectSpecular)
            blendFloorRadiance(material, normal, nonPerturbedNormal, radiance, clearcoatRadiance);
          #endif`)},e.needsUpdate=!0}return{async prepare(e,a,o){const i=e.getRenderTarget();e.setRenderTarget(p);try{await e.compileAsync(a,o)}finally{e.setRenderTarget(i)}},suppress(){d.value=0},resize(e,a){const o=Math.min(.56,768/Math.max(e,a));p.setSize(Math.max(2,Math.round(e*o)),Math.max(2,Math.round(a*o)))},capture(e,a,o){if(d.value=0,o.updateMatrixWorld(),w.multiplyMatrices(o.projectionMatrix,o.matrixWorldInverse),o.position.y<=y||!S.setFromProjectionMatrix(w).intersectsBox(c))return;r.position.copy(o.position),r.position.y=2*y-r.position.y,o.getWorldDirection(F).reflect(v),r.up.copy(v).applyQuaternion(o.quaternion).reflect(v),r.lookAt(C.copy(r.position).add(F)),r.far=o.far,r.updateMatrixWorld(!0),r.projectionMatrix.copy(o.projectionMatrix),h.value.copy(j).multiply(r.projectionMatrix).multiply(r.matrixWorldInverse),u.set(v,-y-.002).applyMatrix4(r.matrixWorldInverse),l.set(u.normal.x,u.normal.y,u.normal.z,u.constant);const i=r.projectionMatrix.elements;R.set((Math.sign(l.x)+i[8])/i[0],(Math.sign(l.y)+i[9])/i[5],-1,(1+i[10])/i[14]);const n=l.dot(R);if(Math.abs(n)<1e-5)return;l.multiplyScalar(2/n),[i[2],i[6],i[10],i[14]]=[l.x,l.y,l.z+1,l.w],r.projectionMatrixInverse.copy(r.projectionMatrix).invert();const x=e.getRenderTarget(),f=s.map(m=>m.visible);s.forEach(m=>{m.visible=!1});try{e.setRenderTarget(p),e.render(a,r),d.value=1}finally{e.setRenderTarget(x),s.forEach((m,T)=>{m.visible=f[T]})}},dispose(){p.dispose();for(const[e,{compile:a,program:o}]of b)e.onBeforeCompile=a,e.customProgramCacheKey=o}}}export{L as createSharedFloorReflection};
