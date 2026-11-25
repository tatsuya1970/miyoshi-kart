// 鵜飼 — 巴橋のすぐ下流、馬洗川の鵜飼 (三次の鵜飼)。
//
//   鵜舟     鵜匠の乗る細長い舟。舳先の篝火に火の粉が舞い、鵜匠が手縄で鵜を操る。
//            三次の手縄は約 7m と全国一長いといわれるので、鵜は舟の 5〜7m 先を泳がせる
//   屋形船   見物の舟。提灯を下げて鵜舟のあとに続く
//   鵜       舟の前で潜っては浮かぶ。群れで巴橋の上を渡り、アーチの頂では翼を広げて乾かす
//
// 舟と鵜は独自モデル (src/figures.ts)。舟は data/rail.json の landmarks.ukai のまわりに流れに沿って
// 浮かべ、水面と判定されていない所には置かない。鵜はすべて InstancedMesh で、何羽いても体・翼の
// 3 回で描く。どれも見た目だけでカートには当たらない。
import * as THREE from 'three';
import railData from '../data/rail.json';
import { llToXZ, COURSE_PATH, rng } from './geo';
import { cormorantGeometry, cormorantWingGeometry } from './figures';
import type { Terrain } from './terrain';
import type { Track } from './track';

type LandmarkInfo = { lat: number; lon: number; headingDeg: number };

/** 鵜 1 羽の姿勢 (毎フレーム計算して行列にする) */
interface Bird {
  x: number; y: number; z: number;
  yaw: number; pitch: number; roll: number;
  scale: number;
  /** 翼の開き (rad)。null なら畳んで隠す */
  wing: number | null;
  /** 泳ぐ・止まる姿 (swim) か飛ぶ姿 (fly) か */
  fly: boolean;
}

interface Boat {
  obj: THREE.Group;
  yakata: boolean;
  along: number; side: number; phase: number;
  /** 篝火 (鵜舟だけ) */
  fire: THREE.Object3D | null;
  len: number;
}

/** 鵜舟 1 艘が操る鵜の数 (三次は最大 8 羽。見た目の数は控えめに) */
const BIRDS_PER_BOAT = 5;
/** 群れで飛ぶ鵜の数 */
const FLOCK = 7;
/** 火の粉の数 (篝火 1 つあたり) */
const SPARKS = 22;

export class Ukai {
  readonly group = new THREE.Group();
  private boats: Boat[] = [];
  private birds: Bird[] = [];
  private swimBody: THREE.InstancedMesh;
  private flyBody: THREE.InstancedMesh;
  private wings: THREE.InstancedMesh;
  private tethers: THREE.LineSegments;
  private sparks: THREE.Points;
  private sparkLife: Float32Array;
  private time = 0;
  private readonly rand = rng(2061);
  /** 流れの向き (単位ベクトル, xz) と、その左 */
  private fx = 0; private fz = 1;
  private cx = 0; private cz = 0;
  private water: number;
  /** 巴橋の上を回る群れの経路 (中心・軸・高さ) */
  private flight: { x: number; z: number; ux: number; uz: number; vx: number; vz: number; y: number } | null = null;
  /** アーチの頂に止まる鵜 */
  private perches: { x: number; y: number; z: number; yaw: number }[] = [];

