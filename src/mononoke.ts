// もののけ — 三次もののけミュージアムのまわり (国道375号を南へ下る直線から、尾関山公園の手前まで)。
// 三次は稲生物怪録 (江戸時代、三次藩の稲生平太郎が 30 日のあいだ毎晩もののけに出会った話) の舞台。
//
//   大首             ミュージアムの先で道の上へ降りてきて、通る人を目で追う。
//                    自分のカートが近づくと、うなって身構え、自分の走る車線へ落ちてきて噛みつく
//   一つ目入道       道端に立ち、自分のカートのほうへ顔を向ける。手に鬼火をともして行く先へ放り投げる
//   ちょうちんおばけ 道の両脇に浮かんで揺れる。口から火の玉を吐く
//   からかさおばけ   道端で跳ねる。尾関山へ向かう西向きの直線では 2 体が道を跳んで横切り、
//                    ぶつかるとスピンする (main.ts。気動車との接触と同じ扱い)
//   鬼火             青白い火が漂う
//
// 攻撃 (大首・一つ目入道・ちょうちんおばけ) が狙うのは自分のカートだけで、当たるのも狙った相手だけ
// (オンライン対戦では各自の画面で自分が狙われる。当たったら main.ts が気動車と同じく結果を配る)。
// どれも構え (震える・手や口の火が大きくなる・うなる) のあとに放ち、落ちる所の路面に赤い輪を出す。
// 落ちる所は「いまの車線のまま、いまの加速のまま走ったら着く所」なので、輪を見て車線を変えればよけられる
// (急に速さを変えても外せる)。輪の中の円が広がりきったときに落ちる。どのもののけも 1 周に 1 回だけ。
//
// モデルは src/figures.ts (どれも独自のデザイン)。置き場所は走行線のサンプル番号で決めてあるので、
// コースを変えたら PLAN・ATTACKERS・CROSSERS・OKUBI_IDX を見直すこと (tools/route_vias.json → build_course.mjs)。
import * as THREE from 'three';
import { makeChochin, makeFireballTexture, makeHitotsume, makeKarakasa, makeOkubi, makeOnibiTexture } from './figures';
import { rng } from './geo';
import type { Track } from './track';

type Kind = 'chochin' | 'karakasa' | 'hitotsume';
/** 火の玉を飛ばすもののけ */
type Shooter = 'chochin' | 'hitotsume';
/** 自分のカートを攻撃してくるもののけ */
export type AttackKind = Shooter | 'okubi';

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
/**
 * PLAN のうち、自分のカートを攻撃してくるもの (サンプル番号)。続けざまにならないよう、落ちる所
 * (もののけの 4〜5 サンプル手前) を、ほかの攻撃・大首 (OKUBI_IDX)・道を横切るからかさおばけ (CROSSERS)
 * から 35m 以上離してある
 */
const ATTACKERS = new Set([1158, 1190, 1318, 1338]);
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

/**
 * 火の玉の飛ばし方。windup: 構え (s。手や口の火が大きくなる)、flight: 飛ぶ時間 (s)、arc: 山なりの
 * 高さ (m)、lead: もののけの横を通る何秒前の所に落とすか (s)、size: 火の玉の大きさ (m)。
 * 構え・飛ぶ・lead を足した時間で横を通る所まで来たら構え始める
 */
