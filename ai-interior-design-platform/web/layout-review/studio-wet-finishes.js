function S(s){const f=s.index?.array,{position:m,normal:h}=s.attributes;if(!f||!h||m.count>12e3||s.morphAttributes.position)return[];const i=Uint32Array.from({length:m.count},(o,d)=>d);function t(o){for(;i[o]!==o;)o=i[o]=i[i[o]];return o}for(let o=0;o<f.length;o+=3){const d=t(f[o]);i[t(f[o+1])]=i[t(f[o+2])]=d}const e=new Map;for(let o=0;o<m.count;o++){const d=t(o);e.has(d)||e.set(d,[]),e.get(d).push(o)}return e.values()}function C(s,f){const{position:m,normal:h}=f.attributes,i=t=>new s.Vector3().fromBufferAttribute(m,t);for(const t of S(f)){if(t.length<128||t.length>384||t.length%8)continue;const e=[],o=[];for(let n=0;n<t.length;n+=8){const g=t.slice(n,n+8).map(i),l=g.reduce((p,r)=>p.add(r),new s.Vector3).multiplyScalar(1/8);e.push(l);for(const p of g)o.push(p.distanceTo(l))}const d=o[0];if(d<.005||d>.011||o.some(n=>Math.abs(d-n)>1e-4))continue;const y=Math.min(...e.map(n=>n.y));if(y<.18||Math.min(e[0].y,e.at(-1).y)<y+.25||e.some((n,g)=>g&&n.distanceTo(e[g-1])>.1))continue;const c=new s.CatmullRomCurve3(e),u=[0];for(let n=1;n<e.length;n++){const g=(n-1)/(e.length-1),l=n/(e.length-1),p=c.getTangent(g).angleTo(c.getTangent(l));u.push(u[n-1]+.1+p)}for(let n=1,g=1;n<e.length-1;n++){const l=u.at(-1)*n/(e.length-1);for(;u[g]<l;)g++;const p=(g-1+(l-u[g-1])/(u[g]-u[g-1]))/(e.length-1),r=c.getTangent(p),x=c.getPoint(p),w=new s.Quaternion().setFromUnitVectors(c.getTangent(n/(e.length-1)),r),a=i(t[8*n]).sub(e[n]).applyQuaternion(w).projectOnPlane(r).normalize(),b=new s.Vector3().crossVectors(r,a);b.dot(i(t[8*n+1]).sub(e[n]).applyQuaternion(w))<0&&b.negate();for(let z=0;z<8;z++){const M=z*Math.PI/4,v=t[8*n+z],j=a.clone().multiplyScalar(Math.cos(M)).addScaledVector(b,Math.sin(M));h.setXYZ(v,j.x,j.y,j.z),j.multiplyScalar(d).add(x),m.setXYZ(v,j.x,j.y,j.z)}}m.needsUpdate=h.needsUpdate=!0,f.computeBoundingBox(),f.computeBoundingSphere()}}function B(s,f,m){const h=m.filter(({size:r,box:x})=>x.min.y<.2&&r.y>.58&&r.y<.9&&Math.min(r.x,r.z)>.08&&Math.min(r.x,r.z)<.22&&Math.max(r.x,r.z)>.26&&Math.max(r.x,r.z)<.46);if(h.length!==1)return;const[i]=h,t=i.size.x>i.size.z?"z":"x",e=t==="z"?"x":"z",o=m.filter(({seat:r,mesh:x,c:w,size:a})=>r&&x.matrix.equals(i.mesh.matrix)&&a[t]>a[e]&&Math.abs(w[e]-i.c[e])<.01);if(o.length!==2||Math.abs(o[0].c[t]-o[1].c[t])>.01)return;const d=Math.sign(o[0].c[t]-i.c[t]),y=i.c[t]+d*i.size[t]/2,c=r=>d*(r[t]-y),u=Math.max(...o.map(({size:r,c:x})=>r[t]/2-c(x)));if(u<.001||u>.055)return;const n=new s.Vector3,g=Math.min(...o.map(r=>r.box.min.y)),l=Math.max(...o.map(r=>r.box.max.y)),p=(r,x,w)=>{n[t]+=d*w,r.setXYZ(x,n.x,n.y,n.z)};for(const{mesh:r,ids:x}of o){const{position:w,color:a}=r.geometry.attributes;for(const b of x){const z=c(n.fromBufferAttribute(w,b)),M=Math.max(0,.013-z);if(M&&(p(w,b,.83*M),a?.normalized&&a.itemSize===3&&a.getX(b)===a.getY(b)&&a.getX(b)===a.getZ(b))){const v=Math.max(a.getX(b),.56);a.setXYZ(b,v,v,v),a.needsUpdate=!0}}}for(const r of f.children){if(!r.isMesh||!(r.material?.metalness>.35)||!r.matrix.equals(i.mesh.matrix))continue;const x=r.geometry.attributes.position,w=[],a=new s.Box3;for(const M of S(r.geometry))if(M.every(v=>(n.fromBufferAttribute(x,v),n.y>=g&&n.y<=l&&Math.abs(c(n))<=.03&&Math.abs(n[e]-i.c[e])<=.15)))for(const v of M)w.push(v),a.expandByPoint(n.fromBufferAttribute(x,v));const b=a.getSize(new s.Vector3);if(w.length<24||Math.abs(a.getCenter(n)[e]-i.c[e])>.002||b[t]>.03||b[e]<.15||b.y>.03)continue;const z=.012-c(a.getCenter(n));if(!(z<=0)){for(const M of w)n.fromBufferAttribute(x,M),p(x,M,z);x.needsUpdate=!0,r.geometry.computeBoundingBox(),r.geometry.computeBoundingSphere()}}}function D(s,f){const m=[],h=new s.Vector3,i=new Map;for(const t of f.children){const e=t.material;if(!t.isMesh||!t.visible||!t.geometry.attributes.normal||!e?.isMeshStandardMaterial||e.emissive.r||e.transparent||e.map||e.metalness>=.1||e.roughness>.26||e.color.g<=.58)continue;const o=t.geometry.attributes.position;for(const d of S(t.geometry)){if(d.length<80)continue;const y=new s.Box3;for(const g of d)y.expandByPoint(h.fromBufferAttribute(o,g));const c=y.getSize(new s.Vector3),u=y.getCenter(new s.Vector3),n=y.min.y>.34&&y.max.y<.5&&c.y<.05&&Math.max(c.x,c.z)>.42&&Math.max(c.x,c.z)<.56&&Math.min(c.x,c.z)>.31&&Math.min(c.x,c.z)<.4;m.push({mesh:t,ids:d,box:y,size:c,c:u,seat:n})}}for(const t of new Set(m.map(e=>e.mesh))){const e=V(s,t,m.filter(o=>o.mesh===t));e.length&&i.set(t,e)}B(s,f,m.filter(t=>!t.seat||t.turned));for(const[t,e]of i){const o=t.geometry,{position:d,normal:y}=o.attributes;o.deleteAttribute("normal"),o.computeVertexNormals();for(const c of e)y.copyAt(c,o.attributes.normal,c);o.setAttribute("normal",y),d.needsUpdate=y.needsUpdate=!0,o.computeBoundingBox(),o.computeBoundingSphere()}return i.keys()}function V(s,f,m){const h=f.geometry,{position:i,normal:t}=h.attributes,e=[];for(const o of m){const{ids:d,box:y,size:c,c:u,seat:n}=o,g=Math.max(c.x,c.z),l=Math.min(c.x,c.z),p=y.min.y>.65&&y.max.y<1.12&&c.y>.09&&c.y<.18&&g>.4&&g<.64&&l>.26&&l<.41;if(!p&&!n)continue;const r=a=>Math.hypot((i.getX(a)-u.x)/c.x,(i.getZ(a)-u.z)/c.z)*2,x=d.filter(a=>y.max.y-i.getY(a)<1e-4),w=x.reduce((a,b)=>Math.min(a,r(b)),1);if(!(d.some(a=>r(a)>1.012)||p&&(x.length<48||w<.85||w>.94))&&!(p&&x.some(a=>r(a)>w+.005&&r(a)<.98))){o.turned=!0;for(const a of d)e.push(a);for(const a of d){const b=(i.getY(a)-y.min.y)/c.y,z=r(a);let M;p?M=t.getX(a)*(i.getX(a)-u.x)+t.getZ(a)*(i.getZ(a)-u.z)<0?1+Math.min(.049,(.965-w)/w)*s.MathUtils.smoothstep(b,.34,.96):1:M=c.y<.025?.975:1-.019*(1-s.MathUtils.smoothstep(b,0,.42)),!(M===1||z<.1)&&(i.setX(a,u.x+(i.getX(a)-u.x)*M),i.setZ(a,u.z+(i.getZ(a)-u.z)*M))}}}return e}function F(s,f,m){const h=f.children.find(l=>l.isMesh&&l.material?.transparent&&l.material.roughness<.2&&l.geometry.attributes.normal?.count>=48);if(!h)return;const i=new s.Box3().setFromObject(h),t=i.getCenter(new s.Vector3),e=i.max.y-i.min.y,o=t.clone().sub(new s.Box3().setFromObject(f).getCenter(new s.Vector3)).setY(0);if(e<.22||e>.55||o.length()<.16)return;o.normalize();const d=new s.Vector3,y=new s.Vector3,c=h.geometry.attributes.normal;for(let l=0;l<c.count;l++)d.add(y.fromBufferAttribute(c,l));if(d.transformDirection(h.matrixWorld),Math.abs(d.dot(o))<.94)return;const u=h.material=h.material.clone();u.side=d.dot(o)<0?s.BackSide:s.FrontSide,u.opacity=.37,u.depthWrite=!1;const n=f.children.filter(l=>l.isMesh&&l.material?.isMeshStandardMaterial&&l.material.metalness>=.4&&!l.material.map&&!l.material.transparent),g=n.find(l=>{const p=new s.Box3().setFromObject(l),r=p.getCenter(y).sub(t),x=-r.dot(o);return Math.abs(p.max.y-p.min.y-e)<=e*.08&&x>.08&&x<.34&&r.addScaledVector(o,x).length()<=.015});if(g)for(const l of n){const p=l.material=l.material.clone();l===g&&(p.color.lerp(new s.Color(.6,.55,.49),.56),p.roughness=.235,p.metalness=.85),m.set(p,{centre:t,front:o,radius:e/2,body:l===g})}}const A=`
  #ifdef JD_WASHER_DRUM
    vec3 delta = jdWorld - jdDoor.xyz;
    vec2 radial = vec2(dot(delta.xz, vec2(jdFront.z, -jdFront.x)), delta.y);
    float radius = length(radial);
    float depth = max(0., -dot(delta, jdFront));
    float area = jdDoor.w * jdDoor.w;
    float viewFactor = area / (area + dot(delta,delta));
    float cosine = max(.0, dot(jdBaseNormal, -delta) * inversesqrt(dot(delta,delta) + .001));
    vec3 probe = (jdDoor.xyz + .085 * jdFront - jdFieldOrigin) * jdFieldScale;
    vec4 incident = texture(jdAmbientField, probe);
    vec2 energy = incident.rg / max(.1, incident.a);
    vec3 bounce = jdDaylight * vec3(1., .95, .88) * (3.6 * energy.x * energy.x)
        + jdWarm * vec3(1., .69, .46) * (2. * energy.y * energy.y);
    float inside = smoothstep(.025,.078,depth) * (1. - smoothstep(1.,1.1,radius / jdDoor.w));
    // Project each stamped facet's reflection onto the round glazed opening.
    // Its metal highlights track the eye, including oblique and mirror views.
    vec3 ray = reflect(-normalize(vViewPosition), normal) * mat3(viewMatrix);
    float facing = dot(ray, jdFront);
    float travel = depth / max(.001, facing);
    float edge = length(delta + travel * ray) - jdDoor.w;
    float blur = .015 + 2. * travel * material.roughness * material.roughness;
    float reflected = smoothstep(.05, .55, facing) * (1. - smoothstep(-blur,blur,edge));
    // The drum sees one bright side of the aperture and the darker rubber
    // gasket. Resolve the lip in reflection instead of a flat silver disc.
    vec3 aperturePoint = delta + travel * ray;
    float lipDistance = abs(edge + .014);
    float catchLight = exp(-lipDistance / (.006 + .22 * blur)) * smoothstep(.08,.45,facing);
    float up = clamp(aperturePoint.y / jdDoor.w, -1., 1.);
    float response = viewFactor * (.32 + .45 * cosine) + reflected * (.63 + .42 * up) + 1.25 * catchLight;
    #ifdef JD_INNER_STEEL
      // Reflect the actual glazing through the opening in the cabinet.
      reflectedLight.indirectSpecular += 2.1 * reflected * light * jdDaylight * material.specularColor;
    #endif
    reflectedLight.indirectSpecular += inside * jdIndirect * material.specularColor * bounce *
        (RECIPROCAL_PI * response);

    // Use a whole number of repeats at the seam. Suppress both the stamp
    // and its lip once a pitch becomes smaller than two screen pixels.
    float pitch = 6.2831853 * jdDoor.w / 72.;
    vec2 uv = vec2(atan(radial.y, radial.x + .000001) * (72. / 6.2831853), depth / pitch);
    float scale = max(fwidth(uv.x), fwidth(uv.y));
    uv.x += .5 * mod(floor(uv.y), 2.);
    vec2 cell = fract(uv) - .5;
    float side = inside * smoothstep(.93, .99, radius / jdDoor.w) * (1. - smoothstep(.23,.55,scale));
    float hole = 1. - smoothstep(.10, .23, length(cell));
    float lip = 1. - smoothstep(.14, .28, length(cell - vec2(.0,.07)));
    float relief = 1. + side * (.38 * lip - 1.04 * hole);
    reflectedLight.indirectSpecular *= relief;
    reflectedLight.indirectDiffuse *= relief;
  #endif
`;function P(s,f){const m=new s.Box3().setFromObject(f).getSize(new s.Vector3);if(m.y<1.45||Math.max(m.x,m.z)<.4||Math.min(m.x,m.z)>.085)return;const h=f.material=f.material.clone(),i=h.opacity<.25;if(h.roughness=i?.105:.22,h.color.lerp(new s.Color(.49,.64,.59),i?.8:.48),!i){h.opacity*=.69;return}h.customProgramCacheKey=()=>"shower-sheet",h.onBeforeCompile=t=>{t.fragmentShader=t.fragmentShader.replace("#include <opaque_fragment>",`
      float cosEye = abs(dot(normalize(vViewPosition), nonPerturbedNormal));
      float glancing = pow(1. - clamp(cosEye,0.,1.), 5.);
      diffuseColor.a = .023 + .36 * glancing;
      #include <opaque_fragment>
    `)}}export{A as drumLight,D as finishSanitary,P as finishShowerGlass,F as finishWasher,C as smoothHose};
