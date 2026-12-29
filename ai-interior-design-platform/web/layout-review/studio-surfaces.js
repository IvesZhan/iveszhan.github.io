import{mountPrint as X}from"./studio-artwork.js?v=17d9467ca3cf0522";const K=new Map([["apricot-porcelain-800",[.63,.29,.26,.66]],["wet-tile",[.61,.28,.36,.83]],["oak-plank",[.42,.69,.37,.66]],["oak-veneer",[.32,.08,.33,.7]],["woven-cream-rug",[.44,.74,.82,.98]],["v6-honed-travertine",[.61,.42,.5,.86]]]),N=`
  float pore = 1.0 - smoothstep(.33, .58, sampledDiffuseColor.g);
  vec3 surfacePoint = cameraPosition - vViewPosition * mat3(viewMatrix);
  float honedTop = (1. - smoothstep(.04,.09,surfacePoint.y)) *
    smoothstep(.8,.98,(nonPerturbedNormal * mat3(viewMatrix)).y);
  // Evaluate the slope at this fragment. Hardware derivatives of sampled
  // colour share one slope per pixel pair and make tiny pores twinkle.
  vec2 duStone = .5 * dFdx(vMapUv), dvStone = .5 * dFdy(vMapUv);
  vec4 grain = vec4(texture2D(map,vMapUv+duStone).g,texture2D(map,vMapUv-duStone).g,
                    texture2D(map,vMapUv+dvStone).g,texture2D(map,vMapUv-dvStone).g);
  vec4 elevation = (.00032 * grain + .00044 * smoothstep(.33,.58,grain)) * (1. - .60*honedTop);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * vec3(.78,.69,.60), .46*honedTop);
  vec3 dxStone = -dFdx(vViewPosition), dyStone = -dFdy(vViewPosition);
  vec3 uStone = cross(dyStone, normal), vStone = cross(normal, dxStone);
  float jacobian = dot(dxStone, uStone);
  vec3 slope = (uStone * (elevation.x-elevation.y) + vStone * (elevation.z-elevation.w)) * sign(jacobian);
  normal = normalize(normal - slope / max(max(abs(jacobian), 1e-10), 6.0 * length(slope)));
  roughnessFactor = min(.90, roughnessFactor + .15 * pore * (1. - honedTop));
`,Z=`
  float grazing = 1.0 - clamp(dot(nonPerturbedNormal, normalize(vViewPosition)), 0.0, 1.0);
  // A low loop pile has alternating short and tall rows. Anchor the rows to
  // the wool scan, filtering each scale before it can shimmer on the move.
  vec2 pile = vMapUv * vec2(147., 99.);
  vec2 visiblePile = 1. - smoothstep(vec2(.20), vec2(.5), fwidth(pile));
  vec2 row = cos(6.283185 * pile + vec2(.6, .42)*sin(1.6*pile.yx));
  float tuft = dot(row * visiblePile, vec2(.058, .04));
  diffuseColor.rgb *= .89 + .10 * grazing * grazing + tuft;
  roughnessFactor = .90 + .70 * (roughnessFactor - .65);
`;function G(o){const x=o.onBeforeCompile,p=o.customProgramCacheKey();o.customProgramCacheKey=()=>p+"|pendant",o.onBeforeCompile=function(m,l){x.call(this,m,l),m.fragmentShader=m.fragmentShader.replace("#include <emissivemap_fragment>",`
      #include <emissivemap_fragment>
      float facing = abs(dot(normalize(vViewPosition), nonPerturbedNormal));
      float veins = clamp(.95 + 3.5 * (sampledDiffuseColor.g - .66), .55, 1.45);
      totalEmissiveRadiance *= (.32 + 1.21 * sqrt(facing)) * veins;
    `)}}function R(o,x){const p=x.children.find(r=>r.material?.name==="#0b0e13"),m=x.children.find(r=>r.material?.name==="#1d1d1f"),l=x.children.find(r=>r.material?.name==="#2b2b2d");if(!p||!m||!l)return;const a=new o.Box3().setFromObject(p),h=a.getCenter(new o.Vector3),e=new o.Box3().setFromObject(m).getCenter(new o.Vector3),i=h.clone().sub(e).setY(0).normalize(),t=new o.Vector3,s=l.geometry.attributes.position;for(let r=0;r<s.count;r++){if(t.fromBufferAttribute(s,r).applyMatrix4(l.matrixWorld),t.y<a.min.y||t.y>a.max.y||Math.hypot(t.x-h.x,t.z-h.z)>.05||t.sub(h).dot(i)<=0)continue;const f=x.worldToLocal(e.clone().addScaledVector(i,.024)).sub(x.worldToLocal(e));p.position.add(f),m.position.add(f);break}p.material.emissiveIntensity=5,p.material.roughness=.21}function q(o,x,p,m,l){const a=x.geometry,{position:h,uv:e,color:i}=a.attributes,t=20,s=h.count/2;if(!a.index||a.groups.length||!e||!i?.normalized||i.itemSize!==3||s%t||s<16*t||a.morphAttributes.position)return;const r=n=>new o.Vector3().fromBufferAttribute(h,n).applyMatrix4(x.matrixWorld),f=r(0)[p],b=r(18).y,y=r(s+18).y,d=(r(2)[p]-f)*l;if(d<.015||d>.05||b-y<.4)return;const v=[];for(let n=0;n<s;n+=t){const g=r(n),w=r(n+s);if(Math.abs(g[m]-w[m])>1e-4||g.y<=w.y||Math.abs(r(n+18).y-b)+Math.abs(r(n+s+18).y-y)>1e-4||Math.abs(g[p]-f)+Math.abs(w[p]-f)>1e-4||Math.abs(r(n+2)[p]-f-l*d)>1e-4)return;v.push({i:n,gap:g.y-w.y})}const P=x.matrixWorld.clone().invert();for(const{i:n,gap:g}of v){const w=o.MathUtils.smoothstep(g,.003,.12);for(const S of[!1,!0]){const z=S?n+s:n,F=r(z+2),Y=r(z+18),j=(F[p]-f)*l;for(let k=0;k<=18;k++){const _=z+k,C=r(_),O=S?1:-1;if(k<=2){const U=o.MathUtils.lerp(d*.89,j,w),L=o.MathUtils.lerp(d*.89,.004,w);k<2&&(C.y+=O*(k===0?g*.5:Math.min(.12*g,.008))),C[p]=f+l*(k===0?L:k===1?L*.25+U*.75:U)}const W=Math.abs(C.y-F.y),E=S?Math.exp(-W/.074)*.13:0,A=1-w*(k===0?.2:k===1?.49:E*Math.min(1,Math.abs(Y.y-F.y)/.08));i.setXYZ(_,A,A,A),e.setXY(_,(C[m]-C.y)*.61,(C[m]+C.y)*3.1),C.applyMatrix4(P),h.setXYZ(_,C.x,C.y,C.z)}}}const u=[],M=a.index.array,D=s-t,B=n=>Math.floor(n%s/t)*t;for(let n=0;n<M.length;n+=3){const g=M[n],w=M[n+1],S=M[n+2],z=B(g);(z===0||z===D)&&B(w)===z&&B(S)===z||u.push(g,w,S)}for(const n of[0,D]){const g=Array.from({length:t},(S,z)=>n+z);for(let S=t-1;S>0;S--)g.push(n+s+S);const w=g.map(S=>{const z=r(S);return new o.Vector2((z[p]-f)*l,z.y)});for(const[S,z,F]of o.ShapeUtils.triangulateShape(w,[]))u.push(g[S],g[n?F:z],g[n?z:F])}a.setIndex(u),a.computeVertexNormals();const V=a.attributes.normal;for(const{i:n}of v){const g=new o.Vector3().fromBufferAttribute(V,n).add(new o.Vector3().fromBufferAttribute(V,n+s)).normalize();for(const w of[n,n+s])V.setXYZ(w,g.x,g.y,g.z)}a.computeBoundingBox(),a.computeBoundingSphere();const c=x.material;c.normalScale.set(1.35,1.85),c.customProgramCacheKey=()=>"cast-plaster",c.onBeforeCompile=n=>{n.fragmentShader=n.fragmentShader.replace("#include <map_fragment>",`
      #include <map_fragment>
      vec2 rake = vMapUv * vec2(.57,.4);
      rake.y += .055*sin(7.*rake.x + 2.*rake.y) + .02*sin(18.*rake.x-5.*rake.y);
      float stone = texture2D(map,rake).g;
      diffuseColor.rgb *= clamp(1. + 3.4 * (stone-sampledDiffuseColor.g),.76,1.19);
    `)}}function I(o,x){const p=m=>m.parent?.children.find(l=>l.isMesh&&l.material?.name==="#dcd1c0");for(const m of x){const l=m.size.x<m.size.z?"x":"z",a=l==="x"?"z":"x";if(!(m.size[l]>.5||m.size[a]<=.5))for(const h of[-1,1]){const e=h>0?"max":"min",i=m.box[e][l];for(const t of x){if(t.size[a]>.5||t.size[l]<=.5||Math.abs(t.box[e][l]-i)>=5e-4||Math.min(t.box.max[a],m.box.max[a])-Math.max(t.box.min[a],m.box.min[a])<.001)continue;const s=t.mesh,r=s.userData.flushEnds??=[];if(r.some(B=>B.axis===l&&B.side===h))continue;const f={axis:l,side:h,plane:i,skirtOffset:-3e-4};r.push(f),r.length===1&&(s.material=s.material.clone()),s.material.polygonOffset=!0,s.material.polygonOffsetUnits=2;const b=p(m.mesh),y=p(s);if(!b||!y)continue;const d=h*(new o.Box3().setFromObject(b)[e][l]-i);if(d<=6e-4||d>.025)continue;const v=new o.Box3().setFromObject(y);if(Math.abs(v[e][l]-i)>5e-4)continue;f.skirtOffset=d-3e-4;const P=y.geometry=y.geometry.clone(),u=P.attributes.position,M=new o.Vector3,D=y.matrixWorld.clone().invert();for(let B=0;B<u.count;B++)M.fromBufferAttribute(u,B).applyMatrix4(y.matrixWorld),!(Math.abs(M[l]-i)>5e-4)&&(M[l]+=h*f.skirtOffset,M.applyMatrix4(D),u.setXYZ(B,M.x,M.y,M.z));P.computeBoundingBox(),P.computeBoundingSphere()}}}}function H(o,x,p,m){let l=!1;const a=[],h=[];x.traverseVisible(e=>{if(!e.isMesh||e.material?.name!=="chalk-plaster"||!e.material.map)return;const i=e.userData.kind??e.parent?.userData.kind;if(i!=="\u5899\u4F53"&&i!=="\u7CBE\u88C5")return;const t=new o.Box3().setFromObject(e),s=t.getSize(new o.Vector3);i==="\u5899\u4F53"?s.y>1.9&&a.push({mesh:e,box:t,size:s}):s.y>.42&&s.y<1.7&&Math.min(s.x,s.z)<.08&&Math.max(s.x,s.z)>.7&&h.push({mesh:e,box:t,size:s})}),I(o,a);for(const e of a){const i=e.size.x<e.size.z?"x":"z",t=i==="x"?"z":"x";if(e.size[i]>.5)continue;const s=e.box.getCenter(new o.Vector3),r=h.filter(({box:c,size:n})=>{const g=Math.max(c.min[i]-e.box.max[i],e.box.min[i]-c.max[i]);return n[i]<.08&&g>=-.002&&g<.12&&c.min[t]>=e.box.min[t]&&c.max[t]<=e.box.max[t]&&c.min.y>.6&&c.max.y<e.box.max.y});if(r.length<2)continue;const f=r.reduce((c,n)=>c.union(n.box),new o.Box3);if(f.max[i]-f.min[i]>.12)continue;const b=f.getCenter(new o.Vector3),y=r[0].mesh.parent?.userData.id,d=p?.[y];if(d!==void 0&&r.every(c=>c.mesh.parent.userData.id===y)){const c=d/(f.max[t]-f.min[t]);if(!Number.isFinite(d)||c<.8||c>1.3||b[t]-d/2<e.box.min[t]+.05||b[t]+d/2>e.box.max[t]-.05)throw Error("\u6D6E\u96D5\u8D85\u51FA\u53EF\u7528\u5899\u9762");f.min[t]=b[t]-d/2,f.max[t]=b[t]+d/2;for(const{mesh:n}of r){const g=new o.Matrix4().makeScale(t==="x"?c:1,1,t==="z"?c:1),w=new o.Matrix4().makeTranslation(b),S=n.matrixWorld.clone().invert().multiply(w).multiply(g).multiply(w.invert()).multiply(n.matrixWorld);n.geometry.applyMatrix4(S)}}const v=Math.sign(b[i]-s[i]),P=new o.Vector3;P[i]=v;const u=new o.Vector4(b[t],b.y,(f.max[t]-f.min[t])/2,(f.max.y-f.min.y)/2);if(m&&y===m.group){if(l)throw Error("\u88C5\u9970\u7EC4\u5BF9\u5E94\u591A\u9762\u5899\uFF0C\u8BF7\u5355\u72EC\u6307\u5B9A\u6302\u753B\u4F4D\u7F6E");X(o,r,f,i,v,m),l=!0}else for(const{mesh:c}of r)c.userData.mountedRelief=!0,(c.material=c.material.clone()).color.lerp(new o.Color(1,.92,.84),.34),q(o,c,i,t,v);const M=v>0?"max":"min",D=e.box[M][i],B=a.filter(c=>c!==e&&c.size[t]<=.5&&Math.abs(c.box[M][i]-D)<5e-4&&c.box.max[t]>=e.box.min[t]-.001&&c.box.min[t]<=e.box.max[t]+.001),V=c=>{c.uniforms.reliefFace={value:P},c.uniforms.reliefBounds={value:u},c.uniforms.reliefPlane={value:v*D},c.fragmentShader=`uniform vec3 reliefFace; uniform vec4 reliefBounds; uniform float reliefPlane;
`+c.fragmentShader.replace("#include <aomap_fragment>",`
          #include <aomap_fragment>
          vec3 surface = cameraPosition - vViewPosition * mat3(viewMatrix);
          if (dot(nonPerturbedNormal * mat3(viewMatrix), reliefFace) > .98 &&
              abs(dot(surface, reliefFace) - reliefPlane) < .001) {
            vec2 uv = vec2(dot(surface.xz, abs(reliefFace.zx)), surface.y);
            vec2 delta = abs(uv - reliefBounds.xy) - reliefBounds.zw;
            float distanceToFrame = length(max(delta, vec2(0.)));
            vec3 tint = vec3(.685,.62,.568);
            reflectedLight.indirectDiffuse *= tint * (1. - .29 * exp(-distanceToFrame * 26.));
            reflectedLight.directDiffuse *= tint;
          }
        `)};for(const{mesh:c}of[e,...B]){const n=c.material=c.material.clone();n.customProgramCacheKey=()=>"mounted-plaster",n.onBeforeCompile=V}}if(m&&!l)throw Error("\u627E\u4E0D\u5230\u6307\u5B9A\u7684\u6302\u753B\u5899\u9762")}function $(o,x){const p=x.children.filter(a=>a.material?.name==="woven-cream-rug");if(p.length<2)return;const m=p.map(a=>new o.Box3().setFromBufferAttribute(a.geometry.attributes.position)),l=Math.max(...m.filter(a=>a.max.y-a.min.y>.006).map(a=>a.max.y));for(const[a,h]of p.entries()){const{min:e,max:i}=m[a],t=i.y-e.y,s=h.material=h.material.clone();if(s.userData.loopPile=!0,!(t>.001&&t<.004&&e.y<l&&e.y>l-.001&&i.y>l))continue;const r=h.geometry=h.geometry.clone(),{position:f,normal:b,color:y}=r.attributes,d=new o.Vector3;for(let v=0;v<f.count;v++){const P=(f.getY(v)-e.y)/t;if(f.setY(v,f.getY(v)+.0015*P),d.fromBufferAttribute(b,v),d.y*=t/(t+.0015),d.normalize(),b.setXYZ(v,d.x,d.y,d.z),y?.itemSize===3){const u=y.getX(v)*(.68+.32*P);y.setXYZ(v,u,u,u)}}r.computeBoundingBox(),r.computeBoundingSphere()}}function Q(o,x,p,m,l){x.updateMatrixWorld(!0),H(o,x,p,l);const a=new Set;function h(e){const i=K.get(e?.name);if(!i||a.has(e)||!e.isMeshStandardMaterial||!e.map)return;a.add(e);const t=e.name==="v6-honed-travertine",s=e.name==="woven-cream-rug",r=e.name==="wet-tile",f=e.name==="oak-veneer";t&&e.color.g<.67&&e.color.lerp(new o.Color(.86,.83,.77),.72),t&&e.bumpMap===e.map&&(e.bumpMap=null);const b=e.name==="apricot-porcelain-800";if(b&&(e.roughnessMap&&(e.roughness=.59),e.userData.floorReflectionGain=1.28),e.normalMap){const u=s?1.18:r?1.05:b?1.4:f?.95:e.name==="oak-plank"?1.55:2.35;e.normalScale.multiplyScalar(u)}const y=e.onBeforeCompile,d=e.customProgramCacheKey(),v=t?N:s?Z:"",P=s&&e.userData.loopPile;e.customProgramCacheKey=()=>d+"|finish:"+e.name+(P?"|loop":""),e.onBeforeCompile=function(u,M){y.call(this,u,M),P&&(u.fragmentShader=u.fragmentShader.replace("#include <aomap_fragment>",`
        #include <aomap_fragment>
        // The loft catches raking light while the base absorbs more of
        // the room bounce. Keep both attached to the live sun and lamps.
        reflectedLight.indirectDiffuse *= .87;
        reflectedLight.directDiffuse *= 1.12;
      `).replace("#include <map_fragment>",`
        #include <map_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * vec3(.49,.43,.38), .30);
      `)),b&&(u.fragmentShader=u.fragmentShader.replace("#include <lights_fragment_end>",`
          #include <lights_fragment_end>
          float peak = max(max(reflectedLight.directSpecular.r, reflectedLight.directSpecular.g),
                           reflectedLight.directSpecular.b);
          reflectedLight.directSpecular *= .82 / (.82 + peak);
        `)),r&&(u.fragmentShader=u.fragmentShader.replace("#include <map_fragment>",`
        #include <map_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * vec3(.80,.751,.68), .44);
      `)),f&&(u.fragmentShader=u.fragmentShader.replace("#include <map_fragment>",`
        #include <map_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * vec3(.44,.34,.22), .40);
      `)),u.uniforms.finishProfile={value:new o.Vector4(...i)},u.fragmentShader=`uniform vec4 finishProfile;
`+u.fragmentShader.replace("#include <normal_fragment_maps>",`
          #include <normal_fragment_maps>
          float finishGrain = sampledDiffuseColor.g - finishProfile.x;
          diffuseColor.rgb *= clamp(1.0 + finishProfile.y * finishGrain, .88, 1.10);
          ${v}
          roughnessFactor = clamp(roughnessFactor - .20 * finishGrain, finishProfile.z, finishProfile.w);
        `)}}x.traverse(e=>{if(m&&e.userData.roomId===m&&e.userData.type==="rug"&&$(o,e),e.userData.type==="desk"&&R(o,e),!e.isMesh)return;const i=e.userData.id??e.parent?.userData.id,t=e.material;i==="arch-spots"&&t.name==="#998369"&&!t.emissive.r&&(t.emissive.setRGB(1.55,1.06,.61),t.userData.lightSource=!0),i==="social-dining"&&t.name==="ivory-stone"&&t.map&&t.emissive.r&&!a.has(t)&&(a.add(t),G(t)),Array.isArray(e.material)?e.material.forEach(h):h(e.material)})}export{Q as applyStudioSurfaces};
