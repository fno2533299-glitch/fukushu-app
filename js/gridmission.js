// 1.8.0 史実モードのミッション（E1〜E4）：データと答え合わせの文。画面と grid.js に依存しない（テストできるように分けた）
// 達成の判定（網をたどる計算）は grid.js の missionCheck・missionProgress。仕様は Code依頼_1.8.0_史実モードと自由モード.md の 4章
// 史実の値は出典で確かめたものだけ（S1〜S14）。cond の形：
//   { kind: 'dcLamp' }                             直流の火力から、町の電灯の需要に届く（前の日に、電灯のある町の需要の 90% 以上が直流から）
//   { kind: 'acPlant' }                            交流の発電機を初めて建てる（周波数を決める）
//   { kind: 'deliver', src, kv, km }               src（dc＝直流の火力／hydro＝水力／ac＝交流の発電所）から、電気が入っている線をたどって町に届く。
//                                                  その道のうち kv 以上の線の長さの合計が km 以上（直流は直流 200 V の線）。町は前の日の需要の 90% 以上に届いたこと
//   { kind: 'drought' }                            渇水の出来事の間（30日）、全域停電と負荷遮断がない
//   { kind: 'drought', restrict: true }            1.10.0 そのうえ渇水の間に使用制限（A・B・C のどれか）を 1 日（24 時間）以上使った
//   { kind: 'kanmon' }                             1.10.0 下関と小倉・八幡を交流の線で結び、前の日にその線に電気が流れていた（脱調で切れていない）
//   { kind: 'hzConv' }                             1.10.0 周波数をそろえる工事を1つ終える
//   { kind: 'chushi', days }                       1.14.0 広島〜松山の線で本州と四国が同じ網になった日が days 日
//   { kind: 'chushiN2', n }                        1.14.0 広島〜松山の線が n 回線以上
//   { kind: 'hokuhon', days }                      1.14.0 函館〜上北の直流の線が送電した日が days 日
//   { kind: 'allIslands', days }                   1.14.0 4島それぞれに通電した町があり、交流線・FC・直流線でたどってすべてつながった日が days 日
//   { kind: 'carrierLink', days }                  1.15.0 指令所（段 1 以上）と発電所 1 か所以上が、電力線搬送だけでつながった日が days 日
//   { kind: 'microLink', days }                    1.15.0 長さ 100 km 以上のマイクロ波の回線を通って、指令所と発電所がつながった日が days 日
//   { kind: 'afcWeek', days }                      1.15.0 AFC を受け持つ発電所があり、その網で品質の低下（±0.2 Hz 超）のなかった日が days 日続く
//   { kind: 'edDays', days }                       1.15.2 経済負荷配分で、対象の火力が 2 台以上の日が days 日
//   { kind: 'cdtFive', plants, days }              1.15.3 指令所の段 5 が完成し、マイクロ波だけでつながった発電所が plants か所以上の日が days 日
import * as J from './gridjapan.js';

