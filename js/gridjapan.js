// 日本列島（1.6.0）の決まりと史実：始める町・エリアの開く順番・史実の線・時代のまとめの史実・出典の一覧
// 方針「規則と舞台は史実、選ぶのは自由、史実は答え合わせ」（Code依頼_1.6.0_日本列島.md）。画面に依存しない（テストできるように分けた）
// 史実の値は出典で確かめたものだけを「確かめた」とし、Gemini の調査（G1・G2）だけのものは「未確認」とする
import { JAPAN_NODES } from './japan.js';

export const TOKYO = 'tk-nihonbashi';
export const TOKYO_WARDS = JAPAN_NODES.filter((n) => n.area === '東京市内').map((n) => n.id);

// ---- 始める町（6章）。fact は確かめたものだけ。未確認の町は「年は未確認」とだけ出す ----
export const START_TOWNS = [
  { id: TOKYO, label: '東京（日本橋）', year: 1887, fact: '1887年11月、東京電燈の第二電灯局（茅場町）が開業（直流）。日本の電気事業の始まり', src: 'S1', conf: true },
  { id: 'kobe', label: '神戸', year: 1888, fact: '1888年9月、神戸電灯が開業（栄町発電所 40kW・直流）', src: 'S3', conf: true },
  { id: 'kyoto', label: '京都', year: 1889, fact: '1889年7月、京都電灯が開業（備前島発電所 50kW・直流）', src: 'S3', conf: true },
  { id: 'osaka', label: '大阪', year: 1889, fact: '1889年5月、大阪電灯が開業（西道頓堀発電所 30kW・交流 125Hz）。1897年に幸町で 60Hz の発電機が動き、西日本の 60Hz の始まり', src: 'S1・S2・S3', conf: true },
  { id: 'sendai', label: '仙台', year: 1888, fact: '1888年、三居沢で宮城紡績会社が工場の電灯に水力発電（自家用）', src: 'S8', conf: true },
  { id: 'nagoya', label: '名古屋', year: null, fact: '', src: 'G2', conf: false },
  { id: 'fukuoka', label: '福岡', year: null, fact: '', src: 'G2', conf: false },
  { id: 'sapporo', label: '札幌', year: null, fact: '', src: 'G1', conf: false },
];
export const startOf = (id) => START_TOWNS.find((s) => s.id === id) || null;

// ---- 建てられる範囲（3章）：地点をエリアにまとめ、時代（学習のレベル）でエリアが開く ----
// 史実に合わせて決めた順番（東京から・大阪から）。ほかの町からは、その町 → その町のエリア → 真ん中が 300 km 以内のエリア → 残り
const ORDER_TOKYO = { 東京市内: 1, 関東平野: 2, '相模川・山梨': 2, '鬼怒川・日光': 2, 利根川: 3, '猪苗代・福島': 3, 信越: 3 };
const ORDER_OSAKA = { 関西: 2, '東海・木曽川': 3, '北陸・黒部': 3, '中国・四国': 3 };
export const AREA_NEAR_KM = 300;
// エリアの真ん中（地点 160 のときの固定値・地図の座標＝km。1.39.0 で町を足しても開く順番が変わらないよう固定）
export const AREA_CENTER = new Map([
  ['東京市内', { x: 1060.6, y: 1142.19 }],
  ['関東平野', { x: 1060.05, y: 1106.68 }],
  ['相模川・山梨', { x: 964.76, y: 1162.17 }],
  ['猪苗代・福島', { x: 1089.62, y: 946.57 }],
  ['東北', { x: 1154.96, y: 707.97 }],
  ['信越', { x: 912.67, y: 1037.21 }],
  ['北陸・黒部', { x: 794.66, y: 1070.9 }],
  ['東海・木曽川', { x: 855.11, y: 1173.86 }],
  ['関西', { x: 678.24, y: 1239.54 }],
  ['中国・四国', { x: 451.38, y: 1303.69 }],
  ['九州', { x: 251.7, y: 1471.02 }],
  ['北海道', { x: 1236.35, y: 329.57 }],
  ['鬼怒川・日光', { x: 1048.27, y: 1023.07 }],
  ['利根川', { x: 991.27, y: 1045.95 }],
]);
export const AREAS = [...AREA_CENTER.keys()];
// エリアが開く時代（1〜4）。start：始めた町の id。1.10.0：戦後復興（5）で新しく開くエリアはない（全部 4 までに開く）
export function areaEra(start, area, nodeId = null) {
  const s = JAPAN_NODES.find((n) => n.id === start) || JAPAN_NODES.find((n) => n.id === TOKYO);
  if (s.area === '東京市内') return ORDER_TOKYO[area] || 4;
  if (nodeId === s.id) return 1;
  if (s.id === 'osaka') return ORDER_OSAKA[area] || 4;
  if (area === s.area) return 2;
  const a = AREA_CENTER.get(area), b = AREA_CENTER.get(s.area);
  return a && b && Math.hypot(a.x - b.x, a.y - b.y) <= AREA_NEAR_KM ? 3 : 4;
}
// 水力の地点・大学のキャンパスは、史実の年の時代までは開かない（年のない地点は明治後期）。1.11.0：1955〜1972 年は高度成長（6）、1973 年〜は現代（7）
export function yearEra(year) {
  if (!year) return 2;
  return year <= 1890 ? 1 : year <= 1911 ? 2 : year <= 1925 ? 3 : year <= 1940 ? 4 : year <= 1954 ? 5 : year <= 1972 ? 6 : 7;
}
// 地点が開く時代（1.10.1：炭田はエリアの決まりのまま。1.11.0：大学のキャンパスは史実の年の時代から。1.12.0：原子力・揚水はすべて E5＝6 から。1.13.0：変換所 FC も E5 から）
export function nodeOpenEra(start, n) {
  const e = areaEra(start, n.area, n.id);
  if (n.npp || n.pumped || n.fc) return Math.max(e, 6);
  if (n.geo) return Math.max(e, n.year <= 1990 ? 6 : 7); // 1.72.0
  if (n.ow) return Math.max(e, 7); // 1.82.0
  if (n.campus) return Math.max(e, yearEra(n.year));
  return n.town || n.coal ? e : Math.max(e, yearEra(n.year));
}

