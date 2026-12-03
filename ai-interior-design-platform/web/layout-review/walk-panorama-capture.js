import*as a from"./vendor/three.module.min.js";const F=new Map([[a.LinearToneMapping,"LinearToneMapping"],[a.ReinhardToneMapping,"ReinhardToneMapping"],[a.CineonToneMapping,"CineonToneMapping"],[a.ACESFilmicToneMapping,"ACESFilmicToneMapping"],[a.AgXToneMapping,"AgXToneMapping"],[a.NeutralToneMapping,"NeutralToneMapping"]]);function R(e,i,n){const o=F.get(n.toneMapping);return new a.RawShaderMaterial({name:"WalkPanoramaProjection",uniforms:{sceneCube:{value:e},yaw:{value:i},toneMappingExposure:{value:n.toneMappingExposure}},vertexShader:`
      precision highp float;
      attribute vec3 position;
      attribute vec2 uv;
      varying vec2 panoramaUV;

      void main() {
        panoramaUV = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,fragmentShader:`
      precision highp float;
      uniform samplerCube sceneCube;
      uniform float yaw;
      varying vec2 panoramaUV;
      #include <tonemapping_pars_fragment>
      #include <colorspace_pars_fragment>

      void main() {
        float longitude = yaw - (panoramaUV.x - 0.5) * 6.283185307179586;
        // WebGL readback starts at the bottom row, which becomes the top of the JPEG.
        float latitude = (0.5 - panoramaUV.y) * 3.141592653589793;
        float horizontal = cos(latitude);
        vec3 ray = vec3(-sin(longitude) * horizontal, sin(latitude), -cos(longitude) * horizontal);
        vec3 color = textureCube(sceneCube, ray).rgb;
        ${o?`color = ${o}(color);`:""}
        gl_FragColor = sRGBTransferOETF(vec4(max(color, vec3(0.0)), 1.0));
      }
    `,blending:a.NoBlending,depthTest:!1,depthWrite:!1})}async function A(e,i,n){const o=document.createElement("canvas");o.width=i,o.height=n;const t=o.getContext("2d",{alpha:!1});if(!t)throw new Error("\u5F53\u524D\u6D4F\u89C8\u5668\u65E0\u6CD5\u7F16\u7801\u5168\u666F\u56FE\u7247\u3002");try{const p=new ImageData(new Uint8ClampedArray(e.buffer),i,n);t.putImageData(p,0,0);const r=await new Promise(s=>o.toBlob(s,"image/jpeg",.94));if(!r||r.type!=="image/jpeg")throw new Error("\u5168\u666F\u56FE\u7247\u7F16\u7801\u5931\u8D25\u3002");return r}finally{o.width=o.height=0}}async function L(e,i,{position:n,yaw:o,width:t=4096}){const p=n?.isVector3?n.toArray():n;if(!Array.isArray(p)||p.length!==3||!p.every(Number.isFinite)||!Number.isFinite(o))throw new Error("\u5F53\u524D\u89C6\u89D2\u6CA1\u6709\u53EF\u7528\u7684\u5168\u666F\u673A\u4F4D\u3002");if(!Number.isInteger(t)||t%2||t<512||t>4096)throw new Error("\u5168\u666F\u56FE\u7247\u5BBD\u5EA6\u987B\u4E3A 512 \u81F3 4096 \u4E4B\u95F4\u7684\u5076\u6570\u3002");const r=e.getContext();if(r.isContextLost())throw new Error("3D \u753B\u9762\u6B63\u5728\u6062\u590D\uFF0C\u8BF7\u7A0D\u540E\u518D\u5BFC\u51FA\u3002");const s=t/2,m=Math.ceil(t/4);if(t>e.capabilities.maxTextureSize||m>e.capabilities.maxCubemapSize)throw new Error("\u5F53\u524D\u8BBE\u5907\u7684\u56FE\u5F62\u5C3A\u5BF8\u9650\u5236\u65E0\u6CD5\u751F\u6210\u8BE5\u5168\u666F\u3002");const u=new a.WebGLCubeRenderTarget(m,{type:e.extensions.has("EXT_color_buffer_float")?a.HalfFloatType:a.UnsignedByteType,colorSpace:a.LinearSRGBColorSpace,minFilter:a.LinearFilter,magFilter:a.LinearFilter,generateMipmaps:!1}),g=new a.WebGLRenderTarget(t,s,{depthBuffer:!1,colorSpace:a.NoColorSpace}),f=R(u.texture,o,e),C=new a.PlaneGeometry(2,2),h=new a.Mesh(C,f);h.frustumCulled=!1;const b=new a.Scene;b.add(h);const w=new a.CubeCamera(.027,100,u);w.position.set(...p);const c=new Uint8Array(t*s*4),v=e.getRenderTarget(),T=e.getActiveCubeFace(),M=e.getActiveMipmapLevel(),x=e.xr.enabled,E=e.autoClear,S=e.autoClearColor,U=e.autoClearDepth,{shadowMap:l}=e,y=l.autoUpdate,d=l.needsUpdate;try{if(e.xr.enabled=!1,e.autoClear=e.autoClearColor=e.autoClearDepth=!0,l.autoUpdate=!1,l.needsUpdate=d||y,w.update(e,i),e.setRenderTarget(g),e.render(b,new a.Camera),e.readRenderTargetPixels(g,0,0,t,s,c),r.isContextLost())throw new Error("\u5BFC\u51FA\u65F6 3D \u753B\u9762\u4E2D\u65AD\uFF0C\u8BF7\u6062\u590D\u753B\u9762\u540E\u91CD\u8BD5\u3002");if(c[3]!==255||c[c.length-1]!==255)throw new Error("\u672A\u80FD\u8BFB\u53D6\u5B8C\u6574\u7684\u5168\u666F\u753B\u9762\uFF0C\u8BF7\u91CD\u8BD5\u3002")}finally{e.setRenderTarget(v,T,M),e.xr.enabled=x,e.autoClear=E,e.autoClearColor=S,e.autoClearDepth=U,l.autoUpdate=y,l.needsUpdate=d,C.dispose(),f.dispose(),g.dispose(),u.dispose()}return A(c,t,s)}export{L as captureWalkPanorama};