export const MISSIONS = [
  {
    id: 'M01', era: 1, name: '町に電気を灯す', goal: '直流の石炭火力から、町の電灯の需要に届ける（1日の需要の 90% 以上）',
    cond: { kind: 'dcLamp' }, units: ['denken3-riron-U03'],
    hint: 'まずは町に直流の火力を建てる。電灯は夕方から夜に灯る',
    year: 1887, src: 'S1・S3・S8', conf: true,
  },
  {
    id: 'M02', era: 1, name: '直流の届く範囲', goal: '直流 200 V の線で、1 km 以上離れた町に届ける',
    cond: { kind: 'deliver', src: 'dc', kv: 0, km: 1 }, units: ['denken3-riron-U03'],
    hint: '直流の線は 200 V のまま。距離を伸ばすと損失がどうなるか、需給で見てみよう',
    year: null, short: '直流 200 V の届く範囲', text: '直流は電圧を変えられない。200 V で 50 kW を 1 km 送ると電流 250 A、損失は 12.5%（2 km なら 25%）。遠くへ送るには、変圧器で電圧を上げられる交流が要る',
    physics: true, src: '設計 v1（検算済み）', conf: true,
  },
  {
    id: 'M03', era: 2, name: '周波数を決める', goal: '交流の発電機を初めて建てる（50 Hz／60 Hz を決める）',
    cond: { kind: 'acPlant' }, units: ['circuit-b-U01', 'power-system-U03'],
    hint: '交流の発電機は、まだ周波数のない網に初めて建てるとき 50 Hz か 60 Hz を選ぶ。あとから変えられない',
    year: 1895, short: '50 Hz と 60 Hz の始まり', text: '1895年、浅草の火力が 50 Hz（ドイツ製）、1897年、大阪の幸町が 60 Hz（アメリカ製）。今の東西の周波数の始まり',
    src: 'S1・S2・S3', conf: true,
  },
  {
    id: 'M04', era: 2, name: '遠くの水力から町へ', goal: '水力の発電所から、変電所を通して 11 kV 以上の線で、20 km 以上離れた町に届ける',
    cond: { kind: 'deliver', src: 'hydro', kv: 11, km: 20 }, units: ['denken3-denryoku-U01', 'denken3-denryoku-U05', 'denken3-denryoku-U06'],
    hint: '11 kV 以上の送電線は、町の側に変電所（変圧器）が要る',
    year: 1891, short: '遠くの水力から町へ', text: '1891年、京都の蹴上で日本初の事業用の水力。1907年、駒橋から早稲田へ 55 kV・76 km で送電',
    src: 'S4・S7・S9・S10', conf: true,
  },
  {
    id: 'M05', era: 2, level: 5, name: '66 kV の長距離送電', goal: '66 kV 以上の線で 80 km 以上送って届ける',
    cond: { kind: 'deliver', src: 'ac', kv: 66, km: 80 }, units: ['denken3-denryoku-U06', 'power-system-U07'],
    hint: '66 kV は Lv5 から。損失は電圧の2乗に反比例',
    year: 1912, short: '66 kV の長距離送電', text: '1912年、下滝（鬼怒川）から東京へ 66 kV で送電。物理：66 kV で 30 MW を 80 km（力率 1）送ると損失は約 5.5%。損失は電圧の2乗に反比例する',
    physics: true, src: 'S6、設計 v1（検算済み）', conf: true,
  },
  {
    id: 'M06', era: 3, name: '110 kV で東京へ', goal: '110 kV 以上の線で 150 km 以上送って届ける',
    cond: { kind: 'deliver', src: 'ac', kv: 110, km: 150 }, units: ['denken3-denryoku-U06', 'denken2-denryoku-U06'],
    hint: '大正の 110 kV（猪苗代の 115 kV を表す）。長い線は雷の多い山を通るかどうかも見ておく',
    year: 1915, short: '110 kV の長距離送電', text: '1915年、猪苗代第一から東京へ 115 kV の長距離送電（年と電圧は確かめた。距離 約 227 km は未確認）',
    src: 'S6・G2', conf: 'part',
  },
  {
    id: 'M07', era: 3, name: '154 kV の送電幹線', goal: '154 kV の線で 200 km 以上送って届ける',
    cond: { kind: 'deliver', src: 'ac', kv: 154, km: 200 }, units: ['denken2-denryoku-U06', 'denken3-denryoku-U06'],
    hint: '154 kV は設計図「送電線 154 kV」が要る（電験2種 電力の送電の単元）',
    year: 1928, short: '154 kV の送電幹線', text: '1928年、日本電力の東京送電幹線 154 kV・293.6 km',
    src: 'S6', conf: true,
  },
  {
    id: 'M08', era: 4, name: '渇水をしのぐ', goal: '渇水の出来事の間（30日）、全域停電と負荷遮断を起こさない',
    cond: { kind: 'drought' }, units: ['denken3-denryoku-U01', 'power-system-U06'],
    hint: '渇水では水力が 4 割に落ちる。火力の予備を用意しておく（史実モードでは、昭和前期に入ったあとの夏に決まって起きる）',
    year: 1939, short: '1939年の渇水', text: '1939年、全国的な異常渇水と石炭不足で電力供給制限（制限率：関東 30%、関西 35%）。電力調整令。水力に頼りすぎた系統の弱点',
    src: 'S14', conf: true,
  },
  // ---- 1.10.0 戦後復興（E4b）。出典 S14〜S18（gridjapan.js の SOURCES） ----
  {
    id: 'M09', era: 5, name: '275 kV 超高圧送電', goal: '275 kV の線で 200 km 以上送って届ける',
    cond: { kind: 'deliver', src: 'ac', kv: 275, km: 200 }, units: ['denken2-denryoku-U06', 'transmission-1-U02'],
    hint: '275 kV は設計図が要る（送電の試験レベル）。損失は電圧の2乗に反比例',
    year: 1952, short: '新北陸幹線 275 kV 超高圧送電', text: '1952年7月、新北陸幹線で日本初の超高圧 275 kV 送電（230 km）。同じとき枚方変電所（198,000 kVA）が竣工。物理：同じ 50 MW を 230 km 送っても、損失は 154 kV の約 5 分の 1（275 kV で 0.46%、154 kV で 2.42%）',
    physics: true, src: 'S16・S18、検算', conf: true,
  },
  {
    id: 'M10', era: 5, name: '関門海峡を越える', goal: '下関と小倉・八幡を交流の線で結び、その線に電気を流す（脱調で切れていない）',
    cond: { kind: 'kanmon' }, units: ['denken3-denryoku-U06', 'circuit-b-U13'],
    hint: '九州と本州の周波数がそろっているか、先に確かめよう。海峡を渡る線は 66 kV 以上',
    year: 1945, short: '関門連絡送電線', text: '1945年、関門連絡送電線が完成し、本州と九州の間で送電を始めた。両側の周波数がそろっていないと、つないだ瞬間に脱調する',
    src: 'S14', conf: true,
  },
  {
    id: 'M11', era: 5, name: '周波数をそろえる', goal: '周波数をそろえる工事を1つ終える',
    cond: { kind: 'hzConv' }, units: ['circuit-b-U13', 'power-system-U03'],
    hint: '網の発電所の詳細から始められる。工事の間は出力が 8 割になる',
    year: 1949, short: '九州の 60 Hz 統一', text: '九州では 50 Hz と 60 Hz が混ざっていたため、60 Hz にそろえる方針を立て、第1期（1949〜1951）・第2期（1954〜1960）の工事で統一した',
    src: 'S17', conf: true,
  },
  {
    id: 'M12', era: 5, name: '渇水を使用制限でしのぐ', goal: '渇水の出来事の間に使用制限（A・B・C のどれか）を 1 日以上使い、負荷遮断と全域停電を起こさない',
    cond: { kind: 'drought', restrict: true }, units: ['power-system-U06', 'power-system-U14'],
    hint: '渇水が来たら、運転のパネルの使用制限を選んでみよう（史実モードでは、戦後復興に入ったあとの夏に決まって起きる）',
    year: 1951, short: '1951年の渇水と使用制限', text: '1946年、電気需給調整規則。1951年夏の異常渇水のあと、1951〜1953年度は法的な使用制限（電灯電力の使用時間の指定・大口の使用量の制限・最大電力の指定）。中部電力では、制限で減ったとみられる量が 1951年度に 2.89億 kWh（販売電力量の 8%）',
    src: 'S15・S17', conf: true,
  },
  // ---- 1.11.0 高度成長・前半「火主水従」（E5）。出典 S15〜S17・S28〜S31 ----
  {
    id: 'M13', era: 6, name: '大きなダム', goal: '貯水池式の水力を1つ動かし、その電気を 100 km 以上離れた町に届ける',
    cond: { kind: 'deliver', src: 'dam', kv: 0, km: 100 }, units: ['denken3-denryoku-U01', 'generation-U02'],
    hint: 'ダムは 5 つの地点だけ。遠いので、送る線も考えよう',
    year: 1956, short: '佐久間など大型ダムの建設', text: '1956年4月、佐久間発電所（35万 kW）。続いて田子倉（1959）・奥只見（1960）・御母衣（1961）・黒部川第四（1963）。物理：池が大きいほど、渇水や季節の差をならせる',
    physics: true, src: 'S28・S29', conf: true,
  },
  {
    id: 'M14', era: 6, name: '重油専焼の大型火力', goal: '32.5万 kW 以上の重油火力を動かし、1日の発電の半分以上を出す',
    cond: { kind: 'oilHalf', minKw: 325000 }, units: ['denken2-denryoku-U02', 'generation-U06'],
    hint: '重油はタンカーで運ぶので、海沿いの町に建つ',
    year: 1961, short: '重油専焼の大型火力', text: '1961年、三重4号が初の重油専焼（12.5万 kW）。1965年、姫路第二2号（32.5万 kW、重油専焼）。1967年、姉崎1号が 1台 60万 kW で当時最大',
    src: 'S15・S16', conf: true,
  },
  {
    id: 'M15', era: 6, name: '火主水従', goal: '1年の記録（年の変わり目の決算）で、火力の発電電力量が水力を上回る',
    cond: { kind: 'thermalLead' }, units: ['power-system-U06', 'generation-U01'],
    hint: '燃料の安い大きな火力を増やすと、発電量の割合が変わる',
    year: 1962, short: '火主水従（火力が水力を上回る）', text: '1962年、全国の火力の発電量が水力を上回った。設備でも 1963年4月に火力 975万 kW が水力 944万 kW を超えた。理由：火力は大容量化・高効率化と燃料の値段の安定で経済性が上がり、水力は地点が奥地になって建設費と補償が重くなった',
    src: 'S30・S15・S17', conf: true,
  },
  {
    id: 'M16', era: 6, name: '500 kV へ上げる', goal: '「500 kV 設計・275 kV で使う」で建てた線を 500 kV に上げ、その線で 100 km 以上送って届ける',
    cond: { kind: 'deliver', src: 'ac', kv: 500, km: 100, upgraded: true }, units: ['denken2-denryoku-U06', 'transmission-1-U02'],
    hint: '設計図がなくても 500 kV 設計で建てておける。設計図が開いたら上げられる',
    year: 1966, short: '房総線 500 kV 設計・昇圧運用', text: '東京電力の房総線（新古河〜房総、85 km）は、1966年に 500 kV 設計のまま 275 kV で使い始め、1973年から 500 kV で送った。理由：急増する需要に応じて送電線の大容量化が必要になった',
    src: 'S31', conf: true,
  },
  // ---- 1.12.0 高度成長・後半「夏のピークと原子力」（E5）。出典 S15・S29・S34〜S38 ----
  {
    id: 'M17', era: 6, name: '夏の山', goal: '1年の記録で、夏の最大需要が冬の最大需要の 1.1 倍以上で、その夏に負荷遮断・全域停電がない',
    cond: { kind: 'summerPeak' }, units: ['generation-U01', 'power-system-U14'],
    hint: '冷房・家電の申し込みを受けると夏の昼が伸びる。夏の予備に気をつけよう',
    year: 1966, short: '夏の最大電力が冬を上回る', text: '1966年、関西電力で夏の最大電力（636万 4,000 kW）が初めて冬を上回った。1968年には9電力の合計でも夏が冬を上回った。ルームエアコンを持つ世帯は 1966年の 2% から 1975年に 17% へ',
    src: 'S15・S29・S35', conf: true,
  },
  {
    id: 'M18', era: 6, name: '揚水で山を受ける', goal: '揚水を1つ動かし、夜にくみ上げた電気を同じ日の昼（10〜17 時）に出す日を 7 日以上つくる',
    cond: { kind: 'pumpedCycle', days: 7 }, units: ['generation-U04', 'denken3-denryoku-U04'],
    hint: '夜の余りでくみ上げ、昼に出す。原子力と組むと燃料費がほぼかからない',
    year: 1970, short: '喜撰山・奥多々良木（純揚水発電）', text: '1970年7月、喜撰山発電所（23万 3,000 kW × 2）が国内初の純揚水式として運転を始めた。1975年、奥多々良木（121万 2,000 kW）が当時日本最大の揚水',
    src: 'S29', conf: true,
  },
  {
    id: 'M19', era: 6, name: '原子力の火をともす', goal: '原子力を1つ動かし、30 日以上続けて出す',
    cond: { kind: 'nucStreak', days: 30 }, units: ['generation-U08', 'denken3-denryoku-U03'],
    hint: '原子力は出力を変えられない。昼の山は火力と揚水で',
    year: 1966, short: '東海・敦賀・美浜（営業用の原子力発電）', text: '1966年、東海発電所が日本初の営業用の原子力発電所として一部運転を始めた。1970年、敦賀1号（初の軽水炉）・美浜1号。1978年11月、原子力の設備が 1,000万 kW を超えた',
    src: 'S15・S29・S34', conf: true,
  },
  {
    id: 'M20', era: 6, name: '石油危機を越える', goal: '石油危機の出来事の間に負荷遮断・全域停電がなく、危機のあとの1年の記録で、重油の発電の割合が危機の前の年より 10 ポイント以上下がる',
    cond: { kind: 'oilShockClear' }, units: ['power-system-U05', 'power-system-U15'],
    hint: '重油の割合を下げるには、LNG・原子力・石炭を足すか、重油を止める',
    year: 1973, short: '第1次石油ショックと脱石油', text: '1973年10月の第1次石油ショックで、石油・電力の使用節約（10%、1974年1月から 15%）。石油の発電の割合は 1975年度の 62.1% から 1979年度に 50.3% へ下がり、LNG（13.6%）と原子力（14.1%）が増えた',
    src: 'S34・S36・S38', conf: true,
  },
  // ---- 1.13.0 連系・前半「東西をつなぐ」（E3・E5）。出典 S16・S39〜S42 ----
  {
    id: 'M21', era: 3, name: '両サイクルで融通する', goal: '両サイクル発電所を1つ持ち、同じ1年の間に 50 Hz の網と 60 Hz の網の両方へ、それぞれ 24 時間以上出す',
    cond: { kind: 'dualCycle', hours: 24 }, units: ['generation-U01', 'denken3-kikai-U03'],
    hint: '両サイクルは片方ずつ。切り替えた1時間は止まる',
    year: 1923, short: '桃山・佐久間（両サイクル発電所）', text: '1923年、大同電力の桃山発電所が「最初の 50・60 サイクル両用」の発電所になった。1956年の佐久間発電所も 3・4 号機が 50/60 Hz の両用。ただし切り替えには数分〜15分かかり、運用の制約があった',
    src: 'S16・S39・S42', conf: true,
  },
  {
    id: 'M22', era: 6, name: '佐久間で東西をつなぐ', goal: '佐久間に FC を建て、50 Hz と 60 Hz の網を結んで 7 日間動かす',
    cond: { kind: 'sakumaFc', days: 7 }, units: ['transmission-1-U11', 'denken3-kikai-U05'],
    hint: '50 Hz と 60 Hz の網の線を、佐久間まで両方から引く',
    year: 1965, short: '佐久間周波数変換所（東西の初連系）', text: '1965年10月、佐久間周波数変換所（30万 kW）が世界初の電気事業用の周波数変換設備として運転を始め、東西が初めてつながった。変換器はスウェーデンの技術の水銀整流器。当時の系統は約 26 GW（50 Hz が 11 GW、60 Hz が 15 GW）',
    src: 'S39・S40・S41', conf: true,
  },
  {
    id: 'M23', era: 6, name: '応援で停電を防ぐ', goal: '発電所の故障のときに FC の自動の応援が入り、その網で負荷遮断が起きなかったことが 3 回',
    cond: { kind: 'fcSaveTrip', count: 3 }, units: ['power-system-U14', 'transmission-1-U12'],
    hint: 'FC の容量に余りを残しておくと、故障のときに応援が入る',
    year: 1965, short: 'FC の自動応援と予備力の節減', text: '両サイクルの切り替えと違い、直流でつなぐと切り替えの時間がなく、片方の電源が落ちたときすぐに応援できる。全国の予備力を、昭和39年で約 29万 kW、昭和43年で約 38万 kW 減らせると見込まれた',
    src: 'S39', conf: true,
  },
  {
    id: 'M24', era: 6, name: '二点で東西をつなぐ', goal: '新信濃にも FC を建て、2 か所の FC が同じ日に動く日を 7 日つくる',
    cond: { kind: 'twoFc', days: 7 }, units: ['transmission-1-U12', 'denken3-kikai-U05'],
    hint: '佐久間と新信濃の 2 か所に FC を建て、両方から 50 Hz と 60 Hz の網をつなぐ',
    year: 1977, short: '新信濃周波数変換所（東西の二点連系）', text: '1977年12月、新信濃変電所の周波数変換設備（30万 kW）が運転を始め、東西は2か所でつながった。国産のサイリスタの変換装置を最初に実用したもの。系統は 1977年に約 82 GW と、1965年の約 3 倍になっていた',
    src: 'S41', conf: true,
  },
  // ---- 1.14.0 連系・後半「海を越える」（E5）。出典 S11・S19・S28・S43 ----
  {
    id: 'M25', era: 6, name: '島づたいに四国へ', goal: '広島〜松山の線で本州と四国が同じ網になった日を 7 日つくる',
    cond: { kind: 'chushi', days: 7 }, units: ['transmission-1-U02', 'denken3-denryoku-U06'],
    hint: '広島から松山へ。66 kV 以上なら島づたいに渡れる',
    year: 1962, short: '中四幹線（本州〜四国 220 kV）', text: '1962年10月、中四幹線（220 kV・30万 kW）で本州と四国が結ばれた。最長径間は 2,357 m、船が通れるよう海面上 42 m を確保した',
    src: 'S19・S43', conf: true,
  },
  {
    id: 'M26', era: 6, name: '中四幹線を2回線に', goal: '広島〜松山の線を 2 回線以上にする',
    cond: { kind: 'chushiN2', n: 2 }, units: ['transmission-1-U02'],
    hint: '広島〜松山の線の詳細から「回線を増やす」を選べる',
    year: 1972, short: '中四幹線の 2 回線化', text: '1972年1月、中四幹線が 2 回線化され、本州と四国の連系が強化された',
    src: 'S43', conf: true,
  },
  {
    id: 'M27', era: 7, name: '津軽海峡を直流で', goal: '函館〜上北の直流の線が送電した日を 7 日つくる',
    cond: { kind: 'hokuhon', days: 7 }, units: ['transmission-1-U11', 'transmission-1-U12'],
    hint: '直流は設計図が要る。送配電工学1 の直流送電の試験レベルの問題か、電験2種 電力で',
    year: 1979, short: '北本連系（函館〜上北 直流 15万 kW）', text: '1979年12月、北本連系（直流 15万 kW）が運転を始めた。直流線路は約 167 km（うちケーブル約 43 km）。海峡があり、交流の連系は長く技術的・経済的に難しかった',
    src: 'S11・S28', conf: true,
  },
  {
    id: 'M28', era: 7, name: '北海道から九州まで', goal: '4 つの島それぞれに通電した町があり、その網が交流の線・FC・直流の線でたどってすべてつながった日を 7 日つくる',
    cond: { kind: 'allIslands', days: 7 }, units: ['power-system-U14', 'transmission-1-U12'],
    hint: '九州は関門、四国は中四、北海道は北本、東と西は FC',
    year: 1979, short: '北海道から九州までの全国連系', text: '1979年12月、北本連系により北海道から九州までの全国の電力連系がそろった',
    src: 'S43', conf: true,
  },
  // ---- 1.15.0 給電指令所と保安通信（E3・E5）。出典 S44〜S47 ----
  {
    id: 'M29', era: 3, name: '電力線で話す', goal: '給電指令所（段 1 以上）と発電所 1 か所以上が、電力線搬送だけでつながった日を 1 日つくる',
    cond: { kind: 'carrierLink', days: 1 }, units: ['telecom-1-U05', 'power-system-U02'],
    hint: '指令所を建て、発電所へ向かう 66 kV 以上の線に電力線搬送を付ける',
    year: 1918, short: '鬼怒川線の電力線搬送電話（世界最初の実験）', text: '1918年、鬼怒川線（下滝水力発電所〜尾久変電所、66 kV・2回線・124 km）で、世界最初の電力線搬送電話の実験が行われた',
    src: 'S44', conf: true,
  },
  {
    id: 'M30', era: 5, name: 'マイクロ波で結ぶ', goal: '長さ 100 km 以上のマイクロ波の回線で、指令所と発電所がつながった日を 7 日つくる',
    cond: { kind: 'microLink', days: 7 }, units: ['telecom-1-U03', 'rikugi1-a-U03'],
    hint: '東北なら仙台から会津若松へ（史実の道）',
    year: 1953, short: '仙台〜会津若松のマイクロ波の保安通信', text: '1953年3月、東北電力が仙台〜会津若松でマイクロ波の保安通信を実用化した（2 GHz 帯・144 km・23回線）。羽山・霊山・五万堂山の無人中継所は国内初',
    src: 'S45', conf: true,
  },
  {
    id: 'M31', era: 5, name: 'AFC で周波数を守る', goal: 'AFC を受け持つ発電所があり、その網で品質の低下（±0.2 Hz 超）のなかった日を 7 日続ける',
    cond: { kind: 'afcWeek', days: 7 }, units: ['power-system-U02', 'control-1-U07'],
    hint: 'AFC は調整池式かダムが受け持つ。回線がないと届かない',
    year: 1954, short: 'AFC の営業運転（松尾川・平岡）', text: '1954年3月、四国電力の松尾川第一・第二発電所で AFC が営業運転に入った（日立は「本邦におけるこの種装置の最初の製品」と書く）。1957年2月には中部電力が平岡水力に置いた',
    src: 'S46・S47', conf: true,
  },
  // ---- 1.15.2 経済負荷配分と水火力協調（E5）。出典 S47〜S49 ----
  {
    id: 'M32', era: 6, name: '計算機で給電する', goal: '経済負荷配分で、対象の火力が 2 台以上の日を 30 日つくる',
    cond: { kind: 'edDays', days: 30 }, units: ['power-system-U05', 'digital-U13'],
    hint: '指令所を段 4 にし、火力を 2 台以上、回線でつなぐ',
    year: 1960, short: '経済運用計算機・自動給電装置', text: '1960年度に中部電力が「他電力会社にさきがけて」自動給電装置の運用を始め、1960年2月には中国電力が中央給電指令所に経済運用計算機を置いた。1962年には関西電力と共同研究の、経済負荷配分用の大型ハイブリッド計算機が完成した',
    src: 'S47・S48・S49', conf: true,
  },
  // ---- 1.15.3 給電指令所・後編「総合自動給電と起動停止計画」（E5）。出典 S50・S51 ----
  {
    id: 'M33', era: 6, name: '総合自動給電', goal: '指令所の段 5 を完成させ、マイクロ波でつながった発電所が 5 か所以上の日を 1 日つくる',
    cond: { kind: 'cdtFive', plants: 5, days: 1 }, units: ['power-system-U06', 'telecom-1-U09'],
    hint: '発電所までマイクロ波で結ぶ。電力線搬送だけの道では段 5 は届かない',
    year: 1967, short: '東北電力の総合自動給電・関西電力の CDT', text: '1967年12月末、東北電力の総合自動給電装置が運用に入った。AFC と経済負荷配分をオンラインで一体にし、火力の発電機 9・水力発電所 7・超高圧変電所 2 を制御した（日立は「アナログ式としては国内最大規模」と書く）。1968年11月には関西電力が、中央給電指令所と 4 か所をディジタルの巡回伝送（CDT）で結んだ',
    src: 'S50・S51', conf: true,
  },
];
export const missionOf = (id) => MISSIONS.find((m) => m.id === id) || null;
// 出典 S14（この版で足す。Code依頼_1.8.0 の出典）。S15〜S19 は 1.10.0（gridjapan.js の SOURCES）
export const SOURCE_S14 = ['S14', '電気事業連合会「電気の歴史年表 大正から昭和へ」', 'https://www.fepc.or.jp/enterprise/rekishi/taishou/'];

