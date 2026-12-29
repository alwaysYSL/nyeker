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
  uHatchOn: { value: 1 }, // 0 = tanpa arsiran (hanya dipakai uji performa)
  uBeat: { value: 0 }, // ketukan musik saat ini (penonton melompat mengikuti irama)
};

// Kode goyang penonton. Tiap orang punya atribut crowdSeed (dipakai juga oleh cangkang outline).
// Penonton melompat mengikuti ketukan musik: mendarat tepat di ketukan, separuh penonton
// tiap 2 ketukan, dengan sedikit selisih per orang supaya tidak seperti robot.
const BOB_DECL = "uniform float uTime, uCrowdHype, uBeat;\nattribute float crowdSeed;\n";
export const BOB_VERTEX = `
  float bobP = uBeat / (1.0 + mod(crowdSeed, 2.0)) + fract(crowdSeed * 0.618) * 0.15;
  transformed.y += uCrowdHype * sin(3.14159 * fract(bobP)) * 0.09;`;

function chain(mat, key, fn) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = function (sh, r) {
    prev.call(this, sh, r);
    fn(sh, r);
  };
  const prevKey = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => prevKey() + "|" + key;
  return mat;
}

export function addBob(mat) {
  return chain(mat, "bob", (sh) => {
    sh.uniforms.uTime = HATCH.uTime;
    sh.uniforms.uCrowdHype = HATCH.uCrowdHype;
    sh.uniforms.uBeat = HATCH.uBeat;
    sh.vertexShader = BOB_DECL + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>" + BOB_VERTEX);
  });
}

// Skinning kaku: tiap vertex ikut tepat satu tulang (bobot 1), jadi cukup ambil satu matriks.
// Dipakai karakter yang dipanggang jadi satu SkinnedMesh (lihat bake.js).
export function rigidSkin(mat) {
  return chain(mat, "rigid", (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <skinbase_vertex>", "mat4 boneMatX = getBoneMatrix( skinIndex.x );")
      .replace("#include <skinning_vertex>", "transformed = ( bindMatrixInverse * ( boneMatX * ( bindMatrix * vec4( transformed, 1.0 ) ) ) ).xyz;")
      .replace("#include <skinnormal_vertex>", "objectNormal = ( bindMatrixInverse * ( boneMatX * ( bindMatrix * vec4( objectNormal, 0.0 ) ) ) ).xyz;");
  });
}

// Lampu titik & sorot hanya dihitung kalau memang mengenai piksel ini. Di luar jarak
// (distance) atau di luar kerucut, kontribusinya nol, jadi hasilnya sama persis.
export const LIGHTS_CULLED = (() => {
  let s = THREE.ShaderChunk.lights_fragment_begin;
  const RE = "RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );";
  // titik: lewati seluruh perhitungan kalau di luar jarak
  let a = s.indexOf("for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {");
  let g = s.indexOf("getPointLightInfo(", a);
  let b = s.indexOf(RE, g) + RE.length;
  if (a < 0 || g < 0 || b < RE.length) throw new Error("lights_fragment_begin berubah (point)");
  s = s.slice(0, g) +
    "if ( pointLight.distance <= 0.0 || distance( pointLight.position, geometryPosition ) < pointLight.distance ) {\n\t\t" +
    s.slice(g, b) + "\n\t\t}" + s.slice(b);
  // sorot: getSpotLightInfo sudah bercabang; lewati RE_Direct kalau tidak kena
  a = s.indexOf("for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {");
  b = s.indexOf(RE, a);
  if (a < 0 || b < 0) throw new Error("lights_fragment_begin berubah (spot)");
  s = s.slice(0, b) + "if ( directLight.visible ) " + s.slice(b);
  return s;
})();