// ---- 史実と同じ2地点を線で結んだとき（7章） ----
// id・year・short（1.6.4）：再現した史実の年表に残す鍵・史実の年・短い名前。
// a・b：どちらかの端がこの中なら（向きは問わない）。conf：true＝確かめた／'part'＝一部だけ確かめた／false＝未確認
export const LINE_FACTS = [
  { id: 'komahashi55', year: 1907, short: '駒橋〜早稲田 55 kV 送電', a: ['komahashi'], b: ['tk-waseda'], text: '1907年、駒橋から早稲田へ 55kV・76km で送電（当時の日本で最初の 55kV 送電線）', src: 'S4・S9', conf: true },
  { id: 'shimotaki66', year: 1912, short: '下滝〜東京 66 kV 送電', a: ['shimotaki'], b: TOKYO_WARDS, text: '1912年、下滝から東京へ 66kV で送電を始めた', src: 'S6', conf: true },
  { id: 'inawashiro115', year: 1915, short: '猪苗代第一〜東京 115 kV 長距離送電', a: ['inawashiro1'], b: ['tk-tabata'], text: '1915年、猪苗代第一から東京へ 115kV（約 227km）の長距離送電を始めた（終点と距離は参考）', src: 'S6・G2', conf: 'part' },
  { id: 'nichiden154', year: 1928, short: '日本電力の東京送電幹線 154 kV', a: ['yanagawara', 'kurobe2'], b: TOKYO_WARDS, text: '1928年、日本電力の東京送電幹線 154kV・293.6km', src: 'S6', conf: true },
  { id: 'numakami', year: 1899, short: '沼上〜郡山 高圧の長距離送電', a: ['numakami'], b: ['koriyama'], text: '1899年、日本初の高圧の長距離送電（紡績工場の動力）', src: 'G1', conf: false },
  // 1.10.0 海峡を渡る交流の線（史実モードは関門・中四だけ）
  { id: 'kanmon', year: 1945, short: '関門連絡送電線', a: ['shimonoseki'], b: ['kokura'], text: '1945年、関門連絡送電線が完成し、本州と九州の間で送電を始めた', src: 'S14', conf: true },
  { id: 'chushi', year: 1962, short: '中四幹線（本州〜四国 220 kV）', a: ['hiroshima'], b: ['matsuyama'], text: '1962年10月、中四幹線（220 kV、30万 kW）で本州と四国が結ばれた。最長径間は 2,357 m', src: 'S19・S43', conf: true },
  { id: 'oi-osaka', year: 1924, short: '大井〜大阪 200 km 以上の送電', a: ['oi'], b: ['osaka'], text: '1924年、200km 以上を送電して関西へ', src: 'G1', conf: false },
];
export function lineFact(a, b) {
  return LINE_FACTS.find((f) => (f.a.includes(a) && f.b.includes(b)) || (f.a.includes(b) && f.b.includes(a))) || null;
}
export const confText = (c) => (c === true ? '' : c === 'part' ? '一部は参考' : '参考');
// 出典のうしろに付ける印（出典で確かめたものは何も付けない）：「出典 S1」「出典 G1・参考」
export const confTail = (c) => (confText(c) ? `・${confText(c)}` : '');
export const factText = (f) => `史実：${f.text}${confText(f.conf) ? `（${confText(f.conf)}）` : ''}`;