const SHOT: Record<Shooter, { windup: number; flight: number; arc: number; lead: number; size: number }> = {
  chochin: { windup: 0.5, flight: 0.85, arc: 1.2, lead: 0.15, size: 1.7 },     // 口から吐く (ほぼまっすぐ)
  hitotsume: { windup: 0.75, flight: 1.25, arc: 7, lead: 0.2, size: 2.1 },    // 手の鬼火を山なりに放る
};
/** 火の玉が飛んでいる途中で当たる距離と、道に落ちて弾けたときに巻き込む距離 (m。カートの中心から) */
const FIRE_HIT_R = 1.4, FIRE_SPLASH_R = 2.2;
/** 火の玉が弾けて消えるまで (s) */
const BURST_SEC = 0.35;
/** 火の玉が引く尾の数 */
const TRAIL = 6;
/** 同時に飛ばせる火の玉の数 */
const FIRE_POOL = 3;
/** カートの当たりの中心の高さ (路面から m) */
const KART_MID = 0.9;
/** 大首の攻撃: 構え・落ちる・道に居座って噛みつく・空へ戻るまでの時間 (s) */
const OKUBI_WINDUP = 0.75, OKUBI_DIVE = 0.85, OKUBI_BITE = 0.45, OKUBI_RISE = 1.5;
/** 噛みつくときの顔の中心の高さ (路面から m。顎が路面に着く) と、噛みつく半径 (m。カートの中心まで) */
const OKUBI_BITE_Y = 5.0, OKUBI_BITE_R = 3.8;
/** 攻撃が当たったときのスピンの長さ (s) と、残る速さの割合 (main.ts が使う) */
export const YOKAI_HIT: Record<AttackKind, { spin: number; keep: number }> = {
  okubi: { spin: 1.5, keep: 0.3 },
  chochin: { spin: 1.1, keep: 0.5 },
  hitotsume: { spin: 1.2, keep: 0.45 },
};

/** 鬼火の数と大きさ (m) */
const ONIBI_COUNT = 18, ONIBI_SIZE = 2.2;
/**
 * 鬼火はカメラからこの距離 (m) より近いと薄れ始め、NEAR で消える。点の大きさは距離に
 * 反比例するので、そのままだとカメラの脇を通るときに画面を覆う円になる
 */
const ONIBI_FADE_NEAR = 7, ONIBI_FADE_FAR = 16;

/** 自分のカート (見る人) の位置 */
export interface Viewer { x: number; y: number; z: number; trackIdx: number }
/** もののけに狙われるカート (自分のカート)。Kart がそのまま渡せる */
export interface Foe extends Viewer {
  /** 走行線に沿った距離 (m) と、走行線からの横のずれ (m。+ が track.nx の向き) */
  s: number; lateral: number;
  speed: number; spinTimer: number;
  readonly invincible: boolean;
}
/**
 * 攻撃で起きたこと (main.ts が音・表示・スピンに変える)。
 *   warn:   構えた (大首はうなる。火の玉は手や口に灯る)
 *   launch: 火の玉を放った (大首は出さない)
 *   impact: 道に落ちた・弾けた。外れたときも、むてき中やスピン中に当たったときもこれ
 *   hit:    当たった
 */
export interface AttackEvent { type: 'warn' | 'launch' | 'impact' | 'hit'; kind: AttackKind }

