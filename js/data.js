// ============================================================
// data.js — 盤面・グループ・カードの定義
// ============================================================

const START_CASH = 200000; // 開始資金
const SALARY = 20000;       // 「給料日」で受け取る金額
const BAIL = 5000;           // 保釈金
const TAX = 10000;           // 「税務署」で払う金額

// 8つの地域グループ(各3用地 = 24用地)
// 家賃は用地価格と建設レベルから算出する(詳細は computeRent)
const GROUPS = [
  { id: 0, name: '東北',       color: '#78909c', spots: ['青森', '秋田', '盛岡'],     prices: [6000, 6000, 8000],   house: 3000 },
  { id: 1, name: '関東',       color: '#4fc3f7', spots: ['水戸', '宇都宮', '東京'],   prices: [10000, 10000, 12000], house: 5000 },
  { id: 2, name: '中部',       color: '#f48fb1', spots: ['金沢', '静岡', '名古屋'],   prices: [14000, 14000, 16000], house: 7000 },
  { id: 3, name: '近畿',       color: '#ffb74d', spots: ['津', '大阪', '神戸'],       prices: [18000, 18000, 20000], house: 9000 },
  { id: 4, name: '中国',       color: '#e57373', spots: ['松江', '広島', '高松'],     prices: [22000, 22000, 24000], house: 11000 },
  { id: 5, name: '四国',       color: '#ffd54f', spots: ['高知', '松山', '徳島'],     prices: [26000, 26000, 28000], house: 13000 },
  { id: 6, name: '九州',       color: '#81c784', spots: ['長崎', '熊本', '鹿児島'],   prices: [30000, 30000, 32000], house: 15000 },
  { id: 7, name: '北海道・沖縄', color: '#7e57c2', spots: ['札幌', '那覇', '石垣'],   prices: [35000, 40000, 45000], house: 17000 },
];

// 建設レベル別の家賃倍率。
// level: 0=更地, 1..4=家(1〜4軒), 5=ホテル。
// 上位レベルほど家賃が大きく跳ね上がる。ホテル級用地は極めて強力。
const RENT_MULTIPLIERS = [0.10, 0.35, 0.70, 1.15, 1.65, 2.30];

// 家賃を算出(100円単位に丸め)
function computeRent(price, level) {
  const m = RENT_MULTIPLIERS[level] || 0;
  return Math.round(price * m / 100) * 100;
}

// 4辺 × 各辺2グループ = 8グループ(各グループ3用地)
const SIDE_GROUPS = [[0, 1], [2, 3], [4, 5], [6, 7]];

// 36マス。角(コード)は 0=給料日 9=刑務所 18=税務署 27=大発明。
// 各辺の構造: [corner] P P P L P P P L  (P=用地, L=ラッキースポット)
const CORNERS = [
  { corner: 'start', name: '給料日', icon: '💰' }, // 0
  { corner: 'jail',  name: '刑務所', icon: '🚔' }, // 9
  { corner: 'tax',   name: '税務署', icon: '🏛️' }, // 18
  { corner: 'goto',  name: '大発明', icon: '🚀' }, // 27
];

const BOARD = [];
for (let side = 0; side < 4; side++) {
  const [ga, gb] = SIDE_GROUPS[side];
  BOARD.push(Object.assign({ type: 'corner', side }, CORNERS[side])); // 角(給料日/刑務所/税務署/大発明)
  BOARD.push({ type: 'prop', group: ga, idx: 0 });                     // P
  BOARD.push({ type: 'prop', group: ga, idx: 1 });                     // P
  BOARD.push({ type: 'prop', group: ga, idx: 2 });                     // P
  BOARD.push({ type: 'lucky', name: 'ラッキー', icon: '🎁' });          // L
  BOARD.push({ type: 'prop', group: gb, idx: 0 });                     // P
  BOARD.push({ type: 'prop', group: gb, idx: 1 });                     // P
  BOARD.push({ type: 'prop', group: gb, idx: 2 });                     // P
  BOARD.push({ type: 'lucky', name: 'ラッキー', icon: '🎁' });          // L
}

// index → 用地情報
function propertyInfo(spaceIdx) {
  const s = BOARD[spaceIdx];
  if (!s || s.type !== 'prop') return null;
  const g = GROUPS[s.group];
  return {
    name: g.spots[s.idx],
    price: g.prices[s.idx],
    group: s.group,
    house: g.house,
  };
}

// グループに属する全マスのindex
function groupSpots(gi) {
  const out = [];
  for (let i = 0; i < BOARD.length; i++) {
    if (BOARD[i].type === 'prop' && BOARD[i].group === gi) out.push(i);
  }
  return out;
}

// ラッキースポットのカード
const LUCKY_CARDS = [
  { text: '株投資で大もうかり!\n+¥8,000',           money: 8000 },
  { text: 'ボーナス支給!\n+¥10,000',               money: 10000 },
  { text: 'デパートの金券で払い戻し\n+¥3,000',    money: 3000 },
  { text: '拾った小銭\n+¥1,000',                  money: 1000 },
  { text: '入院費を払わなければならない\n−¥4,000', money: -4000 },
  { text: '家の修理費\n−¥6,000',                  money: -6000 },
  { text: '学費を払わなければならない\n−¥5,000', money: -5000 },
  { text: '車のメンテナンス費\n−¥3,000',           money: -3000 },
  { text: '交通違反の罰金\n−¥2,000',              money: -2000 },
  { text: 'チャリティー寄付\n−¥2,000',            money: -2000 },
  { text: '宝島を引いた!\n+¥5,000',               money: 5000 },
  { text: '下宿家から家賃を受け取った\n+¥7,000', money: 7000 },
  { text: '配当金を受け取った\n+¥6,000',          money: 6000 },
  { text: '「給料日」へ移動\n(給料日を受け取る)', move: 0 },
  { text: '後戻り…「税務署」へ\n移動して税を払う', move: 18 },
  { text: '3マス進め!\n(通過で給料日を受け取る)', move: 'forward3' },
];

const JAIL_POS = 9; // 刑務所のindex