import{createLightZones as ne}from"./studio-light-controls.js?v=17d9467ca3cf0522";import{fixtureWindows as re,windowSpecular as ae,panelLight as oe,projectLightMask as H,headboardLights as de,bedsideLight as le}from"./studio-fixture-light.js?v=17d9467ca3cf0522";import{drumLight as se}from"./studio-wet-finishes.js?v=17d9467ca3cf0522";function fe(i){const d="#if defined( SHADOWMAP_TYPE_PCF )",c=i.indexOf(d,i.indexOf("float getShadow(")),s=i.indexOf("#elif defined( SHADOWMAP_TYPE_PCF_SOFT )",c);return c<0||s<0?i:i.slice(0,c)+d+`
      vec2 p = shadowCoord.xy;
      vec2 pixel = vec2(1.0) / shadowMapSize;
      float distanceSum = 0., blockers = 0.;
      for (int i = 0; i < 9; i++) {
        vec2 off = vec2(float(i % 3) - 1., float(i / 3) - 1.);
        float depth = unpackRGBAToDepth(texture2D(shadowMap, p + off * pixel * 4.));
        float gap = shadowCoord.z - depth;
        float weight = smoothstep(.00012, .0007, gap);
        distanceSum += weight * gap;
        blockers += weight;
      }
      // Keep narrow window posts legible at the far edge of the rug.
      // Filter width still grows with the measured blocker separation.
      float separation = 45.6 * distanceSum / max(1., blockers);
      float penumbra = separation * mix(.0065,.011,smoothstep(4.,6.,separation)) / 18.;
      float spread = clamp(penumbra, pixel.x * 1.4, pixel.x * 18.);
      // Keep the entire disk fixed in the sun's coordinate system. Rotating
      // all taps at each texel boundary produces crawling edge noise.
      vec2 spin = vec2(.8, .6);
      shadow = 0.;
      for (int i = 0; i < 20; i++) {
        vec2 tap = p + spread * spin * sqrt((float(i)+.5)/20.);
        shadow += texture2DCompare(shadowMap, tap, shadowCoord.z);
        spin = mat2(-.73737, .67549, -.67549, -.73737) * spin;
      }
      shadow *= .05;
    `+i.slice(s)}const ce=`
uniform highp sampler3D jdAmbientField;
uniform highp sampler3D jdKeyField;
uniform vec3 jdFieldOrigin;
uniform vec3 jdFieldScale;
uniform float jdIndirect;
uniform float jdAccent;
uniform float jdOcclusion;
uniform sampler2D jdLightZones;
uniform bool jdSwitched;
uniform bool jdEmitter;
uniform vec3 jdDaylight;
#ifdef JD_LEAF
  varying vec2 jdAcross;
  varying vec2 jdClearance;
#endif
`,me=`
// Offset along the unperturbed surface normal so texture relief cannot move the
// sample through a thin partition. vViewPosition includes the node transforms.
{
  vec3 jdWorld = cameraPosition - vViewPosition * mat3(viewMatrix);
  #ifdef JD_SHEER
    vec2 veilUV = (jdWorld.xz - jdWorld.y * jdSunSlope - jdFieldOrigin.xz) * jdFieldScale.xz;
    vec2 span = fwidth(veilUV)*vec2(textureSize(jdVeil,0));
    float lod = clamp(log2(max(1.,max(span.x,span.y))), .75, 4.);
    float transmitted = 1. - textureLod(jdVeil, veilUV, lod).a;
    if (any(lessThan(veilUV,vec2(0.))) || any(greaterThan(veilUV,vec2(1.)))) transmitted = 1.;
    reflectedLight.directDiffuse *= transmitted;
    reflectedLight.directSpecular *= transmitted;
  #endif
  vec3 jdBaseNormal = normalize(nonPerturbedNormal * mat3(viewMatrix));
  #ifdef JD_PRINT
    // The original relief can extend in front of a replacement print.
    // Sample one cell beyond that envelope, on the room side of the wall.
    // Keep the actual surface position for direct light, AO and reflections.
    float offset = jdMount.w - dot(jdWorld,jdMount.xyz);
    vec3 jdUV = (jdWorld + offset * jdMount.xyz - jdFieldOrigin) * jdFieldScale;
  #else
    vec3 jdUV = (jdWorld + 0.067 * jdBaseNormal - jdFieldOrigin) * jdFieldScale;
  #endif
  vec4 jdAmbient = texture(jdAmbientField, jdUV);
  vec4 jdKey = texture(jdKeyField, jdUV);
  #ifdef JD_SEAT_AIR
    // The baked placeholder can occlude the new backrest from within.
    // Blend only its inward faces towards the open space above the seat.
    // Keep the sewn mesh's vertex contacts and all direct shadows.
    vec3 intoSeat = jdSeatAir - jdWorld;
    float facingSeat = dot(jdBaseNormal, intoSeat) / max(.01, length(intoSeat));
    float inward = smoothstep(.05,.55,facingSeat) * (1. - smoothstep(.31,.46,intoSeat.y));
    vec3 seatUV = (jdSeatAir - jdFieldOrigin) * jdFieldScale;
    vec4 air = texture(jdAmbientField, seatUV);
    float blocked = 1. - smoothstep(.53,.93,jdAmbient.b);
    float blend = .86 * inward * blocked * smoothstep(.5,.95,air.a);
    jdAmbient = mix(jdAmbient, air, blend);
    jdKey = mix(jdKey, texture(jdKeyField, seatUV), blend);
  #endif
  #ifdef JD_LEAF
    // Alpha is the interpolation weight of the occupied probes. Sample
    // the leaf skin, then its neighbours along the leaf, never behind it.
    if (jdAmbient.a < .64) {
      vec3 skin = (jdWorld - jdFieldOrigin) * jdFieldScale;
      vec4 a = texture(jdAmbientField, skin);
      float w = 1. - smoothstep(.05, .64, jdAmbient.a);
      jdAmbient += w * a;
      jdKey += w * texture(jdKeyField, skin);
      if (jdAmbient.a < .23) {
        vec2 axis = jdAcross * jdFieldScale.xz;
        float stepM = 5. / (jdFieldScale.x * float(textureSize(jdAmbientField, 0).x));
        vec2 distanceM = min(max(jdClearance, vec2(0.)), vec2(stepM));
        vec3 u = jdUV, v = jdUV;
        u.xz -= axis * distanceM.x;
        v.xz += axis * distanceM.y;
        float blend = .5 * (1. - smoothstep(.02, .23, jdAmbient.a));
        jdAmbient += blend * (texture(jdAmbientField, u) + texture(jdAmbientField, v));
        jdKey += blend * (texture(jdKeyField, u) + texture(jdKeyField, v));
      }
    }
    #ifdef JD_FROSTED
      // Etched glass scatters rather than returning a sharp reflection.
      reflectedLight.directDiffuse *= .085;
      reflectedLight.directSpecular *= .34;
      reflectedLight.indirectSpecular *= .58;
    #endif
  #endif
  ${ae}
  #ifdef JD_LEAF
  float jdWeight = smoothstep(.05, .23, jdAmbient.a);
  #else
  float jdWeight = smoothstep(0.05, 0.64, jdAmbient.a);
  #endif
  float jdInv = 1.0 / max(0.05, jdAmbient.a);
  jdAmbient.rgb *= jdInv;
  jdKey *= jdInv;
  float jdContact = 1.0 - jdWeight * clamp(jdOcclusion, 0.0, 1.0) * (1.0 - jdAmbient.b);
  vec3 jdDir = (255.0 * jdKey.rgb - 128.0) / 127.0;
  float jdCos = max(0.0, dot(normal * mat3(viewMatrix), jdDir));
  float jdFocused = jdKey.a * jdKey.a * 9.0 * jdCos;
  float jdSky = jdAmbient.r * jdAmbient.r * 3.6;
  ${oe}
  float jdBounce = jdAmbient.g * jdAmbient.g * 2.0;
  #ifdef JD_FROSTED
    jdSky *= .64;
    jdBounce *= .73;
  #endif
  float jdWarm = 1.0;
  if (jdSwitched) {
    jdWarm = texture(jdLightZones, jdUV.xz).r;
    if (jdEmitter) {
      vec2 emitterUV = (jdWorld.xz - jdFieldOrigin.xz) * jdFieldScale.xz;
      totalEmissiveRadiance *= texture(jdLightZones, emitterUV).g;
    }
  }
  vec3 jdIrradiance = jdIndirect * jdSky * vec3(1.0, 0.96, 0.918) * jdDaylight
    + (jdIndirect * jdBounce + jdAccent * jdFocused) * jdWarm * vec3(1.0, 0.69, 0.456);
  #if defined(JD_PANEL_STRIPS) && JD_PANEL_STRIPS == 2
    vec3 stripColor = jdWarm * jdAccent * vec3(1., .73, .51);
    jdIrradiance += stripColor * stripDiffuse;
    reflectedLight.indirectSpecular += stripColor * material.specularColor * stripSpecular;
  #endif
  reflectedLight.indirectDiffuse += jdWeight * jdIrradiance * material.diffuseColor * RECIPROCAL_PI;
  ${se}
  #ifdef JD_PANES
    // Return the room's diffuse bounce to the broad lobe of brushed metal.
    // The sharper reflection of the actual window is computed separately.
    reflectedLight.indirectSpecular += .42 * jdWeight * jdIrradiance * RECIPROCAL_PI
      * material.specularColor * metalnessFactor * smoothstep(.21, .34, material.roughness);
    #ifdef JD_PANEL_STRIPS
      // Reflect the room's warm walls and brighter ceiling between the
      // narrow mirror strips. This lobe has no contribution from the sun.
      float wallReturn = .46 + .34 * max(0., reflectedRay.y);
      vec3 ambientReturn = jdIndirect * (jdSky * jdDaylight * vec3(1., .94, .84)
        + jdBounce * jdWarm * vec3(1., .74, .53));
      reflectedLight.indirectSpecular += material.specularColor * wallReturn * ambientReturn
        * jdWeight * RECIPROCAL_PI * smoothstep(.26, .55, metalnessFactor);
    #endif
  #endif
  reflectedLight.indirectDiffuse *= jdContact;
  reflectedLight.indirectSpecular *= mix(1.0, jdContact, 0.55);
  ${le}
  #ifdef JD_HEADBOARDS
    for (int i = 0; i < JD_HEADBOARDS; i++) {
      vec4 strip = jdHeadboards[i];
      vec3 offset = jdWorld - strip.xyz;
      if (strip.w > 0.) offset.x -= clamp(offset.x, -strip.w, strip.w);
      else offset.z -= clamp(offset.z, strip.w, -strip.w);
      float spill = exp(-length(offset * vec3(1.7, 1., 1.7)) * 14.);
      reflectedLight.indirectDiffuse += material.diffuseColor * vec3(1.,.54,.24) * spill * jdWarm;
    }
  #endif
  #ifdef USE_COLOR
    // Monochrome vertex colours authored as contact occlusion belong to
    // bounced light. Let direct sunlight reach the rim of a plate or cushion.
    if (jdVertexAO) {
      reflectedLight.indirectDiffuse *= mix(vec3(1.), vColor.rgb, .63);
      reflectedLight.indirectSpecular *= mix(vec3(1.), vColor.rgb, .35);
    }
  #endif
  #ifdef JD_COVE
    float heightDelta = abs(jdWorld.y - jdCoveParams.x);
    if (heightDelta < .16 && jdWarm > 0.) {
      vec2 coveUV = (jdWorld.xz - jdFieldOrigin.xz) * jdFieldScale.xz;
      float nearBand = textureLod(jdCove, coveUV, jdCoveParams.y).a;
      float bounce = textureLod(jdCove, coveUV, jdCoveParams.y + 1.65).a;
      float falloff = 1.0 - smoothstep(.0, .16, heightDelta);
      float light = (nearBand * 1.65 + bounce * .82) * jdWarm * falloff;
      reflectedLight.indirectDiffuse += light * material.diffuseColor * vec3(1., .61, .33);
    }
  #endif
  #ifdef JD_FLOOR_CONTACT
  // Chair feet and bed plinths fall between the coarser irradiance probes.
  if (jdWorld.y < .042 && jdBaseNormal.y > .7) {
    vec2 uv = (jdWorld.xz - jdFloorExtent.xy) / (jdFloorExtent.zw - jdFloorExtent.xy);
    vec2 h = 1.25 / vec2(textureSize(jdFloorShade, 0));
    float shadow = texture(jdFloorShade, uv).r * .40;
    shadow += .15 * (texture(jdFloorShade, uv + h).r + texture(jdFloorShade, uv - h).r
                  + texture(jdFloorShade, uv + vec2(h.x,-h.y)).r + texture(jdFloorShade, uv + vec2(-h.x,h.y)).r);
    reflectedLight.indirectDiffuse *= 1.0 - .62 * shadow;
    reflectedLight.indirectSpecular *= 1.0 - .32 * shadow;
  }
  #endif
  #ifdef JD_BALANCE
    // Correct bounced light in linear space, including the same surfaces
    // seen in glass and on the floor. Keep sunlight and emitters intact.
    vec2 balance = texture(jdLightZones,jdUV.xz).ba * 255.;
    float tint = (balance.y-128.) / 800.;
    vec3 gain = (balance.x/180.) * (vec3(1.) + tint*vec3(.45,-.04,-1.));
    reflectedLight.indirectDiffuse *= gain;
    reflectedLight.indirectSpecular *= mix(vec3(1.),gain,.65);
  #endif
}
`;async function ue(i){if(!(i instanceof ArrayBuffer)){const l=await fetch(i);if(!l.ok)throw Error("\u5149\u573A\u52A0\u8F7D\u5931\u8D25 "+l.status);i=await l.arrayBuffer()}const d=new Uint8Array(i,0,2);if(d[0]===31&&d[1]===139){const l=new Blob([i]).stream().pipeThrough(new DecompressionStream("gzip"));i=await new Response(l).arrayBuffer()}const[c,s,p,v]=new Uint32Array(i,0,4),[S,n,b,x]=new Float32Array(i,16,4),m=4*s*p*v;if(c!==826559554||!(x>0&&m>0)||i.byteLength!==64+2*m)throw Error("\u65E0\u6548\u7684\u5BA4\u5185\u5149\u573A");const u=new Uint8Array(i,32+2*m,32),h=Array.from(u,l=>l.toString(16).padStart(2,"0")).join("");return{source:i,width:s,height:p,depth:v,x:S,y:n,z:b,step:x,bytes:m,sceneHash:h}}async function ge(i,d,c,s,p,v,S){const n=await ue(c);function b(t){const o=new Uint8Array(n.source,t,n.bytes),a=new i.Data3DTexture(o,n.width,n.height,n.depth);return a.format=i.RGBAFormat,a.type=i.UnsignedByteType,a.minFilter=a.magFilter=i.LinearFilter,a.generateMipmaps=!1,a.unpackAlignment=1,a.needsUpdate=!0,a}const x=b(32),m=b(32+n.bytes),u=H(i,d,n),h=v.position.clone().sub(v.target.position),l=h.y>.01&&H(i,d,n,h.divideScalar(h.y)),{glazing:$,panels:Z,drums:G}=re(i,d,s),{strips:y,accents:Y}=de(i,d),C=ne(i,s,n,S),z={value:!1},V={value:new i.Vector3(1,1,1)},J={value:1},M={value:1},W={value:1},q={jdAmbientField:{value:x},jdKeyField:{value:m},jdFieldOrigin:{value:new i.Vector3(n.x,n.y,n.z)},jdFieldScale:{value:new i.Vector3(1/(n.step*n.width),1/(n.step*n.height),1/(n.step*n.depth))},jdIndirect:J,jdAccent:M,jdOcclusion:W,jdLightZones:{value:C.texture},jdSwitched:z,jdDaylight:V},D=new Map,E=new Map,I=new Set;d.traverse(t=>{t.isMesh&&t.material?.name==="seat-twill"&&(t.userData.type??t.parent?.userData.type)==="armchair"&&I.add(t.material);const o=t.geometry?.attributes.color;if(!t.isMesh||!o||E.get(t.material)===!1)return;let a=o.itemSize===3&&o.normalized;for(let f=0;a&&f<o.count;f++)a=o.getX(f)===o.getY(f)&&o.getX(f)===o.getZ(f);E.set(t.material,a)});const X=fe(i.ShaderChunk.shadowmap_pars_fragment),Q=i.ShaderChunk.lights_fragment_begin.replace("( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap","( directLight.visible && receiveShadow && dot(geometryNormal,directLight.direction) > 0. ) ? getShadow( directionalShadowMap");function U(t){if(!t?.isMeshStandardMaterial||D.has(t)||t.transparent&&t.opacity<.35)return;const o=t.onBeforeCompile,a=t.customProgramCacheKey,f=a.call(t),P="#include <lights_fragment_end>",B=p&&["oak-plank","apricot-porcelain-800","wet-tile","woven-cream-rug"].includes(t.name),N=u&&t.name==="chalk-plaster"&&t.roughness>.95,r=Z.get(t),A=r?.rects??$.get(t),j=G.get(t),O=j?.body?"JD_INNER_STEEL":t.userData.spunLens?"JD_SPUN_LENS":t.userData.glazedCeramic?"JD_GLAZE":"",_=t.userData.lightSpan,R=t.userData.seatAir,F=t.map&&t.normalMap&&!t.emissive.r&&(t.userData.loopPile?"147.,99.":I.has(t)?"72.,64.":null),g=t.userData.mountPlane,w=Y.get(t),K=y.length&&["seat-twill","oak-veneer"].includes(t.name),k=function(e,ee){if(o.call(this,e,ee),!!e.fragmentShader.includes(P)){if(Object.assign(e.uniforms,q),e.uniforms.jdVertexAO={value:!!E.get(t)},e.fragmentShader=`uniform bool jdVertexAO;
`+e.fragmentShader.replace("#include <color_fragment>",`if (!jdVertexAO) {
#include <color_fragment>
}`),e.fragmentShader=e.fragmentShader.replace("#include <shadowmap_pars_fragment>",X),t.isMeshStandardMaterial&&!t.isMeshPhysicalMaterial&&(e.fragmentShader=e.fragmentShader.replace("#include <lights_fragment_begin>",Q)),F&&(e.fragmentShader=e.fragmentShader.replace("#include <normal_fragment_maps>",`
        #include <normal_fragment_maps>
        // Keep the yarn nap on close approaches. Once the weave falls below
        // the pixel footprint, converge to the upholstered shape rather than
        // letting the sun pick out a different thread on every step.
        vec2 jdThreadSpan = fwidth(vMapUv) * vec2(${F});
        float jdResolved = 1. - smoothstep(.23, .62, max(jdThreadSpan.x,jdThreadSpan.y));
        normal = normalize(mix(nonPerturbedNormal,normal,.25 + .75 * jdResolved));
        float jdFibre = clamp(dot(normal - nonPerturbedNormal, normalize(vViewPosition)), -.4, .4);
        diffuseColor.rgb *= 1. + .14 * jdResolved * jdFibre;
      `)),g&&(e.uniforms.jdMount={value:new i.Vector4(g.x,g.y,g.z,g.w+n.step)},e.fragmentShader=`#define JD_PRINT
uniform vec4 jdMount;
`+e.fragmentShader),R&&(e.uniforms.jdSeatAir={value:R},e.fragmentShader=`#define JD_SEAT_AIR
uniform vec3 jdSeatAir;
`+e.fragmentShader),_&&(e.uniforms.jdSpan={value:new i.Vector4(..._)},e.vertexShader=`uniform vec4 jdSpan;
          varying vec2 jdAcross;
          varying vec2 jdClearance;
        `+e.vertexShader.replace("#include <begin_vertex>",`
          #include <begin_vertex>
          vec2 axis = (mat3(modelMatrix) * vec3(jdSpan.x, 0., jdSpan.y)).xz;
          jdAcross = normalize(axis);
          float s = dot(position.xz, jdSpan.xy);
          jdClearance = vec2(s - jdSpan.z, jdSpan.w - s) * length(axis);
        `),t.userData.diffuser&&(e.fragmentShader=`#define JD_FROSTED
`+e.fragmentShader)),l&&(e.uniforms.jdVeil={value:l.map},e.uniforms.jdSunSlope={value:new i.Vector2(h.x,h.z)},e.fragmentShader=`#define JD_SHEER
uniform sampler2D jdVeil; uniform vec2 jdSunSlope;
`+e.fragmentShader),A){r?.floor&&(e.fragmentShader=`#define JD_TILE_APERTURE
`+e.fragmentShader),r?.washFloor&&(e.fragmentShader=`#define JD_WASH_FLOOR
`+e.fragmentShader),O&&(e.fragmentShader="#define "+O+`
`+e.fragmentShader),e.uniforms.jdPanes={value:A};const L=r?.rects?"JD_PANEL_WINDOWS":"JD_PANES";e.fragmentShader=`#define ${L} ${A.length}
uniform vec4 jdPanes[${L}];
`+e.fragmentShader}if(r?.plinths&&(e.uniforms.jdPlinths={value:r.plinths},e.fragmentShader="#define JD_PLINTHS "+r.plinths.length+`
uniform vec4 jdPlinths[JD_PLINTHS];
`+e.fragmentShader),r?.strips&&(e.uniforms.jdPanelStrips={value:r.strips},e.fragmentShader=`#define JD_PANEL_STRIPS ${r.strips.length}
uniform vec4 jdPanelStrips[JD_PANEL_STRIPS];
`+e.fragmentShader,r.facing&&(e.uniforms.jdMirrorFacing={value:r.facing},e.fragmentShader=`uniform vec3 jdMirrorFacing;
`+e.fragmentShader)),j){const{x:L,y:te,z:ie}=j.centre;e.uniforms.jdDoor={value:new i.Vector4(L,te,ie,j.radius)},e.uniforms.jdFront={value:j.front},e.fragmentShader=`#define JD_WASHER_DRUM
uniform vec4 jdDoor; uniform vec3 jdFront;
`+e.fragmentShader}K&&(e.uniforms.jdHeadboards={value:y},e.fragmentShader="#define JD_HEADBOARDS "+y.length+`
uniform vec4 jdHeadboards[JD_HEADBOARDS];
`+e.fragmentShader),w&&(e.uniforms.jdBedside={value:w},e.fragmentShader="#define JD_BEDSIDE "+w.length+`
uniform vec4 jdBedside[JD_BEDSIDE];
`+e.fragmentShader),e.uniforms.jdEmitter={value:t.userData.lightSource??(t.emissive.r>=.3&&t.emissive.r>=t.emissive.b)},N&&(e.uniforms.jdCove={value:u.map},e.uniforms.jdCoveParams={value:new i.Vector2(u.level,u.lod)},e.fragmentShader=`#define JD_COVE
uniform sampler2D jdCove; uniform vec2 jdCoveParams;
`+e.fragmentShader),B&&(e.uniforms.jdFloorShade={value:p.texture},e.uniforms.jdFloorExtent={value:new i.Vector4(...p.bounds)},e.fragmentShader=`#define JD_FLOOR_CONTACT
uniform sampler2D jdFloorShade; uniform vec4 jdFloorExtent;
`+e.fragmentShader),e.fragmentShader=(S?`#define JD_BALANCE
`:"")+(_?`#define JD_LEAF
`:"")+ce+e.fragmentShader.replace(P,P+`
`+me)}},T=()=>f+(S?"|bounce":"")+(B?"|jd-field-floor":N?"|jd-field-cove":"|jd-field")+(A?.length||"")+O+(r?.washFloor?"|wash-tile":r?.floor?"|tile":r?.rects?"|panel":"")+(g?"|print":"")+(r?.plinths?"|plinth-"+r.plinths.length:"")+(R?"|seat-air":"")+(_?t.userData.diffuser?"|frosted":"|leaf":"")+(r?.strips?"|strip-"+r.strips.length:"")+(j?"|drum":"")+(K?"|head-"+y.length:"")+(l?"|sheer":"")+(w?"|bedside-"+w.length:"")+(F?"|yarn-"+F:"");t.onBeforeCompile=k,t.customProgramCacheKey=T,t.needsUpdate=!0,D.set(t,()=>{t.onBeforeCompile===k&&(t.onBeforeCompile=o),t.customProgramCacheKey===T&&(t.customProgramCacheKey=a),t.needsUpdate=!0})}return d.traverse(t=>{t.isMesh&&(Array.isArray(t.material)?t.material.forEach(U):U(t.material))}),{sceneHash:n.sceneHash,indirect:J,accent:M,occlusion:W,zones:C,switched:z,daylight:V,dispose(){for(const t of D.values())t();D.clear(),x.dispose(),m.dispose(),C.texture.dispose(),u?.map.dispose(),l?.map.dispose()}}}export{ge as applyBakedLight};
