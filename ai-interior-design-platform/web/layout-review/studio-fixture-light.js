import{containsPoint as J}from"./scene.js?v=17d9467ca3cf0522";import{finishWasher as I,finishShowerGlass as O,finishSanitary as K,smoothHose as U}from"./studio-wet-finishes.js?v=17d9467ca3cf0522";function X(a,z,h){const d=h.w>0?"x":"z",y=d==="x"?"z":"x",i=new a.Vector3;for(const n of z.children){if(!n.isMesh||!n.material.emissive?.r)continue;const w=[new a.Box3,new a.Box3],m=n.geometry.attributes.position;for(let s=0;s<m.count;s++){i.fromBufferAttribute(m,s).applyMatrix4(n.matrixWorld);const f=Math.abs(i[y]-h[y]),p=i[d]-h[d];f<.13||f>.6||Math.abs(i.y-h.y)>.5||Math.abs(p)>Math.abs(h.w)+.2||w[p<0?0:1].expandByPoint(i)}if(w.every(s=>{const{x:f,y:p,z:e}=s.getSize(i);return Math.min(f,e)>.1&&Math.max(f,e)<.26&&p>.14&&p<.32}))return{emitter:n.material,lamps:w.map(s=>s.getCenter(new a.Vector3))}}}function Y(a,z){const h=[],d=new Map;return z.updateMatrixWorld(!0),z.traverseVisible(y=>{if(!y.isMesh||!y.material.emissive?.r)return;const i=y.parent?.userData.id;if(!/^bed-.*-interior$/.test(i))return;const n=new a.Box3().setFromObject(y),{x:w,y:m,z:s}=n.getSize(new a.Vector3);if(m>.03||Math.min(w,s)>.04||Math.max(w,s)<.7)return;const f=n.getCenter(new a.Vector3),p=new a.Vector4(f.x,f.y,f.z,w>s?w/2:-s/2);h.push(p);const e=X(a,y.parent,p);if(!e)return;const t=new Set(y.parent.children.map(o=>o.material));for(const o of t){if(o!==e.emitter&&!["seat-twill","oak-veneer"].includes(o?.name))continue;const x=d.get(o)??[];x.push(p,...e.lamps.map(M=>new a.Vector4(M.x,M.y,M.z,1))),d.set(o,x)}}),{strips:h,accents:d}}const Q=`
  #ifdef JD_BEDSIDE
    for (int k = 0; k < JD_BEDSIDE; k += 3) {
      vec4 edge = jdBedside[k];
      vec3 wallNormal = edge.w > 0. ? vec3(0.,0.,1.) : vec3(1.,0.,0.);
      vec3 delta = jdWorld - edge.xyz;
      float gap = abs(dot(delta, wallNormal));
      float along = abs(edge.w > 0. ? delta.x : delta.z);
      if (along > abs(edge.w) + .20 || gap > .65 || abs(delta.y) > .78) continue;
      vec3 a = jdWorld - jdBedside[k+1].xyz;
      vec3 b = jdWorld - jdBedside[k+2].xyz;
      vec3 toSurface = dot(a,a) < dot(b,b) ? a : b;
      if (jdEmitter) {
        // Preserve the frosted glass when off. On, the curved rim transmits
        // less light than the centre, with a warm tint at both exposures.
        if (dot(toSurface,toSurface) < .0225 && totalEmissiveRadiance.r > 0.) {
          float face = abs(dot(nonPerturbedNormal, normalize(vViewPosition)));
          totalEmissiveRadiance *= vec3(1.45, .60, .35) * (.55 + .84 * face * face);
          reflectedLight.directDiffuse *= .20;
          reflectedLight.indirectDiffuse *= .20;
        }
      } else if (gap < .032 && abs(dot(jdBaseNormal,wallNormal)) > .85) {
        vec3 radial = toSurface - dot(toSurface,wallNormal) * wallNormal;
        radial.y *= .82;
        float halo = .038 / (.038 + dot(radial,radial));
        float band = 0.;
        if (delta.y > 0.) {
          float edgeFade = 1. - smoothstep(abs(edge.w) - .035, abs(edge.w) + .035, along);
          band = edgeFade * (1.55 * exp(-21. * delta.y) + .36 * exp(-7. * delta.y));
        }
        float wash = band + halo * halo * (edge.y < jdWorld.y ? 1.45 : 3.65);
        reflectedLight.indirectDiffuse += material.diffuseColor * vec3(1., .52, .19) * jdWarm * wash;
      }
    }
  #endif
`;function H(a,z){const h=new Map,d=new a.Vector3,y=new a.Raycaster(new a.Vector3,new a.Vector3(0,-1,0),0,.003);z.traverseVisible(i=>{const n=i.material;if(!i.isMesh||!i.parent?.userData.id?.startsWith("wet-")||!n?.isMeshStandardMaterial||n.map||n.transparent||n.metalness>.1||n.roughness>.38||n.color.g<.75)return;const{position:w,normal:m}=i.geometry.attributes;if(!m)return;const s=new Map;for(let f=0;f<w.count;f++){if(d.fromBufferAttribute(m,f).transformDirection(i.matrixWorld).y>-.988||(d.fromBufferAttribute(w,f).applyMatrix4(i.matrixWorld),d.y<.6||d.y>1.1))continue;const p=Math.round(d.y*1e3),e=s.get(p)??{box:new a.Box3,count:0};e.box.expandByPoint(d),e.count++,s.set(p,e)}for(const{box:f,count:p}of s.values()){const{x:e,z:t}=f.getSize(d);if(p<16||Math.min(e,t)<.12||Math.max(e,t)<.21||Math.max(e,t)>.48)continue;const o=f.getCenter(new a.Vector3);y.ray.origin.copy(o).y+=.002;const x=i.parent.children.filter(l=>l.isMesh&&l!==i&&l.material?.isMeshStandardMaterial&&!l.material.transparent),M=y.intersectObjects(x,!1)[0];if(!(!M||Math.abs(M.point.y-o.y)>.001||d.copy(M.face.normal).transformDirection(M.object.matrixWorld).y<.99))for(const l of[n,M.object.material]){const r=h.get(l)??[];r.push(o,new a.Vector3(e/2,t/2,l===n?-1:1)),h.set(l,r)}}});for(const[i,n]of h){const w=i.onBeforeCompile,m=i.customProgramCacheKey();i.customProgramCacheKey=()=>m+"|basin-"+n.length,i.onBeforeCompile=function(s,f){w.call(this,s,f),s.uniforms.jdBasin={value:n},s.fragmentShader=`uniform vec3 jdBasin[${n.length}];
`+s.fragmentShader.replace("#include <aomap_fragment>",`
        #include <aomap_fragment>
        vec3 basinWorld = cameraPosition - vViewPosition * mat3(viewMatrix);
        float basinUp = (nonPerturbedNormal * mat3(viewMatrix)).y;
        for (int i = 0; i < ${n.length}; i += 2) {
          vec3 d = basinWorld - jdBasin[i], foot = jdBasin[i+1];
          if (abs(d.y) > .09 || basinUp * foot.z <= .05) continue;
          float r = length(d.xz / foot.xy);
          float shade = foot.z > 0.
            ? (1. - smoothstep(.001, .003, abs(d.y))) *
              (.40 * (1. - smoothstep(1., 2.08, r)) + .32 * (1. - smoothstep(1., 1.17, r)))
            : .50 * (1. - smoothstep(0., .07, abs(d.y))) * (1. - smoothstep(1.65, 1.95, r));
          // Retain the narrow contact core. Wider areas already receive
          // both vertex occlusion and the stone's baked ambient shadow.
          shade *= smoothstep(.05, .55, basinUp * foot.z) * (foot.z > 0. ? .60 : .35);
          reflectedLight.indirectDiffuse *= 1. - shade;
          reflectedLight.indirectSpecular *= 1. - .78 * shade;
        }`)},i.needsUpdate=!0}}function G(a,z,h){for(const d of z.children){if(!d.isMesh||!d.visible||!(d.material.emissive?.r>=.3))continue;const y=new a.Box3().setFromObject(d),{x:i,y:n,z:w}=y.getSize(new a.Vector3),m=y.getCenter(new a.Vector3);if(Math.min(i,w)>.04||Math.max(i,w)<.25)continue;if(h&&n<.025&&m.y>1.1)return{strips:[new a.Vector4(m.x,m.y,m.z,i>w?i/2:-w/2)]};if(h||n<.3||n>1.2||y.min.y<.8)continue;const s=i>w?"x":"z",f=[new a.Box3,new a.Box3],p=new a.Vector3,e=d.geometry.attributes.position;for(let x=0;x<e.count;x++)p.fromBufferAttribute(e,x).applyMatrix4(d.matrixWorld),f[p[s]<m[s]?0:1].expandByPoint(p);if(f.some(x=>x.getSize(p)[s]>=.045||p.y<=.3))continue;const t=f.map(x=>(x.getCenter(p),new a.Vector4(p.x,p.y,p.z,(x.max.y-x.min.y)/2))),o=new a.Box3().setFromObject(z).getCenter(p);if(o.sub(m).setY(0),o[s]=0,o.length()>.07)return{strips:t,facing:o.normalize()}}}function T(a,z,h){const d=h.openings.filter(e=>!e.excludedReason&&e.kind==="window"&&e.heightM>0&&e.segment),y=new Map,i=new Map,n=new Map,w=new Map,m=new a.Vector3,s=new Set,f=new Map,p=new Set;return z.traverseVisible(e=>{if(e.userData.type==="washer"&&s.add(e.userData.roomId),e.userData.id?.startsWith("wet-")&&e.children.length){for(const t of K(a,e))p.add(t);for(const t of e.children){if(!t.isMesh||!t.visible||!(t.material.emissive?.r>.3))continue;const o=new a.Box3().setFromObject(t),{x,y:M,z:l}=o.getSize(new a.Vector3),r=o.getCenter(new a.Vector3);if(r.y<.12||r.y>.5||M>.035||Math.min(x,l)>.05||Math.max(x,l)<.3)continue;const u=h.rooms.find(j=>j.editorMaterial==="antislip"&&J([r.x,r.z],j.polygon));u&&(f.has(u.id)||f.set(u.id,[]),f.get(u.id).push(new a.Vector4(r.x,r.y,r.z,x>l?x/2:-l/2)))}}}),z.traverseVisible(e=>{e.userData.type==="washer"&&I(a,e,w);const t=e.material;if(!e.isMesh||!t?.isMeshStandardMaterial||t.emissive.r)return;const o=e.userData.id||e.parent?.userData.id;o?.startsWith("wet-")&&!t.map&&t.metalness>=.4&&t.roughness<.4&&U(a,e.geometry);const x=e.parent?.userData.type==="washer",M=x&&!t.transparent&&t.roughness<.35&&t.metalness>.15&&t.metalness<.4&&t.color.g<.05,l=p.has(e);l&&(e.material=t.clone(),e.material.roughness=.14,e.material.userData.glazedCeramic=!0);const r=e.userData.kind?e.userData:e.parent?.userData;if((r?.kind==="\u6D3B\u52A8\u95E8\u6247"||r?.activeSlider)&&(!t.transparent||t.opacity>=.35&&t.roughness>.3)){const c=e.geometry;c.boundingBox||c.computeBoundingBox();const g=c.boundingBox,S=g.getSize(new a.Vector3),v=S.x>S.z?"x":"z",C=v==="x"?"z":"x";if(S.y>1.2&&S[v]>.4&&S[C]<.08){const V=e.material=t.clone();if(V.onBeforeCompile=t.onBeforeCompile,V.customProgramCacheKey=t.customProgramCacheKey,V.userData.lightSpan=[v==="x"?1:0,v==="z"?1:0,g.min[v]+.045,g.max[v]-.045],t.transparent&&r.activeSlider){e.receiveShadow=!0,V.userData.diffuser=!0;const W=c.attributes.normal,L=c.attributes.position;let N=0;for(let P=0;W&&P<W.count&&N!==3;P++){const A=C==="z"?W.getZ(P):W.getX(P),F=C==="z"?L.getZ(P):L.getX(P);A>.99&&Math.abs(g.max[C]-F)<5e-4&&(N|=1),A<-.99&&Math.abs(g.min[C]-F)<5e-4&&(N|=2)}N===3&&S[C]>.001&&t.side===a.DoubleSide&&(V.side=a.FrontSide,V.opacity=1-(1-t.opacity)**1.55)}return}}if(t.transparent&&!x){o?.startsWith("wet-")&&!t.map&&O(a,e);return}const u=o?.startsWith("arch-laundry"),j=r?.kind==="\u5730\u9762"&&(t.name==="wet-tile"||s.has(o)&&t.name==="apricot-porcelain-800"),D=j||(u?["oak-veneer","ivory-stone","chalk-plaster"].includes(t.name):o?.startsWith("wet-")&&["v6-honed-travertine","ivory-stone","oak-veneer"].includes(t.name)),E=(x||o?.startsWith("wet-")||o?.startsWith("social-"))&&!t.map&&t.roughness<=.38&&(t.metalness>=.4||t.color.g>.75||x&&(t.transparent||t.color.g>.55));if(!D&&!E&&!M)return;e.geometry.boundingBox||e.geometry.computeBoundingBox(),e.geometry.boundingBox.getCenter(m).applyMatrix4(e.matrixWorld);const R=h.rooms.find(c=>j?c.id===o:J([m.x,m.z],c.polygon));if(D&&!u&&t.name==="oak-veneer"&&t.map&&t.color.r<.7&&e.parent?.children.some(c=>c.material?.isMeshStandardMaterial&&!c.material.map&&!c.material.transparent&&c.material.roughness<=.3&&c.material.color.g>.8)){const c=new a.Box3().setFromObject(e);if(c.min.y>.14&&c.max.y<1&&c.max.y-c.min.y>.3){const g=e.material=t.clone();g.onBeforeCompile=t.onBeforeCompile,g.customProgramCacheKey=t.customProgramCacheKey,g.color.lerp(new a.Color(.94,.78,.61),.25);return}}if(D&&!u&&R?.editorMaterial!=="antislip"&&!(j&&s.has(o)))return;const B=R&&d.filter(c=>c.roomIds?.includes(R.id));if(!B?.length)return;const k=[],_=[];if(D&&!j&&!u){const c=e.userData.id?e:e.parent;for(const g of c.children){if(!g.isMesh||!g.visible||!g.material?.transparent||g.material.map)continue;const S=new a.Box3().setFromObject(g),v=S.getSize(new a.Vector3);v.y<1.45||Math.max(v.x,v.z)<.4||Math.min(v.x,v.z)>.085||_.push({centre:S.getCenter(new a.Vector3),alongX:v.x>v.z})}}for(const{segment:[[c,g],[S,v]],sillM:C=0,heightM:V}of B){const W=Math.hypot(S-c,v-g);if(W<.01)continue;let L=0;for(const N of _){if(N.alongX!==Math.abs(S-c)>Math.abs(v-g))continue;const P=Math.abs((N.centre.x-c)*(v-g)-(N.centre.z-g)*(S-c))/W;P>.3&&P<1.8&&(!L||P<L)&&(L=P)}k.push(new a.Vector4((c+S)/2,C+V/2,(g+v)/2,W/2),new a.Vector4((S-c)/W,(v-g)/W,V/2,L))}if(!k.length)return;const b=e.material=l||w.has(t)?e.material:t.clone();if(j)i.set(b,{rects:k,floor:!0,washFloor:s.has(o),plinths:f.get(o)});else if(D||o?.startsWith("wet-")&&R.editorMaterial==="antislip"){const c=e.userData.id?e:e.parent;n.has(c)||n.set(c,G(a,c,u));const g=n.get(c);(D||g)&&i.set(b,{rects:D?k:null,...g})}if(D){!u&&t.name==="ivory-stone"&&t.color.r-t.color.g>.19&&b.color.lerp(new a.Color(1,.9,.79),.84),b.onBeforeCompile=t.onBeforeCompile,b.customProgramCacheKey=t.customProgramCacheKey;return}if(!x&&b.metalness>=.4){const{r:c,g,b:S}=b.color,v=Math.max(c,g,S)-Math.min(c,g,S)<.055;b.name==="#937652"&&o.startsWith("wet-")?b.color.setRGB(.69,.48,.26):!v&&i.get(b)?.facing?(b.color.lerp(new a.Color(.74,.49,.26),.68),b.roughness=Math.max(.29,b.roughness),b.metalness=.58):(v&&b.color.lerp(new a.Color(.56,.54,.51),.62),b.metalness=Math.min(.86,b.metalness*(v?1.36:1.58)),b.roughness=Math.max(v?.33:.16,b.roughness*.72))}x&&b.transparent&&(b.userData.spunLens=!0),M&&(b.roughness=.18,b.color.multiplyScalar(1.42)),y.set(b,k)}),H(a,z),{glazing:y,panels:i,drums:w}}const ee=`
  #ifdef JD_PANEL_WINDOWS
    float aperture = 0., reveal = 0., baySky = 0.;
    for (int i = 0; i < JD_PANEL_WINDOWS; i += 2) {
      vec4 pane = jdPanes[i], axis = jdPanes[i+1];
      vec3 d = pane.xyz - jdWorld;
      float area = 4. * pane.w * axis.z;
      float r2 = max(.01, dot(d,d));
      float facing = abs(dot(d.xz, vec2(axis.y, -axis.x)));
      float solid = area * facing * max(0.,dot(d,jdBaseNormal)) / (r2 * (r2 + area));
      aperture += solid;
      // The bright upper opening washes the lining facing it. Keep the
      // finite sill and jambs, widening the penumbra with distance. This is
      // a diffuse return only, never a second directional shadow source.
      if (axis.w > .0 && pane.w < axis.z && facing > .05) {
        float along = dot(axis.xy,d.xz);
        float crossWall = abs(dot(axis.xy,jdBaseNormal.xz));
        float width = .085 + .21*facing;
        vec2 miss = abs(vec2(abs(along) - 1.05*facing, d.y - .89*facing));
        vec2 halfSize = vec2(pane.w,.68*axis.z);
        vec2 falloff = 1. - smoothstep(halfSize-width,halfSize+width,miss);
        float inBay = 1. - smoothstep(.64*axis.w,1.13*axis.w,facing);
        reveal += solid * inBay * crossWall * falloff.x * falloff.y;
        // The tray sees the upper sky even where its normal is almost
        // parallel to the window. Limit this return to the shower side
        // of a real screen, under the jambs of a tall, narrow opening.
        float underPane = 1. - smoothstep(pane.w, pane.w + .55, abs(along));
        baySky += inBay * underPane * area / (r2 + area);
      }
    }
    // Preserve the broad patch of sky on walls beside narrow side windows.
    // The baked field already captures the stronger full-height glazing.
    #ifdef JD_TILE_APERTURE
      // Sky radiance through the actual opening. Cap the gain in already
      // sunlit areas, with existing foot, furniture and wall occlusion intact.
      float skyReturn = min(aperture, .48) * (1. - smoothstep(.9,2.5,jdSky));
      jdSky += min(jdSky * 1.12, 4.2 * skyReturn);
      #ifdef JD_WASH_FLOOR
        // The narrow strip of tile lies beside a full-height opening.
        // Recover its diffuse sky reflection only on upward-facing tile.
        // Taper the extra sky return near the open end of the run.
        // The contact map still anchors the appliance and skirting.
        float windowFill = smoothstep(.04,.36,aperture);
        jdSky += smoothstep(.85,.99,jdBaseNormal.y)
          * (min(.55*jdSky,1.65*aperture) + windowFill*min(.45*jdSky, .85));
      #endif
    #else
      float sideWash = min(aperture, .55) * (1. - smoothstep(.8, 1.6, jdSky));
      jdSky *= 1. + 1.65 * min(aperture, .48) * (1. - smoothstep(.9, 2.6, jdSky)) + 1.6 * sideWash;
      // Shower trays can be part of a stone batch that includes shelving
      // and wall linings. Only treat horizontal faces at the finished floor.
      float tray = (1. - smoothstep(.04,.09,jdWorld.y)) * smoothstep(.8,.98,jdBaseNormal.y);
      jdSky += tray * (min(jdSky * 1.75, 7.4 * sideWash)
        + min(.58, 2.8 * baySky) * jdContact * (1. - smoothstep(1.35, 2.3, jdSky)));
      jdSky += min(.82, 3.8*reveal) * jdContact;
      // Return some of that skylight to the bottom of the adjacent lining.
      float lining = (1. - smoothstep(.55,1.65,jdWorld.y)) * (1. - abs(jdBaseNormal.y));
      jdSky += lining * min(.18*jdSky, 1.85*sideWash);
    #endif
  #endif
  #ifdef JD_PLINTHS
    for (int i=0; i<JD_PLINTHS; ++i) {
      vec4 source = jdPlinths[i];
      vec3 delta = source.xyz - jdWorld;
      if (source.w > 0.) delta.x -= clamp(delta.x,-source.w,source.w);
      else delta.z -= clamp(delta.z,source.w,-source.w);
      float h2 = max(.01,delta.y*delta.y);
      float falloff = h2 / (h2 + dot(delta.xz,delta.xz));
      // Use a compact pool under the strip. Beyond the cabinet front
      // the indirect field already contains the warm floor bounce.
      jdFocused += 1.45 * falloff * falloff * falloff * smoothstep(.8,.99,jdBaseNormal.y)
        * smoothstep(0.,.09,delta.y);
    }
  #endif
  #ifdef JD_PANEL_STRIPS
    float stripDiffuse = 0., stripSpecular = 0.;
    for (int i = 0; i < JD_PANEL_STRIPS; ++i) {
      vec4 strip = jdPanelStrips[i];
      vec3 v = strip.xyz - jdWorld;
      #if JD_PANEL_STRIPS == 2
        float front = -dot(v, jdMirrorFacing);
        if (front <= 0.) continue;
        v.y -= clamp(v.y, -strip.w, strip.w);
      #else
        if (strip.w > 0.) v.x -= clamp(v.x, -strip.w, strip.w);
        else v.z -= clamp(v.z, strip.w, -strip.w);
      #endif
      float distance2 = dot(v,v);
      float incidence = max(0., dot(v,jdBaseNormal)) * inversesqrt(.005 + distance2);
      #if JD_PANEL_STRIPS == 1
        // A voxel retains just the dominant light direction. When the
        // ceiling wins, recover the finite strip's own near-field wash
        // on the backing. Don't count it twice if the probe resolved it.
        float drop = smoothstep(.0, .04, v.y) * (1. - smoothstep(.12, .57, v.y));
        float reach = 1. - smoothstep(.10, .44, distance2);
        float side = strip.w > 0. ? abs(jdBaseNormal.z) : abs(jdBaseNormal.x);
        float stripKey = .30 * incidence * side * drop * reach / (.055 + distance2);
        jdFocused = max(jdFocused, stripKey);
      #else
        // A vertical diffuser spans many voxels but its width is smaller
        // than a probe. Resolve its near field even when the strongest key
        // is the downlight and the mirror's direction has been lost.
        float facingLight = front * inversesqrt(.005 + distance2);
        float nearField = (1. - smoothstep(.14, .86, distance2)) * facingLight;
        stripDiffuse += .12 * incidence * nearField / (.11 + distance2);
        #ifdef JD_PANES
          // Closest point of the reflected ray to the finite luminous strip.
          // This highlight travels along curved glaze and brushed hardware.
          vec3 toLight = strip.xyz - jdWorld;
          float alongRay = dot(toLight.xz, reflectedRay.xz) / max(.0001, dot(reflectedRay.xz, reflectedRay.xz));
          vec3 miss = toLight - reflectedRay * max(0., alongRay);
          miss.y -= clamp(miss.y, -strip.w, strip.w);
          float spread = .012 + paneBlur * max(.1, alongRay);
          float lobe = spread * spread / (spread * spread + dot(miss,miss));
          stripSpecular += nearField * lobe * lobe * (.17 / spread);
        #endif
      #endif
    }
  #endif
`,te=`
  #ifdef JD_PANES
    vec3 reflectedRay = reflect(-normalize(vViewPosition), normal) * mat3(viewMatrix);
    // A single pixel can span both sides of a highlight on curved brass
    // or the rim of a basin. Integrate its angular footprint before the
    // per-pane branches. Planar reflections keep their authored sharpness.
    float raySpan = min(.22, .46 * length(fwidth(reflectedRay)));
    float paneBlur = max(material.roughness * material.roughness, raySpan);
    float light = 0.;
    for (int i = 0; i < JD_PANES; i += 2) {
      vec4 pane = jdPanes[i], axis = jdPanes[i+1];
      vec2 facing = vec2(axis.y, -axis.x);
      float cosine = dot(facing, reflectedRay.xz);
      if (abs(cosine) < .01) continue;
      float t = dot(pane.xz - jdWorld.xz, facing) / cosine;
      if (t <= 0.) continue;
      vec3 offset = jdWorld + reflectedRay * t - pane.xyz;
      vec2 halfSize = vec2(pane.w, axis.z);
      float spread = max(.015, t * paneBlur * 1.8);
      vec2 p = abs(vec2(dot(axis.xy, offset.xz), offset.y));
      vec2 aperture = (1. - smoothstep(halfSize - spread, halfSize + spread, p))
                    * min(vec2(1.), halfSize / spread);
      light += aperture.x * aperture.y;
    }
    #ifdef JD_INNER_STEEL
      // The near side of the casing masks most of the room. Account for
      // the aperture in drumLight after the field lookup.
    #elif defined(JD_SPUN_LENS) || defined(JD_GLAZE)
      float grazingPane = pow(1. - clamp(dot(normal,normalize(vViewPosition)),0.,1.), 5.);
      vec3 paneReflectance = mix(material.specularColor, vec3(1.), .58*grazingPane);
      #ifdef JD_SPUN_LENS
        // The dark enamel surround already occludes the drum. Let light
        // return at the glass surface before it is absorbed by the tint.
        diffuseColor.a = .27 + .47 * grazingPane;
        reflectedLight.indirectSpecular += 8. * light * jdDaylight * paneReflectance;
      #else
        reflectedLight.indirectSpecular += 4.6 * light * jdDaylight * paneReflectance;
      #endif
    #else
      reflectedLight.indirectSpecular += 2.35 * light * jdDaylight * material.specularColor;
    #endif
  #endif
`;function Z(a,z,h){const{width:d,height:y}=z.canvas,i=new Uint8ClampedArray(4*d*y),{a:n,d:w,e:m,f:s}=z.getTransform(),f=new a.Vector3,p=new a.Vector3,e=new a.Vector3,t=h.clone().normalize(),o=(l,r,u)=>l.x+(r.x-l.x)*(u-l.z)/(r.z-l.z);function x(l,r,u,j){e.crossVectors(f.subVectors(r,l),p.subVectors(u,l)).normalize();const D=Math.abs(e.dot(t)),E=Math.pow(1-j,1/Math.max(.26,D));for(const B of[l,r,u])B.x=2*((B.x-h.x*B.y)*n+m),B.z=2*((B.z-h.z*B.y)*w+s);l.z>r.z&&([l,r]=[r,l]),r.z>u.z&&([r,u]=[u,r]),l.z>r.z&&([l,r]=[r,l]);const R=Math.min(2*y,Math.ceil(u.z-.5));for(let B=Math.max(0,Math.ceil(l.z-.5));B<R;B++){const k=B+.5,_=o(l,u,k),b=k<r.z?o(l,r,k):o(r,u,k),c=Math.min(2*d,Math.ceil(Math.max(_,b)-.5));for(let g=Math.max(0,Math.ceil(Math.min(_,b)-.5));g<c;g++){const S=B*2*d+g;i[S]=255-(255-i[S])*E}}}function M(){const l=z.createImageData(d,y);for(let r=0;r<y;r++)for(let u=0;u<d;u++){const j=4*r*d+2*u,D=j+2*d;l.data[4*(r*d+u)+3]=.25*(i[j]+i[j+1]+i[D]+i[D+1])}z.putImageData(l,0,0)}return{add:x,paint:M}}function ae(a,z,h,d){const y=document.createElement("canvas"),i=Math.min(1024/Math.max(h.width,h.depth),h.step/.01);y.width=Math.ceil(h.width*i),y.height=Math.ceil(h.depth*i);const n=y.getContext("2d"),w=i/h.step,m=new a.Vector3,s=new a.Vector3,f=new a.Vector3;let p=1/0;n.setTransform(y.width/(h.width*h.step),0,0,y.height/(h.depth*h.step),0,0),n.translate(-h.x,-h.z);const e=d&&Z(a,n,d);if(n.fillStyle="white",n.beginPath(),z.updateMatrixWorld(!0),z.traverseVisible(o=>{if(!o.isMesh)return;const x=o.userData.id?o.userData:o.parent?.userData;if(d){if(x?.id!=="arch-shades"||!o.material.transparent)return}else if(!o.material.emissive?.r||!["arch-public-cove","arch-ceilings"].includes(x?.id))return;const{index:M,attributes:{position:l}}=o.geometry,r=(u,j)=>u.fromBufferAttribute(l,M?M.getX(j):j).applyMatrix4(o.matrixWorld);for(let u=0;u<(M?.count??l.count);u+=3){if(r(m,u),r(s,u+1),r(f,u+2),e){e.add(m,s,f,o.material.opacity),p=0;continue}(s.x-m.x)*(f.z-m.z)<=(s.z-m.z)*(f.x-m.x)||(p=Math.min(p,m.y,s.y,f.y),n.moveTo(m.x,m.z),n.lineTo(s.x,s.z),n.lineTo(f.x,f.z),n.closePath())}}),!Number.isFinite(p))return null;e?e.paint():n.fill();const t=new a.CanvasTexture(y);return t.flipY=!1,{map:t,level:p,lod:Math.log2(.075*w)}}export{Q as bedsideLight,T as fixtureWindows,Y as headboardLights,ee as panelLight,ae as projectLightMask,te as windowSpecular};
