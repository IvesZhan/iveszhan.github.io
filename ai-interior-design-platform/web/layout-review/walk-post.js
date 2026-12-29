import{HalfFloatType as O,RedFormat as A,WebGLRenderTarget as R,Vector2 as P,Vector4 as F}from"./vendor/three.module.min.js";import{EffectComposer as U}from"./vendor/addons/postprocessing/EffectComposer.js";import{GTAOPass as T}from"./vendor/addons/postprocessing/GTAOPass.js";import{OutputPass as V}from"./vendor/addons/postprocessing/OutputPass.js";import{RenderPass as E}from"./vendor/addons/postprocessing/RenderPass.js";class _ extends T{setSize(r,o){super.setSize(Math.max(1,Math.ceil(r*.6)),Math.max(1,Math.ceil(o*.6)))}_overrideVisibility(){super._overrideVisibility(),this.scene.traverseVisible(r=>{!r.isMesh||!r.userData.excludeWalkOcclusion&&(!r.material.transparent||r.material.depthWrite)||(r.visible=!1,this._visibilityCache.push(r))})}}function I(s,r,o,{cream:u=!1,refined:m=!1,studio:l=!1,occlusionGain:y}={}){if(!s.extensions.has("EXT_color_buffer_float")||window.matchMedia("(pointer: coarse)").matches)return null;const n=s.getContext(),S=Array.from(n.getInternalformatParameter(n.RENDERBUFFER,n.RGBA16F,n.SAMPLES)||[]),b=Math.max(0,...S.filter(e=>e<=4)),x=new R(1,1,{type:O,samples:b});l&&(x.resolveDepthBuffer=!1);const i=new U(s,x);i.setPixelRatio(1);const w=new E(r,o),t=new _(r,o,64,64),d={radius:.35,thickness:.24,distanceFallOff:.83,samples:16,scale:1.16};if(m&&Object.assign(d,{radius:.27,thickness:.16,scale:1.02}),l){Object.assign(d,{radius:.19,thickness:.115/.81,scale:1.02}),t.gtaoMaterial.fragmentShader=t.gtaoMaterial.fragmentShader.replace("vec4 noiseTexel = textureLod(tNoise, noiseUv, 0.0);","vec4 noiseTexel = vec4(.96194,.69134,.5,.74);").replace("const int DIRECTIONS = SAMPLES < 30 ? 3 : 5;","const int DIRECTIONS = 4;").replaceAll("dot(viewDir, normalize(viewDelta))","dot(viewDir,viewDelta) * inversesqrt(max(dot(viewDelta,viewDelta),1e-9))").replaceAll("* mix(1., 2. / float(j + 2), distanceFallOff)","* (1. - smoothstep(.62*thickness,thickness,abs(viewDelta.z))) * mix(1.,2./float(j+2),distanceFallOff)");for(const e of[t.gtaoRenderTarget,t.pdRenderTarget])e.texture.format=A,e.depthBuffer=!1;t.pdMaterial.fragmentShader=t.pdMaterial.fragmentShader.replaceAll("sampleTexel.rgb","sampleTexel.rrr").replaceAll("texel.rgb","texel.rrr").replace("vec4 noiseTexel = textureLod(tNoise, noiseUv, 0.0);","vec4 noiseTexel = vec4(.13);")}t.updateGtaoMaterial(u?d:{radius:.49,thickness:.36,distanceFallOff:.78,samples:12,scale:1}),t.updatePdMaterial(l?{radius:3.6,samples:16,depthPhi:.075}:{radius:u?4:6,samples:12}),t.blendIntensity=y??(u&&!m?1:.9);const a=new V,D=new P;l&&(t.output=T.OUTPUT.Off,t.needsSwap=a.needsSwap=!1,a.uniforms.contactMap={value:t.gtaoMap},a.uniforms.contactView={value:new F(1,1,0,0)},a.uniforms.contactGain={value:t.blendIntensity},a.uniforms.sampleStep={value:D},a.material.fragmentShader=a.material.fragmentShader.replace("uniform sampler2D tDiffuse;",`
        uniform sampler2D tDiffuse;
        uniform sampler2D contactMap;
        uniform vec4 contactView;
        uniform float contactGain;
        uniform vec2 sampleStep;
      `).replace("// tone mapping",`
        vec2 dx = vec2(sampleStep.x,0.);
        vec2 dy = vec2(0.,sampleStep.y);
        vec3 e = texture2D(tDiffuse,vUv + dx).rgb, w = texture2D(tDiffuse,vUv - dx).rgb;
        vec3 n = texture2D(tDiffuse,vUv + dy).rgb, s = texture2D(tDiffuse,vUv - dy).rgb;
        vec3 c = gl_FragColor.rgb;
        // Per-axis weights protect a window frame, grout line or reveal.
        // A continuous edge must not bleed into the facing material.
        vec3 luma = vec3(.213,.715,.072);
        float mid = dot(c,luma);
        vec2 a = vec2(dot(e,luma),dot(n,luma)) - mid;
        vec2 b = vec2(dot(w,luma),dot(s,luma)) - mid;
        vec2 span = max(abs(a),abs(b)) / (.05+mid);
        vec2 weight = .17*(1.-smoothstep(vec2(.10),vec2(.34),span));
        gl_FragColor.rgb += weight.x*(.5*(e+w)-c) + weight.y*(.5*(n+s)-c);
        // Filter the undersampled contact layer separately. This leaves
        // the albedo, specular texture and world-space shadows in focus.
        vec2 t = sampleStep * (.68 / .6);
        vec2 uvAO = vUv * contactView.xy + contactView.zw;
        float ao = .36*texture2D(contactMap,uvAO).r + .16*(
          texture2D(contactMap,uvAO+t).r + texture2D(contactMap,uvAO-t).r +
          texture2D(contactMap,uvAO+vec2(t.x,-t.y)).r + texture2D(contactMap,uvAO+vec2(-t.x,t.y)).r);
        gl_FragColor.rgb *= mix(1.,ao,contactGain);
      `));for(const e of[w,t,a])i.addPass(e);return{async prepare(){const e=s.getRenderTarget();try{s.setRenderTarget(i.readBuffer),await s.compileAsync(r,o)}finally{s.setRenderTarget(e)}},resize(e,v,g){const h=m?2240:1650,c=g??Math.min(1.35,s.getPixelRatio(),h/e),f=Math.max(1,Math.floor(e*c)),p=Math.max(1,Math.floor(v*c));D.set(1/f,1/p),i.setSize(f,p)},render(){i.render()},renderTile(e){const v=s.getRenderTarget(),g=a.renderToScreen,{x:h,y:c,z:f,w:p}=e.viewport,M=a.uniforms.contactView.value;try{w.render(s,i.writeBuffer,i.readBuffer),a.renderToScreen=!1,M.set(f/e.width,p/e.height,h/e.width,c/e.height),a.render(s,e,i.readBuffer)}finally{M.set(1,1,0,0),a.renderToScreen=g,s.setRenderTarget(v)}},dispose(){t.blendMaterial.dispose(),t.gtaoMaterial.dispose(),t.dispose(),a.dispose(),i.dispose()}}}export{I as createWalkPost};
