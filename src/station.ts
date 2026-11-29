// 三次駅の駅舎 (独自モデル)。北の駅前広場から見た正面の姿を起こす。発走前の演出の背景 (main.ts の introCamera)。
//
// 正面に向かって左 (東) から右 (西) へ:
//   跨線橋        白い屋根の階段で上がる塔と、線路の上を島式ホームへ渡る通路
//   2 階建ての棟  明るい灰色の金属板の壁。2 階に小さな角窓が並び、左の端に濃い灰色の縦の帯
//   入口の棟      濃い灰色の箱。上に「JR 三次駅 MIYOSHI STATION」の看板とガラス、下はガラスの入口。
//                 その後ろに一段高い明るい灰色の箱
//   平屋          ガラスの待合と、灰色の壁の付属の建物
//   ひさし        入口から左へは白い骨組みの勾配屋根、右へは白い平らな屋根 (細い白い柱)
//   駅前          駅の時計の柱と、2 本腕の背の高い街灯
// 形と色は Wikimedia Commons の駅舎の写真 (public/photos/station.jpg) を見て起こしたもの。寸法は
// PLATEAU の LOD1 の駅舎 2 棟 (幅 22m と 25m、奥行き 10m、高さ 7.8m と 8.1m) に合わせ、細部は目分量。
// LOD1 の箱は data/rail.json の excludeBox で消す (src/landmarks.ts の landmarkBlocksBuilding)。
//
// ローカル座標: 原点 = 正面の中心の地面、+z = 正面 (北の駅前広場)、+x = 正面に向かって右 (西)、y = 上。
import * as THREE from 'three';
import type { Terrain } from './terrain';
import { llToXZ } from './geo';
import { LM, yawOfBearing } from './landmarks';

const PANEL = 0xd9dcdf, CHARCOAL = 0x2f3236, WHITE = 0xf2f3f4, LIGHT = 0xc9ccd0, ANNEX = 0xb4b8bb;

/** 絵を描いた CanvasTexture */
function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** 金属板の壁 (縦の細い筋) を ctx の範囲に描く */
function ribbed(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, base: string, step = 6) {
  ctx.fillStyle = base; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(90,96,104,0.18)'; ctx.lineWidth = 1;
  for (let k = x; k < x + w; k += step) { ctx.beginPath(); ctx.moveTo(k + 0.5, y); ctx.lineTo(k + 0.5, y + h); ctx.stroke(); }
}

