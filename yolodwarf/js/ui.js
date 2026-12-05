// 화면. 엔진이 돌려준 기록을 재생만 한다. 규칙 계산은 하지 않는다.
import { createGame, dataWithOldTexts, dataWithAdditions, dataWithBase } from './game.js';
import { formulaText, fmtNum, gaugeText } from './engine.js';
import { randomSeed } from './rng.js';

const $ = id => document.getElementById(id);
const won = n => Math.round(n).toLocaleString('ko-KR');

// ── 데이터 ──────────────────────────────────────────────────
let data, additions, additions62, additions63, additions64, baseData;
try {
  // 한 파일로 묶은 판(build-single.mjs)은 데이터를 안에 품고 있다.
  data = globalThis.__YOLO_DATA__ ?? await (await fetch('data/yolodwarf6_data.json', { cache: 'no-store' })).json();
  baseData = globalThis.__YOLO_BASE__ ?? await (await fetch('data/yolodwarf65_proto_base.json', { cache: 'no-store' })).json();   // 6.5 실험판의 뼈대(시제품 1차의 건물)
  additions64 = globalThis.__YOLO_ADD64__ ?? await (await fetch('data/yolodwarf64_additions.json', { cache: 'no-store' })).json();   // 6.4 실험판이 얹는 것
  additions63 = globalThis.__YOLO_ADD63__ ?? await (await fetch('data/yolodwarf63_additions.json', { cache: 'no-store' })).json();   // 6.3 실험판이 얹는 것
  additions62 = globalThis.__YOLO_ADD62__ ?? await (await fetch('data/yolodwarf62_additions.json', { cache: 'no-store' })).json();   // 6.3 실험판이 얹는 것
  additions = globalThis.__YOLO_ADD__ ?? await (await fetch('data/yolodwarf61_additions.json', { cache: 'no-store' })).json();   // 6.1 실험판이 얹는 것
} catch (e) {
  document.body.innerHTML = `<p style="padding:24px;color:#fff">데이터 파일(data/yolodwarf6_data.json, data/yolodwarf61_additions.json)을 읽지 못했습니다. README의 실행 방법대로 <code>npm start</code>로 열었는지, 파일의 쉼표나 따옴표가 깨지지 않았는지 확인해 주세요.<br><br>${e}</p>`;
  throw e;
}
let cfg = data.config;   // 6.2: 판을 시작하면 그 판의 것(game.cfg)으로 바뀐다. 긴 판은 웨이브 수와 목표가 다르다.
const wn = w => w + (cfg.waveZero ? 0 : 1);   // 화면에 적는 웨이브 번호. 긴 판은 0부터 센다.
const N = cfg.boardSize;
const COLORS = { 갈색: '#b98a5a', 초록: '#4fb873', 주황: '#f0923b', 보라: '#a078e8', 빨강: '#e8574e', 분홍: '#f083b8', 노랑: '#e3bf3a', 파랑: '#559fec' };
const ICONS = { 카페: '☕', 운동: '🏋️', 식당: '🍜', 술집: '🍺', 오락: '🕹️', 공연: '🎤', 쇼핑: '🛍️', 휴식: '🛏️' };
const RARITY = data.rarityNames;
const kindInfo = { get: k => (game ? game.data : data).kinds.find(x => x.name === k) };   // 6.5: 업종은 그 판의 데이터에서 읽는다(뼈대에 따라 카페가 있다)
const kindColor = k => COLORS[kindInfo.get(k)?.color] || '#888';
const data61 = dataWithAdditions(data, additions);   // 6.1: "조합과 새 지원 건물"을 켠 판의 데이터
const COMBOS = data61.config.combos;
const REPEATER = (data.buildings.find(b => b.effect.type === 'repeatAdjacentSupports') || {}).name || '';       // 6.0: "꽃밭의 새 효과"를 끈 판의 데이터
const building = name => (game ? game.data : data).buildings.find(b => b.name === name);
const dwarfOf = name => (game ? game.data : data).dwarves.find(d => d.name === name);
const chip = (k, mark = '') => `<span class="chip" style="--c:${kindColor(k)}">${mark}${ICONS[k] || ''} ${k}</span>`;

