// 経由地の紹介の看板。地点を通るとき、写真と短い紹介文を載せたカードを画面に出す (hud.ts の showPlace)。
//
// 写真は Wikimedia Commons の自由ライセンスのもの (撮影者とライセンスはカードの下と DATA_LICENSE.md に記す)。
// Commons に写真が無いことぶき橋だけはゲーム画面で代えている。どれも 800x450 (16:9) に切り抜いて縮めた
// JPEG で、public/photos/ に置く。キーは data/course.json の経由地の name (日本語)。
import { assetUrl } from './geo';

export interface PlaceInfo {
  /** public/photos/ の中のファイル名 */
  photo: string;
  /** 紹介文 (日本語・英語) */
  ja: string;
  en: string;
  /** 写真の撮影者とライセンス。null はゲーム画面 */
  credit: { by: string; license: string } | null;
}

export const PLACES: Record<string, PlaceInfo> = {
  '三次駅': {
    photo: 'station.jpg',
    ja: 'JR 芸備線の駅。2018 年までは島根県の江津へ向かう三江線もここから出ていた。レースは駅前の国道183号から始まる。',
    en: 'A stop on the JR Geibi Line. Until 2018 the Sanko Line also ran from here to Gotsu in Shimane. The race starts on Route 183 in front of the station.',
    credit: { by: 'Saigen Jiro', license: 'CC0' },
  },
  '三次市役所': {
    photo: 'cityhall.jpg',
    ja: '三次市の市役所。国道375号で北東の角を通る。三次市は 2004 年にまわりの町村と合併して、いまの広い市になった。',
    en: 'Miyoshi City Hall, passed on Route 375. The city took its present size in 2004, when it merged with the surrounding towns and villages.',
    credit: { by: 'Gungun01', license: 'CC BY-SA 4.0' },
  },
  '巴橋': {
    photo: 'tomoe.jpg',
    ja: '馬洗川に架かる朱色のアーチ橋。すぐ下流では、夏の夜に篝火を焚いた鵜飼の舟が出る。',
    en: 'A red arch bridge over the Basen River. On summer nights, cormorant-fishing boats with blazing fire baskets set out just downstream.',
    credit: { by: 'Ozizo', license: 'Public domain' },
  },
  '三次本通り': {
    photo: 'hondori.jpg',
    ja: 'うだつの上がる古い商家が並ぶ、三次町の目抜き通り。辻村寿三郎人形館もこの通りにある。',
    en: 'The main street of the old town, lined with merchant houses topped with udatsu firewalls. The Jusaburo Tsujimura Doll Museum stands here too.',
    credit: { by: '嶋耕作', license: 'CC BY 3.0' },
  },
  '三次もののけミュージアム': {
    photo: 'mononoke.jpg',
    ja: '正式な名前は湯本豪一記念日本妖怪博物館。三次は、三次藩の稲生平太郎が 30 日のあいだ毎晩もののけに出会った「稲生物怪録」の舞台。',
    en: 'Officially the Yumoto Koichi Memorial Japan Yokai Museum. Miyoshi is the setting of the Ino Mononoke Roku, the Edo-period tale of a young samurai who met yokai every night for 30 days.',
    credit: { by: 'Lumi iori', license: 'CC BY-SA 4.0' },
  },
  '尾関山公園': {
    photo: 'ozekiyama.jpg',
    ja: '江の川のほとりの小高い丘の公園。春は桜、秋は紅葉の名所。コースは丘の東の裾を南へ回る。',
    en: 'A hilltop park beside the Gonokawa River, famous for cherry blossom in spring and autumn leaves. The course runs south along the foot of the hill.',
    credit: { by: 'OS6', license: 'CC BY-SA 3.0' },
  },
  '祝橋': {
    photo: 'iwai.jpg',
    ja: '江の川に架かる橋。県道112号で東から西へ渡り、国道54号へ向かう。',
    en: 'A bridge over the Gonokawa River. The course crosses it east to west on Prefectural Route 112, heading for Route 54.',
    credit: { by: 'Lumi iori', license: 'CC BY-SA 3.0' },
  },
  'ことぶき橋': {
    photo: 'kotobuki.jpg',
    ja: '国道183号で江の川を西から東へ渡る橋。渡れば十日市の町、スタート・ゴールの三次駅はもうすぐ。',
    en: 'Route 183 crosses the Gonokawa River here, west to east. On the far side lies Tokaichi, and the start/finish at Miyoshi Station is close.',
    credit: null,
  },
  '十日市': {
    photo: 'tokaichi.jpg',
    ja: '三次駅の西の町。国道183号を東へ抜けると三次駅に戻り、次の周回が始まる。',
    en: 'The district just west of Miyoshi Station. Route 183 runs east through it, back to the station and the next lap.',
    credit: { by: 'アッハーラ', license: 'CC BY-SA 4.0' },
  },
};

export function placePhotoUrl(p: PlaceInfo): string {
  return assetUrl(`photos/${p.photo}`);
}

/** 写真を先に読んでおく (地点を通ったときに、カードの写真が空のまま出ないように) */
export function preloadPlacePhotos(): void {
  for (const p of Object.values(PLACES)) {
    const img = new Image();
    img.decoding = 'async';
    img.src = placePhotoUrl(p);
  }
}
