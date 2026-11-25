// もののけ — 三次もののけミュージアムのまわり (国道375号を南へ下る直線から、尾関山公園の手前まで)。
// 三次は稲生物怪録 (江戸時代、三次藩の稲生平太郎が 30 日のあいだ毎晩もののけに出会った話) の舞台。
//
//   大首             ミュージアムの先で道の上へ降りてきて、通る人を目で追う
//   一つ目入道       道端に立ち、自分のカートのほうへ顔を向ける
//   ちょうちんおばけ 道の両脇に浮かんで揺れる
//   からかさおばけ   道端で跳ねる。尾関山へ向かう西向きの直線では 2 体が道を跳んで横切り、
//                    ぶつかるとスピンする (main.ts。気動車との接触と同じ扱い)
//   鬼火             青白い火が漂う
//
// モデルは src/figures.ts (どれも独自のデザイン)。置き場所は走行線のサンプル番号で決めてあるので、
// コースを変えたら PLAN・CROSSERS・OKUBI_IDX を見直すこと (tools/route_vias.json → build_course.mjs)。
import * as THREE from 'three';
import { makeChochin, makeHitotsume, makeKarakasa, makeOkubi, makeOnibiTexture } from './figures';
import { rng } from './geo';
import type { Track } from './track';

type Kind = 'chochin' | 'karakasa' | 'hitotsume';

/**
 * 道端のもののけ: [種類, 走行線のサンプル番号 (2m 間隔), 左 (+1) / 右 (-1)]。
 * 1150〜1250 がミュージアムの前を南へ下る直線 (左がミュージアム側)、1275〜1400 が尾関山へ向かう
 * 西向きの直線。曲がり角 (1125〜1150, 1250〜1275) は内側が道に掛かるので置かない。
 */
const PLAN: [Kind, number, 1 | -1][] = [
  ['karakasa', 1106, -1],
  ['chochin', 1158, 1], ['chochin', 1176, -1],
  ['hitotsume', 1190, 1],
  ['chochin', 1198, -1], ['karakasa', 1207, -1],
  ['chochin', 1228, 1], ['chochin', 1246, -1],
  ['chochin', 1284, -1],
  ['hitotsume', 1318, 1],
  ['chochin', 1338, -1],
  ['karakasa', 1360, 1],
  ['chochin', 1392, -1],
];
/** 道を跳んで横切るからかさおばけ (アイテムボックスの列 1345 とは重ねない) */
const CROSSERS = [
  { idx: 1294, period: 5.2, phase: 0 },
  { idx: 1378, period: 6.1, phase: 2.1 },
];
/** 大首が降りてくる所 (ミュージアムの看板 1215 の少し先。南へ下る直線の上) */
const OKUBI_IDX = 1238;
/** 大首の大きさ (顔の半径 m) と、降りてきたときの顔の中心の高さ (路面から m) */
const OKUBI_SCALE = 4.6, OKUBI_LOW = 11, OKUBI_HIGH = 46;
/** からかさおばけの当たり判定の半径 (m)。傘の裾の半径 0.8m + カートの半幅と少し */
export const KARAKASA_HIT_R = 1.8;

/** 鬼火の数と大きさ (m) */
const ONIBI_COUNT = 18, ONIBI_SIZE = 2.2;
/**
 * 鬼火はカメラからこの距離 (m) より近いと薄れ始め、NEAR で消える。点の大きさは距離に
 * 反比例するので、そのままだとカメラの脇を通るときに画面を覆う円になる
 */
const ONIBI_FADE_NEAR = 7, ONIBI_FADE_FAR = 16;

/** 自分のカート (見る人) の位置 */
export interface Viewer { x: number; y: number; z: number; trackIdx: number }

interface Roadside { obj: THREE.Group; kind: Kind; yaw: number; baseY: number; phase: number }
interface Crosser { obj: THREE.Group; idx: number; amp: number; period: number; phase: number; x: number; z: number; bonk: number }

export class Mononoke {
  readonly group = new THREE.Group();
  private roadside: Roadside[] = [];
  private crossers: Crosser[] = [];
  private okubi: THREE.Group;
  private okubiH = OKUBI_HIGH;
  private onibi: THREE.Points;
  private onibiBase: Float32Array;
  private time = 0;
  /** 出てくる区間の中心 (遠くにいるあいだは描かない) */
  private cx = 0; private cz = 0;

