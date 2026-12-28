// Render pipeline: scene -> colour target, scene -> aux target (normal, material id, depth),
// then one full-screen pass that draws hand-inked outlines from the aux target.
// Lines are world-anchored (their wobble comes from world position, not the screen) so they
// stay put while you walk, thin out with distance, and break up now and then like a pen line.
import * as THREE from '../vendor/three/three.module.min.js';

const AUX_VS = `
attribute float mid; varying vec3 vN; varying float vId; varying float vD;
#include <common>
void main(){
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <project_vertex>
  vN = normalize(transformedNormal); vId = mid; vD = -mvPosition.z;
}`;
const AUX_FS = `
varying vec3 vN; varying float vId; varying float vD;
void main(){ vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; gl_FragColor = vec4(n.xy * 0.5 + 0.5, vId, vD); }`;

const POST_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const POST_FS = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tColor; uniform sampler2D tAux;
uniform vec2 res; uniform vec2 tanHalf; uniform mat4 camWorld; uniform float lineW; uniform float taps; uniform float skyD;
float h(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7)))*43758.5453); }
float vn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x), mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x), f.y),
             mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x), mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x), f.y), f.z); }
vec3 nrm(vec2 xy){ return vec3(xy, sqrt(max(0.0, 1.0 - dot(xy, xy)))); }
void main(){
  vec4 col = texture2D(tColor, vUv);
  vec4 a0 = texture2D(tAux, vUv);
  float d0 = a0.a, id0 = a0.b;
  vec3 n0 = nrm(a0.rg * 2.0 - 1.0);
  // world position of this pixel, for the pen wobble
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 vp = vec3(ndc * tanHalf * d0, -d0);
  vec3 wp = (camWorld * vec4(vp, 1.0)).xyz;
  float nz = vn(wp * 7.0), nz2 = vn(wp * 2.3 + 11.0);
  float dist = d0 > skyD ? skyD : d0;
  float w = lineW * mix(1.9, 0.75, smoothstep(6.0, 80.0, dist)) * (0.75 + 0.55 * nz);
  vec2 px = w / res;
  float E = 0.0;
  for (int i = 0; i < 8; i++) {
    if (float(i) >= taps) break;
    float ang = float(i) * 0.7853982 + 0.3;
    vec2 off = vec2(cos(ang), sin(ang)) * px * (i < 4 ? 1.0 : 0.72);
    vec4 a1 = texture2D(tAux, vUv + off);
    float d1 = a1.a; vec3 n1 = nrm(a1.rg * 2.0 - 1.0);
    float e = 0.0;
    if (abs(a1.b - id0) > 0.5) e = 1.0;                                       // material or object edge
    float slope = 1.0 / max(0.25, abs(n0.z));                                 // grazing surfaces fake big depth steps
    float dd = abs(d1 - d0) / (min(d0, d1) * 0.035 * slope + 0.04);
    e = max(e, smoothstep(1.0, 2.2, dd));                                      // silhouette
    e = max(e, smoothstep(0.62 + 0.08 * nz, 0.34, dot(n0, n1)) * 0.95);        // crease
    E = max(E, e);
  }
  float fade = mix(1.0, 0.22, smoothstep(35.0, 260.0, dist));                  // far things do not turn black
  float broken = smoothstep(0.10, 0.28, nz2 + 0.15 * nz);                       // little gaps in the line
  float alpha = E * fade * mix(1.0, broken, 0.8);
  if (d0 > skyD) alpha = E * 0.0;
  vec3 ink = vec3(0.014, 0.026, 0.06);
  vec3 outc = mix(col.rgb, ink, clamp(alpha, 0.0, 1.0) * 0.94);
  gl_FragColor = vec4(outc, 1.0);
  #include <colorspace_fragment>
}`;

export function createPost(renderer, { quality, ratio = 1 }) {
  const hi = quality === 'high';
  const colorRT = new THREE.WebGLRenderTarget(4, 4, { samples: hi ? 4 : 2, type: THREE.UnsignedByteType, depthBuffer: true });
  colorRT.texture.colorSpace = THREE.SRGBColorSpace;
  const auxRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const auxMat = new THREE.ShaderMaterial({ vertexShader: AUX_VS, fragmentShader: AUX_FS, side: THREE.DoubleSide });
  const postMat = new THREE.ShaderMaterial({
    vertexShader: POST_VS, fragmentShader: POST_FS, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { tColor: { value: colorRT.texture }, tAux: { value: auxRT.texture }, res: { value: new THREE.Vector2(1, 1) }, tanHalf: { value: new THREE.Vector2(1, 1) }, camWorld: { value: new THREE.Matrix4() }, lineW: { value: 1.8 }, taps: { value: hi ? 8 : 5 }, skyD: { value: 1500 } },
  });
  const clayMat = new THREE.MeshLambertMaterial({ color: '#cfcfd2', side: THREE.DoubleSide });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat); quad.frustumCulled = false;
  const postScene = new THREE.Scene(); postScene.add(quad);
  const postCam = new THREE.Camera();
  const size = new THREE.Vector2();
  const api = {
    enabled: true, clay: false,
    resize() {
      renderer.getDrawingBufferSize(size);
      colorRT.setSize(size.x, size.y); auxRT.setSize(size.x, size.y); postMat.uniforms.res.value.copy(size);
      postMat.uniforms.lineW.value = Math.max(1.4, renderer.getPixelRatio() * 1.15);
    },
    render(scene, camera, skyMesh) {
      if (!api.enabled) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
      const mask = camera.layers.mask;
      // colour pass (layer 1 = glass)
      camera.layers.enable(1);
      if (api.clay) scene.overrideMaterial = clayMat;
      renderer.setRenderTarget(colorRT); renderer.clear(); renderer.render(scene, camera);
      scene.overrideMaterial = null;
      // aux pass: normals, material id, depth. No glass.
      camera.layers.disableAll(); camera.layers.enable(0);
      scene.overrideMaterial = auxMat; const bg = scene.background, fog = scene.fog; scene.background = null; scene.fog = null;
      renderer.setRenderTarget(auxRT); renderer.setClearColor(0x000000, 1); renderer.setClearAlpha(5000); renderer.clear();
      renderer.render(scene, camera);
      scene.overrideMaterial = null; scene.background = bg; scene.fog = fog; camera.layers.mask = mask;
      // composite
      const t = Math.tan((camera.fov * Math.PI) / 360);
      postMat.uniforms.tanHalf.value.set(t * camera.aspect, t); postMat.uniforms.camWorld.value.copy(camera.matrixWorld);
      renderer.setRenderTarget(null); renderer.render(postScene, postCam);
    },
  };
  return api;
}
