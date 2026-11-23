// ルート計画用の OpenStreetMap データ (道路・鉄道・川・公園) を Overpass API から取る
//   node tools/fetch_osm.mjs   → data/osm/miyoshi.json
// Node の fetch では Overpass に繋がらない環境があったので curl を使う。
// データは © OpenStreetMap contributors (ODbL)。
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const BBOX = '34.780,132.815,34.832,132.900';
// 川 (馬洗川・西城川・江の川) は水面の判定に使う。三次は標高 150m の盆地なので、
// 松江版のように「標高が低ければ水面」とは決められない (tools/convert_citygml.mjs の水面判定)。
const query = `[out:json][timeout:120];(
  way["highway"~"^(trunk|primary|secondary|tertiary|trunk_link|primary_link|secondary_link|tertiary_link|unclassified|residential)$"](${BBOX});
  way["railway"~"rail|light_rail"](${BBOX});
  node["railway"="station"](${BBOX});
  way["natural"="water"](${BBOX});
  relation["natural"="water"](${BBOX});
  way["waterway"~"^(river|riverbank)$"](${BBOX});
  way["leisure"="park"](${BBOX});
  relation["leisure"="park"](${BBOX});
);out geom tags;`;
mkdirSync('data/osm', { recursive: true });
const tmp = 'data/osm/query.txt';
writeFileSync(tmp, query);
execFileSync('curl', ['-s', '-m', '180', '-A', 'citykart-route-planner', '--data-urlencode', `data@${tmp}`, 'https://overpass-api.de/api/interpreter', '-o', 'data/osm/miyoshi.json'], { stdio: 'inherit' });
console.log('data/osm/miyoshi.json を書き出しました');
