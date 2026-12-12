const b=`
uniform highp sampler3D jdAmbientField;
uniform highp sampler3D jdKeyField;
uniform vec3 jdFieldOrigin;
uniform vec3 jdFieldScale;
uniform float jdIndirect;
uniform float jdAccent;
uniform float jdOcclusion;
`,F=`
// Offset along the unperturbed surface normal so texture relief cannot move the
// sample through a thin partition. vViewPosition includes the node transforms.
{
  vec3 jdWorld = cameraPosition - vViewPosition * mat3(viewMatrix);
  vec3 jdBaseNormal = normalize(nonPerturbedNormal * mat3(viewMatrix));
  vec3 jdUV = (jdWorld + 0.067 * jdBaseNormal - jdFieldOrigin) * jdFieldScale;
  vec4 jdAmbient = texture(jdAmbientField, jdUV);
  vec4 jdKey = texture(jdKeyField, jdUV);
  float jdWeight = smoothstep(0.05, 0.64, jdAmbient.a);
  float jdInv = 1.0 / max(0.05, jdAmbient.a);
  jdAmbient.rgb *= jdInv;
  jdKey *= jdInv;
  float jdContact = 1.0 - jdWeight * clamp(jdOcclusion, 0.0, 1.0) * (1.0 - jdAmbient.b);
  vec3 jdDir = (255.0 * jdKey.rgb - 128.0) / 127.0;
  float jdCos = max(0.0, dot(normal * mat3(viewMatrix), jdDir));
  float jdFocused = jdKey.a * jdKey.a * 9.0 * jdCos;
  float jdSky = jdAmbient.r * jdAmbient.r * 3.6;
  float jdBounce = jdAmbient.g * jdAmbient.g * 2.0;
  vec3 jdIrradiance = jdIndirect * jdSky * vec3(1.0, 0.977, 0.936)
    + (jdIndirect * jdBounce + jdAccent * jdFocused) * vec3(1.0, 0.746, 0.517);
  reflectedLight.indirectDiffuse += jdWeight * jdIrradiance * material.diffuseColor * RECIPROCAL_PI;
  reflectedLight.indirectDiffuse *= jdContact;
  reflectedLight.indirectSpecular *= mix(1.0, jdContact, 0.55);
}
`;async function x(i){if(!(i instanceof ArrayBuffer)){const e=await fetch(i);if(!e.ok)throw Error("\u5149\u573A\u52A0\u8F7D\u5931\u8D25 "+e.status);i=await e.arrayBuffer()}const l=new Uint8Array(i,0,2);if(l[0]===31&&l[1]===139){const e=new Blob([i]).stream().pipeThrough(new DecompressionStream("gzip"));i=await new Response(e).arrayBuffer()}const[p,t,o,d]=new Uint32Array(i,0,4),[f,j,m,c]=new Float32Array(i,16,4),r=4*t*o*d;if(p!==826559554||!(c>0&&r>0)||i.byteLength!==64+2*r)throw Error("\u65E0\u6548\u7684\u5BA4\u5185\u5149\u573A");const a=new Uint8Array(i,32+2*r,32),u=Array.from(a,e=>e.toString(16).padStart(2,"0")).join("");return{source:i,width:t,height:o,depth:d,x:f,y:j,z:m,step:c,bytes:r,sceneHash:u}}async function C(i,l,p){const t=await x(p);function o(e){const h=new Uint8Array(t.source,e,t.bytes),n=new i.Data3DTexture(h,t.width,t.height,t.depth);return n.format=i.RGBAFormat,n.type=i.UnsignedByteType,n.minFilter=n.magFilter=i.LinearFilter,n.generateMipmaps=!1,n.unpackAlignment=1,n.needsUpdate=!0,n}const d=o(32),f=o(32+t.bytes),j={value:1},m={value:1},c={value:1},r={jdAmbientField:{value:d},jdKeyField:{value:f},jdFieldOrigin:{value:new i.Vector3(t.x,t.y,t.z)},jdFieldScale:{value:new i.Vector3(1/(t.step*t.width),1/(t.step*t.height),1/(t.step*t.depth))},jdIndirect:j,jdAccent:m,jdOcclusion:c},a=new Map;function u(e){if(!e?.isMeshStandardMaterial||a.has(e)||e.transparent&&e.opacity<.35)return;const h=e.onBeforeCompile,n=e.customProgramCacheKey,A=n.call(e),g="#include <lights_fragment_end>",y=function(s,w){h.call(this,s,w),s.fragmentShader.includes(g)&&(Object.assign(s.uniforms,r),s.fragmentShader=b+s.fragmentShader.replace(g,g+`
`+F))},v=()=>A+"|jd-field-v1";e.onBeforeCompile=y,e.customProgramCacheKey=v,e.needsUpdate=!0,a.set(e,()=>{e.onBeforeCompile===y&&(e.onBeforeCompile=h),e.customProgramCacheKey===v&&(e.customProgramCacheKey=n),e.needsUpdate=!0})}return l.traverse(e=>{e.isMesh&&(Array.isArray(e.material)?e.material.forEach(u):u(e.material))}),{sceneHash:t.sceneHash,indirect:j,accent:m,occlusion:c,dispose(){for(const e of a.values())e();a.clear(),d.dispose(),f.dispose()}}}export{C as applyBakedLight};
