import{containsPoint as S}from"./scene.js?v=17d9467ca3cf0522";function z(r,s,u){const a=s.attributes.position,c=s.index.array,p=Int32Array.from({length:a.count},(e,t)=>t);function f(e){for(;e!==p[e];)e=p[e]=p[p[e]];return e}for(let e=0;e<c.length;e+=3){const t=f(c[e]);p[f(c[e+1])]=t,p[f(c[e+2])]=t}const d=new Map,i=new r.Vector3;for(let e=0;e<a.count;++e){const t=f(e);d.has(t)||d.set(t,new r.Box3),d.get(t).expandByPoint(i.fromBufferAttribute(a,e))}if(u){const e=new Set;for(const[t,n]of d){const{x:m,z:l}=n.getCenter(i);S([m,l],u)&&n.max.y-n.min.y>1.6&&Math.min(n.max.x-n.min.x,n.max.z-n.min.z)>.01&&e.add(t)}if(e.size){const t=s.attributes.normal;for(let n=0;n<a.count;n++){const m=f(n);if(!e.has(m))continue;const{min:l,max:y}=d.get(m),g=y.x-l.x>y.z-l.z,x=(y.y-a.getY(n))/(y.y-l.y),h=g?a.getX(n):a.getZ(n),v=14*h+3*x,M=32*h-5*x,b=x*(.011*Math.sin(v)+.005*Math.sin(M));g?a.setX(n,h+b):a.setZ(n,h+b);const w=x*(.154*Math.cos(v)+.16*Math.cos(M));i.fromBufferAttribute(t,n),i[g?"x":"z"]/=1+w,i.normalize(),t.setXYZ(n,i.x,i.y,i.z)}s.computeBoundingBox(),s.computeBoundingSphere()}}const o=new r.BufferAttribute(new Float32Array(4*a.count),4);for(let e=0;e<a.count;++e){const{min:t,max:n}=d.get(f(e)),m=n.x-t.x,l=n.z-t.z;if(n.y-t.y<.8||Math.min(m,l)<.01)continue;const y=l>m?2*(a.getX(e)-t.x)/m-1:0,g=m>=l?2*(a.getZ(e)-t.z)/l-1:0,x=n.y-a.getY(e),h=a.getY(e)-t.y,v=1-r.MathUtils.smoothstep(Math.min(x,h*1.3),.065,.11),M=.15*Math.exp(-x/.13)+.11*Math.exp(-h/.07);o.setXYZW(e,y,g,v,M)}s.setAttribute("drapeProfile",o)}function P(r,s,u){s.traverseVisible(a=>{a.isMesh&&(a.userData.id??a.parent.userData.id)==="arch-shades"&&a.material.map&&a.geometry.index&&a.matrixWorld.equals(new r.Matrix4)&&z(r,a.geometry,u)})}function B(r){const s=r.transparent;s&&(r.opacity=.36);const u=r.onBeforeCompile,a=r.customProgramCacheKey();r.customProgramCacheKey=()=>a+(s?"|studio-veil":"|studio-linen"),r.onBeforeCompile=function(c,p){u.call(this,c,p),c.vertexShader=`attribute vec4 drapeProfile; varying vec4 vDrape;
`+c.vertexShader.replace("#include <begin_vertex>",`#include <begin_vertex>
 vDrape = drapeProfile;`),c.fragmentShader=`varying vec4 vDrape;
`+c.fragmentShader.replace("#include <opaque_fragment>",`
      vec3 curtainEye = normalize(vViewPosition);
      float fold = dot(vDrape.xy, (curtainEye * mat3(viewMatrix)).xz);
      float incidence = abs(dot(nonPerturbedNormal, curtainEye));
      outgoingLight *= (1.0 - vDrape.w) * (1.0 + ${s?"0.105":"0.18"} * fold);
      ${s?`
        // More yarn overlaps at a grazing angle and in the doubled hem.
        float layers = (0.87 + 0.52 * vDrape.z) / max(0.39, mix(1.0, incidence, 0.77));
        diffuseColor.a = 1.0 - pow(1.0 - diffuseColor.a, layers);
      `:""}
      #include <opaque_fragment>
    `)}}function C(r,s,u){const{anchor:a,horizon:c,zenith:p}=u;if(![a,c,p].every(t=>Array.isArray(t)&&t.length===3&&t.every(Number.isFinite)))return;const f=s.material,d=s.userData.daylightGain||1,i=f.onBeforeCompile,o=f.customProgramCacheKey(),e=r.ShaderChunk.map_fragment.replace("vec4 sampledDiffuseColor = texture2D( map, vMapUv );",`
    vec2 sx = dFdx(vMapUv), sy = dFdy(vMapUv);
    vec2 tapA = .375*sx + .125*sy, tapB = .375*sy - .125*sx;
    vec4 sampledDiffuseColor = .25*(
      textureGrad(map,vMapUv+tapA,sx,sy) + textureGrad(map,vMapUv-tapA,sx,sy)
      + textureGrad(map,vMapUv+tapB,sx,sy) + textureGrad(map,vMapUv-tapB,sx,sy));
  `);f.customProgramCacheKey=()=>o+"|site-sky-grid",f.onBeforeCompile=function(t,n){i.call(this,t,n),t.uniforms.siteOrigin={value:new r.Vector3(...a)},t.uniforms.siteHorizon={value:new r.Vector3(...c).divideScalar(d)},t.uniforms.siteZenith={value:new r.Vector3(...p).divideScalar(d)},t.vertexShader=`uniform vec3 siteOrigin; varying vec3 siteRay;
`+t.vertexShader.replace("#include <project_vertex>",`
        #include <project_vertex>
        siteRay = (modelMatrix * vec4(transformed, 1.)).xyz - siteOrigin;
      `),t.fragmentShader=`uniform vec3 siteHorizon, siteZenith; varying vec3 siteRay;
`+t.fragmentShader.replace("#include <map_fragment>",`
        ${e}
        float altitude = normalize(siteRay).y;
        vec3 surface = sampledDiffuseColor.rgb;
        float clear = smoothstep(.46,.68,surface.b) * smoothstep(.04,.16,surface.b - surface.r);
        float skyMix = smoothstep(.0,.045,altitude) * clear;
        vec3 daylight = mix(siteHorizon, siteZenith, smoothstep(.01,.59,altitude));
        // Scattered daylight lifts shaded facades and the street below
        // the sill. The site calibration and dusk gain follow every camera.
        float haze = .012 * smoothstep(18.,165.,length(siteRay))
          * (1. - smoothstep(-.15,.09,altitude));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * siteHorizon, haze);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * daylight, skyMix);
      `)}}function D(r){r.boundingBox||r.computeBoundingBox();const{min:s,max:u}=r.boundingBox;if(Math.abs(u.y-s.y-.016)>1e-4)return;const a=r.attributes.position;for(let c=0;c<a.count;++c)Math.abs(a.getY(c)-u.y)<1e-4&&a.setY(c,u.y+.004);a.needsUpdate=!0,r.computeBoundingBox(),r.computeBoundingSphere()}function A(r,s,u,a){const c=Math.min(8,a.capabilities.getMaxAnisotropy()),p=new Set;u.traverse(i=>{const o=i.material?.map;o&&(o.anisotropy=Math.max(o.anisotropy,c)),i.isMesh&&i.material?.transparent&&(i.renderOrder=-2),o&&i.userData.siteSky&&i.material.isMeshBasicMaterial&&!p.has(i.material)&&(C(r,i,i.userData.siteSky),p.add(i.material))});const f=new Map,d=new Set;s.traverse(i=>{const o=i.material;if(!i.isMesh||!o?.isMeshStandardMaterial)return;const e=i.userData.kind?i.userData:i.parent?.userData;if(e?.id==="arch-shades"&&o.map&&i.geometry.index)i.geometry.attributes.drapeProfile||z(r,i.geometry),d.has(o)||B(o),d.add(o);else if(["\u7A97","\u5F27\u5F62\u7A97"].includes(e?.kind)){const t=o.transparent&&o.opacity<.25,n=o.name==="#e6dbcc",m=o.name==="#655f53";if(!t&&!n&&!m)return;if(n&&e.kind==="\u7A97"&&D(i.geometry),!f.has(o)){const l=o.clone();t?(l.side=r.FrontSide,l.opacity=.056,l.roughness=.15,l.color.setHex(15003633)):l.roughness=Math.max(o.roughness,n?.84:.68),f.set(o,l)}i.material=f.get(o),t&&(i.renderOrder=-1)}})}export{A as applyStudioWindows,P as tailorDrapes};