  constructor(terrain: Terrain, track: Track) {
    this.water = terrain.WATER_LEVEL;
    const info = (railData as any).landmarks?.ukai as LandmarkInfo | undefined;
    if (info) {
      [this.cx, this.cz] = llToXZ(info.lat, info.lon);
      const yaw = THREE.MathUtils.degToRad(info.headingDeg);   // 流れの向き (北から時計回り)
      this.fx = Math.sin(yaw); this.fz = -Math.cos(yaw);
      this.buildBoats(terrain);
    }
    this.planBridge(track);

    // ---- 鵜 (InstancedMesh) ----
    const nSwim = this.boats.filter(b => !b.yakata).length * BIRDS_PER_BOAT + this.perches.length;
    const nFly = this.flight ? FLOCK : 0;
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const wingMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.swimBody = new THREE.InstancedMesh(cormorantGeometry('swim'), mat, Math.max(1, nSwim));
    this.flyBody = new THREE.InstancedMesh(cormorantGeometry('fly'), mat, Math.max(1, nFly));
    this.wings = new THREE.InstancedMesh(cormorantWingGeometry(), wingMat, Math.max(1, (nSwim + nFly) * 2));
    for (const m of [this.swimBody, this.flyBody, this.wings]) {
      m.castShadow = true;
      m.frustumCulled = false;   // 動き回るので、作ったときの外接球では判定できない
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(m);
    }
    // ---- 手縄 (鵜匠の手から鵜の首へ) ----
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Math.max(1, nSwim) * 6), 3));
    this.tethers = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ color: 0x3a2f22 }));
    this.tethers.frustumCulled = false;
    this.group.add(this.tethers);
    // ---- 篝火の火の粉 ----
    const fires = this.boats.filter(b => b.fire).length;
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Math.max(1, fires * SPARKS) * 3), 3));
    this.sparks = new THREE.Points(sg, new THREE.PointsMaterial({
      color: 0xffb347, size: 0.22, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.sparks.frustumCulled = false;
    this.sparkLife = new Float32Array(fires * SPARKS).map(() => this.rand());
    this.group.add(this.sparks);
    this.update(0);
    console.log(`鵜飼: 舟 ${this.boats.length} 艘 / 鵜 ${nSwim + nFly} 羽`);
  }

  /**
   * 鵜舟 2 艘を先頭に、屋形船 3 艘が続く。along は流れに沿った位置 (下流が正)、side は左右。
   * 巴橋から見下ろせるよう、近いものは橋から 40m ほどの所に来る。
   */
  private buildBoats(terrain: Terrain) {
    const { fx, fz, cx, cz } = this;
    const wood = new THREE.MeshLambertMaterial({ color: 0x8a6a45 });
    const dark = new THREE.MeshLambertMaterial({ color: 0x4d3b28 });
    const roofMat = new THREE.MeshLambertMaterial({ color: 0x5f6b72 });
    const lantern = new THREE.MeshBasicMaterial({ color: 0xe8452f });
    const fireCore = new THREE.MeshBasicMaterial({ color: 0xfff1b0 });
    const fireOuter = new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.85, depthWrite: false });
    const basketMat = new THREE.MeshLambertMaterial({ color: 0x2b2622 });
    const plan: { along: number; side: number; yakata: boolean }[] = [
      { along: 34, side: -6, yakata: false }, { along: 20, side: 7, yakata: false },
      { along: 4, side: -8, yakata: true }, { along: -12, side: 5, yakata: true }, { along: -28, side: -4, yakata: true },
    ];
    for (const p of plan) {
      const x = cx + fx * p.along + fz * p.side, z = cz + fz * p.along - fx * p.side;
      if (!terrain.isWater(x, z)) continue;
      const boat = new THREE.Group();
      const L = p.yakata ? 11 : 9.5, W = p.yakata ? 2.6 : 1.5;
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
      let fire: THREE.Object3D | null = null;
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
        // 鵜匠の舟: 舳先に突き出した竿の先に篝火の籠
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6), dark);
        pole.position.set(0, 1.45, L * 0.36);
        pole.rotation.x = 0.55;
        boat.add(pole);
        fire = new THREE.Group();
        fire.position.set(0, 2.35, L * 0.36 + 0.65);
        const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.26, 0.4, 8, 1, true), basketMat);
        basket.material.side = THREE.DoubleSide;
        fire.add(basket);
        const outer = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.1, 8), fireOuter);
        outer.position.y = 0.55;
        fire.add(outer);
        const core = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 6), fireCore);
        core.position.y = 0.25;
        fire.add(core);
        boat.add(fire);
        // 鵜匠 (烏帽子に腰蓑の人影)。手縄を握る手を少し前へ出す
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.2, 8), new THREE.MeshLambertMaterial({ color: 0x23262b }));
        body.position.set(0, 1.3, L * 0.12);
        boat.add(body);
        const mino = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.46, 0.5, 10), new THREE.MeshLambertMaterial({ color: 0xa88b52 }));
        mino.position.set(0, 1.05, L * 0.12);
        boat.add(mino);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshLambertMaterial({ color: 0xd9b48f }));
        head.position.set(0, 2.05, L * 0.12);
        boat.add(head);
        const eboshi = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.17, 0.4, 8), new THREE.MeshLambertMaterial({ color: 0x15161a }));
        eboshi.position.set(0, 2.36, L * 0.12 - 0.05);
        eboshi.rotation.x = -0.3;
        boat.add(eboshi);
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.7, 6), new THREE.MeshLambertMaterial({ color: 0x23262b }));
        arm.position.set(0.2, 1.55, L * 0.12 + 0.3);
        arm.rotation.x = 1.0;
        boat.add(arm);
      }
      boat.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
      this.group.add(boat);
      this.boats.push({ obj: boat, yakata: p.yakata, along: p.along, side: p.side, phase: this.rand() * Math.PI * 2, fire, len: L });
    }
  }

  /**
   * 巴橋の上を回る群れの経路と、アーチの頂 (止まり木) を求める。
   * 群れは橋の中央を中心に、川に沿って長い楕円を描く。楕円が橋を横切る所は橋脚の真上
   * (3 径間の継ぎ目。アーチが路面まで下りている所) にして、アーチに突っ込まないようにする。
   */
  private planBridge(track: Track) {
    const span = (COURSE_PATH.bridges ?? []).find(b => b.name === '巴橋');
    if (!span) return;
    const mid = track.wrap(Math.round((span.a + span.b) / 2));
    const halfPier = ((span.b - span.a) * 2) / 6;   // 中央から橋脚まで (m)。サンプルは 2m 間隔
    this.flight = {
      x: track.px[mid], z: track.pz[mid],
      ux: track.nx[mid], uz: track.nz[mid],
      vx: track.tx[mid], vz: track.tz[mid],
      y: track.py[mid] + 7.5,
    };
    this.flight.ux *= 85; this.flight.uz *= 85;
    this.flight.vx *= halfPier; this.flight.vz *= halfPier;
    // アーチの頂: landmarks.ts の buildTomoeBridge と同じ寸法 (RISE 13m、路面の端から 1.9m 外)
    const SPANS = 3, RISE = 13, OFF = track.halfWidth + 1.9;
    const total = span.b - span.a;
    const perch: [number, number][] = [[0, 1], [1, -1], [2, 1]];
    for (const [s, side] of perch) {
      const i = track.wrap(span.a + Math.round((total * (s + 0.5)) / SPANS));
      this.perches.push({
        x: track.px[i] + track.nx[i] * side * OFF,
        y: track.py[i] + RISE + 0.4 + 0.42,
        z: track.pz[i] + track.nz[i] * side * OFF,
        // 川のほう (橋の外側) を向く
        yaw: Math.atan2(track.nx[i] * side, track.nz[i] * side),
      });
    }
  }

  update(dt: number) {
    this.time += dt;
    const t = this.time;
    this.birds.length = 0;
    // ---- 舟: 流れに沿ってゆっくり行き来し、波に揺れる ----
    const tetherPos = this.tethers.geometry.attributes.position as THREE.BufferAttribute;
    let tetherN = 0;
    const v = new THREE.Vector3();
    let fireIdx = 0;
    const sparkPos = this.sparks.geometry.attributes.position as THREE.BufferAttribute;
    for (const b of this.boats) {
      const along = b.along + Math.sin(t * 0.13 + b.phase) * 5;
      const x = this.cx + this.fx * along + this.fz * b.side, z = this.cz + this.fz * along - this.fx * b.side;
      const yaw = Math.atan2(this.fx, this.fz) + Math.sin(t * 0.21 + b.phase) * 0.08;
      b.obj.position.set(x, this.water + Math.sin(t * 1.4 + b.phase) * 0.05, z);
      b.obj.rotation.set(Math.sin(t * 0.9 + b.phase) * 0.012, yaw, Math.sin(t * 1.1 + b.phase) * 0.025, 'YXZ');
      b.obj.updateMatrix();
      if (!b.fire) continue;
      // 篝火のゆらぎ
      const fl = 1 + Math.sin(t * 23 + b.phase) * 0.12 + Math.sin(t * 37 + b.phase * 2) * 0.08;
      b.fire.scale.set(1 + (fl - 1) * 0.5, fl, 1 + (fl - 1) * 0.5);
      // 火の粉: 籠から舞い上がって消える
      const fireAt = v.copy(b.fire.position).applyMatrix4(b.obj.matrix);
      for (let k = 0; k < SPARKS; k++) {
        const si = fireIdx * SPARKS + k;
        let life = this.sparkLife[si] + dt * (0.55 + (k % 5) * 0.08);
        if (life >= 1) life -= 1;
        this.sparkLife[si] = life;
        const sw = k * 2.39;
        sparkPos.setXYZ(si,
          fireAt.x + Math.sin(sw) * (0.25 + life * 0.9) + Math.sin(t * 3 + sw) * 0.15 * life,
          fireAt.y + 0.3 + life * 3.2,
          fireAt.z + Math.cos(sw) * (0.25 + life * 0.9));
      }
      fireIdx++;
      // 舟の前を泳ぐ鵜と手縄
      const hand = new THREE.Vector3(0.2, 1.75, b.len * 0.12 + 0.6).applyMatrix4(b.obj.matrix);
      for (let i = 0; i < BIRDS_PER_BOAT; i++) {
        const p = b.phase + i * 1.7;
        const fan = (i / (BIRDS_PER_BOAT - 1) - 0.5) * 2;          // -1 .. 1
        const lx = fan * 3.2 + Math.sin(t * 0.8 + p) * 0.7;
        const lz = b.len * 0.5 + 4.2 + (1 - Math.abs(fan)) * 1.6 + Math.cos(t * 0.6 + p) * 0.8;
        const at = new THREE.Vector3(lx, 0, lz).applyMatrix4(b.obj.matrix);
        // 潜る: 8〜11 秒に一度、頭から沈んで 2 秒ほどで浮かぶ
        const period = 8 + (i % 3) * 1.5;
        const u = ((t + p * 3) % period) / period;
        let dive = 0, pitch = Math.sin(t * 1.3 + p) * 0.05;
        if (u > 0.8) {
          const d = (u - 0.8) / 0.2;
          dive = Math.sin(Math.PI * d) * 1.5;
          pitch = Math.cos(Math.PI * d) * 0.9;
        }
        const bird: Bird = {
          x: at.x, y: this.water - 0.12 - dive, z: at.z,
          yaw: yaw + fan * 0.35 + Math.sin(t * 0.5 + p) * 0.4,
          pitch, roll: 0, scale: 1.5, wing: null, fly: false,
        };
        this.birds.push(bird);
        // 手縄は鵜匠の手から鵜の首の付け根へ (潜っている間は水中へ伸びる)
        tetherPos.setXYZ(tetherN++, hand.x, hand.y, hand.z);
        tetherPos.setXYZ(tetherN++, bird.x, bird.y + 0.45, bird.z);
      }
    }
    tetherPos.needsUpdate = true;
    this.tethers.geometry.setDrawRange(0, tetherN);
    sparkPos.needsUpdate = true;
    // ---- 群れ: 巴橋のまわりを楕円に回る (1 周約 30 秒) ----
    const f = this.flight;
    if (f) {
      for (let i = 0; i < FLOCK; i++) {
        const a = t * 0.21 - i * 0.075;
        // V 字に広がるよう、後ろの鳥ほど左右へずらす
        const off = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 1.6;
        const ca = Math.cos(a), sa = Math.sin(a);
        // 進む向き (楕円の接線)
        const dx = -f.ux * sa + f.vx * ca, dz = -f.uz * sa + f.vz * ca;
        const dl = Math.hypot(dx, dz) || 1;
        const nx = -dz / dl, nz = dx / dl;
        const flap = Math.sin(t * 0.6 + i) > -0.35 ? Math.sin(t * 9 + i * 1.3) * 0.6 : 0.12;   // ときどき滑空
        this.birds.push({
          x: f.x + f.ux * ca + f.vx * sa + nx * off,
          y: f.y + Math.sin(a * 2) * 1.5 + Math.abs(off) * 0.25 + Math.sin(t * 9 + i * 1.3) * 0.08,
          z: f.z + f.uz * ca + f.vz * sa + nz * off,
          yaw: Math.atan2(dx, dz), pitch: 0, roll: -0.18, scale: 1.8, wing: flap, fly: true,
        });
      }
    }
    // ---- アーチの頂で翼を乾かす鵜 ----
    for (const [i, p] of this.perches.entries()) {
      this.birds.push({
        x: p.x, y: p.y, z: p.z, yaw: p.yaw + Math.sin(t * 0.3 + i) * 0.25,
        pitch: -0.1, roll: 0, scale: 1.4, wing: 0.3 + Math.sin(t * 2.2 + i) * 0.06, fly: false,
      });
    }
    this.writeBirds();
  }

  private writeBirds() {
    const m = new THREE.Matrix4(), w = new THREE.Matrix4();
    const q = new THREE.Quaternion(), e = new THREE.Euler();
    const pos = new THREE.Vector3(), scl = new THREE.Vector3();
    const flipY = new THREE.Matrix4().makeRotationY(Math.PI);
    let ns = 0, nf = 0, nw = 0;
    for (const b of this.birds) {
      e.set(b.pitch, b.yaw, b.roll, 'YXZ');
      m.compose(pos.set(b.x, b.y, b.z), q.setFromEuler(e), scl.setScalar(b.scale));
      if (b.fly) this.flyBody.setMatrixAt(nf++, m); else this.swimBody.setMatrixAt(ns++, m);
      if (b.wing === null) continue;   // 泳いでいる鵜は翼を畳んでいる (体に隠れるので描かない)
      for (const side of [1, -1]) {
        // 付け根 (肩) へ移し、反対側は半回転してから羽ばたきの角度だけ持ち上げる
        w.makeTranslation(side * 0.16, b.fly ? 0.06 : 0.25, 0.12);
        if (side < 0) w.multiply(flipY);
        w.multiply(new THREE.Matrix4().makeRotationZ(b.wing));
        this.wings.setMatrixAt(nw++, m.clone().multiply(w));
      }
    }
    this.swimBody.count = ns;
    this.flyBody.count = nf;
    this.wings.count = nw;
    for (const im of [this.swimBody, this.flyBody, this.wings]) im.instanceMatrix.needsUpdate = true;
  }
}