function inject(mat, bob, hatchAttr) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, HATCH);
    const src = hatchAttr ? "vHatchP = hatchPos; vHatchN = hatchNormal;" : "vHatchP = transformed; vHatchN = objectNormal;";
    sh.vertexShader = (bob ? BOB_DECL : "") + (hatchAttr ? "attribute vec3 hatchPos;\nattribute vec3 hatchNormal;\n" : "") + sh.vertexShader
      .replace("void main() {", "varying vec3 vHatchP;\nvarying vec3 vHatchN;\nvoid main() {")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n" + src + (bob ? BOB_VERTEX : ""));
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <lights_fragment_begin>", LIGHTS_CULLED)
      .replace(
        "void main() {",
        `uniform float uHatchSize, uExposure, uT1, uT2, uHatchOn; uniform vec3 uInk, uShadowTint;
        varying vec3 vHatchP; varying vec3 vHatchN;
        // fw = lebar garis di layar (fwidth), dihitung dari turunan yang diambil di awal main()
        float lineAA(float u, float fw) {
          float d = abs(fract(u + 0.5) - 0.5);
          float l = 1.0 - smoothstep(0.17 - fw, 0.17 + fw, d);
          return l * (1.0 - smoothstep(0.18, 0.42, fw)); // pudar kalau terlalu rapat di layar
        }
        float hatch(vec2 p, vec2 dx, vec2 dy, float dir) {
          float arg = p.y * 9.0 + p.x * 3.0;
          float dw = cos(arg) * 0.18;
          float ux = (dx.x + dir * dx.y) / uHatchSize + dw * (dx.y * 9.0 + dx.x * 3.0);
          float uy = (dy.x + dir * dy.y) / uHatchSize + dw * (dy.y * 9.0 + dy.x * 3.0);
          return lineAA((p.x + dir * p.y) / uHatchSize + sin(arg) * 0.18, abs(ux) + abs(uy));
        }
        float tri(float dir, vec3 w, vec3 dPx, vec3 dPy) {
          float h = 0.0;
          if (w.x > 0.001) h += hatch(vHatchP.yz, dPx.yz, dPy.yz, dir) * w.x;
          if (w.y > 0.001) h += hatch(vHatchP.xz, dPx.xz, dPy.xz, dir) * w.y;
          if (w.z > 0.001) h += hatch(vHatchP.xy, dPx.xy, dPy.xy, dir) * w.z;
          return h;
        }
        void main() {
          // turunan diambil sekali di alur seragam, supaya arsiran boleh dilewati di daerah terang
          vec3 hatchDx = dFdx(vHatchP), hatchDy = dFdy(vHatchP);`,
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
          float h = 0.0;
          if (a1 > 0.0 && uHatchOn > 0.5) {
            vec3 w = pow(abs(normalize(vHatchN)), vec3(4.0));
            w /= (w.x + w.y + w.z + 1e-4);
            h = tri(1.0, w, hatchDx, hatchDy) * a1;
            if (a2 > 0.0) h = max(h, tri(-1.0, w, hatchDx, hatchDy) * a2);
          }
          vec3 c = gl_FragColor.rgb;
          c = mix(c, c * uShadowTint, a1 * 0.7);
          gl_FragColor.rgb = mix(c, uInk, h * 0.8);
        }`,
      );
  };
  mat.customProgramCacheKey = () => "comic-hatch" + (bob ? "-bob" : "") + (hatchAttr ? "-attr" : "");
  mat.userData.comic = true;
  return mat;
}

const cache = new Map();
// hatchAttr: posisi/normal untuk arsiran diambil dari atribut (karakter yang dipanggang)
export function comicMat({ color = 0xffffff, map = null, vertexColors = false, bob = false, hatchAttr = false } = {}) {
  const key = `${color}|${map ? map.uuid : ""}|${vertexColors}|${bob}|${hatchAttr}`;
  if (!cache.has(key)) cache.set(key, inject(new THREE.MeshToonMaterial({ color, map, vertexColors, gradientMap: grad }), bob, hatchAttr));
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
//
// Adegan digambar SEKALI ke dua target sekaligus (MRT): warna + normal. Pass tepi lalu
// membaca warna, normal, dan depth. Objek tanpa permukaan padat (sprite, titik, garis,
// cangkang outline) tidak menulis ke target normal, sama seperti pass normal terpisah dulu.
const MRT_DECL = "layout(location = 1) out highp vec4 gNormalOut;\n";
const MRT_BASIC_VERT = `
  #if defined( USE_ENVMAP ) || defined( USE_SKINNING )
    vMrtN = transformedNormal;
  #else
    vec3 mrtN = vec3( normal );
    #ifdef USE_INSTANCING
      mrtN = mat3( instanceMatrix ) * mrtN;
    #endif
    vMrtN = normalMatrix * mrtN;
    #ifdef FLIP_SIDED
      vMrtN = - vMrtN;
    #endif
  #endif`;

function insertAtEnd(src, code) {
  const end = src.lastIndexOf("}");
  return src.slice(0, end) + code + "\n" + src.slice(end);
}

