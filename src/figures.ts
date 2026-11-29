// もののけと鵜のモデル (どれも独自のデザイン)。
//
// プリミティブに色を焼き込んで 1 つのジオメトリにまとめる (Kit)。1 体を 1〜3 メッシュで描くので、
// 何体並べてもドローコールが増えすぎない。鵜は InstancedMesh で群れごと 1 回で描く (src/ukai.ts)。
//
//   大首             空に浮かぶ大きな老婆の顔
//   一つ目入道       大きな一つ目の坊主
//   からかさおばけ   一本足で跳ねる傘
//   ちょうちんおばけ 口の裂けた提灯
//   鬼火・火の玉     しずく形の炎の絵 (点やスプライトに貼る)
//   鵜               黒い体に長い首、頬の白い鵜飼の鵜 (泳ぐ姿と飛ぶ姿)
//
// 向きはどれもローカルの +z が正面、+y が上。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type V3 = [number, number, number];

/** 部品を並べて 1 つのジオメトリに焼き込む (色は頂点色) */
export class Kit {
  private parts: THREE.BufferGeometry[] = [];

  add(geo: THREE.BufferGeometry, color: number, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 = [1, 1, 1]): this {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...pos),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
      new THREE.Vector3(...scale),
    );
    return this.addMatrix(geo, color, m);
  }

  /** 2 点 a → b を結ぶ円柱 */
  rod(a: V3, b: V3, r: number, color: number, r2 = r, seg = 6): this {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
    const dir = vb.clone().sub(va);
    const len = dir.length() || 1e-3;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.multiplyScalar(1 / len));
    const m = new THREE.Matrix4().compose(va.add(vb).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
    // CylinderGeometry は上が radiusTop。b 側を r2 にする
    return this.addMatrix(new THREE.CylinderGeometry(r2, r, len, seg), color, m);
  }

  private addMatrix(geo: THREE.BufferGeometry, color: number, m: THREE.Matrix4): this {
    const g = geo.clone();
    geo.dispose();
    g.applyMatrix4(m);
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.parts.push(g);
    return this;
  }

  geometry(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts, false);
    for (const p of this.parts) p.dispose();
    this.parts = [];
    if (!g) throw new Error('Kit: ジオメトリをまとめられませんでした');
    return g;
  }
}

/** 陰影の付く部品 (体・衣) */
export const LIT = new THREE.MeshLambertMaterial({ vertexColors: true });
/** 陰影を付けない部品 (光る目・提灯の紙・炎) */
export const GLOW = new THREE.MeshBasicMaterial({ vertexColors: true });

const sphere = (r: number, w = 12, h = 9) => new THREE.SphereGeometry(r, w, h);
const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
}

// ---------------------------------------------------------------- 鵜

const BIRD = 0x1b1d22, BIRD_WING = 0x26241f, CHEEK = 0xe9e4d8, GULAR = 0xe0b23a, BILL = 0x77705c;

/**
 * 鵜の体 (翼を除く)。長さは嘴から尾まで約 2.4 (ローカル単位。置くときに縮尺を掛ける)。
 *   swim: 水面に浮かんで首を立てた姿 (止まっているときもこれ)
 *   fly:  首を前へまっすぐ伸ばした姿
 */
