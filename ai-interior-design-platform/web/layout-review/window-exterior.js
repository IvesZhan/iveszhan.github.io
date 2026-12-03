const f=.83;function g(a,l,d,{yaw:t=.83,invalidate:c}={}){const r=new a.ShaderMaterial({side:a.BackSide,depthWrite:!1,toneMapped:!1,uniforms:{panorama:{value:null},bearing:{value:new a.Vector2(Math.cos(t),Math.sin(t))}},vertexShader:`
      varying vec3 heading;
      void main() {
        heading = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = clip.xyww;
      }`,fragmentShader:`
      #include <common>
      varying vec3 heading;
      uniform vec2 bearing;
      uniform sampler2D panorama;
      void main() {
        vec3 d = normalize(heading);
        vec3 ray = vec3(bearing.x*d.x - bearing.y*d.z, d.y, bearing.y*d.x + bearing.x*d.z);
        gl_FragColor = texture2D(panorama, equirectUv(ray));
        #include <colorspace_fragment>
      }`}),e=new a.Mesh(new a.BoxGeometry(2,2,2),r);e.name="\u901A\u7528\u6237\u5916\u65E5\u666F",e.frustumCulled=!1,e.renderOrder=-1e3,e.visible=!1,e.userData.excludeWalkOcclusion=!0,d.add(e);let i=!1,o=!1,s;return{setVisible(m){if(i=m,e.visible=i&&!!r.uniforms.panorama.value,!i||o||s)return;const p=l.capabilities.maxTextureSize>=8192&&!window.matchMedia("(pointer: coarse)").matches?"8k":"4k",u=new URL(`./assets/environment/kloofendal-view-${p}.webp`,import.meta.url);s=new a.TextureLoader().loadAsync(u.href).then(n=>{if(o){n.dispose();return}n.colorSpace=a.SRGBColorSpace,n.wrapS=a.RepeatWrapping,r.uniforms.panorama.value=n,e.visible=i,c?.()}).catch(()=>{})},ready(){return s},dispose(){o=!0,e.removeFromParent(),r.uniforms.panorama.value?.dispose(),e.geometry.dispose(),r.dispose()}}}export{f as WINDOW_EXTERIOR_YAW,g as createWindowExterior};
