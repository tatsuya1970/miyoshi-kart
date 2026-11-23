// 実在ランドマーク
//   巴橋     — 馬洗川に架かる朱色のアーチ橋。コースが渡る橋の区間にアーチを立てる
//   鵜飼の舟 — 巴橋のすぐ下流、馬洗川の鵜飼 (三次の鵜飼) の鵜舟と屋形船
// 三次市の PLATEAU には LOD3 の建物が無いので、どちらも独自モデル。
import * as THREE from 'three';
import railData from '../data/rail.json';
import { llToXZ, COURSE_PATH, rng } from './geo';
import type { Terrain } from './terrain';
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

/**
 * 鵜飼の舟。三次の鵜飼は馬洗川で行われ、鵜匠の乗る細長い鵜舟と、見物の屋形船が並んで川を下る。
 * 巴橋から見える位置 (data/rail.json の landmarks.ukai) に、流れに沿って浮かべる。
 * 水面と判定されていない所には置かない。
 */
export function buildUkaiBoats(terrain: Terrain): THREE.Group {
  const g = new THREE.Group();
  const info = LM.ukai;
  if (!info) return g;
  const [cx, cz] = llToXZ(info.lat, info.lon);
  const yaw = THREE.MathUtils.degToRad(info.headingDeg); // 流れの向き (北から時計回り)
  const fx = Math.sin(yaw), fz = -Math.cos(yaw);
  const wood = new THREE.MeshLambertMaterial({ color: 0x8a6a45 });
  const dark = new THREE.MeshLambertMaterial({ color: 0x4d3b28 });
  const roofMat = new THREE.MeshLambertMaterial({ color: 0x5f6b72 });
  const lantern = new THREE.MeshBasicMaterial({ color: 0xe8452f });
  const fire = new THREE.MeshBasicMaterial({ color: 0xffa23c });
  const rand = rng(1612);
  let placed = 0;
  // 鵜舟 2 艘を先頭に、屋形船 3 艘が続く
  const plan: { along: number; side: number; yakata: boolean }[] = [
    { along: 34, side: -5, yakata: false }, { along: 22, side: 6, yakata: false },
    { along: 4, side: -7, yakata: true }, { along: -14, side: 5, yakata: true }, { along: -32, side: -4, yakata: true },
  ];
  for (const p of plan) {
    const x = cx + fx * p.along + fz * p.side, z = cz + fz * p.along - fx * p.side;
    if (!terrain.isWater(x, z)) continue;
    const boat = new THREE.Group();
    const L = p.yakata ? 11 : 9, W = p.yakata ? 2.6 : 1.5;
    // 船体 (ローカル +z が舳先)
    const hull = new THREE.Mesh(new THREE.BoxGeometry(W, 0.7, L * 0.72), wood);
    hull.position.y = 0.3;
    boat.add(hull);
    for (const s of [1, -1]) {
      const tip = new THREE.Mesh(new THREE.ConeGeometry(W * 0.5, L * 0.16, 4), wood);
      tip.rotation.x = (s * Math.PI) / 2;
      tip.rotation.y = Math.PI / 4;
      tip.scale.set(1.35, 1, 0.5);
      tip.position.set(0, 0.42, s * L * 0.44);
      boat.add(tip);
    }
    const rim = new THREE.Mesh(new THREE.BoxGeometry(W + 0.2, 0.12, L * 0.72), dark);
    rim.position.y = 0.68;
    boat.add(rim);
    if (p.yakata) {
      // 屋形 (屋根と柱) と提灯
      const roof = new THREE.Mesh(new THREE.BoxGeometry(W + 0.5, 0.18, L * 0.55), roofMat);
      roof.position.y = 2.5;
      boat.add(roof);
      for (const sx of [-1, 1]) for (const sz of [-1, 0, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.8, 0.1), dark);
        post.position.set(sx * W * 0.48, 1.55, sz * L * 0.25);
        boat.add(post);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), lantern);
        lamp.scale.y = 1.3;
        lamp.position.set(sx * (W * 0.48 + 0.12), 2.1, sz * L * 0.25 + 0.7);
        boat.add(lamp);
      }
    } else {
      // 鵜匠の舟: 舳先に篝火
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6), dark);
      pole.position.set(0, 1.4, L * 0.36);
      pole.rotation.x = 0.5;
      boat.add(pole);
      const basket = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 6), fire);
      basket.position.set(0, 2.25, L * 0.36 + 0.55);
      boat.add(basket);
      // 鵜匠 (烏帽子に腰蓑の人影)
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.2, 8), new THREE.MeshLambertMaterial({ color: 0x23262b }));
      body.position.set(0, 1.3, L * 0.12);
      boat.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshLambertMaterial({ color: 0xd9b48f }));
      head.position.set(0, 2.05, L * 0.12);
      boat.add(head);
    }
    boat.position.set(x, terrain.WATER_LEVEL, z);
    boat.rotation.y = Math.atan2(fx, fz) + (rand() - 0.5) * 0.24;
    boat.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
    g.add(boat);
    placed++;
  }
  console.log(`鵜飼の舟: ${placed} 艘`);
  return g;
}