export function cormorantGeometry(pose: 'swim' | 'fly'): THREE.BufferGeometry {
  const k = new Kit();
  if (pose === 'swim') {
    k.add(sphere(0.5), BIRD, [0, 0.12, 0], [0, 0, 0], [0.42, 0.36, 0.95]);
    k.add(box(0.26, 0.05, 0.5), BIRD, [0, 0.2, -0.78], [-0.25, 0, 0]);
    k.rod([0, 0.22, 0.5], [0, 0.85, 0.74], 0.09, BIRD, 0.075);
    const hy = 0.9, hz = 0.82;
    k.add(sphere(0.15), BIRD, [0, hy, hz], [0, 0, 0], [0.9, 0.9, 1.2]);
    for (const s of [1, -1]) k.add(sphere(0.075, 8, 6), CHEEK, [s * 0.085, hy - 0.04, hz + 0.05]);
    k.add(sphere(0.06, 8, 6), GULAR, [0, hy - 0.08, hz + 0.12]);
    k.add(new THREE.ConeGeometry(0.045, 0.34, 6), BILL, [0, hy, hz + 0.26], [Math.PI / 2, 0, 0]);
  } else {
    k.add(sphere(0.5), BIRD, [0, 0, 0], [0, 0, 0], [0.4, 0.32, 1.0]);
    k.add(box(0.3, 0.04, 0.5), BIRD, [0, 0.02, -0.85]);
    k.rod([0, 0.04, 0.45], [0, 0.12, 1.05], 0.085, BIRD, 0.07);
    const hy = 0.14, hz = 1.13;
    k.add(sphere(0.14), BIRD, [0, hy, hz], [0, 0, 0], [0.9, 0.85, 1.25]);
    for (const s of [1, -1]) k.add(sphere(0.07, 8, 6), CHEEK, [s * 0.08, hy - 0.03, hz + 0.04]);
    k.add(new THREE.ConeGeometry(0.042, 0.32, 6), BILL, [0, hy, hz + 0.28], [Math.PI / 2, 0, 0]);
    // 後ろへ流した足
    for (const s of [1, -1]) k.add(box(0.06, 0.04, 0.3), 0x2b2a26, [s * 0.1, -0.12, -0.55]);
  }
  return k.geometry();
}

/** 鵜の翼 1 枚。付け根が原点で +x へ伸びる (反対側は y 軸まわりに半回転して使う) */
export function cormorantWingGeometry(): THREE.BufferGeometry {
  return new Kit()
    .add(box(0.75, 0.04, 0.5), BIRD_WING, [0.375, 0, 0])
    .add(box(0.55, 0.03, 0.34), BIRD_WING, [0.98, 0, -0.06], [0, 0.12, 0])
    .geometry();
}

// ---------------------------------------------------------------- もののけ

const SKIN = 0xe3bf98;

/**
 * 大首。空に浮かぶ老婆の大きな顔 (半径およそ 1。置くときに縮尺を掛ける)。
 * 舌は動かすので別のメッシュ (userData.tongue) にしてある。
 */
export function makeOkubi(): THREE.Group {
  const g = new THREE.Group();
  const k = new Kit();
  k.add(sphere(1, 22, 16), 0xe8d2b4, [0, 0, 0], [0, 0, 0], [1, 1.12, 0.86]);
  // 白髪 (後ろ頭を覆い、ぼさぼさの長い髪が肩まで垂れる)
  k.add(new THREE.SphereGeometry(1.06, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), 0xd9d9d1, [0, 0.08, -0.08], [-0.55, 0, 0], [1.02, 1.1, 0.95]);
  for (let i = 0; i < 22; i++) {
    // 顔の正面 (±55°) を避けて、左右と後ろから垂らす
    const phi = THREE.MathUtils.degToRad(58 + (i / 21) * 244);
    const theta = 0.5 + ((i * 7) % 4) * 0.12;   // 頭頂からの角度
    const out = new THREE.Vector3(Math.sin(theta) * Math.sin(phi), Math.cos(theta) * 1.1, Math.sin(theta) * Math.cos(phi));
    const len = 1.2 + ((i * 37) % 5) * 0.14;
    const tip = out.clone().multiplyScalar(1.25);
    tip.y -= len;
    k.rod([out.x, out.y, out.z], [tip.x, tip.y, tip.z], 0.2, i % 2 ? 0xcfcfc6 : 0xe6e6de, 0.05, 5);
  }
  // 頭のてっぺんのほつれ毛
  for (const [x, z, a] of [[-0.3, 0.1, 0.5], [0.15, -0.1, -0.35], [0.4, 0.05, -0.7], [-0.05, 0.25, 0.15]] as const) {
    k.rod([x, 1.0, z], [x + Math.sin(a) * 0.55, 1.5, z - 0.1], 0.08, 0xe6e6de, 0.02, 4);
  }
  // 額のしわ
  for (const [y, w] of [[0.62, 0.7], [0.5, 0.8], [0.38, 0.55]] as const) k.add(box(w, 0.035, 0.05), 0xb89a7a, [0, y, 0.72 - (0.62 - y) * 0.15]);
  // 眉 (への字) と目
  for (const s of [1, -1]) {
    k.add(box(0.36, 0.07, 0.06), 0x9a9a92, [s * 0.36, 0.33, 0.8], [0, 0, -s * 0.28]);
    k.add(sphere(0.2), 0xfbfaf4, [s * 0.36, 0.13, 0.77], [0, 0, 0], [1, 0.8, 0.55]);
    k.add(sphere(0.1, 10, 8), 0x221a14, [s * 0.33, 0.12, 0.87], [0, 0, 0], [1, 1, 0.5]);
    k.add(sphere(0.16, 10, 8), 0xe7a99a, [s * 0.55, -0.22, 0.66], [0, 0, 0], [1, 0.7, 0.5]);   // 頬
    k.add(sphere(0.2, 10, 8), 0xdcbc9c, [s * 0.98, 0.0, -0.05], [0, 0, 0], [0.4, 0.9, 0.6]);   // 耳
  }
  // 鼻・口・歯 (歯は 2 本だけ)
  k.add(sphere(0.17, 10, 8), 0xdcb894, [0, -0.06, 0.9], [0, 0, 0], [1, 1.1, 0.9]);
  k.add(sphere(0.32, 14, 10), 0x5a1a1f, [0, -0.46, 0.7], [0, 0, 0], [1.3, 0.55, 0.45]);
  k.add(box(0.1, 0.12, 0.06), 0xf4efe0, [-0.14, -0.33, 0.83]);
  k.add(box(0.1, 0.12, 0.06), 0xf4efe0, [0.17, -0.34, 0.82]);
  g.add(mesh(k.geometry(), LIT));
  // 舌 (口の中を支点に揺らす)
  const tongue = new THREE.Group();
  tongue.position.set(0, -0.48, 0.78);
  tongue.add(mesh(new Kit()
    .add(box(0.3, 0.75, 0.08), 0xd5505f, [0, -0.32, 0.05])
    .add(sphere(0.15, 10, 8), 0xd5505f, [0, -0.68, 0.05], [0, 0, 0], [1, 0.8, 0.5])
    .geometry(), LIT));
  g.add(tongue);
  g.userData.tongue = tongue;
  return g;
}

