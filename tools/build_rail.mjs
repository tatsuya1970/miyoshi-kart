// JR 芸備線の線形と公園の輪郭を OSM (data/osm/miyoshi.json) から書き出す。
//   node tools/build_rail.mjs   → data/rail.json (鉄道。landmarks はそのまま残す) と data/parks.json
// 線路は本線 (service の付かない way) だけをつなぎ、地形の範囲で切る。
// 範囲内で渡るのは用水路 (片丘川・北溝川) だけで、江の川・馬洗川の橋梁は範囲の外にある。
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const osm = JSON.parse(readFileSync('data/osm/miyoshi.json', 'utf8')).elements;
// tools/convert_citygml.mjs の BB より少し内側 (地形の外に線路を敷かない)
const BB = { latMin: 34.7935, latMax: 34.8235, lonMin: 132.8265, lonMax: 132.8695 };
const inBB = p => p.lat >= BB.latMin && p.lat <= BB.latMax && p.lon >= BB.lonMin && p.lon <= BB.lonMax;
const key = p => p.lat.toFixed(7) + ',' + p.lon.toFixed(7);

// ---------- 鉄道 ----------
const ways = osm.filter(e => e.type === 'way' && e.tags?.railway === 'rail' && !e.tags.service && /芸備線/.test(e.tags.name ?? ''))
  .map(e => ({ pts: e.geometry.map(p => ({ lat: p.lat, lon: p.lon })), used: false }));
// 端点が一致する way を順につなぐ (西の端から)
ways.sort((a, b) => Math.min(...a.pts.map(p => p.lon)) - Math.min(...b.pts.map(p => p.lon)));
const first = ways[0];
first.used = true;
let chain = first.pts[0].lon <= first.pts[first.pts.length - 1].lon ? [...first.pts] : [...first.pts].reverse();
for (;;) {
  const tail = key(chain[chain.length - 1]);
  const next = ways.find(w => !w.used && (key(w.pts[0]) === tail || key(w.pts[w.pts.length - 1]) === tail));
  if (!next) break;
  next.used = true;
  const pts = key(next.pts[0]) === tail ? next.pts : [...next.pts].reverse();
  chain.push(...pts.slice(1));
}
const unused = ways.filter(w => !w.used).length;
// 範囲内のいちばん長い連続区間
let best = [], cur = [];
for (const p of chain) { if (inBB(p)) cur.push(p); else { if (cur.length > best.length) best = cur; cur = []; } }
if (cur.length > best.length) best = cur;
const path = best.map(p => ({ lat: +p.lat.toFixed(6), lon: +p.lon.toFixed(6) }));
const stations = osm.filter(e => e.type === 'node' && e.tags?.railway === 'station' && inBB(e))
  .map(e => ({ name: e.tags.name, lat: +e.lat.toFixed(6), lon: +e.lon.toFixed(6) }));
console.log(`芸備線: way ${ways.length} 本 (つながらなかった ${unused} 本) → ${path.length} 点, 駅 ${stations.map(s => s.name).join('・')}`);

const prev = existsSync('data/rail.json') ? JSON.parse(readFileSync('data/rail.json', 'utf8')) : {};
writeFileSync('data/rail.json', JSON.stringify({
  comment: '三次市内の鉄道の実在位置 (緯度経度)。線形は OpenStreetMap (ODbL) の JR 芸備線から tools/build_rail.mjs が書き出す。landmarks は手で書く。',
  jr: { name: 'JR 芸備線 (三次駅付近)', trackSpacing: 0, embankment: 0.8, stations, path },
  landmarks: prev.landmarks ?? {},
}, null, 1));

// ---------- 公園 ----------
// 名前のある公園だけ。輪郭は 6m より細かい点を間引く。
// 尾関山公園は桜と紅葉の名所の丘なので木立 (grove) にして多めに植える。
const PARKS = {
  '尾関山公園': { kind: 'grove', trees: 420, note: '江の川に面した丘。桜と紅葉の名所' },
  '若宮公園': { kind: 'lawn', trees: 24, note: '三次駅の南の公園' },
};
const kx = 111320 * Math.cos(34.80 * Math.PI / 180), ky = 110950;
const areas = [];
for (const e of osm) {
  if (e.type !== 'way' || e.tags?.leisure !== 'park' || !PARKS[e.tags.name]) continue;
  if (!e.geometry.every(inBB)) continue;
  const ring = [];
  const g = e.geometry.slice(0, -1); // 閉じた way の最後の点は最初と同じ
  for (const p of g) {
    const q = ring[ring.length - 1];
    if (q && Math.hypot((p.lat - q[0]) * ky, (p.lon - q[1]) * kx) < 6) continue;
    ring.push([+p.lat.toFixed(6), +p.lon.toFixed(6)]);
  }
  const def = PARKS[e.tags.name];
  if (ring.length >= 4) areas.push({ name: e.tags.name, kind: def.kind, trees: def.trees, comment: `${def.note}。輪郭は OpenStreetMap (ODbL) の way ${e.id} を間引いたもの。`, ring });
}
console.log('公園:', areas.map(p => `${p.name} (${p.ring.length} 点)`).join(', '));
writeFileSync('data/parks.json', JSON.stringify({
  comment: '公園の緑地。PLATEAU には公園の輪郭が無いため、OpenStreetMap の公園の輪郭を使う (tools/build_rail.mjs が書き出す)。ring は [緯度, 経度] の閉じない多角形。濠は無いので moat は null。',
  areas,
  moat: null,
}, null, 1));
