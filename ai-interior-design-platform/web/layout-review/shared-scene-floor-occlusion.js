import*as e from"./vendor/three.module.min.js";function H(o,u,v,s,_,d,b){const a=new e.Vector4(...v),g=Math.ceil((a.z-a.x)*72),x=Math.ceil((a.w-a.y)*72);if(Math.min(g,x)<1||Math.max(g,x)>1536)return null;const S=32,E=new e.Vector2,F=new e.Vector3,m=_&&d&&s.rooms.find(t=>t.id===_.roomId),I=new Set(m?s.items.filter(t=>t.roomId===m.id).map(t=>t.id):[]),O=new e.ShaderMaterial({uniforms:{extent:{value:a},ray:{value:E},source:{value:F}},side:e.DoubleSide,depthTest:!1,depthWrite:!1,transparent:!0,blending:e.CustomBlending,blendEquation:e.MaxEquation,blendSrc:e.OneFactor,blendDst:e.OneFactor,vertexShader:`
      uniform vec4 extent;
      uniform vec2 ray;
      uniform vec3 source;
      varying float altitude;
      void main() {
        vec3 point = (modelMatrix * vec4(position, 1.0)).xyz;
        altitude = point.y;
        // Homogeneous projection clips triangles crossing a sampled emitter's
        // height; only geometry between the floor and the source can cast.
        float w = source.y > 0.0 ? source.y - altitude : 1.0;
        vec2 projected = source.y > 0.0 ? source.y * point.xz - altitude * source.xz : point.xz - ray * altitude;
        vec2 uv = (projected - w * extent.xy) / (extent.zw - extent.xy);
        gl_Position = vec4(2.0 * uv - w, 0.0, w);
      }`,fragmentShader:`
      varying float altitude;
      uniform vec3 source;
      uniform vec2 ray;
      void main() {
        if (altitude < 0.001) discard;
        float distanceM = altitude * length(vec3(ray, 1.0));
        gl_FragColor = vec4(source.y > 0.0 ? 1.0 : 1.0 - smoothstep(0.05, 1.5, distanceM));
      }`}),R=new e.Scene,l=new e.Box3;u.updateMatrixWorld(!0),u.traverseVisible(t=>{if(!t.isMesh||t.isInstancedMesh||t.isSkinnedMesh)return;let n=t;for(;n&&!(b?b(n.userData):n.userData.v2_item_id||n.userData.decor_parent_v2_item_id);)n=n.parent;if(!n||[].concat(t.material).every(f=>f.transparent||f.isMeshBasicMaterial||f.userData.floorOcclusion)||(t.geometry.computeBoundingBox(),l.copy(t.geometry.boundingBox).applyMatrix4(t.matrixWorld),b&&l.max.y<.035))return;const c=I.has(n.userData.v2_item_id??n.userData.decor_parent_v2_item_id);if(!c&&l.min.y>1.5||l.max.x<a.x-1.5||l.min.x>a.z+1.5||l.max.z<a.y-1.5||l.min.z>a.w+1.5)return;const i=new e.Mesh(t.geometry,O);i.matrixAutoUpdate=!1,i.matrix.copy(t.matrixWorld),c&&i.layers.enable(1),i.frustumCulled=!1,R.add(i)});const B={depthBuffer:!1,minFilter:e.LinearFilter,magFilter:e.LinearFilter},P={...B,format:e.RedFormat},y=new e.WebGLRenderTarget(g,x,P),p=new e.WebGLRenderTarget(g,x,m?B:P),z=new e.ShaderMaterial({uniforms:{mask:{value:y.texture},weight:{value:new e.Vector3(1/S,0,0)}},vertexShader:"varying vec2 coord; void main(){ coord=uv; gl_Position=vec4(position.xy,0.,1.); }",fragmentShader:"uniform sampler2D mask; uniform vec3 weight; varying vec2 coord; void main(){ gl_FragColor=vec4(texture2D(mask,coord).r * weight, 1.0); }",transparent:!0,blending:e.CustomBlending,blendSrc:e.OneFactor,blendDst:e.OneFactor,depthTest:!1,depthWrite:!1}),h=new e.Mesh(new e.PlaneGeometry(2,2),z);h.frustumCulled=!1;const k=new e.Scene;k.add(h);const D=new e.Camera,G=o.getClearColor(new e.Color),U=o.getClearAlpha(),j=o.getRenderTarget(),A=o.autoClear;function q(){o.setRenderTarget(y),o.clearColor(),o.render(R,D),o.setRenderTarget(p),o.render(k,D)}try{o.autoClear=!1,o.setClearColor(0,0),o.setRenderTarget(p),o.clearColor();for(let t=0;t<S;t++){const n=(t+.5)/S,c=Math.sqrt(n/(1-n)),i=t*Math.PI*(3-Math.sqrt(5));E.set(c*Math.cos(i),c*Math.sin(i)),q()}if(m){D.layers.set(1),h.layers.enable(1);const t=m.polygon.map(r=>r[0]),n=m.polygon.map(r=>r[1]),c=r=>Math.round((r-a.x)*g/(a.z-a.x)),i=r=>Math.round((r-a.y)*x/(a.w-a.y)),f=c(Math.min(...t)),W=i(Math.min(...n));for(const r of[y,p])r.scissor.set(f,W,c(Math.max(...t))-f,i(Math.max(...n))-W),r.scissorTest=!0;const{edge:w,sky:L}=_;for(const[r,M]of[[!1,64],[!0,16]]){z.uniforms.weight.value.set(0,r?0:1/M,r?1/M:0);for(let C=0;C<M;C++){const T=(C+.5)/M,V=(.5+C*.61803398875)%1;r?F.set(d.position.x+(T-.5)*d.width,d.position.y,d.position.z+(V-.5)*d.height):F.set(e.MathUtils.lerp(w.x,w.z,T),e.MathUtils.lerp(L.x,L.y,V),e.MathUtils.lerp(w.y,w.w,T)),q()}}}}catch(t){throw p.dispose(),t}finally{o.setRenderTarget(j),o.setClearColor(G,U),o.autoClear=A,O.dispose(),z.dispose(),h.geometry.dispose(),y.dispose()}return p}function K(o,u){const v={texture:{value:null},extent:{value:new o.Vector4(0,0,1,1)}};u.userData.floorOcclusion=v,u.customProgramCacheKey=()=>"cream-ground-contact",u.onBeforeCompile=s=>{s.uniforms.floorOcclusion=v.texture,s.uniforms.floorExtent=v.extent,s.vertexShader=s.vertexShader.replace("#include <common>",`#include <common>
varying vec2 vPavingMeters;`).replace("#include <begin_vertex>",`#include <begin_vertex>
vPavingMeters = (modelMatrix * vec4(position, 1.0)).xz;`),s.fragmentShader=s.fragmentShader.replace("#include <common>",`#include <common>
varying vec2 vPavingMeters; uniform sampler2D floorOcclusion; uniform vec4 floorExtent;`).replace("#include <aomap_fragment>",`#include <aomap_fragment>
        vec2 uvFloor = (vPavingMeters - floorExtent.xy) / (floorExtent.zw - floorExtent.xy);
        if (all(greaterThanEqual(uvFloor, vec2(0.0))) && all(lessThanEqual(uvFloor, vec2(1.0)))) {
          reflectedLight.indirectDiffuse *= 1.0 - 0.88 * texture2D(floorOcclusion, uvFloor).r;
        }`)}}export{K as applyGroundContact,H as bakeFloorOcclusion};