/**
 * 一つ目入道。高さ約 6m の坊主。頭は見ている人のほうを向くので別にしてある (userData.head)。
 */
export function makeHitotsume(): THREE.Group {
  const g = new THREE.Group();
  const ROBE = 0x3a4466, COLLAR = 0xe8e2d0;
  const k = new Kit();
  k.add(new THREE.CylinderGeometry(0.55, 0.95, 4.0, 12), ROBE, [0, 2.0, 0]);
  // 襟 (V 字)
  for (const s of [1, -1]) k.add(box(0.12, 1.1, 0.06), COLLAR, [s * 0.18, 3.55, 0.55], [-0.12, 0, s * 0.42]);
  k.add(new THREE.CylinderGeometry(0.42, 0.42, 0.2, 12), COLLAR, [0, 4.05, 0]);
  // 袖と手
  for (const s of [1, -1]) {
    k.rod([s * 0.5, 3.85, 0], [s * 1.0, 2.75, 0.35], 0.28, ROBE, 0.42, 8);
    k.add(sphere(0.2), SKIN, [s * 1.02, 2.5, 0.45]);
  }
  k.add(new THREE.CylinderGeometry(0.9, 0.9, 0.12, 12), 0x2a3150, [0, 0.06, 0]);   // 裾
  g.add(mesh(k.geometry(), LIT));
  const head = new THREE.Group();
  head.position.set(0, 4.8, 0);
  head.add(mesh(new Kit()
    .add(sphere(0.75, 16, 12), 0xd9a27a, [0, 0, 0], [0, 0, 0], [1, 1.12, 1])
    .add(box(0.9, 0.13, 0.12), 0x2a2020, [0, 0.56, 0.6], [0.25, 0, 0])            // 太い眉
    .add(sphere(0.2, 10, 8), 0x1a1010, [0, 0.12, 0.8], [0, 0, 0], [1, 1, 0.45])    // 瞳
    .add(box(0.55, 0.09, 0.1), 0x6b1d1d, [0, -0.42, 0.66])                          // 口
    .add(sphere(0.14, 8, 6), 0xc98f6a, [0, -0.08, 0.76])                            // 鼻
    .geometry(), LIT));
  // 白目は光らせて遠くからでも目立たせる
  head.add(new THREE.Mesh(new Kit().add(sphere(0.38, 14, 10), 0xffffff, [0, 0.12, 0.6], [0, 0, 0], [1, 0.9, 0.5]).geometry(), GLOW));
  g.add(head);
  g.userData.head = head;
  return g;
}

