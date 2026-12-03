function l(r,o,c,m){const a=o.onBeforeCompile,f=o.customProgramCacheKey(),n=new r.Color(c);o.customProgramCacheKey=()=>f+":wood-wash",o.onBeforeCompile=(e,u)=>{a.call(o,e,u),e.uniforms.woodWash={value:new r.Vector4(n.r,n.g,n.b,m)},e.fragmentShader=e.fragmentShader.replace("#include <common>",`#include <common>
uniform vec4 woodWash;`).replace("#include <map_fragment>",`#include <map_fragment>
 diffuseColor.rgb = mix(diffuseColor.rgb, woodWash.rgb, woodWash.a);`)}}export{l as applyWoodWash};
