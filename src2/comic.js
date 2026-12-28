// Gaya komik: material dengan arsiran di area bayangan + pass garis tinta (deteksi tepi).
//
// Arsiran dihitung di ruang objek (triplanar pada posisi lokal vertex), jadi garisnya
// menempel di permukaan dan ikut bergerak bersama objek. Garis yang terlalu rapat
// di layar (objek jauh) memudar otomatis supaya tidak berkedip.
import * as THREE from "three";

export const INK = new THREE.Color(0x1d1220);

const grad = (() => {
  const data = new Uint8Array([60, 60, 60, 255, 150, 150, 150, 255, 225, 225, 225, 255, 255, 255, 255, 255]);
  const t = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
})();

// Parameter global (diatur per adegan)
export const HATCH = {
  uHatchSize: { value: 0.045 }, // jarak antar garis arsiran, meter
  uExposure: { value: 1.0 },
  uT1: { value: 0.78 },
  uT2: { value: 0.5 },
  uInk: { value: INK },
  uShadowTint: { value: new THREE.Color(0.78, 0.66, 0.92) },
  uTime: { value: 0 },
  uCrowdHype: { value: 0 }, // 0 = diam, 1 = bersorak heboh
};

// Kode goyang penonton (instanced). Dipakai juga oleh material outline & normal.
export const BOB_VERTEX = `
  #ifdef USE_INSTANCING
    float bobSeed = float(gl_InstanceID);
    transformed.y += uCrowdHype * abs(sin(uTime * (7.0 + mod(bobSeed, 5.0)) + bobSeed * 1.7)) * 0.09;
  #endif`;

export function addBob(mat) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.uTime = HATCH.uTime;
    sh.uniforms.uCrowdHype = HATCH.uCrowdHype;
    if (!sh.vertexShader.includes("uniform float uCrowdHype")) sh.vertexShader = "uniform float uTime, uCrowdHype;\n" + sh.vertexShader;
    sh.vertexShader = sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>" + BOB_VERTEX);
  };
  const key = mat.customProgramCacheKey ? mat.customProgramCacheKey() : "";
  mat.customProgramCacheKey = () => key + "|bob";
  return mat;
}

function inject(mat, bob) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, HATCH);
    sh.vertexShader = sh.vertexShader
      .replace("void main() {", "uniform float uTime, uCrowdHype;\nvarying vec3 vHatchP;\nvarying vec3 vHatchN;\nvoid main() {")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvHatchP = transformed; vHatchN = objectNormal;" + (bob ? BOB_VERTEX : ""));
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "void main() {",
        `uniform float uHatchSize, uExposure, uT1, uT2; uniform vec3 uInk, uShadowTint;
        varying vec3 vHatchP; varying vec3 vHatchN;
        float lineAA(float u) {
          float fw = fwidth(u);
          float d = abs(fract(u + 0.5) - 0.5);
          float l = 1.0 - smoothstep(0.17 - fw, 0.17 + fw, d);
          return l * (1.0 - smoothstep(0.18, 0.42, fw)); // pudar kalau terlalu rapat di layar
        }
        float hatch(vec2 p, float dir) {
          float wob = sin(p.y * 9.0 + p.x * 3.0) * 0.18;
          return lineAA((p.x + dir * p.y) / uHatchSize + wob);
        }
        float tri(float dir) {
          vec3 w = pow(abs(normalize(vHatchN)), vec3(4.0));
          w /= (w.x + w.y + w.z + 1e-4);
          return hatch(vHatchP.yz, dir) * w.x + hatch(vHatchP.xz, dir) * w.y + hatch(vHatchP.xy, dir) * w.z;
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
          float h = max(tri(1.0) * a1, tri(-1.0) * a2);
          vec3 c = gl_FragColor.rgb;
          c = mix(c, c * uShadowTint, a1 * 0.7);
          gl_FragColor.rgb = mix(c, uInk, h * 0.8);
        }`,
      );
  };
  mat.customProgramCacheKey = () => "comic-hatch" + (bob ? "-bob" : "");
  mat.userData.comic = true;
  return mat;
}

const cache = new Map();
export function comicMat({ color = 0xffffff, map = null, vertexColors = false, bob = false } = {}) {
  const key = `${color}|${map ? map.uuid : ""}|${vertexColors}|${bob}`;
  if (!cache.has(key)) cache.set(key, inject(new THREE.MeshToonMaterial({ color, map, vertexColors, gradientMap: grad }), bob));
  return cache.get(key);
}

// Ganti semua MeshToonMaterial di adegan (dari mockup alternatif 1) dengan versi komik.
export function comicify(root) {
  root.traverse((o) => {
    if (!o.isMesh || !o.material || !o.material.isMeshToonMaterial || o.material.userData.comic) return;
    const m = o.material;
    o.material = comicMat({ color: m.color.getHex(), map: m.map, vertexColors: m.vertexColors, bob: !!m.userData.bob });
  });
}

// ---- pass garis tinta ----
export class InkRenderer {
  constructor(renderer) {
    this.r = renderer;
    this.normalMat = addBob(new THREE.MeshNormalMaterial());
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        tC: { value: null }, tN: { value: null }, tD: { value: null },
        res: { value: new THREE.Vector2() }, near: { value: 0.1 }, far: { value: 400 }, ink: { value: INK },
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
    this.hiddenCache = new WeakMap();
    this.normalBg = new THREE.Color(0.5, 0.5, 1.0);
    this.resize();
  }

  // Panggil setelah ukuran renderer / pixel ratio berubah.
  resize() {
    const size = this.r.getDrawingBufferSize(new THREE.Vector2());
    if (this.size && this.size.equals(size)) return;
    this.size = size;
    this.rtColor?.dispose();
    this.rtNormal?.dispose();
    const depth = new THREE.DepthTexture(size.x, size.y);
    this.rtColor = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, depthTexture: depth });
    this.rtNormal = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType });
    const u = this.mat.uniforms;
    u.tC.value = this.rtColor.texture;
    u.tN.value = this.rtNormal.texture;
    u.tD.value = depth;
    u.res.value.copy(size);
  }

  // Objek yang disembunyikan saat pass normal (sprite, garis, titik, cangkang outline).
  // Disimpan per adegan; panggil invalidate(scene) kalau isi adegan berubah.
  hiddenFor(scene) {
    let list = this.hiddenCache.get(scene);
    if (!list) {
      list = [];
      scene.traverse((o) => { if (o.isSprite || o.isLine || o.isPoints || o.userData.outline) list.push(o); });
      this.hiddenCache.set(scene, list);
    }
    return list;
  }

  invalidate(scene) {
    this.hiddenCache.delete(scene);
  }

  render(scene, camera) {
    const r = this.r;
    this.mat.uniforms.near.value = camera.near;
    this.mat.uniforms.far.value = camera.far;
    const hidden = this.hiddenFor(scene).filter((o) => o.visible);
    hidden.forEach((o) => (o.visible = false));
    const bg = scene.background;
    const fog = scene.fog;
    scene.background = this.normalBg;
    scene.fog = null;
    scene.overrideMaterial = this.normalMat;
    r.setRenderTarget(this.rtNormal);
    r.clear();
    r.render(scene, camera);
    scene.overrideMaterial = null;
    scene.background = bg;
    scene.fog = fog;
    hidden.forEach((o) => (o.visible = true));
    r.setRenderTarget(this.rtColor);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(scene, camera);
    r.setRenderTarget(null);
    r.render(this.quadScene, this.quadCam);
  }
}