/**
 * からかさおばけ。閉じた番傘が一本足で跳ねる (高さ約 3.8m、傘の裾の半径 0.8m)。
 * 傘は裾 (y 1.3) から先 (y 3.7) へすぼまる円錐。
 */
export function makeKarakasa(): THREE.Group {
  const g = new THREE.Group();
  const PAPER = 0x8f2f45, BAND = 0xf0e0c0, WOOD = 0xb08a55;
  const BASE = 1.3, TOP = 3.7, R = 0.8;
  const rAt = (y: number) => (R * (TOP - y)) / (TOP - BASE);   // 高さ y での傘の半径
  const k = new Kit();
  k.add(new THREE.ConeGeometry(R, TOP - BASE, 10), PAPER, [0, (BASE + TOP) / 2, 0]);
  // 畳んだ紙のひだ (骨に沿った縦の筋)
  for (let i = 0; i < 10; i++) {
    const a = ((i + 0.5) / 10) * Math.PI * 2;
    k.rod([Math.sin(a) * rAt(BASE + 0.05), BASE + 0.05, Math.cos(a) * rAt(BASE + 0.05)], [Math.sin(a) * 0.04, TOP - 0.1, Math.cos(a) * 0.04], 0.03, 0x6e2234, 0.01, 4);
  }
  k.add(new THREE.TorusGeometry(rAt(1.55), 0.05, 6, 20), BAND, [0, 1.55, 0], [Math.PI / 2, 0, 0]);
  k.add(new THREE.CylinderGeometry(0.05, 0.08, 0.35, 6), 0x222222, [0, TOP + 0.12, 0]);   // 石突き
  // 腕 (骨が 2 本はみ出して手になる)
  for (const s of [1, -1]) {
    k.rod([s * rAt(2.0) * 0.9, 2.0, 0], [s * 1.25, 1.55, 0.25], 0.04, WOOD);
    k.add(sphere(0.1, 8, 6), 0xe5b08a, [s * 1.28, 1.5, 0.27]);
  }
  k.add(new THREE.CylinderGeometry(0.07, 0.07, 1.3, 6), WOOD, [0, 0.75, 0]);               // 柄 (足)
  k.add(sphere(0.2, 10, 8), 0xe5b08a, [0, 0.16, 0.1], [0, 0, 0], [0.9, 0.55, 1.5]);       // 足
  k.add(box(0.34, 0.08, 0.6), 0x5b3d22, [0, 0.04, 0.1]);                                   // 下駄
  // 顔 (正面 +z)。傘の面に沿うよう少し上を向ける
  const tilt = Math.atan(R / (TOP - BASE));
  k.add(sphere(0.12, 10, 8), 0x1a1010, [0, 2.38, rAt(2.38) + 0.1], [-tilt, 0, 0], [1, 1, 0.45]);   // 瞳
  k.add(box(0.42, 0.08, 0.08), 0x3a0d12, [0, 1.85, rAt(1.85) + 0.01], [-tilt, 0, 0]);              // 口
  k.add(box(0.2, 0.75, 0.05), 0xd5505f, [0, 1.5, rAt(1.85) + 0.12], [0.2, 0, 0]);                  // 舌
  g.add(mesh(k.geometry(), LIT));
  g.add(new THREE.Mesh(new Kit().add(sphere(0.25, 12, 9), 0xffffff, [0, 2.38, rAt(2.38) + 0.02], [-tilt, 0, 0], [1, 1, 0.4]).geometry(), GLOW));
  return g;
}

