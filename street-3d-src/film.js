// Final pass: one soft light behind the street, the city fading into the dark, and a little grain.
import * as THREE from 'three';

export function createFilm(renderer) {
  const make = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1) });
  const target = make(), sharp = make(); // a light picture for movement, and a sharp one for when it stops
  const u = { tColor: { value: target.texture }, tDepth: { value: target.depthTexture }, uInv: { value: new THREE.Matrix4() }, uFocus: { value: new THREE.Vector2() }, uBg: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uCore: { value: new THREE.Color() }, uGrain: { value: 0 }, uSeed: { value: 0 }, uSmall: { value: 0 }, uWide: { value: 1 } };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: u, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `
      uniform sampler2D tColor,tDepth; uniform mat4 uInv; uniform vec3 uBg,uGlow,uCore; uniform vec2 uFocus; uniform float uGrain,uSeed,uSmall,uWide; varying vec2 vUv;
      float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      void main(){
        vec4 w=uInv*vec4(vUv*2.-1.,texture2D(tDepth,vUv).r*2.-1.,1.); vec3 p=w.xyz/w.w;
        float up=step(48.,p.y), floorFade=smoothstep(.0,.2,vUv.y), left=mix(smoothstep(.02,.42,vUv.x+vUv.y*.25),1.,uSmall);
        float city=mix(1.,smoothstep(1.,.8,vUv.y),uSmall)*(1.-smoothstep(330.,860.,length(p.xz)))*floorFade*left;
        vec4 c=texture2D(tColor,vUv);
        // the city is out of focus, so the eye stays on the street; nearer things are skipped or they would smear into it
        if(up<.5&&city>.04){ float z=texture2D(tDepth,vUv).r,n=1.,a=hash(gl_FragCoord.xy)*6.283; vec2 px=vec2(3.4)/vec2(textureSize(tColor,0)); for(float i=0.;i<4.;i++){ float b=a+i*2.4; vec2 k=vUv+vec2(cos(b),sin(b))*px*(.5+i*.34); if(texture2D(tDepth,k).r>z-.0012){ c+=texture2D(tColor,k); n+=1.; } } c/=n; }
        c*=mix(city,1.,up);
        vec2 d=(vUv-uFocus)*vec2(min(uWide,1.9),1.); float glow=exp(-dot(d,d)*2.1);
        vec3 back=mix(uBg,mix(mix(uBg,uGlow,glow),uCore,exp(-dot(d,d)*13.)*.42),smoothstep(0.,.4,vUv.y)*mix(1.,smoothstep(1.,.7,vUv.y),uSmall));
        vec3 col=c.rgb+back*(1.-c.a); col=min(col,.75)+.25*(1.-exp(-max(col-.75,0.)/.25));
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
        gl_FragColor.rgb+=(hash(gl_FragCoord.xy+uSeed)+hash(gl_FragCoord.yx+uSeed+91.)-1.)*uGrain*smoothstep(0.,.12,vUv.y);
      }`,
  })); quad.frustumCulled = false;
  // traffic is drawn over the finished picture and hidden by its depth, so the street itself need not be redrawn for it
  const cars = new THREE.Scene(), carMat = new THREE.ShaderMaterial({
    uniforms: { ...u, uCar: { value: new THREE.Color() }, uRes: { value: new THREE.Vector2() } }, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec3 vP; void main(){ vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: `uniform sampler2D tDepth; uniform vec3 uCar; uniform vec2 uRes; uniform float uSmall; varying vec3 vP;
      void main(){ vec2 uv=gl_FragCoord.xy/uRes; if(gl_FragCoord.z>texture2D(tDepth,uv).r+.00001) discard;
        gl_FragColor=vec4(uCar,(1.-smoothstep(430.,900.,length(vP.xz)))*smoothstep(0.,.2,uv.y)*mix(smoothstep(.02,.42,uv.x+uv.y*.25),smoothstep(1.,.8,uv.y),uSmall));
        #include <colorspace_fragment>
      }`,
  });
  const stage = new THREE.Scene(), eye = new THREE.Camera(); stage.add(quad); let seed = 0;
  return {
    u, cars, carMat, resize(w, h) { target.setSize(w, h); this.use(target); },
    use(t) { u.tColor.value = t.texture; u.tDepth.value = t.depthTexture; u.uWide.value = t.width / t.height; carMat.uniforms.uRes.value.set(t.width, t.height); },
    // one strip of the sharp picture; drawing it whole in one frame froze the page for half a second
    strip(scene, camera, w, h, i, n) {
      if (sharp.width !== w || sharp.height !== h) sharp.setSize(w, h);
      const a = Math.floor(h * i / n); sharp.scissorTest = true; sharp.scissor.set(0, a, w, Math.floor(h * (i + 1) / n) - a);
      renderer.setRenderTarget(sharp); renderer.render(scene, camera); renderer.setRenderTarget(null);
    },
    finish(camera) { u.uInv.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse); this.use(sharp); this.again(camera); },
    again(camera) { renderer.render(stage, eye); renderer.autoClear = false; renderer.render(cars, camera); renderer.autoClear = true; },
    ready(scene, camera) { renderer.setRenderTarget(target); const street = renderer.compileAsync(scene, camera); renderer.setRenderTarget(null); return Promise.all([street, renderer.compileAsync(stage, eye), renderer.compileAsync(cars, camera)]); },
    render(scene, camera) {
      u.uInv.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse); u.uSeed.value = seed = (seed + 37) % 997; // grain only moves while the scene does
      renderer.setRenderTarget(target); renderer.render(scene, camera); renderer.setRenderTarget(null); this.again(camera);
    },
  };
}