// ── 저장되는 것: 역대 최고, 시험용 스위치 ─────────────────────
const store = {
  get(key, fallback) { try { const v = localStorage.getItem('yolodwarf65.' + key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(key, v) { try { localStorage.setItem('yolodwarf65.' + key, JSON.stringify(v)); } catch { /* 저장이 막힌 브라우저 */ } },
};
// 6.0의 스위치 넷과 6.1의 스위치 하나. 판을 시작할 때 읽는다(run). 다 끄고 보통이면 데모 1과 똑같이 돈다. 조합만 끄면 6.0과 똑같이 돈다.
const SWITCHES = [
  ['proto', '시제품 1차의 건물 뼈대', '끄면 매장, 지원 건물, 드워프가 6.0의 것으로 돌아가요 (6.4와 같아져요)'],
  ['traits', '특성', '끄면 아무도 특성이 없어요'],
  ['endless', '이어 하기', '끄면 마지막 웨이브를 넘었을 때 바로 클리어 창이 떠요'],
  ['demolish', '철거', '끄면 철거 단추가 없어요'],
  ['flowerbed', '꽃밭의 새 효과', '끄면 꽃밭이 공원에만 들어요 (데모 1)'],
  ['combos', '조합과 새 지원 건물', '끄면 조합이 없고 6.1의 지원 건물 열 채도 나오지 않아요'],
  ['places', '자리를 읽는 지원 건물', '끄면 6.2의 지원 건물 다섯 채(맞은편, 모서리, 가장 먼 매장, 뒤쪽, 같은 변)가 나오지 않아요'],
  ['regulars', '단골과 덱을 고치는 지원 건물', '끄면 드워프 덱이 늘 30마리 그대로이고, 6.3의 지원 건물 여섯 채가 나오지 않아요'],
  ['events', '걷는 도중의 일에 반응하는 지원 건물', '끄면 6.4의 지원 건물 여덟 채가 나오지 않아요 (6.3과 같아져요)'],
  ['long', '긴 판', '끄면 웨이브 다섯에 정비마다 2채를 지어요 (6.1까지의 판). 켜면 웨이브 0부터 12까지, 정비마다 1채예요'],
];
const settings = { preview: false, dislike: true, traits: true, endless: true, demolish: true, flowerbed: true, combos: true, places: true, long: true, regulars: true, events: true, proto: true, difficulty: cfg.defaultDifficulty, ...store.get('settings', {}) };
if (!cfg.difficulties[settings.difficulty]) settings.difficulty = cfg.defaultDifficulty;
const DIFFS = Object.keys(cfg.difficulties);
const diffName = id => cfg.difficulties[id].name;
let run = null;                                   // 이 판이 시작할 때 읽은 스위치와 센 것(새로고침, 철거)
let allTimeBest = store.get('best', null);       // { income, dwarf, seed }

// ── 화면 상태 ────────────────────────────────────────────────
let game;
const ui = { sel: null, hover: null, playing: false, play: null, speed: store.get('speed', 1), skip: false, wake: null, modal: null, drag: null };

function newGame(seed) {
  run = { traits: settings.traits, endless: settings.endless, demolish: settings.demolish, flowerbed: settings.flowerbed, combos: settings.combos, places: settings.places, long: settings.long, regulars: settings.regulars, events: settings.events, proto: settings.proto, refreshes: 0, demolitions: 0 };
  let base = run.proto ? dataWithBase(data, baseData) : data;
  if (run.combos) base = dataWithAdditions(base, additions);
  if (run.places) base = dataWithAdditions(base, additions62.places);
  if (run.long) base = dataWithAdditions(base, additions62.long);
  if (run.long && run.proto) base = dataWithAdditions(base, baseData.long);   // 6.5: 뼈대에 맞춘 목표
  if (run.regulars) base = dataWithAdditions(base, additions63.regulars);
  if (run.events) base = dataWithAdditions(base, additions64.events);
  if (run.combos || run.places || run.long || run.regulars || run.events) base = dataWithAdditions(base, additions62.draw);   // 후보가 뜨는 몫
  game = createGame(run.flowerbed ? base : dataWithOldTexts(base), { seed: seed || randomSeed(), dislike: settings.dislike, difficulty: settings.difficulty, traits: run.traits });
  cfg = game.cfg;
  Object.assign(ui, { sel: null, hover: null, playing: false, play: null, skip: false, modal: 'intro', copy: null });
  $('log').innerHTML = '';
  try { history.replaceState(null, '', '?seed=' + encodeURIComponent(game.state.seed)); } catch { /* 주소를 못 바꾸는 곳 */ }
  render();
}

// 6.0: 낱말의 풀이(올려 두면 뜬다), 글 속의 [업종] 표지, 자라는 지원 건물의 "지금" 값
const TERMS = {
  '만취 상태': `취기가 ${cfg.drunkThreshold} 이상인 상태입니다.`,
  '포만 상태': `포만감이 ${cfg.fullThreshold} 이상인 상태입니다.`,
  '피로': '피로는 드워프가 휴식이 아닌 매장을 이용할 때마다 1씩 쌓이고, 바퀴를 마치면 0이 됩니다. 휴식 매장은 피로를 주지 않습니다.',
  '지나칩니다': '드워프가 이 매장을 이용하지 않고 지나갑니다. 매출도 스택도 생기지 않습니다.',
  '요금이 가장 높은 매장': '지금 요금이 가장 높은 매장 한 곳입니다. 같으면 입구에서 가까운 매장입니다. 웨이브 도중에 자란 요금은 치지 않습니다.',
};
const term = (w, shown = w) => `<span class="term" title="${TERMS[w]}">${shown}</span>`;
const rich = text => text
  .replace(/\[([^\]]+)\]/g, (_, k) => `<span class="kindword" style="--c:${kindColor(k)}">${ICONS[k] || ''}${k}</span>`)
  .replace(new RegExp(Object.keys(TERMS).join('|'), 'g'), w => term(w));
// 건물의 글. 자라는 지원 건물 넷은 끝에 지금 값을 붙인다. m은 옆의 발전소가 거는 배수, g는 이 웨이브에서 마친 바퀴 수.
function buildingText(b, m = 1, g = 0, tile = -1) {
  const e = b.effect || {}, onBoard = arguments.length > 1, kindMark = k => (k ? `${ICONS[k] || ''}${k}` : '없음');
  let now = '';
  // 6.5: 시제품 1차의 건물
  if (e.type === 'growFeeAllExtra' && onBoard) now = ` (지금 +${fmtNum(e.amountPerExtraLap * viewGx())})`;
  else if (e.type === 'likeMost' && onBoard) now = ` (지금 ${kindMark(ui.prep.walk.likeAll)})`;
  else if (e.type === 'everyNth' && game) now = ` (지금 ${(ui.play ? ui.play.eventCount : game.state.eventCount) % e.every}번째)`;
  else if (e.type === 'trend' && game) now = ` (지금 ${kindMark(game.trendAt(game.state.wave))})`;
  else if (e.type === 'popup' || e.type === 'construction') now = ` (지금 ${tile >= 0 && game.state.timers[tile] != null ? game.state.timers[tile] : e.waves}번 남음)`;
  else if (e.type === 'feePerEmpty' && onBoard) { const n = game.state.board.filter(x => x == null).length; now = ` (지금 +${e.amount * n} · 빈 칸 ${n})`; }
  if (now) { /* 위에서 정했다 */ } else if (e.amountPerLap != null) now = ` (지금 +${fmtNum(e.amountPerLap * m * g)})`;
  else if (e.addPerLap != null) now = ` (지금 ×${fmtNum(1 + e.addPerLap * m * g)})`;
  else if (e.type === 'runMult') { const n = runCount(b); now = ` (지금 ×${fmtNum(1 + e.per * m * n)} · ${n}번)`; }   // 6.1: 판 내내 자라는 건물
  else if (e.type === 'multPerEmpty' && arguments.length > 1) { const n = game.state.board.filter(x => x == null).length; now = ` (지금 ×${fmtNum(1 + e.per * m * n)} · 빈 칸 ${n})`; }
  return rich(b.text) + now;
}
// 6.1: 판 내내 자라는 건물이 지금까지 센 횟수. 드워프가 도는 동안의 해장 연구소는 그때까지 풀린 만큼만.
function runCount(b) {
  const sober = ui.play && ui.play.info.prep.dyn.sober;
  if (sober && sober.name === b.name) return sober.count + ui.play.sobered;
  return game.state.counters[b.name] || 0;
}
// 6.1: 조합의 이름표. "거리 3"
const comboName = c => `${COMBOS[c.type].name} ${c.size}`;
const comboColor = c => (c.type === 'street' ? kindColor(c.kind) : c.type === 'twins' ? '#f2e9d8' : '#8fe3ff');
const comboTable = () => `<table class="combos"><tr><th>조합</th><th>조건</th><th>이웃한 매장 수 → 매출</th></tr>${Object.values(COMBOS).map(c =>
  `<tr><td class="nw"><b>${c.name}</b></td><td>${c.text}</td><td>${Object.entries(c.mult).map(([n, m], i, all) => `${n}${i === all.length - 1 && c !== COMBOS.twins ? '채 이상' : '채'} <b>×${fmtNum(m)}</b>`).join(' · ')}</td></tr>`).join('')}</table>
  <p class="dim">조합에 든 매장은 모두 그 ×를 받습니다. 지원 건물이나 빈 칸이 사이에 끼면 끊깁니다. 11번 칸과 입구(0번)도 이웃입니다. 한 매장은 한 조합에만 들고, 가장 유리하게 나눕니다.</p>`;
// 6.2: 건물 글에 다 못 적은 것. 살펴보기 창에만 나온다.
const NOTES = {
  runMult_sober: '매장을 이용한 뒤 취기가 만취 상태의 문턱 아래로 내려간 때만 셉니다. 바퀴가 끝나 스택이 사라지는 것은 세지 않습니다. 풀린 바로 다음 매장부터 커집니다.',
  multAfterRefuse: '두 번 지나치면 ×4, 세 번이면 ×8입니다. 쌓인 것은 매장 한 곳에서 쓰고 사라집니다. 바퀴가 끝나면 안 쓴 것도 사라집니다. 지원 건물이나 빈 칸을 지나는 것은 세지 않습니다.',
  multOpposite: '정반대 칸은 보드 한가운데를 가로질러 마주 보는 칸입니다. 이 건물에 마우스를 올리면 보드에 표시됩니다.',
  multLastShop: '매장을 더 뒤 칸에 지으면 대상이 그 매장으로 바뀝니다.',
  multAfter: '입구(0번)에 가까이 지을수록 많은 매장에 걸립니다. 입구를 넘어가지는 않습니다.',
  multSameSide: '보드의 네 줄은 0~3번, 3~6번, 6~9번, 9~0번 칸입니다.',
  comboBridge: '이 건물 자체는 조합의 채수에 들지 않습니다.',
  multUncombined: '조합표는 위쪽의 덱 단추를 누르면 나옵니다.',
  multLastSend: '첫 번째와 두 번째로 보내는 드워프에게는 걸리지 않습니다.',
};
Object.assign(NOTES, {
  deckExtraCopy: '덱에 같은 드워프가 여러 장이면 그만큼 자주 나옵니다. 덱은 위쪽의 덱 단추에서 봅니다.',
  regularStartSat: '단골은 한 번이라도 보낸 적이 있는 드워프입니다. 만족도는 추가 바퀴를 도는 데 씁니다.',
  dealTopKind: '웨이브를 시작할 때의 보드로 정합니다. 덱에 그런 드워프가 남아 있지 않으면 걸리지 않습니다.',
  traitOnSend: '특성은 그 드워프를 다음에 보낼 때부터 듭니다. 단골로 만들 드워프를 고르는 데 씁니다.',
  extraChoice: '보내는 수는 그대로 한 번에 1마리입니다.',
  deckPurge: '지을 때 한 번만 일어납니다. 서로 다른 드워프가 12마리는 남습니다. 철거하고 다시 지으면 또 일어납니다.',
});
Object.assign(NOTES, {
  onDislikeMult: '좋아하는 업종과 싫어하는 업종이 함께 든 매장에는 걸리지 않습니다. 설정에서 싫어하는 업종을 끄면 걸리지 않습니다.',
  onAgainMult: '첫 이용에는 걸리지 않고, 한 번 더 이용하는 쪽에만 걸립니다.',
  cleanLapMult: '바퀴를 마치는 순간에 게이지, 취기, 흥이 모두 0이어야 합니다. 스택을 주는 매장을 한 번도 이용하지 않았거나, 쌓은 것을 그 바퀴 안에 다 쓴 경우입니다.',
  onLikeRunMult: '이용한 바로 다음 매장부터 커집니다. 좋아하는 업종과 싫어하는 업종이 함께 든 매장은 세지 않습니다.',
  onDrunkLapMult: '취기가 만취 상태의 문턱을 넘긴 그 매장의 다음 매장부터 걸립니다. 바퀴가 끝나면 사라집니다.',
  lapFirstMult: '첫 바퀴는 ×1이라 걸리지 않습니다. 한 번 더 이용하는 것은 첫 이용이 아닙니다.',
  onFeverMult: '추가 바퀴 첫 번째에 ×2, 두 번째에 ×4, 세 번째에 ×8입니다.',
  runMult_longRun: '기본 바퀴와 추가 바퀴를 합쳐 셉니다. 드워프가 떠난 다음에 커집니다.',
});
Object.assign(NOTES, {   // 6.5: 시제품 1차의 건물. 그때의 제작 요청서 4절을 줄여 적었다
  pass: '드워프가 이 칸에 올 때마다 일어납니다. 추가 바퀴에도, 회전교차로로 다시 지날 때도 일어납니다.',
  keepStack: '다른 스택은 사라집니다. 드워프가 떠나면 흥도 사라집니다. 보드 어디에 있든 일합니다.',
  tip: '팁은 자금에만 들어옵니다. 매출 기록과 "한 번에 올린 최고 매출"에는 들지 않습니다.',
  likeMost: '휴식은 빼고 셉니다. 같으면 그 업종의 첫 매장이 입구에 가까운 쪽입니다. 그 업종을 싫어하는 드워프는 좋아함과 싫어함이 함께 있어 만족도가 바뀌지 않습니다.',
  roundabout: '매장이면 다시 이용하고, 산책로나 2호점 같은 건물도 다시 일합니다. 스택은 그대로 들고 갑니다. 입구(0번) 앞으로는 넘어가지 않습니다. 바퀴마다 한 번입니다.',
  returnDwarf: '다시 나온 드워프를 또 보내면 또 나옵니다. 그 웨이브 안에서만입니다.',
  extraSend: '웨이브를 시작할 때 보드에 있어야 합니다.',
  shareKinds: '양옆 1칸이 모두 매장이어야 합니다. 건넨 업종은 취향, 조합, 다른 지원 건물이 모두 봅니다. 피로와 휴식의 일은 본래 업종으로만 봅니다.',
  campus: '그 매장이 1 이상 주는 스택마다 +1입니다. 주지 않는 스택은 그대로입니다.',
  merger: '웨이브를 통과한 뒤에 일합니다. 양옆 1칸이 모두 매장이어야 합니다. 그 웨이브의 매출이 같으면 ★이 많은 쪽, 그것도 같으면 입구에 가까운 쪽이 남습니다. 남는 쪽이 이미 ★★★이면 아무 일도 없습니다. ★ 하나마다 매출 ×2입니다.',
  demolitionIncome: '직접 철거할 때와 대기업 사옥이 철거할 때 모두입니다. 이번 정비에 지은 매장은 0입니다. 지원 건물의 철거에는 없습니다.',
  popup: '웨이브를 치를 때마다 하나 줄고 0이 되면 사라집니다. 자리를 옮겨도 남은 횟수는 그대로입니다.',
  construction: '보드에 공사 현장이나 랜드마크가 있으면 후보에 나오지 않습니다. 랜드마크는 "모든 매장은 매출 ×2"입니다.',
  everyNth: '2호점에서의 이용과 회전교차로로 다시 한 이용도 셉니다. 지나친 것은 세지 않습니다. 세기는 다음 드워프, 다음 웨이브로 이어집니다. 철거하면 사라집니다.',
  trend: '유행하는 업종은 웨이브마다 하나씩 정해져 있습니다. 바로 앞 웨이브와 같은 업종은 나오지 않습니다.',
  interest: '자금을 10으로 나눈 몫(소수 버림)입니다.',
  loan: '철거해도 오른 목표는 그대로입니다. 다시 지으면 또 빌립니다. 웨이브 0은 목표가 0이라 빌리는 돈도 0입니다.',
  vip: '2호점에서 그 매장을 이용할 때도 똑같이 지나칩니다. 거리 표지판이 더한 업종도 좋아하는 업종으로 칩니다.',
  original: '구름다리가 건넨 업종도 봅니다.',
  streak: '빈 칸이나 지원 건물이 끼면 끊깁니다. 마지막 칸과 입구(0번)는 이어진 것으로 봅니다. 이 건물은 보드 어디에 있어도 됩니다. 조합의 ×와 따로 걸립니다.',
  growFeeAllExtra: '추가 바퀴에 들어설 때마다 자랍니다. 자란 값은 웨이브가 끝나면 처음으로 돌아갑니다.',
  feePerEmpty: '빈 칸을 채우면 그만큼 줄어듭니다.',
  restMultAdjacent: '휴식 매장이 피로를 만족도로 바꿀 때 걸립니다.',
});
const noteOf = b => { const e = b.effect || {}, t = NOTES[e.type === 'runMult' ? `runMult_${e.on}` : e.type]; return t ? `<p class="dim">${t}</p>` : ''; };
// 6.3: 드워프 덱(같은 드워프가 여러 장일 수 있다)과 단골
const roster = () => game.state.roster || game.pool;
const copiesOf = name => roster().filter(n => n === name).length;
const deckLabel = () => (game.state.roster ? `덱 ${game.state.roster.length}장` : `덱 ${game.pool.length}마리`);
const regularBadge = name => (game.state.sent && game.state.sent[name] ? ` <span class="regular" title="보낸 적이 있는 드워프예요. 보낼 때마다 덱에 한 장씩 더 들어가요.">단골 ${game.state.sent[name]}번 · 덱 ${copiesOf(name)}장</span>` : '');
const grows = b => b && b.effect && (b.effect.amountPerLap != null || b.effect.addPerLap != null);
const namesByType = (...types) => game.data.buildings.filter(b => types.includes(b.effect.type)).map(b => b.name);
const refuseNote = b => (b.refuses === 'drunk' ? `만취 상태: ${TERMS['만취 상태']}` : b.refuses === 'full' ? `포만 상태: ${TERMS['포만 상태']}` : '');

// 6.0: 특성, 목표의 줄, 조사
const traitOf = name => { const id = game.state.traits[name]; return id ? game.engine.trait(id) : null; };
const badge = name => { const t = traitOf(name); return t ? ` <span class="trait" title="${t.text}">${t.name}</span>` : ''; };
const eul = w => { const c = w.charCodeAt(w.length - 1); return c >= 0xAC00 && c <= 0xD7A3 ? ((c - 0xAC00) % 28 ? '을' : '를') : '을(를)'; };
const stackText = st => [st.gauge ? gaugeText(st.gauge) : '', st.drunk ? `취기 ${st.drunk}` : '', st.hype ? `흥 ${st.hype}` : ''].filter(Boolean).join(', ');
// 목표를 보여 줄 웨이브들. 다섯째까지, 이어 하기가 켜져 있으면 다음 목표 하나를 더. 길어지면 뒤의 일곱만.
function targetWaves(whole = false) {
  const last = run.endless ? Math.max(cfg.waves, game.state.wave + 1) : cfg.waves - 1;
  const all = Array.from({ length: last + 1 }, (_, i) => i), from = Math.max(0, Math.min(game.state.wave - 1, all.length - 7));   // 6.2: 지금 웨이브가 보이게 일곱 칸
  return whole && all.length <= 15 ? all : all.slice(from, from + 7);
}
const waveLabel = w => (w >= cfg.waves ? `웨이브 ${w + 1} · 이어 하기` : `웨이브 ${w + 1}`);

// ── 보드의 칸 자리: 사각 고리. 0번이 왼쪽 위, 시계 방향 ───────
const COLS = Math.ceil((N + 4) / 4), ROWS = (N + 4) / 2 - COLS;
function tilePos(i) {
  if (i < COLS) return { r: 1, c: i + 1, dir: i === COLS - 1 ? '↓' : '→' };
  if (i < COLS + ROWS - 1) return { r: i - COLS + 2, c: COLS, dir: i === COLS + ROWS - 2 ? '←' : '↓' };
  if (i < 2 * COLS + ROWS - 2) return { r: ROWS, c: COLS - (i - (COLS + ROWS - 2)), dir: i === 2 * COLS + ROWS - 3 ? '↑' : '←' };
  return { r: ROWS - (i - (2 * COLS + ROWS - 3)), c: 1, dir: i === N - 1 ? '→' : '↑' };
}

// ── 그리기 ──────────────────────────────────────────────────
function render() {
  ui.prep = ui.playing ? ui.play.info.prep : game.prep();
  renderTop(); renderBoard(); renderCenter(); renderTray(); renderDetail(); renderModal(); applyHighlights();
}

function renderTop() {
  const s = game.state, P = ui.play;
  const money = P ? P.money : s.money, target = game.target();
  const best = P ? Math.max(P.info.bestBefore, P.total) : (s.bestSend ? s.bestSend.income : 0);
  const pct = target > 0 ? Math.min(100, (money / target) * 100) : 100;
  $('top').innerHTML = `
    <div class="brand">욜로드워프 <small>6.5 실험판</small></div>
    <div class="stat"><label>웨이브</label><b>${wn(s.wave)}</b><small>${s.wave >= cfg.waves ? '· 이어 하기' : `/ ${wn(cfg.waves - 1)}`}</small><i class="diff" title="난이도. 판 도중에는 바꿀 수 없어요">${diffName(s.difficulty)}</i></div>
    <div class="stat money ${money >= target ? 'hit' : ''}"><label>자금 / 목표</label><b id="money">${won(money)}</b><small>/ ${won(target)}${s.borrowed ? ` <i title="대출 창구에서 빌린 돈이에요. 목표가 그만큼 올랐어요">· 빌린 돈 ${won(s.borrowed)}</i>` : ''}</small>
      <div class="bar"><i style="width:${pct}%"></i></div></div>
    <div class="stat"><label>한 번에 올린 최고 매출</label><b>${won(best)}</b></div>
    <div class="stat"><label>역대 최고</label><b>${won(Math.max(P ? P.allBefore : allTimeBest ? allTimeBest.income : 0, best))}</b></div>
    <div class="grow"></div>
    ${settings.preview || !settings.dislike ? '<span class="flag">시험용 스위치 켜짐</span>' : ''}${offFlag()}
    <button data-act="deck">${deckLabel()}</button>
    <button data-act="settings">설정</button>
    <button data-act="restart">새 판</button>
    <div class="seed" title="같은 씨앗을 설정에 넣으면 같은 판을 다시 해요">씨앗 <b>${s.seed}</b></div>`;
}

function offFlag() {   // 6.0의 스위치 가운데 이 판에서 꺼진 것
  const off = SWITCHES.filter(([k]) => !run[k]).map(x => x[1]);
  if (!off.length) return '';
  return `<span class="flag">${off.length === SWITCHES.length && game.state.difficulty === cfg.defaultDifficulty ? '데모 1 그대로' : '꺼짐: ' + off.join(', ')}</span>`;
}

function tileStats(i, g) {
  const p = ui.prep, e = game.engine;
  const fee = e.feeAt(p, i, g) + (p.growFeeX ? p.growFeeX[i] * viewGx() : 0), mult = e.multAt(p, i, g);
  return `<span class="fee" data-v="${fee}">요금 <b>${fmtNum(fee)}</b></span>` +
    (mult !== 1 ? `<span class="mult" data-v="${mult}">×<b>${fmtNum(mult)}</b></span>` : '') +
    (p.again[i] ? `<span class="again">+${p.again[i]}회</span>` : '');
}
const viewGx = () => (ui.play ? ui.play.gx : game.state.phase === 'pick' ? game.state.gx : 0);   // 6.5: 이 웨이브의 추가 바퀴 수
const stars = i => (game.state.levels[i] ? ` <em class="lv" title="★ 하나마다 매출 ×2">${'⭐'.repeat(game.state.levels[i])}</em>` : '');
const viewG = () => (ui.play ? ui.play.g : game.state.phase === 'pick' ? game.state.g : 0);

function renderBoard() {
  const s = game.state, p = ui.prep, g = viewG();
  const canEdit = game.canEditBoard() && !ui.playing;
  let html = '';
  for (let i = 0; i < N; i++) {
    const pos = tilePos(i), name = s.board[i], b = name && building(name);
    const style = `grid-row:${pos.r};grid-column:${pos.c}`;
    const no = `<span class="tno">${i === 0 ? '0 · 입구' : i}${run.places && cfg.corners?.includes(i) ? ' · 모서리' : ''}</span><span class="arrow">${pos.dir}</span><span class="taste"></span>`;
    if (!b) { html += `<div class="tile empty" data-tile="${i}" style="${style}">${no}<span class="plus">빈 칸</span></div>`; continue; }
    if (b.group === 'shop') {
      const grow = [p.growFee[i] ? `요금 +${fmtNum(p.growFee[i])}` : '', p.growMult[i] ? `매출 ×${fmtNum(p.growMult[i])}` : ''].filter(Boolean).join(' · ');
      const cb = p.comboOf && p.comboOf[i] >= 0 ? p.combos[p.comboOf[i]] : null;   // 6.1: 이 매장이 든 조합
      html += `<div class="tile shop ${p.top === i ? 'top' : ''} ${cb ? 'incombo' : ''}" data-tile="${i}" style="${style}${cb ? `;--cc:${comboColor(cb)}` : ''}" draggable="${canEdit}">
        <div class="kbar">${p.kindsAt[i].map(k => `<i style="background:${kindColor(k)}"></i>`).join('')}</div>${no}
        <div class="tname">${p.kindsAt[i].map(k => ICONS[k] || '').join('')} ${b.name}${stars(i)}</div>
        <div class="tkind">${cb ? `<em class="cmb">🔗 ${comboName(cb)} ×${fmtNum(cb.mult)}</em>` : p.kindsAt[i].join(' + ')}${p.top === i ? ` <em class="star">★${cb ? '' : ' 최고 요금'}</em>` : ''}</div>
        <div class="tstats">${tileStats(i, g)}</div>
        ${grow ? `<div class="tgrow">▲ 바퀴마다 ${grow}</div>` : ''}</div>`;
    } else {
      html += `<div class="tile support" data-tile="${i}" style="${style}" draggable="${canEdit}">
        <div class="kbar"><i></i></div>${no}
        <div class="tname">⚙️ ${b.name}</div>
        <div class="tkind">지원 · ${RARITY[b.rarity] || ''}${p.supportMult[i] > 1 ? ` <em class="boost">효과 ×${p.supportMult[i]}</em>` : ''}${s.timers[i] != null ? ` <em class="boost">⏳ ${s.timers[i]}</em>` : ''}</div>
        <div class="ttext">${buildingText(b, p.supportMult[i], g, i)}</div></div>`;
    }
  }
  html += `<div id="center" style="grid-row:2/${ROWS};grid-column:2/${COLS}"></div><div id="fx"><div id="token" hidden>🧔</div></div>`;
  $('board').innerHTML = html;
  $('board').className = ui.play && ui.play.fever ? `fever f${Math.min(ui.play.fever, 4)}` : '';
  if (ui.play && ui.play.tile >= 0) placeToken(ui.play.tile, 0);
}

function stackHud(P) {
  const { gauge, drunk, hype } = P.stacks;
  const drunkOn = drunk >= cfg.drunkThreshold, fullOn = -gauge >= cfg.fullThreshold;
  const pos = Math.max(-6, Math.min(6, gauge));
  return `<div class="hud-row"><span class="gauge" title="허기와 포만감은 한 눈금의 양 끝이에요">
      <i class="gl">포만감</i><span class="gtrack"><em style="left:${50 + pos * (50 / 6)}%"></em></span><i class="gr">허기</i></span>
      <b class="${gauge > 0 ? 'hungry' : gauge < 0 ? 'fullv' : ''}">${gaugeText(gauge)}</b>${fullOn ? `<span class="state full">${term('포만 상태')}</span>` : ''}
      <span class="st">🍺 취기 <b>${drunk}</b></span>${drunkOn ? `<span class="state drunk">${term('만취 상태')}</span>` : ''}<span class="st">🎵 흥 <b>${hype}</b></span>${cfg.fatiguePerUse ? `<span class="st" title="${TERMS['피로']}">💤 피로 <b>${P.tired || 0}</b></span>` : ''}</div>`;
}

function renderCenter() {
  const s = game.state, P = ui.play, c = $('center');
  if (!c) return;
  if (P) {
    const d = dwarfOf(P.info.dwarf);
    const need = P.lap < P.baseLaps ? null : P.lapCost;
    c.innerHTML = `<div class="hud ${P.fever ? 'fever' : ''}">
      <div class="hud-head"><b>🧔 ${d.name}</b>${badge(d.name)}
        <span class="lapno">${P.fever ? `🔥 추가 바퀴 ${P.fever}` : `바퀴 ${P.lap}`}</span></div>
      ${stackHud(P)}
      <div class="hud-row sat"><span class="st">😊 만족도 <b id="satv">${P.sat}</b></span>
        <span class="st">다음 한 바퀴 값 <b>${P.lapCost}</b></span>
        <span class="pips">${Array.from({ length: Math.min(P.lapCost, 12) }, (_, k) => `<i class="${k < P.sat ? 'on' : ''}"></i>`).join('')}</span>
        ${need == null ? `<small>${P.baseLaps === cfg.baseLaps ? '첫 바퀴는 무조건 한 바퀴 더' : `기본 ${P.baseLaps}바퀴까지는 무조건 한 바퀴 더`}</small>` : ''}</div>
      <div class="hud-row sums"><span>이번 드워프 <b>${won(P.total)}</b></span><span>이번 웨이브 <b>${won(P.waveIncome)}</b></span><span>마친 바퀴 g <b>${P.g}</b></span></div>
      <div class="banner ${P.banner ? P.banner.cls : ''}">${P.banner ? P.banner.html : ''}</div></div>`;
    return;
  }
  const sends = s.waveSends.map((x, i) => `<li>${i + 1}. ${x.dwarf} <b>${won(x.income)}</b> <small>${x.laps}바퀴</small></li>`).join('');
  if (s.phase === 'prep') {
    c.innerHTML = `<div class="info"><h2>정비 <small>웨이브 ${wn(s.wave)} 준비</small></h2>
      <p>후보를 골라 빈 칸에 지어요. <b>남은 건설 ${s.buildsLeft} / ${cfg.buildsPerPrep}</b></p>
      ${game.target() === 0 ? '<p class="good">웨이브 0은 목표가 없어요. 그냥 통과해요. 번 돈은 그대로 가져가요.</p>' : ''}
      <p class="dim">후보를 끌어다 놓거나, 후보를 누른 뒤 빈 칸을 눌러요.<br>지은 건물은 끌어서 자리를 바꿔요(무료, 횟수 제한 없음).<br>드워프는 <b>입구(0번)</b>에서 화살표 방향으로 돌아요.${run.combos ? '<br><b>매장을 이웃해 지으면 조합</b>이 돼요. 조합표는 위쪽의 덱 단추에 있어요.' : ''}</p></div>`;
  } else if (s.phase === 'pick') {
    c.innerHTML = `<div class="info"><h2>웨이브 ${wn(s.wave)} <small>보내기 ${s.sendIndex + 1} / ${s.sends}</small></h2>
      <p>아래 셋 가운데 하나를 골라 보내요. 안 고른 둘은 버려져요.</p>
      <ul class="sends">${sends}</ul>
      <p class="dim">이번 웨이브의 매출 <b>${won(s.waveIncome)}</b> · 마친 바퀴 g <b>${s.g}</b>${s.g ? ' (자라는 지원 건물이 그만큼 자라 있어요)' : ''}<br>고르기 전에 자리 바꾸기를 할 수 있어요.</p></div>`;
  } else if (s.phase === 'judge') {
    const j = s.judge;
    const goOn = j.cleared && run.endless;   // 6.0: 다섯째를 넘으면 이어 할지 고른다
    const head = j.cleared ? '🎉 클리어!' : j.passed ? `✅ 웨이브 ${wn(s.wave)} 통과` : s.cleared ? `🏁 웨이브 ${wn(s.wave)}에서 멈췄어요 <small>결과는 클리어</small>` : `💀 웨이브 ${wn(s.wave)} 실패`;
    c.innerHTML = `<div class="info judge ${j.passed || s.cleared ? 'pass' : 'failj'}"><h2>${head}</h2>
      <p>자금 <b>${won(j.money)}</b> / 목표 <b>${won(j.target)}</b>${j.passed ? '' : ` — ${won(j.target - j.money)} 모자라요`}</p>
      <ul class="sends">${sends}</ul>
      ${goOn ? `<button class="primary" data-act="continue">이어 하기 ▶</button> <button data-act="proceed">여기서 끝내기</button>
        <p class="dim">이어 하면 웨이브 ${wn(s.wave + 1)}의 목표는 ${won(game.targetAt(s.wave + 1))}이에요. 목표는 웨이브마다 ×${fmtNum(cfg.endless.targetRatio)}로 커져요.</p>`
      : `<button class="primary" data-act="proceed">${j.passed && !j.cleared ? '다음 정비로' : '결과 보기'}</button>`}</div>`;
  } else c.innerHTML = '';
}

function buildingCard(b) {
  return b.group === 'shop'
    ? `<div class="kbar">${b.kinds.map(k => `<i style="background:${kindColor(k)}"></i>`).join('')}</div>
       <div class="cname">${b.name}</div><div class="ckind">${b.kinds.map(k => (ICONS[k] || '') + k).join(' + ')}</div>
       <div class="cfee">요금 <b>${b.fee}</b></div><div class="ctext">${buildingText(b)}</div>`
    : `<div class="kbar"><i></i></div><div class="cname">⚙️ ${b.name}</div><div class="ckind">지원</div>
       <div class="cfee rar-${b.rarity}">${RARITY[b.rarity] || ''}</div><div class="ctext">${buildingText(b)}</div>`;
}

function dwarfCard(name, i, extra = '') {
  const d = dwarfOf(name);
  return `<div class="dwarf ${extra}" data-dwarf="${i}" data-name="${name}">
    <div class="dname">🧔 ${d.name}${badge(name)}${regularBadge(name)}</div>
    <div class="dtaste">${d.likes.map(k => kindInfo.get(k).taste).join(' · ')}</div>
    <div class="drow"><span class="mark like">♥ 좋아함</span>${d.likes.map(k => chip(k)).join('')}</div>
    <div class="drow"><span class="mark hate">✕ 싫어함</span>${chip(d.dislikes)}</div>
    ${traitOf(name) ? `<div class="dtrait">✦ ${traitOf(name).name}: ${rich(traitOf(name).text)}</div>` : ''}`;
}

function renderTray() {
  const s = game.state, t = $('tray');
  if (ui.playing) {
    const P = ui.play;
    t.innerHTML = `<div class="dwarves">${P.choices.map((n, i) => dwarfCard(n, i, n === P.info.dwarf ? 'chosen' : 'gone') + `<div class="dfoot">${n === P.info.dwarf ? '도는 중…' : '버려짐'}</div></div>`).join('')}</div>
      <div class="actions"><div class="speed">빠르기 ${[1, 2, 4].map(x => `<button data-act="speed" data-x="${x}" class="${ui.speed === x ? 'on' : ''}">×${x}</button>`).join('')}</div>
      <button data-act="skip">건너뛰기 ⏭</button><small>건너뛰어도 결과는 같아요</small></div>`;
  } else if (s.phase === 'prep') {
    const cost = game.refreshCost();
    t.innerHTML = `<div class="cands">${s.candidates.map((c, i) => c
      ? `<div class="cand ${building(c.name).group} ${c.frozen ? 'frozen' : ''} ${ui.sel?.type === 'cand' && ui.sel.slot === i ? 'sel' : ''}" data-cand="${i}" draggable="${s.buildsLeft > 0}">
          ${buildingCard(building(c.name))}<button class="freeze" data-act="freeze" data-slot="${i}">${c.frozen ? '🔒 잠금 (해제)' : '잠금'}</button></div>`
      : '<div class="cand none">지음</div>').join('')}</div>
      <div class="actions"><div class="builds">남은 건설 <b>${s.buildsLeft}</b> / ${cfg.buildsPerPrep}</div>
      <button data-act="refresh" ${game.canRefresh() ? '' : 'disabled'}>🔄 새로고침 <b>${won(cost)}</b></button>
      <button class="primary" data-act="startWave">웨이브 ${wn(s.wave)} 시작 ▶</button></div>`;
  } else if (s.phase === 'pick') {
    t.innerHTML = `<div class="dwarves">${s.choices.map((n, i) => {
      const pv = settings.preview ? game.preview(i) : null;
      return dwarfCard(n, i, 'pickable') + `<div class="dfoot">${pv ? `<span class="pv">예상 매출 ${won(pv.income)} · ${pv.laps}바퀴</span>` : ''}<button class="primary" data-act="send" data-i="${i}">보내기</button></div></div>`;
    }).join('')}</div>
      <div class="actions"><div class="builds">보내기 <b>${s.sendIndex + 1}</b> / ${s.sends}</div><small>카드에 마우스를 올리면 좋아하는 매장(♥)과 싫어하는 매장(✕)이 보드에 표시돼요</small></div>`;
  } else t.innerHTML = `<div class="actions wide"><small>${s.phase === 'judge' ? '판정 결과는 보드 가운데에 있어요.' : ''}</small></div>`;
}

// ── 살펴보기 창 ──────────────────────────────────────────────
function detailTile(i) {
  const s = game.state, p = ui.prep, name = s.board[i];
  if (!name) return `<h3>${i}번 칸 <small>빈 칸</small></h3><p class="dim">드워프는 그냥 지나가요.</p>`;
  const b = building(name), src = p.sources[i], g = viewG();
  const from = x => `${x.name}<small>(${x.from}번 칸${x.m > 1 ? `, ${REPEATER} ×${x.m}` : ''})</small>`;
  if (b.group === 'support') {
    const t = p.targets[i];
    return `<h3>⚙️ ${b.name} <small>${i}번 칸 · 지원 · ${RARITY[b.rarity]}</small></h3><p>${buildingText(b, p.supportMult[i], g, i)}</p>
      ${grows(b) ? '<p class="dim">자란 값은 웨이브가 끝나면 처음으로 돌아갑니다.</p>' : ''}
      ${b.effect.type === 'runMult' ? '<p class="dim">자란 값은 웨이브가 끝나도 그대로 남습니다. 이 건물을 철거하면 처음으로 돌아갑니다.</p>' : ''}
      ${noteOf(b)}
      ${p.supportMult[i] > 1 ? `<p class="good">${REPEATER}가 옆에 있어 효과가 ${p.supportMult[i]}번 걸려요.</p>` : ''}
      <p>닿는 칸: ${t.length ? t.map(j => `<b>${j}번 ${s.board[j]}</b>`).join(', ') : '<span class="dim">지금은 없어요</span>'}</p>`;
  }
  const fees = src.filter(x => x.type === 'fee'), mults = src.filter(x => x.type === 'mult');
  const cb = p.comboOf && p.comboOf[i] >= 0 ? p.combos[p.comboOf[i]] : null, cadd = src.filter(x => x.type === 'comboAdd'), conds = src.filter(x => x.type === 'cond');   // 6.1
  const agains = src.filter(x => x.type === 'again'), gf = src.filter(x => x.type === 'growFee'), gm = src.filter(x => x.type === 'growMult'), br = src.filter(x => x.type === 'branch');
  const e = game.engine;
  let h = `<h3>${b.name}${stars(i)} <small>${i}번 칸</small> ${p.kindsAt[i].map(k => chip(k)).join('')}</h3><p>${buildingText(b)}</p><table class="calc">`;
  h += `<tr><th>요금</th><td>기본 ${b.fee}${fees.map(x => ` + ${from(x)} ${x.value}`).join('')}${fees.length ? ` = <b>${p.fee[i]}</b>` : ''}</td></tr>`;
  if (run.combos) h += `<tr><th>조합</th><td>${cb ? `<b>${comboName(cb)}</b> <small>(${cb.tiles.map(j => `${j}번`).join('·')} 칸)</small> ×${fmtNum(cb.mult - cadd.reduce((a, x) => a + x.value, 0))}${cadd.map(x => ` + ${from(x)} ${fmtNum(x.value)}`).join('')}${cadd.length ? ` = <b>×${fmtNum(cb.mult)}</b>` : ''}` : '<span class="dim">없음 · 이웃한 매장과 조합을 이루지 못했어요</span>'}</td></tr>`;
  const mparts = [cb ? `조합 ×${fmtNum(cb.mult)}` : '', ...mults.filter(x => x.value !== 1).map(x => `${from(x)} ×${fmtNum(x.value)}`)].filter(Boolean);
  h += `<tr><th>곱</th><td>${mparts.length ? mparts.join(' · ') + ` = <b>×${fmtNum(p.mult[i])}</b>` : '<span class="dim">×1</span>'}</td></tr>`;
  if (conds.length) h += `<tr><th>때에 따라</th><td>${conds.map(x => (x.value == null ? from(x) : `${from(x)} ×${fmtNum(x.value)}`)).join(' · ')} <small>(조건이 맞을 때만)</small></td></tr>`;
  h += `<tr><th>한 번 더</th><td>${agains.length ? agains.map(x => `${from(x)} +${x.value}`).join(' · ') + ` → 한 번 올 때 <b>${1 + p.again[i]}번</b> 이용` : '<span class="dim">없음</span>'}</td></tr>`;
  if (gf.length || gm.length) h += `<tr><th>성장</th><td>${[...gf.map(x => `${from(x)} 요금 +${fmtNum(x.value)}`), ...gm.map(x => `${from(x)} 매출 ×${fmtNum(x.value)}씩`)].join(' · ')} <small>(바퀴마다)</small></td></tr>`;
  if (g > 0 && (gf.length || gm.length)) h += `<tr><th>지금</th><td>마친 바퀴 g=${g} → 요금 <b>${fmtNum(e.feeAt(p, i, g))}</b>, 곱 <b>×${fmtNum(e.multAt(p, i, g))}</b></td></tr>`;
  h += '</table>';
  if (s.levels[i]) h += `<p class="good">${'⭐'.repeat(s.levels[i])} 대기업 사옥이 준 ★ ${s.levels[i]}개: 매출 ×${2 ** s.levels[i]} (위의 곱에 들어 있어요)</p>`;
  if (p.kindsAt[i].length > b.kinds.length) h += `<p class="good">구름다리가 옆 매장의 업종(${p.kindsAt[i].slice(b.kinds.length).join(', ')})을 건넸어요.</p>`;
  if (b.effect.rest) h += `<p class="dim">${TERMS['피로']}${p.restMult[i] > 1 ? ` 안락의자 공장이 옆에 있어 만족도 ×${p.restMult[i]}.` : ''}</p>`;
  if (p.vip[i]) h += '<p class="warn">VIP 라운지 옆: 이 매장의 업종을 좋아하지 않는 드워프는 지나칩니다.</p>';
  if (run.proto && game.state.lastSales[i]) h += `<p class="dim">지난 웨이브의 매출 ${won(game.state.lastSales[i])}</p>`;
  if (p.top === i) h += `<p class="good">★ ${term('요금이 가장 높은 매장')} (${namesByType('multTop', 'growMultTop', 'useTopHere').join('·')}의 대상)</p>`;
  if (br.length) h += `<p class="good">${br.map(x => `${from(x)}에서도 ${x.value}번 이용돼요`).join(' · ')}</p>`;
  if (b.refuses) h += `<p class="warn">${refuseNote(b)}</p>`;
  return h;
}

function tasteOf(d, b, i = -1) {   // 6.5: 보드의 칸이면 구름다리가 건넨 업종과 거리 표지판도 본다
  if (!b || b.group !== 'shop') return null;
  const ks = (i >= 0 && ui.prep.kindsAt && ui.prep.kindsAt[i]) || b.kinds, all = i >= 0 && ui.prep.walk && ui.prep.walk.likeAll;
  const liked = ks.some(k => d.likes.includes(k) || k === all), hated = ks.includes(d.dislikes);
  return liked && hated ? 'both' : liked ? 'like' : hated ? 'dislike' : null;
}

function renderDetail() {
  const h = ui.hover, s = game.state;
  let html;
  // 6.0: 정비 때 누른 건물은 풀이 아래에 철거 단추가 붙는다
  const demoBtn = i => (run.demolish && s.phase === 'prep' && !ui.playing && ui.sel?.type === 'tile' && ui.sel.i === i && s.board[i]
    ? `<p class="demo"><button class="danger" data-act="demolish" data-tile="${i}">🧨 철거</button> <small>무료예요. 자금과 건설 횟수는 돌아오지 않아요. 두 번 눌러야 해요.</small></p>` : '');
  if (h?.type === 'tile') html = detailTile(h.i) + demoBtn(h.i);
  else if (h?.type === 'cand' && s.candidates[h.slot]) {
    const b = building(s.candidates[h.slot].name);
    html = `<h3>${b.group === 'support' ? '⚙️ ' : ''}${b.name} <small>후보 · ${b.group === 'shop' ? `매장 · 요금 ${b.fee}` : `지원 · ${RARITY[b.rarity]}`}</small> ${(b.kinds || []).map(k => chip(k)).join('')}</h3><p>${buildingText(b)}</p>
      ${b.refuses ? `<p class="warn">${refuseNote(b)}</p>` : ''}
      ${grows(b) ? '<p class="dim">자란 값은 웨이브가 끝나면 처음으로 돌아갑니다.</p>' : ''}
      ${b.effect.type === 'runMult' ? '<p class="dim">자란 값은 웨이브가 끝나도 그대로 남습니다. 이 건물을 철거하면 처음으로 돌아갑니다.</p>' : ''}
      ${noteOf(b)}
      ${b.group === 'support' ? '<p class="dim">같은 지원 건물은 보드에 한 채만 지을 수 있어요.</p>' : ''}`;
  } else if (h?.type === 'dwarf') {
    const d = dwarfOf(h.name);
    const marks = s.board.map((n, i) => tasteOf(d, n && building(n), i));
    const tr = traitOf(h.name), base = tr?.effect.baseLaps || cfg.baseLaps;
    html = `<h3>🧔 ${d.name}${badge(h.name)}</h3><p>${d.likes.map(k => chip(k, '♥')).join('')} ${chip(d.dislikes, '✕')}</p>
      ${tr ? `<p class="good">✦ 특성 <b>${tr.name}</b>: ${rich(tr.text)}${tr.effect.lapStart ? ' <small>첫 바퀴와 추가 바퀴 모두예요.</small>' : ''}</p>` : ''}
      <p>보드에 좋아하는 매장 <b>${marks.filter(m => m === 'like').length}채</b>, 싫어하는 매장 <b>${marks.filter(m => m === 'dislike').length}채</b>${marks.includes('both') ? `, 둘 다인 매장 ${marks.filter(m => m === 'both').length}채(변화 없음)` : ''}</p>
      <p class="dim">좋아하는 매장을 이용하면 만족도 +1, 싫어하는 매장은 −1이에요(0 아래로는 안 내려가요). 매출은 취향과 무관해요.<br>기본 ${base}바퀴 뒤, 만족도가 한 바퀴 값(3 → 6 → 12 → 24) 이상이면 그만큼 내고 한 바퀴 더 돌아요.</p>`;
  } else if (ui.sel?.type === 'tile' && s.board[ui.sel.i] && !ui.playing) {
    html = detailTile(ui.sel.i) + demoBtn(ui.sel.i);
  } else {
    html = `<h3>살펴보기</h3><p class="dim">건물, 후보, 드워프 카드에 마우스를 올리면 여기에 풀이가 나와요.<br>지원 건물은 효과가 닿는 칸이, 매장은 자기에게 걸린 지원이 보드에 표시돼요.</p>
      <p class="dim">웨이브 목표 (${diffName(s.difficulty)}): ${targetWaves().map(i => `<span class="${i === s.wave ? 'cur' : ''}">${wn(i)}웨이브 ${won(game.targetAt(i))}</span>`).join(' · ')}</p>`;
  }
  $('detail').innerHTML = html;
}

// 마우스가 올라간 것에 따라 보드에 표시를 한다. 칸을 다시 그리지 않고 표시만 바꾼다(끌기가 끊기지 않게).
function applyHighlights() {
  const s = game.state, p = ui.prep, h = ui.hover;
  const tiles = [...document.querySelectorAll('#board .tile')];
  const dwarfName = h?.type === 'dwarf' ? h.name : ui.play ? ui.play.info.dwarf : null;
  const d = dwarfName && dwarfOf(dwarfName);
  tiles.forEach((el, i) => {
    el.classList.remove('hl-target', 'hl-source', 'hl-combo', 'hl-self', 'sel', 'like', 'dislike', 'both', 'droppable');
    const t = d ? tasteOf(d, s.board[i] && building(s.board[i]), i) : null;
    el.querySelector('.taste').textContent = t === 'like' ? '♥' : t === 'dislike' ? '✕' : t === 'both' ? '♥✕' : '';
    if (t) el.classList.add(t);
    if (h?.type === 'tile' && s.board[h.i]) {
      if (h.i === i) el.classList.add('hl-self');
      if (p.targets[h.i].includes(i) || (building(s.board[h.i]).effect.type === 'multOpposite' && i === (h.i + N / 2) % N)) el.classList.add('hl-target');
      if (p.sources[h.i].some(x => x.from === i)) el.classList.add('hl-source');
      if (p.comboOf && p.comboOf[h.i] >= 0 && p.comboOf[h.i] === p.comboOf[i] && h.i !== i) el.classList.add('hl-combo');
    }
    if (ui.sel?.type === 'tile' && ui.sel.i === i) el.classList.add('sel');
    if (ui.sel?.type === 'cand' && s.board[i] == null) el.classList.add('droppable');
    if (ui.sel?.type === 'tile' && ui.sel.i !== i) el.classList.add('droppable');
  });
}

// ── 창: 시작/덱, 설정, 결과 ──────────────────────────────────
function deckHTML() {
  const rows = game.data.kinds.map(k => {
    const likes = roster().filter(n => dwarfOf(n).likes.includes(k.name)).length, hates = roster().filter(n => dwarfOf(n).dislikes === k.name).length;
    return `<tr><td>${chip(k.name)}</td><td class="barcell"><span class="mark like">♥</span><i class="b like" style="width:${Math.min(likes, 14) * 16}px"></i> ${likes}</td>
      <td class="barcell"><span class="mark hate">✕</span><i class="b hate" style="width:${Math.min(hates, 14) * 16}px"></i> ${hates}</td></tr>`;
  }).join('');
  return `<table class="deckbars"><tr><th>업종</th><th>좋아하는 드워프</th><th>싫어하는 드워프</th></tr>${rows}</table>
    <details><summary>${game.state.roster ? `덱 ${roster().length}장 펼쳐 보기 (단골은 여러 장, 빠진 드워프는 흐리게)` : `카드 ${game.pool.length}장 펼쳐 보기`}</summary><div class="deckgrid">${game.pool.map(dwarfOf).map(d =>
      `<div class="mini ${copiesOf(d.name) ? '' : 'out'}"><b>${d.name}${badge(d.name)}${game.state.roster ? ` <i class="cp">${copiesOf(d.name) ? `×${copiesOf(d.name)}` : '빠짐'}</i>` : ''}</b><span>${d.likes.map(k => chip(k, '♥')).join('')}</span><span>${chip(d.dislikes, '✕')}</span></div>`).join('')}</div></details>
    ${traitLine()}
    ${run.combos ? comboTable() : ''}
<div class="tscroll">    <table class="targets"><tr><th>웨이브</th>${targetWaves(true).map(i => `<td class="${i === game.state.wave ? 'cur' : ''} ${i >= cfg.waves ? 'ext' : ''}">${wn(i)}${i >= cfg.waves ? ' <small>이어 하기</small>' : ''}</td>`).join('')}</tr>
      <tr><th>목표 (자금) · ${diffName(game.state.difficulty)}</th>${targetWaves(true).map(i => `<td class="${i === game.state.wave ? 'cur' : ''} ${i >= cfg.waves ? 'ext' : ''}"><b>${won(game.targetAt(i))}</b></td>`).join('')}</tr>
      <tr><th>첫 새로고침 비용</th>${targetWaves(true).map(i => `<td class="${i >= cfg.waves ? 'ext' : ''}">${won(game.engine.refreshCost(i, 0))}</td>`).join('')}</tr></table></div>`;
}

function traitLine() {   // "이번 판의 특성: 배고픔 브롬, 릴카 · …"
  const tr = game.state.traits;
  if (!Object.keys(tr).length) return '<p class="traitline dim">이번 판에는 특성이 없어요 (설정의 "특성"이 꺼져 있어요).</p>';
  return `<p class="traitline">이번 판의 특성: ${data.traits.map(t => `<span class="trait" title="${t.text}">${t.name}</span> ${Object.keys(tr).filter(n => tr[n] === t.id).join(', ')}`).join(' · ')}</p>`;
}
const shortName = n => n.split(' ').pop();
// 6.0: 결과 복사에 담는 글
function resultText() {
  const s = game.state;
  const off = [...SWITCHES.filter(([k]) => k !== 'traits' && !run[k]).map(x => `${x[1]} 끔`), ...(s.options.dislike ? [] : ['싫어하는 업종 끔'])];
  const reached = s.waveResults.length;
  const result = s.outcome === 'clear' ? `클리어, 웨이브 ${reached}까지` : `실패, 웨이브 ${reached}에서`;
  const lines = [
    `욜로드워프 6.5 실험판 · 씨앗 ${s.seed} · 난이도 ${diffName(s.difficulty)} · 특성 ${run.traits ? '켬' : '끔'}${off.length ? ' · ' + off.join(' · ') : ''}`,
    `결과: ${result} · 마지막 자금 ${won(s.money)} · 한 번에 올린 최고 매출 ${s.bestSend ? `${won(s.bestSend.income)} (${s.bestSend.dwarf}, 웨이브 ${wn(s.bestSend.wave)})` : '0'}`,
    ...s.waveResults.map(w => `${wn(w.wave)} 목표 ${won(w.target)} · 매출 ${won(w.income)} · 자금 ${won(w.moneyAfter)} · ${w.passed ? '통과' : '실패'} · ${w.sends.map(x => `${shortName(x.dwarf)} ${won(x.income)}(${x.laps})`).join(' ')}`),
    `끝 보드: ${s.board.map((b, i) => (b ? `${i} ${b}${'★'.repeat(s.levels[i])}` : '')).filter(Boolean).join(', ') || '비어 있음'}`,
    ...(s.borrowed ? [`빌린 돈 ${won(s.borrowed)} · 자금에서 빼면 ${won(s.money - s.borrowed)}`] : []),
    `새로고침 ${run.refreshes}번 · 철거 ${run.demolitions}번`,
  ];
  if (s.roster) { const top = Object.entries(s.sent).sort((a, b) => b[1] - a[1]).slice(0, 5); lines.push(`덱 ${s.roster.length}장 · 빠진 드워프 ${new Set(s.purged).size}마리 · 자주 보낸 단골: ${top.map(([n, c]) => `${shortName(n)} ${c}번`).join(', ') || '없음'}`); }
  if (run.combos) {   // 6.1: 끝 보드의 매장과 지원의 수, 조합
    const p = game.prep(), sup = s.board.filter(b => b && building(b).group === 'support').length;
    lines.splice(lines.length - 1, 0, `끝 보드의 매장 ${p.shops.length}채 · 지원 ${sup}채 · 조합: ${p.combos.map(c => `${comboName(c)} ×${fmtNum(c.mult)}(${c.tiles.join('·')})`).join(', ') || '없음'}`);
  }
  return lines.join('\n');
}

function renderModal() {
  const m = $('modal'), s = game.state;
  const kind = s.phase === 'over' && ui.modal !== 'settings' && ui.modal !== 'deck' ? 'over' : ui.modal;
  if (!kind) { m.innerHTML = ''; m.className = ''; return; }
  m.className = 'open';
  let h = '';
  if (kind === 'intro' || kind === 'deck') {
    h = `<h2>${kind === 'intro' ? '욜로드워프 — 스테이지 시작' : deckLabel()}</h2>
      ${kind === 'intro' ? `<p>고리 모양 보드에 매장을 짓고, 손님 드워프가 그 위를 돌며 매출을 올려요. 웨이브마다 셋씩 세 번 보여 주는 드워프 가운데 하나씩 골라 보내요. 웨이브가 끝났을 때 <b>자금이 목표 이상</b>이면 통과예요. 시작 자금 ${cfg.startMoney}.${cfg.waveZero ? ` 웨이브 0부터 ${wn(cfg.waves - 1)}까지이고, 정비마다 ${cfg.buildsPerPrep}채를 지어요. 웨이브 0은 목표가 없어요.` : ''}</p>` : ''}
      ${kind === 'intro' ? `<div class="diffs"><b>난이도</b> ${DIFFS.map(d => `<button data-act="diff" data-d="${d}" class="${s.difficulty === d ? 'on' : ''}">${diffName(d)}</button>`).join('')}
        <small>목표만 바뀌어요. 새로고침 비용과 그 밖은 같아요. 판 도중에는 바꿀 수 없어요.</small></div>` : ''}
      ${deckHTML()}
      <div class="mfoot">${kind === 'intro' ? '<button data-act="settings">설정</button><button class="primary" data-act="begin">정비 시작 ▶</button>' : '<button data-act="close">닫기</button>'}</div>`;
  } else if (kind === 'settings') {
    h = `<h2>설정 · 시험용 스위치</h2>
      <label class="sw"><input type="checkbox" data-set="preview" ${settings.preview ? 'checked' : ''}> <b>예상 매출 미리보기</b> <small>드워프 카드에 그 드워프를 보냈을 때의 매출을 보여 줘요 (기본 끔)</small></label>
      <label class="sw"><input type="checkbox" data-set="dislike" ${settings.dislike ? 'checked' : ''}> <b>싫어하는 업종</b> <small>끄면 만족도를 깎지 않아요 (기본 켬)</small></label>
      ${SWITCHES.map(([k, name, text]) => `<label class="sw"><input type="checkbox" data-set="${k}" ${settings[k] ? 'checked' : ''}> <b>${name}</b>${settings[k] !== run[k] ? ' <em class="next">다음 판부터</em>' : ''} <small>${text} (기본 켬)</small></label>`).join('')}
      <div class="sw"><button data-act="demo1">데모 1 그대로</button> <small>위의 여덟 스위치를 모두 끄고 난이도를 보통으로 한 새 판을 시작해요. 아래 칸에 적힌 씨앗으로 열어요. 데모 1과 같은 씨앗에서 같은 판이 나와요(이름과 글은 6.0의 것). 6.0과 견주려면 아래의 네 스위치만 꺼요.</small></div>
      <p class="dim swnote">여덟 스위치는 판을 시작할 때 읽어요. 판 도중에 바꾸면 다음 판부터 들어요. 지금 판의 난이도: ${diffName(s.difficulty)}.</p>
      <div class="sw"><b>씨앗</b> <input id="seed-in" value="${s.seed}" spellcheck="false"> <button data-act="seedGo">이 씨앗으로 새 판</button> <button data-act="seedRandom">무작위 새 판</button>
        <small>같은 씨앗, 같은 조작이면 후보와 드워프가 똑같이 나와요.</small></div>
      <div class="sw"><b>역대 최고</b> ${allTimeBest ? `${won(allTimeBest.income)} <small>(${allTimeBest.dwarf}, 씨앗 ${allTimeBest.seed})</small>` : '없음'} <button data-act="clearBest">지우기</button></div>
      <div class="mfoot"><button data-act="close">닫기</button></div>`;
  } else if (kind === 'over') {
    const rows = s.waveResults.map(w => `<tr class="${w.passed ? '' : 'bad'}"><td>${wn(w.wave)}</td><td>${won(w.target)}</td><td><b>${won(w.income)}</b></td><td>${won(w.moneyAfter)}</td>
      <td>${w.passed ? '통과' : '실패'}</td><td class="l">${w.sends.map(x => `${x.dwarf} ${won(x.income)}(${x.laps}바퀴)`).join(' · ')}</td></tr>`).join('');
    h = `<h2>${s.outcome === 'clear' ? (s.endless ? `🎉 클리어! 웨이브 ${wn(s.wave)}까지 갔어요` : `🎉 클리어! 웨이브 ${wn(cfg.waves - 1)}까지 모두 통과했어요`) : `💀 웨이브 ${wn(s.wave)}에서 끝났어요`}</h2>
      <p>한 번에 올린 최고 매출 <b class="big">${won(s.bestSend ? s.bestSend.income : 0)}</b> ${s.bestSend ? `<small>(${s.bestSend.dwarf}, 웨이브 ${wn(s.bestSend.wave)})</small>` : ''}
        · 역대 최고 <b>${allTimeBest ? won(allTimeBest.income) : 0}</b> · 마지막 자금 <b>${won(s.money)}</b> · 난이도 <b>${diffName(s.difficulty)}</b></p>
      <table class="result"><tr><th>웨이브</th><th>목표</th><th>매출</th><th>판정 때 자금</th><th>판정</th><th>보낸 드워프</th></tr>${rows}</table>
      ${ui.copy ? `<p class="dim">${ui.copy.ok ? '결과를 클립보드에 복사했어요.' : '여기서는 클립보드에 넣지 못했어요. 아래 글을 골라 복사해 주세요.'}</p>${ui.copy.ok ? '' : `<textarea class="copybox" readonly rows="${ui.copy.text.split('\n').length + 1}">${ui.copy.text}</textarea>`}` : ''}
      <div class="mfoot"><span class="dim">씨앗 ${s.seed}</span><button data-act="copy">결과 복사</button><button data-act="sameSeed">같은 씨앗으로 다시</button><button class="primary" data-act="restart">다시 하기</button></div>`;
  }
  m.innerHTML = `<div class="sheet ${kind}">${h}</div>`;
}

// ── 기록 창, 알림 ────────────────────────────────────────────
function addLog(html, cls = '') {
  const el = document.createElement('div');
  el.className = 'line ' + cls; el.innerHTML = html;
  const log = $('log'); log.appendChild(el); log.scrollTop = log.scrollHeight;
}
function toast(text, cls = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + cls; el.textContent = text;
  $('toasts').appendChild(el); setTimeout(() => el.remove(), 2600);
}
const diff = (label, a, b) => (a === b ? '' : `${label} ${a}→${b}`);
function changes(ev) {
  const a = ev.before, b = ev.after;
  const parts = [a.gauge === b.gauge ? '' : `${gaugeText(a.gauge)}→${gaugeText(b.gauge)}`, diff('취기', a.drunk, b.drunk), diff('흥', a.hype, b.hype)].filter(Boolean);
  let sat = '';
  if (ev.countsSatisfaction && ev.taste === 'like') sat = `만족도 ${a.satisfaction}→${b.satisfaction} ♥`;
  else if (ev.countsSatisfaction && ev.taste === 'dislike') sat = ev.satChange ? `만족도 ${a.satisfaction}→${b.satisfaction} ✕` : (game.state.options.dislike ? '만족도 0 그대로 ✕' : '');
  if (sat) parts.push(sat);
  if (ev.rest) parts.push(ev.rest.gain ? `피로 ${ev.rest.tired} → 만족도 +${ev.rest.gain}` : `피로 ${ev.rest.tired} (만족도 없음)`);   // 6.5
  else if (cfg.fatiguePerUse && b.tired !== a.tired) parts.push(`피로 ${a.tired}→${b.tired}`);
  return parts.join(' · ') || '변화 없음';
}

// ── 재생: 엔진이 돌려준 기록을 차례로 보여 준다 ───────────────
const TIME = { pass: 90, move: 230, use: 520, refuse: 420, lapEnd: 1250, leave: 1100 };
function wait(ms) {
  if (ui.skip) return Promise.resolve();
  const fever = ui.play ? Math.min(3, 1 + 0.35 * ui.play.fever) : 1;   // 추가 바퀴를 거듭할수록 빨라진다
  return new Promise(res => { const t = setTimeout(done, ms / (ui.speed * fever)); function done() { clearTimeout(t); ui.wake = null; res(); } ui.wake = done; });
}
function tileEl(i) { return document.querySelector(`#board .tile[data-tile="${i}"]`); }
function placeToken(i, ms) {
  const el = tileEl(i), tk = $('token');
  if (!el || !tk) return;
  tk.hidden = false;
  tk.style.transitionDuration = ms + 'ms';
  tk.style.left = el.offsetLeft + el.offsetWidth / 2 + 'px';
  tk.style.top = el.offsetTop + el.offsetHeight - 8 + 'px';
  tk.className = ui.play && ui.play.fever ? `fever f${Math.min(ui.play.fever, 4)}` : '';
}
function popup(i, html, cls) {
  if (ui.skip) return;
  const el = tileEl(i), fx = $('fx');
  if (!el || !fx) return;
  const p = document.createElement('div');
  p.className = 'pop ' + cls; p.innerHTML = html;
  p.style.left = el.offsetLeft + el.offsetWidth / 2 + 'px';
  // 같은 칸에 연달아 뜨면(한 번 더, 2호점) 겹치지 않게 조금씩 위로 올린다
  const stack = fx.querySelectorAll(`.pop[data-at="${i}"]:not(.growpop)`).length;
  p.dataset.at = i;
  p.style.top = el.offsetTop + el.offsetHeight * (cls === 'growpop' ? 0.2 : 0.62) - (cls === 'growpop' ? 0 : (stack % 3) * 26) + 'px';
  const life = 1600 / Math.pow(ui.speed * (ui.play ? Math.min(3, 1 + 0.35 * ui.play.fever) : 1), 0.7);
  p.style.animationDuration = life + 'ms';
  fx.appendChild(p); setTimeout(() => p.remove(), life + 50);
}
function flash(i, cls) {
  const el = tileEl(i);
  if (!el || ui.skip) return;
  el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
}
const READS = ['feePerHunger', 'feePerDrunk', 'feePerHype', 'consumeAllHypeFeePer', 'doubleIfDrunkAtLeast'];
function markReaders(from) {   // 스택을 읽는 건물은 드워프가 다가올 때 밝아진다
  document.querySelectorAll('#board .tile.reading').forEach(el => el.classList.remove('reading'));
  const s = game.state, P = ui.play;
  for (let k = 1; k <= 2 && from + k < N; k++) {
    const b = s.board[from + k] && building(s.board[from + k]);
    if (!b || b.group !== 'shop') continue;
    const st = P.stacks, e = b.effect;
    const live = (e.feePerHunger && st.gauge > 0) || (e.feePerDrunk && st.drunk > 0) || ((e.feePerHype || e.consumeAllHypeFeePer) && st.hype > 0) || (e.doubleIfDrunkAtLeast != null && st.drunk >= e.doubleIfDrunkAtLeast);
    if (READS.some(key => e[key] != null) && live) tileEl(from + k)?.classList.add('reading');
  }
}

function applyUse(ev, P) {
  const info = P.info;
  P.stacks = { gauge: ev.after.gauge, drunk: ev.after.drunk, hype: ev.after.hype }; P.tired = ev.after.tired;
  if (ev.eventCount != null) { P.eventCount = ev.eventCount; const at = game.state.board.findIndex(n => n && building(n).effect.type === 'everyNth'), tx = tileEl(at)?.querySelector('.ttext'); if (tx) tx.innerHTML = buildingText(building(game.state.board[at]), 1, P.g, at); }   // 6.5: 이벤트 부스의 세기
  P.sat = ev.after.satisfaction; P.total = ev.incomeSoFar;
  const moneyBefore = P.money;
  P.money = info.moneyBefore + ev.incomeSoFar; P.waveIncome = info.waveIncomeBefore + ev.incomeSoFar;
  const formula = formulaText(ev);
  const via = ev.via === 'again' ? '<i class="via">한 번 더</i>' : ev.via === 'round' ? '<i class="via">회전교차로로 한 번 더</i>' : ev.via === 'branch' ? `<i class="via">${game.state.board[ev.tile]} → ${ev.building}</i>` : '';
  const size = Math.min(46, 17 + 7 * Math.log10(ev.pay + 1));
  const satMark = !ev.countsSatisfaction ? '' : ev.taste === 'like' ? '<span class="s like">♥ 만족도 +1</span>'
    : ev.taste === 'dislike' && game.state.options.dislike ? `<span class="s hate">✕ 만족도 ${ev.satChange ? '−1' : '0 그대로'}</span>` : '';
  const restMark = ev.rest && ev.rest.gain ? `<span class="s like">💤 피로 ${ev.rest.tired} → 만족도 +${ev.rest.gain}</span>` : '';
  popup(ev.tile, `${via}<b style="font-size:${size}px">+${won(ev.pay)}</b><span class="f">${formula}</span>${satMark}${restMark}`, ev.pay >= 1000 ? 'pay huge' : ev.pay >= 100 ? 'pay big' : 'pay');
  flash(ev.tile, ev.pay >= 300 ? 'paid-big' : 'paid');
  if (ev.via === 'branch') flash(ev.shopTile, 'paid');
  addLog(`<span class="lt">바퀴${ev.lap} · ${ev.tile}번</span><b>${ev.via === 'branch' ? `${game.state.board[ev.tile]}→${ev.building}` : ev.building}${ev.via === 'again' ? ' (한 번 더)' : ev.via === 'round' ? ' (회전교차로)' : ''}</b><span class="lf">${formula}</span><span class="lp">+${won(ev.pay)}</span><span class="ls">${changes(ev)}</span>`);
  const sober = info.prep.dyn && info.prep.dyn.sober;   // 6.1: 만취 상태가 풀리면 해장 연구소가 자란다
  if (ev.soberNow && sober) {
    const x0 = 1 + sober.per * (sober.count + P.sobered); P.sobered += 1; const x1 = 1 + sober.per * (sober.count + P.sobered);
    const at = game.state.board.indexOf(sober.name), tx = tileEl(at)?.querySelector('.ttext');
    if (tx) tx.innerHTML = buildingText(building(sober.name), info.prep.supportMult[at], P.g);
    flash(at, 'grew'); popup(at, `<b>▲ ×${fmtNum(x0)} → ×${fmtNum(x1)}</b>`, 'growpop');
    addLog(`<span class="lt">성장</span><span class="ls">만취 상태가 풀렸어요 · ${sober.name} ×${fmtNum(x0)}→×${fmtNum(x1)}</span>`, 'growl');
  }
  const target = game.targetAt(info.wave);
  if (target > 0 && moneyBefore < target && P.money >= target) { toast(`🎯 목표 ${won(target)} 돌파!`, 'goal'); addLog(`🎯 자금이 목표 ${won(target)}을 넘었어요`, 'mark'); }
  if (!P.brokeAll && P.allBefore > 0 && P.total > P.allBefore) { P.brokeAll = P.brokeRun = true; toast(`🏆 역대 최고 매출 경신! (종전 ${won(P.allBefore)})`, 'record'); }
  else if (!P.brokeRun && info.bestBefore > 0 && P.total > info.bestBefore) { P.brokeRun = true; toast(`⭐ 이번 판 최고 매출 경신! (종전 ${won(info.bestBefore)})`, 'record'); }
}

function applyPass(ev, P) {   // 6.5: 산책로, 언덕길, 버스킹 존
  P.stacks = { gauge: ev.after.gauge, drunk: ev.after.drunk, hype: ev.after.hype }; P.tired = ev.after.tired;
  const what = changes({ before: ev.before, after: ev.after });
  popup(ev.tile, `<b>${what}</b>`, 'growpop'); flash(ev.tile, 'grew');
  addLog(`<span class="lt">바퀴${ev.lap} · ${ev.tile}번</span><b>${ev.building}</b><span class="ls">${what}</span>`, 'lap');
}

function applyRefuse(ev, P) {
  const why = ev.reason === 'vip' ? '이 업종을 좋아하지 않아서 지나쳐요.' : ev.reason === 'drunk' ? '만취 상태라 지나쳐요' : '포만 상태라 지나쳐요';
  popup(ev.tile, `<b>🚫 ${why}</b>${ev.via === 'again' ? '<span class="f">남은 "한 번 더"도 하지 않아요</span>' : ''}`, 'refuse');
  flash(ev.tile, 'refused');
  addLog(`<span class="lt">바퀴${ev.lap} · ${ev.tile}번</span><b>${ev.via === 'branch' ? `${game.state.board[ev.tile]}→${ev.building}` : ev.building}${ev.via === 'again' ? ' (한 번 더)' : ''}</b><span class="lr">🚫 ${why}</span><span class="ls">${ev.reason === 'vip' ? 'VIP 라운지' : ev.reason === 'drunk' ? `취기 ${ev.before.drunk}` : gaugeText(ev.before.gauge)}</span>`, 'refuse');
}

function applyLapEnd(ev, P) {
  const st = ev.stacksBefore;
  const had = [st.gauge ? gaugeText(st.gauge) : '', st.drunk ? `취기 ${st.drunk}` : '', st.hype ? `흥 ${st.hype}` : ''].filter(Boolean).join(', ');
  const keep = P.info.prep.walk && P.info.prep.walk.keepHype && st.hype ? ` · 전광판: 흥 ${st.hype}은 남아요` : '';
  const cleared = (had ? `스택이 사라져요 (${had} → 0)` : '스택 없음') + keep;
  let line, cls;
  if (ev.result === 'base') { line = `기본 바퀴 — 무조건 한 바퀴 더 (만족도 ${ev.satisfaction}은 쌓아 둬요)`; cls = 'base'; }
  else if (ev.result === 'extra') { line = `만족도 ${ev.satisfactionBefore} − 한 바퀴 값 ${ev.paid} = ${ev.satisfaction} → <b>🔥 한 바퀴 더!</b> (다음 값 ${ev.lapCost})`; cls = 'extra'; }
  else { line = `만족도 ${ev.satisfaction} &lt; 한 바퀴 값 ${ev.needed} → 떠나요`; cls = 'leave'; }
  P.stacks = { gauge: 0, drunk: 0, hype: 0 }; P.sat = ev.satisfaction; P.lapCost = ev.lapCost;
  P.banner = { cls, html: `<b>바퀴 ${ev.lap} 끝 · 이 바퀴 +${won(ev.lapIncome)}</b><br>${cleared}<br>${line}` };
  addLog(`<span class="lt">바퀴${ev.lap} 끝</span><span class="lp">이 바퀴 +${won(ev.lapIncome)}</span><span class="ls">${cleared} · ${line.replace(/<[^>]+>/g, '')}</span>`, 'lap ' + cls);
  // 성장 지원이 건물을 키운다 (g가 1 늘었다)
  const prep = P.info.prep, oldG = P.g;
  P.g = ev.g;
  const grown = [];
  for (const i of prep.shops) {
    if (!prep.growFee[i] && !prep.growMult[i]) continue;
    const el = tileEl(i);
    if (el) el.querySelector('.tstats').innerHTML = tileStats(i, P.g);
    flash(i, 'grew');
    const parts = [prep.growFee[i] ? `요금 +${fmtNum(prep.growFee[i])}` : '', prep.growMult[i] ? `곱 +${fmtNum(prep.mult[i] * prep.growMult[i])}` : ''].filter(Boolean).join(' · ');
    popup(i, `<b>▲ ${parts}</b>`, 'growpop');
    grown.push(`${game.state.board[i]} 요금 ${fmtNum(game.engine.feeAt(prep, i, oldG))}→${fmtNum(game.engine.feeAt(prep, i, P.g))}${prep.growMult[i] ? `, 곱 ×${fmtNum(game.engine.multAt(prep, i, oldG))}→×${fmtNum(game.engine.multAt(prep, i, P.g))}` : ''}`);
  }
  for (let i = 0; i < N; i++) {   // 6.0: 자라는 지원 건물의 "(지금 …)"도 따라 바뀐다
    const sb = game.state.board[i] && building(game.state.board[i]);
    const tx = grows(sb) && tileEl(i)?.querySelector('.ttext');
    if (tx) tx.innerHTML = buildingText(sb, prep.supportMult[i], P.g);
  }
  if (grown.length) addLog(`<span class="lt">성장</span><span class="ls">${grown.join(' · ')}</span>`, 'growl');
  if (ev.result === 'extra' && !ui.skip) {
    const b = $('board'); b.classList.remove('burst'); void b.offsetWidth; b.classList.add('burst');
  }
}

async function playSend(choice) {
  const s = game.state;
  if (ui.playing || s.phase !== 'pick') return;
  const choices = s.choices.slice(), allBefore = allTimeBest ? allTimeBest.income : 0;
  const info = game.send(choice);
  if (!info) return;
  if (info.income > allBefore) { allTimeBest = { income: info.income, dwarf: info.dwarf, seed: s.seed }; store.set('best', allTimeBest); }
  const tr = traitOf(info.dwarf);
  const P = ui.play = { info, choices, allBefore, baseLaps: tr?.effect.baseLaps || cfg.baseLaps, g: info.lapsDoneBefore, lap: 1, fever: 0, tile: 0, stacks: { gauge: 0, drunk: 0, hype: 0 }, sat: info.startSat || 0, lapCost: cfg.lapCostStart, total: 0, money: info.moneyBefore, waveIncome: info.waveIncomeBefore, banner: null, brokeRun: false, brokeAll: false, sobered: 0, tired: 0, gx: info.gxBefore, eventCount: info.eventBefore };
  const prepNow = info.prep;
  Object.assign(ui, { playing: true, skip: false, sel: null, hover: null });
  const d = dwarfOf(info.dwarf);
  addLog(`▶ 웨이브 ${wn(info.wave)} · 보내기 ${info.sendIndex + 1}/${info.sends} · <b>${d.name}</b> (♥ ${d.likes.join(', ')} / ✕ ${d.dislikes})${tr ? ` · 특성 ${tr.name}(${tr.text})` : ''} · 시작 g=${info.lapsDoneBefore}`, 'head');
  render();
  const evs = info.events;
  let k = 0;
  while (k < evs.length) {
    const ev = evs[k];
    if (ev.type === 'lapStart') {
      k++;
      P.lap = ev.lap; P.g = ev.g; P.lapCost = ev.lapCost;
      const fever = ev.extra ? ev.lap - P.baseLaps : 0;
      P.stacks = { ...ev.stacks };   // 6.0: 특성의 스택이 바퀴마다 붙은 채로 시작한다
      if (tr && stackText(ev.stacks)) addLog(`<span class="lt">바퀴${ev.lap} 시작</span><span class="ls">${tr.name}: ${stackText(ev.stacks)}</span>`, 'lap traitl');
      if (fever !== P.fever) { P.fever = fever; $('board').className = fever ? `fever f${Math.min(fever, 4)}` : ''; }
      if (ev.lap > 1) P.banner = null;
      P.tired = 0;
      if (ev.gx !== P.gx) {   // 6.5: 추가 바퀴에 들어서면 신문사(시제품 1차)가 자란다
        P.gx = ev.gx;
        if (prepNow.growFeeX.some(x => x)) { for (const i of prepNow.shops) { const el = tileEl(i); if (el) el.querySelector('.tstats').innerHTML = tileStats(i, P.g); flash(i, 'grew'); }
          for (let i = 0; i < N; i++) { const sb = s.board[i] && building(s.board[i]); const tx = sb && sb.effect.type === 'growFeeAllExtra' && tileEl(i)?.querySelector('.ttext'); if (tx) tx.innerHTML = buildingText(sb, 1, P.g, i); }
          addLog(`<span class="lt">성장</span><span class="ls">추가 바퀴 · 신문사: 모든 매장 요금 +${fmtNum(prepNow.growFeeX[prepNow.shops[0]] * P.gx)}</span>`, 'growl'); }
      }
      // 6.5: 기록을 차례로 따라 걷는다. 회전교차로를 만나면 앞 칸으로 돌아가 다시 걷는다.
      let cur = -1;
      const stepTo = async (i, busy) => {
        P.tile = i;
        placeToken(i, ui.skip ? 0 : (busy ? TIME.move : TIME.pass) / (ui.speed * Math.min(3, 1 + 0.35 * P.fever)));
        if (!ui.skip) { applyHighlights(); markReaders(i); renderCenter(); }
        await wait(busy ? TIME.move : TIME.pass);
      };
      const walkTo = async (t, busy) => { for (let i = cur + 1; i <= t; i++) await stepTo(i, i === t && busy); cur = Math.max(cur, t); };
      while (k < evs.length && evs[k].type !== 'lapEnd') {
        const e = evs[k++];
        await walkTo(e.tile, true);
        if (e.type === 'roundabout') {
          popup(e.tile, `<b>↩ ${e.from}번 칸으로 돌아가요</b>`, 'refuse');
          addLog(`<span class="lt">바퀴${e.lap} · ${e.tile}번</span><b>회전교차로</b><span class="ls">${e.from}번 칸부터 ${e.tile - 1}번 칸까지 한 번 더 지나가요</span>`, 'lap');
          await wait(TIME.refuse); cur = e.from - 1; continue;
        }
        if (e.type === 'use') applyUse(e, P); else if (e.type === 'pass') applyPass(e, P); else applyRefuse(e, P);
        if (!ui.skip) { renderCenter(); renderTop(); markReaders(e.tile); }
        await wait(e.type === 'use' ? TIME.use : TIME.refuse);
      }
      await walkTo(N - 1, false);
    } else if (ev.type === 'tip') {   // 6.5: 팁 상자
      k++;
      P.money += ev.amount; toast(`팁 +${won(ev.amount)}`, 'goal');
      addLog(`<span class="lt">팁 상자</span><span class="lp">팁 +${won(ev.amount)}</span><span class="ls">남은 만족도 ${ev.satisfaction} × 매출 ${won(info.income)} ÷ 10</span>`, 'growl');
      if (!ui.skip) renderTop();
    } else {
      k++;
      applyLapEnd(ev, P);
      if (!ui.skip) { renderCenter(); renderTop(); }
      await wait(ev.result === 'leave' ? TIME.leave : TIME.lapEnd);
    }
  }
  if (info.regular) addLog(`⭐ ${d.name}${info.regular.inDeck - info.regular.copies > 1 ? '' : ' — 단골이 됐어요'} · 덱에 ${info.regular.copies}장 더 (이 드워프 ${info.regular.inDeck}장, ${deckLabel()})`, 'tail');
  if (info.longRun) for (const [at, name] of game.state.board.entries()) {   // 6.4: 명예의 전당이 자란다
    const b = name != null && building(name), e = b && b.effect;
    if (e && e.type === 'runMult' && e.on === 'longRun') { const n = game.state.counters[name] || 0, m = info.prep.supportMult[at] || 1; flash(at, 'grew'); addLog(`<span class="lt">성장</span><span class="ls">${info.laps}바퀴를 돌았어요 · ${name} ×${fmtNum(1 + e.per * m * (n - 1))}→×${fmtNum(1 + e.per * m * n)}</span>`, 'growl'); }
  }
  if (info.gotTrait) { const t = game.engine.trait(info.gotTrait); addLog(`✦ ${d.name}에게 특성 <b>${t.name}</b>이 붙었어요 (${t.text})`, 'tail'); toast(`✦ ${d.name}: 특성 ${t.name}`); }
  addLog(`■ ${d.name} 떠남 · ${info.laps}바퀴 · 합계 <b>+${won(info.income)}</b> (바퀴마다 ${info.incomePerLap.map(won).join(' / ')}) · 자금 ${won(s.money)}`, 'tail');
  if (ui.skip) {   // 건너뛰었으면 놓친 알림을 한 번에
    const target = game.targetAt(info.wave);
    toast(`${d.name}: +${won(info.income)} (${info.laps}바퀴)`, 'sum');
    if (target > 0 && info.moneyBefore < target && s.money >= target) toast(`🎯 목표 ${won(target)} 돌파!`, 'goal');
  }
  Object.assign(ui, { playing: false, play: null, skip: false });
  if (s.phase === 'judge') addLog(`${s.judge.passed ? '✅' : '💀'} 웨이브 ${wn(s.wave)} 판정: 자금 ${won(s.money)} / 목표 ${won(s.judge.target)} → ${s.judge.cleared ? '클리어' : s.judge.passed ? '통과' : s.cleared ? '여기까지 (결과는 클리어)' : '실패'} (이번 웨이브의 매출 ${won(s.waveIncome)})`, 'mark');
  render();
}

// 6.5: 웨이브가 끝난 뒤와 정비를 시작할 때 보드에 일어난 일을 알린다
function logPrepEvents() {
  for (const e of game.state.lastEvents) {
    const msg = e.type === 'merger' ? `🏢 대기업 사옥: ${e.shop}${eul(e.shop)} 철거하고 ${e.winner}에 ★을 줬어요.`
      : e.type === 'demolitionIncome' ? `철거 업체: 철거 +${won(e.amount)}`
      : e.type === 'gone' ? `${e.name}가 문을 닫았어요.`
      : e.type === 'built' ? '🏛 랜드마크가 다 지어졌어요.'
      : e.type === 'interest' ? `🏦 이자 +${won(e.amount)}` : '';
    if (msg) { addLog(msg, 'prepl'); toast(msg, e.type === 'interest' || e.type === 'demolitionIncome' ? 'goal' : ''); }
  }
  game.state.lastEvents = [];
}

// ── 조작 ────────────────────────────────────────────────────
// 되돌릴 수 없는 단추는 두 번 눌러야 한다(브라우저 확인 창은 막힌 곳이 있어 쓰지 않는다).
let armed = null;
function twice(key, msg) {
  if (armed && armed.key === key && Date.now() - armed.t < 5000) { armed = null; return true; }
  armed = { key, t: Date.now() }; toast(msg);
  return false;
}
function act(name, el) {
  const s = game.state;
  switch (name) {
    case 'begin': game.begin(); ui.modal = null; addLog(`새 판 · 씨앗 ${s.seed} · 난이도 ${diffName(s.difficulty)} · 시작 자금 ${cfg.startMoney}`, 'mark'); break;
    case 'diff': if (s.phase !== 'intro') return; settings.difficulty = el.dataset.d; store.set('settings', settings); return newGame(s.seed);
    case 'demo1': { for (const [k] of SWITCHES) settings[k] = false; settings.difficulty = cfg.defaultDifficulty; store.set('settings', settings);
      return newGame($('seed-in')?.value.trim() || undefined); }
    case 'continue': if (game.continueRun()) { addLog(`▶ 이어 하기 · 웨이브 ${wn(s.wave)} · 목표 ${won(game.target())}`, 'mark'); logPrepEvents(); } break;
    case 'demolish': { const i = +el.dataset.tile, name = s.board[i];
      if (!name || !run.demolish || s.phase !== 'prep') return;
      if (!twice('demolish' + i, `한 번 더 누르면 ${name}${eul(name)} 철거해요. 자금과 건설 횟수는 돌아오지 않아요.`)) return;
      if (game.demolish(i)) { run.demolitions += 1; ui.sel = null; addLog(`🧨 ${i}번 칸의 ${name} 철거`, 'prepl');
        if (s.lastDemolitionIncome) { addLog(`철거 업체: 철거 +${won(s.lastDemolitionIncome)} · 자금 ${won(s.money)}`, 'prepl'); toast(`철거 +${won(s.lastDemolitionIncome)}`, 'goal'); } } break; }
    case 'copy': { const text = resultText();
      const done = ok => { ui.copy = { ok, text }; render(); if (!ok) $('modal').querySelector('.copybox')?.select(); };
      try { navigator.clipboard.writeText(text).then(() => done(true), () => done(false)); } catch { done(false); }
      return; }
    case 'close': ui.modal = s.phase === 'intro' ? 'intro' : null; break;
    case 'deck': ui.modal = s.phase === 'intro' ? 'intro' : 'deck'; break;
    case 'settings': ui.modal = 'settings'; break;
    case 'restart': if (s.phase === 'over' || s.phase === 'intro' || twice('restart', '한 번 더 누르면 지금 판을 버리고 새 판을 시작해요.')) return newGame();
      return;
    case 'sameSeed': return newGame(s.seed);
    case 'seedGo': { const v = $('seed-in').value.trim(); if (v) return newGame(v); return; }
    case 'seedRandom': return newGame();
    case 'clearBest': allTimeBest = null; store.set('best', null); break;
    case 'freeze': game.toggleFreeze(+el.dataset.slot); break;
    case 'refresh': { const cost = game.refreshCost(); if (game.refresh()) { run.refreshes += 1; ui.sel = null; addLog(`🔄 새로고침 −${won(cost)} · 자금 ${won(s.money)}`, 'prepl'); } break; }
    case 'startWave': if (s.buildsLeft > 0 && s.candidates.some(c => c) && !twice('wave' + s.wave, `건설이 ${s.buildsLeft}채 남았어요. 남긴 건설은 넘어가지 않아요. 한 번 더 누르면 시작해요.`)) return;
      ui.sel = null; game.startWave(); addLog(`— 웨이브 ${wn(s.wave)} 시작 · 목표 ${won(game.target())} · 보드: ${s.board.map((b, i) => (b ? `${i}:${b}` : '')).filter(Boolean).join(', ') || '비어 있음'}`, 'mark'); break;
    case 'send': playSend(+el.dataset.i); return;
    case 'speed': ui.speed = +el.dataset.x; store.set('speed', ui.speed); renderTray(); return;
    case 'skip': ui.skip = true; ui.wake?.(); return;
    case 'proceed': game.proceed(); if (s.phase === 'over') ui.modal = null; else logPrepEvents(); break;
  }
  render();
}

const fullHint = () => (run.demolish && game.state.board.every(b => b != null) ? ' 건물을 철거하면 자리가 나요.' : '');
function tryBuild(slot, tile) {
  const c = game.state.candidates[slot];
  if (!c) return;
  if (game.build(slot, tile)) { addLog(`🏗 ${tile}번 칸에 <b>${c.name}</b> 건설`, 'prepl'); ui.sel = null;
    if (game.state.lastLoan != null) { addLog(`🏦 ${won(game.state.lastLoan)}을 빌렸어요. 남은 목표가 그만큼 올랐어요. · 자금 ${won(game.state.money)} · 이번 목표 ${won(game.target())}`, 'prepl'); toast(`${won(game.state.lastLoan)}을 빌렸어요. 남은 목표가 그만큼 올랐어요.`); }   // 6.5: 대출 창구
    const out = game.state.lastPurge;   // 6.3: 회원제 간판
    if (out) { addLog(`📋 덱에서 ${out.length}마리가 빠졌어요${out.length ? `: ${out.map(shortName).join(', ')}` : ''} · 이제 ${deckLabel()}`, 'prepl'); toast(`덱에서 ${out.length}마리가 빠졌어요.`); } }
  else if (game.state.buildsLeft <= 0) toast(`이번 정비의 건설 ${cfg.buildsPerPrep}채를 다 썼어요.`);
  else if (game.state.board[tile] != null) toast('빈 칸에만 지을 수 있어요.' + fullHint());
  render();
}
function tryMove(from, to) {
  const b = game.state.board;
  const a = b[from], z = b[to];
  if (game.move(from, to)) addLog(`↔ 자리 바꾸기: ${a} ${from}→${to}${z ? `, ${z} ${to}→${from}` : ''}`, 'prepl');
  ui.sel = null; render();
}

const root = $('app');
root.addEventListener('click', e => {
  const actEl = e.target.closest('[data-act]');
  if (actEl) { if (!actEl.disabled) act(actEl.dataset.act, actEl); return; }
  if (e.target.id === 'modal' && ui.modal && ui.modal !== 'intro') { ui.modal = game.state.phase === 'intro' ? 'intro' : null; render(); return; }
  if (ui.playing) return;
  const s = game.state;
  const cand = e.target.closest('[data-cand]');
  if (cand && s.phase === 'prep') {
    const slot = +cand.dataset.cand;
    ui.sel = ui.sel?.type === 'cand' && ui.sel.slot === slot ? null : { type: 'cand', slot };
    if (ui.sel && s.buildsLeft <= 0) { ui.sel = null; toast(`이번 정비의 건설 ${cfg.buildsPerPrep}채를 다 썼어요.`); }
    else if (ui.sel && s.board.every(b => b != null)) toast('빈 칸에만 지을 수 있어요.' + fullHint());
    return render();
  }
  const tile = e.target.closest('[data-tile]');
  if (tile && game.canEditBoard()) {
    const i = +tile.dataset.tile;
    if (ui.sel?.type === 'cand') return tryBuild(ui.sel.slot, i);
    if (ui.sel?.type === 'tile') return ui.sel.i === i ? (ui.sel = null, render()) : tryMove(ui.sel.i, i);
    if (s.board[i] != null) { ui.sel = { type: 'tile', i }; render(); }
    return;
  }
  if (ui.sel) { ui.sel = null; render(); }
});
root.addEventListener('change', e => {
  const key = e.target.dataset?.set;
  if (!key) return;
  settings[key] = e.target.checked; store.set('settings', settings);
  game.state.options.dislike = settings.dislike;
  if (SWITCHES.some(x => x[0] === key)) {   // 6.0의 스위치는 판을 시작할 때 읽는다
    if (game.state.phase === 'intro') { newGame(game.state.seed); ui.modal = 'settings'; }
    else toast('이 스위치는 다음 판부터 들어요.');
  }
  render();
});
root.addEventListener('keydown', e => { if (e.target.id === 'seed-in' && e.key === 'Enter') act('seedGo'); });

function hoverOf(target) {
  const t = target.closest?.('[data-tile]'); if (t) return { type: 'tile', i: +t.dataset.tile };
  const c = target.closest?.('[data-cand]'); if (c) return { type: 'cand', slot: +c.dataset.cand };
  const d = target.closest?.('[data-name]'); if (d) return { type: 'dwarf', name: d.dataset.name };
  return null;
}
root.addEventListener('mouseover', e => {
  const h = hoverOf(e.target);
  if (JSON.stringify(h) === JSON.stringify(ui.hover) || ui.drag) return;
  ui.hover = h; renderDetail(); applyHighlights();
});
root.addEventListener('mouseleave', () => { ui.hover = null; renderDetail(); applyHighlights(); });

// 끌어다 놓기: 후보 → 빈 칸(건설), 건물 → 다른 칸(자리 바꾸기)
root.addEventListener('dragstart', e => {
  if (ui.playing) return e.preventDefault();
  const c = e.target.closest?.('[data-cand]'), t = e.target.closest?.('[data-tile]');
  if (c && game.state.phase === 'prep' && game.state.buildsLeft > 0) ui.drag = { type: 'cand', slot: +c.dataset.cand };
  else if (t && game.canEditBoard() && game.state.board[+t.dataset.tile] != null) ui.drag = { type: 'tile', i: +t.dataset.tile };
  else return e.preventDefault();
  e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'x');
  ui.sel = ui.drag; applyHighlights();
});
const dropOk = i => ui.drag && (ui.drag.type === 'cand' ? game.state.board[i] == null : ui.drag.i !== i);
root.addEventListener('dragover', e => {
  const t = e.target.closest?.('[data-tile]');
  if (t && dropOk(+t.dataset.tile)) { e.preventDefault(); t.classList.add('over'); }
});
root.addEventListener('dragleave', e => e.target.closest?.('[data-tile]')?.classList.remove('over'));
root.addEventListener('drop', e => {
  const t = e.target.closest?.('[data-tile]'), d = ui.drag;
  ui.drag = null;
  if (!t || !d) return;
  e.preventDefault();
  const i = +t.dataset.tile;
  if (d.type === 'cand') tryBuild(d.slot, i); else tryMove(d.i, i);
});
root.addEventListener('dragend', () => { if (ui.drag) { ui.drag = null; ui.sel = null; render(); } });

newGame(new URLSearchParams(location.search).get('seed') || undefined);
window.__yolo = { get game() { return game; }, get run() { return run; }, ui, settings, newGame, render, resultText };   // 콘솔에서 들여다보기용