// 今の周波数（始める町。答え合わせで、選んだ周波数と並べる。今の境目の東が 50 Hz、西が 60 Hz）
export const NOW_HZ = { 'tk-nihonbashi': 50, sendai: 50, sapporo: 50, kobe: 60, kyoto: 60, osaka: 60, nagoya: 60, fukuoka: 60 };

// 答え合わせのカードの中身：{ year, text, src, conf, extra }。M01 は始めた町、M03 は選んだ周波数で変わる
// g：系統（start・plants の hz・missions.done の info だけを見る）
export function answerOf(m, g) {
  const base = { year: m.year, text: m.text || '', src: m.src, conf: m.conf, physics: !!m.physics, extra: '' };
  const start = g?.start || J.TOKYO;
  if (m.id === 'M01') {
    if (start === J.TOKYO) return { ...base, year: 1887, text: '1887年11月、東京電燈の第二電灯局（茅場町）が開業（直流）。日本の電気事業の始まり', src: 'S1', conf: true };
    const s = J.startOf(start);
    if (s?.conf) return { ...base, year: s.year, text: s.fact, src: s.src, conf: true };
    return { ...base, year: null, text: `${s?.label || 'この町'}の電気事業の始まり：年は未確認（史実の調べが出典で確かめられていない）。日本の電気事業の始まりは、1887年11月、東京電燈の第二電灯局（茅場町）の開業（直流）`, src: `${s?.src || 'G2'}・S1`, conf: false };
  }
  if (m.id === 'M03') {
    const info = g?.missions?.done?.M03?.info;
    const chosen = info?.hz || g?.plants?.find((p) => p.hz)?.hz || null;
    const now = NOW_HZ[start] || null;
    const label = J.startOf(start)?.label || '始めた町';
    const side = now === 50 ? '今の境目の東' : now === 60 ? '今の境目の西' : '';
    const extra = chosen && now ? `あなたが選んだ周波数：${chosen} Hz ／ ${label}の今の周波数：${now} Hz（${side}）${chosen === now ? '。今と同じ' : '。今とは逆'}` : chosen ? `あなたが選んだ周波数：${chosen} Hz` : '';
    return { ...base, extra };
  }
  return base;
}
// 再現した史実の年表の行（ミッションを達成したとき）
export const missionFact = (id) => {
  const m = missionOf(id);
  return m ? { year: m.year || null, short: m.short || m.name, conf: m.conf, mission: true } : null;
};