  constructor(private track: Track) {
    const rand = rng(1749);   // 稲生物怪録の年 (寛延 2 年)
    const side = track.halfWidth + 1.9;   // ガードレール (路面の端 + 1m) の外、建物を除いた帯 (+2.5m) の内
    let sx = 0, sz = 0, cnt = 0;
    for (const [kind, idx, s] of PLAN) {
      const i = track.wrap(idx);
      const lat = s * (kind === 'hitotsume' ? side + 0.4 : side);
      const x = track.px[i] + track.nx[i] * lat, z = track.pz[i] + track.nz[i] * lat;
      // 向き: 道のほうへ、少し手前 (向かってくるカート) 寄り
      const dx = -track.nx[i] * s * 0.75 - track.tx[i] * 0.65, dz = -track.nz[i] * s * 0.75 - track.tz[i] * 0.65;
      const yaw = Math.atan2(dx, dz);
      const obj = kind === 'chochin' ? makeChochin() : kind === 'karakasa' ? makeKarakasa() : makeHitotsume();
      const baseY = track.py[i] + (kind === 'chochin' ? 3.3 : 0);
      obj.position.set(x, baseY, z);
      obj.rotation.y = yaw;
      this.group.add(obj);
      this.roadside.push({ obj, kind, yaw, baseY, phase: rand() * Math.PI * 2 });
      sx += x; sz += z; cnt++;
    }
    for (const c of CROSSERS) {
      const obj = makeKarakasa();
      this.group.add(obj);
      this.crossers.push({ obj, idx: track.wrap(c.idx), amp: track.halfWidth - 0.5, period: c.period, phase: c.phase, x: 0, z: 0, bonk: 0 });
    }
    this.moveCrossers(0, 0);   // 発走前 (タイトル画面) から持ち場に立たせておく
    this.cx = sx / cnt; this.cz = sz / cnt;
    // 大首
    this.okubi = makeOkubi();
    this.okubi.scale.setScalar(OKUBI_SCALE);
    this.okubi.visible = false;
    this.group.add(this.okubi);
    // 鬼火: 区間に沿って道の両脇の上を漂う。
    // 曲がり角の内側に置くと別の向きの路面に寄ってしまうので、走行線全体から離れているか確かめる
    const N = ONIBI_COUNT;
    this.onibiBase = new Float32Array(N * 4);
    for (let k = 0; k < N; k++) {
      let x = 0, y = 0, z = 0;
      for (let tries = 0; tries < 30; tries++) {
        const i = track.wrap(1100 + Math.round((k / N) * 300) + Math.round(rand() * 10));
        const lat = (k % 2 ? 1 : -1) * (track.halfWidth + 3.5 + rand() * 4);
        x = track.px[i] + track.nx[i] * lat; z = track.pz[i] + track.nz[i] * lat;
        y = track.py[i] + 3.5 + rand() * 3;
        if (track.nearest(x, z).dist >= track.halfWidth + 3) break;
      }
      this.onibiBase.set([x, y, z, rand() * Math.PI * 2], k * 4);
    }
    const og = new THREE.BufferGeometry();
    const op = new Float32Array(N * 3);
    for (let k = 0; k < N; k++) op.set(this.onibiBase.subarray(k * 4, k * 4 + 3), k * 3);
    og.setAttribute('position', new THREE.BufferAttribute(op, 3));
    // 1 つずつ明滅させ、カメラに近づいたら消すので、色は RGBA (A が不透明度)
    og.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 4).fill(1), 4));
    // 加算合成にすると明るい朝の空の前で白く飛ぶので、普通の半透明で青い炎として描く
    this.onibi = new THREE.Points(og, new THREE.PointsMaterial({
      map: makeOnibiTexture(), size: ONIBI_SIZE, transparent: true, vertexColors: true, depthWrite: false,
    }));
    this.onibi.frustumCulled = false;
    this.group.add(this.onibi);
    this.group.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
    console.log(`もののけ: ${this.roadside.length + this.crossers.length + 1} 体 (道を横切るからかさおばけ ${this.crossers.length} 体)`);
  }

  /**
   * 動かす。raceTime は道を横切るからかさおばけの位置に使う (オンライン対戦でも各自の画面で
   * ほぼ同じ所にいるように、発走からの時間で決める)。飾りの動きは自分の時計で進める。
   * eye はカメラの位置 (鬼火をカメラの近くで消すのに使う)。
   */
  update(dt: number, raceTime: number, viewer: Viewer, eye: THREE.Vector3) {
    this.time += dt;
    const t = this.time, tr = this.track;
    // 道を横切るからかさおばけは、遠くにいても当たり判定に使うので毎回動かす
    this.moveCrossers(dt, raceTime);
    this.group.visible = Math.hypot(viewer.x - this.cx, viewer.z - this.cz) < 800;
    if (!this.group.visible) return;
    // 道端のもののけ
    for (const r of this.roadside) {
      const p = r.phase;
      if (r.kind === 'chochin') {
        r.obj.position.y = r.baseY + Math.sin(t * 1.2 + p) * 0.3;
        r.obj.rotation.set(Math.sin(t * 1.1 + p) * 0.1, r.yaw + Math.sin(t * 0.5 + p) * 0.3, Math.sin(t * 1.5 + p) * 0.15);
      } else if (r.kind === 'karakasa') {
        const hop = Math.abs(Math.sin(t * Math.PI * 1.4 + p));
        r.obj.position.y = r.baseY + hop * 0.9;
        r.obj.scale.set(1 + (1 - hop) * 0.06, 1 - (1 - hop) * 0.08, 1 + (1 - hop) * 0.06);
        r.obj.rotation.z = Math.sin(t * Math.PI * 0.7 + p) * 0.12;
      } else {
        // 一つ目入道: 体はゆらゆら、頭は見る人のほうへ (首が回りすぎない程度に)
        r.obj.rotation.set(0, r.yaw, Math.sin(t * 0.8 + p) * 0.05);
        const head = r.obj.userData.head as THREE.Object3D;
        let d = Math.atan2(viewer.x - r.obj.position.x, viewer.z - r.obj.position.z) - r.yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        const want = THREE.MathUtils.clamp(d, -1.3, 1.3);
        head.rotation.y += (want - head.rotation.y) * Math.min(1, dt * 3);
        head.rotation.x = Math.sin(t * 1.7 + p) * 0.08;
      }
    }
    // 大首: 見る人が手前 260m から通り過ぎて 60m までのあいだだけ降りてくる
    let ahead = tr.wrap(OKUBI_IDX - viewer.trackIdx);
    if (ahead > tr.n / 2) ahead -= tr.n;
    const target = ahead < 130 && ahead > -30 ? OKUBI_LOW : OKUBI_HIGH;
    this.okubiH += (target - this.okubiH) * Math.min(1, dt * (target === OKUBI_LOW ? 1.4 : 0.8));
    this.okubi.visible = this.okubiH < OKUBI_HIGH - 4;
    if (this.okubi.visible) {
      const i = tr.wrap(OKUBI_IDX);
      this.okubi.position.set(tr.px[i], tr.py[i] + this.okubiH + Math.sin(t * 0.9) * 0.6, tr.pz[i]);
      this.okubi.lookAt(viewer.x, viewer.y + 1.5, viewer.z);
      this.okubi.rotateZ(Math.sin(t * 0.7) * 0.1);
      const tongue = this.okubi.userData.tongue as THREE.Object3D;
      tongue.rotation.x = 0.2 + Math.sin(t * 4.5) * 0.35;
      tongue.rotation.z = Math.sin(t * 2.3) * 0.25;
    }
    // 鬼火: 漂いながら 1 つずつ明滅し、カメラに近いものは薄れて消える
    const pos = this.onibi.geometry.attributes.position as THREE.BufferAttribute;
    const col = this.onibi.geometry.attributes.color as THREE.BufferAttribute;
    const b = this.onibiBase;
    for (let k = 0; k < pos.count; k++) {
      const p = b[k * 4 + 3];
      const x = b[k * 4] + Math.sin(t * 0.6 + p) * 1.2, y = b[k * 4 + 1] + Math.sin(t * 1.3 + p * 2) * 0.6, z = b[k * 4 + 2] + Math.cos(t * 0.5 + p) * 1.2;
      pos.setXYZ(k, x, y, z);
      const near = THREE.MathUtils.smoothstep(Math.hypot(x - eye.x, y - eye.y, z - eye.z), ONIBI_FADE_NEAR, ONIBI_FADE_FAR);
      const flicker = 0.8 + Math.sin(t * 7 + p * 3) * 0.12 + Math.sin(t * 13 + p) * 0.08;
      col.setXYZW(k, 1, 1, 1, flicker * near);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }

  /** 道を跳んで横切るからかさおばけ。左右の端を周期 period 秒で行き来しながら跳ねる */
  private moveCrossers(dt: number, raceTime: number) {
    const tr = this.track;
    for (const c of this.crossers) {
      const w = (2 * Math.PI) / c.period;
      const lat = c.amp * Math.sin(raceTime * w + c.phase);
      const vel = Math.cos(raceTime * w + c.phase);
      c.x = tr.px[c.idx] + tr.nx[c.idx] * lat;
      c.z = tr.pz[c.idx] + tr.nz[c.idx] * lat;
      c.bonk = Math.max(0, c.bonk - dt);
      const hop = Math.abs(Math.sin(raceTime * Math.PI * 2.2 + c.phase)) * 1.1;
      // ぶつかられたら高く跳ね上がって回る
      const bonk = c.bonk > 0 ? Math.sin(Math.PI * (1 - c.bonk)) * 3.5 : 0;
      c.obj.position.set(c.x, tr.py[c.idx] + hop + bonk, c.z);
      // 進む向きへ、少し向かってくるカートのほう
      const s = vel >= 0 ? 1 : -1;
      c.obj.rotation.set(0, Math.atan2(tr.nx[c.idx] * s * 0.8 - tr.tx[c.idx] * 0.6, tr.nz[c.idx] * s * 0.8 - tr.tz[c.idx] * 0.6) + (c.bonk > 0 ? c.bonk * 12 : 0), -s * 0.12);
    }
  }

  /**
   * (x, z) のカートが道を横切るからかさおばけにぶつかったか。ぶつかったら傘は跳ね上がる
   * (跳ね上がっているあいだは、ほかのカートには当たらない)。
   */
  hitKarakasa(x: number, z: number): boolean {
    for (const c of this.crossers) {
      if (c.bonk > 0) continue;
      if ((c.x - x) ** 2 + (c.z - z) ** 2 < KARAKASA_HIT_R ** 2) { c.bonk = 1; return true; }
    }
    return false;
  }
}