/** ちょうちんおばけ。高さ約 1.8m。紙は光らせる */
export function makeChochin(): THREE.Group {
  const g = new THREE.Group();
  // 紙 (楕円体: 半径 0.6、高さ方向 0.81)
  const glow = new Kit().add(sphere(0.6, 16, 12), 0xffe6b0, [0, 0, 0], [0, 0, 0], [1, 1.35, 1]);
  glow.add(sphere(0.18, 10, 8), 0xffffff, [0, 0.25, 0.53], [0, 0, 0], [1, 1, 0.45]);       // 白目
  g.add(new THREE.Mesh(glow.geometry(), GLOW));
  const k = new Kit();
  for (const y of [-0.62, -0.42, -0.2, 0.2, 0.42, 0.62]) {
    const r = 0.6 * Math.sqrt(Math.max(0, 1 - (y / 0.81) ** 2)) + 0.012;
    k.add(new THREE.TorusGeometry(r, 0.02, 4, 24), 0x8a5a2b, [0, y, 0], [Math.PI / 2, 0, 0]);
  }
  k.add(new THREE.TorusGeometry(0.61, 0.05, 4, 24), 0xb3261e, [0, 0, 0], [Math.PI / 2, 0, 0]);
  for (const s of [1, -1]) k.add(new THREE.CylinderGeometry(0.32, 0.32, 0.14, 14), 0x1d1d1d, [0, s * 0.83, 0]);
  k.rod([0, 0.9, 0], [0, 1.25, 0], 0.025, 0x1d1d1d);
  k.add(new THREE.TorusGeometry(0.08, 0.02, 4, 10), 0x1d1d1d, [0, 1.32, 0]);
  k.add(sphere(0.09, 8, 6), 0x1a1010, [0, 0.25, 0.6], [0, 0, 0], [1, 1, 0.4]);             // 瞳
  k.add(box(0.62, 0.14, 0.08), 0x3a0d12, [0, -0.25, 0.53], [0.3, 0, 0]);                   // 裂けた口
  k.add(box(0.18, 0.62, 0.04), 0xd5505f, [0, -0.6, 0.6], [0.22, 0, 0]);                    // 舌
  g.add(mesh(k.geometry(), LIT));
  return g;
}

/**
 * 鬼火の点。上へ細く伸びる青い炎 (しずく形) に、淡い青のにじみを重ねる。
 * 明るい朝の空の前でも青く見えるよう、芯も白ではなく水色にしてある。
 * 一つ目入道が投げる鬼火も同じ絵 (src/mononoke.ts)。
 */
export function makeOnibiTexture(): THREE.Texture {
  return flameTexture(['rgba(70,150,255,0.45)', 'rgba(40,90,255,0)'],
    ['rgba(205,240,255,1)', 'rgba(110,195,255,0.95)', 'rgba(45,110,240,0.75)', 'rgba(30,70,220,0.2)']);
}

/** ちょうちんおばけが吐く火の玉。鬼火と同じ形の、橙の炎 */
export function makeFireballTexture(): THREE.Texture {
  return flameTexture(['rgba(255,150,50,0.5)', 'rgba(255,90,20,0)'],
    ['rgba(255,250,215,1)', 'rgba(255,200,80,0.95)', 'rgba(245,100,30,0.8)', 'rgba(200,40,20,0.2)']);
}

/** しずく形の炎。halo はにじみの [中心, 外側]、fire は炎の芯から縁への 4 色 */
function flameTexture(halo: [string, string], fire: [string, string, string, string]): THREE.Texture {
  const S = 64;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d')!;
  // にじみ
  const h = x.createRadialGradient(32, 40, 0, 32, 40, 30);
  h.addColorStop(0, halo[0]);
  h.addColorStop(1, halo[1]);
  x.fillStyle = h;
  x.fillRect(0, 0, S, S);
  // 炎 (下が丸く、上がとがる)
  x.beginPath();
  x.moveTo(32, 4);
  x.bezierCurveTo(37, 18, 49, 28, 47, 42);
  x.bezierCurveTo(45, 55, 19, 55, 17, 42);
  x.bezierCurveTo(15, 28, 27, 18, 32, 4);
  x.closePath();
  const f = x.createRadialGradient(32, 42, 0, 32, 38, 22);
  f.addColorStop(0, fire[0]);
  f.addColorStop(0.35, fire[1]);
  f.addColorStop(0.8, fire[2]);
  f.addColorStop(1, fire[3]);
  x.fillStyle = f;
  x.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
