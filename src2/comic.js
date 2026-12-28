// Gaya komik: material dengan arsiran di area bayangan + pass garis tinta (deteksi tepi).
import * as THREE from "three";

export const INK = new THREE.Color(0x1d1220);

const grad = (() => {
  const data = new Uint8Array([60, 60, 60, 255, 150, 150, 150, 255, 225, 225, 225, 255, 255, 255, 255, 255]);
  const t = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
})();

// Parameter global arsiran (diatur per adegan)
export const HATCH = {
  uSpacing: { value: 9.0 }, // piksel perangkat
  uExposure: { value: 1.0 },
  uT1: { value: 0.78 },
  uT2: { value: 0.5 },
  uInk: { value: INK },
  uShadowTint: { value: new THREE.Color(0.78, 0.66, 0.92) },
};

function inject(mat) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, HATCH);
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "void main() {",
        `uniform float uSpacing, uExposure, uT1, uT2; uniform vec3 uInk, uShadowTint;
        float hatchLine(vec2 p, float dir, float w) {
          float wob = sin(p.y * 0.045 + p.x * 0.013) * 0.35 + sin(p.x * 0.031) * 0.25;
          float u = (p.x + dir * p.y) / uSpacing + wob;
          float d = abs(fract(u) - 0.5) * 2.0;
          return 1.0 - smoothstep(w, w + 0.18, 1.0 - d);
        }
        void main() {`,
      )
      .replace(
        "#include <opaque_fragment>",
        `#include <opaque_fragment>
        {
          float lumL = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
          float lumB = max(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)), 0.03);
          float shade = lumL / (lumB * uExposure);
          float a1 = 1.0 - smoothstep(uT1 - 0.06, uT1 + 0.06, shade);
          float a2 = 1.0 - smoothstep(uT2 - 0.06, uT2 + 0.06, shade);
          float h = max(hatchLine(gl_FragCoord.xy, 1.0, 0.72) * a1, hatchLine(gl_FragCoord.xy * 1.03 + 3.0, -1.0, 0.75) * a2);
          vec3 c = gl_FragColor.rgb;
          c = mix(c, c * uShadowTint, a1 * 0.7);
          gl_FragColor.rgb = mix(c, uInk, h * 0.8);
        }`,
      );
  };
  mat.customProgramCacheKey = () => "comic-hatch";
  return mat;
}

const cache = new Map();
export function comicMat({ color = 0xffffff, map = null, vertexColors = false } = {}) {
  const key = `${color}|${map ? map.uuid : ""}|${vertexColors}`;
  if (!cache.has(key)) cache.set(key, inject(new THREE.MeshToonMaterial({ color, map, vertexColors, gradientMap: grad })));
  return cache.get(key);
}

// Ganti semua MeshToonMaterial di adegan (dari mockup alternatif 1) dengan versi komik.
export function comicify(root) {
  root.traverse((o) => {
    if (!o.isMesh || !o.material || !o.material.isMeshToonMaterial || o.material.customProgramCacheKey?.() === "comic-hatch") return;
    const m = o.material;
    o.material = comicMat({ color: m.color.getHex(), map: m.map, vertexColors: m.vertexColors });
  });
}

// ---- pass garis tinta ----
export class InkRenderer {
  constructor(renderer) {
    this.r = renderer;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.size = size;
    const depth = new THREE.DepthTexture(size.x, size.y);
    this.rtColor = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, depthTexture: depth });
    this.rtNormal = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType });
    this.normalMat = new THREE.MeshNormalMaterial();
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        tC: { value: this.rtColor.texture }, tN: { value: this.rtNormal.texture }, tD: { value: depth },
        res: { value: size.clone() }, near: { value: 0.1 }, far: { value: 400 }, ink: { value: INK },
        thick: { value: 1.6 }, fadeFar: { value: 40 }, paper: { value: 0.05 },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `
        uniform sampler2D tC, tN, tD; uniform vec2 res; uniform float near, far, thick, fadeFar, paper; uniform vec3 ink;
        varying vec2 vUv;
        float lin(float d){ float z = d * 2.0 - 1.0; return (2.0 * near * far) / (far + near - z * (far - near)); }
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main(){
          vec2 px = 1.0 / res;
          float j = (hash(floor(vUv * res / 6.0)) - 0.5) * 0.8;
          float k = thick * (1.0 + j);
          vec2 dx = vec2(px.x * k, 0.0), dy = vec2(0.0, px.y * k);
          vec3 n1 = texture2D(tN, vUv + dx).rgb, n2 = texture2D(tN, vUv - dx).rgb;
          vec3 n3 = texture2D(tN, vUv + dy).rgb, n4 = texture2D(tN, vUv - dy).rgb;
          float d0 = lin(texture2D(tD, vUv).r);
          float d1 = lin(texture2D(tD, vUv + dx).r), d2 = lin(texture2D(tD, vUv - dx).r);
          float d3 = lin(texture2D(tD, vUv + dy).r), d4 = lin(texture2D(tD, vUv - dy).r);
          float nd = length(n1 - n2) + length(n3 - n4);
          float dd = (abs(d1 + d2 - 2.0 * d0) + abs(d3 + d4 - 2.0 * d0)) / max(d0, 0.1);
          float e = max(smoothstep(0.45, 0.8, nd), smoothstep(0.025, 0.05, dd));
          e *= 1.0 - smoothstep(fadeFar * 0.5, fadeFar, d0) * 0.85;
          vec4 c = texture2D(tC, vUv);
          vec3 col = c.a < 0.01 ? ink : mix(c.rgb, ink, e * 0.92);
          col *= 1.0 - paper + paper * 2.0 * hash(vUv * res);
          gl_FragColor = vec4(col, max(c.a, e * 0.92));
          #include <colorspace_fragment>
        }`,
      depthWrite: false,
      depthTest: false,
      transparent: true,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quadScene = new THREE.Scene();
    this.quadScene.add(this.quad);
  }

  render(scene, camera) {
    const r = this.r;
    this.mat.uniforms.near.value = camera.near;
    this.mat.uniforms.far.value = camera.far;
    // 1. normal (sembunyikan sprite, garis, titik, dan cangkang outline)
    const hidden = [];
    scene.traverse((o) => {
      if (o.visible && (o.isSprite || o.isLine || o.isPoints || o.userData.outline)) {
        hidden.push(o);
        o.visible = false;
      }
    });
    const bg = scene.background;
    const fog = scene.fog;
    scene.background = new THREE.Color(0.5, 0.5, 1.0);
    scene.fog = null;
    scene.overrideMaterial = this.normalMat;
    r.setRenderTarget(this.rtNormal);
    r.clear();
    r.render(scene, camera);
    scene.overrideMaterial = null;
    scene.background = bg;
    scene.fog = fog;
    hidden.forEach((o) => (o.visible = true));
    // 2. warna + depth
    r.setRenderTarget(this.rtColor);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(scene, camera);
    // 3. gabung
    r.setRenderTarget(null);
    r.render(this.quadScene, this.quadCam);
  }
}
