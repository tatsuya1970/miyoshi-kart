# データのライセンス

このリポジトリは、**コード**と**データ**で異なるライセンスが適用されます。

| 対象 | ライセンス |
| --- | --- |
| ソースコード（`src/`, `tools/`, `index.html`, 設定ファイル） | MIT（[LICENSE](LICENSE)） |
| 3D 都市データ（`public/data/`, `data/` の PLATEAU 由来のもの） | CC BY 4.0（下記） |
| OpenStreetMap 由来のデータ（`data/osm/`, `data/drawn_route.json`, `data/rail.json` の線形, `data/parks.json` の輪郭） | ODbL 1.0（下記） |
| 経由地の紹介の看板の写真（`public/photos/`） | 写真ごとに異なる（下記。CC0・パブリックドメイン・CC BY・CC BY-SA） |

## 3D 都市データ（PLATEAU）

`public/data/` および `data/` に含まれる 3D 都市データは、以下を加工して作成したものです。

> 出典: 国土交通省「3D都市モデル（Project PLATEAU）三次市（2022年度）」
> https://www.mlit.go.jp/plateau/
> ライセンス: クリエイティブ・コモンズ 表示 4.0 国際 (CC BY 4.0)
> https://creativecommons.org/licenses/by/4.0/deed.ja

加工内容:

| ファイル | 元データ | 加工 |
| --- | --- | --- |
| `public/data/lod2.bin`, `lod2.json` | 建築物モデル `bldg` (LOD2) | CityGML から頂点・UV を抽出し、テクスチャアトラスの座標系へ変換。高さは標高から 150m を引いた値 |
| `public/data/lod2_atlas_*.jpg` | 建築物モデル `bldg` (LOD2) のテクスチャ | 18 棟分の個別画像 36 枚を 496px に縮めて 4096px のアトラス 1 枚へ再配置。航空写真に写らずベタ塗りになっている壁面のみ合成テクスチャへ差し替え |
| `public/data/buildings.json` | 建築物モデル `bldg` (LOD1 Solid) | フットプリントと高さを抽出 |
| `public/data/roads.json` | 交通（道路）モデル `tran` (LOD1) | 道路面ポリゴンを抽出 |
| `public/data/terrain.bin`, `terrain.json` | 地形モデル `dem` (LOD1 TIN) | 5m グリッドの標高マップへリサンプル。標高から 150m を引き、川の水面を判定（判定の手がかりに OSM の川の中心線を使用） |
| `data/course_path.json` | 交通（道路）モデル `tran` (LOD1) | 道路面上を A* 探索して得た走行線。橋の区間は OSM の橋と照合して求めたもの |
| `public/course.geojson`, `.kml`, `.gpx` | 同上 | 走行線を地図用フォーマットへ書き出し |

CC BY 4.0 は再配布・改変・商用利用を許諾しています。本リポジトリのデータを利用する場合は、上記の出典表示を継承してください。

## OpenStreetMap 由来のデータ

> © OpenStreetMap contributors
> https://www.openstreetmap.org/copyright
> ライセンス: Open Data Commons Open Database License (ODbL) 1.0

| ファイル | 使い方 |
| --- | --- |
| `data/osm/miyoshi.json` | 道路・鉄道・川・公園の取得結果（`tools/fetch_osm.mjs`） |
| `data/drawn_route.json` | 経由地を OSM の道路網でつないだ案内線。走行線の探索（A*）の重みにだけ使い、走行線そのものは PLATEAU の道路面の上にある |
| `data/rail.json` | JR 芸備線の線形と駅の位置（`tools/build_rail.mjs`） |
| `data/parks.json` | 公園の輪郭（間引き済み。`tools/build_rail.mjs`） |
| `public/data/terrain.bin` | 川（馬洗川・西城川・江の川・神之瀬川）の中心線を、水面の判定の手がかりに使用 |
| `data/course_path.json` の `bridges` | 橋（巴橋・祝橋・ことぶき橋）の位置と名前 |

## 経由地の紹介の看板の写真（Wikimedia Commons）

地点を通るときに出す紹介の看板（`src/places.ts`）の写真は、Wikimedia Commons の自由ライセンスの写真を使っています。看板の下にも撮影者とライセンスを出しています。

| ファイル | 地点 | 元の写真 | 撮影者 | ライセンス |
| --- | --- | --- | --- | --- |
| `public/photos/station.jpg` | 三次駅 | [Miyoshi Station (Hiroshima), ekisha.jpg](https://commons.wikimedia.org/wiki/File:Miyoshi_Station_%28Hiroshima%29,_ekisha.jpg) | Saigen Jiro | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `public/photos/cityhall.jpg` | 三次市役所 | [三次市役所.jpg](https://commons.wikimedia.org/wiki/File:%E4%B8%89%E6%AC%A1%E5%B8%82%E5%BD%B9%E6%89%80.jpg) | Gungun01 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `public/photos/tomoe.jpg` | 巴橋 | [Tomoe bridge Miyoshi.jpg](https://commons.wikimedia.org/wiki/File:Tomoe_bridge_Miyoshi.jpg) | Ozizo | パブリックドメイン（撮影者による） |
| `public/photos/hondori.jpg` | 三次本通り | [Hiroshima miyoshi town - panoramio.jpg](https://commons.wikimedia.org/wiki/File:Hiroshima_miyoshi_town_-_panoramio.jpg) | 嶋耕作（Panoramio から転載） | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| `public/photos/mononoke.jpg` | 三次もののけミュージアム | [Mononoke museum.jpg](https://commons.wikimedia.org/wiki/File:Mononoke_museum.jpg) | Lumi iori | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `public/photos/ozekiyama.jpg` | 尾関山公園 | [尾関山 Mt.Ozekiyama - panoramio.jpg](https://commons.wikimedia.org/wiki/File:%E5%B0%BE%E9%96%A2%E5%B1%B1_Mt.Ozekiyama_-_panoramio.jpg) | OS6（Panoramio から転載） | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| `public/photos/iwai.jpg` | 祝橋 | [Iwaibashi bridge 1.jpg](https://commons.wikimedia.org/wiki/File:Iwaibashi_bridge_1.jpg) | Lumi iori | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| `public/photos/tokaichi.jpg` | 十日市 | [Route183 Miyoshi Tokaichi.jpg](https://commons.wikimedia.org/wiki/File:Route183_Miyoshi_Tokaichi.jpg) | アッハーラ | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `public/photos/kotobuki.jpg` | ことぶき橋 | このゲームの画面（Commons に写真が無いため） | — | 上の PLATEAU のデータ（CC BY 4.0）から描画したもの |

加工内容: どれも 800×450（16:9）に切り抜いて縮め、JPEG で書き出しています（色や中身は変えていません）。切り抜いた写真は元の写真と同じライセンスです。CC BY-SA の写真を使う場合は、同じライセンスで公開してください。

## PLATEAU・OSM 由来ではない要素

以下はこのリポジトリの独自実装であり、MIT ライセンスの対象です。

- 巴橋のアーチ・鵜飼の舟のモデル（`src/landmarks.ts`）
- 三次駅の駅舎のモデル（`src/station.ts`。Wikimedia Commons の写真を見て起こしたもので、写真そのものは使っていない）。重なる PLATEAU の建物（駅舎 2 棟と付属の建物・跨線橋の階段の塔・駅前広場を囲む上屋）は、データを書き換えずに実行時に描かないようにしている
- 車両・駅のモデル（`src/rail.ts`）
- プロシージャルテクスチャ（`src/textures.ts`）
- カート物理・アイテム・HUD・効果音
