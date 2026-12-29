// Cahaya lampu jalan & sorot motor tidak pernah berubah, jadi dihitung SEKALI saat game
// dimuat ke tekstur 3D, bukan per piksel tiap frame (7 lampu per piksel -> 3 bacaan tekstur).
// Di Mali-G52 ini beban terbesar: 42 -> 58 fps saat lampu dimatikan.
//
// Isi tekstur: untuk tiap titik di lorong dan 6 arah normal (+x -x +y -y +z -z), cahaya
// toon dari semua lampu statis, dengan rumus yang sama seperti shader three.js.
// Permukaan miring = campuran 3 arah dengan bobot normal².
import * as THREE from "three";
import { LIGHTS_CULLED } from "./comic.js";

const MIN = new THREE.Vector3(-7.5, -0.1, -112);
const SIZE = new THREE.Vector3(15, 6, 124);
const N = [40, 16, 249]; // x, y, z
const RAMP = [60 / 255, 150 / 255, 225 / 255, 1]; // sama dengan gradientMap di comic.js
const MAX = 16; // cahaya di atas ini sudah putih; disimpan 8 bit sebagai sqrt(nilai / MAX)
const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

export const BAKE = {
  uBakeVol: { value: null },
  uBakeMin: { value: MIN },
  uBakeSize: { value: SIZE },
  uHeroPos: { value: new THREE.Vector3() },
  uHeroColor: { value: new THREE.Color(0, 0, 0) },
  uHeroDist: { value: 9 },
  uHeroDecay: { value: 1.2 },
};

const clamp01 = (x) => Math.max(0, Math.min(1, x));
function attenuation(d, cutoff, decay) {
  let a = 1 / Math.max(d ** decay, 0.01);
  if (cutoff > 0) a *= clamp01(1 - (d / cutoff) ** 4) ** 2;
  return a;
}

