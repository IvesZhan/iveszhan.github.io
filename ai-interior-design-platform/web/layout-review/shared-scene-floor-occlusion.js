import*as e from"./vendor/three.module.min.js";function j(o,l,f,s,_,u){const n=new e.Vector4(...f),v=Math.ceil((n.z-n.x)*72),g=Math.ceil((n.w-n.y)*72);if(Math.min(v,g)<1||Math.max(v,g)>1536)return null;const b=32,T=new e.Vector2,S=new e.Vector3,x=_&&u&&s.rooms.find(t=>t.id===_.roomId),L=new Set(x?s.items.filter(t=>t.roomId===x.id).map(t=>t.id):[]),E=new e.ShaderMaterial({uniforms:{extent:{value:n},ray:{value:T},source:{value:S}},side:e.DoubleSide,depthTest:!1,depthWrite:!1,transparent:!0,blending:e.CustomBlending,blendEquation:e.MaxEquation,blendSrc:e.OneFactor,blendDst:e.OneFactor,vertexShader:`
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
      }`}),O=new e.Scene,d=new e.Box3;l.updateMatrixWorld(!0),l.traverseVisible(t=>{if(!t.isMesh||t.isInstancedMesh||t.isSkinnedMesh)return;let a=t;for(;a&&!a.userData.v2_item_id&&!a.userData.decor_parent_v2_item_id;)a=a.parent;if(!a||[].concat(t.material).every(m=>m.transparent||m.isMeshBasicMaterial||m.userData.floorOcclusion))return;t.geometry.computeBoundingBox(),d.copy(t.geometry.boundingBox).applyMatrix4(t.matrixWorld);const c=L.has(a.userData.v2_item_id??a.userData.decor_parent_v2_item_id);if(!c&&d.min.y>1.5||d.max.x<n.x-1.5||d.min.x>n.z+1.5||d.max.z<n.y-1.5||d.min.z>n.w+1.5)return;const i=new e.Mesh(t.geometry,E);i.matrixAutoUpdate=!1,i.matrix.copy(t.matrixWorld),c&&i.layers.enable(1),i.frustumCulled=!1,O.add(i)});const B={depthBuffer:!1,minFilter:e.LinearFilter,magFilter:e.LinearFilter},y=new e.WebGLRenderTarget(v,g,B),p=new e.WebGLRenderTarget(v,g,B),z=new e.ShaderMaterial({uniforms:{mask:{value:y.texture},weight:{value:new e.Vector3(1/b,0,0)}},vertexShader:"varying vec2 coord; void main(){ coord=uv; gl_Position=vec4(position.xy,0.,1.); }",fragmentShader:"uniform sampler2D mask; uniform vec3 weight; varying vec2 coord; void main(){ gl_FragColor=vec4(texture2D(mask,coord).r * weight, 1.0); }",transparent:!0,blending:e.CustomBlending,blendSrc:e.OneFactor,blendDst:e.OneFactor,depthTest:!1,depthWrite:!1}),h=new e.Mesh(new e.PlaneGeometry(2,2),z);h.frustumCulled=!1;const P=new e.Scene;P.add(h);const F=new e.Camera,V=o.getClearColor(new e.Color),I=o.getClearAlpha(),G=o.getRenderTarget(),U=o.autoClear;function R(){o.setRenderTarget(y),o.clearColor(),o.render(O,F),o.setRenderTarget(p),o.render(P,F)}try{o.autoClear=!1,o.setClearColor(0,0),o.setRenderTarget(p),o.clearColor();for(let t=0;t<b;t++){const a=(t+.5)/b,c=Math.sqrt(a/(1-a)),i=t*Math.PI*(3-Math.sqrt(5));T.set(c*Math.cos(i),c*Math.sin(i)),R()}if(x){F.layers.set(1),h.layers.enable(1);const t=x.polygon.map(r=>r[0]),a=x.polygon.map(r=>r[1]),c=r=>Math.round((r-n.x)*v/(n.z-n.x)),i=r=>Math.round((r-n.y)*g/(n.w-n.y)),m=c(Math.min(...t)),k=i(Math.min(...a));for(const r of[y,p])r.scissor.set(m,k,c(Math.max(...t))-m,i(Math.max(...a))-k),r.scissorTest=!0;const{edge:w,sky:q}=_;for(const[r,M]of[[!1,64],[!0,16]]){z.uniforms.weight.value.set(0,r?0:1/M,r?1/M:0);for(let C=0;C<M;C++){const D=(C+.5)/M,W=(.5+C*.61803398875)%1;r?S.set(u.position.x+(D-.5)*u.width,u.position.y,u.position.z+(W-.5)*u.height):S.set(e.MathUtils.lerp(w.x,w.z,D),e.MathUtils.lerp(q.x,q.y,W),e.MathUtils.lerp(w.y,w.w,D)),R()}}}}catch(t){throw p.dispose(),t}finally{o.setRenderTarget(G),o.setClearColor(V,I),o.autoClear=U,E.dispose(),z.dispose(),h.geometry.dispose(),y.dispose()}return p}function A(o,l){const f={texture:{value:null},extent:{value:new o.Vector4(0,0,1,1)}};l.userData.floorOcclusion=f,l.customProgramCacheKey=()=>"cream-ground-contact",l.onBeforeCompile=s=>{s.uniforms.floorOcclusion=f.texture,s.uniforms.floorExtent=f.extent,s.vertexShader=s.vertexShader.replace("#include <common>",`#include <common>
varying vec2 vPavingMeters;`).replace("#include <begin_vertex>",`#include <begin_vertex>
vPavingMeters = (modelMatrix * vec4(position, 1.0)).xz;`),s.fragmentShader=s.fragmentShader.replace("#include <common>",`#include <common>
varying vec2 vPavingMeters; uniform sampler2D floorOcclusion; uniform vec4 floorExtent;`).replace("#include <aomap_fragment>",`#include <aomap_fragment>
        vec2 uvFloor = (vPavingMeters - floorExtent.xy) / (floorExtent.zw - floorExtent.xy);
        if (all(greaterThanEqual(uvFloor, vec2(0.0))) && all(lessThanEqual(uvFloor, vec2(1.0)))) {
          reflectedLight.indirectDiffuse *= 1.0 - 0.88 * texture2D(floorOcclusion, uvFloor).r;
        }`)}}export{A as applyGroundContact,j as bakeFloorOcclusion};
