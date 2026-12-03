// 화면 (데모 5.2). 엔진이 돌려준 기록을 재생만 한다. 규칙 계산은 하지 않는다.
// 보드에 손대는 일의 미리 보기는 game.simulate(엔진의 apply)를 실제로 불러 본 결과로 그린다. 놓는 것과 같은 함수다.
import { createGame } from './game.js';
import * as E from './engine.js';
import { randomSeed } from './rng.js';
const { formulaText, fmtBig, fmtFull, fmtMult, fmtX, gaugeText } = E;

const $ = id => document.getElementById(id);
const big = n => `<span class="bn" data-full="${fmtFull(n)}" title="${fmtFull(n)}">${fmtBig(n)}</span>`;   // 줄여 적은 수. 누르면 전체가 보인다
const tk = n => `<span class="tk">🎟 ${n}장</span>`;   // 상품권. 실제 돈의 기호는 쓰지 않는다

// ── 데이터 ──────────────────────────────────────────────────
let data;
try {
  data = globalThis.__YOLO_DATA__ ?? await (await fetch('data/yolodwarf5_data.json', { cache: 'no-store' })).json();   // 한 파일로 묶은 판은 데이터를 안에 품고 있다
} catch (e) {
  document.body.innerHTML = `<p style="padding:24px;color:#fff">데이터 파일(data/yolodwarf5_data.json)을 읽지 못했어요. README의 실행 방법대로 <code>npm start</code>로 열었는지, 파일의 쉼표나 따옴표가 깨지지 않았는지 확인해 주세요.<br><br>${e}</p>`;
  throw e;
}
const c = data.constants;
const WAVES = data.waves.length;
const COLORS = { 운동: '#4fb873', 식당: '#f0923b', 술집: '#a078e8', 오락: '#e8574e', 쇼핑: '#e3bf3a', 휴식: '#559fec' };
const ICONS = { 운동: '🏋️', 식당: '🍜', 술집: '🍺', 오락: '🕹️', 쇼핑: '🛍️', 휴식: '🛏️' };
const SP_ICON = { empty_lot: '🟫', rotary: '🔄', station_front: '🚉', old_site: '🏚️', back_door: '🚪', stall_spot: '🏮', lookout: '🔭' };
const SN = { hunger: '허기', fullness: '포만감', tipsy: '취기', hype: '행복', tired: '쓴 기운', all: '스택의 합' };   // 데이터와 엔진의 hype는 행복, tired는 쓴 기운이다
const ENERGY = c.energy;
const isLm = id => E.isLandmark(ix, id);
const tierLabel = def => (def.landmark ? '랜드마크' : `${ROMAN[def.tier]}등급`);
const PERK_GRADE = { 1: '작은 특혜', 2: '큰 특혜', 3: '특급 특혜' };
const KIND = { shop: '매장', support1: '지원 건물 1칸', support2: '지원 건물 2칸', support3: '지원 건물 3칸', fitpack: '설비 꾸러미', tile: '칸' };
// 꼬리표 (규칙 8.0절). 이름과 그림은 데이터의 constants.tags에서 읽는다. 뜻과 읽는 것은 규칙 문서의 표다
const TAGS = c.tags, TAG_KEYS = Object.keys(TAGS);
const TAG_MEAN = { aim: '이전 매장, 다음 매장, 앞뒤 매장을 겨냥한다', passing: '드워프가 지나갈 때 일한다', mult: '매출에 곱을 건다' };
const tagChip = k => `<span class="tagc t-${k}" title="${TAGS[k].name}: ${TAG_MEAN[k] || ''}">${TAGS[k].icon} ${TAGS[k].name}</span>`;
const tagsOf = def => TAG_KEYS.filter(k => def[k]);
const tagChips = def => tagsOf(def).map(tagChip).join('');
const tagByName = name => TAG_KEYS.find(k => TAGS[k].name === name);
// 문구 속의 [겨냥], [지날 때]를 꼬리표의 그림과 이름으로
const tagText = text => text.replace(/\[([^\]]+)\]/g, (m, name) => { const k = tagByName(name); return k ? tagChip(k) : m; });
const tagPlain = text => text.replace(/\[([^\]]+)\]/g, (m, name) => { const k = tagByName(name); return k ? `${TAGS[k].icon}${name}` : m; });
// 설비를 다는 곳: "매장", "✖ 곱 건물"
const whereOf = f => (f.needs && TAGS[f.needs] ? `${TAGS[f.needs].icon} ${f.where}` : f.where);
const PACK_ICON = '🎁';
const ROMAN = ['', 'I', 'II', 'III', 'IV'];
const tasteKinds = c.kinds.filter(k => data.dwarves.some(d => d.likes.includes(k)));
const kindColor = k => COLORS[k] || '#888';
const chip = (k, mark = '') => `<span class="chip" style="--c:${kindColor(k)}">${mark}${ICONS[k] || ''} ${k}</span>`;
const find = (list, id) => (list || []).find(x => x.id === id);
const traitOf = id => find(data.traits, id);
const traitBadge = d => (d.trait ? `<span class="trait" title="${traitOf(d.trait).text}">${traitOf(d.trait).name}</span>` : d.guest || d.quirk ? '<span class="trait guestb">귀빈</span>' : '');
const shopDef = id => find(data.shops, id), supDef = id => find(data.supports, id);
const bldDef = id => shopDef(id) || supDef(id);
const bldName = id => (bldDef(id) ? bldDef(id).name : id);
const fitDef = id => find(data.fittings, id), tileDef = id => find(data.tiles, id), perkDef = id => find(data.perks, id);
const josa = (word, a, b) => { if (/I$/.test(word)) return word + (/III$/.test(word) ? a : b);   // II는 '이', III은 '삼'으로 읽는다
  const code = word.charCodeAt(word.length - 1) - 0xac00; return word + (code >= 0 && code <= 11171 ? (code % 28 ? a : b) : b); };   // 받침에 따라 이/가, 을/를
const mayor = (text, cls = '') => `<div class="mayor ${cls}"><span class="face" title="시장">🎩</span><div class="bubble"><b>시장</b> “${text}”</div></div>`;
const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');

// 문구를 그린다: 부호 붙은 숫자는 색을 달리
function rich(text) {
  return text.replace(/(매출 [×+][\d.½%]+)/g, '<span class="cmult">$1</span>')
    .replace(/(배율 \+[\d.]+)/g, '<span class="cmult">$1</span>')
    .replace(/(요금 \+\d+|요금 두 배)/g, '<span class="cfee">$1</span>')
    .replace(/(상품권 \d+장)/g, '<span class="csat">$1</span>')
    .replace(/((?:허기|포만감|취기|행복|스택) \+\d+%?)/g, '<span class="cstack">$1</span>')
    .replace(/\[([^\]]+)\]/g, (m, name) => { const k = tagByName(name); return k ? tagChip(k) : m; });
}

