// 実在ランドマーク
//   巴橋     — 馬洗川に架かる朱色のアーチ橋。コースが渡る橋の区間にアーチを立てる
//   (巴橋のすぐ下流の鵜飼は src/ukai.ts、もののけミュージアムのまわりのもののけは src/mononoke.ts)
// 三次市の PLATEAU には LOD3 の建物が無いので独自モデル。
import * as THREE from 'three';
import railData from '../data/rail.json';
import { llToXZ, COURSE_PATH } from './geo';
import type { Track } from './track';

type LandmarkInfo = { name: string; lat: number; lon: number; headingDeg: number; excludeRadius: number };
const LM = (railData as any).landmarks as Record<string, LandmarkInfo>;

/**
 * ランドマークの専用モデルと重なる PLATEAU 建物を除く。
 *
 * tools/convert_citygml.mjs も同じ除外を行うが、あちらはデータ生成時にしか効かない。
 * 生成済みの public/data/ を作り直さずにランドマークを足せるよう、実行時にも判定する。
 * (三次版のランドマークは橋と川の上にあるので excludeRadius はどれも 0。)
 */
export function landmarkBlocksBuilding(ring: number[]): boolean {
  for (const info of Object.values(LM)) {
    if (!info.excludeRadius) continue;
    const [lx, lz] = llToXZ(info.lat, info.lon);
    const r2 = info.excludeRadius * info.excludeRadius;
    for (let k = 0; k + 1 < ring.length; k += 2) {
      const dx = ring[k] - lx, dz = ring[k + 1] - lz;
      if (dx * dx + dz * dz < r2) return true;
    }
  }
  return false;
}

/** 2 点を結ぶ角材 (InstancedMesh 用の行列)。単位の箱 (1×1×1) を伸ばして向ける */
function beam(a: THREE.Vector3, b: THREE.Vector3, thick: number): THREE.Matrix4 {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length() || 1e-3;
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.multiplyScalar(1 / len));
  return new THREE.Matrix4().compose(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), q, new THREE.Vector3(thick, thick, len));
}

/**
 * 巴橋。朱色に塗られたアーチ橋で、三次町と十日市を結ぶ。
 * コースの橋の区間 (course_path.json の bridges) を 3 径間に分け、路面の両脇にアーチの
 * リブを立てて吊り材で桁を吊る。カートが下をくぐるので、横つなぎ材は高い所にだけ入れる。
 */
export function buildTomoeBridge(track: Track): THREE.Group {
  const g = new THREE.Group();
  const span = (COURSE_PATH.bridges ?? []).find(b => b.name === '巴橋');
  if (!span) return g;
  const SPANS = 3, RISE = 13, OFF = track.halfWidth + 1.9;
  const total = span.b - span.a;
  const ribs: THREE.Matrix4[] = [], thin: THREE.Matrix4[] = [];
  const at = (i: number, side: number, up: number) => {
    const k = track.wrap(i);
    return new THREE.Vector3(track.px[k] + track.nx[k] * side * OFF, track.py[k] + up, track.pz[k] + track.nz[k] * side * OFF);
  };
  for (let s = 0; s < SPANS; s++) {
    const i0 = span.a + Math.round((total * s) / SPANS), i1 = span.a + Math.round((total * (s + 1)) / SPANS);
    const rise = (i: number) => { const t = (i - i0) / (i1 - i0); return RISE * 4 * t * (1 - t); };
    for (const side of [1, -1]) {
      for (let i = i0; i < i1; i++) {
        ribs.push(beam(at(i, side, rise(i) + 0.4), at(i + 1, side, rise(i + 1) + 0.4), 0.85));
        // 吊り材 (6m ごと)
        if ((i - i0) % 3 === 0 && rise(i) > 1.2) thin.push(beam(at(i, side, 0.4), at(i, side, rise(i) + 0.4), 0.22));
      }
      // 橋脚の上の親柱
      ribs.push(beam(at(i0, side, -1.2), at(i0, side, 1.6), 1.2));
      if (s === SPANS - 1) ribs.push(beam(at(i1, side, -1.2), at(i1, side, 1.6), 1.2));
    }
    // 上横構 (アーチの高い所だけ。カートの頭上 7m 以上)
    for (let i = i0; i <= i1; i += 4) {
      if (rise(i) < 7.5) continue;
      thin.push(beam(at(i, 1, rise(i) + 0.4), at(i, -1, rise(i) + 0.4), 0.4));
      if (i + 4 <= i1 && rise(i + 4) >= 7.5) thin.push(beam(at(i, 1, rise(i) + 0.4), at(i + 4, -1, rise(i + 4) + 0.4), 0.26));
    }
  }
  const red = new THREE.MeshLambertMaterial({ color: 0xc8352b });
  const box = new THREE.BoxGeometry(1, 1, 1);
  for (const list of [ribs, thin]) {
    const inst = new THREE.InstancedMesh(box, red, list.length);
    list.forEach((m, i) => inst.setMatrixAt(i, m));
    inst.castShadow = true;
    inst.frustumCulled = false;
    g.add(inst);
  }
  console.log(`巴橋: アーチ ${SPANS} 径間 (${total * 2}m)`);
  return g;
}