// ---- 1.10.4 電鉄（路面電車）の史実の順（史実モードの申し込み順と年表） ----
export const TRAM_HISTORY = [
  { id: 'tram-kyoto', town: 'kyoto', year: 1895, short: '京都電気鉄道の開業（日本初の営業電車）', text: '1895年2月1日、京都電気鉄道が伏見線（七条停車場〜下油掛、約 6.7 km）を直流で開業。日本で最初の営業の電車', src: 'S22', conf: true },
  { id: 'tram-nagoya', town: 'nagoya', year: 1898, short: '名古屋電気鉄道の開業', text: '1898年、名古屋電気鉄道が開業', src: 'G2', conf: false },
  { id: 'tram-kawasaki', town: 'kawasaki', year: 1899, short: '大師電気鉄道の開業', text: '1899年1月21日、大師電気鉄道が六郷橋〜大師（約 2 km）を開業。自社の火力発電所の電気で走り、1901年から沿線に電灯も売った', src: 'S23', conf: true },
  { id: 'tram-tokyo', town: 'tk-shiba', year: 1903, short: '東京電車鉄道の開業（品川〜新橋）', text: '1903年8月22日、東京電車鉄道が品川〜新橋に路面電車を開業', src: 'S24', conf: true },
  { id: 'tram-osaka', town: 'osaka', year: 1903, short: '大阪市営路面電車の開業', text: '1903年9月12日、大阪市が花園橋〜築港桟橋に日本で最初の公営の路面電車を開業', src: 'S25', conf: true },
];
export const tramFactOf = (town) => TRAM_HISTORY.find((x) => x.town === town) || null;

// ---- 時代が進んだときのまとめに出す史実（確かめたものだけ。1〜2行） ----
export const ERA_FACTS = {
  2: ['1891年、京都の蹴上で日本初の事業用の水力。1907年、駒橋から東京へ 55kV・76km', '1895年、浅草の火力が 50Hz（ドイツ製）、1897年、大阪の幸町が 60Hz（アメリカ製）。今の東西の周波数の始まり'],
  3: ['1912年、下滝（鬼怒川）から東京へ 66kV', '1915年、猪苗代第一から東京へ 115kV の長距離送電'],
  4: ['1928年、日本電力の東京送電幹線 154kV（293.6km）'],
  // 1.10.0 戦後復興（E4b）。体制の移り変わりは年表と時代のまとめの文だけ（遊びの規則は変えない）
  5: ['1939年、日本発送電が設立。1942年、配電統制令にもとづき 9 配電会社（北海道・東北・北陸・関東・中部・関西・中国・四国・九州）が発足', '1951年5月1日、9 電力会社が発足。1952年、電源開発（株）設立。同じ年、新北陸幹線で日本初の 275 kV 送電'],
  // 1.11.0 高度成長（E5 前半「火主水従」）
  6: [
    '1956年4月、佐久間発電所（35万 kW）が運転を始めた。米国の大型の土木機械を使い、3年でできた',
    '1957年、千葉1号（12.5万 kW）が当時の1台で日本最大の火力。1961年、三重4号が初の重油専焼の火力',
    '1962年、全国の火力の発電量が水力を上回った（火主水従）',
  ],
  // 1.54.0 現代
  7: [
    '1991年から、青森県の竜飛岬に 275 kW の風車 5 基（竜飛ウィンドパーク）',
    '1992年、すべての電力会社が、余った電気を買い取る制度を作った',
    '2018年10月13日、九州本土で太陽光・風力の出力を抑えた。昼の需要 850 万 kW に対し、太陽光だけで 615 万 kW（計画の値）',
  ],
};