function bakeVolume(lights) {
  const info = lights.map((l) => {
    const pos = l.getWorldPosition(new THREE.Vector3());
    const col = l.color.clone().multiplyScalar(l.intensity);
    const o = { pos, col, dist: l.distance, decay: l.decay, dir: null };
    if (l.isSpotLight) {
      o.dir = pos.clone().sub(l.target.getWorldPosition(new THREE.Vector3())).normalize();
      o.cos = Math.cos(l.angle);
      o.pen = Math.cos(l.angle * (1 - l.penumbra));
    }
    return o;
  });
  const [nx, ny, nz] = N;
  const data = new Uint8Array(nx * nz * ny * 6 * 4);
  const enc = (v) => Math.round(255 * Math.sqrt(Math.min(1, v / MAX)));
  const acc = new Float64Array(18);
  for (let k = 0; k < ny; k++) {
    const y = MIN.y + (SIZE.y * k) / (ny - 1);
    for (let j = 0; j < nz; j++) {
      const z = MIN.z + (SIZE.z * j) / (nz - 1);
      for (let i = 0; i < nx; i++) {
        const x = MIN.x + (SIZE.x * i) / (nx - 1);
        acc.fill(0);
        for (const l of info) {
          let lx = l.pos.x - x, ly = l.pos.y - y, lz = l.pos.z - z;
          const d = Math.hypot(lx, ly, lz) || 1e-4;
          if (l.dist > 0 && d >= l.dist) continue;
          lx /= d; ly /= d; lz /= d;
          let a = attenuation(d, l.dist, l.decay);
          if (l.dir) {
            const t = clamp01((lx * l.dir.x + ly * l.dir.y + lz * l.dir.z - l.cos) / (l.pen - l.cos));
            a *= t * t * (3 - 2 * t);
          }
          if (a <= 0) continue;
          for (let f = 0; f < 6; f++) {
            const n = DIRS[f];
            const ndl = n[0] * lx + n[1] * ly + n[2] * lz;
            const g = RAMP[Math.max(0, Math.min(3, Math.floor((ndl * 0.5 + 0.5) * 4)))] * a;
            acc[f * 3] += l.col.r * g;
            acc[f * 3 + 1] += l.col.g * g;
            acc[f * 3 + 2] += l.col.b * g;
          }
        }
        for (let f = 0; f < 6; f++) {
          const o = (((f * ny + k) * nz + j) * nx + i) * 4;
          data[o] = enc(acc[f * 3]);
          data[o + 1] = enc(acc[f * 3 + 1]);
          data[o + 2] = enc(acc[f * 3 + 2]);
          data[o + 3] = 255;
        }
      }
    }
  }
  const tex = new THREE.Data3DTexture(data, nx, nz, ny * 6);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

// Shader dunia: blok lampu titik & sorot diganti bacaan tekstur + satu lampu pelari (dinamis).
const BAKED_CHUNK = (() => {
  const s = LIGHTS_CULLED;
  const a = s.indexOf("#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )");
  const b = s.indexOf("#if ( NUM_SUN_LIGHTS > 0 ) && defined( RE_Direct )");
  if (a < 0 || b < a) throw new Error("lights_fragment_begin berubah (panggang)");
  const baked = `{
    vec3 bn = normalize(vBakeN);
    vec3 bp = clamp((vBakeP - uBakeMin) / uBakeSize, 0.0, 1.0);
    float bu = (0.5 + bp.x * ${N[0] - 1}.0) / ${N[0]}.0;
    float bv = (0.5 + bp.z * ${N[2] - 1}.0) / ${N[2]}.0;
    float bw = (0.5 + bp.y * ${N[1] - 1}.0) / ${N[1]}.0;
    // permukaan datar (aspal, tembok) cukup satu bacaan; hanya permukaan miring yang lebih
    vec3 n2 = bn * bn;
    vec3 irr = vec3(0.0);
    vec3 c;
    if (n2.x > 0.02) { c = textureLod(uBakeVol, vec3(bu, bv, ((bn.x >= 0.0 ? 0.0 : 1.0) + bw) / 6.0), 0.0).rgb; irr += c * c * n2.x; }
    if (n2.y > 0.02) { c = textureLod(uBakeVol, vec3(bu, bv, ((bn.y >= 0.0 ? 2.0 : 3.0) + bw) / 6.0), 0.0).rgb; irr += c * c * n2.y; }
    if (n2.z > 0.02) { c = textureLod(uBakeVol, vec3(bu, bv, ((bn.z >= 0.0 ? 4.0 : 5.0) + bw) / 6.0), 0.0).rgb; irr += c * c * n2.z; }
    irr *= ${MAX}.0;
    vec3 hv = uHeroPos - vBakeP;
    float hd = length(hv);
    if (hd < uHeroDist) {
      float q = hd / uHeroDist;
      float fall = clamp(1.0 - q * q * q * q, 0.0, 1.0);
      float att = fall * fall / max(pow(hd, uHeroDecay), 0.01);
      vec3 lv = normalize(mat3(viewMatrix) * hv);
      irr += uHeroColor * att * getGradientIrradiance(geometryNormal, lv);
    }
    reflectedLight.directDiffuse += irr * BRDF_Lambert(material.diffuseColor);
  }
  `;
  return s.slice(0, a) + baked + s.slice(b);
})();

function patch(mat) {
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey.bind(mat);
  mat.userData.baked = true;
  mat.onBeforeCompile = function (sh, r) {
    prev.call(this, sh, r);
    if (!mat.userData.baked) return;
    Object.assign(sh.uniforms, BAKE);
    sh.vertexShader = "varying vec3 vBakeP;\nvarying vec3 vBakeN;\n" + sh.vertexShader.replace(
      "#include <project_vertex>",
      "#include <project_vertex>\nvBakeP = (modelMatrix * vec4(transformed, 1.0)).xyz; vBakeN = mat3(modelMatrix) * objectNormal;",
    );
    if (!sh.fragmentShader.includes(LIGHTS_CULLED)) throw new Error("shader dunia tidak cocok untuk panggang lampu");
    sh.fragmentShader = "varying vec3 vBakeP;\nvarying vec3 vBakeN;\nuniform highp sampler3D uBakeVol;\nuniform vec3 uBakeMin, uBakeSize, uHeroPos, uHeroColor;\nuniform float uHeroDist, uHeroDecay;\n"
      + sh.fragmentShader.replace(LIGHTS_CULLED, BAKED_CHUNK);
  };
  mat.customProgramCacheKey = () => prevKey() + (mat.userData.baked ? "|baked" : "|live");
}

// world: grup benda statis; lights: lampu titik/sorot statis; hero: lampu pelari (bergerak).
export function bakeStaticLights(world, lights, hero) {
  world.updateMatrixWorld(true);
  for (const l of lights) {
    l.updateMatrixWorld(true);
    l.target?.updateMatrixWorld(true);
  }
  BAKE.uBakeVol.value = bakeVolume(lights);
  BAKE.uHeroColor.value.copy(hero.color).multiplyScalar(hero.intensity);
  BAKE.uHeroDist.value = hero.distance;
  BAKE.uHeroDecay.value = hero.decay;
  BAKE.uHeroPos.value = hero.position; // ikut bergerak bersama lampunya
  const mats = new Set();
  world.traverse((o) => { if (o.isMesh && o.material.userData.comic) mats.add(o.material); });
  mats.forEach(patch);
  return {
    // hanya untuk uji performa: false = kembali ke cara lama (semua lampu dihitung per piksel)
    setBaked(on) {
      mats.forEach((m) => { m.userData.baked = on; m.needsUpdate = true; });
    },
  };
}