export function patchMRT(mat, mode) {
  if (mat.userData.mrt) return;
  mat.userData.mrt = mode;
  if (mode === "skip" && (mat.blending === THREE.NoBlending || (mat.blending === THREE.NormalBlending && !mat.transparent))) {
    // tulis alpha 0 ke target normal & campur supaya isinya tidak berubah; warna tetap sama (alpha 1)
    mat.blending = THREE.CustomBlending;
    mat.blendSrc = THREE.SrcAlphaFactor;
    mat.blendDst = THREE.OneMinusSrcAlphaFactor;
  }
  const basic = !("normalMap" in mat) || mat.isMeshBasicMaterial;
  chain(mat, "mrt-" + mode, (sh) => {
    let write;
    if (mode === "skip") write = "gNormalOut = vec4( 0.0 );";
    else if (basic) {
      sh.vertexShader = "varying vec3 vMrtN;\n" + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n" + MRT_BASIC_VERT);
      sh.fragmentShader = "varying vec3 vMrtN;\n" + sh.fragmentShader;
      write = `vec3 mrtNf = normalize( vMrtN );
        #ifdef DOUBLE_SIDED
          mrtNf *= gl_FrontFacing ? 1.0 : - 1.0;
        #endif
        gNormalOut = vec4( mrtNf * 0.5 + 0.5, 1.0 );`;
    } else write = "gNormalOut = vec4( normalize( normal ) * 0.5 + 0.5, 1.0 );";
    sh.fragmentShader = insertAtEnd(MRT_DECL + sh.fragmentShader, write);
  });
  mat.needsUpdate = true;
}

export function prepareMRT(root) {
  root.traverse((o) => {
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    if (!mats.length) return;
    const skip = o.isSprite || o.isPoints || o.isLine || o.userData.outline || o.userData.noInk || mats[0].side === THREE.BackSide;
    // cangkang digambar setelah benda padat supaya normal di belakangnya sudah tertulis
    if (skip && o.isMesh && !o.material.transparent) o.renderOrder = Math.max(o.renderOrder, 1);
    for (const m of mats) patchMRT(m, skip ? "skip" : "normal");
  });
}

export class InkRenderer {
  constructor(renderer) {
    this.r = renderer;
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
    this.quad.frustumCulled = false;
    this.quadScene = new THREE.Scene();
    this.quadScene.add(this.quad);
    this.prepared = new WeakSet();
    this.clearC = new Float32Array(4);
    this.clearN = new Float32Array([0.5, 0.5, 1.0, 1.0]);
    this.clearD = new Float32Array([1]);
    this.tmpC = new THREE.Color();
    this.resize();
  }

  // Panggil setelah ukuran renderer / pixel ratio berubah.
  resize() {
    const size = this.r.getDrawingBufferSize(new THREE.Vector2());
    if (this.size && this.size.equals(size)) return;
    this.size = size;
    this.rt?.dispose();
    this.rt?.depthTexture?.dispose();
    // 8 bit per kanal (warna disimpan sRGB) = separuh bandwidth target half-float
    const depth = new THREE.DepthTexture(size.x, size.y);
    this.rt = new THREE.WebGLRenderTarget(size.x, size.y, { count: 2, type: THREE.UnsignedByteType, depthTexture: depth });
    this.rt.textures[0].colorSpace = THREE.SRGBColorSpace;
    const u = this.mat.uniforms;
    u.tC.value = this.rt.textures[0];
    u.tN.value = this.rt.textures[1];
    u.tD.value = depth;
    u.res.value.copy(size);
  }

  // Siapkan material adegan untuk MRT. Panggil lagi kalau ada objek baru ditambahkan.
  invalidate(scene) {
    this.prepared.delete(scene);
  }

  render(scene, camera) {
    const r = this.r;
    if (!this.prepared.has(scene)) {
      prepareMRT(scene);
      this.prepared.add(scene);
    }
    this.mat.uniforms.near.value = camera.near;
    this.mat.uniforms.far.value = camera.far;
    const bg = scene.background;
    const autoClear = r.autoClear;
    scene.background = null;
    r.autoClear = false;
    r.setRenderTarget(this.rt);
    // bersihkan tiap target dengan nilainya sendiri (warna langit, normal "menghadap kamera", depth)
    const gl = r.getContext();
    r.state.buffers.color.setMask(true);
    r.state.buffers.depth.setMask(true);
    if (bg && bg.isColor) {
      bg.getRGB(this.tmpC, THREE.ColorManagement.workingColorSpace);
      this.clearC.set([this.tmpC.r, this.tmpC.g, this.tmpC.b, 1]);
    } else this.clearC.fill(0);
    gl.clearBufferfv(gl.COLOR, 0, this.clearC);
    gl.clearBufferfv(gl.COLOR, 1, this.clearN);
    gl.clearBufferfv(gl.DEPTH, 0, this.clearD);
    r.render(scene, camera);
    scene.background = bg;
    r.autoClear = autoClear;
    r.setRenderTarget(null);
    r.render(this.quadScene, this.quadCam);
  }
}