// ── 저장되는 것: 시험용 스위치와 재생 속도뿐이다. 판의 결과는 남기지 않는다 ──
const store = {
  get(key, fallback) { try { const v = localStorage.getItem('yolodwarf52.' + key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(key, v) { try { localStorage.setItem('yolodwarf52.' + key, JSON.stringify(v)); } catch { /* 저장이 막힌 브라우저 */ } },
};
// 시험용 스위치 (규칙 15절). 기본값은 데이터에서 읽는다. 다른 쪽의 값은 요청서의 표 그대로다
const DEFAULTS = { ...c.switches, tilesStart: c.tilesStart };
const SWITCHES = [
  ['difficulty', '최소 환전액', [[1, '보통'], [0.7, '쉬움(×0.7)'], [1.5, '어려움(×1.5)']]],
  ['exchange', '한 웨이브 안의 환전', [['log', '두 배마다 한 장'], ['linear', '번 만큼 곧게(최소 환전액마다 기본 묶음)']]],
  ['handCap', '패의 상한', [[DEFAULTS.handCap, `${DEFAULTS.handCap}장`], [0, '0장(정비를 마칠 때 남은 카드가 사라진다)']]],
  ['donation', '기부와 특혜', [[true, '켬'], [false, '끔']]],
  ['perkPick', '특혜를 받는 꼴', [[1, '한 장이 나온다'], [2, '둘이 나오고 하나를 고른다']]],
  ['tilesStart', '시작하는 칸', [[DEFAULTS.tilesStart, `${DEFAULTS.tilesStart}칸`], [9, '9칸']]],
  ['guestDay', '귀빈의 날', [[true, '켬(버릇이 그 웨이브의 모든 드워프에게)'], [false, '끔(5.0처럼 귀빈에게만)']]],
  ['resale', '되팔기', [[true, '켬(낸 값의 절반)'], [false, '끔(돌려받지 못한다)']]],
];
const settings = { ...DEFAULTS, autoSkip: false, ...store.get('settings', {}) };
for (const [key, , opts] of SWITCHES) if (!opts.some(o => o[0] === settings[key])) settings[key] = DEFAULTS[key];
const switchesOn = () => SWITCHES.filter(([key]) => settings[key] !== DEFAULTS[key]).map(([key, label, opts]) => `${label}: ${opts.find(o => o[0] === settings[key])[1]}`);

// ── 화면 상태 ────────────────────────────────────────────────
let game, ix;
const ui = { sel: null, hover: null, playing: false, play: null, speed: store.get('speed', 1), skip: false, wake: null, modal: null, drag: null, logBig: false, over: null, say: null, ask: null, tab: 'shops', recText: '' };

function newGame(seed) {
  const sw = {}; for (const key of Object.keys(c.switches)) sw[key] = settings[key];
  game = createGame(data, { seed: seed || randomSeed(), switches: sw, tilesStart: settings.tilesStart });
  ix = game.ix;
  Object.assign(ui, { sel: null, hover: null, playing: false, play: null, skip: false, modal: 'intro', over: null, say: null, ask: null });
  $('log').innerHTML = '';
  addLog(`새 판 · 난수 씨앗 ${game.state.seed}`, 'mark');
  try { history.replaceState(null, '', '?seed=' + encodeURIComponent(game.state.seed)); } catch { /* 주소를 못 바꾸는 곳 */ }
  render();
}
const isShop = id => ix.shops.has(id);
const waveLabel = (w = game.state.wave) => { const q = game.quarter(w); return `${q.q}분기 ${q.n}째 웨이브 <small>(${w + 1} / ${WAVES})</small>`; };
const wavePlain = (w = game.state.wave) => `웨이브 ${w + 1}`;
const headOf = i => E.headOf(game.state.st, i);
const sizeAt = i => E.sizeAt(game.state.st, i);
const priceKey = cd => (cd.t === 'support' ? 'support' + ix.supports.get(cd.id).size : cd.t === 'lot' ? 'tile' : cd.t);

// ── 보드의 칸 자리: 둥근 네모 트랙. 칸 수가 홀수면 입구 앞에 빈 자리 하나를 둔다 ──
function shape(M) {
  const side = M % 4 === 0 ? (M - 4) / 4 : (M - 6) / 4, top = M % 4 === 0 ? side : side + 1;
  return { cols: top + 2, rows: side + 2, side };
}
function tilePos(i, N) {
  const M = N % 2 ? N + 1 : N, { cols, rows, side } = shape(M);
  if (i < cols) return { r: 1, c: i + 1, dir: i === cols - 1 ? 'd' : 'r', corner: i === 0 ? 'tl' : i === cols - 1 ? 'tr' : '' };
  if (i < cols + side) return { r: i - cols + 2, c: cols, dir: 'd', corner: '' };
  if (i < 2 * cols + side) { const k = i - (cols + side); return { r: rows, c: cols - k, dir: k === cols - 1 ? 'u' : 'l', corner: k === 0 ? 'br' : k === cols - 1 ? 'bl' : '' }; }
  const k = i - (2 * cols + side);
  return { r: rows - 1 - k, c: 1, dir: 'u', corner: '' };
}
const ARROW = { r: '→', d: '↓', l: '←', u: '↑' };
const sizeClass = N => (N <= 8 ? 'n8' : N <= 12 ? 'n12' : N <= 16 ? 'n16' : 'n20');

// ── 그리기 ──────────────────────────────────────────────────
function render(flip = null) {
  ui.info = ui.playing ? ui.play.out.info : game.info();
  renderTop(); renderStrip(); renderBoard(); renderCenter(); renderHud(); renderTray(); renderDetail(); renderModal(); applyHighlights();
  $('side').classList.toggle('logbig', ui.logBig);
  if (flip) playFlip(flip);
}

function renderTop() {
  const s = game.state, P = ui.play;
  const wave = P ? P.out.wave : s.wave, sales = P ? P.waveSales : s.phase === 'prep' || s.phase === 'intro' ? 0 : s.waveSales, target = game.minOf(wave);
  const total = P ? P.out.totalBefore + P.total : s.total;
  const pct = Math.min(100, (sales / target) * 100), next = wave + 1 < WAVES ? game.minOf(wave + 1) : null, int = game.interestNext();
  $('top').innerHTML = `
    <div class="brand">욜로드워프 <small>데모 5.2</small></div>
    <div class="stat"><b class="sw">${waveLabel(wave)}</b></div>
    <div class="stat money ${sales >= target ? 'hit' : ''}"><label>웨이브 매출</label><b id="money">${big(sales)}</b><label>최소 환전액</label><b class="tg">${big(target)}</b>
      <div class="bar"><i style="width:${pct}%"></i></div></div>
    <div class="stat"><label title="다음 웨이브의 최소 환전액">다음</label><b class="sm">${next ? big(next) : '-'}</b></div>
    <div class="stat"><label>상품권</label><b class="coupon">🎟 ${s.st.coupons}</b><label title="다음 정비를 시작할 때 받을 이자. 쥔 ${c.interest.per}장마다 1장">이자 +${int}</label></div>
    <div class="stat"><label>총매출</label><b>${big(total)}</b></div>
    <div class="grow"></div>
    ${switchesOn().length ? `<span class="flag" title="${switchesOn().join(' / ')}">시험용 스위치 켜짐</span>` : ''}
    <button data-act="guide" class="guidebtn">📖 가이드</button>
    <button data-act="codex">도감</button>
    <button data-act="deck">덱 · 귀빈</button>
    <button data-act="record">기록</button>
    <button data-act="settings">설정</button>
    <button data-act="restart">새 판</button>`;
}
// 귀빈의 날: 버릇이 그 웨이브의 모든 드워프에게 걸린다
const DAY_TEXT = { skipUnliked: '좋아하지 않는 매장을 지나쳐요', oneLap: '기본으로 하루만 묵어요', noTipsy: '취기를 받지 않아요', noHunger: '허기를 받지 않아요', noHype: '행복을 받지 않아요(아무도 하루를 더 묵지 못해요)', skipTop: '가장 큰 매장을 지나쳐요' };
const dayLine = g => `오늘은 모든 드워프가 ${DAY_TEXT[g.quirk] || g.text}`;
const DAY_SAY = '오늘은 귀빈께서 오시는 날이네. 거리 전체가 그분 취향에 맞춰야지.';
const dayNow = () => { const s = game.state; return ['pick', 'guest', 'judge'].includes(s.phase) || ui.playing ? game.guestDay() : null; };
const guestLine = (g, wave) => `<b>👑 ${g.name}</b>${wave ? ` <small>웨이브 ${wave}</small>` : ''} ${g.likes.map(k => chip(k, '♥')).join('')} <span class="gq">버릇: ${g.text}</span>`;
function renderStrip() {
  const s = game.state, ng = game.nextGuest();
  const later = s.guests.map((id, k) => ({ id, k, wave: c.guests.waves[k] })).filter(x => ng && x.k > ng.k);
  $('strip').innerHTML = `<span class="sl">이번 분기의 귀빈</span>${ng ? `<span data-guest="${ng.k}">${guestLine(ng.guest, ng.wave)}</span>${game.guestDay() && ng.wave === s.wave + 1 ? `<span class="dayflag" title="${dayLine(ng.guest)}">👑 귀빈의 날: 모든 드워프에게 걸려요</span>` : ''}` : '<span class="dim">없음</span>'}
    ${later.length ? `<span class="sl">남은 귀빈</span>${later.map(x => { const g = ix.guests.get(x.id); return `<span class="later" data-guest="${x.k}" title="${g.likes.join(', ')} · ${g.text}">👑 ${g.name} <small>웨이브 ${x.wave}</small></span>`; }).join('')}` : ''}
    <span class="grow"></span><span class="sl">받은 특혜</span>${s.st.perks.length ? s.st.perks.map(id => `<span class="pchip g${perkDef(id).grade}" title="${tagPlain(perkDef(id).text)}">${perkDef(id).name}</span>`).join('') : '<span class="dim">없음</span>'}
    <span class="sl">씨앗</span><b class="seedv">${s.seed}</b>`;
}

const viewGrow = () => (ui.play ? ui.play.grow : game.state.st.grow);
// 건물에 적는 배율: (1 + 키운 배율) × 지원 건물과 칸이 늘 거는 곱. 드워프에 따라 달라지는 곱은 들어 있지 않다
const multAt = j => { const md = ui.info.mods[j]; return md.noPay ? 0 : (10 + viewGrow()[j]) * md.num / (10 * md.den); };
function tileStats(i) {
  const shop = ui.info.shopAt[i], m = multAt(i), g = viewGrow()[i];
  return `<span class="mult ${m > 1 ? 'up' : m < 1 ? 'down' : ''}" title="(1 + 키운 배율) × 지원 건물의 곱">×${fmtX(m)}</span>${g ? `<span class="gr" title="키운 배율">+${fmtMult(g)}</span>` : ''}<span class="fee" title="요금">요금 ${shop.fee}</span>`;
}
const fitLine = i => { const st = game.state.st, cap = E.fitCapAt(ix, st, i); return `<div class="tfit"><span class="slots" title="달린 설비 / 설비 자리">🔧${st.fit[i].length}/${cap}</span>${st.fit[i].map(f => `<em class="fit" title="${fitDef(f).name}: ${fitDef(f).text}">${fitDef(f).name}</em>`).join('')}</div>`; };
// 보드의 매장끼리 합칠 수 있는가
const boardMergeable = j => { const st = game.state.st, id = st.board[j]; return isShop(id) && E.heads(st).some(k => { if (k === j || !isShop(st.board[k])) return false; const a = E.nextTier(ix, id, st.board[k]), b = E.nextTier(ix, st.board[k], id); return (a && !isLm(a)) || (b && !isLm(b)); }); };
// 이 III과 랜드마크로 합칠 수 있는 보드의 다른 III들
const lmPartners = j => { const st = game.state.st, id = st.board[j]; return isShop(id) ? E.heads(st).filter(k => k !== j && isShop(st.board[k]) && isLm(E.nextTier(ix, id, st.board[k]))) : []; };

function bldHTML(i, pos) {
  const st = game.state.st, p = ui.info, id = st.board[i], def = bldDef(id), size = sizeAt(i), link = size > 1 ? ` link-${pos.dir}` : '';
  if (isShop(id)) {
    const kinds = p.kindsAt[i] || def.kinds, md = p.mods[i];
    const marks = (p.top === i ? '<em class="mk top" title="가장 큰 매장">👑</em>' : '') + (md.noPay ? '<em class="mk zero" title="이 매장은 매출을 내지 않아요(면세점이나 고가도로)">매출 0</em>' : '')
      + (md.night ? '<em class="mk night" title="야간 개장: 기본 날수에는 닫아요">🌙 닫힘</em>' : '') + (boardMergeable(i) ? '<em class="mk merge" title="보드의 같은 매장과 합칠 수 있어요">⊕</em>' : '')
      + (lmPartners(i).length ? `<em class="mk lmk" title="서로 다른 업종의 III 둘: ${lmPartners(i).map(k => `${bldName(st.board[k])}에 끌어다 놓으면 랜드마크 ${bldName(E.nextTier(ix, st.board[k], id))}`).join(', ')} (인허가 🎟 ${c.landmark.permit}장)">🏛 랜드마크</em>` : '');
    return `<div class="bld shop t${def.tier}${def.landmark ? ' landmark' : ''}${link}" data-uid="${st.uid[i]}" style="--kc:${kindColor(def.kinds[0])}"><div class="kbar">${kinds.map(k => `<i style="background:${kindColor(k)}"></i>`).join('')}</div>
      <div class="tname"><span class="nm">${def.name}</span>${marks}</div>
      <div class="tkind">${def.landmark ? '🏛 ' : ''}${kinds.map(k => ICONS[k]).join(def.landmark ? '＋' : '')} ${tierLabel(def)}${size > 1 ? ` · ${size}칸` : ''}</div>
      ${fitLine(i)}<div class="tstats">${tileStats(i)}</div></div>`;
  }
  return `<div class="bld support${link}" data-uid="${st.uid[i]}" style="--kc:#70757f"><div class="kbar"><i></i></div>
    <div class="tname"><span class="nm">${def.name}</span>${tagsOf(def).map(k => `<em class="mk tagm" title="${TAGS[k].name}: ${TAG_MEAN[k] || ''}">${TAGS[k].icon}</em>`).join('')}${def.size > 1 ? `<em class="mk">${def.size}칸</em>` : ''}</div>${fitLine(i)}
    <div class="ttext">${rich(def.text)}${nowText(def, i)}</div></div>`;
}
function bodyHTML(i, pos) {
  const st = game.state.st, h = headOf(i), def = bldDef(st.board[h]), last = i === h + sizeAt(h) - 1, kc = def.kinds ? kindColor(def.kinds[0]) : '#70757f';
  return `<div class="bld body ${isShop(st.board[h]) ? 'shop' : 'support'}${def.landmark ? ' landmark' : ''}${last ? '' : ` link-${pos.dir}`}" data-body="${h}" style="--kc:${kc}"><div class="kbar"><i style="background:${kc}"></i></div><div class="bname">↳ ${def.name}</div></div>`;
}

function renderBoard() {
  const s = game.state, st = s.st, N = st.board.length, M = N % 2 ? N + 1 : N, { cols, rows } = shape(M);
  const canEdit = game.canMove() && !ui.playing;
  let html = '';
  for (let i = 0; i < N; i++) {
    const pos = tilePos(i, N), id = st.board[i], sp = st.tiles[i], spd = sp && tileDef(sp);
    const cls = `${pos.corner ? 'corner-' + pos.corner : ''} ${sp ? 'special' : ''} ${id ? '' : 'empty'}`;
    html += `<div class="tile ${cls}" data-tile="${i}" style="grid-row:${pos.r};grid-column:${pos.c}" draggable="${canEdit && !!id}">
      <span class="tno">${i === 0 ? '입구' : i}</span><span class="arrow">${ARROW[pos.dir]}</span><span class="taste"></span>
      ${spd ? `<em class="spb" title="${spd.name}: ${tagPlain(spd.text)}">${SP_ICON[sp] || '✦'} ${spd.name}${sp === 'old_site' && st.kept ? ` <b>+${fmtMult(st.kept)}</b>` : ''}</em>` : ''}
      ${id === E.BODY ? bodyHTML(i, pos) : id ? bldHTML(i, pos) : ''}</div>`;
  }
  html += `<div id="center" style="grid-row:2/${rows};grid-column:2/${cols}"></div><div id="gaps"></div><div id="fx"><div id="token" hidden>🧔</div></div>`;
  const board = $('board');
  board.innerHTML = html;
  board.style.gridTemplateColumns = `repeat(${cols}, 1fr)`; board.style.gridTemplateRows = `repeat(${rows}, 1fr)`;
  board.className = boardClass();
  layoutGaps();
  if (ui.play && ui.play.tile >= 0) placeToken(ui.play.tile, 0);
}

// ── 들고 있는 것: 패의 카드, 보드의 건물, 보상의 특수 칸 ──
const held = () => ui.drag || ui.sel;
const heldCard = (w = held()) => (!w ? null : w.type === 'card' ? game.state.hand[w.h] : w.type === 'reward' ? { t: 'tile', id: w.id } : null);
// 무엇을 들었는가: 'land'(칸: 틈에 끼워 넣는다), 'fit'(설비: 건물에 단다), 'bld'(건물: 칸이나 틈이나 건물에 놓는다)
function mode(w = held()) {
  if (!w || ui.playing) return null;
  const cd = heldCard(w);
  if (cd) return game.isLand(cd) ? 'land' : cd.t === 'fitting' ? 'fit' : 'bld';
  return w.type === 'tile' && game.canMove() ? 'bld' : null;
}
const boardClass = () => { const N = game.state.st.board.length, m = mode(); return sizeClass(N) + (ui.play && ui.play.fever ? ` fever f${Math.min(ui.play.fever, 4)}` : '') + (m === 'bld' ? ' placing' : m === 'land' ? ' placing landing' : ''); };
// 틈: 이웃한 두 칸의 사이. 0은 입구 앞, 칸 수는 맨 뒤다. 건물이 걸친 칸 사이는 틈이 아니다. 놓을 것을 들고 있을 때만 보인다
const tileEl = i => document.querySelector(`#board .tile[data-tile="${i}"]`);
const centerOf = el => ({ x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop + el.offsetHeight / 2 });
function gapPoint(g) {
  const N = game.state.st.board.length, a = tileEl(g - 1), b = tileEl(g);
  if (g === 0) return { x: b.offsetLeft + 12, y: centerOf(b).y };
  if (g === N) { const ca = centerOf(a), z = centerOf(tileEl(N - 2) || a); return { x: ca.x + (ca.x - z.x) * 0.5, y: ca.y + (ca.y - z.y) * 0.5 }; }
  const ca = centerOf(a), cb = centerOf(b); return { x: (ca.x + cb.x) / 2, y: (ca.y + cb.y) / 2 };
}
function layoutGaps() {
  const box = $('gaps'), st = game.state.st, N = st.board.length;
  let html = '';
  for (let g = 0; g <= N; g++) {
    if (g < N && st.board[g] === E.BODY) continue;
    const p = gapPoint(g);
    html += `<div class="gap ${g === 0 ? 'g-first' : g === N ? 'g-last' : ''}" data-gap="${g}" title="${g === 0 ? '입구 앞(맨 앞)' : g === N ? '맨 뒤' : `${g - 1}번과 ${g}번 사이`}" style="left:${p.x}px;top:${p.y}px"></div>`;
  }
  box.innerHTML = html;
}

const judgeEventText = e => (e.type === 'merger' ? `대기업 사옥이 ${josa(e.demolished, '을', '를')} 헐고 ${e.growTo}의 배율을 +${fmtMult(ix.supports.get('conglomerate_tower').effect.amount)} 올렸어요.`
  : e.type === 'stock' ? `증권 거래소가 상품권 1장을 내고 ${e.shop}의 키운 배율을 두 배(+${fmtMult(e.grow)})로 했어요.`
    : e.type === 'lottery' ? `복권 판매점: 상품권 +${e.coupons}장.` : `드워프가 낸 상품권: ${[e.tip ? `팁 상자 ${e.tip}장` : '', e.duty ? `면세점 ${e.duty}장` : '', e.jar ? `팁 항아리 ${e.jar}장` : ''].filter(Boolean).join(', ')}.`);
function renderCenter() {
  const s = game.state, P = ui.play, el = $('center');
  if (!el) return;
  if (P) {
    el.innerHTML = `<div class="cbox"><div class="ctitle">${P.out.dwarf.guest ? '귀빈 ' : ''}${P.out.dwarf.name} <small>${P.lap}일째${P.fever ? ` · 🔥 더 묵는 날 ${P.fever}` : ''}${P.out.dwarf.guest ? ` · 매출 ×${c.guests.payMult}` : ''}</small></div>
      <div class="cbig">+${fmtBig(P.total)}</div>${P.banner ? `<div class="banner ${P.banner.cls}">${P.banner.html}</div>` : ''}</div>`;
  } else if (s.phase === 'judge') {
    const j = s.end;
    el.innerHTML = `<div class="cbox judge ${j.passed ? 'pass' : 'failj'}"><div class="ctitle">${j.cleared ? '🎉 완주!' : j.passed ? '통과!' : '쫓겨났어요'}</div>
      ${j.passed ? `<div class="cbig">최소 환전액의 ${fmtX(j.ratio)}배</div>` : `<div class="csub">최소 환전액에 ${big(j.min - j.sales)} 모자랐어요.</div>${mayor('유감이네. 이 자리는 다른 사람에게 주겠네.', 'small')}`}
      ${j.events.length ? `<div class="csub good evs">${j.events.map(e => `<div>🏗 ${judgeEventText(e)}</div>`).join('')}</div>` : ''}
      <button class="primary" data-act="proceed">${j.cleared || !j.passed ? '결과 보기' : '시장에게 가기'}</button></div>`;
  } else if (s.phase === 'reward') {
    el.innerHTML = '<div class="cbox"><div class="ctitle">귀빈의 보상</div><div class="csub">특수 칸을 하나 골라 칸 사이의 틈(●)에 끼워 넣으세요.</div></div>';
  } else if (s.phase === 'prep') {
    el.innerHTML = `<div class="cbox"><div class="ctitle">정비 <small>${wavePlain()}</small></div><div class="csub">상점에서 카드를 사고, 패의 카드를 보드에 놓으세요.<br>같은 매장은 겹쳐 놓으면 합쳐져요(III까지). 서로 다른 업종의 III 둘은 랜드마크가 돼요.</div></div>`;
  } else if (s.phase === 'pick') {
    el.innerHTML = `<div class="cbox"><div class="ctitle">웨이브 <small>보내기 ${s.sendIndex + 1} / ${game.sendsNow()}</small></div><div class="csub">${E.offerSize(ix, s.st) === 3 ? '셋' : '넷'} 가운데 하나를 골라 보내세요.</div>${game.guestDay() ? `<div class="dayline">👑 귀빈의 날 · ${dayLine(game.guestDay())}</div>` : ''}</div>`;
  } else el.innerHTML = '';
}
// 상품권을 내는 조각이 이번 웨이브에 모은 장수와 한도
function earnedLine() {
  const s = game.state, e = game.earnedNow(), parts = [];
  const jars = E.heads(s.st).filter(i => s.st.fit[i].includes('tip_jar')).length;
  if (s.st.board.includes('tip_box')) parts.push(`팁 상자 ${e.tip}/${ix.supports.get('tip_box').effect.cap}`);
  if (s.st.board.includes('duty_free')) parts.push(`면세점 ${e.duty}/${ix.supports.get('duty_free').effect.cap}`);
  if (jars) parts.push(`팁 항아리 ${e.jar}/${jars * ix.fittings.get('tip_jar').effect.cap}`);
  return parts.length ? `<p class="earn">🎟 이번 웨이브에 모인 상품권: ${parts.join(' · ')} <small>(웨이브가 끝나면 받아요)</small></p>` : '';
}

function renderHud() {
  const s = game.state, P = ui.play, el = $('hud');
  if (P) {
    const d = P.out.dwarf, st = P.st;
    const left = Math.max(0, ENERGY - st.tired), pos = Math.max(-6, Math.min(6, st.h));
    const STATES = [['🍽', '허기짐', st.h > 0, '허기가 있어요. 술집에서 취기를 두 배로 받아요'], ['🫃', '배부름', st.h < 0, '포만감이 있어요. 식당을 지나쳐요'], ['🥴', '취함', st.d > 0, '취기가 있어요. 운동 매장을 지나쳐요. 좋아하는 매장의 행복이 두 배예요'], ['😩', '피곤함', st.tired >= ENERGY, '기운을 다 썼어요. 여관 말고는 모두 지나쳐요']];
    const need = P.cost, hp = Math.min(100, (st.y / need) * 100);
    el.innerHTML = `<div class="hud ${P.fever ? 'fever' : ''}">
      <div class="hud-head"><b>${d.guest ? '👑' : '🧔'} ${d.name}</b>${d.likes.map(k => chip(k, '♥')).join('')}${d.dislike ? chip(d.dislike, '✕') : ''}${traitBadge(d)}
        <span class="lapno">${P.lap}일째 / 기본 ${P.out.baseLaps}일${P.fever ? ` · 🔥 더 묵는 날 ${P.fever}` : ''}</span></div>
      ${d.guest ? `<div class="hud-row"><span class="gq">버릇: ${d.text}</span><span class="state guest">매출 ×${c.guests.payMult}</span></div>` : P.out.day ? `<div class="hud-row"><span class="gq">👑 귀빈의 날 · ${dayLine(P.out.day)}</span></div>` : ''}
      <div class="hud-row"><span class="st energy" title="기운 ${ENERGY}칸. 매장을 이용할 때마다 한 칸이 꺼지고, 여관에서 다 켜져요">⚡ 기운 <span class="epips">${Array.from({ length: ENERGY }, (_, k) => `<i class="${k < left ? 'on' : ''}">●</i>`).join('')}</span></span>
        <span class="st happy ${st.y >= need ? 'over' : ''}" title="하루를 마칠 때 행복이 문턱 이상이면 하루 더 묵어요. 행복은 내지 않아요">😊 행복 <b>${st.y}</b> / ${need}<span class="hbar"><i style="width:${hp}%"></i></span>${st.y >= need ? '<em>하루 더!</em>' : ''}</span>
        <span class="states">${STATES.map(([ic, nm, on, tip]) => `<span class="sico ${on ? 'on' : ''}" title="${nm}: ${tip}">${ic} ${nm}</span>`).join('')}</span></div>
      <div class="hud-row"><span class="gauge" title="허기와 포만감은 한 눈금의 양 끝이에요">
        <i class="gl">포만감</i><span class="gtrack"><em style="left:${50 + pos * (50 / 6)}%"></em></span><i class="gr">허기</i></span>
        <b class="${st.h > 0 ? 'hungry' : st.h < 0 ? 'fullv' : ''}">${gaugeText(st.h)}</b>
        <span class="st" title="취기는 건물을 하나 지날 때마다 1씩 깨요">🍺 ${SN.tipsy} <b>${st.d}</b></span>${P.flags.map(f => `<span class="state flag2">${f}</span>`).join('')}</div>
      <div class="hud-row sums"><span>이 ${d.guest ? '귀빈' : '드워프'}의 매출 <b>${fmtBig(P.total)}</b></span><span>이번 웨이브의 매출 <b>${fmtBig(P.waveSales)}</b> / ${fmtBig(P.out.target)}</span>${P.cps ? `<span class="tk">🎟 +${P.cps}</span>` : ''}</div></div>`;
    return;
  }
  const sends = [...s.waveSends, ...(s.guestRun ? [{ name: `귀빈 ${s.guestRun.name}`, sales: s.guestRun.sales, laps: s.guestRun.laps }] : [])]
    .map((x, i) => `<li>${i + 1}. ${x.name} <b>${fmtBig(x.sales)}</b> <small>${x.laps}일</small></li>`).join('');
  const g = game.guestOfWave();
  const guestNote = g ? `<p class="gnote">${game.guestDay() ? `<b class="daytxt">👑 귀빈의 날(${g.name}): ${dayLine(g)}.</b> ` : '이번 웨이브에 귀빈이 와요. '}귀빈은 드워프를 다 보낸 뒤에 마지막으로 돌고, 매출이 ${c.guests.payMult}배예요.</p>` : '';
  const min = game.minOf(s.wave);
  if (s.phase === 'prep') {
    const l = s.log[s.wave];
    el.innerHTML = `<h3>정비 <small>${wavePlain()} · ${s.st.board.length}칸 · 보낼 횟수 ${game.sendsNow()} · 최소 환전액 ${fmtBig(min)}</small></h3>
      ${guestNote}${s.wave >= c.interest.fromWave - 1 ? `<p class="${l.interest ? 'good' : 'dim'}">이자: 상품권 ${l.couponsBeforeInterest}장 → ${l.interest ? `이자 ${l.interest}장을 받았어요.` : `이자 없음(쥔 ${c.interest.per}장마다 1장).`}</p>` : ''}
      <p class="dim">카드를 끌거나 누른 뒤 놓을 곳을 누르세요. 빈 칸과 틈(●)에는 짓고, 같은 매장 위에는 합치고, 다른 건물 위에는 바꿔 지어요. 설비는 건물 위에, 칸은 틈에 놓아요. 보드의 건물도 끌어서 옮기고 바꾸고 합칠 수 있어요. 모두 값이 없어요. 규칙이 헷갈리면 위의 <b>📖 가이드</b>를 누르세요.</p>`;
  } else if (s.phase === 'pick' || s.phase === 'guest') {
    el.innerHTML = `<h3>웨이브 <small>${wavePlain()} · 보내기 ${Math.min(s.sendIndex + 1, game.sendsNow())} / ${game.sendsNow()}</small></h3>
      <ul class="sends">${sends}</ul>
      <p>이번 웨이브의 매출 <b class="num">${big(s.waveSales)}</b> / 최소 환전액 <b>${big(min)}</b></p>${earnedLine()}${guestNote}
      <p class="dim">고르기 전에 보드의 건물을 옮기거나 합치거나 ${game.sw.resale ? '되팔' : '철거할'} 수 있어요.</p>`;
  } else if (s.end) {
    const j = s.end;
    el.innerHTML = `<h3 class="${j.passed ? 'good' : 'bad'}">${j.passed ? '통과!' : '쫓겨났어요'} <small>${wavePlain()}</small></h3>
      <p>이번 웨이브의 매출 <b class="num">${big(j.sales)}</b> · 최소 환전액 <b class="num">${big(j.min)}</b> · ${j.passed ? `<b class="good">${fmtX(j.ratio)}배</b>` : `${big(j.min - j.sales)} 모자랐어요.`}</p>
      <ul class="sends">${sends}</ul>
      ${j.events.length ? `<p class="good">${j.events.map(judgeEventText).join(' ')}</p>` : ''}
      ${j.exchange ? `<p>환전: 상품권 <b class="num">+${j.exchange.coupons}장</b>${j.donation && j.donation.tier ? ` · ${j.donation.name} ${fmtBig(j.donation.cost)}` : ''}</p>` : ''}
      ${j.reward && j.reward.offer.length ? `<p class="good">귀빈의 보상: 특수 칸 후보 ${j.reward.offer.length}장.</p>` : ''}`;
  } else el.innerHTML = `<h3>${wavePlain()}</h3>`;
}

// 카드 한 장의 속
const cardKind = cd => (cd.t === 'fitting' || cd.t === 'fitpack' ? 'fitting' : cd.t === 'lot' || cd.t === 'tile' ? 'land' : cd.t === 'shop' ? 'shop' : 'support');
// 이 매장 카드를 합칠 수 있는 보드의 매장들
const mergeTargets = id => { const st = game.state.st; return isShop(id) && ix.shops.get(id).tier === 1 ? E.heads(st).filter(j => isShop(st.board[j]) && E.nextTier(ix, st.board[j], id)) : []; };
function cardInner(cd, extra = '') {
  if (cd.t === 'fitpack') { const d = game.def(cd); return `<div class="kbar"><i class="kf"></i></div><div class="cname">${PACK_ICON} ${d.name} <small>설비 ${data.fittings.length}가지 가운데</small>${extra}</div><div class="ctext">${d.text}</div>`; }
  if (cd.t === 'fitting') { const f = fitDef(cd.id); return `<div class="kbar"><i class="kf"></i></div><div class="cname">🔧 ${f.name} <small>설비 · <b class="wh">${whereOf(f)}</b>에</small>${extra}</div><div class="ctext">${rich(f.text)}</div>`; }
  if (cd.t === 'lot' || cd.t === 'tile') { const t = tileDef(cd.id); return `<div class="kbar"><i class="kl"></i></div><div class="cname">${SP_ICON[cd.id] || '✦'} ${t.name} <small>${t.special ? '특수 칸' : '칸'}</small>${extra}</div><div class="ctext">${rich(t.text)}</div>`; }
  const def = bldDef(cd.id);
  if (cd.t === 'shop') { const mt = mergeTargets(cd.id);
    return `<div class="kbar">${def.kinds.map(k => `<i style="background:${kindColor(k)}"></i>`).join('')}</div>
      <div class="cname">${def.name} <small>${def.kinds.map(k => ICONS[k] + k).join(' + ')} · 요금 <b>${def.fee}</b></small>${extra}</div><div class="ctext">${rich(def.text)}</div>
      ${mt.length ? `<div class="cmerge">⊕ 보드의 ${[...new Set(mt.map(j => bldName(game.state.st.board[j])))].join(', ')}와 합칠 수 있음</div>` : ''}`; }
  return `<div class="kbar"><i></i></div><div class="cname">${def.name} <small>지원 건물 · ${def.size}칸</small>${extra}</div>${tagsOf(def).length ? `<div class="tagrow">${tagChips(def)}</div>` : ''}<div class="ctext">${rich(def.text)}${nowText(def)}</div>`;
}
function dwarfCard(d, i, extra = '') {
  return `<div class="dwarf ${extra}" data-dwarf="${i}">
    <div class="dname">${d.guest ? '👑' : '🧔'} ${d.name} ${traitBadge(d)}${!d.guest && dayNow() ? `<span class="trait dayb" title="귀빈의 날: ${dayLine(dayNow())}">👑 ${DAY_TEXT[dayNow().quirk] || dayNow().text}</span>` : ''}</div>
    <div class="drow"><span class="mark like">♥</span>${d.likes.map(k => chip(k)).join('')}${d.dislike ? `<span class="mark hate">✕</span>${chip(d.dislike)}` : ''}</div>
    ${d.trait ? `<div class="dtrait">${rich(traitOf(d.trait).text)}</div>` : d.guest ? `<div class="dtrait">${d.text} 매출 ×${c.guests.payMult}.</div>` : ''}`;
}
const handRow = (live = true) => {
  const s = game.state, over = s.hand.length - game.handCap;
  return `<div class="row"><div class="rlabel">패<small>${game.handCap ? `<b class="${over > 0 ? 'bad' : ''}">${s.hand.length} / ${game.handCap}장</b> · 정비를 마칠 때 ${game.handCap}장까지 남겨요${live && over > 0 ? `<b class="bad"> ${over}장을 쓰거나 버려야 해요</b>` : ''}` : `${s.hand.length}장 · 정비를 마치면 남은 카드는 사라져요`}</small></div><div class="cards">${s.hand.map((cd, h) =>
    `<div class="card ${cardKind(cd)} ${live ? 'live' : 'idle'} ${ui.sel?.type === 'card' && ui.sel.h === h ? 'sel' : ''}" data-hand="${h}" draggable="${live}">${cardInner(cd)}</div>`).join('') || '<div class="cardnone">패가 비었어요. 상점에서 카드를 사면 여기에 들어요.</div>'}</div></div>`;
};
function shopCardHTML(x, i) {
  const s = game.state, price = game.priceOf(i), full = c.cardShop.prices[priceKey(x.card)];
  return `<div class="card scard ${cardKind(x.card)} ${x.sold ? 'sold' : ''} ${s.pin === i ? 'pinned' : ''}" data-shop="${i}">${cardInner(x.card, x.carried ? '<em class="builttag">남겨 온 카드</em>' : x.extra ? '<em class="builttag">남겨 둔 카드</em>' : '')}
    <div class="sfoot">${game.canPin(i) ? `<button class="mini-btn" data-act="pin" data-i="${i}" title="수의 계약: 사지 않고 다음 정비까지 남겨 둬요. 다시 뽑아도 남아요">${s.pin === i ? '📌 남김' : '📌 남겨 두기'}</button>` : ''}
      ${x.sold ? '' : `<button class="primary buy ${s.st.coupons < price ? 'poor' : ''}" data-act="buy" data-i="${i}">${game.first() && full !== price ? `<s>${full}</s> ` : ''}🎟 ${price}장${game.first() ? ' <small>할인</small>' : ''}</button>`}</div>
    ${x.sold ? '<div class="soldout">품절</div>' : ''}</div>`;
}

function renderTray() {
  const s = game.state, t = $('tray');
  const auto = `<label class="auto"><input type="checkbox" data-set="autoSkip" ${settings.autoSkip ? 'checked' : ''}> 계속 결과만 보기</label>`;
  const bin = `<div class="discard ${held() && mode() !== null && held().type !== 'reward' ? 'ready' : ''}" data-act="bin" data-bin="1">🗑 버리기 · ${game.sw.resale ? '되팔기' : '철거'}<small>카드나 건물을 여기에 놓거나, 고르고 누르세요</small></div>`;
  if (ui.playing) {
    const P = ui.play, list = P.out.dwarf.guest ? [P.out.dwarf] : P.out.offer;
    t.innerHTML = `<div class="rows"><div class="row"><div class="rlabel">${P.out.dwarf.guest ? '귀빈' : '드워프'}</div><div class="dwarves">${list.map((d, i) => dwarfCard(d, i, d === P.out.dwarf ? 'chosen' : 'gone') + '</div>').join('')}</div></div></div>
      <div class="actions"><div class="speed">${[1, 2, 4].map(x => `<button data-act="speed" data-x="${x}" class="${ui.speed === x ? 'on' : ''}">${x}배</button>`).join('')}</div>
      <button data-act="skip">결과만 보기 ⏭</button>${auto}</div>`;
  } else if (s.phase === 'prep') {
    const block = game.blockStart(), rc = game.rerollCost();
    const say = ui.say || (game.first() ? '첫 거래니 특별히 싸게 주지. 다음부터는 제값이네.' : game.minOf(s.wave) > game.minOf(s.wave - 1) ? `물가가 올랐네. 이번 달에는 ${fmtBig(game.minOf(s.wave))}은 가져오게.` : '천천히 둘러보게.');
    t.innerHTML = `<div class="rows"><div class="row shoprow"><div class="rlabel">시장의 상점<small>${game.first() ? '<b class="good">첫 구매 할인: 이번 정비만 반값. </b>' : ''}산 카드는 패에 들어요.</small>
          <button class="reroll ${s.st.coupons < rc ? 'poor' : ''}" data-act="reroll" title="다섯 장을 모두 새로 깔아요. 값은 뽑을 때마다 +${c.reroll.step}장이고 정비마다 ${c.reroll.base}장으로 돌아가요">🔄 다시 뽑기 🎟 ${rc}장</button>
          <button class="mini-btn" data-act="odds">확률 보기</button></div>
        <div class="cards">${s.shop.map(shopCardHTML).join('')}</div></div>
      ${handRow()}</div>
      <div class="actions">${mayor(say, 'small')}${bin}
      <button class="primary" data-act="startWave" ${block ? 'title="' + block + '"' : ''}>정비 마치고 웨이브 시작</button></div>`;
  } else if (s.phase === 'pick') {
    t.innerHTML = `<div class="rows"><div class="row"><div class="rlabel">드워프<small>보내기 ${s.sendIndex + 1} / ${game.sendsNow()}</small></div><div class="dwarves">${s.hand3.map((d, i) => {
      return dwarfCard(d, i, 'pickable') + `<div class="dfoot"><button class="primary" data-act="send" data-i="${i}">보내기</button></div></div>`;
    }).join('')}</div></div>${handRow(false)}</div><div class="actions">${game.guestDay() ? mayor(DAY_SAY, 'small') : ''}${bin}${auto}</div>`;
  } else if (s.phase === 'reward') {
    const rw = s.end.reward;
    t.innerHTML = `<div class="rows"><div class="row"><div class="rlabel">귀빈의 보상<small>특수 칸 후보 ${rw.offer.length}장 가운데 하나</small></div><div class="cards">${rw.offer.map(id =>
      `<div class="card land live ${ui.sel?.type === 'reward' && ui.sel.id === id ? 'sel' : ''}" data-reward="${id}" draggable="true">${cardInner({ t: 'tile', id })}</div>`).join('')}</div></div>
      <div class="row"><div class="rlabel">자리</div><p class="rewardhelp">특수 칸을 하나 누르거나 끌어서, 보드의 틈(●)에 놓으세요. 그 자리에 새 칸이 생기고 그 뒤의 칸과 건물이 한 칸씩 밀려요. 0번 칸의 앞과 건물이 걸친 칸 사이에는 넣을 수 없어요. <b>한 번 놓으면 옮기지 못해요.</b></p></div></div><div class="actions"></div>`;
  } else t.innerHTML = '<div class="rows"></div><div class="actions"></div>';
}

// ── 살펴보기 창 ──────────────────────────────────────────────
const PART = { support: '지원 건물과 칸', guest: '귀빈', regulars_book: '단골 장부', famous: '맛집 인증', open_run: '오픈런', booth: '이벤트 부스', hall: '명예의 전당', night: '야간 개장', stamp: '스탬프 투어', night_light: '야간 조명' };
// 광장, 금고, 쇼룸: 문구 뒤에 지금의 값을 셈해서 붙인다. "(지금 ×3)". 숫자는 데이터의 effect에서 읽는다(엔진의 셈과 같다)
// tile: 보드에 놓인 건물의 첫 칸(카드면 null). 쇼룸은 보드에 놓였고 겨냥한 매장이 있을 때만 붙인다
const x1 = v => String(Math.round(v * 10) / 10);
function nowText(def, tile = null) {
  const e = def.effect, st = game.state.st; if (!e) return '';
  const val = n => (e.den + e.num * n) / e.den; let vals;
  if (e.type === 'plaza') vals = [val(st.board.filter(b => b === null).length)];
  else if (e.type === 'vault') vals = [val(st.coupons)];
  else if (e.type === 'showroom') { if (tile == null || st.board[tile] !== def.id) return ''; vals = E.reach(ix, st, tile).hit.map(j => val(st.fit[j].length)); if (!vals.length) return ''; }
  else return '';
  const lo = x1(Math.min(...vals)), hi = x1(Math.max(...vals));
  return ` <span class="nowx">(지금 ×${lo}${hi !== lo ? ` ~ ×${hi}` : ''})</span>`;
}
const sellLabel = i => (game.sw.resale ? `되팔기 🎟 ${game.sellValue(i)}장` : '철거');
// 이 지원 건물에 달 수 있는 지원 건물용 설비
const tagNote = def => { const fs = data.fittings.filter(f => f.on !== 'shop'), ok = fs.filter(f => def[f.needs]); return `<p class="dim">${ok.length ? `달 수 있는 설비: ${ok.map(f => `<b>${f.name}</b>`).join(', ')}` : '꼬리표가 없어요. 지원 건물용 설비를 달 수 없어요.'}</p>`; };
function lossText(i) {
  const st = game.state.st, id = st.board[i]; if (!id) return '';
  const lost = [st.grow[i] ? `키운 배율(+${fmtMult(st.grow[i])})` : '', st.fit[i].length ? `설비(${st.fit[i].map(f => fitDef(f).name).join(', ')})` : ''].filter(Boolean);
  return (lost.length ? ` ${lost.join(', ')}이(가) 사라져요.` : '') + (isShop(id) && ui.info.tileHas(i, 'old_site') && st.grow[i] ? ' 키운 배율은 터줏자리에 남아요.' : '');
}
function detailTile(t) {
  const s = game.state, st = s.st, p = ui.info, sp = st.tiles[t], spd = sp && tileDef(sp);
  const spLine = spd ? `<p class="spline">${SP_ICON[sp] || '✦'} <b>${spd.name}</b> <small>${t}번 칸</small> ${rich(spd.text)}${sp === 'old_site' && st.kept ? ` <span class="cmult">칸에 남은 배율 +${fmtMult(st.kept)}</span>` : ''}</p>` : '';
  if (st.board[t] === null) return `<h3>${t}번 칸 <small>빈 칸</small></h3>${spLine}<p class="dim">드워프는 그냥 지나가요.</p>`;
  const i = headOf(t), id = st.board[i], def = bldDef(id), size = sizeAt(i), cap = E.fitCapAt(ix, st, i);
  const span = size > 1 ? `${i}~${i + size - 1}번 칸(첫 칸 ${i}번)` : `${i}번 칸`;
  const fits = `<p class="fitline">🔧 설비 ${st.fit[i].length}/${cap}${st.fit[i].map(f => ` · <b>${fitDef(f).name}</b> ${rich(fitDef(f).text)}`).join('')}</p>`;
  const others = []; for (let k = 0; k < size; k++) if (st.tiles[i + k] && i + k !== t) others.push(st.tiles[i + k]);
  const spOther = others.map(o => `<p class="spline">${SP_ICON[o] || '✦'} <b>${tileDef(o).name}</b> ${rich(tileDef(o).text)}</p>`).join('');
  const acts = game.canMove() && !ui.playing && ui.sel?.type === 'tile' && ui.sel.i === i ? `<div class="tacts"><button data-act="demolish" data-tile="${i}">${sellLabel(i)}</button><small class="why">${lossText(i)}</small></div>` : '';
  const paidLine = game.sw.resale ? `<p class="dim paidl">낸 값 🎟 ${st.paid[i]}장 · 되파는 값 🎟 ${game.sellValue(i)}장${game.wreckerWorks(i) ? ' <b class="good">(철거 업체: 낸 값을 모두)</b>' : ''}</p>` : '';
  if (!isShop(id)) {
    const r = E.reach(ix, st, i, p), names = a => a.map(j => `<b>${bldName(st.board[j])}</b>`).join(', ');
    return `<h3>${def.name} <small>${span} · 지원 건물 ${def.size}칸</small> ${tagChips(def)}</h3><p>${rich(def.text)}${nowText(def, i)}</p>${tagNote(def)}${fits}${spLine}${spOther}${paidLine}${acts}
      <p>${r.hit.length ? `겨냥하는 건물: ${names(r.hit)}` : r.zero.length ? '' : '<span class="dim">지금 겨냥하는 매장이 없어요.</span>'}${r.zero.length ? ` <span class="bad">매출을 내지 않게 되는 매장: ${names(r.zero)}</span>` : ''}</p>`;
  }
  const kinds = p.kindsAt[i], g = viewGrow()[i], md = p.mods[i], by = E.aimedBy(ix, st, i, p);
  const tags = [];
  if (p.top === i) tags.push('👑 가장 큰 매장');
  if (kinds.length > def.kinds.length) tags.push(`구름다리: 업종 ${kinds.slice(def.kinds.length).join(', ')}도 가져요`);
  if (md.noPay) tags.push('<span class="bad">매출을 내지 않아요(이용은 해요)</span>'); if (md.vip) tags.push('VIP 라운지: 이 매장을 좋아하지 않는 드워프는 지나쳐요'); if (md.night) tags.push(`야간 개장: 기본 날수에는 닫아요. 더 묵는 날에 매출 ×${md.night}`);
  if (md.booth) tags.push(`이벤트 부스: 한 드워프가 ${md.booth.every}번째 이용할 때마다 매출 ×${md.booth.mult}`); if (md.hall) tags.push(`명예의 전당: 매출 ×${md.hall}`);
  if (md.repeat) tags.push('단골 손님: 이 매장을 좋아하는 드워프는 한 번 더 이용해요'); if (md.readAll) tags.push('종합 메뉴판: 모든 스택의 합을 읽어요'); if (md.giveMult !== 1) tags.push(`대학교: 주는 스택 ×${md.giveMult}`);
  const mt = E.heads(st).filter(k => k !== i && isShop(st.board[k]) && E.nextTier(ix, id, st.board[k]) && !isLm(E.nextTier(ix, id, st.board[k])));
  if (mt.length) tags.push(`⊕ 보드의 ${josa(mt.map(k => bldName(st.board[k])).join(', '), '을', '를')} 이 매장 위에 끌어다 놓으면 합쳐져요 → ${bldName(E.nextTier(ix, id, st.board[mt[0]]))}`);
  for (const k of lmPartners(i)) tags.push(`🏛 ${josa(bldName(st.board[k]), '을', '를')} 이 매장 위에 끌어다 놓으면 랜드마크 <b>${bldName(E.nextTier(ix, id, st.board[k]))}</b>${josa(bldName(E.nextTier(ix, id, st.board[k])), '이', '가').slice(-1)} 서요 (시장의 인허가 🎟 ${c.landmark.permit}장)`);
  if (def.landmark) tags.push('🏛 랜드마크: 더 합치지 못해요. 피곤할 때만 지나쳐요. 되팔면 재료에 낸 값의 절반을 받고 인허가료는 돌아오지 않아요');
  else if (def.kindKey === 'rest') tags.push('여관은 합쳐지지 않아요. 기운을 쓰지 않아요');
  else if (def.tier >= c.maxTier && !lmPartners(i).length) tags.push(`${ROMAN[c.maxTier]}에는 더 합치지 못해요. 다른 업종의 ${ROMAN[c.maxTier]}이 보드에 있으면 랜드마크로 합칠 수 있어요`);
  return `<h3>${def.name} <small>${span} · ${tierLabel(def)}</small> ${kinds.map(k => chip(k)).join('')}</h3><p>${rich(def.text)}</p>${fits}${spLine}${spOther}${paidLine}${acts}
    <table class="calc"><tr><th>배율</th><td>(1 + 키운 배율 <span class="cmult">${fmtMult(g)}</span>)${md.num !== 1 || md.den !== 1 ? ` × <small>지원 건물과 칸</small> ${fmtX(md.num / md.den)}` : ''}${md.noPay ? ' × 0' : ''} = <b>×${fmtX(multAt(i))}</b></td></tr>
    <tr><th>요금</th><td>${def.fee}</td></tr>
    ${by.length ? `<tr><th>겨냥하는 건물</th><td>${by.map(k => bldName(st.board[k])).join(', ')}</td></tr>` : ''}</table>
    ${tags.length ? `<p class="good">${tags.join('<br>')}</p>` : ''}`;
}
function cardDetail(cd, from) {
  const st = game.state.st;
  if (cd.t === 'fitpack') { const d = game.def(cd); return `<h3>${PACK_ICON} ${d.name} <small>${from}</small></h3><p>${d.text}</p><p class="dim">사면 그 자리에서 열려요. 서로 다른 설비 ${c.cardShop.packSize}개가 보이고, 하나를 고르면 패에 들고 나머지는 사라져요. 무엇이 들었는지는 사기 전에 알 수 없어요(설비 ${data.fittings.length}가지에서 고르게).</p>`; }
  if (cd.t === 'fitting') { const f = fitDef(cd.id); return `<h3>🔧 ${f.name} <small>${from} · 설비</small></h3><p>${rich(f.text)}</p><p><b class="wh">${whereOf(f)}</b>에 달아요.${f.needs ? ` <span class="dim">${tagChip(f.needs)} 꼬리표가 있는 지원 건물이에요. 집으면 달 수 있는 건물이 빛나요.</span>` : ''}</p><p class="dim">설비 자리는 건물의 등급만큼이에요. 자리가 찼으면 덮을 설비를 골라요. 한 건물에 같은 설비는 하나예요.</p>`; }
  if (game.isLand(cd)) { const t = tileDef(cd.id); return `<h3>${SP_ICON[cd.id] || '✦'} ${t.name} <small>${from} · ${t.special ? '특수 칸' : '칸'}</small></h3><p>${rich(t.text)}</p><p class="dim">칸 사이의 틈에 끼워 넣어요(0번 칸의 앞과 건물이 걸친 칸 사이는 안 돼요). 한 번 놓으면 옮기지 못해요. 건물은 걸친 칸의 능력을 모두 얻어요.</p>`; }
  const def = bldDef(cd.id);
  if (cd.t !== 'shop') return `<h3>${def.name} <small>${from} · 지원 건물 ${def.size}칸</small> ${tagChips(def)}</h3><p>${rich(def.text)}${nowText(def)}</p>${tagNote(def)}<p class="dim">같은 지원 건물은 한 채만 지을 수 있어요. 빈 칸이 이어져 있지 않아도 돼요(사이의 건물이 밀려요).</p>`;
  const mt = mergeTargets(cd.id), line = t => { const x = shopDef(`${def.kindKey}_${t}`); return x ? `<li><b>${x.name}</b> <small>${t}칸 · 요금 ${x.fee}</small> ${rich(x.text)}</li>` : ''; };
  return `<h3>${def.name} <small>${from} · 매장 · 요금 ${def.fee}</small> ${def.kinds.map(k => chip(k)).join('')}</h3><p>${rich(def.text)}</p>
    ${mt.length ? `<p class="good">⊕ 보드의 ${mt.map(j => `${bldName(st.board[j])} → <b>${bldName(E.nextTier(ix, st.board[j], cd.id))}</b>`).join(', ')}</p>` : ''}
    ${def.kindKey === 'rest' ? '<p class="dim">여관은 합쳐지지 않아요. 기운을 쓰지 않아요.</p>' : `<p class="dim">같은 매장 위에 놓으면 합쳐져요(${ROMAN[c.maxTier]}까지). 서로 다른 업종의 ${ROMAN[c.maxTier]} 둘은 랜드마크로 합칠 수 있어요.</p><ul class="lines">${[2, 3].map(line).join('')}</ul>`}`;
}
function renderDetail() {
  const s = game.state, h = ui.hover || (ui.sel?.type === 'tile' ? { type: 'tile', i: ui.sel.i } : ui.sel?.type === 'card' ? { type: 'hand', h: ui.sel.h } : ui.sel?.type === 'reward' ? { type: 'reward', id: ui.sel.id } : null);
  let html;
  if (h?.type === 'tile' && h.i < s.st.board.length) html = detailTile(h.i);
  else if (h?.type === 'hand' && s.hand[h.h]) html = cardDetail(s.hand[h.h], '패');
  else if (h?.type === 'reward') html = cardDetail({ t: 'tile', id: h.id }, '귀빈의 보상');
  else if (h?.type === 'packfit') html = cardDetail({ t: 'fitting', id: h.id }, '설비 꾸러미');
  else if (h?.type === 'shop' && s.shop[h.i]) html = cardDetail(s.shop[h.i].card, '상점');
  else if (h?.type === 'guest' && s.guests[h.k]) { const g = ix.guests.get(s.guests[h.k]); html = `<h3>귀빈 ${g.name} <small>웨이브 ${c.guests.waves[h.k]}</small></h3><p>${g.likes.map(k => chip(k, '♥')).join('')}</p><p>버릇: ${g.text}</p>${game.sw.guestDay ? `<p class="daytxt">👑 귀빈의 날: 웨이브 ${c.guests.waves[h.k]}에는 모든 드워프가 ${DAY_TEXT[g.quirk] || g.text}.</p>` : ''}<p class="dim">귀빈은 드워프를 다 보낸 뒤에 마지막으로 돌아요. 귀빈이 낸 매출은 ${c.guests.payMult}배예요. 싫어하는 업종이 없어요.</p>`; }
  else if (h?.type === 'dwarf') {
    const d = ui.play ? (ui.play.out.dwarf.guest ? ui.play.out.dwarf : ui.play.out.offer[h.i]) : s.hand3[h.i];
    if (d) {
      const t = tastes(d);
      html = `<h3>${d.guest ? '👑' : '🧔'} ${d.name} ${traitBadge(d)}</h3><p>${d.likes.map(k => chip(k, '♥')).join('')} ${d.dislike ? chip(d.dislike, '✕') : ''}</p>
        ${d.trait ? `<p>${rich(traitOf(d.trait).text)}</p>` : d.guest ? `<p>${d.text}</p>` : ''}
        <p>보드에 좋아하는 매장 <b>${t.liked.filter(Boolean).length}곳</b>, 싫어하는 매장 <b>${t.disliked.filter(Boolean).length}곳</b></p>
        <p class="dim">좋아하는 매장을 이용하면 행복 +${c.happy.like}(취해 있으면 두 배), 싫어하는 매장이면 행복 ${c.happy.dislike}. 기본 날수를 채운 뒤로는 하루를 마칠 때 행복이 문턱(${[0, 1, 2].map(k => c.stay.first * Math.pow(c.stay.multiplier, k)).join(', ')}…) 이상이면 하루 더 묵어요. 행복은 내지 않아요.</p>`;
    }
  }
  if (!html) html = '<h3>살펴보기</h3><p class="dim">건물, 카드, 드워프, 귀빈에 마우스를 올리면 여기에 풀이가 나와요. 지원 건물을 올리거나 누르면 겨냥하는 매장이, 매장을 누르면 그 매장을 겨냥하는 지원 건물이 켜져요. 색이 다른 칸은 특수 칸이에요.</p>';
  $('detail').innerHTML = html;
}
// 이 드워프가 좋아하는 매장과 싫어하는 매장(가이드 투어를 지나기 전의 것)
function tastes(d) {
  const st = game.state.st, p = ui.info, liked = st.board.map(() => false), disliked = st.board.map(() => false);
  for (const j of p.shopTiles) {
    const like = p.kindsAt[j].some(k => d.likes.includes(k)), dis = d.dislike != null && p.kindsAt[j].includes(d.dislike);
    if (st.fit[j].includes('neon_sign')) { liked[j] = true; continue; }
    liked[j] = like && !dis; disliked[j] = dis && !like;
  }
  return { liked, disliked };
}

// 마우스가 올라간 것에 따라 보드에 표시를 한다. 칸을 다시 그리지 않는다(끌기가 끊기지 않게).
const spanOf = j => { const out = []; for (let k = 0; k < sizeAt(j); k++) out.push(j + k); return out; };
function applyHighlights() {
  const s = game.state, st = s.st, p = ui.info, h = ui.hover || (ui.sel?.type === 'tile' ? { type: 'tile', i: ui.sel.i } : null);
  const tiles = [...document.querySelectorAll('#board .tile')];
  const d = h?.type === 'dwarf' ? (ui.play ? (ui.play.out.dwarf.guest ? ui.play.out.dwarf : ui.play.out.offer[h.i]) : s.hand3[h.i]) : h?.type === 'guest' && s.guests[h.k] ? ix.guests.get(s.guests[h.k]) : ui.play ? ui.play.out.dwarf : null;
  const t = d ? tastes(d) : null;
  const cls = new Map(), add = (j, c2) => { for (const k of spanOf(j)) cls.set(k, (cls.get(k) || '') + ' ' + c2); };
  if (h?.type === 'tile' && h.i < st.board.length && st.board[h.i] !== null) {
    const i = headOf(h.i); add(i, 'hl-self');
    if (isShop(st.board[i])) { for (const k of E.aimedBy(ix, st, i, p)) add(k, 'hl-source'); }
    else { const r = E.reach(ix, st, i, p); for (const j of r.hit) add(j, 'hl-target'); for (const j of r.zero) add(j, 'hl-zero'); }
  }
  // 매장 카드나 보드의 1등급 매장을 들면 합칠 수 있는 매장이 켜진다. 설비를 들면 달 수 있는 건물이 켜진다
  const card = heldCard(), w = held(), m = mode();
  if (m === 'bld') { const id = card ? card.id : st.board[w.i]; if (isShop(id)) for (const j of E.heads(st)) if (!(w.type === 'tile' && j === w.i) && isShop(st.board[j]) && E.nextTier(ix, st.board[j], id) && (w.type === 'tile' || !isLm(E.nextTier(ix, st.board[j], id)))) add(j, 'mergeable'); }
  const fitId = m === 'fit' ? card.id : h?.type === 'packfit' ? h.id : null;   // 설비를 집거나 꾸러미의 설비에 올리면: 달 수 있는 건물은 빛나고 나머지는 어두워진다
  if (fitId) for (const j of E.heads(st)) add(j, game.simulate({ type: 'attach', tile: j, fitting: fitId, drop: st.fit[j][0] }).illegal ? 'fitno' : 'fitok');
  if (ui.sel?.type === 'tile' && st.board[ui.sel.i]) add(ui.sel.i, 'sel');
  tiles.forEach((el, i) => {
    el.classList.remove('hl-target', 'hl-self', 'hl-source', 'hl-zero', 'sel', 'like', 'dislike', 'mergeable', 'fitok', 'fitno');
    const hd = st.board[i] === null ? i : headOf(i), like = t && t.liked[hd], dis = t && t.disliked[hd];
    el.querySelector('.taste').textContent = i === hd ? (like ? '♥' : dis ? '✕' : '') : '';
    if (like) el.classList.add('like'); else if (dis) el.classList.add('dislike');
    for (const c2 of (cls.get(i) || '').split(' ')) if (c2) el.classList.add(c2);
  });
}

// ── 놓으면 무슨 일이 되는가 (미리 보기와 실제로 놓는 것이 함께 쓴다) ──
const ILLEGAL = { '빈 칸이 모자란다': '빈 칸이 모자라요.', '건물이 걸친 칸 사이': '건물이 걸친 칸 사이에는 놓을 수 없어요.', '같은 지원 건물은 한 채': '같은 지원 건물은 한 채만 지을 수 있어요.', '달 수 없는 건물': '이 건물에는 달 수 없는 설비예요.',
  '같은 설비가 이미 있다': '같은 설비가 이미 달려 있어요.', '빈 칸이다': '설비는 건물에 달아요.', '건물의 첫 칸에 단다': '설비는 건물에 달아요.', '끼워 넣을 수 없는 자리': '0번 칸의 앞에는 칸을 넣을 수 없어요.', '같은 특수 칸은 한 판에 한 번': '같은 특수 칸은 한 판에 한 번이에요.',
  '합칠 수 없다': '합칠 수 없어요.', '맞바꿀 수 없다': '맞바꿀 수 없어요.', '덮을 설비를 골라야 한다': '설비 자리가 찼어요. 놓으면 덮을 설비를 골라요.', '설비 자리가 없다': '받는 건물에 설비 자리가 없어요.', '상품권이 모자라다': '상품권이 모자라요.', '같은 건물이다': '같은 건물이에요.',
  '인허가료가 모자란다': `인허가료가 모자랍니다. ${c.landmark.permit}장이 필요합니다.`, '랜드마크의 재료는 보드의 III 둘이다': '랜드마크의 재료는 보드의 III 둘이에요.' };
const why = (r, op = null) => (op && r.illegal === '같은 건물이다' && shopDef(op.id)?.kindKey === 'rest' ? '여관은 합쳐지지 않아요.' : ILLEGAL[r.illegal] || r.illegal || '여기에는 놓을 수 없어요.');
// 설비를 달 수 없는 까닭을 한 줄로: "곱 건물에만 달려요", "매장에만 달려요", "같은 설비가 이미 있어요"
const attachWhy = (r, fitting) => (r.illegal === '달 수 없는 건물' ? `${whereOf(fitDef(fitting))}에만 달려요.` : r.illegal === '같은 설비가 이미 있다' ? '같은 설비가 이미 있어요.' : why(r));
// where: { gap } | { tile }(아무 칸. 건물의 몸통이면 첫 칸으로 본다). 돌려주는 것: { op, to } 또는 { bad: 까닭 }. to는 game에 넘길 자리다
function planFor(where) {
  const st = game.state.st, w = held(), m = mode(); if (!w || !m) return null;
  const card = heldCard(), tile = where.tile != null ? (st.board[where.tile] === null ? where.tile : headOf(where.tile)) : null;
  if (m === 'land') { if (where.gap == null) return { bad: '칸은 칸 사이의 틈(●)에 끼워 넣어요.' }; return { op: { type: 'addTile', pos: where.gap, special: card.t === 'lot' ? null : card.id }, to: { pos: where.gap } }; }
  if (m === 'fit') { if (tile == null || st.board[tile] === null) return { bad: '설비는 건물에 달아요.' }; return { op: { type: 'attach', tile, fitting: card.id }, to: { tile } }; }
  const to = where.gap != null ? { gap: where.gap } : { tile };
  const op = card ? game.opFor(card, to) : game.boardOp(w.i, to);
  return op ? { op, to } : null;
}

// ── 놓기 전의 미리 보기 ──────────────────────────────────────
function hint(el, text, cls = '') {
  const h = $('hint');
  if (!el || !text) { h.hidden = true; return; }
  const r = el.getBoundingClientRect(), a = $('app').getBoundingClientRect();
  h.textContent = text; h.className = cls; h.hidden = false;
  h.style.left = Math.max(170, Math.min(a.width - 170, r.left - a.left + r.width / 2)) + 'px'; h.style.top = r.top - a.top - 6 + 'px';
}
function clearPreview() {
  document.querySelectorAll('#board .bld').forEach(b => { b.style.transform = ''; b.classList.remove('shifting'); });
  document.querySelectorAll('#board .tile.incoming, #board .tile.over, #board .tile.willshift, #board .tile.doomed, #board .tile.pv-target, #board .tile.pv-zero, #board .tile.pv-source').forEach(t => t.classList.remove('incoming', 'over', 'willshift', 'doomed', 'pv-target', 'pv-zero', 'pv-source'));
  document.querySelectorAll('#board .gap.hot').forEach(g => g.classList.remove('hot'));
  hint(null);
}
function previewAt(where) {
  clearPreview();
  const st = game.state.st, plan = planFor(where); if (!plan) return;
  const el = where.gap != null ? document.querySelector(`#board .gap[data-gap="${where.gap}"]`) : tileEl(where.tile); if (!el) return;
  if (plan.bad) return hint(el, plan.bad);
  const op = plan.op, r = game.simulate(op);
  if (op.type === 'attach') {
    const r2 = game.simulate({ ...op, drop: st.fit[op.tile][0] });
    if (r2.illegal) return hint(el, attachWhy(r2, op.fitting), 'bad');
    el.classList.add('over');
    return game.needsDrop(op.tile, op.fitting) ? hint(el, `설비 자리가 찼어요(${st.fit[op.tile].map(f => fitDef(f).name).join(', ')}). 놓으면 덮을 설비를 골라요.`, 'warn') : hint(el, `${bldName(st.board[op.tile])}에 달기`, 'good');
  }
  if (r.illegal) return hint(el, why(r, op), 'bad');
  el.classList.add(where.gap != null ? 'hot' : 'over');
  if (op.type === 'addTile') { for (let j = op.pos; j < st.board.length; j++) tileEl(j)?.classList.add('willshift'); return hint(el, `새 칸 ${tileDef(heldCard().id).name}: ${op.pos === st.board.length ? '맨 뒤' : `${op.pos - 1}번과 ${op.pos}번의 사이`}. 놓으면 옮기지 못해요.`, 'warn'); }
  // 밀리는 건물들: 표(uid)로 예전 자리와 새 자리를 잇는다
  const newUid = op.type === 'build' || op.type === 'replace' ? st.nextUid : op.type === 'merge' ? st.uid[op.tile] : op.type === 'move' ? st.uid[op.from] : -1;
  const oldAt = u => st.uid.indexOf(u);
  r.uid.forEach((u, j) => {
    if (!u || u === newUid) return; const from = oldAt(u); if (from < 0 || from === j) return;
    for (let k = 0; k < E.sizeAt(st, from); k++) { const a = tileEl(from + k), b = tileEl(j + k); if (!a || !b) continue; const ca = centerOf(a), cb = centerOf(b), bl = a.querySelector('.bld'); if (bl) { bl.style.transform = `translate(${(cb.x - ca.x) / 2}px, ${(cb.y - ca.y) / 2}px)`; bl.classList.add('shifting'); } }
  });
  const dest = r.uid.indexOf(newUid), newId = dest >= 0 ? r.board[dest] : null;
  if (dest >= 0) for (let k = 0; k < E.sizeAt(r, dest); k++) tileEl(dest + k)?.classList.add('incoming');
  if (op.type === 'replace') tileEl(op.tile)?.classList.add('doomed');
  // 놓은 뒤에 이 건물이 겨냥하는 매장(또는 이 매장을 겨냥하는 지원 건물)
  if (dest >= 0) {
    const info2 = E.read(ix, r), mark = (j, c2) => { const u = r.uid[j], from = u === newUid ? -1 : oldAt(u); if (from >= 0) for (let k = 0; k < E.sizeAt(st, from); k++) tileEl(from + k)?.classList.add(c2); };
    if (isShop(newId)) for (const k of E.aimedBy(ix, r, dest, info2)) mark(k, 'pv-source');
    else { const rc = E.reach(ix, r, dest, info2); for (const j of rc.hit) mark(j, 'pv-target'); for (const j of rc.zero) mark(j, 'pv-zero'); }
  }
  const z = dest >= 0 ? E.sizeAt(r, dest) : 1, at = dest >= 0 ? (z > 1 ? `${dest}~${dest + z - 1}번 칸` : `${dest}번 칸`) : '';
  const text = op.type === 'build' ? `짓기 → ${at}` : op.type === 'move' ? `옮기기 → ${at}` : op.type === 'swap' ? '자리 바꾸기' : op.type === 'merge' ? (isLm(newId) ? `🏛 랜드마크 → ${bldName(newId)} (${at}) · 시장의 인허가 🎟 ${c.landmark.permit}장` : `합치기 → ${bldName(newId)} (${at})`) : `바꿔 짓기: ${josa(bldName(st.board[op.tile]), '을', '를')} ${game.sw.resale ? `되팔아요(🎟 +${game.sellValue(op.tile)}장)` : '철거해요'}.${lossText(op.tile)}`;
  hint(el, text, op.type === 'merge' ? 'good' : op.type === 'replace' ? 'warn' : '');
}
// 놓은 뒤: 밀린 건물들이 제자리로 미끄러져 들어간다
function snapshot() { const m = new Map(); document.querySelectorAll('#board .bld[data-uid]').forEach(b => { const r = b.getBoundingClientRect(); m.set(b.dataset.uid, { x: r.left, y: r.top }); }); return m; }
function playFlip(before) {
  document.querySelectorAll('#board .bld[data-uid]').forEach(b => {
    const old = before.get(b.dataset.uid), r = b.getBoundingClientRect();
    if (!old) { b.classList.add('placed'); return; }
    const dx = old.x - r.left, dy = old.y - r.top; if (Math.abs(dx) + Math.abs(dy) < 2) return;
    b.style.transition = 'none'; b.style.transform = `translate(${dx}px, ${dy}px)`;
    requestAnimationFrame(() => requestAnimationFrame(() => { b.style.transition = 'transform .28s ease'; b.style.transform = ''; setTimeout(() => { b.style.transition = ''; }, 320); }));
  });
}

// ── 창 ───────────────────────────────────────────────────────
function runInfoHTML() {
  const s = game.state, cur = w => (w === s.wave ? 'cur' : '');
  const rows = tasteKinds.map(k => {
    const likes = s.deck.filter(d => d.likes.includes(k)).length, hates = s.deck.filter(d => d.dislike === k).length;
    return `<tr><td>${chip(k)}</td><td class="barcell"><span class="mark like">♥</span><i class="b like" style="width:${likes * 13}px"></i> ${likes}</td>
      <td class="barcell"><span class="mark hate">✕</span><i class="b hate" style="width:${hates * 13}px"></i> ${hates}</td></tr>`;
  }).join('');
  return `<h3>귀빈</h3><ul class="guests">${s.guests.map((id, k) => `<li>${guestLine(ix.guests.get(id), c.guests.waves[k])}</li>`).join('')}</ul>
    <p class="dim">귀빈은 그 웨이브의 드워프를 다 보낸 뒤에 마지막으로 돌아요. 매출이 ${c.guests.payMult}배예요. 웨이브 ${c.guests.rewardWaves.join(', ')}의 판정을 통과하면 특수 칸 후보가 ${c.guests.rewardBase}장은 늘 나오고, 귀빈이 하루를 더 묵을 때마다 하나 더 나와요(${c.guests.rewardMax}장까지).</p>
    ${game.sw.guestDay ? `<p class="daybox">👑 <b>귀빈의 날에는 버릇이 그 웨이브의 모든 드워프에게 걸려요.</b> 누가 몇째 웨이브에 오는지 지금 보고 거리를 짜 두세요.<br>${s.guests.map((id, k) => { const g = ix.guests.get(id); return `웨이브 ${c.guests.waves[k]}: 모든 드워프가 ${DAY_TEXT[g.quirk] || g.text}`; }).join(' · ')}</p>` : ''}
    <table class="targets"><tr><th>웨이브</th>${data.waves.map((x, w) => `<td class="${cur(w)}">${w + 1}${c.guests.waves.includes(w + 1) ? '👑' : ''}</td>`).join('')}</tr>
      <tr><th>최소 환전액</th>${data.waves.map((_, w) => `<td class="${cur(w)}">${fmtBig(game.minOf(w))}</td>`).join('')}</tr>
      <tr><th>시장이 기부를 청한다</th>${data.waves.map((x, w) => `<td class="${cur(w)}">${game.sw.donation && c.donation.waves.includes(w + 1) ? '청한다' : ''}</td>`).join('')}</tr></table>
    <h3>덱 ${s.deck.length}마리</h3>
    <table class="deckbars"><tr><th>업종</th><th>좋아하는 드워프</th><th>싫어하는 드워프</th></tr>${rows}</table>
    <p>특성: ${data.traits.map(t => `<span class="trait" title="${t.text}">${t.name}</span> ${s.deck.filter(d => d.trait === t.id).length}`).join(' · ')}</p>
    <details><summary>카드 ${s.deck.length}장 펼쳐 보기</summary><div class="deckgrid">${s.deck.map(d =>
      `<div class="mini"><b>${d.name}</b>${traitBadge(d)}<span>${d.likes.map(k => chip(k, '♥')).join('')}</span><span>${chip(d.dislike, '✕')}</span></div>`).join('')}</div></details>`;
}
const sellOf = paid => (game.sw.resale ? Math.floor(paid * c.resale.num / c.resale.den) : 0);
// 상점의 확률: 두 줄(첫 정비, 그 뒤)
function oddsTable() {
  const cfg = c.cardShop, keys = Object.keys(KIND), cur = game.first() ? 'first' : 'rest';
  const row = (id, name, w) => `<tr class="${id === cur ? 'cur' : ''}"><th>${name}${id === cur && game.state.phase !== 'intro' ? ' (지금)' : ''}</th>${keys.map(k => `<td>${w[k] ? w[k] + '%' : ''}</td>`).join('')}</tr>`;
  return `<table class="oddst"><tr><th></th>${keys.map(k => `<th>${KIND[k]}</th>`).join('')}</tr>${row('first', '첫 정비', cfg.firstOdds)}${row('rest', '그 뒤의 모든 정비', cfg.odds)}
    <tr><th>값 (상품권)</th>${keys.map(k => `<td>${cfg.prices[k]}${game.first() ? ` → <b>${cfg.firstPrices[k]}</b>` : ''}</td>`).join('')}</tr></table>`;
}
// 가이드: 규칙을 한 장에. 표는 데이터에서 만든다
function guideHTML() {
  const t1 = data.shops.filter(x => x.tier === 1), lms = data.shops.filter(x => x.landmark);
  const stays = [0, 1, 2, 3].map(k => c.stay.first * Math.pow(c.stay.multiplier, k)).join(', ');
  const P = c.cardShop.prices;
  return `<h2>📖 가이드 <small>어느 화면에서든 위의 단추로 열 수 있어요</small></h2>
    <div class="guide">
    <h3>매장 여섯과 합치기</h3>
    <table class="gt"><tr><th>매장</th><th>업종</th><th>요금</th><th>하는 일</th><th>II · III</th></tr>${t1.map(x => { const up = [2, 3].map(t => shopDef(`${x.kindKey}_${t}`)).filter(Boolean);
      return `<tr><td><b>${x.name}</b></td><td>${x.kinds.map(k => chip(k)).join('')}</td><td>${x.fee}</td><td>${rich(x.text)}</td><td>${up.length ? up.map(u => `요금 ${u.fee} · ${rich(u.text)}`).join('<br>') : '합쳐지지 않아요'}</td></tr>`; }).join('')}</table>
    <ul><li><b>같은 매장끼리만</b> 합쳐져요. 보드의 매장에 같은 매장의 1칸 매장(패의 카드나 보드의 매장)을 합치면 등급이 하나 오르고 칸을 하나 더 차지해요. <b>${ROMAN[c.maxTier]}(${c.maxTier}칸)까지</b> 자라요.</li>
      <li>다른 매장끼리는 합쳐지지 않아요. 여관은 합쳐지지 않아요. 상점에서 여관은 다른 매장의 절반 확률로 떠요.</li>
      <li>키운 배율은 더하고 설비는 모두 가져요. 설비 자리는 등급만큼이에요. 합친 매장은 가르지 못해요. 보드에 빈 칸이 없으면 패의 카드는 합칠 수 없지만, 보드의 매장끼리는 합칠 수 있어요.</li>
      <li>스택은 드워프가 들고 다녀요. <b>주는 매장이 읽는 매장보다 앞에 있어야 해요.</b></li></ul>
    <h3>랜드마크와 인허가</h3>
    <p>보드에 지어 둔 <b>서로 다른 업종의 ${ROMAN[c.maxTier]} 둘</b>을 합치면 4칸의 <b>🏛 랜드마크</b>가 돼요. 한쪽을 다른 쪽에 끌어다 놓으면 확인 창이 뜨고, 받는 쪽(끌어다 놓인 쪽)의 자리에 서요. 3칸 둘이 4칸 하나가 되어 두 칸이 비어요. <b>시장의 인허가로 상품권 ${c.landmark.permit}장</b>을 내요. 모자라면 세우지 못해요.</p>
    <table class="gt"><tr><th>랜드마크</th><th>재료</th><th>요금</th><th>하는 일</th></tr>${lms.map(x => `<tr class="${game.state.st.board.includes(x.id) ? 'cur' : ''}"><td><b>🏛 ${x.name}</b></td><td>${x.kinds.map(k => chip(k)).join(' + ')}</td><td>${x.fee}</td><td>${rich(x.text)}</td></tr>`).join('')}</table>
    <ul><li>글에 적힌 일을 차례대로 해요. 먼저 주는 것은 주고 나서 읽어요.</li>
      <li>배부름과 취함에 닫히지 않아요. 피곤하면 지나쳐요. 기운은 한 칸을 써요. 설비 자리는 넷이에요.</li>
      <li>두 업종을 가져요. 하나를 좋아하면 좋아하는 매장이고, 하나를 좋아하고 하나를 싫어하면 어느 쪽도 아니에요.</li>
      <li>더 합치지 못해요. 되팔면 재료에 낸 값의 절반을 받고 인허가료는 돌아오지 않아요.</li></ul>
    <h3>드워프의 몸</h3>
    <table class="gt"><tr><th>무엇</th><th>생기는 곳</th><th>성질</th></tr>
      <tr><td><b>허기 ↔ 포만감</b></td><td>${chip('운동')}이 허기를 줘요. ${chip('식당')}이 허기를 포만감으로 뒤집어요(허기가 없어도 먹으면 포만감 1)</td><td>한 눈금의 양쪽이에요</td></tr>
      <tr><td><b>🍺 취기</b></td><td>${chip('술집')}</td><td><b>건물을 하나 지날 때마다 1씩 깨요</b>(빈 칸은 세지 않아요. 그 건물에서 취기가 늘었으면 깨지 않아요). ${chip('오락')}이 읽어요</td></tr>
      <tr><td><b>😊 행복</b></td><td>좋아하는 매장 +${c.happy.like}, 싫어하는 매장 ${c.happy.dislike}(0 아래로는 안 내려가요), 여관 +${c.happy.rest}</td><td>쌓여요. 하루를 마쳐도 남아요. ${chip('쇼핑')}이 읽고 모두 써요</td></tr>
      <tr><td><b>⚡ 기운</b></td><td>${ENERGY}칸으로 하루를 시작해요</td><td>매장을 이용할 때마다 한 칸을 써요</td></tr></table>
    <h3>상태 넷</h3><p><b>문턱이 없어요.</b> 스택이 1이라도 있으면 그 상태예요. 닫혔는가는 매장에 들어설 때 봐요.</p>
    <table class="gt"><tr><th>상태</th><th>언제</th><th>하는 일</th></tr>
      <tr><td>🍽 <b>허기짐</b></td><td>허기가 있다</td><td>술집에서 취기를 두 배로 받아요(빈속의 술)</td></tr>
      <tr><td>🫃 <b>배부름</b></td><td>포만감이 있다</td><td>식당을 지나쳐요(“배불러서”)</td></tr>
      <tr><td>🥴 <b>취함</b></td><td>취기가 있다</td><td>운동 매장을 지나쳐요(“취해서”). 좋아하는 매장에서 행복을 두 배로 받아요</td></tr>
      <tr><td>😩 <b>피곤함</b></td><td>기운을 다 썼다</td><td>여관 말고는 모두 지나쳐요(“피곤해서”). 랜드마크도 지나쳐요</td></tr></table>
    <h3>기운과 여관</h3>
    <ul><li>기운은 ${ENERGY}칸(●●●)이에요. 좋아하는 매장이든 아니든 이용할 때마다 한 칸이 꺼져요. 지나친 매장은 쓰지 않아요.</li>
      <li><b>여관</b>은 기운을 쓰지 않아요. 기운을 다 채우고, 취기와 포만감을 풀고(허기는 그대로), 행복 +${c.happy.rest}을 줘요.</li>
      <li>2호점과 대관람차의 이용은 기운을 쓰지 않아요. 회전교차로, 단골 손님, 역 앞으로 한 번 더 이용하면 그때마다 한 칸을 써요.</li>
      <li>맛집 인증을 단 매장은 한 칸을 더 써요. 야외 축제장을 지난 날에는 매장마다 두 칸씩 써요.</li></ul>
    <h3>행복과 하루 더 묵기</h3>
    <p>드워프가 거리를 한 번 도는 것이 <b>하루</b>예요. 기본으로 ${c.baseLaps}일을 묵어요. 기본 날수를 채운 뒤로는 <b>하루를 마칠 때 행복이 문턱 이상이면 하루 더 묵어요.</b> 행복은 내지 않아요. 문턱은 ${stays}…로 묵을 때마다 ${c.stay.multiplier}배가 돼요. 모자라면 떠나요. 취향은 매출을 바꾸지 않아요. 큰 매장도 지나갈 때 한 번만 이용해요(첫 칸에서).</p>
    <h3>언제 사라지는가</h3>
    <table class="gt"><tr><th>때</th><th>사라지는 것</th><th>남는 것</th></tr>
      <tr><td>하루를 마칠 때</td><td>허기, 포만감, 취기. 가이드 투어, 야외 축제장, 스탬프 투어의 효과</td><td>행복. 기운은 다 차요. 이벤트 부스의 횟수. 대형 전광판이 남기는 절반</td></tr>
      <tr><td>드워프가 떠날 때</td><td>그 드워프의 행복, 남아 있던 스택, 이벤트 부스의 횟수</td><td>매장의 키운 배율</td></tr>
      <tr><td>웨이브가 끝날 때</td><td>이번 웨이브의 매출(상품권으로 바뀐다). 팁 상자, 면세점, 팁 항아리의 한도</td><td>보드, 키운 배율, 설비, 패, 상품권, 특혜</td></tr>
      <tr><td>판이 끝날 때까지</td><td></td><td>위의 모두. 보드는 초기화되지 않아요</td></tr></table>
    <h3>꼬리표</h3><p>지원 건물 카드에 꼬리표가 그려져 있어요. 설비, 칸, 특혜는 <b>꼬리표로만</b> 건물을 갈라요. 꼬리표가 있으면 되고 없으면 안 돼요. 문구의 낱말로 따지지 않아요.</p>
    <table class="gt"><tr><th>꼬리표</th><th>뜻</th><th>이 꼬리표를 읽는 것</th><th>건물</th></tr>${TAG_KEYS.map(k => {
      const readers = [...data.fittings.filter(f => f.needs === k).map(f => `${f.name}(설비)`), ...data.tiles.filter(t => t.text.includes(`[${TAGS[k].name}]`)).map(t => `${t.name}(칸)`), ...data.perks.filter(q => q.text.includes(`[${TAGS[k].name}]`)).map(q => `${q.name}(특혜)`)];
      return `<tr><td>${tagChip(k)}</td><td>${TAG_MEAN[k] || ''}</td><td>${readers.join(', ') || '-'}</td><td>${data.supports.filter(x => x[k]).length}채</td></tr>`; }).join('')}</table>
    <ul><li>한 건물이 꼬리표를 둘 가질 수 있어요. 꼬리표가 하나도 없는 건물(${data.supports.filter(x => !tagsOf(x).length).length}채)에는 지원 건물용 설비를 달 수 없어요.</li>
      <li>설비를 집으면 달 수 있는 건물이 빛나고 달 수 없는 건물은 어두워져요.</li></ul>
    <h3>겨냥</h3><p>지원 건물은 칸이 아니라 차례로 매장을 겨냥해요. <b>이전 매장</b>은 앞에서 가장 가까운 매장, <b>다음 매장</b>은 뒤에서 가장 가까운 매장이에요. 사이의 지원 건물과 빈 칸은 건너뛰어요. 거리는 고리라서 맨 앞과 맨 뒤가 이어져요. 건물을 누르면 지금 겨냥하는 매장이 켜져요.</p>

    <h3>매출</h3><p class="formula">(요금 + 스택으로 붙는 더하기) × (1 + 키운 배율) × 곱들 <small>(소수점 아래는 버려요)</small></p>
    <h3>상점</h3><p>카드 ${c.cardShop.slots}장이 깔리고 낱장으로 사요. 장마다 아래 확률로 갈래를 뽑아요. <b>확률은 판 내내 같아요.</b> 첫 정비만 달라요. 큰 지원 건물도 특수 칸도 둘째 정비부터 떠요.</p>
    ${oddsTable()}
    <ul><li>다시 뽑기는 ${c.reroll.base}장에서 시작해 뽑을 때마다 +${c.reroll.step}장, 정비마다 처음 값이에요.</li>
      <li>둘째 웨이브의 정비부터 쥔 상품권 ${c.interest.per}장마다 이자 1장(${c.interest.cap}장까지)을 받아요. 패는 정비를 마칠 때 ${game.handCap}장까지 남겨요.</li></ul>
    <h3>설비 꾸러미</h3><p>설비는 낱장으로 뜨지 않고 <b>${PACK_ICON} 설비 꾸러미</b>로 떠요(🎟 ${P.fitpack}장). 사면 그 자리에서 열리고 서로 다른 설비 ${c.cardShop.packSize}개가 보여요. <b>하나를 고르면 패에 들고 나머지는 사라져요.</b> 고르지 않고 닫을 수 없어요. 설비 자리는 건물의 등급만큼이고, 자리가 찼으면 덮을 설비를 골라요.</p>
    <h3>되팔기</h3><p>${game.sw.resale ? `건물을 헐면 <b>그 건물에 낸 값의 ${c.resale.num}/${c.resale.den}(내림)</b>을 상품권으로 돌려받아요. 바꿔 짓기로 헐린 건물도 되판 것이에요. 낸 값은 건물을 따라가고, 합치면 더해요. 키운 배율과 설비는 사라지고 설비와 칸의 값은 돌려받지 못해요. 대기업 사옥이 허는 것은 되파는 것이 아니에요.` : '시험용 스위치로 되팔기가 꺼져 있어요. 건물을 헐어도 돌려받는 것이 없어요.'}</p>
    <table class="gt"><tr><th>건물</th><th>낸 값</th><th>되파는 값</th></tr>
      <tr><td>1등급 매장</td><td>${P.shop}</td><td>${sellOf(P.shop)}</td></tr><tr><td>첫 구매 할인으로 산 1등급 매장</td><td>${c.cardShop.firstPrices.shop}</td><td>${sellOf(c.cardShop.firstPrices.shop)}</td></tr>
      <tr><td>지원 건물 1칸, 2칸, 3칸</td><td>${P.support1}, ${P.support2}, ${P.support3}</td><td>${sellOf(P.support1)}, ${sellOf(P.support2)}, ${sellOf(P.support3)}</td></tr>
      <tr><td>합친 매장</td><td>들어간 카드에 낸 값을 모두 더한 것</td><td>그 절반(내림). ${P.shop}장짜리 셋이 든 ${ROMAN[c.maxTier]}은 ${sellOf(P.shop * c.maxTier)}</td></tr>
      <tr><td>랜드마크</td><td>재료 둘에 낸 값을 더한 것(인허가료 ${c.landmark.permit}장은 넣지 않아요)</td><td>그 절반(내림). ${P.shop}장짜리 여섯이면 ${sellOf(P.shop * 6)}</td></tr></table>
    <h3>귀빈의 날</h3><p>웨이브 ${c.guests.waves.join(', ')}에 귀빈이 와요. ${game.sw.guestDay ? '<b>그 웨이브에는 귀빈의 버릇이 모든 드워프에게 걸려요.</b> 드워프의 취향과 특성은 그대로예요.' : '시험용 스위치로 귀빈의 날이 꺼져 있어요. 버릇은 귀빈에게만 걸려요.'} 귀빈은 마지막에 돌고 매출이 ${c.guests.payMult}배예요. 웨이브 ${c.guests.rewardWaves.join(', ')}의 판정을 통과하면 특수 칸 후보가 하나는 늘 나오고, 귀빈이 하루를 더 묵을 때마다 하나 더 나와요(${c.guests.rewardMax}장까지).</p>
    <table class="gt"><tr><th>귀빈</th><th>좋아하는 업종</th><th>귀빈의 날에</th></tr>${data.guests.map(g => `<tr class="${game.state.guests.includes(g.id) ? 'cur' : ''}"><td><b>${g.name}</b>${game.state.guests.includes(g.id) ? ` <small>웨이브 ${c.guests.waves[game.state.guests.indexOf(g.id)]}</small>` : ''}</td><td>${g.likes.map(k => chip(k)).join('')}</td><td>모든 드워프가 ${DAY_TEXT[g.quirk] || g.text}</td></tr>`).join('')}</table>
    <h3>환전</h3><p>웨이브의 매출이 최소 환전액 이상이면 통과예요. 최소 환전액을 채우면 상품권 ${c.exchange.base}장, 두 배마다 +${c.exchange.bonusPerDoubling}장이에요.</p>
    </div><div class="mfoot"><button data-act="codex">도감 보기</button><button class="primary" data-act="close">닫기</button></div>`;
}
// 도감: 매장(여섯 매장의 I~III과 랜드마크 열 곳), 지원 건물, 설비, 칸, 특혜, 귀빈
function codexHTML() {
  const s = game.state, tabs = [['shops', '매장'], ['supports', '지원 건물'], ['fittings', '설비'], ['tiles', '칸'], ['perks', '특혜'], ['guests', '귀빈']];
  let body = '';
  if (ui.tab === 'shops') {
    const cell = x => (x ? `<td class="${s.st.board.includes(x.id) ? 'got' : ''}"><b>${x.name}</b> <small>요금 ${x.fee}</small><br>${rich(x.text)}</td>` : '<td class="dim">합쳐지지 않아요</td>');
    body = `<h3>매장 여섯 <small>같은 매장끼리 합쳐요</small></h3><table class="cx"><tr><th></th><th>I (1칸)</th><th>II (2칸)</th><th>III (3칸)</th></tr>${data.shops.filter(x => x.tier === 1).map(x => `<tr><th>${chip(x.kinds[0])}</th>${cell(x)}${[2, 3].map(t => cell(shopDef(`${x.kindKey}_${t}`))).join('')}</tr>`).join('')}</table>
      <h3>🏛 랜드마크 열 곳 <small>서로 다른 업종의 III 둘 · 4칸 · 시장의 인허가 🎟 ${c.landmark.permit}장</small></h3><div class="cxlist">${data.shops.filter(x => x.landmark).map(x => `<div class="cxitem lmitem ${s.st.board.includes(x.id) ? 'got' : ''}"><b>🏛 ${x.name}</b> <small>${x.kinds.map(k => `${ICONS[k]}${k}`).join(' + ')} · 요금 ${x.fee}</small><p>${rich(x.text)}</p></div>`).join('')}</div>`;
  } else if (ui.tab === 'supports') {
    const funcs = [...new Set(data.supports.map(x => x.func))];
    body = funcs.map(f => `<h3>${f}</h3><div class="cxlist">${data.supports.filter(x => x.func === f).map(x => `<div class="cxitem ${s.st.board.includes(x.id) ? 'got' : ''}"><b>${x.name}</b> <small>${x.size}칸 · 🎟 ${c.cardShop.prices['support' + x.size]}장</small> ${tagChips(x)}<p>${rich(x.text)}</p></div>`).join('')}</div>`).join('');
  } else if (ui.tab === 'fittings') body = `<div class="cxlist">${data.fittings.map(x => `<div class="cxitem"><b>🔧 ${x.name}</b> <small>다는 곳: <b class="wh">${whereOf(x)}</b></small><p>${rich(x.text)}</p></div>`).join('')}</div>`;
  else if (ui.tab === 'tiles') body = `<div class="cxlist">${data.tiles.map(x => `<div class="cxitem ${s.st.tiles.includes(x.id) ? 'got' : ''}"><b>${SP_ICON[x.id] || '✦'} ${x.name}</b> <small>${x.special ? '특수 칸 · 한 판에 한 번' : '보통 칸'}</small><p>${rich(x.text)}</p></div>`).join('')}</div>`;
  else if (ui.tab === 'perks') { const T = game.minOf(Math.min(s.wave, WAVES - 1));
    body = c.donation.tiers.map(t => `<h3 class="pg g${t.grade}">${PERK_GRADE[t.grade]} <small>기부 "${t.name}": 그 웨이브의 최소 환전액의 ${t.mult}배 (이번 웨이브라면 ${fmtBig(Math.round(T * t.mult))})</small></h3>
      <div class="perks">${data.perks.filter(p => p.grade === t.grade).map(p => `<div class="perkcard g${p.grade} ${s.st.perks.includes(p.id) ? 'got' : ''}"><b>${p.name}</b>${s.st.perks.includes(p.id) ? '<em>받음</em>' : ''}<p>${tagText(p.text)}</p></div>`).join('')}</div>`).join('')
      + `<p class="dim">시장은 웨이브 ${c.donation.waves.join(', ')}의 판정을 통과하면 기부를 청해요. 기부하면 그 등급의 특혜 가운데 아직 받지 않은 것 하나가 무작위로 나와요. 거절해도 벌은 없어요.</p>`; }
  else body = `<div class="cxlist">${data.guests.map(x => `<div class="cxitem ${s.guests.includes(x.id) ? 'got' : ''}"><b>👑 ${x.name}</b> ${x.likes.map(k => chip(k, '♥')).join('')}<p>${x.text}</p>${game.sw.guestDay ? `<p class="dim">귀빈의 날에: 모든 드워프가 ${DAY_TEXT[x.quirk] || x.text}</p>` : ''}</div>`).join('')}</div>`;
  return `<h2>도감 <small>이름과 문구는 데이터 파일 그대로예요. 밝게 켜진 것은 지금 보드에 있거나 이 판에 나오는 것이에요</small></h2><div class="tabs">${tabs.map(([k, n]) => `<button data-act="tab" data-tab="${k}" class="${ui.tab === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    <div class="cxbody">${body}</div><div class="mfoot"><button data-act="guide">가이드 보기</button><button class="primary" data-act="close">닫기</button></div>`;
}
// 상점의 확률 (규칙 3.1절)
function oddsHTML() {
  const cfg = c.cardShop;
  return `<h2>상점의 확률 <small>카드 ${cfg.slots}장을 장마다 아래 확률로 뽑아요. 판 내내 같고 첫 정비만 달라요</small></h2>
    ${oddsTable()}
    <ul><li><b>매장</b>: 1칸 매장 ${data.shops.filter(x => x.tier === 1).length}곳에서. 여관은 다른 매장의 ${cfg.restWeight === 0.5 ? '절반' : `${cfg.restWeight}배`} 확률이에요(${(() => { const b = data.shops.filter(x => x.tier === 1), tot = b.reduce((a, x) => a + (x.kindKey === 'rest' ? cfg.restWeight : 1), 0); return b.map(x => `${x.name} ${Math.round((x.kindKey === 'rest' ? cfg.restWeight : 1) / tot * 100)}%`).join(', '); })()}). 겹쳐 나올 수 있어요. 윗등급 매장과 랜드마크는 뜨지 않아요.</li>
      <li><b>지원 건물</b>: 그 크기에서 보드와 패와 이 상점에 없는 것 가운데 고르게. 남은 것이 없으면 설비 꾸러미가 돼요.</li>
      <li><b>설비 꾸러미</b>: 사면 서로 다른 설비 ${cfg.packSize}개가 보이고 하나를 골라요(${data.fittings.length}가지에서 고르게).</li>
      <li><b>칸</b>: 빈 부지. ${Math.round(cfg.specialShare * 100)}%는 특수 칸이에요(보드와 패와 이 상점에 없는 것).</li>
      <li>몇 장 이상을 보장하는 것은 없어요. 다시 뽑기는 지금 🎟 ${game.rerollCost()}장이에요.</li></ul>
    <div class="mfoot"><button data-act="close">닫기</button></div>`;
}
// 설비 꾸러미: 산 자리에서 열린다. 보드가 보이게 아래쪽에 뜬다. 고르지 않고 닫을 수 없다
function packHTML() {
  const pk = game.state.pack;
  return `<h2>${PACK_ICON} 설비 꾸러미 <small>하나를 고르면 패에 들고 나머지는 사라져요. 설비 위에 마우스를 올리면 달 수 있는 건물이 빛나요</small></h2>
    <div class="packrow">${pk.offer.map(id => { const f = fitDef(id); return `<div class="card fitting packcard" data-packfit="${id}"><div class="kbar"><i class="kf"></i></div><div class="cname">🔧 ${f.name}</div><div class="pwhere">다는 곳: <b class="wh">${whereOf(f)}</b></div><div class="ctext">${rich(f.text)}</div><button class="primary" data-act="packPick" data-id="${id}">이 설비 고르기</button></div>`; }).join('')}</div>`;
}
function exchangeHTML() {
  const s = game.state, e = s.end, x = e.exchange, T = x.minExchange, d = e.donation && e.donation.tier ? e.donation : null;
  const TAGS = ['필수!', '+1장 덤!', '인기!', '최고의 가치!'];
  let ladder;
  if (x.nextStepAt) {
    const k = Math.round(Math.log2(x.nextStepAt / T)) - 1, rows = [], topRow = Math.max(k + 1, 3), from = Math.max(0, topRow - 5);
    for (let j = topRow; j >= from; j--) rows.push(`<div class="step ${j === k ? 'on' : j < k ? 'done' : ''}"><span class="amt">${fmtBig(T * Math.pow(2, j))} <small>최소 환전액의 ${fmtBig(Math.pow(2, j))}배</small></span>
      <span class="get">🎟 ${x.base + j * c.exchange.bonusPerDoubling}장</span><em class="tag t${Math.min(j, 3)}">${TAGS[Math.min(j, 3)]}</em>${j === k ? '<b class="here">◀ 번 돈이 닿은 단</b>' : ''}</div>`);
    ladder = `<div class="ladder">${rows.join('')}${from > 0 ? '<div class="dim">… 아래 단은 줄였어요</div>' : ''}</div><p>다음 단(${big(x.nextStepAt)})까지 <b class="num">${big(x.nextStepAt - x.exchanged)}</b> 남았어요. 두 배마다 한 장이고 끝이 없어요.</p>`;
  } else ladder = `<div class="ladder"><div class="step on"><span class="amt">최소 환전액 ${fmtBig(T)}마다</span><span class="get">🎟 ${x.base}장</span><em class="tag t0">번 만큼!</em></div></div><p>${fmtBig(x.exchanged)} ÷ ${fmtBig(T)} × ${x.base}장 = <b class="num">${x.coupons}장</b> (소수 버림)</p>`;
  const gr = c.guests.rewardWaves.includes(s.wave + 1) && s.guestRun, next = gr && E.guestReward(ix, s.wave + 1, s.guestRun.extraLaps) ? '귀빈의 보상 받기' : '다음 정비로';
  const rwN = gr ? E.guestReward(ix, s.wave + 1, s.guestRun.extraLaps) : 0;
  return `<h2>환전 <small>${wavePlain()} · 매출은 통째로 환전되고 손에는 상품권이 남아요</small></h2>${mayor('자네, 내 덕분에 여기서 장사하는데 많이 벌었다면서?')}
    <div class="exch"><div class="exsum"><div><label>이번 웨이브의 매출</label><b>${big(e.sales)}</b></div>${d ? `<div><label>기부 (${d.name})</label><b>− ${big(d.cost)}</b></div>` : ''}
      <div><label>환전하는 돈</label><b class="num">${big(x.exchanged)}</b></div><div class="gotc"><label>받는 상품권</label><b>🎟 +${x.coupons}장</b><small>쥔 상품권 ${x.couponsAfter}장 · 다음 이자 +${game.interestNext()}장</small></div></div>
      <div>${ladder}</div></div>
    ${gr ? `<p>👑 귀빈의 날을 넘겼어요. 특수 칸 후보가 ${rwN}장 나와요 <small class="dim">(늘 ${c.guests.rewardBase}장${s.guestRun.extraLaps > 0 ? ` + 귀빈이 더 묵은 ${s.guestRun.extraLaps}일` : ''}, ${c.guests.rewardMax}장까지)</small>.</p>` : ''}
    <p class="fine">상품권은 이 게임 안에서만 쓰는 것이에요. 실제 결제는 없어요.</p>
    <div class="mfoot"><button class="primary" data-act="proceed">${next}</button></div>`;
}
function donateHTML() {
  const s = game.state, e = s.end, T = e.min, room = e.sales - T;
  const plain = E.exchange(ix, s.st, s.wave + 1, e.sales, null).coupons;
  return `<h2>기부 <small>${wavePlain()} · 분기마다 한 번</small></h2>${mayor('우리 시의 발전을 위해 성의를 좀 보이게.')}
    <p>이번 웨이브의 매출 <b class="num">${big(e.sales)}</b> − 최소 환전액 ${big(T)} = 낼 수 있는 돈 <b class="num">${big(room)}</b>. 하나만 고르거나 거절해요. 기부하지 않으면 환전은 ${tk(plain)}이에요.</p>
    <div class="tiers">${e.options.map(o => { const t = c.donation.tiers.find(x => x.id === o.id), after = o.affordable ? E.exchange(ix, s.st, s.wave + 1, e.sales, o.id).coupons : null;
      const left = data.perks.filter(p => p.grade === o.grade && !s.st.perks.includes(p.id)).length;
      return `<div class="tier g${o.grade} ${o.affordable ? '' : 'off'}"><b class="tn">${t.name}</b><div class="tc">${fmtBig(o.cost)}</div><small>최소 환전액의 ${t.mult}배</small>
        <div class="tg"><span class="q">?</span> ${PERK_GRADE[o.grade]} 한 장</div><small>아직 받지 않은 ${left}가지 가운데 하나. 무엇이 나올지는 미리 알 수 없어요.</small>
        ${o.affordable ? `<small>기부한 뒤의 환전: ${tk(after)}</small><button class="primary" data-act="donate" data-tier="${o.id}">${t.name} 내기</button>` : `<small class="bad">${fmtBig(o.cost - room)} 모자라요</small><button disabled>낼 수 없어요</button>`}</div>`; }).join('')}</div>
    <p class="dim">기부한 돈은 환전하는 돈에서 빠져요. 총매출(점수)에는 그대로 들어 있어요. 거절해도 벌은 없어요.</p>
    <div class="mfoot"><button data-act="codexPerks">특혜 도감 보기</button><button data-act="donate">거절</button></div>`;
}
function perkHTML() {
  const s = game.state, e = s.end, pk = e.perk, bigD = e.donation.grade === 3;
  const card = (id, k, pickable) => { const p = perkDef(id); return `<div class="flip" style="animation-delay:${0.25 + k * 0.3}s"><div class="perkcard big g${p.grade}" ${pickable ? `data-act="choosePerk" data-id="${id}"` : ''}><small>${PERK_GRADE[p.grade]}</small><b>${p.name}</b><p>${tagText(p.text)}</p>${pickable ? '<button class="primary">이 특혜 받기</button>' : ''}</div></div>`; };
  return `<h2>특혜 <small>${e.donation.name} ${fmtBig(e.donation.cost)}</small></h2>${mayor(bigD ? '역시 통이 크군. 자네 같은 사람을 위한 제도가 하나 있네.' : '고맙네. 자네 몫으로 하나 마련해 두었네.')}
    <div class="opened">${pk.chosen ? card(pk.chosen, 0, false) : pk.offer.map((id, k) => card(id, k, true)).join('')}</div>
    ${pk.chosen ? `${pk.cards ? `<p class="good">빈 부지 ${pk.cards}장이 패에 들어왔어요.</p>` : ''}${pk.chosen === 'far_bonus' ? '<p class="good">II 이상인 매장이 한 칸씩 줄었어요. 뒤쪽 끝의 칸이 비었어요.</p>' : ''}<div class="mfoot"><button class="primary" data-act="proceed">환전하러 가기</button></div>` : '<p class="dim">둘 가운데 하나를 골라요.</p>'}`;
}
// 되묻는 창: 합치기, 바꿔 짓기, 되팔기(철거), 덮을 설비
function askHTML() {
  const s = game.state, st = s.st, a = ui.ask;
  if (a.kind === 'drop') return `<h2>덮을 설비를 골라요 <small>${bldName(st.board[a.tile])} · 설비 자리 ${E.fitCapAt(ix, st, a.tile)}개가 찼어요</small></h2>
    <p>${josa(fitDef(s.hand[a.h].id).name, '을', '를')} 달면 고른 설비가 사라져요. 지금 달린 설비: ${st.fit[a.tile].map(f => `<b>${fitDef(f).name}</b>`).join(', ')}.</p>
    <div class="mfoot left">${st.fit[a.tile].map(f => `<button data-act="askDrop" data-f="${f}">${josa(fitDef(f).name, '을', '를')} 덮기</button>`).join('')}<button data-act="askCancel">그만두기</button></div>`;
  if (a.kind === 'merge') {
    const recv = shopDef(st.board[a.tile]), matId = a.h != null ? s.hand[a.h].id : st.board[a.from], mat = shopDef(matId), now = shopDef(E.nextTier(ix, recv.id, matId)), r = game.simulate(a.op);
    const lost = !r.illegal && r.back.length ? `<p class="good">겹치거나 자리를 넘는 설비 ${r.back.map(f => fitDef(f).name).join(', ')}은(는) 패로 돌아와요.</p>` : '';
    if (now.landmark) {   // 랜드마크: 재료 둘, 인허가료, 쥔 상품권을 보여 준다. 모자라면 세우지 못한다
      const permit = c.landmark.permit, poor = st.coupons < permit, mb = x => `<div class="mb"><small>재료</small><b>${x.name}</b><span>${x.kinds.map(k => ICONS[k] + k).join('')} · 요금 ${x.fee}</span><p>${rich(x.text)}</p></div>`;
      return `<h2>🏛 랜드마크 세우기 <small>${recv.name} + ${mat.name}</small></h2>${mayor(poor ? '인허가는 공짜가 아닐세.' : '이 거리에 랜드마크라… 인허가는 내가 내주지.', 'small')}
        <div class="mergebox lmbox">${mb(recv)}<div class="arrowbig">＋</div>${mb(mat)}<div class="arrowbig">→</div>
          <div class="mb now lmnow"><small>세워지는 랜드마크</small><b>🏛 ${now.name}</b><span>${now.kinds.map(k => ICONS[k] + k).join(' + ')} · ${E.footprint(ix, st, now.id)}칸 · 요금 ${now.fee} · 설비 자리 ${now.tier + (st.perks.includes('sign_dereg') ? 1 : 0)}</span><p>${rich(now.text)}</p></div></div>
        <p class="permit ${poor ? 'bad' : ''}"><b>시장의 인허가: 상품권 ${permit}장</b> · 지금 쥔 상품권 <b>🎟 ${st.coupons}장</b>${poor ? '' : ` → 세우면 ${st.coupons - permit}장`}</p>
        ${poor ? `<p class="bad"><b>인허가료가 모자랍니다. ${permit}장이 필요합니다.</b></p>` : ''}
        <p class="dim">${recv.name}의 자리에 서요(${a.tile}번 칸부터). 3칸 둘이 4칸 하나가 되어 두 칸이 비어요. 키운 배율은 더하고 설비는 모두 가져요. 랜드마크에는 더 합치지 못하고 가르지도 못해요. 되팔면 재료에 낸 값의 절반을 받고 인허가료는 돌아오지 않아요.</p>${lost}
        <div class="mfoot"><button data-act="askCancel">그만두기</button><button class="primary" data-act="askGo" ${poor || r.illegal ? 'disabled' : ''}>${poor ? `🎟 ${permit}장이 필요해요` : `🎟 ${permit}장 내고 세우기`}</button></div>`;
    }
    const next = shopDef(E.nextTier(ix, now.id, mat.id) || '');
    return `<h2>합치기 <small>${recv.name} + ${mat.name}${a.from != null ? '(보드)' : '(패)'}</small></h2>
      <div class="mergebox"><div class="mb"><small>지금</small><b>${recv.name}</b><span>${ROMAN[recv.tier]}등급 · 요금 ${recv.fee}</span><p>${rich(recv.text)}</p></div><div class="arrowbig">→</div>
        <div class="mb now"><small>합치면</small><b>${now.name}</b><span>${ROMAN[now.tier]}등급 · ${E.footprint(ix, st, now.id)}칸 · 요금 ${now.fee} · 설비 자리 ${now.tier + (st.perks.includes('sign_dereg') ? 1 : 0)}</span><p>${rich(now.text)}</p></div></div>
      ${next ? `<p class="dim">한 장 더 합치면 <b>${next.name}</b> <small>요금 ${next.fee}</small> ${rich(next.text)}</p>` : `<p class="dim">${ROMAN[c.maxTier]}에는 더 합치지 못해요. 서로 다른 업종의 ${ROMAN[c.maxTier]} 둘은 랜드마크로 합칠 수 있어요(인허가 🎟 ${c.landmark.permit}장).</p>`}
      <p class="dim">키운 배율은 더하고 설비는 모두 가져요. 칸을 하나 더 차지해요(옆에 빈 칸이 없으면 건물들이 밀려요). <b>합친 매장은 가르지 못해요.</b></p>${lost}
      <div class="mfoot"><button data-act="askCancel">그만두기</button><button class="primary" data-act="askGo">합치기</button></div>`;
  }
  // 바꿔 짓기와 되팔기. 이전 등록소가 있으면 설비를 옮길 수 있다
  const i = a.tile, name = bldName(st.board[i]), tr = game.canTransfer(i), others = E.heads(st).filter(j => j !== i), rs = game.sw.resale, sell = game.sellValue(i), verb = a.kind === 'replace' ? '바꿔 짓기' : rs ? '되팔기' : '철거';
  const trUI = tr ? `<div class="sw"><b>이전 등록소</b> <small>이 건물의 설비를 다른 건물 하나에 옮길 수 있어요. 받는 건물에 달 수 있는 설비여야 하고 자리가 있어야 해요.</small>
      <div class="tolist">${st.fit[i].map(f => `<label class="inl0"><input type="checkbox" data-askfit="${f}" ${a.fits.includes(f) ? 'checked' : ''}> ${fitDef(f).name}</label>`).join('')}</div>
      <p>받는 건물:</p><div class="tolist">${others.map(j => `<button class="${a.to === j ? 'on' : ''}" data-act="askTo" data-j="${j}">${bldName(st.board[j])} <small>🔧${st.fit[j].length}/${E.fitCapAt(ix, st, j)}</small></button>`).join('')}</div></div>` : '';
  return `<h2>${verb} <small>${name}${a.kind === 'replace' ? ` → ${bldName(s.hand[a.h].id)}` : ''}</small></h2>
    <p>${josa(name, '을', '를')} ${rs ? `되팔아요. <b class="num">🎟 +${sell}장</b>을 돌려받아요 <small class="dim">(낸 값 ${st.paid[i]}장${game.wreckerWorks(i) ? '' : `의 ${c.resale.num}/${c.resale.den}, 내림`})</small>.` : '철거해요.'}${lossText(i) || ' 잃는 것은 없어요.'} 카드는 돌아오지 않아요.</p>
    ${game.wreckerWorks(i) ? '<p class="good">철거 업체: 낸 값을 모두 돌려받아요(정비마다 처음 되파는 건물).</p>' : ''}${trUI}
    <div class="mfoot"><button data-act="askCancel">그만두기</button>${tr ? `<button data-act="askGo" data-move="1" ${a.to != null && a.fits.length ? '' : 'disabled'}>설비를 옮기고 ${verb}</button>` : ''}<button class="primary" data-act="askGo">${verb}${rs ? ` 🎟 +${sell}장` : ''}</button></div>`;
}
function recordHTML() {
  return `<h2>판의 기록 <small>씨앗, 스위치, 웨이브마다의 일, 정비를 마칠 때마다의 보드. 판 도중에도 볼 수 있어요</small></h2>
    <textarea id="rec-out" readonly spellcheck="false">${esc(ui.recText)}</textarea>
    <p class="dim">글 상자를 누르면 전부 선택돼요. 복사가 막힌 곳에서는 선택된 글을 직접 복사해 주세요(Ctrl+C).</p>
    <div class="mfoot"><button data-act="recCopy" class="primary">복사</button><button data-act="recFile">파일로 받기 (JSON)</button><button data-act="close">닫기</button></div>`;
}

const sel = (key, opts) => `<select data-setv="${key}">${opts.map(([v, label], k) => `<option value="${k}" ${settings[key] === v ? 'selected' : ''}>${label}${k === 0 ? ' (기본)' : ''}</option>`).join('')}</select>`;
const chk = (key, label, note) => `<label class="sw"><input type="checkbox" data-set="${key}" ${settings[key] ? 'checked' : ''}> <b>${label}</b> <small>${note}</small></label>`;

function renderModal() {
  const m = $('modal'), s = game.state;
  const auto = s.phase === 'over' ? 'over' : s.phase === 'intro' ? 'intro' : ['donate', 'perk', 'exchange'].includes(s.phase) ? s.phase : null;
  const kind = ui.modal && ui.modal !== 'intro' ? ui.modal : s.pack ? 'pack' : auto;
  if (!kind || kind === 'peek') { m.innerHTML = kind === 'peek' ? '<button class="peekback primary" data-act="close">결과 화면으로 돌아가기</button>' : ''; m.className = kind === 'peek' ? 'peek' : ''; return; }
  m.className = kind === 'pack' ? 'open dock' : 'open';
  let h = '';
  if (kind === 'intro' || kind === 'deck') {
    const intro = s.phase === 'intro';
    h = `<h2>${intro ? '판 시작' : '덱 · 귀빈'} <small>상품권 ${s.st.coupons}장 · 보드 ${s.st.board.length}칸 · 씨앗 ${s.seed}</small></h2>
      ${intro ? `${mayor('이 거리에서 장사하고 싶다고? 좋네. 다만 여기서는 내 상품권만 통하네.')}<p>거리에 건물을 짓고, 드워프가 그 거리를 돌며 매장마다 돈을 내요. 웨이브 ${WAVES}번이고 보드는 처음부터 끝까지 하나예요. 웨이브마다 <b>그 웨이브의 매출이 시장의 최소 환전액 이상</b>이면 통과이고, 모자라면 쫓겨나요. 매출은 통째로 환전돼서 손에는 상품권이 남고, 상품권으로 시장의 상점에서 카드를 낱장으로 사요. 같은 매장은 합쳐서 III까지 키우고, 서로 다른 업종의 III 둘은 랜드마크로 합쳐요. 총매출이 점수예요.</p>` : ''}
      ${runInfoHTML()}
      <div class="mfoot">${intro ? '<button data-act="settings">설정 · 시험용 스위치</button><button data-act="guide">📖 가이드</button><button data-act="codex">도감</button><button class="primary" data-act="begin">정비 시작</button>' : '<button data-act="close">닫기</button>'}</div>`;
  } else if (kind === 'guide') h = guideHTML();
  else if (kind === 'codex') h = codexHTML();
  else if (kind === 'odds') h = oddsHTML();
  else if (kind === 'pack') h = packHTML();
  else if (kind === 'ask') h = askHTML();
  else if (kind === 'record') h = recordHTML();
  else if (kind === 'donate') h = donateHTML();
  else if (kind === 'perk') h = perkHTML();
  else if (kind === 'exchange') h = exchangeHTML();
  else if (kind === 'settings') {
    h = `<h2>설정 · 시험용 스위치 <small>스위치는 판을 시작할 때만 바뀌어요. 첫 줄이 규칙 문서의 기본이에요.</small></h2>
      <div class="swgrid">${SWITCHES.map(([key, label, opts]) => `<div class="sw ${settings[key] !== DEFAULTS[key] ? 'changed' : ''}"><b>${label}</b> ${sel(key, opts)}</div>`).join('')}</div>
      <div class="sw"><button data-act="resetSwitches" class="mini-btn">스위치를 모두 기본으로</button> <small>그 밖의 모든 목록과 수는 스위치가 아니라 데이터 파일(data/yolodwarf5_data.json)을 고치면 바뀌어요.</small></div>
      <div class="sw two">${chk('autoSkip', '계속 결과만 보기', '드워프가 도는 것을 건너뛰어요.')}</div>
      <div class="sw"><b>난수 씨앗</b> <input id="seed-in" value="${s.seed}" spellcheck="false"> <button data-act="seedGo">이 씨앗으로 새 판</button> <button data-act="seedRandom">무작위 새 판</button></div>
      <div class="mfoot"><button data-act="close">닫기</button></div>`;
  } else if (kind === 'over') {
    const last = s.results[s.results.length - 1];
    const rows = s.results.map(w => `<tr class="${w.passed ? '' : 'bad'}"><td>${w.wave + 1}${c.guests.waves.includes(w.wave + 1) ? '👑' : ''}</td><td>${fmtBig(w.min)}</td><td><b>${fmtBig(w.sales)}</b></td>
      <td>${w.passed ? `${fmtX(w.sales / w.min)}배` : '모자람'}</td><td>${w.coupons != null ? `+${w.coupons}` : '-'}</td><td class="l">${w.tier ? `${w.tier} ${fmtBig(w.donated)} → ${w.perk}` : ''}</td>
      <td class="l">${w.sends.map(x => `${x.name} ${fmtBig(x.sales)}(${x.laps}일)`).join(' · ')}${w.guest ? ` · 👑${w.guest.name} ${fmtBig(w.guest.sales)}(${w.guest.laps}일)` : ''}</td></tr>`).join('');
    const endBoard = game.boardSnap().map(b => `<span class="eb ${isShop(s.st.board[b.tile]) ? 'shop' : 'support'}">${b.tile}${b.size > 1 ? `~${b.tile + b.size - 1}` : ''}. ${b.building}${b.grow ? ` +${b.grow}` : ''}${b.fittings.length ? ` 🔧${b.fittings.join(',')}` : ''}</span>`).join('');
    h = `<h2>${s.outcome === 'clear' ? `🎉 완주! 웨이브 ${WAVES}개를 모두 통과했어요` : `${wavePlain()}에서 쫓겨났어요 <small>${last ? `최소 환전액에 ${fmtBig(last.min - last.sales)} 모자랐어요.` : ''}</small>`}</h2>
      ${s.outcome === 'clear' ? '' : mayor('유감이네. 이 자리는 다른 사람에게 주겠네.')}
      <div class="records">
        <div><label>총매출 (점수)</label><b class="big">${big(s.total)}</b></div>
        <div><label>닿은 곳</label><b>${s.outcome === 'clear' ? '완주' : `${wavePlain()} / ${WAVES}`}</b></div>
        <div><label>한 번의 이용에서 올린 최고 매출</label><b>${big(s.bestPay ? s.bestPay.pay : 0)}</b></div>
        <div><label>가장 오래 묵은 날수</label><b>${s.maxLaps}일</b></div>
        <div><label>받은 특혜</label><b class="smallb">${s.st.perks.map(id => perkDef(id).name).join(', ') || '-'}</b></div></div>
      <div class="resultwrap"><table class="result"><tr><th>웨이브</th><th>최소 환전액</th><th>매출</th><th>몇 배</th><th>환전</th><th>기부와 특혜</th><th>보낸 드워프와 귀빈</th></tr>${rows}</table></div>
      <h3>끝의 보드 <small>${s.st.board.length}칸 · 이름 뒤의 +는 키운 배율</small></h3><div class="endboard">${endBoard}</div>
      <div class="mfoot"><span class="dim">씨앗 ${s.seed}</span><button data-act="record">기록 보기 · 복사</button><button data-act="peek">보드 보기</button><button data-act="sameSeed">같은 씨앗으로 다시</button><button class="primary" data-act="restart">다시 하기</button></div>`;
  }
  m.innerHTML = `<div class="sheet ${kind === 'pack' ? 'packsheet' : kind}">${h}</div>`;
}

// ── 기록 창, 알림 ────────────────────────────────────────────
function addLog(html, cls = '') {
  const el = document.createElement('div');
  el.className = 'line ' + cls; el.innerHTML = html;
  const log = $('log'); log.appendChild(el);
  while (log.childElementCount > 1500) log.firstElementChild.remove();
  log.scrollTop = log.scrollHeight;
}
function toast(text, cls = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + cls; el.textContent = text;
  const box = $('toasts');
  box.appendChild(el); setTimeout(() => el.remove(), 3000);
  while (box.childElementCount > 4) box.firstElementChild.remove();
}
const diff = (label, a, b) => (a === b ? '' : `${label} ${a}→${b}`);
const stackChanges = (a, b) => [a.h === b.h ? '' : `${gaugeText(a.h)}→${gaugeText(b.h)}`, diff(SN.tipsy, a.d, b.d), diff(SN.hype, a.y, b.y), a.tired === b.tired ? '' : `기운 ${Math.max(0, ENERGY - a.tired)}→${Math.max(0, ENERGY - b.tired)}칸`].filter(Boolean);
function changes(ev) {
  const parts = stackChanges(ev.before, ev.after);
  return (parts.join(' · ') || '변화 없음') + (ev.taste > 0 ? ' ♥' : ev.taste < 0 ? ' ✕' : '');
}
function partsText(ev) {
  const list = [...(ev.base10 !== 10 ? [`배율 ${fmtMult(ev.base10)}`] : []), ...ev.parts.map(p => `${PART[p.label] || p.label} ${fmtX(p.x)}`)];
  return list.length > 1 ? list.join(' × ') : '';
}
const unitOf = n => (!Number.isFinite(n) ? 9 : n >= 1e16 ? 4 : n >= 1e12 ? 3 : n >= 1e8 ? 2 : n >= 1e4 ? 1 : 0), UNIT = ['', '만', '억', '조', '경'];

// ── 재생: 엔진이 돌려준 기록을 차례로 보여 준다 ───────────────
const TIME = { pass: 60, move: 170, use: 430, skip: 340, grow: 200, sober: 150, lapEnd: 1200, leave: 950 };
const feverRate = () => (ui.play ? Math.min(3, 1 + 0.35 * ui.play.fever) : 1);   // 추가 바퀴를 거듭할수록 빨라진다
function wait(ms) {
  if (ui.skip) return Promise.resolve();
  return new Promise(res => { const t = setTimeout(done, ms / (ui.speed * feverRate())); function done() { clearTimeout(t); ui.wake = null; res(); } ui.wake = done; });
}
function placeToken(i, ms) {
  const el = tileEl(i), tkn = $('token');
  if (!el || !tkn) return;
  tkn.hidden = false; tkn.textContent = ui.play && ui.play.out.dwarf.guest ? '👑' : '🧔';
  tkn.style.transitionDuration = ms + 'ms';
  tkn.style.left = el.offsetLeft + el.offsetWidth / 2 + 'px';
  tkn.style.top = el.offsetTop + el.offsetHeight - 6 + 'px';
  tkn.className = (ui.play && ui.play.out.dwarf.guest ? 'guest ' : '') + (ui.play && ui.play.fever ? `fever f${Math.min(ui.play.fever, 4)}` : '');
}
function popup(i, html, cls) {
  if (ui.skip) return;
  const el = tileEl(i), fx = $('fx');
  if (!el || !fx) return;
  const p = document.createElement('div');
  p.className = 'pop ' + cls; p.innerHTML = html;
  p.style.left = Math.max(90, Math.min(fx.offsetWidth - 90, el.offsetLeft + el.offsetWidth / 2)) + 'px';
  const stack = fx.querySelectorAll(`.pop[data-at="${i}"]:not(.growpop)`).length;   // 같은 칸에 연달아 뜨면 조금씩 위로
  p.dataset.at = i;
  p.style.top = el.offsetTop + el.offsetHeight * (cls === 'growpop' ? 0.15 : 0.6) - (cls === 'growpop' ? 0 : (stack % 3) * 24) + 'px';
  const life = 1500 / Math.pow(ui.speed * feverRate(), 0.7);
  p.style.animationDuration = life + 'ms';
  fx.appendChild(p); setTimeout(() => p.remove(), life + 50);
}
function flash(i, cls) {
  if (ui.skip) return;
  for (const k of (game.state.st.board[i] ? spanOf(headOf(i)) : [i])) { const el = tileEl(k); if (!el) continue; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
}
const SKIP_TEXT = { full: '지나침 (배불러서)', drunk: '지나침 (취해서)', tired: '지나침 (피곤해서)', unliked: '지나침 (미식가: 좋아하지 않는 매장)', vip: '지나침 (VIP 라운지: 좋아하지 않는 매장)', night: '닫혀 있어요 (야간 개장: 기본 날수)', top: '지나침 (감사관: 가장 큰 매장)' };

function applyUse(ev, P) {
  const out = P.out, shop = out.info.shopAt[ev.shopTile], here = bldName(game.state.st.board[ev.tile]);
  P.st = { h: ev.after.h, d: ev.after.d, y: ev.after.y, tired: ev.after.tired }; P.total = ev.total;
  if (ev.pay > P.bestPay) P.bestPay = ev.pay;
  const before = P.waveSales;
  P.waveSales = out.waveSalesBefore + ev.total;
  const formula = formulaText(ev, SN), parts = partsText(ev);
  const tag = ev.via === 'roundabout' ? ' (회전교차로)' : ev.via === 'again' ? ' (한 번 더)' : '';
  const where = ev.via === 'branch' ? `${here}→${shop.name}` : shop.name + tag;
  const via = ev.via === 'roundabout' ? '<i class="via">↩ 회전교차로</i>' : ev.via === 'branch' ? `<i class="via">${here} → ${shop.name}</i>` : ev.via === 'again' ? '<i class="via">한 번 더</i>' : '';
  const size = Math.min(44, 16 + 4 * Math.log10(ev.pay + 1));
  const cps = (ev.coupon ? 1 : 0) + (ev.jar ? 1 : 0); if (cps) P.cps += cps;
  const tg = ev.tasteGain || 0, r0 = ev.rest;
  const satMark = (ev.delivery ? `<span class="s hate">🚫 ${SKIP_TEXT[ev.skip]} · 배달 창구로 절반</span>` : '')
    + (ev.pre ? `<span class="s pre">먼저 ${[ev.pre.hunger ? `허기 +${ev.pre.hunger}` : '', ev.pre.tipsy ? `취기 +${ev.pre.tipsy}` : ''].filter(Boolean).join(', ')}</span>` : '')
    + (ev.empty && ev.after.d > ev.before.d ? '<span class="s pre">🍽 빈속이라 취기 두 배</span>' : '')
    + (tg > 0 ? `<span class="s like">♥ 행복 +${tg}${ev.drunk0 && tg > 1 ? ' (취해서 두 배)' : ''}</span>` : tg < 0 ? `<span class="s hate">✕ 행복 ${tg}</span>` : ev.taste < 0 ? '<span class="s hate">✕ 행복은 0 아래로 내려가지 않아요</span>' : '')
    + (r0 ? `<span class="s rest">🛏 기운을 다 채워요${r0.tipsy ? ` · 취기 ${r0.tipsy} 풂` : ''}${r0.fullness ? ` · 포만감 ${r0.fullness} 풂` : ''}${ev.restGain ? ` · 행복 +${ev.restGain}` : ''}</span>` : '')
    + (ev.energyUsed > 0 ? `<span class="s en">⚡ 기운 −${ev.energyUsed}${ev.after.tired >= ENERGY ? ' · 😩 피곤함' : ''}</span>` : '')
    + (cps ? `<span class="s cp">🎟 상품권 +${cps}${ev.coupon ? ' (면세점)' : ''}${ev.jar ? ' (팁 항아리)' : ''}</span>` : '')
    + (ev.grew && ev.grew.length ? `<span class="s grow">배율 +${fmtMult(ev.grew[0].amount)}</span>` : '');
  popup(ev.tile, `${via}<b style="font-size:${size}px">+${fmtBig(ev.pay)}</b><span class="f">${formula}</span>${satMark}`, ev.pay >= 1e6 ? 'pay huge' : ev.pay >= 5000 ? 'pay big' : 'pay');
  flash(ev.tile, ev.pay >= 1e5 ? 'paid-big' : 'paid');
  if (ev.via === 'branch') flash(ev.shopTile, 'paid');
  if (ev.grew) for (const ch of ev.grew) P.grow[ch.tile] = ch.now;
  addLog(`<span class="lt">${ev.lap}일째 · ${ev.tile}번</span><b>${where}</b><span class="lf">${formula}</span><span class="lp">+${fmtBig(ev.pay)}</span>${parts ? `<span class="lx">${parts}</span>` : ''}<span class="ls">${ev.delivery ? `${SKIP_TEXT[ev.skip]}, 배달 창구` : changes(ev)}${cps ? ` · 🎟 +${cps}` : ''}</span>`);
  if (before < out.target && P.waveSales >= out.target) { toast(`🎯 최소 환전액 ${fmtBig(out.target)}을 넘었어요`, 'goal'); addLog(`🎯 이번 웨이브의 매출이 최소 환전액 ${fmtBig(out.target)}을 넘었어요`, 'mark'); }
  if (unitOf(P.waveSales) > P.unit) { P.unit = unitOf(P.waveSales); if (!ui.skip) { toast(`💥 이번 웨이브의 매출이 ${UNIT[P.unit] ? UNIT[P.unit] + ' 단위' : '셀 수 없는 수'}에 올랐어요`, 'record'); const m = $('top'); m.classList.remove('unitup'); void m.offsetWidth; m.classList.add('unitup'); } }
}
function applySkip(ev, P) {
  const shop = P.out.info.shopAt[ev.shopTile], text = SKIP_TEXT[ev.skip];
  popup(ev.tile, `<b>🚫 ${text}</b>`, 'refuse');
  flash(ev.tile, 'refused');
  addLog(`<span class="lt">${ev.lap}일째 · ${ev.tile}번</span><b>${ev.via === 'branch' ? `${bldName(game.state.st.board[ev.tile])}→${shop.name}` : shop.name}</b><span class="lr">${text}</span><span class="ls">${ev.skip === 'drunk' ? `${SN.tipsy} ${ev.before.d}` : ev.skip === 'full' ? gaugeText(ev.before.h) : ev.skip === 'tired' ? '기운 0칸' : ''}</span>`, 'refuse');
}
const NOTE = { guide: ['가이드 투어: 오늘은 싫어하는 업종이 없어요', '가이드'], festival: ['야외 축제장: 오늘은 행복을 두 배로 얻고 기운을 두 칸씩 써요', '축제'], stamp: ['스탬프 투어: 오늘이 끝날 때까지 매출 ×', '스탬프'] };
function applyPass(ev, P) {
  if (ev.type === 'sober') {   // 취기는 건물을 하나 지날 때마다 1씩 깬다
    P.st = { ...P.st, d: ev.d };
    popup(ev.tile, `<b>🍺 취기 −1</b> <small>→ ${ev.d}</small>`, 'soberpop');
    addLog(`<span class="lt">${ev.lap}일째 · ${ev.tile}번</span><b>${bldName(game.state.st.board[ev.tile])}</b><span class="ls">지나면서 취기가 깨요: ${SN.tipsy} ${ev.d + 1}→${ev.d}</span>`, 'passl sober');
    return 'quick';
  }
  if (ev.type === 'note') {
    const nm = bldName(game.state.st.board[ev.tile]);
    if (!ev.on) { popup(ev.tile, '<b>업종 넷을 아직 이용하지 않았어요</b>', 'refuse'); addLog(`<span class="lt">${ev.lap}일째 · ${ev.tile}번</span><b>${nm}</b><span class="ls">서로 다른 업종 넷을 이용하지 않아서 일하지 않았어요</span>`, 'passl'); return true; }
    const text = NOTE[ev.what][0] + (ev.what === 'stamp' ? ix.supports.get('stamp_tour').effect.mult : '');
    P.flags.push(NOTE[ev.what][1]); popup(ev.tile, `<b>${text}</b>`, 'passpop'); flash(ev.tile, 'fired'); addLog(`<span class="lt">${ev.lap}일째 · ${ev.tile}번</span><b>${nm}</b><span class="ls">${text}</span>`, 'passl'); return true;
  }
  const ch = stackChanges(ev.before, ev.after);
  P.st = { h: ev.after.h, d: ev.after.d, y: ev.after.y, tired: ev.after.tired };
  if (!ch.length) return false;
  popup(ev.tile, `<b>${ch.join('<br>')}</b>`, 'passpop');
  flash(ev.tile, 'paid');
  addLog(`<span class="lt">${ev.lap}일째 · ${ev.tile}번</span><b>${bldName(game.state.st.board[ev.tile])}</b><span class="ls">${ch.join(' · ')}</span>`, 'passl');
  return true;
}
function applyGrow(ev, P) {
  const st = game.state.st;
  flash(ev.tile, 'fired');
  for (const ch of ev.changes) {
    P.grow[ch.tile] = ch.now;
    const el = tileEl(ch.tile);
    if (el && !ui.skip) { const ts = el.querySelector('.tstats'); if (ts) ts.innerHTML = tileStats(ch.tile); }
    popup(ch.tile, `<b>배율 +${fmtMult(ch.amount)}</b>`, 'growpop');
    flash(ch.tile, 'grew');
  }
  addLog(`<span class="lt">${ev.lap}일째 · ${ev.tile}번</span><b>${bldName(st.board[ev.tile])}</b><span class="ls grow">${ev.states ? `상태 ${ev.states}개 · ` : ''}${ev.changes.map(ch => `${bldName(st.board[ch.tile])} 배율 +${fmtMult(ch.amount)} → 키운 배율 ${fmtMult(ch.now)}`).join(' · ')}</span>`, 'growl');
}
const stackList = st => [st.h ? gaugeText(st.h) : '', st.d ? `${SN.tipsy} ${st.d}` : ''].filter(Boolean).join(', ');
function applyLapEnd(ev, P) {
  const had = stackList(ev.stacksBefore), kept = ev.result !== 'leave' && ev.carried ? stackList(ev.next) : '';
  const cleared = (had ? `<span class="gone">사라지는 것: ${had}</span>` : '사라지는 것 없음') + (kept ? ` · <span class="kept">내일 갖고 시작: ${kept}</span>` : '') + (ev.result !== 'leave' ? ' · 기운이 다 차요' : '');
  let line, cls;
  if (ev.result === 'base') { line = `기본 날수라 계속 묵어요 (행복 ${ev.happy}. 행복은 남아요)`; cls = 'base'; }
  else if (ev.result === 'extra') { line = `행복 ${ev.happy} ≥ 문턱 ${ev.need} → <b>🔥 하루 더 묵습니다!</b> (행복은 내지 않아요. 다음 문턱 ${ev.cost})`; cls = 'extra'; }
  else if (ev.capped) { line = `가장 긴 날수(${c.maxLaps}일)를 채워 떠나요`; cls = 'leave'; }
  else { line = `행복 ${ev.happy}, 문턱 ${ev.need} → 떠나요`; cls = 'leave'; }
  P.cost = ev.cost; P.flags = [];
  P.banner = { cls, html: `${ev.lap}일째 끝 · ${cleared}<br>${line}` };
  addLog(`<span class="lt">${ev.lap}일째 끝</span><span class="ls">${cleared.replace(/<[^>]+>/g, '')} · ${line.replace(/<[^>]+>/g, '')}</span>`, 'lap ' + cls);
  if (ev.result === 'extra' && !ui.skip) { const b = $('board'); b.classList.remove('burst'); void b.offsetWidth; b.classList.add('burst'); }
}
async function playRun(out) {
  const s = game.state, d = out.dwarf, N = out.info.N;
  const P = ui.play = { out, lap: 1, fever: 0, tile: 0, st: { h: 0, d: 0, y: 0, tired: 0 }, cost: c.stay.first, total: 0, bestPay: 0, grow: [...out.growBefore], waveSales: out.waveSalesBefore, banner: null, flags: [], cps: 0, unit: unitOf(out.waveSalesBefore) };
  Object.assign(ui, { playing: true, skip: settings.autoSkip, sel: null, hover: null });
  clearPreview();
  if (d.guest) { toast(`귀빈 ${josa(d.name, '이', '가')} 왔어요.`, 'record'); addLog(`👑 ${wavePlain(out.wave)} · 귀빈 <b>${d.name}</b> (♥ ${d.likes.join(', ')}) · ${d.text} · 매출 ×${c.guests.payMult}`, 'head'); }
  else addLog(`▶ ${wavePlain(out.wave)} · 보내기 ${out.sendIndex + 1}/${out.sends} · <b>${d.name}</b> (♥ ${d.likes.join(', ')} / ✕ ${d.dislike}${d.trait ? ` / ${traitOf(d.trait).name}` : ''})`, 'head');
  render();
  const evs = out.events;
  let k = 0;
  const show = async e => {
    const shown = e.type === 'use' ? (applyUse(e, P), true) : e.type === 'skip' ? (applySkip(e, P), true) : e.type === 'grow' ? (applyGrow(e, P), true) : applyPass(e, P);
    if (!ui.skip && shown === 'quick') { renderHud(); await wait(TIME.sober); }
    else if (!ui.skip && shown) { renderHud(); renderCenter(); renderTop(); await wait(e.type === 'use' ? TIME.use : e.type === 'grow' ? TIME.grow : TIME.skip); }
  };
  while (k < evs.length) {
    const ev = evs[k];
    if (ev.type === 'lapStart') {
      k++;
      Object.assign(P, { lap: ev.lap, cost: ev.cost, st: { h: ev.stacks.h, d: ev.stacks.d, y: ev.stacks.y, tired: ev.stacks.tired } });
      if (ev.extraNo !== P.fever) { P.fever = ev.extraNo; if (!ui.skip) $('board').className = sizeClass(N) + (P.fever ? ` fever f${Math.min(P.fever, 4)}` : ''); }
      if (ev.lap > 1 && !ui.skip) await wait(TIME.pass);
      if (ev.lap > 1) P.banner = P.banner && P.banner.cls === 'extra' ? P.banner : null;
      for (let si = 0; si < ev.path.length; si++) {
        const stepAt = ev.path[si], here = [];
        while (k < evs.length && evs[k].type !== 'lapEnd' && evs[k].type !== 'lapStart' && evs[k].step === si) here.push(evs[k++]);
        const turning = !stepAt.back && ev.path[si + 1] && ev.path[si + 1].back;
        P.tile = stepAt.tile;
        if (!ui.skip) {
          const busy = here.length || turning || stepAt.back;
          placeToken(stepAt.tile, (busy ? TIME.move : TIME.pass) / (ui.speed * feverRate()));
          if (here.length || si === 0) { renderHud(); renderCenter(); }
          await wait(busy ? TIME.move : TIME.pass);
          if (turning) { popup(stepAt.tile, '<b>↩ 이전 건물로 돌아가요</b>', 'passpop'); flash(stepAt.tile, 'fired'); await wait(TIME.skip); }
        }
        for (const e of here) await show(e);
      }
    } else if (ev.type === 'lapEnd') {
      k++;
      applyLapEnd(ev, P);
      if (!ui.skip) { renderHud(); renderCenter(); renderTop(); await wait(ev.result === 'leave' ? TIME.leave : TIME.lapEnd); }
    } else { k++; await show(ev); }
  }
  addLog(`■ ${d.guest ? '귀빈 ' : ''}${d.name} · ${out.laps}일을 묵음(더 묵은 날 ${out.extraLaps}) · 하루마다의 행복 ${out.happyByDay.join(', ')} · 매출 <b>+${fmtBig(out.sales)}</b> · 이번 웨이브 ${fmtBig(out.waveSalesBefore + out.sales)} / ${fmtBig(out.target)}`, 'tail');
  if (!Number.isFinite(out.sales)) { toast('매출이 셀 수 없는 수가 됐어요. 기록에 남겼어요.', 'record'); addLog('⚠ 매출이 유한하지 않은 수(셀 수 없음)가 됐어요', 'mark'); }
  if (ui.skip) toast(`${d.guest ? '귀빈 ' : ''}${d.name}: +${fmtBig(out.sales)} (${out.laps}일)`, 'sum');
  if (ui.skip && out.waveSalesBefore < out.target && out.waveSalesBefore + out.sales >= out.target) toast(`🎯 최소 환전액 ${fmtBig(out.target)}을 넘었어요`, 'goal');
  Object.assign(ui, { playing: false, play: null, skip: false });
  if (s.phase === 'guest') return playRun(game.runGuest());
  if (s.phase === 'judge') {
    const j = s.end;
    addLog(`${j.passed ? '✅' : '■'} ${wavePlain()} 판정: 매출 ${fmtBig(j.sales)} / 최소 환전액 ${fmtBig(j.min)} → ${j.passed ? `통과! ${fmtX(j.ratio)}배` : `${fmtBig(j.min - j.sales)} 모자라서 쫓겨났어요.`}`, 'mark');
    for (const e of j.events) { const text = judgeEventText(e); toast(text, 'sum'); addLog(`🏗 ${text}`, 'mark'); }
  }
  render();
}

// ── 조작 ────────────────────────────────────────────────────
let armed = null;
function twice(key, msg) {
  if (armed && armed.key === key && Date.now() - armed.t < 5000) { armed = null; return true; }
  armed = { key, t: Date.now() }; toast(msg);
  return false;
}
const enterPrepLog = () => { const s = game.state, l = s.log[s.wave]; ui.say = null; addLog(`— ${wavePlain()}의 정비 · ${game.first() ? '첫 정비 · ' : ''}상품권 ${s.st.coupons}장${l.interest ? ` (이자 +${l.interest}장)` : ''} · 최소 환전액 ${fmtBig(game.minOf(s.wave))}`, 'mark'); if (l.interest) toast(`이자: 상품권 ${l.couponsBeforeInterest}장 → 이자 ${l.interest}장`, 'coin'); };
const afterBack = r => { if (r.back && r.back.length) { const t = `설비 ${r.back.map(f => fitDef(f).name).join(', ')}이(가) 패로 돌아왔어요.`; toast(t, 'coin'); addLog(t, 'prepl'); } };
function finish(before) { ui.sel = null; ui.drag = null; ui.ask = null; if (ui.modal === 'ask') ui.modal = null; clearPreview(); render(before); }
function openAsk(a) { ui.ask = a; ui.modal = 'ask'; ui.sel = null; ui.drag = null; clearPreview(); render(); }
// 실제로 한다. src: { h }(패의 카드) | { from }(보드의 건물)
function doOp(src, to, extra, before = snapshot()) {
  const cp = game.state.st.coupons, wr = src.h != null && to.tile != null && game.state.st.board[to.tile] && game.opFor(game.state.hand[src.h], to)?.type === 'replace' && game.wreckerWorks(to.tile);
  const r = src.h != null ? game.playCard(src.h, to, extra) : game.boardPlay(src.from, to);
  if (r.illegal) toast(src.h != null && game.state.hand[src.h]?.t === 'fitting' ? attachWhy(r, game.state.hand[src.h].id) : why(r)); else { addLog(r.text + (wr ? ' · 철거 업체: 낸 값을 모두' : ''), 'prepl'); if (game.state.st.coupons > cp) toast(`🎟 +${game.state.st.coupons - cp}장 (되팔기)`, 'coin'); afterBack(r); }
  finish(before);
}
// 들고 있는 것을 칸이나 틈에 놓는다
function place(where) {
  const s = game.state, st = s.st, w = held(), plan = planFor(where); if (!w || !plan) return finish(null);
  const before = snapshot();
  if (plan.bad) { toast(plan.bad); return finish(before); }
  const op = plan.op;
  if (w.type === 'reward') { const r = game.chooseReward(w.id, op.pos); if (r.illegal) toast(why(r)); else { addLog(`👑 특수 칸 ${josa(tileDef(w.id).name, '을', '를')} ${op.pos}번 칸 자리에 끼워 넣었어요`, 'mark'); enterPrepLog(); } return finish(before); }
  const src = w.type === 'card' ? { h: w.h } : { from: w.i };
  if (op.type === 'attach') {
    const r2 = game.simulate({ ...op, drop: st.fit[op.tile][0] });
    if (r2.illegal) { toast(attachWhy(r2, op.fitting)); return finish(before); }
    if (game.needsDrop(op.tile, op.fitting)) return openAsk({ kind: 'drop', h: w.h, tile: op.tile });   // 자리가 찼으면 늘 묻는다
    return doOp(src, plan.to, {}, before);
  }
  const sim = game.simulate(op);
  if (sim.illegal === '인허가료가 모자란다') return openAsk({ kind: 'merge', ...src, tile: op.tile, op });
  if (sim.illegal) { toast(why(sim, op)); return finish(before); }
  if (op.type === 'merge') return openAsk({ kind: 'merge', ...src, tile: op.tile, op });
  if (op.type === 'replace') return openAsk({ kind: 'replace', h: w.h, tile: op.tile, to: null, fits: [] });
  return doOp(src, plan.to, {}, before);
}
let saver = null; // 링크(아티팩트) 안에서만 생기는 저장 통로. 없으면 브라우저 기본 방식으로 받는다.
try { if (window.claude && window.claude.use) window.claude.use('downloads').then(d => { saver = d; }).catch(() => {}); } catch { /* 없어도 된다 */ }
function selectRec() { const t = $('rec-out'); if (t) { t.focus(); t.select(); } }
function download(name, text) {
  if (saver) {
    saver.save({ filename: name, data: text }).then(() => toast('파일로 받았어요: ' + name, 'coin'))
      .catch(e => { if (e && e.code === 'declined') return; toast('이곳에서는 파일로 받을 수 없어요. 글 상자의 글을 복사해 주세요.'); selectRec(); });
    return;
  }
  try { const url = URL.createObjectURL(new Blob([text], { type: 'application/json' })), a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000); toast('파일로 받았어요: ' + name, 'coin'); }
  catch { toast('이곳에서는 파일로 받을 수 없어요. 글 상자의 글을 복사해 주세요.'); selectRec(); }
}

function act(name, el) {
  const s = game.state;
  switch (name) {
    case 'begin': game.begin(); ui.modal = null; addLog(`— 판 시작 · 상품권 ${s.st.coupons}장 · 귀빈 ${s.guests.map((id, k) => `웨이브 ${c.guests.waves[k]} ${ix.guests.get(id).name}`).join(', ')}`, 'mark'); enterPrepLog(); break;
    case 'close': if (s.phase === 'intro' && ui.modal === 'settings') return newGame(s.seed);
      ui.modal = s.phase === 'intro' ? 'intro' : null; break;
    case 'deck': ui.modal = s.phase === 'intro' ? 'intro' : 'deck'; break;
    case 'guide': ui.modal = 'guide'; break;
    case 'codex': ui.modal = 'codex'; break;
    case 'codexPerks': ui.tab = 'perks'; ui.modal = 'codex'; break;
    case 'tab': ui.tab = el.dataset.tab; break;
    case 'odds': ui.modal = 'odds'; break;
    case 'settings': ui.modal = 'settings'; break;
    case 'peek': ui.modal = 'peek'; break;
    case 'record': ui.recText = JSON.stringify(game.record(), null, 1); ui.modal = 'record'; break;
    case 'recCopy': { const text = ui.recText;
      const ok = () => toast('기록을 복사했어요.', 'coin');
      const no = () => { const t = $('rec-out'); if (t) { t.focus(); t.select(); } let done = false; try { done = document.execCommand('copy'); } catch { /* 막힌 곳 */ } toast(done ? '기록을 복사했어요.' : '복사가 막혀 있어요. 선택된 글을 직접 복사해 주세요(Ctrl+C).', done ? 'coin' : ''); };
      try { navigator.clipboard.writeText(text).then(ok, no); } catch { no(); }
      return; }
    case 'recFile': download(`yolodwarf52_${s.seed}.json`, ui.recText); return;
    case 'restart': if (s.phase === 'over' || s.phase === 'intro' || twice('restart', '한 번 더 누르면 지금 판을 버리고 새 판을 시작해요')) return newGame();
      return;
    case 'sameSeed': return newGame(s.seed);
    case 'seedGo': { const v = $('seed-in').value.trim(); if (v) return newGame(v); return; }
    case 'seedRandom': return newGame();
    case 'resetSwitches': for (const [key] of SWITCHES) settings[key] = DEFAULTS[key]; store.set('settings', settings); break;
    case 'buy': { const i = +el.dataset.i, r = game.buy(i);
      if (r.illegal) { if (r.illegal === '상품권이 모자라다') { ui.say = '외상은 없네.'; toast(`상품권이 모자라요. ${game.priceOf(i)}장이 있어야 해요.`); } break; }
      ui.say = null; ui.sel = null; addLog(`샀어요: ${game.cardName(r.card)} · 🎟 −${r.price}장 (남은 상품권 ${s.st.coupons}장)${r.pack ? ` · 꾸러미: ${r.pack.offer.map(f => fitDef(f).name).join(', ')}` : ''}`, 'prepl'); break; }
    case 'packPick': { const id = el.dataset.id, r = game.choosePack(id); if (r.illegal) break;
      ui.hover = null; addLog(`꾸러미에서 골랐어요: ${fitDef(id).name}`, 'prepl'); break; }
    case 'reroll': { const r = game.reroll();
      if (r.illegal) { ui.say = '외상은 없네.'; toast(`상품권이 모자라요. 다시 뽑기는 지금 ${game.rerollCost()}장이에요.`); break; }
      ui.say = null; ui.sel = null; addLog(`다시 뽑기 · 🎟 −${r.price}장 (남은 상품권 ${s.st.coupons}장) · ${s.shop.filter(x => !x.extra).map(x => game.cardName(x.card)).join(', ')}${s.shop.some(x => x.extra) ? ` · 남겨 둔 카드는 그대로: ${s.shop.filter(x => x.extra).map(x => game.cardName(x.card)).join(', ')}` : ''}`, 'prepl'); break; }
    case 'pin': if (game.pin(+el.dataset.i)) toast(s.pin != null ? '이 카드를 다음 정비까지 남겨 둬요. 다시 뽑아도 남아요.' : '남겨 두기를 풀었어요.'); break;
    case 'bin': { const w = ui.sel; if (!w) { toast(`버릴 카드나 ${game.sw.resale ? '되팔' : '철거할'} 건물을 먼저 골라 주세요.`); break; }
      if (w.type === 'card') { const nm = game.cardName(s.hand[w.h]); if (game.discard(w.h)) addLog(`버리기: ${nm}`, 'prepl'); ui.sel = null; break; }
      if (w.type === 'tile' && game.canMove()) return openAsk({ kind: 'demolish', tile: w.i, to: null, fits: [] });
      break; }
    case 'demolish': return openAsk({ kind: 'demolish', tile: +el.dataset.tile, to: null, fits: [] });
    case 'askTo': ui.ask.to = +el.dataset.j; break;
    case 'askCancel': ui.ask = null; ui.modal = null; break;
    case 'askDrop': { const a = ui.ask; return doOp({ h: a.h }, { tile: a.tile }, { drop: el.dataset.f }); }
    case 'askGo': { const a = ui.ask, before = snapshot();
      if (a.kind === 'merge') return doOp(a.h != null ? { h: a.h } : { from: a.from }, { tile: a.tile }, {}, before);
      const tr = el.dataset.move === '1' ? { to: a.to, fittings: a.fits } : null;
      if (tr && game.simulate({ type: 'demolish', tile: a.tile, transfer: tr }).illegal) { toast(why(game.simulate({ type: 'demolish', tile: a.tile, transfer: tr }))); return; }
      if (a.kind === 'replace') return doOp({ h: a.h }, { tile: a.tile }, tr ? { transfer: tr } : {}, before);
      const wr = game.wreckerWorks(a.tile), r = game.demolish(a.tile, tr);
      if (r.illegal) { toast(why(r)); break; }
      addLog(`${r.text}${wr ? ' · 철거 업체: 낸 값을 모두' : ''}${tr ? ` · 이전 등록소: 설비 ${tr.fittings.map(f => fitDef(f).name).join(', ')}을(를) 옮김` : ''}`, 'prepl');
      if (r.sell) toast(`🎟 +${r.sell}장 (되팔기)`, 'coin');
      return finish(before); }
    case 'startWave': { const block = game.blockStart(); if (block) { toast(block); return; }
      ui.sel = null; game.startWave(); addLog(`— ${wavePlain()} 시작 · 최소 환전액 ${fmtBig(game.minOf(s.wave))} · 보낼 횟수 ${game.sendsNow()}${s.carry ? ` · 남겨 둔 카드: ${game.cardName(s.carry)}` : ''}`, 'mark');
      { const g = game.guestDay(); if (g) { ui.say = DAY_SAY; addLog(`👑 귀빈의 날(${g.name}) · 시장: “${DAY_SAY}” · ${dayLine(g)}`, 'mark'); toast(`👑 귀빈의 날: ${dayLine(g)}`, 'record'); } }
      break; }
    case 'send': { const out = game.send(+el.dataset.i); if (out) playRun(out); return; }
    case 'speed': ui.speed = +el.dataset.x; store.set('speed', ui.speed); renderTray(); return;
    case 'skip': ui.skip = true; ui.wake?.(); return;
    case 'donate': { const tier = el.dataset.tier || null; if (!game.donate(tier)) break;
      if (tier) addLog(`🎩 기부: ${s.end.donation.name} ${fmtBig(s.end.donation.cost)}${s.end.perk.chosen ? ` → 특혜 ${perkDef(s.end.perk.chosen).name}` : ''}`, 'mark'); else { addLog('🎩 기부를 거절했어요. “그런가. 기억해 두지.”', 'mark'); toast('시장: “그런가. 기억해 두지.”'); logExchange(); }
      break; }
    case 'choosePerk': if (game.choosePerk(el.dataset.id)) addLog(`🎩 특혜 ${perkDef(el.dataset.id).name}을(를) 받았어요`, 'mark'); break;
    case 'proceed': { const from = s.phase; game.proceed(); ui.sel = null; ui.modal = null;
      if (s.phase === 'exchange' && from !== 'exchange') logExchange();
      else if (s.phase === 'prep') enterPrepLog();
      else if (s.phase === 'reward') addLog(`👑 귀빈의 보상: 특수 칸 후보 ${s.end.reward.offer.map(id => tileDef(id).name).join(', ')}`, 'mark');
      break; }
    case 'logsize': ui.logBig = !ui.logBig; break;
  }
  clearPreview();
  render();
}
function logExchange() { const s = game.state, x = s.end.exchange; addLog(`🎟 환전: ${fmtBig(x.exchanged)} → 상품권 +${x.coupons}장 (쥔 상품권 ${s.st.coupons}장)`, 'mark'); }

const root = $('app');
root.addEventListener('click', e => {
  const gap = e.target.closest('.gap');
  if (gap && !ui.playing && held()) return place({ gap: +gap.dataset.gap });
  if (e.target.id === 'rec-out') { e.target.select(); return; }
  const bn = e.target.closest('.bn'); if (bn && !e.target.closest('button')) toast(`전체 수: ${bn.dataset.full}`);
  const actEl = e.target.closest('[data-act]');
  if (actEl) { if (!actEl.disabled) act(actEl.dataset.act, actEl); return; }
  if (e.target.id === 'modal' && ui.modal && !['ask', 'intro', 'peek', 'pack'].includes(ui.modal)) { act('close'); return; }
  if (e.target.closest('#modal') || e.target.closest('input, select, label, textarea')) return;
  if (ui.playing) return;
  const s = game.state;
  const card = e.target.closest('[data-hand]');
  if (card && s.phase === 'prep') { const h = +card.dataset.hand; ui.sel = ui.sel?.type === 'card' && ui.sel.h === h ? null : { type: 'card', h }; clearPreview(); return render(); }
  const rw = e.target.closest('[data-reward]');
  if (rw && s.phase === 'reward') { const id = rw.dataset.reward; ui.sel = ui.sel?.type === 'reward' && ui.sel.id === id ? null : { type: 'reward', id }; clearPreview(); return render(); }
  const tile = e.target.closest('[data-tile]');
  if (tile && (game.canMove() || s.phase === 'reward')) {
    const t = +tile.dataset.tile, hd = s.st.board[t] === null ? null : headOf(t);
    if (ui.sel?.type === 'card' || ui.sel?.type === 'reward') return place({ tile: t });
    if (!game.canMove()) return;
    if (ui.sel?.type === 'tile') { if (ui.sel.i === hd) { ui.sel = null; clearPreview(); return render(); } return place({ tile: t }); }
    if (hd != null) { ui.sel = { type: 'tile', i: hd }; render(); }
    return;
  }
  if (e.target.closest('#detail')) return;
  if (ui.sel) { ui.sel = null; clearPreview(); render(); }
});
root.addEventListener('change', e => {
  const ds = e.target.dataset || {};
  if (ds.askfit) { const a = ui.ask; a.fits = e.target.checked ? [...a.fits, ds.askfit] : a.fits.filter(f => f !== ds.askfit); return render(); }
  if (ds.set) settings[ds.set] = e.target.checked;
  else if (ds.setv) settings[ds.setv] = SWITCHES.find(x => x[0] === ds.setv)[2][+e.target.value][0];
  else return;
  store.set('settings', settings);
  if (ds.set === 'autoSkip' && ui.playing && settings.autoSkip) { ui.skip = true; ui.wake?.(); return; }
  if (ui.playing) return;
  const sheet = document.querySelector('#modal .sheet'), top = sheet ? sheet.scrollTop : 0;
  render();
  const again = document.querySelector('#modal .sheet'); if (again) again.scrollTop = top;
});
root.addEventListener('keydown', e => { if (e.target.id === 'seed-in' && e.key === 'Enter') act('seedGo'); });

function hoverOf(target) {
  const g = target.closest?.('.gap'); if (g) return { type: 'gap', g: +g.dataset.gap };
  const t = target.closest?.('[data-tile]'); if (t) return { type: 'tile', i: +t.dataset.tile };
  const hd = target.closest?.('[data-hand]'); if (hd) return { type: 'hand', h: +hd.dataset.hand };
  const sc = target.closest?.('[data-shop]'); if (sc) return { type: 'shop', i: +sc.dataset.shop };
  const rw = target.closest?.('[data-reward]'); if (rw) return { type: 'reward', id: rw.dataset.reward };
  const d = target.closest?.('[data-dwarf]'); if (d) return { type: 'dwarf', i: +d.dataset.dwarf };
  const gu = target.closest?.('[data-guest]'); if (gu) return { type: 'guest', k: +gu.dataset.guest };
  return null;
}
function over(h) {
  if (JSON.stringify(h) === JSON.stringify(ui.over)) return;
  ui.over = h;
  if (!mode()) return;
  if (h?.type === 'gap') previewAt({ gap: h.g }); else if (h?.type === 'tile') previewAt({ tile: h.i }); else clearPreview();
}
root.addEventListener('mouseover', e => {
  const pf = e.target.closest?.('[data-packfit]');   // 꾸러미의 설비에 올리면 달 수 있는 건물이 빛난다
  if (pf) { if (ui.hover?.type !== 'packfit' || ui.hover.id !== pf.dataset.packfit) { ui.hover = { type: 'packfit', id: pf.dataset.packfit }; renderDetail(); applyHighlights(); } return; }
  if (ui.hover?.type === 'packfit') { ui.hover = null; renderDetail(); applyHighlights(); }
  if (e.target.closest?.('#detail') || e.target.closest?.('#modal')) return;
  const h = hoverOf(e.target);
  if (ui.drag) return;
  over(h);
  if (h?.type === 'gap' || JSON.stringify(h) === JSON.stringify(ui.hover)) return;
  ui.hover = h; renderDetail(); applyHighlights();
});
root.addEventListener('mouseleave', () => { ui.hover = null; ui.over = null; if (!ui.drag) clearPreview(); renderDetail(); applyHighlights(); });

// 끌어다 놓기: 패의 카드 → 칸, 틈, 건물, 버리는 자리 / 보드의 건물 → 칸, 틈, 다른 건물, 철거 자리 / 보상의 특수 칸 → 틈
root.addEventListener('dragstart', e => {
  if (ui.playing) return e.preventDefault();
  const hd = e.target.closest?.('[data-hand]'), t = e.target.closest?.('[data-tile]'), rw = e.target.closest?.('[data-reward]');
  if (hd && game.state.phase === 'prep') ui.drag = { type: 'card', h: +hd.dataset.hand };
  else if (rw && game.state.phase === 'reward') ui.drag = { type: 'reward', id: rw.dataset.reward };
  else if (t && game.canMove() && game.state.st.board[+t.dataset.tile]) ui.drag = { type: 'tile', i: headOf(+t.dataset.tile) };
  else return e.preventDefault();
  e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'x');
  ui.sel = null; ui.over = null; ui.hover = null;
  $('board').className = boardClass(); document.querySelector('.discard')?.classList.add('ready'); applyHighlights();
});
root.addEventListener('dragover', e => {
  if (!ui.drag) return;
  const h = hoverOf(e.target), bin = e.target.closest?.('[data-bin]');
  if (bin && ui.drag.type !== 'reward') { e.preventDefault(); over(null); return; }
  if (h?.type === 'gap' || (h?.type === 'tile' && !(ui.drag.type === 'tile' && game.state.st.board[h.i] !== null && headOf(h.i) === ui.drag.i))) { e.preventDefault(); over(h); } else over(null);
});
root.addEventListener('drop', e => {
  const d = ui.drag; if (!d) return;
  e.preventDefault();
  const h = hoverOf(e.target), bin = e.target.closest?.('[data-bin]');
  if (bin && d.type !== 'reward') { ui.sel = d; ui.drag = null; return act('bin'); }
  if (h?.type === 'gap') return place({ gap: h.g });
  if (h?.type === 'tile') return place({ tile: h.i });
  ui.drag = null; clearPreview(); render();
});
root.addEventListener('dragend', () => { if (ui.drag) { ui.drag = null; clearPreview(); render(); } });

let seed0 = null;
try { seed0 = new URLSearchParams(location.search).get('seed'); } catch { /* 주소를 못 읽는 곳 */ }
newGame(seed0 || undefined);
window.__yolo = { get game() { return game; }, ui, settings, newGame, render, E };   // 콘솔에서 들여다보기용
