// PLATEAU (国土交通省) 三次市 2022 CityGML ダウンロードスクリプト
// 対象: 三次駅〜十日市〜巴橋〜三次町〜尾関山 周辺の 3次メッシュ (2次メッシュ 523216 / 523217)
import { mkdir, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';

const BASE = 'https://assets.cms.plateau.reearth.io/assets/bb/d51961-cfab-4fa1-bba4-c039227f5ec1/34209_miyoshi-shi_city_2022_citygml_4_op/udx';
const OUT = path.resolve('data/citygml');

// 3次メッシュ (523216): 行 5..8 (緯度 34.7917-34.8250), 列 6..9 (経度 132.825-132.875)
// データの無いメッシュは 404 になるので飛ばす
const meshes = [];
for (let r = 5; r <= 8; r++) for (let c = 6; c <= 9; c++) meshes.push(`523216${r}${c}`);

const jobs = [];
for (const m of meshes) {
  jobs.push({ type: 'bldg', url: `${BASE}/bldg/${m}_bldg_6697_op.gml`, file: `${m}_bldg.gml` });
  jobs.push({ type: 'tran', url: `${BASE}/tran/${m}_tran_6697_op.gml`, file: `${m}_tran.gml` });
}
// DEM は 2次メッシュを 4 分割したファイル (00 / 05 / 50 / 55)。
// 市街地は 523216 の北東 (55) に収まる (760MB)。
jobs.push({ type: 'dem', url: `${BASE}/dem/523216_dem_6697_55_op.gml`, file: `523216_dem_55.gml` });

await mkdir(OUT, { recursive: true });

async function download(job) {
  const dest = path.join(OUT, job.file);
  try {
    const s = await stat(dest);
    if (s.size > 1000) { console.log(`skip (exists) ${job.file} ${(s.size / 1e6).toFixed(1)}MB`); return; }
  } catch {}
  const res = await fetch(job.url);
  if (!res.ok) { console.log(`MISSING ${job.file} (${res.status})`); return; }
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(dest, buf);
  console.log(`ok ${job.file} ${(buf.length / 1e6).toFixed(1)}MB`);
}

// 4並列
let i = 0;
async function worker() { while (i < jobs.length) { const j = jobs[i++]; try { await download(j); } catch (e) { console.log(`ERR ${j.file}: ${e.message}`); } } }
await Promise.all([worker(), worker(), worker(), worker()]);
console.log('done');