// 1.15.0 地点の史実の 2 行目（地点の詳細に出す。japan.js の fact とは別）：{ 地点: [{ year, text, src }] }
export const NODE_FACTS = {
  shimotaki: [{ year: 1918, text: '1918年、下滝から尾久への鬼怒川線で、世界最初の電力線搬送電話の実験', src: 'S44' }],
  sendai: [{ year: 1953, text: '1953年3月、東北電力が仙台〜会津若松でマイクロ波の保安通信を実用化（2 GHz 帯・144 km・23回線。無人中継所 3 か所は国内初）', src: 'S45' }],
  aizu: [{ year: 1953, text: '1953年3月、東北電力が仙台〜会津若松でマイクロ波の保安通信を実用化（2 GHz 帯・144 km・23回線。無人中継所 3 か所は国内初）', src: 'S45' }, { year: 2012, text: '2012年7月、間伐材をおもに燃やすバイオマス火力（5,700 kW）が運転を始めた。年に約 6 万 t の木を使う', src: 'S81' }],
  // 1.85.0 木質バイオマス
  muroran: [{ year: 2020, text: '2020年5月、おもにパームヤシの殻を燃やすバイオマス火力（7.49万 kW）が運転を始めた', src: 'S83' }],
  tomakomai: [{ year: 2026, text: '2026年2月、輸入の木質ペレットを燃やすバイオマス火力（5万 kW）が運転を始めた', src: 'S84' }],
  yatsushiro: [{ year: 2024, text: '2024年6月、輸入の木質ペレットなどを燃やすバイオマス火力（7.5万 kW）が運転を始めた', src: 'S85' }],
  // 1.72.0 地熱：近くにある、ほかの地熱発電所
  'hatchobaru-geo': [{ year: 1967, text: '1967年8月、すぐ近くの大岳で、熱水の混じる井戸から蒸気を分けて使う日本初の地熱発電所が運転を始めた（1.25万 kW）', src: 'S63・S68' }],
  // 1.82.0 洋上風力：近くの、早い時期の洋上の風車と、海底ケーブル
  'ishikari-ow': [{ year: 2004, text: '2004年、日本海側の瀬棚港の防波堤の内側（水深 13 m）で、600 kW の風車 2 基が運転を始めた。日本で最初の洋上の風車', src: 'S69・S80' }],
  'akita-ow': [{ year: 2004, text: '2004年、南の酒田港で 2 MW の風車のうち 5 基が、岸のすぐそばの海に建った', src: 'S69' }],
  'choshi-ow': [{ year: 2010, text: '2010年、北の鹿島港のそばの海で、2 MW の風車 7 基が運転を始めた', src: 'S69' }],
  'goto-ow': [{ year: 2005, text: '2005年6月、五島と九州本土をつなぐ 66 kV の海底ケーブル（53 km・2 回線）が使われ始めた。当時の日本で最長', src: 'S78' }],
  'uenotai-geo': [{ year: 2019, text: '2019年5月、近くの山葵沢で約 4.6万 kW の地熱発電所（ダブルフラッシュ）が運転を始めた', src: 'S68' }],
  'sumikawa-geo': [{ year: 1974, text: '1974年6月、近くの大沼で 9500 kW の地熱発電所が運転を始めた', src: 'S63' }],
};
export const nodeFacts = (id) => NODE_FACTS[id] || [];