interface Roadside {
  obj: THREE.Group; kind: Kind; yaw: number; baseY: number; phase: number;
  /** 走行線のサンプル番号 */
  idx: number;
  /** 自分のカートを攻撃するか (ATTACKERS)。done はこの周回でもう攻撃したか */
  attack: boolean; done: boolean;
  /** 構えの進み (0〜1) と、放った反動 (1 → 0) */
  charge: number; kick: number;
  /** 火の玉を出す所 (ローカル座標。ちょうちんおばけは口、一つ目入道は道に近いほうの手の上) */
  muzzle: THREE.Vector3;
}
interface Crosser { obj: THREE.Group; idx: number; amp: number; period: number; phase: number; x: number; z: number; bonk: number }
/** 落ちる所の印。赤い輪と、落ちるまでに広がる中の円 */
interface Marker { obj: THREE.Group; ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>; disc: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial> }
interface Fire {
  kind: Shooter;
  src: Roadside | null;
  phase: 'idle' | 'charge' | 'fly' | 'burst';
  t: number;
  /** 飛び立った所・落ちる所 (カートの中心の高さ)・いまの位置・1 コマ前の位置 */
  from: THREE.Vector3; to: THREE.Vector3; p: THREE.Vector3; prev: THREE.Vector3;
  head: THREE.Sprite;
  trail: THREE.Sprite[];
  /** 尾の位置 (新しい順) */
  hist: THREE.Vector3[];
  marker: Marker;
}
type DivePhase = 'none' | 'windup' | 'dive' | 'bite' | 'rise';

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

  // ---- 攻撃 ----
  private fires: Fire[] = [];
  private fireTex: Record<Shooter, THREE.Texture>;
  private events: AttackEvent[] = [];
  /** 狙う相手の当たりの中心 (いま・1 コマ前)。すれ違いを線分どうしで調べるのに使う */
  private foeNow = new THREE.Vector3();
  private foePrev = new THREE.Vector3();
  private hadFoe = false;
  /** 狙う相手の速さ (前のコマ) と加速 (m/s²。ならしたもの)。落ちる所を読むのに使う */
  private foeSpeed = 0;
  private foeAccel = 0;
  // 大首
  private dive: DivePhase = 'none';
  private diveT = 0;
  private windup = 0;
  private diveSec = 0;
  private diveFrom = new THREE.Vector3();
  /** 噛みつく所 (路面) */
  private biteAt = new THREE.Vector3();
  private okubiDone = false;
  private bitten = false;
  private okubiMarker: Marker;
  /** 大首の向き (揺れを足す前)。急に振り向かないよう、ここへ少しずつ寄せる */
  private okubiLook = new THREE.Quaternion();
  private looker = new THREE.Object3D();
  /** 空に浮かんでいるときの大首の位置 */
  private hover = new THREE.Vector3();
  private tmp = new THREE.Vector3();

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
      // 火の玉を出す所。一つ目入道は道に近いほうの手 (figures.ts の手は x = ±1.02, y = 2.5) の少し上
      let muzzle = new THREE.Vector3(0, -0.25, 0.62);
      if (kind === 'hitotsume') {
        obj.updateMatrixWorld();
        const hands = [1, -1].map(h => new THREE.Vector3(h * 1.02, 2.8, 0.5));
        const offRoad = (v: THREE.Vector3) => { const w = obj.localToWorld(v.clone()); return Math.abs(track.nearest(w.x, w.z, i).lateral); };
        muzzle = offRoad(hands[0]) < offRoad(hands[1]) ? hands[0] : hands[1];
      }
      this.roadside.push({
        obj, kind, yaw, baseY, phase: rand() * Math.PI * 2, idx: i,
        attack: kind !== 'karakasa' && ATTACKERS.has(idx), done: false, charge: 0, kick: 0, muzzle,
      });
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
    const onibiTex = makeOnibiTexture();
    this.onibi = new THREE.Points(og, new THREE.PointsMaterial({
      map: onibiTex, size: ONIBI_SIZE, transparent: true, vertexColors: true, depthWrite: false,
    }));
    this.onibi.frustumCulled = false;
    this.group.add(this.onibi);
    this.group.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
    // 攻撃の火の玉と落ちる所の印 (影は落とさないので、上の castShadow より後に作る)
    this.fireTex = { chochin: makeFireballTexture(), hitotsume: onibiTex };
    for (let k = 0; k < FIRE_POOL; k++) this.fires.push(this.makeFire());
    this.okubiMarker = this.makeMarker(OKUBI_BITE_R);
    console.log(`もののけ: ${this.roadside.length + this.crossers.length + 1} 体 (道を横切るからかさおばけ ${this.crossers.length} 体、攻撃してくるもの ${ATTACKERS.size + 1} 体)`);
  }

  /**
   * 動かす。raceTime は道を横切るからかさおばけの位置に使う (オンライン対戦でも各自の画面で
   * ほぼ同じ所にいるように、発走からの時間で決める)。飾りの動きは自分の時計で進める。
   * eye はカメラの位置 (鬼火をカメラの近くで消すのに使う)。
   * foe は攻撃する相手 (自分のカート)。null のあいだ (発走前・ゴール後) は攻撃しない。
   * 返り値はこのコマで攻撃に起きたこと (次に呼ぶまで有効)。
   */
  update(dt: number, raceTime: number, viewer: Viewer, eye: THREE.Vector3, foe: Foe | null = null): readonly AttackEvent[] {
    this.events.length = 0;
    this.time += dt;
    const t = this.time;
    // 道を横切るからかさおばけは、遠くにいても当たり判定に使うので毎回動かす
    this.moveCrossers(dt, raceTime);
    this.group.visible = Math.hypot(viewer.x - this.cx, viewer.z - this.cz) < 800;
    if (!this.group.visible) { this.calm(); return this.events; }
    if (foe) {
      if (!this.hadFoe) { this.foeNow.set(foe.x, foe.y + KART_MID, foe.z); this.foeSpeed = foe.speed; this.foeAccel = 0; }
      this.foePrev.copy(this.foeNow);
      this.foeNow.set(foe.x, foe.y + KART_MID, foe.z);
      if (dt > 0) this.foeAccel += ((foe.speed - this.foeSpeed) / dt - this.foeAccel) * Math.min(1, dt * 4);
      this.foeSpeed = foe.speed;
    }
    this.hadFoe = !!foe;
    // 道端のもののけ
    for (const r of this.roadside) {
      const p = r.phase;
      r.kick = Math.max(0, r.kick - dt * 3);
      if (r.kind === 'chochin') {
        // 構えると膨らんで震え (揺れは止めて相手を向く)、吐いた反動で口を上へ振る
        const c = r.charge, k = r.kick;
        r.obj.position.y = r.baseY + Math.sin(t * 1.2 + p) * 0.3;
        r.obj.rotation.set(
          Math.sin(t * 1.1 + p) * 0.1 - k * 0.4,
          r.yaw + Math.sin(t * 0.5 + p) * 0.3 * (1 - c),
          Math.sin(t * 1.5 + p) * 0.15 + Math.sin(t * 47) * 0.14 * c,
        );
        r.obj.scale.setScalar(1 + c * 0.3 - k * 0.15);
      } else if (r.kind === 'karakasa') {
        const hop = Math.abs(Math.sin(t * Math.PI * 1.4 + p));
        r.obj.position.y = r.baseY + hop * 0.9;
        r.obj.scale.set(1 + (1 - hop) * 0.06, 1 - (1 - hop) * 0.08, 1 + (1 - hop) * 0.06);
        r.obj.rotation.z = Math.sin(t * Math.PI * 0.7 + p) * 0.12;
      } else {
        // 一つ目入道: 体はゆらゆら、頭は見る人のほうへ (首が回りすぎない程度に)。
        // 鬼火を投げるときは後ろへ反って構え、投げると前へのめる
        r.obj.rotation.set(-r.charge * 0.22 + r.kick * 0.3, r.yaw, Math.sin(t * 0.8 + p) * 0.05);
        const head = r.obj.userData.head as THREE.Object3D;
        let d = Math.atan2(viewer.x - r.obj.position.x, viewer.z - r.obj.position.z) - r.yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        const want = THREE.MathUtils.clamp(d, -1.3, 1.3);
        head.rotation.y += (want - head.rotation.y) * Math.min(1, dt * 3);
        head.rotation.x = Math.sin(t * 1.7 + p) * 0.08;
      }
    }
    if (foe) this.aim(foe);
    this.updateFires(dt, foe);
    this.updateOkubi(dt, viewer, foe);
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
    return this.events;
  }

  // ---------------------------------------------------------------- 攻撃

  /** 狙う相手が近づいてきたら構え始める (どのもののけも 1 周に 1 回) */
  private aim(foe: Foe) {
    const v = Math.max(foe.speed, 6);   // 止まりかけでも、すぐ横まで来たら攻撃する
    for (const r of this.roadside) {
      if (!r.attack || r.kind === 'karakasa') continue;
      const d = this.aheadOf(r.idx, foe);
      if (d < -60) r.done = false;   // 通り過ぎたら次の周回に備える
      if (r.done || d <= 0) continue;
      const sh = SHOT[r.kind];
      if (d / v > sh.windup + sh.flight + sh.lead) continue;
      const f = this.fires.find(x => x.phase === 'idle');
      if (!f) continue;
      r.done = true;
      f.kind = r.kind; f.src = r; f.phase = 'charge'; f.t = 0;
      for (const s of [f.head, ...f.trail]) s.material.map = this.fireTex[r.kind];
      f.head.material.opacity = 1;
      f.head.visible = true;
      this.events.push({ type: 'warn', kind: r.kind });
    }
    // 大首: 相手がちょうど真下へ着くときに噛みつくよう、構えと落ちる時間を割り振る。
    // 着くまでの時間は加速も見る (いまの速さで割ったあと、その間に上がる速さとの平均で割り直す)
    const d = this.aheadOf(OKUBI_IDX, foe);
    if (d < -60) this.okubiDone = false;
    const v1 = THREE.MathUtils.clamp(v + this.foeAccel * (d / v), 6, Math.max(v, 60));
    const eta = (2 * d) / (v + v1);
    if (!this.okubiDone && this.dive === 'none' && d > 0 && eta <= OKUBI_WINDUP + OKUBI_DIVE) {
      this.okubiDone = true; this.bitten = false;
      this.dive = 'windup'; this.diveT = 0;
      this.windup = Math.min(OKUBI_WINDUP, eta * 0.45);
      this.diveSec = eta - this.windup;
      const tr = this.track, i = tr.wrap(OKUBI_IDX);
      const hw = tr.halfWidth - 1.5;
      const lat = THREE.MathUtils.clamp(foe.lateral, -hw, hw);
      this.biteAt.set(tr.px[i] + tr.nx[i] * lat, tr.py[i], tr.pz[i] + tr.nz[i] * lat);
      this.showMarker(this.okubiMarker, this.biteAt, i);
      this.events.push({ type: 'warn', kind: 'okubi' });
    }
  }

  private updateFires(dt: number, foe: Foe | null) {
    for (const f of this.fires) {
      if (f.phase === 'idle') continue;
      f.t += dt;
      const sh = SHOT[f.kind];
      const flick = 0.9 + Math.sin(this.time * 31 + f.t * 7) * 0.1;
      if (f.phase === 'charge') {
        // 口や手に火が灯って大きくなる
        const r = f.src!;
        const c = Math.min(1, f.t / sh.windup);
        r.charge = c;
        r.obj.updateMatrixWorld();
        r.obj.localToWorld(f.p.copy(r.muzzle));
        f.head.position.copy(f.p);
        f.head.scale.setScalar(sh.size * (0.25 + 0.75 * c) * flick);
        if (c < 1) continue;
        r.charge = 0;
        if (!foe) { this.rest(f); continue; }
        r.kick = 1;
        const at = this.predict(foe, sh.flight, f.to);
        this.showMarker(f.marker, f.to, at);
        f.to.y += KART_MID;
        f.from.copy(f.p); f.prev.copy(f.p);
        for (const h of f.hist) h.copy(f.p);
        f.phase = 'fly'; f.t = 0;
        this.events.push({ type: 'launch', kind: f.kind });
      } else if (f.phase === 'fly') {
        const u = Math.min(1, f.t / sh.flight);
        f.prev.copy(f.p);
        f.p.lerpVectors(f.from, f.to, u);
        f.p.y += sh.arc * 4 * u * (1 - u);
        // 尾: 古い位置を 1 つずつ後ろへ送る
        const last = f.hist.pop()!;
        f.hist.unshift(last.copy(f.prev));
        f.head.position.copy(f.p);
        f.head.scale.setScalar(sh.size * flick);
        f.trail.forEach((s, k) => {
          const a = 1 - (k + 1) / (TRAIL + 1);
          s.visible = true;
          s.position.copy(f.hist[k]);
          s.scale.setScalar(sh.size * (0.35 + 0.55 * a));
          s.material.opacity = 0.75 * a;
        });
        this.setMarker(f.marker, u);
        let touched = !!foe && this.sweptHit(f.prev, f.p, FIRE_HIT_R);
        if (!touched && u >= 1 && foe) touched = Math.hypot(foe.x - f.to.x, foe.z - f.to.z) < FIRE_SPLASH_R;
        if (touched || u >= 1) {
          f.phase = 'burst'; f.t = 0;
          for (const s of f.trail) s.visible = false;
          const hit = touched && !!foe && foe.spinTimer <= 0 && !foe.invincible;
          this.events.push({ type: hit ? 'hit' : 'impact', kind: f.kind });
        }
      } else {
        // 弾ける: 大きく広がって消える
        const u = Math.min(1, f.t / BURST_SEC);
        f.head.scale.setScalar(sh.size * (1 + u * 2.4));
        f.head.material.opacity = 1 - u;
        this.fadeMarker(f.marker, u);
        if (u >= 1) this.rest(f);
      }
    }
  }

  /** 大首: 空に浮かんで見る人を目で追う。相手が近づくと 構え → 落ちる → 噛みつく → 空へ戻る */
  private updateOkubi(dt: number, viewer: Viewer, foe: Foe | null) {
    const tr = this.track, t = this.time, o = this.okubi;
    // 見る人が手前 260m から通り過ぎて 60m までのあいだだけ降りてくる
    let ahead = tr.wrap(OKUBI_IDX - viewer.trackIdx);
    if (ahead > tr.n / 2) ahead -= tr.n;
    const target = ahead < 130 && ahead > -30 ? OKUBI_LOW : OKUBI_HIGH;
    this.okubiH += (target - this.okubiH) * Math.min(1, dt * (target === OKUBI_LOW ? 1.4 : 0.8));
    const i = tr.wrap(OKUBI_IDX);
    const hover = this.hover.set(tr.px[i], tr.py[i] + this.okubiH + Math.sin(t * 0.9) * 0.6, tr.pz[i]);
    // 狙う相手がいなくなったら (ゴールしたなど) やめて戻る
    if (!foe && (this.dive === 'windup' || this.dive === 'dive' || this.dive === 'bite')) this.startRise();
    let shake = 0, lookK = Math.min(1, dt * 6), chomp = 0;
    let lx = viewer.x, ly = viewer.y + 1.5, lz = viewer.z;
    if (foe) { lx = foe.x; ly = foe.y + 1.5; lz = foe.z; }
    switch (this.dive) {
      case 'none':
        o.position.copy(hover);
        break;
      case 'windup': {
        // 少し伸び上がって震える
        this.diveT += dt;
        const c = Math.min(1, this.diveT / this.windup);
        o.position.copy(hover);
        o.position.y += 2.5 * c * c;
        shake = c;
        this.setMarker(this.okubiMarker, this.diveT / (this.windup + this.diveSec));
        if (this.diveT >= this.windup) { this.diveFrom.copy(o.position); this.dive = 'dive'; this.diveT = 0; }
        break;
      }
      case 'dive': {
        // だんだん速く落ちてくる
        this.diveT += dt;
        const u = Math.min(1, this.diveT / this.diveSec);
        o.position.lerpVectors(this.diveFrom, this.tmp.copy(this.biteAt).setY(this.biteAt.y + OKUBI_BITE_Y), u * u);
        lookK = Math.min(1, dt * 10);
        this.setMarker(this.okubiMarker, (this.windup + this.diveT) / (this.windup + this.diveSec));
        if (u >= 1) {
          // 道に着いたコマから噛みつく
          this.dive = 'bite'; this.diveT = 0;
          this.events.push({ type: 'impact', kind: 'okubi' });
          chomp = this.biteStep(0, foe);
          lookK = 0;
        }
        break;
      }
      case 'bite':
        chomp = this.biteStep(dt, foe);
        lookK = 0;   // 向きは落ちてきたときのまま
        break;
      case 'rise': {
        this.diveT += dt;
        const u = Math.min(1, this.diveT / OKUBI_RISE);
        o.position.lerpVectors(this.diveFrom, hover, THREE.MathUtils.smoothstep(u, 0, 1));
        lookK = Math.min(1, dt * 3);
        lx = viewer.x; ly = viewer.y + 1.5; lz = viewer.z;
        if (u >= 1) this.dive = 'none';
        break;
      }
    }
    o.visible = this.dive !== 'none' || this.okubiH < OKUBI_HIGH - 4;
    if (!o.visible) return;
    if (lookK > 0) {
      this.looker.position.copy(o.position);
      this.looker.lookAt(lx, ly, lz);
      // 降りてきたばかりのときは向きを合わせてから見せる
      if (this.dive === 'none' && this.okubiH > OKUBI_HIGH - 8) this.okubiLook.copy(this.looker.quaternion);
      else this.okubiLook.slerp(this.looker.quaternion, lookK);
    }
    o.quaternion.copy(this.okubiLook);
    o.rotateZ(Math.sin(t * 0.7) * 0.1 + Math.sin(t * 40) * 0.12 * shake);
    if (shake) { o.position.x += Math.sin(t * 37) * 0.35 * shake; o.position.z += Math.cos(t * 29) * 0.35 * shake; }
    const tongue = o.userData.tongue as THREE.Object3D;
    const lick = this.dive === 'none' || this.dive === 'rise' ? 4.5 : 11;
    tongue.rotation.x = 0.2 + Math.sin(t * lick) * 0.35 + chomp * 0.3;
    tongue.rotation.z = Math.sin(t * 2.3) * 0.25;
  }

  /** 道に顎を着けて噛みつく。返り値は口を開け閉めする量 (0〜1) */
  private biteStep(dt: number, foe: Foe | null): number {
    this.diveT += dt;
    const chomp = Math.abs(Math.sin(this.diveT * 26));
    this.okubi.position.copy(this.biteAt).setY(this.biteAt.y + OKUBI_BITE_Y + chomp * 0.4);
    this.fadeMarker(this.okubiMarker, this.diveT / OKUBI_BITE);
    // 1 コマのあいだに通った線分で調べる (fps が低いと 1 コマで 3m 近く進むため)
    if (foe && !this.bitten && this.passedWithin(this.biteAt, OKUBI_BITE_R)) {
      this.bitten = true;
      if (foe.spinTimer <= 0 && !foe.invincible) this.events.push({ type: 'hit', kind: 'okubi' });
    }
    if (this.diveT >= OKUBI_BITE) this.startRise();
    return chomp;
  }

  private startRise() {
    this.diveFrom.copy(this.okubi.position);
    this.dive = 'rise'; this.diveT = 0;
    this.okubiMarker.obj.visible = false;
  }

  /** 遠くへ離れたので、飛んでいる火の玉を消し、大首を空へ戻す */
  private calm() {
    for (const f of this.fires) if (f.phase !== 'idle') { if (f.src) f.src.charge = 0; this.rest(f); }
    if (this.dive !== 'none') { this.dive = 'none'; this.okubiMarker.obj.visible = false; }
    this.hadFoe = false;
  }

  /** 走行線に沿って、foe から idx のもののけまでの距離 (m)。前にいれば正、通り過ぎていれば負 */
  private aheadOf(idx: number, foe: Foe): number {
    const L = this.track.length;
    let d = this.track.ss[this.track.wrap(idx)] - foe.s;
    if (d > L / 2) d -= L; else if (d <= -L / 2) d += L;
    return d;
  }

  /**
   * foe がいまの車線のまま、いまの加速のまま t 秒走ったときにいる路面上の点を out に入れる。
   * 加速を見ないと、曲がり角を出て加速しているカートの後ろに落ちてしまう (鬼火は 1.25 秒飛ぶので 9m ずれる)。
   * 返り値はその点の手前のサンプル番号 (印を路面の傾きに合わせるのに使う)
   */
  private predict(foe: Foe, t: number, out: THREE.Vector3): number {
    const tr = this.track, L = tr.length, n = tr.n;
    const seg = (i: number) => (i + 1 < n ? tr.ss[i + 1] : L) - tr.ss[i];
    let i = foe.trackIdx;
    let rem = foe.s - tr.ss[i];
    if (rem > L / 2) rem -= L; else if (rem < -L / 2) rem += L;
    // 加速した先の速さは、カートの最高速 (加速アイテムなしで 56m/s、コインで少し上がる) を超えない
    const v0 = Math.max(0, foe.speed);
    const v1 = THREE.MathUtils.clamp(v0 + this.foeAccel * t, 0, Math.max(v0, 60));
    rem += ((v0 + v1) / 2) * t;
    while (rem < 0) { i = tr.wrap(i - 1); rem += seg(i); }
    while (rem >= seg(i)) { rem -= seg(i); i = tr.wrap(i + 1); }
    const j = tr.wrap(i + 1), f = rem / (seg(i) || 1);
    const hw = tr.halfWidth - 1.2;
    const lat = THREE.MathUtils.clamp(foe.lateral, -hw, hw);
    const lerp = THREE.MathUtils.lerp;
    const nx = lerp(tr.nx[i], tr.nx[j], f), nz = lerp(tr.nz[i], tr.nz[j], f);
    out.set(lerp(tr.px[i], tr.px[j], f) + nx * lat, lerp(tr.py[i], tr.py[j], f), lerp(tr.pz[i], tr.pz[j], f) + nz * lat);
    return i;
  }

  /** 1 コマのあいだに p0 → p1 と動いた物が、狙う相手 (foePrev → foeNow) に r m より近づいたか */
  private sweptHit(p0: THREE.Vector3, p1: THREE.Vector3, r: number): boolean {
    const a = this.foePrev, b = this.foeNow;
    // 相手から見た位置の、コマの始めと終わり。そのあいだを結ぶ線分と相手 (原点) の距離
    const ax = p0.x - a.x, ay = p0.y - a.y, az = p0.z - a.z;
    const dx = p1.x - b.x - ax, dy = p1.y - b.y - ay, dz = p1.z - b.z - az;
    const l2 = dx * dx + dy * dy + dz * dz;
    const s = l2 > 1e-9 ? THREE.MathUtils.clamp(-(ax * dx + ay * dy + az * dz) / l2, 0, 1) : 0;
    const cx = ax + dx * s, cy = ay + dy * s, cz = az + dz * s;
    return cx * cx + cy * cy + cz * cz < r * r;
  }

  /** 狙う相手がこの 1 コマで通った線分 (foePrev → foeNow) が、地面の上で p から r m 以内を通ったか */
  private passedWithin(p: THREE.Vector3, r: number): boolean {
    const a = this.foePrev, b = this.foeNow;
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
    const s = l2 > 1e-9 ? THREE.MathUtils.clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / l2, 0, 1) : 0;
    return Math.hypot(a.x + dx * s - p.x, a.z + dz * s - p.z) < r;
  }

  private makeFire(): Fire {
    const sprite = () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.fireTex.chochin, transparent: true, depthWrite: false }));
      s.visible = false;
      s.renderOrder = 3;
      this.group.add(s);
      return s;
    };
    const trail: THREE.Sprite[] = [];
    for (let k = 0; k < TRAIL; k++) trail.push(sprite());
    return {
      kind: 'chochin', src: null, phase: 'idle', t: 0,
      from: new THREE.Vector3(), to: new THREE.Vector3(), p: new THREE.Vector3(), prev: new THREE.Vector3(),
      head: sprite(), trail, hist: trail.map(() => new THREE.Vector3()), marker: this.makeMarker(FIRE_SPLASH_R),
    };
  }

  /** 火の玉をしまう */
  private rest(f: Fire) {
    f.phase = 'idle';
    f.src = null;
    f.head.visible = false;
    for (const s of f.trail) s.visible = false;
    f.marker.obj.visible = false;
  }

  private makeMarker(r: number): Marker {
    const mat = (opacity: number) => new THREE.MeshBasicMaterial({
      color: 0xff2a36, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.72, r, 40).rotateX(-Math.PI / 2), mat(0.85));
    const disc = new THREE.Mesh(new THREE.CircleGeometry(r * 0.72, 40).rotateX(-Math.PI / 2), mat(0.32));
    const obj = new THREE.Group();
    obj.add(ring, disc);
    obj.visible = false;
    obj.renderOrder = 2;
    this.group.add(obj);
    return { obj, ring, disc };
  }

  /** 印を路面の (x, z) に、i 番のサンプルの傾きに合わせて置く */
  private showMarker(m: Marker, p: THREE.Vector3, i: number) {
    const tr = this.track, j = tr.wrap(i + 1), k = tr.wrap(i - 1);
    // 前 (tx, dy, tz) と横 (nx, 0, nz) の外積が路面の上向き
    const fx = tr.px[j] - tr.px[k], fy = tr.py[j] - tr.py[k], fz = tr.pz[j] - tr.pz[k];
    const up = this.tmp.set(fy * tr.nz[i], fz * tr.nx[i] - fx * tr.nz[i], -fy * tr.nx[i]).normalize();
    m.obj.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, up);
    m.obj.position.set(p.x, p.y + 0.2, p.z);
    m.obj.visible = true;
    this.setMarker(m, 0);
  }

  /** 落ちるまでの進み u (0〜1)。輪は点滅し、中の円が広がりきったときに落ちる */
  private setMarker(m: Marker, u: number) {
    m.ring.material.opacity = 0.55 + Math.sin(this.time * 18) * 0.3;
    m.disc.material.opacity = 0.32;
    m.disc.scale.setScalar(Math.max(0.02, Math.min(1, u)));
  }

  /** 落ちた後、印を光らせて消す (u は 0〜1) */
  private fadeMarker(m: Marker, u: number) {
    m.disc.scale.setScalar(1);
    m.disc.material.opacity = 0.6 * (1 - u);
    m.ring.material.opacity = 0.9 * (1 - u);
    if (u >= 1) m.obj.visible = false;
  }

  // ---------------------------------------------------------------- からかさおばけ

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