export function buildMiyoshiStation(terrain: Terrain): THREE.Group {
  const info = LM.miyoshiStation;
  const g = new THREE.Group();
  const [x0, z0] = llToXZ(info.lat, info.lon);
  g.position.set(x0, terrain.groundHeight(x0, z0), z0);
  g.rotation.y = yawOfBearing(info.headingDeg);
  const mat = (color: number) => new THREE.MeshLambertMaterial({ color });
  const panel = mat(PANEL), charcoal = mat(CHARCOAL), white = mat(WHITE), light = mat(LIGHT);
  const glass = new THREE.MeshLambertMaterial({ color: 0x5d7688, emissive: 0x16222c });
  /** 中心 (cx, cy, cz)、大きさ (w, h, d) の箱。材質を 6 面 (+x, -x, +y, -y, +z, -z) で分けられる */
  const box = (w: number, h: number, d: number, m: THREE.Material | THREE.Material[], cx: number, cy: number, cz: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = true; mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  /** 正面 (+z) だけ絵を貼った箱 (左端 x0 から右端 x1、奥 zb から正面 zf、高さ h) */
  const facade = (xa: number, xb: number, zb: number, zf: number, h: number, side: THREE.Material, front: THREE.Material) =>
    box(xb - xa, h, zf - zb, [side, side, side, side, front, side], (xa + xb) / 2, h / 2, (zb + zf) / 2);
  const post = (x: number, z: number, h: number, r = 0.13) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 8), white);
    m.position.set(x, h / 2, z);
    m.castShadow = true;
    g.add(m);
  };

  // ---- 2 階建ての棟 (x = -24.6 .. 0, 高さ 8.2m) ----
  const mainTex = canvasTexture(1024, 344, ctx => {
    ribbed(ctx, 0, 0, 1024, 344, '#dcdfe2');
    // 2 階の小さな角窓の列
    ctx.fillStyle = '#4b5865';
    for (let k = 0; k < 11; k++) ctx.fillRect(150 + k * 78, 92, 26, 30);
    // 1 階の縦長の窓
    for (let k = 0; k < 8; k++) ctx.fillRect(180 + k * 104, 212, 30, 84);
    // 左の端の濃い灰色の縦の帯と、屋上の縁
    ctx.fillStyle = '#2f3236'; ctx.fillRect(0, 0, 84, 344);
    ctx.fillStyle = '#c4c8cc'; ctx.fillRect(0, 0, 1024, 10);
  });
  facade(-24.6, 0, -10, 0, 8.2, panel, new THREE.MeshLambertMaterial({ map: mainTex }));

  // ---- 入口の棟 (濃い灰色、x = 0 .. 11、少し前へ出る) ----
  const entTex = canvasTexture(512, 344, ctx => {
    ctx.fillStyle = '#2f3236'; ctx.fillRect(0, 0, 512, 344);
    // 上: 左はガラス、右は駅名の看板
    ctx.fillStyle = '#7f98aa'; ctx.fillRect(10, 34, 170, 118);
    ctx.strokeStyle = '#d5d9dd'; ctx.lineWidth = 3;
    for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.moveTo(10 + k * 42.5, 34); ctx.lineTo(10 + k * 42.5, 152); ctx.stroke(); }
    // JR のマーク (青の角丸に白抜き)
    ctx.fillStyle = '#1f6fc4'; ctx.beginPath(); ctx.roundRect(214, 62, 64, 46, 8); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold italic 34px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('JR', 246, 86);
    ctx.font = 'bold 58px "Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('三次駅', 292, 86);
    ctx.font = 'bold 20px "Segoe UI", Arial, sans-serif';
    ctx.fillText('MIYOSHI STATION', 296, 130);
    // 下: ガラスの入口と、灰色の壁
    ctx.fillStyle = '#8fa7b6'; ctx.fillRect(16, 200, 300, 144);
    ctx.strokeStyle = '#d5d9dd'; ctx.lineWidth = 4;
    for (let k = 1; k < 5; k++) { ctx.beginPath(); ctx.moveTo(16 + k * 60, 200); ctx.lineTo(16 + k * 60, 344); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(16, 270); ctx.lineTo(316, 270); ctx.stroke();
    ctx.fillStyle = '#c9ccd0'; ctx.fillRect(340, 214, 150, 130);
    ctx.fillStyle = '#e6e8ea'; ctx.fillRect(330, 0, 4, 344);
  });
  facade(0, 11, -9, 0.6, 7.6, charcoal, new THREE.MeshLambertMaterial({ map: entTex }));
  box(11.6, 0.3, 10.2, charcoal, 5.5, 7.75, -4.2);   // 屋根の縁
  // 後ろの一段高い明るい灰色の箱
  box(8, 9.4, 6.5, light, 12, 4.7, -6.3);

  // ---- 平屋: ガラスの待合 (x = 11 .. 24.6) と付属の建物 (x = 24.6 .. 32) ----
  const waitTex = canvasTexture(512, 180, ctx => {
    ctx.fillStyle = '#eceef0'; ctx.fillRect(0, 0, 512, 180);
    ctx.fillStyle = '#7f98aa'; ctx.fillRect(14, 40, 330, 140);
    ctx.strokeStyle = '#d5d9dd'; ctx.lineWidth = 4;
    for (let k = 1; k < 6; k++) { ctx.beginPath(); ctx.moveTo(14 + k * 55, 40); ctx.lineTo(14 + k * 55, 180); ctx.stroke(); }
    ctx.fillStyle = '#9aa1a8'; ctx.fillRect(380, 70, 100, 110);   // 券売機まわりの壁
  });
  facade(11, 24.6, -10, -1, 4.8, white, new THREE.MeshLambertMaterial({ map: waitTex }));
  const annexTex = canvasTexture(256, 150, ctx => {
    ctx.fillStyle = '#b4b8bb'; ctx.fillRect(0, 0, 256, 150);
    ctx.fillStyle = '#3a3532'; ctx.fillRect(98, 46, 56, 104);   // 扉
    ctx.fillStyle = '#56636e';
    for (const x of [22, 190]) ctx.fillRect(x, 50, 44, 32);
  });
  facade(24.6, 32, -10.7, -0.5, 4.2, mat(ANNEX), new THREE.MeshLambertMaterial({ map: annexTex }));

  // ---- 右 (西) のひさし: 白い平らな屋根と細い白い柱 ----
  box(27, 0.35, 5.8, white, 20.5, 4.35, 2.6);
  box(27, 0.6, 0.15, white, 20.5, 4.1, 5.5);   // 正面の縁
  for (const x of [9, 15, 21, 27, 33]) post(x, 5.2, 4.2);

  // ---- 左 (東) のひさし: 白い骨組みの勾配屋根 (広場の側が高い) ----
  const roof = box(36, 0.22, 7.2, new THREE.MeshLambertMaterial({ color: 0xe9ecef, transparent: true, opacity: 0.88 }), -17, 4.8, 3.6);
  roof.rotation.x = -0.12;   // 正面 (+z) の側を高く
  for (let k = 0; k <= 6; k++) box(0.18, 0.4, 7.4, white, -35 + k * 6, 4.6, 3.6).rotation.x = -0.12;   // 骨
  box(36, 0.35, 0.2, white, -17, 5.15, 7.2);
  for (let k = 0; k <= 6; k++) post(-35 + k * 6, 7.0, 5.0);

  // ---- 跨線橋: 階段の塔と、線路の上を島式ホームへ渡る通路 ----
  const towerTex = canvasTexture(128, 256, ctx => {
    ribbed(ctx, 0, 0, 128, 256, '#d4d7da', 8);
    ctx.fillStyle = '#5d7688'; ctx.fillRect(28, 40, 72, 120);
  });
  const towerMat = new THREE.MeshLambertMaterial({ map: towerTex });
  box(5, 10.6, 5, [panel, panel, panel, panel, towerMat, panel], -34, 5.3, -3.5);
  // 通路 (高さ 7.2m の床から上。両側に窓の帯)
  const bridgeTex = canvasTexture(512, 64, ctx => {
    ribbed(ctx, 0, 0, 512, 64, '#d4d7da', 8);
    ctx.fillStyle = '#5d7688';
    for (let k = 0; k < 16; k++) ctx.fillRect(8 + k * 32, 18, 24, 26);
  });
  const bridgeSide = new THREE.MeshLambertMaterial({ map: bridgeTex });
  box(3.4, 3, 34, [bridgeSide, bridgeSide, panel, panel, panel, panel], -34, 8.7, -23);
  box(4.2, 0.3, 34.4, white, -34, 10.35, -23);   // 屋根
  // 島式ホームへ下りる階段の塔
  box(4.4, 10.6, 5, panel, -34, 5.3, -42);
  // 駅前から塔へ上がる階段 (白い勾配屋根つき)
  const stairLen = Math.hypot(10, 7.2), stairAng = Math.atan2(7.2, 10);
  box(2.6, 0.35, stairLen, light, -38, 3.6, 4).rotation.x = stairAng;
  box(3.2, 0.2, stairLen, white, -38, 6.2, 4).rotation.x = stairAng;
  for (const s of [-1, 1]) box(0.08, 1.1, stairLen, white, -38 + s * 1.3, 4.25, 4).rotation.x = stairAng;

  // ---- 駅前: 駅の時計と、2 本腕の街灯 ----
  const dark = mat(0x3b3f44);
  const clockPole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 4.6, 8), dark);
  clockPole.position.set(-21, 2.3, 13); clockPole.castShadow = true; g.add(clockPole);
  const clockTex = canvasTexture(128, 128, ctx => {
    ctx.fillStyle = '#f7f7f2'; ctx.beginPath(); ctx.arc(64, 64, 60, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3b3f44'; ctx.lineWidth = 8; ctx.stroke();
    ctx.lineCap = 'round';
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(64 + Math.sin(a) * 44, 64 - Math.cos(a) * 44); ctx.lineTo(64 + Math.sin(a) * 52, 64 - Math.cos(a) * 52); ctx.stroke();
    }
    // 針は 10 時 10 分 (時計の見本でよく見る形)
    const hand = (a: number, len: number, w: number) => { ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(64, 64); ctx.lineTo(64 + Math.sin(a) * len, 64 - Math.cos(a) * len); ctx.stroke(); };
    hand(-Math.PI / 3, 28, 7);
    hand(Math.PI / 3, 46, 5);
  });
  // 円柱の材質は [側面, 上の面, 下の面]。上の面に文字盤を貼り、正面 (+z) へ向ける
  const face = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.22, 24), [dark, new THREE.MeshLambertMaterial({ map: clockTex }), dark]);
  face.rotation.x = Math.PI / 2;
  face.position.set(-21, 5.2, 13);
  face.castShadow = true;
  g.add(face);
  const lampPole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 11, 8), white);
  lampPole.position.set(-17, 5.5, 16); lampPole.castShadow = true; g.add(lampPole);
  for (const s of [-1, 1]) {
    const arm = box(2.6, 0.12, 0.12, white, -17 + s * 1.2, 10.7 + 0.2, 16);
    arm.rotation.z = s * 0.25;
    box(0.7, 0.18, 0.35, dark, -17 + s * 2.4, 11.2, 16);
  }

  console.log('三次駅: 駅舎 (独自モデル)');
  return g;
}

/**
 * 三次駅の正面の中心 (高さ 4.5m) と、正面の向き・正面に向かって右の向き (水平の単位ベクトル)。
 * 発走前の演出のカメラが使う。
 */
export function miyoshiStationView(terrain: Terrain): { facade: THREE.Vector3; front: THREE.Vector3; right: THREE.Vector3 } {
  const info = LM.miyoshiStation;
  const [x, z] = llToXZ(info.lat, info.lon);
  const yaw = yawOfBearing(info.headingDeg);
  const front = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const facade = new THREE.Vector3(x, terrain.groundHeight(x, z) + 4.5, z);
  return { facade, front, right };
}