// ---- 出典（Code依頼_1.6.0_日本列島.md の出典） ----
export const SOURCES = [
  ['S1', '電気学会 電気技術史研究会ニュースレター No.83', 'http://www2.iee.or.jp/~fms/tech_a/ahee/newsletters/pdf/n83.pdf'],
  ['S2', '電気事業連合会「電気事業の歴史（明治）」', 'https://www.fepc.or.jp/enterprise/rekishi/meiji/'],
  ['S3', '渋沢社史データベース 関西電力『関西地方電気事業百年史』年表', 'https://shashi.shibusawa.or.jp/details_nenpyo.php?sid=13490&query=&class=&d=all&page=3'],
  ['S4', '国立科学博物館 産業技術史資料（駒橋発電所）', 'https://sts.kahaku.go.jp/sts/detail.php?no=901390200023&c=&y1=&y2=&id=&pref=&city=&org=&word=&p=1433'],
  ['S5', '東京電力リニューアブルパワー「水力発電所一覧」（2025年3月末）', 'https://www.tepco.co.jp/rp/business/hydroelectric_power/domestic/list.html'],
  ['S6', '渋沢社史データベース 東京電力『東京電力三十年史』年表ほか', 'https://shashi.shibusawa.or.jp/details_nenpyo.php?sid=13800&query=&class=&d=all&page=16'],
  ['S7', '京都市・関西電力「蹴上発電所」IEEE マイルストーン認定（2016）', 'https://www.city.kyoto.lg.jp/suido/cmsfiles/contents/0000205/205346/press.pdf'],
  ['S8', '電気学会「でんきの礎」三居沢発電所', 'https://www.iee.jp/file/foundation/data02/ishi-10/ishi-1011.pdf'],
  ['S9', '渋沢社史データベース『東京電灯株式会社開業五十年史』写真・図表の一覧', 'https://shashi.shibusawa.or.jp/details_siryo.php?sid=13790'],
  ['S10', '東芝未来科学館（蹴上発電所）', 'https://toshiba-mirai-kagakukan.jp/a-guide/en/history-zone/founders/hydroelectric.htm'],
  ['S11', '電気学会「でんきの礎」北海道・本州間電力連系設備', 'https://www.iee.jp/file/foundation/data02/ishi-06/ishi-2021.pdf'],
  ['S12', 'ニュースイッチ（周波数変換所）', 'https://newswitch.jp/p/4177'],
  ['S13', '三菱電機技報 1965（佐久間周波数変換所）', 'https://www.giho.mitsubishielectric.co.jp/giho/pdf/1965/6511.pdf'],
  ['S14', '電気事業連合会「電気の歴史年表 大正から昭和へ」（1939年の異常渇水と電力調整令）', 'https://www.fepc.or.jp/enterprise/rekishi/taishou/'],
  ['S15', '電気事業連合会「電気の歴史年表 昭和後期-1（1946〜1969年）」（電気需給調整規則・9電力会社・電源開発・日本初の 27 万 V 送電）', 'https://www.fepc.or.jp/enterprise/rekishi/shouwa1946/'],
  ['S16', '渋沢社史データベース『関西電力五十年史』年表（枚方変電所・新北陸幹線 275 kV。1923年 大同電力 桃山発電所 最初の 50・60 サイクル両用）', 'https://shashi.shibusawa.or.jp/details_nenpyo.php?sid=13490&query=&class=&d=all&page=41'],
  ['S17', '九州電力「歴史・沿革 1951〜1960年」（周波数統一）と中部電力70年史 第1章（1951年の渇水と使用制限）（1.10.0）', 'https://www.kyuden.co.jp/company/history/period/1951-1960.html ／ https://www.chuden.co.jp/resource/corporate/company/history/70yearshistory_02.pdf'],
  ['S18', '電線総合技術センター「送配電線の歴史」（1952年 275 kV 新北陸幹線 230 km）', 'https://www.jectec.or.jp/densen-kiso/souhaiden/3-1/'],
  ['S19', '文化庁 近代遺跡調査 中国電力大三島支線（旧中四幹線）（最長径間 2,357 m。海峡線の長さの目安にだけ使う）', 'https://www.bunka.go.jp/kindai/kenzoubutsu/research_doboku/denryoku/soudensisetsu/t005/index.html'],
  ['S20', '産総研 地質調査総合センター『地質ニュース』（わが国の代表的な炭田：石狩・筑豊・釧路・三池・常磐）', 'https://www.gsj.jp/data/chishitsunews/66_03_07.pdf'],
  ['S21', '産総研 地質調査総合センター『地質調査所月報』32巻11号（主要炭田の一覧に宇部炭田）', 'https://www.gsj.jp/data/bull-gsj/32-11_01.pdf'],
  ['S22', '電気学会「第3回でんきの礎」（1895年2月1日 京都電気鉄道伏見線の開業）', 'https://www.iee.jp/file/foundation/data05/ishi3.pdf'],
  ['S23', '京急「京急歴史館 創業期」（1899年1月21日 大師電気鉄道の開業）', 'https://www.keikyu.co.jp/history/chronology01.html'],
  ['S24', '東京都交通局「交通局のあゆみ 都電荒川線」（1903年8月22日 東京電車鉄道の開業）', 'https://www.kotsu.metro.tokyo.jp/about/ayumi/toden.html'],
  ['S25', '大阪市教育委員会 文化財の紹介（市電 501 型）（1903年9月12日 大阪市営路面電車の開業）', 'https://www.city.osaka.lg.jp/kyoiku/cmsfiles/contents/0000674/674333/8.pdf'],
  ['S26', '東急「池上電気鉄道の歴史（1-2-3-1）」（玉川電気鉄道の発電所 525 kW のうち 450 kW が電車用）', 'https://www.tokyu.co.jp/history/chapter01_2_3/'],
  ['S27', '名古屋市交通局『名古屋市営交通百年史』第2編第1章（1922年 2,800 kW・600 V、1929年水銀整流器、1940年 25% 節電・朝夕急行）', ''],
  ['S28', '電源開発「沿革」（佐久間 1956-04 35万 kW・3年、田子倉 1959-05・1961 38万 kW、奥只見 1960-12 36万 kW、御母衣 1961-01 16万 kW）', 'https://www.jpower.co.jp/company_info/history/'],
  ['S29', '関西電力「沿革」（黒部川第四 1963-06 竣工、アーチダム 186 m）', 'https://www.kepco.co.jp/corporate/profile/history.html'],
  ['S30', '渋沢社史データベース『中国電力50年史』年表（1962年 全国の火力の発電量が水力を上回る）', 'https://shashi.shibusawa.or.jp/details_nenpyo.php?sid=13670&query=&class=&d=all&page=152'],
  ['S31', '電気学会「でんきの礎」500kV系送電の実運用（房総線 新古河〜房総 85 km、1966年 275 kV・1973年 500 kV）', 'https://www.iee.jp/file/foundation/data02/ishi-01/ishi-2324.pdf'],
  ['S32', '学校法人東京理科大学「学校法人東京理科大学の沿革」（1906 神楽坂・1966 野田1号館・1987 長万部・2013 葛飾、小川町校舎）', 'https://www.tus.ac.jp/about/data/data/file/wp24_3.pdf'],
  ['S33', '東京理科大学「沿革」・大学案内 2024（1967年4月 理工学部設置・2023年 創域理工学部に名称変更）', 'https://www.tus.ac.jp/about/university/history/'],
  ['S34', '電気事業連合会「電気の歴史年表 昭和後期-2（1970年〜）」（島根1号・玄海1号・浜岡1号・原子力 1,000万 kW 超え・1973年石油危機・1974年使用制限と料金改定・電源三法）', 'https://www.fepc.or.jp/enterprise/rekishi/shouwa1970/'],
  ['S35', '内閣府「消費動向調査」参考7表 主要耐久消費財の普及率の推移（ルームエアコン 1966 2.0%・1975 17.2%・1980 39.2%、カラーテレビ 1970 26.3%・1975 90.3%）', 'https://www.e-stat.go.jp/stat-search/file-download?statInfId=000029325152&fileKind=0'],
  ['S36', '電気事業連合会 INFOBASE 2023「b-10 電源別発電電力量構成比の推移」（1975年度 石油 62.1%、1979年度 石油 50.3%・LNG 13.6%・原子力 14.1%）', 'https://www.fepc.or.jp/pr/data/infobase/pdf/2023_b.pdf'],
  ['S37', '経済企画庁『昭和49年 年次経済報告』（1973年10月以降の石油・電力の消費節減が生産を抑えた）', 'https://www5.cao.go.jp/keizai3/keizaiwp/wp-je74/wp-je74-01103.html'],
  ['S38', 'ENEOS『石油便覧』第1部第2章第6節（1973年11月 石油緊急対策要綱 10% 使用節約、1974年1月 15%、8月末解除）', 'https://www.eneos.co.jp/binran/document/part01/chapter02/section06.html'],
  ['S39', '桑原進「佐久間周波数変換所」電気学会雑誌 85巻10号 pp.1625–1634（1965）（両サイクルの切り替え数分〜15分・容量 300〜400 MW、全国の予備力節減 昭和39年約 290 MW・昭和43年約 380 MW）', 'https://ieeemilestones.ethw.org/w/images/f/f4/Kuwahara_1.pdf'],
  ['S40', '電気学会「でんきの礎」佐久間周波数変換所（1965年に世界初の電気事業用周波数変換設備として運転開始、東西を初めて連系、水銀整流器）', 'https://www.iee.jp/file/foundation/data02/ishi-10/ishi-0809.pdf'],
  ['S41', '安田正行ほか「東京電力株式会社新信濃変電所周波数変換設備の概要」日立評論 61巻2号（1979）（佐久間 300 MW・新信濃 300 MW サイリスタ 1977年12月運転開始・国産初実用、系統容量 1965年約 26 GW→1977年約 82 GW）', 'https://www.hitachihyoron.com/jp/pdf/1979/02/1979_02_01.pdf'],
  ['S42', '中村悦幸「佐久間発電所及び佐久間周波数変換所の概要と構造」『建設の施工企画』2012年4月号（佐久間 3・4 号機 50/60 Hz 両用、1956年4月22日運転開始）', 'https://ieeemilestones.ethw.org/w/images/6/62/Nakamura_1.pdf'],
  ['S43', '送配電網協議会「地域間連系線の歴史・整備状況」（1962-10 中四幹線 220 kV・1972-01 中四幹線 2回線化・1979-12 北本連系・北海道〜九州の全国連系）', 'https://www.tdgc.jp/information/docs/d84f725789d911c2ac874d6e495685d4952d6aab.pdf'],
  ['S44', '東京電力 電気の史料館「鬼怒川線鉄塔」（鬼怒川線 下滝〜尾久 66 kV・2回線・124 km、1918年 世界最初の電力線搬送電話の実験）', 'https://www.tepco.co.jp/shiryokan/floor/kinu-j.html'],
  ['S45', '電気学会「でんきの礎」第12回（1953年3月 東北電力 仙台〜会津若松 マイクロ波の保安通信 2 GHz 帯・144 km・23回線、無人中継所 3 か所は国内初）', 'https://www.iee.jp/file/foundation/data05/ishi12.pdf'],
  ['S46', '『日立評論』1954年10月（四国電力 松尾川第一・第二発電所の AFC、1954年3月 営業運転、本邦最初の製品）', 'https://www.hitachihyoron.com/jp/pdf/1954/10/1954_10_03.pdf'],
  ['S47', '中部電力『中部電力70年史』（1957年2月 平岡水力に AFC。 1960年度 自動給電装置の運用開始）', 'https://www.chuden.co.jp/resource/corporate/company/history/70yearshistory_02.pdf'],
  ['S48', '渋沢社史データベース 中国電力の年表（1960年2月 中央給電指令所に経済運用計算機）', 'https://shashi.shibusawa.or.jp/details_nenpyo.php?sid=13680&query=&class=&d=all&page=16'],
  ['S49', '情報処理学会 コンピュータ博物館「三浦武雄」（1962年 関西電力と共同研究の経済負荷配分用の大型ハイブリッド計算機完成）', 'https://museum.ipsj.or.jp/pioneer/miura.html'],
  ['S50', '『日立評論』1968年4月 ニュース（1967年12月末 東北電力の総合自動給電装置が運用開始、火力発電機 9・水力発電所 7・超高圧変電所 2 をオンライン制御）', 'https://www.hitachihyoron.com/jp/pdf/1968/04/1968_04_00_news.pdf'],
  ['S51', '『日立評論』1969年9月（1968年11月 関西電力 中央給電指令所と 4 か所を CDT で接続、2 連送照合で極性反転し見逃し 10⁻¹⁰ 以下）', 'https://www.hitachihyoron.com/jp/pdf/1969/09/1969_09_03.pdf'],
  ['S52', '『日立評論』1955年1月号（「負荷時タップ切換変圧器の需要は急激に増加」、昭和29年度、東京電力 常盤台変電所 3,000 kVA）', ''],
  ['S53', '『三菱電機技報』Vol.41 No.5（1967）pp.731〜736（「系統電圧・無効電力制御装置（AQC）」、関西電力 南大阪変電所納入のブロックAQC）', ''],
  ['S54', '電源開発「ダムカード 佐久間」（最大許可出力 35 万 kW・306 m³/s・最大有効落差 133.49 m・立軸フランシス 4 台）', 'https://www.jpower.co.jp/damcard/sakuma.html'],
  ['S55', '電源開発「ダムカード 御母衣」（21.5 万 kW・130 m³/s・192.1 m・立軸フランシス 2 台）', 'https://www.jpower.co.jp/damcard/miboro.html'],
  ['S56', '電源開発 2025-12-04 発表「奥只見発電所 3 号機の水車ランナ更新」（56.6 万 kW・387.0 m³/s・4 台）', 'https://www.jpower.co.jp/news/2025/12/news251204.html'],
  ['S57', 'JR 東日本「信濃川発電所」パンフレット（千手 12 万 kW・52.14 m・250.44 m³/s）', 'https://www.jreast.co.jp/epd/pdf/epd-pamphlet.pdf'],
  ['S58', '関西電力「水力発電所」一覧・資料（黒部川第四 33.7 万 kW・フランシス、黒部川第二 7.47 万 kW、喜撰山・奥多々良木のポンプ水車、奥多々良木 193.2 万 kW・383.4 m、読書 11.9 万 kW）', 'https://www.kepco.co.jp/energy_supply/energy/newenergy/water/plant/ ／ https://www.kepco.co.jp/energy_supply/energy/newenergy/images/top/pdf/pdf_more_read01.pdf'],
  ['S59', '関西電力 2025-05-16 発表（蹴上 33.74 m・16.7 m³/s・4,500 kW）', 'https://www.kepco.co.jp/corporate/pr/2025/pdf/20250516_2j.pdf'],
  ['S60', '龍谷大学理工学紀要 67 号（蹴上の水車：ペルトン 2 台 → 20 台 → 横軸フランシス 5 台 → 国産縦軸フランシス 2 台）', 'https://www.rikou.ryukoku.ac.jp/images/journal67/RJ67-01.pdf'],
  ['S61', '国立科学博物館 産業技術史資料「岩室発電所の国産フランシス水車」（1915 年・日立製作所・1 万馬力）', 'https://sts.kahaku.go.jp/sts/detail.php?no=901390200045'],
  ['S62', 'NGK（旧 日本ガイシ）「がいしの歴史」第四章（第二電灯局：25 kW・210 V の直流 3 線式）（1.65.2）', 'https://www.ngk.co.jp/gaishi-h/chapter4/'],
  ['S63', '環境省 地熱発電事業に係る検討会 資料（全国の地熱発電所の認可出力・方式・蒸気の量・井戸の数）（1.72.0）', 'https://www.env.go.jp/nature/geothermal_power/conf/h2303/ref02.pdf'],
  ['S64', '科学技術振興機構 低炭素社会戦略センター「地熱発電（Vol.1）」（2015-03。蒸気と熱水の量・気水分離器の温度・建設費の内訳）', 'https://www.jst.go.jp/lcs/pdf/fy2014-pp-07.pdf'],
  ['S65', 'ウィキペディア「松川地熱発電所」', 'https://ja.wikipedia.org/wiki/松川地熱発電所'],
  ['S66', '三菱重工「地熱発電プラント」カタログ（八丁原 1・2 号）', 'https://power.mhi.com/jp/catalogue/pdf/geothermal.pdf'],
  ['S67', 'ニュースイッチ「蒸気の減衰を食い止めろ」（2019-01。柳津西山）', 'https://newswitch.jp/p/16162'],
  ['S68', 'ウィキペディア「地熱発電」「森地熱発電所」', 'https://ja.wikipedia.org/wiki/地熱発電'],
  ['S69', 'NEDO「着床式洋上風力発電導入ガイドブック」（国内の洋上風力の水深・離岸の距離・風車・基礎の種類）（1.82.0）', 'https://www.nedo.go.jp/content/100889997.pdf'],
  ['S70', 'グリーンパワーインベストメント「石狩湾新港洋上風力発電所」の発表（2024-01。8 MW × 14 基）', 'https://digitalpr.jp/r/81284'],
  ['S71', 'コスモエコパワー「秋田港・能代港の洋上風力発電」（4.2 MW × 33 基・年に約 4 億 kWh）', 'https://cosmo.eco-power.co.jp/wind_power/aow/'],
  ['S72', '国土交通省 港湾局「村上市・胎内市沖」などの事業者の選定（2023-12。68.4 万 kW）', 'https://www.mlit.go.jp/kowan/content/001841611.pdf'],
  ['S73', 'JFE エンジニアリング「入善洋上風力発電所」の発表（2023-10）', 'https://www.jfe-eng.co.jp/news/2023/20231017.html'],
  ['S74', '福島洋上風力コンソーシアム パンフレット（浮体式の風車 3 基と洋上変電所。22 kV を 66 kV に上げて送る）', 'https://www.fukushima-forward.jp/project01/pdf/pamphlet.pdf'],
  ['S75', 'WIND JOURNAL「銚子沖の実証機」（平均の風 7.3 m/s・設備利用率 32.1%）', 'https://windjournal.jp/116353/'],
  ['S76', 'ひびきウインドエナジー「発電所の概要」（9.6 MW × 25 基・年に約 5 億 kWh）', 'https://hibikiwindenergy.co.jp/plant/'],
  ['S77', '資源エネルギー庁「五島洋上ウィンドファーム」（2026-02。浮体式 8 基）', 'https://www.enecho.meti.go.jp/about/special/johoteikyo/offshore_wind_power202602.html'],
  ['S78', '九州電力 2005-06-09 発表「五島連系設備の運用開始」（66 kV・53 km・2 回線）', 'https://www.kyuden.co.jp/press/2005/h050609-1.html'],
  ['S79', 'Risø-R-1765「UpWind」（2011。大きな洋上風力の、風車の間隔と後流の損失）', 'https://backend.orbit.dtu.dk/ws/files/5587428/ris-r-1765.pdf'],
  ['S80', '川崎重工「瀬棚町の洋上風力発電設備」（2004）', 'https://global.kawasaki.com/en/corp/newsroom/news/detail/ba040209-1.html'],
  ['S81', '農林水産省 再生可能エネルギーの事例「グリーン発電会津」（5,700 kW・年に約 6 万 t・約 4,134 万 kWh）（1.85.0）', 'https://www.maff.go.jp/j/shokusan/renewable/energy/attach/pdf/zirei-26.pdf'],
  ['S82', '林野庁の木質バイオマス発電の指針（5,000 kW 級で年 6〜7 万 t・集める範囲は半径 50 km くらい）', 'https://www.rinya.maff.go.jp/j/sanson/kassei/pdf/shishin_s2-2_1~2.pdf'],
  ['S83', 'Power Technology「室蘭のバイオマス発電所」（74.9 MW・2020-05・パームヤシの殻）', 'https://www.power-technology.com/marketdata/power-plant-profile-hokkaido-muroran-biomass-power-plant-japan/'],
  ['S84', 'マイナビニュース「苫東のバイオマス発電所」（50 MW・2026-02-13・木質ペレット）', 'https://news.mynavi.jp/techplus/article/20260327-4265824/'],
  ['S85', '豊田通商「八代バイオマス発電所」の発表（75 MW・2024-06-16）', 'https://www.toyota-tsusho.com/press/detail/240617_006413.html'],
  ['S86', 'JFE 技報 No.50（2022-08）「バイオマス発電」（大きさごとの蒸気の温度・圧力と効率）', 'https://www.jfe-steel.co.jp/research/giho/050/pdf/050-05.pdf'],
  ['S87', '日本木質バイオマスエネルギー協会「2024 年度 燃料材需給動向調査」（木の値段・水分・集める距離）', 'https://jwba.or.jp/wp/wp-content/uploads/2025/04/2024%E7%87%83%E6%96%99%E6%9D%90%E9%9C%80%E7%B5%A6%E5%8B%95%E5%90%91%E8%AA%BF%E6%9F%BB%E5%A0%B1%E5%91%8A%E6%9B%B8.pdf'],
  ['S88', '鳥取県林業試験場の資料（丸太を積んだときの水分の減り方）', 'https://www.pref.tottori.lg.jp/secure/1202820/r1s24.pdf'],
  ['G1', 'AI を使った調査（1 回目）。出典で確かめきれていない年・値には「参考」と付けています', ''],
  ['G2', 'AI を使った調査（2 回目）。同上', ''],
  ['G3', 'AI を使った調査（水力発電所の落差と水車）。同上', ''],
];
