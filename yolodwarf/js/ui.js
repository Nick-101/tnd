// 화면 (데모 4.0). 엔진이 돌려준 기록을 재생만 한다. 규칙 계산은 하지 않는다.
// 보드에 손대는 일의 미리 보기는 game.simulate(엔진의 apply)에서 나온다. 실제로 놓는 것과 같은 함수다.
import { createGame } from './game.js';
import { formulaText, fmtMult, fmtX, gaugeText } from './engine.js';
import { randomSeed } from './rng.js';

const $ = id => document.getElementById(id);
const won = n => Math.round(n).toLocaleString('ko-KR');
const short = n => (n >= 1e8 ? `${(n / 1e8).toFixed(1)}억` : n >= 1e5 ? `${(n / 1e4).toFixed(1)}만` : won(n));   // 칸이 좁을 때 (123.4만)
const tk = n => `<span class="tk">🎟 ${n}장</span>`;   // 상품권. 실제 돈의 기호는 쓰지 않는다

// ── 데이터 ──────────────────────────────────────────────────
let data;
try {
  data = globalThis.__YOLO_DATA__ ?? await (await fetch('data/yolodwarf4_data.json', { cache: 'no-store' })).json();   // 한 파일로 묶은 판은 데이터를 안에 품고 있다
} catch (e) {
  document.body.innerHTML = `<p style="padding:24px;color:#fff">데이터 파일(data/yolodwarf4_data.json)을 읽지 못했어요. README의 실행 방법대로 <code>npm start</code>로 열었는지, 파일의 쉼표나 따옴표가 깨지지 않았는지 확인해 주세요.<br><br>${e}</p>`;
  throw e;
}
const c = data.constants;
const WAVES = data.waves.length;
const COLORS = { 운동: '#4fb873', 식당: '#f0923b', 카페: '#c0946a', 술집: '#a078e8', 오락: '#e8574e', 공연: '#f083b8', 쇼핑: '#e3bf3a', 휴식: '#559fec' };
const ICONS = { 운동: '🏋️', 식당: '🍜', 카페: '☕', 술집: '🍺', 오락: '🕹️', 공연: '🎤', 쇼핑: '🛍️', 휴식: '🛏️' };
const SP_ICON = { empty_lot: '🟫', rotary: '🔄', station_front: '🚉', old_site: '🏚️', back_door: '🚪' };
const SN = { hunger: '허기', fullness: '포만감', tipsy: '취기', hype: '흥', fatigue: '피로', all: '스택의 합' };
const GRADE = { N: '일반', G: '고급', R: '레어' }, PERK_GRADE = { 1: '작은 특혜', 2: '큰 특혜', 3: '특급 특혜' };
const DRAW = { shop: '매장', fitting: '설비', support: '지원 건물', guestShop: '이번 분기의 귀빈이 좋아하는 업종의 매장', builtShop: '보드에 지은 매장 가운데 하나의 카드', emptyLot: '빈 부지', specialTile: '특수 칸' };
const tasteKinds = c.kinds.filter(k => data.dwarves.some(d => d.likes.includes(k)));
const kindColor = k => COLORS[k] || '#888';
const chip = (k, mark = '') => `<span class="chip" style="--c:${kindColor(k)}">${mark}${ICONS[k] || ''} ${k}</span>`;
const traitOf = id => data.traits.find(t => t.id === id);
const traitBadge = d => (d.trait ? `<span class="trait" title="${traitOf(d.trait).text}">${traitOf(d.trait).name}</span>` : d.guest || d.quirk ? '<span class="trait guestb">귀빈</span>' : '');
const find = (list, id) => (list || []).find(x => x.id === id);
const bldDef = id => find(data.shops, id) || find(data.supports, id);
const bldName = id => (bldDef(id) ? bldDef(id).name : id);
const fitDef = id => find(data.fittings, id), tileDef = id => find(data.tiles, id), perkDef = id => find(data.perks, id), packDef = id => find(data.packs, id);
const josa = (word, a, b) => { const code = word.charCodeAt(word.length - 1) - 0xac00; return word + (code >= 0 && code <= 11171 && code % 28 ? a : b); };   // 받침에 따라 이/가, 을/를
const mayor = (text, cls = '') => `<div class="mayor ${cls}"><span class="face" title="시장">🎩</span><div class="bubble"><b>시장</b> “${text}”</div></div>`;

// 문구를 그린다: 부호 붙은 숫자는 색을 달리, "(지금 …)"은 지금 값으로.
function rich(text, now = null) {
  let t = text.replace(/\s*\(지금 [^)]*\)/, '');
  t = t.replace(/(매출 ×[\d.]+)/g, '<span class="cmult">$1</span>')
    .replace(/(배율 \+[\d.]+)/g, '<span class="cmult">$1</span>')
    .replace(/(요금 \+\d+)/g, '<span class="cfee">$1</span>')
    .replace(/(만족도 [+×]\d+|★ \+1)/g, '<span class="csat">$1</span>')
    .replace(/((?:허기|포만감|취기|흥|피로|스택) \+\d+)/g, '<span class="cstack">$1</span>');
  return t + (now ? ` <span class="now">(지금 ${now})</span>` : '');
}

// ── 저장되는 것: 시험용 스위치와 재생 속도뿐이다. 판의 결과는 남기지 않는다 ──
const store = {
  get(key, fallback) { try { const v = localStorage.getItem('yolodwarf4.' + key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(key, v) { try { localStorage.setItem('yolodwarf4.' + key, JSON.stringify(v)); } catch { /* 저장이 막힌 브라우저 */ } },
};
// 시험용 스위치 (규칙 15절). 기본값은 데이터에서 읽는다. 다른 쪽의 값은 요청서의 표 그대로다
const DEFAULTS = { ...c.switches, surcharge: c.shop.surchargePerExtraPack, exchangeBase: c.exchange.base, tilesStart: c.tilesStart };
const SWITCHES = [
  ['exchange', '한 웨이브 안의 환전', [['log', '두 배마다 한 장'], ['linear', '번 만큼 곧게(최소 환전액마다 기본 묶음)']]],
  ['exchangeBase', '기본 묶음', [[DEFAULTS.exchangeBase, `${DEFAULTS.exchangeBase}장`], [DEFAULTS.exchangeBase + 1, `${DEFAULTS.exchangeBase + 1}장`]]],
  ['packOpen', '팩을 여는 꼴', [['all', '대표가 보이고 다 받는다'], ['pick1', '연 다음에 한 장을 고른다']]],
  ['premiumPackCards', '고급 팩의 장수', [[DEFAULTS.premiumPackCards, `${DEFAULTS.premiumPackCards}장`], [DEFAULTS.premiumPackCards - 1, `${DEFAULTS.premiumPackCards - 1}장`]]],
  ['surcharge', '둘째 팩의 수수료', [[DEFAULTS.surcharge, `+${DEFAULTS.surcharge}`], [0, '없음']]],
  ['growCap', '키운 배율의 한도', [[true, `+${fmtMult(c.growth.cap)}`], [false, '없음']]],
  ['tilesStart', '시작하는 칸', [[DEFAULTS.tilesStart, `${DEFAULTS.tilesStart}칸`], [DEFAULTS.tilesStart + 1, `${DEFAULTS.tilesStart + 1}칸`]]],
  ['difficulty', '최소 환전액', [[1, '보통'], [0.7, '쉬움(×0.7)'], [1.5, '어려움(×1.5)']]],
  ['donation', '기부와 특혜', [[true, '켬'], [false, '끔']]],
  ['handCap', '패의 상한', [[DEFAULTS.handCap, `${DEFAULTS.handCap}장`], [0, '0장(정비를 마칠 때 남은 카드가 사라진다)']]],
  ['perkPick', '특혜를 받는 꼴', [[1, '한 장이 나온다'], [2, '둘이 나오고 하나를 고른다']]],
];
const settings = { ...DEFAULTS, preview: false, autoSkip: false, ...store.get('settings', {}) };
for (const [key, , opts] of SWITCHES) if (!opts.some(o => o[0] === settings[key])) settings[key] = DEFAULTS[key];   // 데이터가 바뀌어 없어진 값은 기본으로
const switchesOn = () => SWITCHES.filter(([key]) => settings[key] !== DEFAULTS[key]).map(([key, label, opts]) => `${label}: ${opts.find(o => o[0] === settings[key])[1]}`).concat(settings.preview ? ['예상 매출 미리보기'] : []);

// ── 화면 상태 ────────────────────────────────────────────────
let game;
const ui = { sel: null, hover: null, playing: false, play: null, speed: store.get('speed', 1), skip: false, wake: null, modal: null, drag: null, logBig: false, copyText: null, over: null, say: null, open: null, ask: null, odds: null };

function newGame(seed) {
  const sw = {}; for (const key of Object.keys(c.switches).concat('surcharge')) sw[key] = settings[key];
  game = createGame(data, { seed: seed || randomSeed(), switches: sw, exchangeBase: settings.exchangeBase, tilesStart: settings.tilesStart });
  Object.assign(ui, { sel: null, hover: null, playing: false, play: null, skip: false, modal: 'intro', copyText: null, over: null, say: null, open: null, ask: null, odds: null });
  $('log').innerHTML = '';
  addLog(`새 판 · 난수 씨앗 ${game.state.seed}`, 'mark');
  try { history.replaceState(null, '', '?seed=' + encodeURIComponent(game.state.seed)); } catch { /* 주소를 못 바꾸는 곳 */ }
  render();
}
const isShop = id => !!game.engine.shop(id);
const typeOf = id => (id && game.engine.support(id) ? game.engine.support(id).effect.type : null);
const waveLabel = (w = game.state.wave) => { const q = game.quarter(w); return `${q.q}분기 ${q.n}째 웨이브 <small>(${w + 1} / ${WAVES})</small>`; };
const wavePlain = (w = game.state.wave) => `웨이브 ${w + 1}`;
const boardHas = type => game.state.st.board.some(b => typeOf(b) === type);
const hasPerk = id => game.engine.hasPerk(game.state.st, id);

// ── 보드의 칸 자리: 둥근 네모 트랙. 칸 수가 홀수면 입구 앞에 빈 자리 하나를 둔다 ──
function shape(M) {
  const side = M % 4 === 0 ? (M - 4) / 4 : (M - 6) / 4, top = M % 4 === 0 ? side : side + 1;
  return { cols: top + 2, rows: side + 2, side };
}
function tilePos(i, N) {
  const M = N % 2 ? N + 1 : N, { cols, rows, side } = shape(M);
  if (i < cols) return { r: 1, c: i + 1, dir: i === cols - 1 ? '↓' : '→', corner: i === 0 ? 'tl' : i === cols - 1 ? 'tr' : '' };
  if (i < cols + side) return { r: i - cols + 2, c: cols, dir: '↓', corner: '' };
  if (i < 2 * cols + side) { const k = i - (cols + side); return { r: rows, c: cols - k, dir: k === cols - 1 ? '↑' : '←', corner: k === 0 ? 'br' : k === cols - 1 ? 'bl' : '' }; }
  const k = i - (2 * cols + side);
  return { r: rows - 1 - k, c: 1, dir: i === N - 1 ? '→' : '↑', corner: '' };
}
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
  const pct = Math.min(100, (sales / target) * 100), next = wave + 1 < WAVES ? game.minOf(wave + 1) : null;
  $('top').innerHTML = `
    <div class="brand">욜로드워프 <small>데모 4.0</small></div>
    <div class="stat"><b class="sw">${waveLabel(wave)}</b></div>
    <div class="stat money ${sales >= target ? 'hit' : ''}"><label>웨이브 매출</label><b id="money">${won(sales)}</b><label>최소 환전액</label><b class="tg">${won(target)}</b>
      <div class="bar"><i style="width:${pct}%"></i></div></div>
    <div class="stat"><label title="다음 웨이브의 최소 환전액">다음</label><b class="sm">${next ? short(next) : '-'}</b></div>
    <div class="stat"><label>상품권</label><b class="coupon">🎟 ${s.st.coupons}</b></div>
    <div class="stat"><label>총매출</label><b>${short(total)}</b></div>
    <div class="grow"></div>
    ${switchesOn().length ? `<span class="flag" title="${switchesOn().join(' / ')}">시험용 스위치 켜짐</span>` : ''}
    <button data-act="deck">덱 · 귀빈</button>
    <button data-act="codex">특혜 도감</button>
    <button data-act="settings">설정</button>
    <button data-act="restart">새 판</button>
    <div class="seed" title="같은 씨앗을 설정에 넣으면 같은 판이 다시 나와요">씨앗 <b>${s.seed}</b></div>`;
}
const guestLine = (g, wave) => `<b>👑 ${g.name}</b>${wave ? ` <small>웨이브 ${wave}</small>` : ''} ${g.likes.map(k => chip(k, '♥')).join('')} <span class="gq">버릇: ${g.text}</span>`;
// 늘 보이는 줄: 이번 분기의 귀빈, 남은 귀빈, 받은 특혜
function renderStrip() {
  const s = game.state, ng = game.nextGuest();
  const later = s.guests.map((id, k) => ({ id, k, wave: c.guests.waves[k] })).filter(x => ng && x.k > ng.k);
  $('strip').innerHTML = `<span class="sl">이번 분기의 귀빈</span>${ng ? `<span data-guest="${ng.k}">${guestLine(ng.guest, ng.wave)}</span>` : '<span class="dim">없음</span>'}
    ${later.length ? `<span class="sl">남은 귀빈</span>${later.map(x => { const g = game.engine.guest(x.id); return `<span class="later" data-guest="${x.k}" title="${g.likes.join(', ')} · ${g.text}">👑 ${g.name} <small>웨이브 ${x.wave}</small></span>`; }).join('')}` : ''}
    <span class="grow"></span><span class="sl">받은 특혜</span>${s.st.perks.length ? s.st.perks.map(id => `<span class="pchip g${perkDef(id).grade}" title="${perkDef(id).text}">${perkDef(id).name}</span>`).join('') : '<span class="dim">없음</span>'}
    <span class="sl">상점</span><b>${s.level}단계</b>`;
}

const viewGrow = () => (ui.play ? ui.play.grow : game.state.st.grow);
// 칸에 적는 배율: (1 + 키운 배율) × 2^★ × 지원 건물이 늘 거는 곱. 드워프에 따라 달라지는 곱은 들어 있지 않다
const multAt = j => { const p = ui.info, md = p.mods[j]; return (10 + viewGrow()[j]) * Math.pow(c.stars.multPerStar, p.starsEff(j)) * md.num / (10 * md.den); };
const capAt = j => game.engine.growCapOf(game.state.st.fit[j]);
function tileStats(i) {
  const shop = ui.info.shopAt[i], m = multAt(i), md = ui.info.mods[i], capped = viewGrow()[i] >= capAt(i);
  return `<span class="mult ${m > 1 ? 'up' : m < 1 ? 'down' : ''}" title="배율: (1 + 키운 배율) × 2^★ × 지원 건물의 곱">×${fmtX(m)}</span>${capped ? '<em class="cap" title="키운 배율이 한도에 닿았어요">한도</em>' : ''}<span class="fee" title="요금">요금 ${shop.fee}${md.feeAdd ? `<b>+${md.feeAdd}</b>` : ''}</span>`;
}
// 문구 끝의 "(지금 …)"에 들어갈 지금 값
function nowText(id) {
  const sup = game.engine.support(id); if (!sup || !/\(지금 /.test(sup.text)) return null;
  if (sup.effect.type === 'recycle') return `+${Math.min(c.recycle.cap, game.state.st.recycle) * sup.effect.per}`;
  return null;
}
const fitTags = i => game.state.st.fit[i].map(f => (fitDef(f) ? `<em class="fit" title="${fitDef(f).name}: ${fitDef(f).text}">🔧${fitDef(f).name}</em>` : '')).join('');

function bldHTML(i) {
  const st = game.state.st, p = ui.info, id = st.board[i];
  if (!id) return '';
  const def = bldDef(id);
  if (isShop(id)) {
    const kinds = p.kindsAt[i] || def.kinds, stars = st.stars[i], gilded = p.starsEff(i) - stars;
    const showTop = p.top === i && (boardHas('branch') || boardHas('hall'));
    const merger = st.board.some((b, k) => typeOf(b) === 'merger' && game.engine.reach(st, k).includes(i));
    const marks = (showTop ? '<em class="mk top" title="★이 가장 많은 매장">👑</em>' : '') + (merger ? '<em class="mk merge" title="대기업 사옥: 웨이브가 끝날 때 양옆 가운데 매출이 낮은 곳이 철거돼요">⚔</em>' : '');
    return `<div class="bld shop" data-uid="${st.uid[i]}"><div class="kbar">${kinds.map(k => `<i style="background:${kindColor(k)}"></i>`).join('')}</div>
      <div class="tname"><span class="nm">${def.name}</span>${stars || gilded ? `<span class="stars">${'★'.repeat(stars)}${gilded > 0 ? `<i title="금박 간판">${'☆'.repeat(gilded)}</i>` : ''}</span>` : ''}${marks}</div>
      <div class="tkind">${kinds.map(k => ICONS[k]).join('')} ${kinds.join(' + ')}</div>
      <div class="tfit">${fitTags(i)}</div>
      <div class="tstats">${tileStats(i)}</div></div>`;
  }
  return `<div class="bld support" data-uid="${st.uid[i]}"><div class="kbar"><i></i></div>
    <div class="tname"><span class="nm">${def.name}</span></div><div class="tfit">${fitTags(i)}</div>
    <div class="ttext">${rich(def.text, nowText(id))}</div></div>`;
}

function renderBoard() {
  const s = game.state, st = s.st, N = st.board.length, M = N % 2 ? N + 1 : N, { cols, rows } = shape(M);
  const canEdit = game.canMove() && !ui.playing;
  let html = '';
  for (let i = 0; i < N; i++) {
    const pos = tilePos(i, N), id = st.board[i], sp = st.tiles[i], spd = sp && tileDef(sp);
    const cls = `${pos.corner ? 'corner-' + pos.corner : ''} ${sp ? 'special' : ''} ${id ? '' : 'empty'}`;
    html += `<div class="tile ${cls}" data-tile="${i}" style="grid-row:${pos.r};grid-column:${pos.c}" draggable="${canEdit && !!id}">
      <span class="tno">${i === 0 ? '입구' : i}</span><span class="arrow">${pos.dir}</span><span class="taste"></span>
      ${spd ? `<em class="spb" title="${spd.name}: ${spd.text}">${SP_ICON[sp] || '✦'} ${spd.name}${st.kept[i] ? ` <b>+${fmtMult(st.kept[i])}</b>` : ''}</em>` : ''}
      ${bldHTML(i)}</div>`;
  }
  html += `<div id="center" style="grid-row:2/${rows};grid-column:2/${cols}"></div><div id="gaps"></div><div id="fx"><div id="token" hidden>🧔</div></div>`;
  const board = $('board');
  board.innerHTML = html;
  board.style.gridTemplateColumns = `repeat(${cols}, 1fr)`; board.style.gridTemplateRows = `repeat(${rows}, 1fr)`;
  board.className = boardClass();
  layoutGaps();
  if (ui.play && ui.play.tile >= 0) placeToken(ui.play.tile, 0);
}

// ── 들고 있는 것: 받은 카드, 보드의 건물, 보상의 특수 칸 ──
const held = () => ui.drag || ui.sel;
const heldCard = (w = held()) => (!w ? null : w.type === 'card' ? game.state.hand[w.h] : w.type === 'reward' ? { t: 'tile', id: w.id } : null);
// 무엇을 들었는가: 'land'(칸: 틈에 끼워 넣는다), 'fit'(설비: 건물에 단다), 'bld'(건물: 칸이나 틈에 놓는다)
function mode(w = held()) {
  if (!w || ui.playing) return null;
  const cd = heldCard(w);
  if (cd) return game.isLand(cd) ? 'land' : cd.t === 'fitting' ? 'fit' : 'bld';
  return w.type === 'tile' && game.canMove() ? 'bld' : null;
}
const boardClass = () => { const N = game.state.st.board.length, m = mode(); return sizeClass(N) + (ui.play && ui.play.fever ? ` fever f${Math.min(ui.play.fever, 4)}` : '') + (m === 'bld' ? ' placing' : m === 'land' ? ' placing landing' : ''); };
// 틈: 이웃한 두 칸의 사이. 0은 마지막 칸과 0번 칸의 사이다(칸을 끼워 넣을 때는 마지막 칸의 뒤). 놓을 것을 들고 있을 때만 보인다
const tileEl = i => document.querySelector(`#board .tile[data-tile="${i}"]`);
const centerOf = el => ({ x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop + el.offsetHeight / 2 });
function layoutGaps() {
  const box = $('gaps'), N = game.state.st.board.length;
  let html = '';
  for (let g = 0; g < N; g++) {
    const a = tileEl((g - 1 + N) % N), b = tileEl(g); if (!a || !b) continue;
    const ca = centerOf(a), cb = centerOf(b);
    html += `<div class="gap" data-gap="${g}" style="left:${(ca.x + cb.x) / 2}px;top:${(ca.y + cb.y) / 2}px"></div>`;
  }
  box.innerHTML = html;
}

function renderCenter() {
  const s = game.state, P = ui.play, el = $('center');
  if (!el) return;
  if (P) {
    el.innerHTML = `<div class="cbox"><div class="ctitle">${P.out.dwarf.guest ? '귀빈 ' : ''}${P.out.dwarf.name} <small>${P.fever ? `🔥 추가 바퀴 ${P.fever}` : `바퀴 ${P.lap}`}${P.out.dwarf.guest ? ` · 매출 ×${c.guests.payMult}` : ''}</small></div>
      <div class="cbig">+${won(P.total)}</div>${P.banner ? `<div class="banner ${P.banner.cls}">${P.banner.html}</div>` : ''}</div>`;
  } else if (s.phase === 'judge') {
    const j = s.end;
    el.innerHTML = `<div class="cbox judge ${j.passed ? 'pass' : 'failj'}"><div class="ctitle">${j.cleared ? '🎉 완주!' : j.passed ? '통과!' : '쫓겨났어요'}</div>
      ${j.passed ? `<div class="cbig">최소 환전액의 ${j.ratio.toFixed(1)}배</div>` : `<div class="csub">최소 환전액에 ${won(j.min - j.sales)} 모자랐어요.</div>${mayor('유감이네. 이 자리는 다른 사람에게 주겠네.', 'small')}`}
      ${j.events.length ? `<div class="csub good">🏗 ${j.events.map(judgeEventText).join(' ')}</div>` : ''}
      <button class="primary" data-act="proceed">${j.cleared || !j.passed ? '결과 보기' : '시장에게 가기'}</button></div>`;
  } else if (s.phase === 'reward') {
    el.innerHTML = '<div class="cbox"><div class="ctitle">귀빈의 보상</div><div class="csub">특수 칸을 하나 골라 칸 사이의 틈(●)에 끼워 넣으세요.</div></div>';
  } else if (s.phase === 'prep') {
    el.innerHTML = `<div class="cbox"><div class="ctitle">정비 <small>${wavePlain()}</small></div><div class="csub">시장의 상점에서 팩을 사고, 패의 카드를 보드에 놓으세요.</div></div>`;
  } else if (s.phase === 'pick') {
    el.innerHTML = `<div class="cbox"><div class="ctitle">웨이브 <small>보내기 ${s.sendIndex + 1} / ${game.sendsNow()}</small></div><div class="csub">${game.engine.offerSize(s.st) === 3 ? '셋' : '넷'} 가운데 하나를 골라 보내세요.</div></div>`;
  } else el.innerHTML = '';
}
const judgeEventText = e => `대기업 사옥이 ${josa(e.demolished, '을', '를')} 철거하고 ${e.kept}에 ★을 줬어요.`;

// 오른쪽 위 창: 걷는 드워프의 스택, 또는 지금 단계의 요약
function renderHud() {
  const s = game.state, P = ui.play, el = $('hud');
  if (P) {
    const d = P.out.dwarf, st = P.st;
    const drunkOn = st.d >= c.thresholds.drunk, fullOn = -st.h >= c.thresholds.full;
    const pos = Math.max(-6, Math.min(6, st.h));
    el.innerHTML = `<div class="hud ${P.fever ? 'fever' : ''}">
      <div class="hud-head"><b>${d.guest ? '👑' : '🧔'} ${d.name}</b>${d.likes.map(k => chip(k, '♥')).join('')}${d.dislike ? chip(d.dislike, '✕') : ''}${traitBadge(d)}
        <span class="lapno">${P.fever ? `🔥 추가 바퀴 ${P.fever}` : `바퀴 ${P.lap} / 기본 ${P.out.baseLaps}`}</span></div>
      ${d.guest ? `<div class="hud-row"><span class="gq">버릇: ${d.text}</span><span class="state guest">매출 ×${c.guests.payMult}</span></div>` : ''}
      <div class="hud-row"><span class="gauge" title="허기와 포만감은 한 눈금의 양 끝이에요">
        <i class="gl">포만감</i><span class="gtrack"><em style="left:${50 + pos * (50 / 6)}%"></em></span><i class="gr">허기</i></span>
        <b class="${st.h > 0 ? 'hungry' : st.h < 0 ? 'fullv' : ''}">${gaugeText(st.h)}</b>${fullOn ? '<span class="state full">포만 상태</span>' : ''}
        <span class="st">🍺 ${SN.tipsy} <b>${st.d}</b></span>${drunkOn ? '<span class="state drunk">만취 상태</span>' : ''}
        <span class="st">🎵 ${SN.hype} <b>${st.y}</b></span><span class="st">💤 ${SN.fatigue} <b>${st.tired}</b></span></div>
      <div class="hud-row sat"><span class="st">😊 만족도 <b class="${P.sat < 0 ? 'neg' : ''}">${P.sat}</b></span>
        <span class="st">다음 추가 바퀴의 값 <b>${P.cost}</b></span>
        <span class="pips">${Array.from({ length: Math.min(P.cost, 12) }, (_, k) => `<i class="${k < P.sat ? 'on' : ''}"></i>`).join('')}</span></div>
      <div class="hud-row sums"><span>이 ${d.guest ? '귀빈' : '드워프'}의 매출 <b>${won(P.total)}</b></span><span>이번 웨이브의 매출 <b>${won(P.waveSales)}</b> / ${won(P.out.target)}</span></div></div>`;
    return;
  }
  const sends = [...s.waveSends, ...(s.guestRun ? [{ name: `귀빈 ${s.guestRun.name}`, sales: s.guestRun.sales, laps: s.guestRun.laps }] : [])]
    .map((x, i) => `<li>${i + 1}. ${x.name} <b>${won(x.sales)}</b> <small>${x.laps}바퀴</small></li>`).join('');
  const g = game.guestOfWave();
  const guestNote = g ? `<p class="gnote">이번 웨이브에 귀빈이 와요. 드워프를 다 보낸 뒤에 마지막으로 돌고, 매출이 ${c.guests.payMult}배예요.</p>` : '';
  const min = game.minOf(s.wave);
  if (s.phase === 'prep') {
    const l = s.log[s.wave];
    el.innerHTML = `<h3>정비 <small>${wavePlain()} · ${s.st.board.length}칸 · 보낼 횟수 ${game.sendsNow()} · 최소 환전액 ${won(min)}</small></h3>
      ${guestNote}${l.bank ? `<p class="good">은행: 상품권 ${l.bank}장을 받았어요.</p>` : ''}
      <p class="dim">팩을 사면 겉의 대표와 속의 카드를 모두 받아요. 쓰지 않은 카드는 패에 남아요(정비를 마칠 때 ${game.handCap}장까지). 패의 카드를 끌거나 누른 뒤, 빈 칸(짓기), 같은 매장(★ +1), 다른 건물(바꿔 짓기), 칸 사이의 틈(끼워 넣기)에 놓으세요. 설비는 건물 위에 놓아요. 보드의 건물도 끌어서 옮길 수 있고, 건물을 누르면 철거할 수 있어요. 건설과 철거에는 값이 없어요.</p>`;
  } else if (s.phase === 'pick' || s.phase === 'guest') {
    el.innerHTML = `<h3>웨이브 <small>${wavePlain()} · 보내기 ${Math.min(s.sendIndex + 1, game.sendsNow())} / ${game.sendsNow()}</small></h3>
      <ul class="sends">${sends}</ul>
      <p>이번 웨이브의 매출 <b class="num">${won(s.waveSales)}</b> / 최소 환전액 <b>${won(min)}</b></p>${guestNote}
      <p class="dim">고르기 전에 보드의 건물을 옮기거나 철거할 수 있어요.</p>`;
  } else if (s.end) {
    const j = s.end;
    el.innerHTML = `<h3 class="${j.passed ? 'good' : 'bad'}">${j.passed ? '통과!' : '쫓겨났어요'} <small>${wavePlain()}</small></h3>
      <p>이번 웨이브의 매출 <b class="num">${won(j.sales)}</b> · 최소 환전액 <b class="num">${won(j.min)}</b> · ${j.passed ? `<b class="good">${j.ratio.toFixed(1)}배</b>` : `${won(j.min - j.sales)} 모자랐어요.`}</p>
      <ul class="sends">${sends}</ul>
      ${j.events.length ? `<p class="good">${j.events.map(judgeEventText).join(' ')}</p>` : ''}
      ${j.exchange ? `<p>환전: 상품권 <b class="num">+${j.exchange.coupons}장</b>${j.donation && j.donation.tier ? ` · ${j.donation.name} ${won(j.donation.cost)}` : ''}${j.levelUp ? ` · <b class="good">상점이 ${s.level}단계가 됐어요.</b>` : ''}</p>` : ''}
      ${j.reward ? `<p class="good">${j.reward.offer.length ? `귀빈이 추가 바퀴를 ${s.guestRun.extraLaps}번 돌았어요. 특수 칸 후보 ${j.reward.offer.length}장.` : '귀빈이 추가 바퀴를 돌지 못했어요. 특수 칸은 없어요.'}</p>` : ''}`;
  } else el.innerHTML = `<h3>${wavePlain()}</h3>`;
}

// 카드 한 장의 속
function cardInner(cd, extra = '') {
  if (cd.t === 'fitting') { const f = fitDef(cd.id); return `<div class="kbar"><i class="kf"></i></div><div class="cname">🔧 ${f.name} <small>설비 · ${f.on === 'shop' ? '매장에' : '지원 건물에'}</small>${extra}</div><div class="ctext">${rich(f.text)}</div>`; }
  if (cd.t === 'lot' || cd.t === 'tile') { const t = tileDef(cd.id); return `<div class="kbar"><i class="kl"></i></div><div class="cname">${SP_ICON[cd.id] || '✦'} ${t.name} <small>${t.special ? '특수 칸' : '칸'}</small>${extra}</div><div class="ctext">${rich(t.text)} <span class="dim">칸 사이의 틈에 끼워 넣어요.</span></div>`; }
  const def = bldDef(cd.id);
  return isShop(cd.id)
    ? `<div class="kbar">${def.kinds.map(k => `<i style="background:${kindColor(k)}"></i>`).join('')}</div>
       <div class="cname">${def.name} <small>${def.kinds.map(k => ICONS[k] + k).join(' + ')} · 요금 <b>${def.fee}</b></small>${extra}</div><div class="ctext">${rich(def.text)}</div>`
    : `<div class="kbar"><i></i></div><div class="cname">${def.name} <small>지원 건물</small>${extra}</div><div class="ctext">${rich(def.text, nowText(cd.id))}</div>`;
}
const cardClass = cd => (cd.t === 'fitting' ? 'fitting' : cd.t === 'lot' || cd.t === 'tile' ? 'land' : isShop(cd.id) ? 'shop' : 'support');
const builtTag = cd => (cd.built ? '<em class="builttag">지은 매장</em>' : '');
function dwarfCard(d, i, extra = '') {
  return `<div class="dwarf ${extra}" data-dwarf="${i}">
    <div class="dname">${d.guest ? '👑' : '🧔'} ${d.name} ${traitBadge(d)}</div>
    <div class="drow"><span class="mark like">♥</span>${d.likes.map(k => chip(k)).join('')}${d.dislike ? `<span class="mark hate">✕</span>${chip(d.dislike)}` : ''}</div>
    ${d.trait ? `<div class="dtrait">${rich(traitOf(d.trait).text)}</div>` : d.guest ? `<div class="dtrait">${d.text} 매출 ×${c.guests.payMult}.</div>` : ''}`;
}
const handRow = (live = true) => {
  const s = game.state, over = s.hand.length - game.handCap;
  return `<div class="row"><div class="rlabel">패<small>${game.handCap ? `<b class="${over > 0 ? 'bad' : ''}">${s.hand.length} / ${game.handCap}장</b> · 정비를 마칠 때 ${game.handCap}장까지 남겨요${live && over > 0 ? `<b class="bad"> ${over}장을 쓰거나 버려야 해요</b>` : ''}` : `${s.hand.length}장 · 정비를 마치면 남은 카드는 사라져요`}</small></div><div class="cards">${s.hand.map((cd, h) =>
    `<div class="card ${cardClass(cd)} ${live ? 'live' : 'idle'} ${ui.sel?.type === 'card' && ui.sel.h === h ? 'sel' : ''}" data-hand="${h}" draggable="${live}">${cardInner(cd, builtTag(cd))}</div>`).join('') || '<div class="cardnone">패가 비었어요. 팩을 사면 여기에 들어요.</div>'}</div></div>`;
};
function packHTML(p, i) {
  const s = game.state, def = packDef(p.pack), price = p.sold ? p.paid : game.priceOf(i), extra = c.shop.prices[p.grade] !== price && !p.sold;
  const order = ['', '둘째', '셋째', '넷째'][s.bought] || '';
  return `<div class="pack g${p.grade} ${p.sold ? 'sold' : ''} ${s.pin === i ? 'pinned' : ''}" data-pack="${i}">
    <div class="phead"><b>${def.name}</b>${p.carried ? '<em class="builttag">남겨 둔 팩</em>' : ''}<button class="gtag" data-act="odds" data-i="${i}" title="이 팩의 몫을 봐요">${GRADE[p.grade]} · 몫 보기</button></div>
    <div class="card ${cardClass(p.head)}">${cardInner(p.head, builtTag(p.head))}</div>
    <div class="pfoot"><span class="inner" title="속의 카드는 살 때까지 보이지 않아요">+ 속 카드 ${p.inner.length}장 <i>?</i></span>
      ${game.canPin(i) ? `<button class="mini-btn" data-act="pin" data-i="${i}" title="수의 계약: 사지 않고 다음 정비까지 남겨 둬요">${s.pin === i ? '📌 남김' : '📌 남기기'}</button>` : ''}
      ${p.sold ? '' : `<button class="primary buy ${s.st.coupons < price ? 'poor' : ''}" data-act="buy" data-i="${i}">${game.discountOn() ? `<s>${c.shop.prices[p.grade]}</s> ` : ''}🎟 ${price}장${game.discountOn() ? ' <small>첫 구매 할인</small>' : extra ? ` <small>${order} 팩 +${price - c.shop.prices[p.grade]}</small>` : ''}</button>`}</div>
    ${p.sold ? '<div class="soldout">품절</div>' : ''}</div>`;
}

function renderTray() {
  const s = game.state, t = $('tray');
  const auto = `<label class="auto"><input type="checkbox" data-set="autoSkip" ${settings.autoSkip ? 'checked' : ''}> 계속 결과만 보기</label>`;
  if (ui.playing) {
    const P = ui.play, list = P.out.dwarf.guest ? [P.out.dwarf] : P.out.offer;
    t.innerHTML = `<div class="rows"><div class="row"><div class="rlabel">${P.out.dwarf.guest ? '귀빈' : '드워프'}</div><div class="dwarves">${list.map((d, i) => dwarfCard(d, i, d === P.out.dwarf ? 'chosen' : 'gone') + '</div>').join('')}</div></div></div>
      <div class="actions"><div class="speed">${[1, 2, 4].map(x => `<button data-act="speed" data-x="${x}" class="${ui.speed === x ? 'on' : ''}">${x}배</button>`).join('')}</div>
      <button data-act="skip">결과만 보기 ⏭</button>${auto}</div>`;
  } else if (s.phase === 'prep') {
    const block = game.blockStart(), say = ui.say || (game.discountOn() ? '첫 거래니 특별히 싸게 주지. 다음부터는 제값이네.' : s.wave === 0 ? '이 거리에서 장사하고 싶다고? 좋네. 다만 여기서는 내 상품권만 통하네.' : game.minOf(s.wave) > game.minOf(s.wave - 1) ? `물가가 올랐네. 이번 달에는 ${won(game.minOf(s.wave))}은 가져오게.` : '천천히 둘러보게.');
    t.innerHTML = `<div class="rows"><div class="row shoprow"><div class="rlabel">시장의 상점<small>${game.discountOn() ? `<b class="good">첫 구매 할인: 이번 정비만 ${Object.entries(c.firstPrep.prices).map(([g, v]) => `${GRADE[g]} ${v}`).join(', ')}장${c.firstPrep.noSurcharge ? ', 수수료 없음' : ''}. </b>다음부터 ` : ''}${s.level}단계 · ${Object.entries(c.shop.prices).map(([g, v]) => `${GRADE[g]} ${v}`).join(', ')}장${game.sw.surcharge ? ` · 둘째 팩 +${game.sw.surcharge}, 셋째 팩 +${game.sw.surcharge * 2}` : ''}</small></div>
        <div class="packs">${s.shop.map(packHTML).join('')}</div></div>
      ${handRow()}</div>
      <div class="actions">${mayor(say, 'small')}
      <div class="discard ${ui.sel?.type === 'card' || ui.drag?.type === 'card' ? 'ready' : ''}" data-act="discard" data-discard="1">🗑 버리기<small>카드를 여기에 놓거나, 고르고 누르세요</small></div>
      <button class="primary" data-act="startWave" ${block ? 'title="' + block + '"' : ''}>정비 마치고 웨이브 시작</button></div>`;
  } else if (s.phase === 'pick') {
    t.innerHTML = `<div class="rows"><div class="row"><div class="rlabel">드워프<small>보내기 ${s.sendIndex + 1} / ${game.sendsNow()}</small></div><div class="dwarves">${s.hand3.map((d, i) => {
      const pv = settings.preview ? game.previewSend(i) : null;
      return dwarfCard(d, i, 'pickable') + `<div class="dfoot">${pv ? `<span class="pv">예상 매출 ${won(pv.sales)} · ${pv.laps}바퀴</span>` : ''}<button class="primary" data-act="send" data-i="${i}">보내기</button></div></div>`;
    }).join('')}</div></div>${handRow(false)}</div><div class="actions">${auto}</div>`;
  } else if (s.phase === 'reward') {
    const rw = s.end.reward;
    t.innerHTML = `<div class="rows"><div class="row"><div class="rlabel">귀빈의 보상<small>특수 칸 후보 ${rw.offer.length}장 가운데 하나</small></div><div class="cards">${rw.offer.map(id =>
      `<div class="card land live ${ui.sel?.type === 'reward' && ui.sel.id === id ? 'sel' : ''}" data-reward="${id}" draggable="true">${cardInner({ t: 'tile', id })}</div>`).join('')}</div></div>
      <div class="row"><div class="rlabel">자리</div><p class="rewardhelp">특수 칸을 하나 누르거나 끌어서, 보드의 틈(●)에 놓으세요. 그 자리에 새 칸이 생기고 그 뒤의 칸과 건물이 한 칸씩 밀려요. 0번 칸의 앞에는 넣을 수 없어요. <b>한 번 놓으면 옮기지 못해요.</b></p></div></div><div class="actions"></div>`;
  } else t.innerHTML = '<div class="rows"></div><div class="actions"></div>';
}

// ── 살펴보기 창 ──────────────────────────────────────────────
// 매장을 철거하거나 바꿔 지으려 할 때 잃는 것
function lossText(i) {
  const st = game.state.st, id = st.board[i];
  if (!id) return '';
  const lost = [st.stars[i] ? '★' : '', st.grow[i] ? `키운 배율(+${fmtMult(st.grow[i])})` : '', st.fit[i].length ? `설비(${st.fit[i].map(f => fitDef(f).name).join(', ')})` : ''].filter(Boolean);
  return (lost.length ? ` ${lost.join(', ')}이(가) 사라져요.` : '') + (isShop(id) && st.tiles[i] === 'old_site' && st.grow[i] ? ' 키운 배율은 이 칸에 남아요.' : '') + (game.canTransfer(i) ? ' 이전 등록소로 ★과 설비를 옮길 수 있어요.' : '');
}
function tileActions(i) {
  const s = game.state, id = s.st.board[i];
  if (!id || !game.canMove() || ui.playing || !(ui.sel?.type === 'tile' && ui.sel.i === i)) return '';
  return `<div class="tacts"><button data-act="demolish" data-tile="${i}">철거</button><small class="why">${lossText(i)}</small></div>`;
}
const whyText = w => `${bldName(w.by)}${w.mult ? ` ×${w.mult}` : w.div ? ` ÷${w.div}, 주는 스택 +${w.give}` : ` 요금 +${w.fee}`}`;
function detailTile(i) {
  const s = game.state, st = s.st, p = ui.info, id = st.board[i], sp = st.tiles[i], spd = sp && tileDef(sp);
  const spLine = spd ? `<p class="spline">${SP_ICON[sp] || '✦'} <b>${spd.name}</b> ${rich(spd.text)}${st.kept[i] ? ` <span class="cmult">칸에 남은 배율 +${fmtMult(st.kept[i])}</span>` : ''}</p>` : '';
  const fitLine = st.fit[i].map(f => `<p class="fitline">🔧 <b>${fitDef(f).name}</b> ${rich(fitDef(f).text)}</p>`).join('');
  if (!id) return `<h3>${i}번 칸 <small>빈 칸</small></h3>${spLine}<p class="dim">드워프는 그냥 지나가요.</p>`;
  const def = bldDef(id);
  if (!isShop(id)) {
    const t = game.engine.reach(st, i);
    return `<h3>${def.name} <small>${i}번 칸 · 지원 건물</small></h3><p>${rich(def.text, nowText(id))}</p>${fitLine}${spLine}${tileActions(i)}
      <p>닿는 칸: ${t.length ? t.map(j => `<b>${j}번${st.board[j] ? ' ' + bldName(st.board[j]) : ' 빈 칸'}</b>`).join(', ') : '<span class="dim">지금은 없어요</span>'}</p>`;
  }
  const kinds = p.kindsAt[i], stars = st.stars[i], g = viewGrow()[i], md = p.mods[i], cap = capAt(i);
  const tags = [];
  if (p.top === i) tags.push('👑 ★이 가장 많은 매장');
  if (kinds.length > def.kinds.length) tags.push(`구름다리: 업종 ${kinds.slice(def.kinds.length).join(', ')}도 가져요`);
  if (md.vip) tags.push('VIP 라운지: 이 매장을 좋아하지 않는 드워프는 지나쳐요'); if (md.night) tags.push(`야간 개장: 기본 바퀴에는 닫아요. 추가 바퀴에서 매출 ×${md.night}`);
  if (md.booth) tags.push(`이벤트 부스: 한 드워프가 ${md.booth.every}번째 이용할 때마다 매출 ×${md.booth.mult}`); if (md.hall) tags.push(`명예의 전당: 매출 ×${md.hall}`);
  if (md.repeat) tags.push('단골 손님: 이 매장을 좋아하는 드워프는 한 번 더 이용해요'); if (md.readAll) tags.push('종합 메뉴판: 모든 스택의 합을 읽어요');
  const mults = md.why.filter(w => w.mult || w.div), fees = md.why.filter(w => w.fee);
  return `<h3>${def.name}${stars ? ` <span class="stars">${'★'.repeat(stars)}</span>` : ''} <small>${i}번 칸</small> ${kinds.map(k => chip(k)).join('')}</h3><p>${rich(def.text)}</p>${fitLine}${spLine}${tileActions(i)}
    <table class="calc"><tr><th>배율</th><td>(1 + 키운 배율 <span class="cmult">${fmtMult(g)}</span>${cap === Infinity ? '' : ` <small>한도 ${fmtMult(cap)}</small>`}) × ${c.stars.multPerStar}<sup>★ ${p.starsEff(i)}${p.starsEff(i) > stars ? ' (금박 간판 +1)' : ''}</sup>${mults.map(w => ` × <small>${whyText(w)}</small>`).join('')} = <b>×${fmtX(multAt(i))}</b></td></tr>
    <tr><th>요금</th><td>${def.fee}${fees.map(w => ` + <small>${whyText(w)}</small>`).join('')}${def.fanMult ? ` <small>· 이 매장을 좋아하는 드워프는 매출 ×${def.fanMult}</small>` : ''}</td></tr></table>
    ${tags.length ? `<p class="good">${tags.join('<br>')}</p>` : ''}`;
}
function cardDetail(cd, from) {
  const st = game.state.st;
  if (cd.t === 'fitting') { const f = fitDef(cd.id); return `<h3>🔧 ${f.name} <small>${from} · 설비</small></h3><p>${rich(f.text)}</p><p class="dim">${f.on === 'shop' ? '매장' : '문구에 "양옆 1칸"이 있는 지원 건물'}에 달아요. 건물 한 채에 설비는 ${game.engine.fitCap(st)}개예요. ${game.engine.fitCap(st) === 1 ? '설비가 있는 건물에 달면 옛것이 사라져요.' : ''} 한 번 달면 떼어 옮길 수 없어요.</p>`; }
  if (game.isLand(cd)) { const t = tileDef(cd.id); return `<h3>${SP_ICON[cd.id] || '✦'} ${t.name} <small>${from} · ${t.special ? '특수 칸' : '칸'}</small></h3><p>${rich(t.text)}</p><p class="dim">칸 사이의 틈에 끼워 넣어요(0번 칸의 앞은 안 돼요). 한 번 놓으면 옮기지 못해요.</p>`; }
  const def = bldDef(cd.id);
  return `<h3>${def.name} <small>${from} · ${isShop(cd.id) ? `매장 · 요금 ${def.fee}` : '지원 건물'}</small> ${(def.kinds || []).map(k => chip(k)).join('')}</h3><p>${rich(def.text, nowText(cd.id))}</p>
    ${isShop(cd.id) ? `<p class="dim">같은 이름의 매장 위에 놓으면 ★ +1이에요(${game.engine.starCap(st)}개까지).</p>` : '<p class="dim">같은 지원 건물은 한 채만 지을 수 있어요.</p>'}`;
}
function renderDetail() {
  const s = game.state, h = ui.hover || (ui.sel?.type === 'tile' ? { type: 'tile', i: ui.sel.i } : ui.sel?.type === 'card' ? { type: 'hand', h: ui.sel.h } : ui.sel?.type === 'reward' ? { type: 'reward', id: ui.sel.id } : null);
  let html;
  if (h?.type === 'tile' && h.i < s.st.board.length) html = detailTile(h.i);
  else if (h?.type === 'hand' && s.hand[h.h]) html = cardDetail(s.hand[h.h], '패');
  else if (h?.type === 'reward') html = cardDetail({ t: 'tile', id: h.id }, '귀빈의 보상');
  else if (h?.type === 'pack' && s.shop[h.i]) { const p = s.shop[h.i]; html = cardDetail(p.head, `${packDef(p.pack).name}의 대표`) + `<p class="dim">이 팩을 사면 이 카드와 속의 카드 ${p.inner.length}장을 모두 받아요.</p>`; }
  else if (h?.type === 'guest' && s.guests[h.k]) { const g = game.engine.guest(s.guests[h.k]); html = `<h3>귀빈 ${g.name} <small>웨이브 ${c.guests.waves[h.k]}</small></h3><p>${g.likes.map(k => chip(k, '♥')).join('')}</p><p>버릇: ${g.text}</p><p class="dim">귀빈은 드워프를 다 보낸 뒤에 마지막으로 돌아요. 귀빈이 낸 매출은 ${c.guests.payMult}배예요. 싫어하는 업종이 없어요.</p>`; }
  else if (h?.type === 'dwarf') {
    const d = ui.play ? (ui.play.out.dwarf.guest ? ui.play.out.dwarf : ui.play.out.offer[h.i]) : s.hand3[h.i];
    if (d) {
      const t = game.engine.tastes(s.st, ui.info, d);
      html = `<h3>${d.guest ? '👑' : '🧔'} ${d.name} ${traitBadge(d)}</h3><p>${d.likes.map(k => chip(k, '♥')).join('')} ${d.dislike ? chip(d.dislike, '✕') : ''}</p>
        ${d.trait ? `<p>${rich(traitOf(d.trait).text)}</p>` : d.guest ? `<p>${d.text}</p>` : ''}
        <p>보드에 좋아하는 매장 <b>${t.liked.filter(Boolean).length}곳</b>, 싫어하는 매장 <b>${t.disliked.filter(Boolean).length}곳</b></p>
        <p class="dim">좋아하는 매장을 이용하면 만족도 +1과 피로 +1, 싫어하는 매장이면 만족도가 1 내려요. 기본 바퀴를 다 돈 뒤 만족도가 추가 바퀴의 값(3, 6, 12, 24…) 이상이면 그만큼 내고 한 바퀴를 더 돌아요.</p>`;
    }
  }
  if (!html) html = '<h3>살펴보기</h3><p class="dim">건물, 카드, 팩, 드워프, 귀빈에 마우스를 올리면 여기에 풀이가 나와요. 지원 건물은 닿는 칸이 보드에 밝혀져요. 색이 다른 칸은 특수 칸이에요.</p>';
  $('detail').innerHTML = html;
}

// 마우스가 올라간 것에 따라 보드에 표시를 한다. 칸을 다시 그리지 않는다(끌기가 끊기지 않게).
function applyHighlights() {
  const s = game.state, st = s.st, p = ui.info, h = ui.hover || (ui.sel?.type === 'tile' ? { type: 'tile', i: ui.sel.i } : null);
  const tiles = [...document.querySelectorAll('#board .tile')];
  const d = h?.type === 'dwarf' ? (ui.play ? (ui.play.out.dwarf.guest ? ui.play.out.dwarf : ui.play.out.offer[h.i]) : s.hand3[h.i]) : h?.type === 'guest' && s.guests[h.k] ? game.engine.guest(s.guests[h.k]) : ui.play ? ui.play.out.dwarf : null;
  const t = d ? game.engine.tastes(st, p, d) : null;
  const reach = h?.type === 'tile' && st.board[h.i] && !isShop(st.board[h.i]) ? game.engine.reach(st, h.i) : [];
  tiles.forEach((el, i) => {
    el.classList.remove('hl-target', 'hl-self', 'sel', 'like', 'dislike');
    const like = t && t.liked[i], dis = t && t.disliked[i];
    el.querySelector('.taste').textContent = like ? '♥' : dis ? '✕' : '';
    if (like) el.classList.add('like'); else if (dis) el.classList.add('dislike');
    if (h?.type === 'tile' && h.i === i) el.classList.add('hl-self');
    if (reach.includes(i)) el.classList.add('hl-target');
    if (ui.sel?.type === 'tile' && ui.sel.i === i) el.classList.add('sel');
  });
}

// ── 놓기 전의 미리 보기 ──────────────────────────────────────
function hint(el, text, cls = '') {
  const h = $('hint');
  if (!el || !text) { h.hidden = true; return; }
  const r = el.getBoundingClientRect(), a = $('app').getBoundingClientRect();
  h.textContent = text; h.className = cls; h.hidden = false;
  h.style.left = Math.max(150, Math.min(a.width - 150, r.left - a.left + r.width / 2)) + 'px'; h.style.top = r.top - a.top - 6 + 'px';
}
function clearPreview() {
  document.querySelectorAll('#board .bld').forEach(b => { b.style.transform = ''; b.classList.remove('shifting'); });
  document.querySelectorAll('#board .tile.incoming, #board .tile.over, #board .tile.willshift, #board .tile.doomed').forEach(t => t.classList.remove('incoming', 'over', 'willshift', 'doomed'));
  document.querySelectorAll('#board .gap.hot').forEach(g => g.classList.remove('hot'));
  document.querySelector('#fx .ghost')?.remove();
  hint(null);
}
const posOfGap = g => g || game.state.st.board.length;   // 칸을 끼워 넣을 자리: 0번 틈은 마지막 칸의 뒤다
// 틈 위에 올렸을 때: 밀릴 건물 전부가 움직일 방향으로 반 칸쯤 비켜나고, 벌어진 자리에 놓을 건물이 흐리게 보인다
function previewGap(g) {
  clearPreview();
  const s = game.state, what = held(), gapEl = document.querySelector(`#board .gap[data-gap="${g}"]`), m = mode();
  if (!what || !gapEl || !m) return;
  if (m === 'land') {   // 새 칸: 그 뒤의 칸들이 밀린다
    const pos = posOfGap(g); gapEl.classList.add('hot');
    for (let j = pos; j < s.st.board.length; j++) tileEl(j)?.classList.add('willshift');
    return hint(gapEl, `새 칸 ${tileDef(heldCard().id).name}: ${pos === s.st.board.length ? '마지막 칸의 뒤' : `${pos - 1}번과 ${pos}번의 사이`}. 놓으면 옮기지 못해요.`, 'warn');
  }
  const card = heldCard(), op = card ? { type: 'insert', gap: g, id: card.id } : { type: 'insert', gap: g, from: what.i };
  const r = game.simulate(op);
  if (r.illegal) { if (card) hint(gapEl, r.illegal === '빈 칸이 없다' ? '빈 칸이 없어요. 겹치거나 바꿔 지을 수 있어요.' : '같은 지원 건물은 한 채만 지을 수 있어요.', 'bad'); return; }
  gapEl.classList.add('hot');
  const movedUid = card ? s.st.nextUid : s.st.uid[what.i];
  const dest = r.uid.indexOf(movedUid);
  r.uid.forEach((u, j) => {
    if (!u || u === movedUid) return;
    const from = s.st.uid.indexOf(u); if (from === j || from < 0) return;
    const a = centerOf(tileEl(from)), b = centerOf(tileEl(j)), el = tileEl(from).querySelector('.bld');
    if (el) { el.style.transform = `translate(${(b.x - a.x) / 2}px, ${(b.y - a.y) / 2}px)`; el.classList.add('shifting'); }
    if (s.st.tiles[j]) tileEl(j).classList.add('incoming');   // 특수 칸으로 밀려 들어간다: 능력이 바뀐다
  });
  if (dest >= 0) {
    const ghost = document.createElement('div');
    ghost.className = 'ghost'; ghost.textContent = bldName(card ? card.id : s.st.board[what.i]);
    ghost.style.left = gapEl.style.left; ghost.style.top = gapEl.style.top;
    $('fx').appendChild(ghost);
    if (s.st.tiles[dest]) tileEl(dest).classList.add('incoming');
    hint(gapEl, `끼워 넣기 → ${dest}번 칸${s.st.tiles[dest] ? ` (${tileDef(s.st.tiles[dest]).name})` : ''}`);
  }
}
// 칸 위에 올렸을 때: 무슨 일이 일어날지
function previewTile(i) {
  clearPreview();
  const s = game.state, st = s.st, what = held(), el = tileEl(i), m = mode();
  if (!what || !el || !m) return;
  if (m === 'land') return hint(el, '칸은 칸 사이의 틈(●)에 끼워 넣어요.');
  if (what.type === 'tile') { if (what.i !== i) { el.classList.add('over'); hint(el, st.board[i] ? '자리 바꾸기' : '옮기기'); } return; }
  const card = heldCard();
  el.classList.add('over');
  if (m === 'fit') {
    const r = game.simulate({ type: 'attach', tile: i, fitting: card.id });
    if (r.illegal === '덮을 설비를 골라야 한다') return hint(el, '설비가 가득 찼어요. 놓으면 덮을 설비를 골라요.', 'warn');
    if (r.illegal) return hint(el, r.illegal === '같은 설비가 이미 있다' ? '같은 설비가 이미 달려 있어요.' : r.illegal === '빈 칸이다' ? '설비는 건물에 달아요.' : fitDef(card.id).on === 'shop' ? '매장에만 달 수 있어요.' : '"양옆 1칸"이 있는 지원 건물에만 달 수 있어요.', 'bad');
    const old = game.engine.fitCap(st) === 1 && st.fit[i][0];
    return hint(el, old ? `달기: ${josa(fitDef(old).name, '을', '를')} 덮어요(사라져요).` : `${bldName(st.board[i])}에 달기`, old ? 'warn' : 'good');
  }
  const op = game.cardOp(card.id, i), r = game.simulate(op);
  if (op.type === 'build') hint(el, r.illegal ? '같은 지원 건물은 한 채만 지을 수 있어요.' : '짓기', r.illegal ? 'bad' : '');
  else if (op.type === 'overlap') hint(el, r.illegal ? '★이 가득 찼어요.' : '겹치기: ★ +1', r.illegal ? 'bad' : 'good');
  else if (r.illegal) hint(el, '같은 지원 건물은 한 채만 지을 수 있어요.', 'bad');
  else { el.classList.add('doomed'); hint(el, `바꿔 짓기: ${josa(bldName(st.board[i]), '이', '가')} 철거돼요.${lossText(i)}`, 'warn'); }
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
  const traitCount = data.traits.map(t => `<span class="trait" title="${t.text}">${t.name}</span> ${s.deck.filter(d => d.trait === t.id).length}`).join(' · ');
  return `<h3>귀빈</h3><ul class="guests">${s.guests.map((id, k) => `<li>${guestLine(game.engine.guest(id), c.guests.waves[k])}</li>`).join('')}</ul>
    <p class="dim">귀빈은 그 웨이브의 드워프를 다 보낸 뒤에 마지막으로 돌아요. 매출이 ${c.guests.payMult}배예요. 웨이브 ${c.guests.rewardWaves.join(', ')}의 귀빈은 추가 바퀴를 돈 횟수만큼(셋까지) 특수 칸 후보를 주고, 그 웨이브를 통과하면 상점의 단계가 올라요.</p>
    <table class="targets"><tr><th>웨이브</th>${data.waves.map((x, w) => `<td class="${cur(w)}">${w + 1}${c.guests.waves.includes(w + 1) ? '👑' : ''}</td>`).join('')}</tr>
      <tr><th>최소 환전액</th>${data.waves.map((_, w) => `<td class="${cur(w)}">${short(game.minOf(w))}</td>`).join('')}</tr>
      <tr><th>시장이 기부를 청한다</th>${data.waves.map((x, w) => `<td class="${cur(w)}">${game.sw.donation && c.donation.waves.includes(w + 1) ? '청한다' : ''}</td>`).join('')}</tr></table>
    <h3>덱 ${s.deck.length}마리</h3>
    <table class="deckbars"><tr><th>업종</th><th>좋아하는 드워프</th><th>싫어하는 드워프</th></tr>${rows}</table>
    <p>특성: ${traitCount}</p>
    <details><summary>카드 ${s.deck.length}장 펼쳐 보기</summary><div class="deckgrid">${s.deck.map(d =>
      `<div class="mini"><b>${d.name}</b>${traitBadge(d)}<span>${d.likes.map(k => chip(k, '♥')).join('')}</span><span>${chip(d.dislike, '✕')}</span></div>`).join('')}</div></details>`;
}
// 특혜 도감: 등급마다 어떤 특혜가 있는지. 기부하기 전에도 볼 수 있다
function codexHTML() {
  const s = game.state, T = game.minOf(Math.min(s.wave, WAVES - 1));
  return `<h2>특혜 도감 <small>기부하면 그 등급의 특혜 가운데 아직 받지 않은 것 하나가 무작위로 나와요. 특혜는 판이 끝날 때까지 가요.</small></h2>
    ${c.donation.tiers.map(t => `<h3 class="pg g${t.grade}">${PERK_GRADE[t.grade]} <small>기부 "${t.name}": 그 웨이브의 최소 환전액의 ${t.mult}배 (이번 웨이브라면 ${won(Math.round(T * t.mult))})</small></h3>
      <div class="perks">${data.perks.filter(p => p.grade === t.grade).map(p => `<div class="perkcard g${p.grade} ${s.st.perks.includes(p.id) ? 'got' : ''}"><b>${p.name}</b>${s.st.perks.includes(p.id) ? '<em>받음</em>' : ''}<p>${p.text}</p></div>`).join('')}</div>`).join('')}
    <p class="dim">시장은 웨이브 ${c.donation.waves.join(', ')}의 판정을 통과하면 기부를 청해요. 낼 수 있는 돈은 그 웨이브의 매출에서 최소 환전액을 뺀 만큼까지예요. 거절해도 벌은 없어요.</p>`;
}
// 팩의 몫 (규칙 3.2절의 표). 값, 몫, 조건이 모두 보인다
function oddsHTML(i) {
  const s = game.state, p = s.shop[i], def = packDef(p.pack), level = s.level;
  const cands = data.packs.filter(x => x.grade === def.grade && (!x.minShopLevel || level >= x.minShopLevel)), sum = cands.reduce((a, x) => a + x.weight, 0);
  const pct = (v, total) => `${Math.round(1000 * v / total) / 10}`;
  const iw = def.innerWeights, isum = Object.values(iw).reduce((a, b) => a + b, 0), nInner = def.grade === 'G' ? game.sw.premiumPackCards - 1 : def.inner;
  const third = c.shop.thirdSlot;
  return `<h2>${def.name} <small>${GRADE[def.grade]} 팩 · 값 ${tk(c.shop.prices[def.grade])}${game.sw.surcharge ? ` (같은 정비의 둘째 팩 +${game.sw.surcharge}, 셋째 팩 +${game.sw.surcharge * 2})` : ''}</small></h2>
    <table class="oddst"><tr><th>겉의 대표</th><td>${DRAW[def.head]}</td></tr>
      <tr><th>속 ${nInner}장</th><td>한 장마다 ${Object.entries(iw).map(([k, v]) => `${DRAW[k].replace('이번 분기의 ', '')} <b>${pct(v, isum)}</b>`).join(', ')} <small>(100장에 몇 장)</small></td></tr>
      <tr><th>${GRADE[def.grade]} 팩 가운데 이 팩의 몫</th><td>${cands.map(x => `${x.name} <b>${pct(x.weight, sum)}</b>`).join(', ')} <small>(상점 ${level}단계)</small></td></tr></table>
    <p class="dim">매장은 16곳에서 고르게 나오고 겹칠 수 있어요. 지원 건물은 보드에 없는 것 가운데서 나오고, 같은 정비의 상점 안에서는 같은 지원 건물이 한 장만 나와요. 설비는 12가지에서 고르게 나와요. 특수 칸은 이 판에 아직 나오지 않은 것 가운데서 나와요. 속은 팩이 깔릴 때 정해져 있어요.</p>
    <h3>상점의 자리</h3><p>첫째 자리는 일반 팩, 둘째 자리는 고급 팩이에요. 셋째 자리는 상점의 단계에 따라 등급을 뽑아요.</p>
    <table class="oddst"><tr><th>상점의 단계</th>${Object.keys(GRADE).map(g => `<th>${GRADE[g]}</th>`).join('')}</tr>
      ${Object.keys(third).map(l => `<tr class="${+l === level ? 'cur' : ''}"><th>${l}단계${+l === level ? ' (지금)' : ''}</th>${Object.keys(GRADE).map(g => `<td>${third[l][g]}</td>`).join('')}</tr>`).join('')}</table>
    <div class="mfoot"><button data-act="close">닫기</button></div>`;
}
const openCard = (cd, k, extra = '') => `<div class="flip" style="animation-delay:${k * 0.45}s" ${extra}><div class="card ${cardClass(cd)}">${cardInner(cd, builtTag(cd))}</div></div>`;
function exchangeHTML() {
  const s = game.state, e = s.end, x = e.exchange, T = x.minExchange, d = e.donation && e.donation.tier ? e.donation : null;
  const TAGS = ['필수!', '+1장 덤!', '인기!', '최고의 가치!'];
  let ladder;
  if (x.nextStepAt) {
    const k = Math.round(Math.log2(x.nextStepAt / T)) - 1, rows = [];
    for (let j = Math.max(k + 1, 3); j >= 0; j--) rows.push(`<div class="step ${j === k ? 'on' : j < k ? 'done' : ''}"><span class="amt">${won(T * Math.pow(2, j))} <small>최소 환전액의 ${Math.pow(2, j)}배</small></span>
      <span class="get">🎟 ${x.base + j * c.exchange.bonusPerDoubling}장</span><em class="tag t${Math.min(j, 3)}">${TAGS[Math.min(j, 3)]}</em>${j === k ? '<b class="here">◀ 번 돈이 닿은 단</b>' : ''}</div>`);
    ladder = `<div class="ladder">${rows.join('')}</div><p>다음 단(${won(x.nextStepAt)})까지 <b class="num">${won(x.nextStepAt - x.exchanged)}</b> 남았어요. 두 배마다 한 장이고 끝이 없어요.</p>`;
  } else ladder = `<div class="ladder"><div class="step on"><span class="amt">최소 환전액 ${won(T)}마다</span><span class="get">🎟 ${x.base}장</span><em class="tag t0">번 만큼!</em></div></div><p>${won(x.exchanged)} ÷ ${won(T)} × ${x.base}장 = <b class="num">${x.coupons}장</b> (소수 버림)</p>`;
  const next = e.reward ? '' : c.guests.rewardWaves.includes(s.wave + 1) && s.guestRun ? (game.engine.guestReward(s.wave + 1, s.guestRun.extraLaps) ? '귀빈의 보상 받기' : '다음 정비로') : '다음 정비로';
  return `<h2>환전 <small>${wavePlain()} · 매출은 통째로 환전되고 손에는 상품권이 남아요</small></h2>${mayor('자네, 내 덕분에 여기서 장사하는데 많이 벌었다면서?')}
    <div class="exch"><div class="exsum"><div><label>이번 웨이브의 매출</label><b>${won(e.sales)}</b></div>${d ? `<div><label>기부 (${d.name})</label><b>− ${won(d.cost)}</b></div>` : ''}
      <div><label>환전하는 돈</label><b class="num">${won(x.exchanged)}</b></div><div class="gotc"><label>받는 상품권</label><b>🎟 +${x.coupons}장</b><small>쥔 상품권 ${x.couponsAfter}장</small></div></div>
      <div>${ladder}</div></div>
    ${e.levelUp ? `<p class="good lvl">🏪 귀빈 웨이브를 넘겼어요. 시장의 상점이 <b>${s.level}단계</b>가 됐어요. 셋째 자리에 더 좋은 팩이 자주 나와요.</p>` : ''}
    ${c.guests.rewardWaves.includes(s.wave + 1) && s.guestRun ? `<p>${s.guestRun.extraLaps > 0 ? `👑 귀빈 ${josa(s.guestRun.name, '이', '가')} 추가 바퀴를 ${s.guestRun.extraLaps}번 돌았어요. 특수 칸 후보가 ${Math.min(c.guests.rewardMax, s.guestRun.extraLaps)}장 나와요.` : `👑 귀빈 ${josa(s.guestRun.name, '이', '가')} 추가 바퀴를 돌지 못했어요. 특수 칸은 없어요.`}</p>` : ''}
    <p class="fine">상품권은 이 게임 안에서만 쓰는 것이에요. 실제 결제는 없어요.</p>
    <div class="mfoot"><button class="primary" data-act="proceed">${next}</button></div>`;
}
function donateHTML() {
  const s = game.state, e = s.end, T = e.min, room = e.sales - T;
  const plain = game.engine.exchange(s.st, s.wave + 1, e.sales, null).coupons;
  return `<h2>기부 <small>${wavePlain()} · 분기마다 한 번</small></h2>${mayor('우리 시의 발전을 위해 성의를 좀 보이게.')}
    <p>이번 웨이브의 매출 <b class="num">${won(e.sales)}</b> − 최소 환전액 ${won(T)} = 낼 수 있는 돈 <b class="num">${won(room)}</b>. 하나만 고르거나 거절해요. 기부하지 않으면 환전은 ${tk(plain)}이에요.</p>
    <div class="tiers">${e.options.map(o => { const t = c.donation.tiers.find(x => x.id === o.id), after = o.affordable ? game.engine.exchange(s.st, s.wave + 1, e.sales, o.id).coupons : null;
      const left = data.perks.filter(p => p.grade === o.grade && !s.st.perks.includes(p.id)).length;
      return `<div class="tier g${o.grade} ${o.affordable ? '' : 'off'}"><b class="tn">${t.name}</b><div class="tc">${won(o.cost)}</div><small>최소 환전액의 ${t.mult}배</small>
        <div class="tg"><span class="q">?</span> ${PERK_GRADE[o.grade]} 한 장</div><small>아직 받지 않은 ${left}가지 가운데 하나. 무엇이 나올지는 미리 알 수 없어요.</small>
        ${o.affordable ? `<small>기부한 뒤의 환전: ${tk(after)}</small><button class="primary" data-act="donate" data-tier="${o.id}">${t.name} 내기</button>` : `<small class="bad">${won(o.cost - room)} 모자라요</small><button disabled>낼 수 없어요</button>`}</div>`; }).join('')}</div>
    <p class="dim">기부한 돈은 환전하는 돈에서 빠져요. 총매출(점수)에는 그대로 들어 있어요. 거절해도 벌은 없어요.</p>
    <div class="mfoot"><button data-act="codex">특혜 도감 보기</button><button data-act="donate">거절</button></div>`;
}
function perkHTML() {
  const s = game.state, e = s.end, pk = e.perk, big = e.donation.grade === 3;
  const card = (id, k, pickable) => { const p = perkDef(id); return `<div class="flip" style="animation-delay:${0.25 + k * 0.3}s"><div class="perkcard big g${p.grade}" ${pickable ? `data-act="choosePerk" data-id="${id}"` : ''}><small>${PERK_GRADE[p.grade]}</small><b>${p.name}</b><p>${p.text}</p>${pickable ? '<button class="primary">이 특혜 받기</button>' : ''}</div></div>`; };
  const star = pk.chosen === 'far_bonus' ? (pk.starTo >= 0 ? `<p class="good">${pk.starTo}번 칸의 ${bldName(s.st.board[pk.starTo])}에 ★ +1.</p>` : '<p class="dim">★이 하나 이상인 매장이 없어서 덤은 없어요.</p>') : '';
  return `<h2>특혜 <small>${e.donation.name} ${won(e.donation.cost)}</small></h2>${mayor(big ? '역시 통이 크군. 자네 같은 사람을 위한 제도가 하나 있네.' : '고맙네. 자네 몫으로 하나 마련해 두었네.')}
    <div class="opened">${pk.chosen ? card(pk.chosen, 0, false) : pk.offer.map((id, k) => card(id, k, true)).join('')}</div>
    ${pk.chosen ? `${star}${pk.cards ? `<p class="good">빈 부지 ${pk.cards}장이 패에 들어왔어요.</p>` : ''}<div class="mfoot"><button class="primary" data-act="proceed">환전하러 가기</button></div>` : '<p class="dim">둘 가운데 하나를 골라요.</p>'}`;
}

const sel = (key, opts) => `<select data-setv="${key}">${opts.map(([v, label], k) => `<option value="${k}" ${settings[key] === v ? 'selected' : ''}>${label}${k === 0 ? ' (기본)' : ''}</option>`).join('')}</select>`;
const chk = (key, label, note) => `<label class="sw"><input type="checkbox" data-set="${key}" ${settings[key] ? 'checked' : ''}> <b>${label}</b> <small>${note}</small></label>`;

function renderModal() {
  const m = $('modal'), s = game.state;
  const auto = s.phase === 'over' ? 'over' : s.phase === 'intro' ? 'intro' : ['donate', 'perk', 'exchange'].includes(s.phase) ? s.phase : null;
  const kind = ui.modal && ui.modal !== 'intro' ? ui.modal : auto;
  if (!kind) { m.innerHTML = ''; m.className = ''; return; }
  m.className = 'open';
  let h = '';
  if (kind === 'intro' || kind === 'deck') {
    const intro = s.phase === 'intro';
    h = `<h2>${intro ? '판 시작' : '덱 · 귀빈'} <small>상품권 ${s.st.coupons}장 · 보드 ${s.st.board.length}칸</small></h2>
      ${intro ? `${mayor('이 거리에서 장사하고 싶다고? 좋네. 다만 여기서는 내 상품권만 통하네.')}<p>거리에 건물을 짓고, 드워프가 그 거리를 돌며 매장마다 돈을 내요. 분기 셋, 웨이브 ${WAVES}번이에요. 웨이브마다 <b>그 웨이브의 매출이 시장의 최소 환전액 이상</b>이면 통과이고, 모자라면 쫓겨나요. 매출은 웨이브가 끝나면 통째로 환전돼서 손에는 상품권이 남고, 상품권으로 시장의 상점에서 팩을 사요. 총매출이 점수예요.</p>` : ''}
      ${runInfoHTML()}
      <div class="mfoot">${intro ? '<button data-act="settings">설정 · 시험용 스위치</button><button data-act="codex">특혜 도감</button><button class="primary" data-act="begin">정비 시작</button>' : '<button data-act="close">닫기</button>'}</div>`;
  } else if (kind === 'codex') h = `${codexHTML()}<div class="mfoot"><button data-act="close">닫기</button></div>`;
  else if (kind === 'odds') h = oddsHTML(ui.odds);
  else if (kind === 'open') {
    const o = ui.open;
    h = `<h2>${o.name} <small>${o.pick ? '한 장을 골라요. 나머지는 사라져요.' : '대표와 속의 카드를 모두 받아요.'} 누르면 바로 다 펼쳐요.</small></h2>
      <div class="opened">${o.cards.map((cd, k) => openCard(cd, k, o.pick ? `data-act="pickCard" data-k="${k}"` : '')).join('')}</div>
      <div class="mfoot">${o.pick ? '<span class="dim">받을 카드를 눌러 주세요.</span>' : '<button class="primary" data-act="closeOpen">받기</button>'}</div>`;
  } else if (kind === 'ask') {
    const a = ui.ask, st = s.st;
    if (a.kind === 'drop') h = `<h2>덮을 설비를 골라요 <small>${bldName(st.board[a.tile])} · 건물마다 설비는 ${game.engine.fitCap(st)}개까지예요</small></h2>
      <p>${josa(fitDef(s.hand[a.h].id).name, '을', '를')} 달면 고른 설비가 사라져요.</p>
      <div class="mfoot left">${st.fit[a.tile].map(f => `<button data-act="askDrop" data-f="${f}">${josa(fitDef(f).name, '을', '를')} 덮기</button>`).join('')}<button data-act="askCancel">그만두기</button></div>`;
    else {
      const i = a.tile, others = st.board.map((b, j) => j).filter(j => j !== i && st.board[j] && isShop(st.board[j]));
      const to = a.to, cap = game.engine.starCap(st);
      h = `<h2>이전 등록소 <small>${i}번 칸의 ${josa(bldName(st.board[i]), '을', '를')} ${a.kind === 'card' ? `헐고 ${josa(bldName(s.hand[a.h].id), '을', '를')} 지어요` : '철거해요'}</small></h2>
        <p>철거하는 매장의 ★${st.stars[i] ? ` ${st.stars[i]}개` : '(없음)'}과 설비${st.fit[i].length ? `(${st.fit[i].map(f => fitDef(f).name).join(', ')})` : '(없음)'}를 다른 매장 하나에 옮길 수 있어요. 키운 배율은 옮기지 않아요.</p>
        <div class="sw"><label class="inl0"><input type="checkbox" data-ask="stars" ${a.stars ? 'checked' : ''} ${st.stars[i] ? '' : 'disabled'}> ★을 옮긴다</label> <label class="inl"><input type="checkbox" data-ask="fitting" ${a.fitting ? 'checked' : ''} ${st.fit[i].length ? '' : 'disabled'}> 설비를 옮긴다</label></div>
        <p>받는 매장:</p><div class="tolist">${others.map(j => `<button class="${to === j ? 'on' : ''}" data-act="askTo" data-j="${j}">${j}번 ${bldName(st.board[j])}${'★'.repeat(st.stars[j])}${st.fit[j].length ? ` 🔧${st.fit[j].map(f => fitDef(f).name).join(', ')}` : ''}</button>`).join('')}</div>
        ${to != null ? `<p class="good">${j2(to, i, a, cap)}</p>` : ''}
        <div class="mfoot"><button data-act="askCancel">그만두기</button><button data-act="askGo" data-move="0">옮기지 않고 ${a.kind === 'card' ? '바꿔 짓기' : '철거'}</button><button class="primary" data-act="askGo" data-move="1" ${to != null && (a.stars || a.fitting) ? '' : 'disabled'}>옮기고 ${a.kind === 'card' ? '바꿔 짓기' : '철거'}</button></div>`;
    }
  } else if (kind === 'donate') h = donateHTML();
  else if (kind === 'perk') h = perkHTML();
  else if (kind === 'exchange') h = exchangeHTML();
  else if (kind === 'settings') {
    h = `<h2>설정 · 시험용 스위치 <small>스위치는 판을 시작할 때만 바뀌어요. 첫 줄이 규칙 문서의 기본이에요.</small></h2>
      <div class="swgrid">${SWITCHES.map(([key, label, opts]) => `<div class="sw ${settings[key] !== DEFAULTS[key] ? 'changed' : ''}"><b>${label}</b> ${sel(key, opts)}</div>`).join('')}</div>
      <div class="sw"><button data-act="resetSwitches" class="mini-btn">스위치를 모두 기본으로</button> <small>귀빈의 버릇과 그 밖의 모든 목록은 스위치가 아니라 데이터 파일(data/yolodwarf4_data.json)을 고치면 바뀌어요.</small></div>
      <div class="sw two">${chk('preview', '예상 매출 미리보기', '드워프를 고를 때 예상 매출을 보여 줘요(규칙 밖의 편의).')}${chk('autoSkip', '계속 결과만 보기', '드워프가 도는 것을 건너뛰어요.')}</div>
      <div class="sw"><b>난수 씨앗</b> <input id="seed-in" value="${s.seed}" spellcheck="false"> <button data-act="seedGo">이 씨앗으로 새 판</button> <button data-act="seedRandom">무작위 새 판</button></div>
      <div class="mfoot"><button data-act="close">닫기</button></div>`;
  } else if (kind === 'over') {
    const last = s.results[s.results.length - 1], st = s.st;
    const rows = s.results.map(w => `<tr class="${w.passed ? '' : 'bad'}"><td>${w.wave + 1}${c.guests.waves.includes(w.wave + 1) ? '👑' : ''}</td><td>${won(w.min)}</td><td><b>${won(w.sales)}</b></td>
      <td>${w.passed ? `${(w.sales / w.min).toFixed(1)}배` : '모자람'}</td><td>${w.coupons != null ? `+${w.coupons}` : '-'}</td><td class="l">${w.tier ? `${w.tier} ${won(w.donated)} → ${w.perk}` : ''}</td>
      <td class="l">${w.sends.map(x => `${x.name} ${won(x.sales)}(${x.laps}바퀴)`).join(' · ')}${w.guest ? ` · 👑${w.guest.name} ${won(w.guest.sales)}(추가 ${w.guest.extraLaps})` : ''}</td></tr>`).join('');
    const endBoard = st.board.map((b, i) => `<span class="eb ${b ? (isShop(b) ? 'shop' : 'support') : 'none'}">${i}. ${b ? `${bldName(b)}${'★'.repeat(st.stars[i])}${isShop(b) ? ` +${fmtMult(st.grow[i])}` : ''}${st.fit[i].length ? ` 🔧${st.fit[i].map(f => fitDef(f).name).join(',')}` : ''}` : '빈 칸'}${st.tiles[i] ? ` [${tileDef(st.tiles[i]).name}]` : ''}</span>`).join('');
    h = `<h2>${s.outcome === 'clear' ? `🎉 완주! 웨이브 ${WAVES}개를 모두 통과했어요` : `${wavePlain()}에서 쫓겨났어요 <small>${last ? `최소 환전액에 ${won(last.min - last.sales)} 모자랐어요.` : ''}</small>`}</h2>
      ${s.outcome === 'clear' ? '' : mayor('유감이네. 이 자리는 다른 사람에게 주겠네.')}
      <div class="records">
        <div><label>총매출 (점수)</label><b class="big">${won(s.total)}</b></div>
        <div><label>닿은 곳</label><b>${s.outcome === 'clear' ? '완주' : `${wavePlain()} / ${WAVES}`}</b></div>
        <div><label>한 번의 이용에서 올린 최고 매출</label><b>${won(s.bestPay ? s.bestPay.pay : 0)}</b></div>
        <div><label>최다 바퀴</label><b>${s.maxLaps}바퀴</b></div>
        <div><label>받은 특혜</label><b class="smallb">${st.perks.map(id => perkDef(id).name).join(', ') || '-'}</b></div></div>
      <div class="resultwrap"><table class="result"><tr><th>웨이브</th><th>최소 환전액</th><th>매출</th><th>몇 배</th><th>상품권</th><th>기부와 특혜</th><th>보낸 드워프와 귀빈</th></tr>${rows}</table></div>
      <h3>끝의 보드 <small>${st.board.length}칸 · 이름 뒤의 +는 키운 배율</small></h3><div class="endboard">${endBoard}</div>
      ${ui.copyText != null ? `<textarea id="copy-out" readonly>${ui.copyText.replace(/</g, '&lt;')}</textarea>` : ''}
      <div class="mfoot"><span class="dim">씨앗 ${s.seed}</span><button data-act="copyRecord">기록 복사 (JSON)</button><button data-act="sameSeed">같은 씨앗으로 다시</button><button class="primary" data-act="restart">다시 하기</button></div>`;
  }
  m.innerHTML = `<div class="sheet ${kind}">${h}</div>`;
}
// 이전 등록소: 옮기면 받는 매장이 어떻게 되는지
function j2(to, from, a, cap) {
  const st = game.state.st, parts = [];
  if (a.stars && st.stars[from]) { const sum = st.stars[to] + st.stars[from]; parts.push(`★ ${st.stars[to]} → ${Math.min(cap, sum)}${sum > cap ? ` (한도를 넘는 ${sum - cap}개는 버려져요)` : ''}`); }
  if (a.fitting && st.fit[from].length) parts.push(`설비 → ${st.fit[from].map(f => fitDef(f).name).join(', ')}${st.fit[to].length ? ` (${st.fit[to].map(f => fitDef(f).name).join(', ')}은(는) 덮여서 사라져요)` : ''}`);
  return `${to}번 ${bldName(st.board[to])}: ${parts.join(' · ') || '옮길 것을 골라 주세요.'}`;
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
const stackChanges = (a, b) => [a.h === b.h ? '' : `${gaugeText(a.h)}→${gaugeText(b.h)}`, diff(SN.tipsy, a.d, b.d), diff(SN.hype, a.y, b.y), diff(SN.fatigue, a.tired, b.tired)].filter(Boolean);
function changes(ev) {
  const a = ev.before, b = ev.after, parts = stackChanges(a, b);
  if (a.sat !== b.sat) parts.push(`만족도 ${a.sat}→${b.sat}${ev.satChange > 0 ? ' ♥' : ev.satChange < 0 ? ' ✕' : ''}${ev.restGain ? ` (휴식 +${ev.restGain})` : ''}`);
  return parts.join(' · ') || '변화 없음';
}
// 합친 배율을 풀어 적는다: "배율 2.4 × VIP 라운지 3 × 단골 3"
const PART = { guest: '귀빈', fan: '단골 매장', regulars_book: '단골 장부', famous: '맛집 인증', open_run: '오픈런', booth: '이벤트 부스', hall: '명예의 전당', night: '야간 개장' };
function partsText(ev) {
  const list = [...(ev.base10 !== 10 ? [`배율 ${fmtMult(ev.base10)}`] : []), ...ev.parts.map(p => `${p.by ? bldName(p.by) : PART[p.label] || p.label} ${p.x}`), ...(ev.den !== 1 ? [`대학교 ÷${ev.den}`] : [])];
  return list.length > 1 ? list.join(' × ') : '';
}

// ── 재생: 엔진이 돌려준 기록을 차례로 보여 준다 ───────────────
const TIME = { pass: 60, move: 180, use: 430, skip: 340, grow: 200, lapEnd: 1100, leave: 950 };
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
  p.style.left = Math.max(70, Math.min(fx.offsetWidth - 70, el.offsetLeft + el.offsetWidth / 2)) + 'px';
  const stack = fx.querySelectorAll(`.pop[data-at="${i}"]:not(.growpop)`).length;   // 같은 칸에 연달아 뜨면 조금씩 위로
  p.dataset.at = i;
  p.style.top = el.offsetTop + el.offsetHeight * (cls === 'growpop' ? 0.15 : 0.6) - (cls === 'growpop' ? 0 : (stack % 3) * 24) + 'px';
  const life = 1500 / Math.pow(ui.speed * feverRate(), 0.7);
  p.style.animationDuration = life + 'ms';
  fx.appendChild(p); setTimeout(() => p.remove(), life + 50);
}
function flash(i, cls) {
  const el = tileEl(i);
  if (!el || ui.skip) return;
  el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
}

function applyUse(ev, P) {
  const out = P.out, shop = out.info.shopAt[ev.shopTile];
  P.st = { h: ev.after.h, d: ev.after.d, y: ev.after.y, tired: ev.after.tired }; P.sat = ev.after.sat; P.total = ev.total;
  if (ev.pay > P.bestPay) P.bestPay = ev.pay;
  const before = P.waveSales;
  P.waveSales = out.waveSalesBefore + ev.total;
  const formula = formulaText(ev, SN), parts = partsText(ev);
  const tag = ev.via === 'roundabout' ? ' (회전교차로)' : ev.via === 'again' ? ' (한 번 더)' : '';
  const where = ev.via === 'branch' ? `2호점→${shop.name}` : shop.name + tag;
  const via = ev.via === 'roundabout' ? '<i class="via">↩ 회전교차로</i>' : ev.via === 'branch' ? `<i class="via">2호점 → ${shop.name}</i>` : ev.via === 'again' ? '<i class="via">한 번 더</i>' : '';
  const size = Math.min(44, 16 + 5.5 * Math.log10(ev.pay + 1));
  const satMark = (ev.satChange > 0 ? '<span class="s like">♥ 만족도 +1</span>' : ev.satChange < 0 ? '<span class="s hate">✕ 만족도 −1</span>' : '')
    + (ev.restGain ? `<span class="s rest">💤 ${SN.fatigue} ${ev.restFrom} → 만족도 +${ev.restGain}</span>` : '');
  popup(ev.tile, `${via}<b style="font-size:${size}px">+${won(ev.pay)}</b><span class="f">${formula}</span>${satMark}`, ev.pay >= 50000 ? 'pay huge' : ev.pay >= 2000 ? 'pay big' : 'pay');
  flash(ev.tile, ev.pay >= 10000 ? 'paid-big' : 'paid');
  if (ev.via === 'branch') flash(ev.shopTile, 'paid');
  addLog(`<span class="lt">바퀴${ev.lap} · ${ev.tile}번</span><b>${where}</b><span class="lf">${formula}</span><span class="lp">+${won(ev.pay)}</span>${parts ? `<span class="lx">${parts}</span>` : ''}<span class="ls">${changes(ev)}</span>`);
  if (before < out.target && P.waveSales >= out.target) { toast(`🎯 최소 환전액 ${won(out.target)}을 넘었어요`, 'goal'); addLog(`🎯 이번 웨이브의 매출이 최소 환전액 ${won(out.target)}을 넘었어요`, 'mark'); }
  if (!P.broke && out.bestPayBefore > 0 && ev.pay > out.bestPayBefore) { P.broke = true; toast(`⭐ 한 번의 이용에서 올린 최고 매출 ${won(ev.pay)}`, 'record'); }
}

const SKIP_TEXT = { drunk: '지나침 (만취)', full: '지나침 (포만)', unliked: '좋아하지 않는 매장이라 지나쳐요', vip: '지나침 (VIP 라운지: 좋아하지 않는 매장)', night: '닫혀 있어요 (야간 개장: 기본 바퀴)' };
function applySkip(ev, P) {
  const shop = P.out.info.shopAt[ev.shopTile], why = SKIP_TEXT[ev.skip];
  popup(ev.tile, `<b>🚫 ${why}</b>`, 'refuse');
  flash(ev.tile, 'refused');
  addLog(`<span class="lt">바퀴${ev.lap} · ${ev.tile}번</span><b>${ev.via === 'branch' ? `2호점→${shop.name}` : shop.name}</b><span class="lr">${why}</span><span class="ls">${ev.skip === 'drunk' ? `${SN.tipsy} ${ev.before.d}` : ev.skip === 'full' ? gaugeText(ev.before.h) : ''}</span>`, 'refuse');
}
// 산책로, 버스킹 존: 지나갈 때 스택이 바뀐다. 바뀐 것이 없으면 보여 주지 않는다
function applyPass(ev, P) {
  if (ev.type === 'guide') { popup(ev.tile, '<b>이 바퀴 동안 싫어하는 업종이 없어요</b>', 'passpop'); flash(ev.tile, 'fired'); addLog(`<span class="lt">바퀴${ev.lap} · ${ev.tile}번</span><b>${bldName(game.state.st.board[ev.tile])}</b><span class="ls">이 바퀴 동안 싫어하는 업종이 없어요</span>`, 'passl'); return true; }
  const ch = stackChanges(ev.before, ev.after);
  P.st = { h: ev.after.h, d: ev.after.d, y: ev.after.y, tired: ev.after.tired };
  if (!ch.length) return false;
  popup(ev.tile, `<b>${ch.join('<br>')}</b>`, 'passpop');
  flash(ev.tile, 'paid');
  addLog(`<span class="lt">바퀴${ev.lap} · ${ev.tile}번</span><b>${bldName(game.state.st.board[ev.tile])}</b><span class="ls">${ch.join(' · ')}</span>`, 'passl');
  return true;
}
// 키우는 건물이 일했다: 어느 지원 건물이 어느 매장을 얼마나 키웠는지
function applyGrow(ev, P) {
  const st = game.state.st;
  flash(ev.tile, 'fired');
  for (const ch of ev.changes) {
    P.grow[ch.tile] = ch.now;
    const el = tileEl(ch.tile);
    if (el && !ui.skip) { const ts = el.querySelector('.tstats'); if (ts) ts.innerHTML = tileStats(ch.tile); }
    popup(ch.tile, `<b>${ch.amount ? `배율 +${fmtMult(ch.amount)}` : ''}${ch.capped ? ' 한도!' : ''}</b>`, 'growpop');
    flash(ch.tile, 'grew');
  }
  addLog(`<span class="lt">바퀴${ev.lap} · ${ev.tile}번</span><b>${bldName(st.board[ev.tile])}</b><span class="ls grow">${ev.changes.map(ch => `${bldName(st.board[ch.tile])}(${ch.tile}번) 배율 +${fmtMult(ch.amount)} → 키운 배율 ${fmtMult(ch.now)}${ch.capped ? ' (한도)' : ''}`).join(' · ')}</span>`, 'growl');
}
function applyLapEnd(ev, P) {
  const st = ev.stacksBefore;
  const had = [st.h ? gaugeText(st.h) : '', st.d ? `${SN.tipsy} ${st.d}` : '', st.y ? `${SN.hype} ${st.y}` : '', st.tired ? `${SN.fatigue} ${st.tired}` : ''].filter(Boolean).join(', ');
  const cleared = (had ? `스택이 사라져요 (${had})` : '스택 없음') + (ev.keptHype ? ` · 전광판: ${SN.hype} ${ev.keptHype}은 남아요` : '');
  let line, cls;
  if (ev.result === 'base') { line = `기본 바퀴라 계속 돌아요 (만족도 ${ev.sat})`; cls = 'base'; }
  else if (ev.result === 'extra') { line = `만족도 ${ev.satBefore}에서 ${ev.paid}를 내고 <b>🔥 추가 바퀴!</b> (남은 만족도 ${ev.sat}, 다음 값 ${ev.cost})`; cls = 'extra'; }
  else { line = `만족도 ${ev.sat}, 추가 바퀴의 값 ${ev.needed} → 떠나요`; cls = 'leave'; }
  P.sat = ev.sat; P.cost = ev.cost;
  P.banner = { cls, html: `바퀴 ${ev.lap} 끝<br>${line}` };
  addLog(`<span class="lt">바퀴${ev.lap} 끝</span><span class="ls">${cleared} · ${line.replace(/<[^>]+>/g, '')}</span>`, 'lap ' + cls);
  if (ev.result === 'extra' && !ui.skip) { const b = $('board'); b.classList.remove('burst'); void b.offsetWidth; b.classList.add('burst'); }
}

// 드워프나 귀빈 한 마리의 기록을 재생한다
async function playRun(out) {
  const s = game.state, d = out.dwarf, N = out.info.N;
  const P = ui.play = { out, lap: 1, fever: 0, tile: 0, st: { h: 0, d: 0, y: 0, tired: 0 }, sat: 0, cost: c.extraLapCost.first, total: 0, bestPay: 0, grow: [...out.growBefore], waveSales: out.waveSalesBefore, banner: null, broke: false };
  Object.assign(ui, { playing: true, skip: settings.autoSkip, sel: null, hover: null });
  clearPreview();
  if (d.guest) { toast(`귀빈 ${josa(d.name, '이', '가')} 왔어요.`, 'record'); addLog(`👑 ${wavePlain(out.wave)} · 귀빈 <b>${d.name}</b> (♥ ${d.likes.join(', ')}) · ${d.text} · 매출 ×${c.guests.payMult}`, 'head'); }
  else addLog(`▶ ${wavePlain(out.wave)} · 보내기 ${out.sendIndex + 1}/${out.sends} · <b>${d.name}</b> (♥ ${d.likes.join(', ')} / ✕ ${d.dislike}${d.trait ? ` / ${traitOf(d.trait).name}` : ''})`, 'head');
  render();
  const evs = out.events;
  let k = 0;
  const show = async e => {
    const shown = e.type === 'use' ? (applyUse(e, P), true) : e.type === 'skip' ? (applySkip(e, P), true) : e.type === 'grow' ? (applyGrow(e, P), true) : applyPass(e, P);
    if (!ui.skip && shown) { renderHud(); renderCenter(); renderTop(); await wait(e.type === 'use' ? TIME.use : e.type === 'grow' ? TIME.grow : TIME.skip); }
  };
  while (k < evs.length) {
    const ev = evs[k];
    if (ev.type === 'lapStart') {
      k++;
      Object.assign(P, { lap: ev.lap, cost: ev.cost, sat: ev.sat, st: { h: ev.stacks.h, d: ev.stacks.d, y: ev.stacks.y, tired: 0 } });
      if (ev.extraNo !== P.fever) { P.fever = ev.extraNo; if (!ui.skip) $('board').className = sizeClass(N) + (P.fever ? ` fever f${Math.min(P.fever, 4)}` : ''); }
      if (ev.lap > 1 && !ui.skip) await wait(TIME.pass);
      if (ev.lap > 1) P.banner = P.banner && P.banner.cls === 'extra' ? P.banner : null;
      // 엔진이 알려 준 차례대로 걷는다. 회전교차로에서는 이전 칸들로 돌아가서 다시 걷는다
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
          if (turning) { popup(stepAt.tile, '<b>↩ 이전 칸으로 돌아가요</b>', 'passpop'); flash(stepAt.tile, 'fired'); await wait(TIME.skip); }
        }
        for (const e of here) await show(e);
      }
    } else if (ev.type === 'lapEnd') {
      k++;
      applyLapEnd(ev, P);
      if (!ui.skip) { renderHud(); renderCenter(); renderTop(); await wait(ev.result === 'leave' ? TIME.leave : TIME.lapEnd); }
    } else { k++; await show(ev); }
  }
  addLog(`■ ${d.guest ? '귀빈 ' : ''}${d.name} · ${out.laps}바퀴(추가 ${out.extraLaps}) · 매출 <b>+${won(out.sales)}</b> · 이번 웨이브 ${won(out.waveSalesBefore + out.sales)} / ${won(out.target)}`, 'tail');
  if (ui.skip) toast(`${d.guest ? '귀빈 ' : ''}${d.name}: +${won(out.sales)} (${out.laps}바퀴)`, 'sum');
  if (ui.skip && out.waveSalesBefore < out.target && out.waveSalesBefore + out.sales >= out.target) toast(`🎯 최소 환전액 ${won(out.target)}을 넘었어요`, 'goal');
  Object.assign(ui, { playing: false, play: null, skip: false });
  if (s.phase === 'guest') return playRun(game.runGuest());   // 드워프를 다 보낸 뒤에 귀빈이 마지막으로 돈다
  if (s.phase === 'judge') {
    const j = s.end;
    addLog(`${j.passed ? '✅' : '■'} ${wavePlain()} 판정: 매출 ${won(j.sales)} / 최소 환전액 ${won(j.min)} → ${j.passed ? `통과! ${j.ratio.toFixed(1)}배` : `${won(j.min - j.sales)} 모자라서 쫓겨났어요.`}`, 'mark');
    for (const e of j.events) { const text = judgeEventText(e); toast(text, 'sum'); addLog(`🏗 ${text}`, 'mark'); }
  }
  render();
}

// ── 조작 ────────────────────────────────────────────────────
// 되돌릴 수 없는 버튼은 두 번 눌러야 한다(브라우저 확인 창은 막힌 곳이 있어 쓰지 않는다).
let armed = null;
function twice(key, msg) {
  if (armed && armed.key === key && Date.now() - armed.t < 5000) { armed = null; return true; }
  armed = { key, t: Date.now() }; toast(msg);
  return false;
}
const ILLEGAL = { '★이 가득 찼다': '★이 가득 찼어요.', '같은 지원 건물은 한 채': '같은 지원 건물은 한 채만 지을 수 있어요.', '빈 칸이 없다': '빈 칸이 없어요. 겹치거나 바꿔 지을 수 있어요.', '달 수 없는 건물': '이 건물에는 달 수 없는 설비예요.',
  '같은 설비가 이미 있다': '같은 설비가 이미 달려 있어요.', '빈 칸이다': '설비는 건물에 달아요.', '끼워 넣을 수 없는 자리': '0번 칸의 앞에는 칸을 넣을 수 없어요.' };
const enterPrepLog = () => { const s = game.state; ui.say = null; addLog(`— ${wavePlain()}의 정비 · 상점 ${s.level}단계 · 상품권 ${s.st.coupons}장 · 최소 환전액 ${won(game.minOf(s.wave))}${s.log[s.wave].bank ? ` · 은행 +${s.log[s.wave].bank}장` : ''}`, 'mark'); };

function playCardNow(h, where, extra, before) {
  const s = game.state, r = game.playCard(h, where, extra);
  if (r.illegal) toast(ILLEGAL[r.illegal] || '여기에는 놓을 수 없어요.');
  else addLog(`${s.log[s.wave].used[s.log[s.wave].used.length - 1]}${r.op.type === 'overlap' ? ' · ★ +1' : ''}`, 'prepl');
  ui.sel = null; ui.drag = null; ui.ask = null; if (ui.modal === 'ask') ui.modal = null;
  clearPreview(); render(before);
}
// 들고 있는 것(받은 카드, 보드의 건물, 보상의 특수 칸)을 칸이나 틈에 놓는다
function place(where) {
  const s = game.state, what = held(), m = mode(); if (!what || !m) return;
  const before = snapshot(), card = heldCard();
  const drop = () => { ui.sel = null; ui.drag = null; clearPreview(); render(before); };
  if (what.type === 'reward') {
    if (where.gap == null) { toast('칸은 칸 사이의 틈(●)에 끼워 넣어요.'); return drop(); }
    const pos = posOfGap(where.gap), nm = tileDef(what.id).name;
    if (game.chooseReward(what.id, pos)) { addLog(`👑 특수 칸 ${josa(nm, '을', '를')} ${pos}번 칸 자리에 끼워 넣었어요`, 'mark'); enterPrepLog(); }
    return drop();
  }
  if (card) {
    if (m === 'land') { if (where.gap == null) { toast('칸은 칸 사이의 틈(●)에 끼워 넣어요.'); return drop(); } return playCardNow(what.h, { pos: posOfGap(where.gap) }, {}, before); }
    if (m === 'fit') {
      if (where.tile == null) return drop();
      if (s.st.board[where.tile] && game.needsDrop(where.tile, card.id) && !game.simulate({ type: 'attach', tile: where.tile, fitting: card.id, drop: s.st.fit[where.tile][0] }).illegal) { ui.ask = { kind: 'drop', h: what.h, tile: where.tile }; ui.modal = 'ask'; return drop(); }
      return playCardNow(what.h, where, {}, before);
    }
    if (where.tile != null && game.cardOp(card.id, where.tile).type === 'replace' && game.canTransfer(where.tile) && !game.simulate(game.cardOp(card.id, where.tile)).illegal) {
      ui.ask = { kind: 'card', h: what.h, tile: where.tile, to: null, stars: s.st.stars[where.tile] > 0, fitting: s.st.fit[where.tile].length > 0 }; ui.modal = 'ask'; return drop();
    }
    return playCardNow(what.h, where, {}, before);
  }
  if (where.gap != null) { const nm = bldName(s.st.board[what.i]); if (game.insertFrom(what.i, where.gap)) addLog(`끼워 넣기: ${nm} ${what.i}번 → 틈 ${where.gap}`, 'prepl'); }
  else if (where.tile !== what.i) { const a = s.st.board[what.i], z = s.st.board[where.tile]; if (game.swap(what.i, where.tile)) addLog(`자리 바꾸기: ${bldName(a)} ${what.i}→${where.tile}${z ? `, ${bldName(z)} ${where.tile}→${what.i}` : ''}`, 'prepl'); }
  drop();
}

function act(name, el) {
  const s = game.state;
  switch (name) {
    case 'begin': game.begin(); ui.modal = null; addLog(`— 판 시작 · 상품권 ${s.st.coupons}장 · 귀빈 ${s.guests.map((id, k) => `웨이브 ${c.guests.waves[k]} ${game.engine.guest(id).name}`).join(', ')}`, 'mark'); enterPrepLog(); break;
    case 'close': if (s.phase === 'intro' && ui.modal === 'settings') return newGame(s.seed);   // 판을 시작하기 전이면 바꾼 스위치로 다시 짠다
      ui.modal = s.phase === 'intro' ? 'intro' : null; break;
    case 'deck': ui.modal = s.phase === 'intro' ? 'intro' : 'deck'; break;
    case 'codex': ui.modal = 'codex'; break;
    case 'settings': ui.modal = 'settings'; break;
    case 'odds': ui.odds = +el.dataset.i; ui.modal = 'odds'; break;
    case 'restart': if (s.phase === 'over' || s.phase === 'intro' || twice('restart', '한 번 더 누르면 지금 판을 버리고 새 판을 시작해요')) return newGame();
      return;
    case 'sameSeed': return newGame(s.seed);
    case 'seedGo': { const v = $('seed-in').value.trim(); if (v) return newGame(v); return; }
    case 'seedRandom': return newGame();
    case 'resetSwitches': for (const [key] of SWITCHES) settings[key] = DEFAULTS[key]; store.set('settings', settings); break;
    case 'copyRecord': {
      const text = JSON.stringify(game.record(), null, 1);
      ui.copyText = text;   // 복사가 막힌 곳에서는 아래 글상자에서 골라 복사한다
      const ok = () => toast('기록을 복사했어요.', 'coin');
      const no = () => { toast('아래 글상자의 글을 복사해 주세요.'); const t = $('copy-out'); if (t) { t.focus(); t.select(); } };
      try { navigator.clipboard.writeText(text).then(ok, no); } catch { setTimeout(no, 0); }
      break;
    }
    case 'buy': { const i = +el.dataset.i, p = s.shop[i], r = game.buy(i);
      if (r.illegal) { if (r.illegal === '상품권이 모자라다') { ui.say = '외상은 없네.'; toast(`상품권이 모자라요. ${game.priceOf(i)}장이 있어야 해요.`); } break; }
      ui.say = null; ui.sel = null;
      addLog(`팩을 샀어요: ${packDef(p.pack).name} · 🎟 −${r.price}장 (남은 상품권 ${s.st.coupons}장) · ${r.cards.map(game.cardName).join(', ')}`, 'prepl');
      ui.open = { name: packDef(p.pack).name, cards: r.cards, pick: r.pick }; ui.openAt = Date.now(); ui.openShown = false; ui.modal = 'open'; break; }
    case 'closeOpen': ui.modal = null; ui.open = null; break;
    case 'pickCard': if (game.choosePackCard(+el.dataset.k)) { addLog(`고른 카드: ${game.cardName(s.hand[s.hand.length - 1])}`, 'prepl'); ui.modal = null; ui.open = null; } break;
    case 'pin': if (game.pin(+el.dataset.i)) toast(s.pin != null ? '이 팩을 다음 정비까지 남겨 둬요.' : '남기기를 풀었어요.'); break;
    case 'discard': if (ui.sel?.type === 'card') { const cd = s.hand[ui.sel.h], nm = game.cardName(cd); if (game.discard(ui.sel.h)) addLog(`버리기: ${nm}`, 'prepl');  ui.sel = null; } else toast('버릴 카드를 먼저 골라 주세요.'); break;
    case 'demolish': { const i = +el.dataset.tile, nm = bldName(s.st.board[i]);
      if (game.canTransfer(i)) { ui.ask = { kind: 'demolish', tile: i, to: null, stars: s.st.stars[i] > 0, fitting: s.st.fit[i].length > 0 }; ui.modal = 'ask'; break; }
      if (!twice('demolish' + i, `한 번 더 누르면 ${josa(nm, '을', '를')} 철거해요.${lossText(i)}`)) return;
      { const cp = s.st.coupons; if (game.demolish(i)) { addLog(`철거: ${i}번 ${nm}${s.st.coupons > cp ? ` · 철거 업체 🎟 +${s.st.coupons - cp}장` : ''}`, 'prepl'); ui.sel = null; } }
      break; }
    case 'askTo': ui.ask.to = +el.dataset.j; break;
    case 'askCancel': ui.ask = null; ui.modal = null; break;
    case 'askDrop': { const a = ui.ask; return playCardNow(a.h, { tile: a.tile }, { drop: el.dataset.f }, snapshot()); }
    case 'askGo': { const a = ui.ask, tr = el.dataset.move === '1' ? { to: a.to, stars: a.stars, fitting: a.fitting } : null;
      if (a.kind === 'card') return playCardNow(a.h, { tile: a.tile }, tr ? { transfer: tr } : {}, snapshot());
      const nm = bldName(s.st.board[a.tile]), cp = s.st.coupons;
      if (game.demolish(a.tile, tr)) addLog(`철거: ${a.tile}번 ${nm}${tr ? ` · 이전 등록소: ${a.to}번 ${bldName(s.st.board[a.to])}에 옮김` : ''}${s.st.coupons > cp ? ` · 철거 업체 🎟 +${s.st.coupons - cp}장` : ''}`, 'prepl');
      ui.ask = null; ui.modal = null; ui.sel = null; break; }
    case 'startWave': { const block = game.blockStart(); if (block) { toast(block); return; }
      const can = s.shop.some((p, i) => !p.sold && s.st.coupons >= game.priceOf(i));
      if (can && !twice('wave' + s.wave, '살 수 있는 팩이 남아 있어요. 한 번 더 누르면 시작해요')) return;
      ui.sel = null; game.startWave(); addLog(`— ${wavePlain()} 시작 · 최소 환전액 ${won(game.minOf(s.wave))} · 보낼 횟수 ${game.sendsNow()}${s.carry ? ` · 남겨 둔 팩: ${packDef(s.carry.pack).name}` : ''}`, 'mark'); break; }
    case 'send': { const out = game.send(+el.dataset.i); if (out) playRun(out); return; }
    case 'speed': ui.speed = +el.dataset.x; store.set('speed', ui.speed); renderTray(); return;
    case 'skip': ui.skip = true; ui.wake?.(); return;
    case 'donate': { const tier = el.dataset.tier || null; if (!game.donate(tier)) break;
      if (tier) addLog(`🎩 기부: ${s.end.donation.name} ${won(s.end.donation.cost)}${s.end.perk.chosen ? ` → 특혜 ${perkDef(s.end.perk.chosen).name}` : ''}`, 'mark'); else { addLog('🎩 기부를 거절했어요. “그런가. 기억해 두지.”', 'mark'); toast('시장: “그런가. 기억해 두지.”'); logExchange(); }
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
function logExchange() { const s = game.state, x = s.end.exchange; addLog(`🎟 환전: ${won(x.exchanged)} → 상품권 +${x.coupons}장 (쥔 상품권 ${s.st.coupons}장)${s.end.levelUp ? ` · 상점이 ${s.level}단계가 됐어요` : ''}`, 'mark'); }

const root = $('app');
root.addEventListener('click', e => {
  const gap = e.target.closest('.gap');
  if (gap && !ui.playing && held()) return place({ gap: +gap.dataset.gap });
  if (ui.modal === 'open' && e.target.closest('#modal') && !ui.openShown && Date.now() - ui.openAt < ui.open.cards.length * 450 + 500) {   // 여는 연출: 누르면 건너뛴다
    ui.openShown = true; document.querySelector('#modal .opened')?.classList.add('skip');
    if (!e.target.closest('button')) return;
  }
  const actEl = e.target.closest('[data-act]');
  if (actEl) { if (!actEl.disabled) act(actEl.dataset.act, actEl); return; }
  if (e.target.id === 'modal' && ui.modal && !['open', 'ask', 'intro'].includes(ui.modal)) { act('close'); return; }
  if (e.target.closest('#modal') || e.target.closest('input, select, label, textarea')) return;
  if (ui.playing) return;
  const s = game.state;
  const card = e.target.closest('[data-hand]');
  if (card && s.phase === 'prep') { const h = +card.dataset.hand; ui.sel = ui.sel?.type === 'card' && ui.sel.h === h ? null : { type: 'card', h }; clearPreview(); return render(); }
  const rw = e.target.closest('[data-reward]');
  if (rw && s.phase === 'reward') { const id = rw.dataset.reward; ui.sel = ui.sel?.type === 'reward' && ui.sel.id === id ? null : { type: 'reward', id }; clearPreview(); return render(); }
  const tile = e.target.closest('[data-tile]');
  if (tile && (game.canMove() || s.phase === 'reward')) {
    const i = +tile.dataset.tile;
    if (ui.sel?.type === 'card' || ui.sel?.type === 'reward') return place({ tile: i });
    if (!game.canMove()) return;
    if (ui.sel?.type === 'tile') { if (ui.sel.i === i) { ui.sel = null; clearPreview(); return render(); } return place({ tile: i }); }
    if (s.st.board[i]) { ui.sel = { type: 'tile', i }; render(); }
    return;
  }
  if (e.target.closest('#detail')) return;
  if (ui.sel) { ui.sel = null; clearPreview(); render(); }
});
root.addEventListener('change', e => {
  const ds = e.target.dataset || {};
  if (ds.ask) { ui.ask[ds.ask] = e.target.checked; return render(); }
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
  const pk = target.closest?.('[data-pack]'); if (pk) return { type: 'pack', i: +pk.dataset.pack };
  const rw = target.closest?.('[data-reward]'); if (rw) return { type: 'reward', id: rw.dataset.reward };
  const d = target.closest?.('[data-dwarf]'); if (d) return { type: 'dwarf', i: +d.dataset.dwarf };
  const gu = target.closest?.('[data-guest]'); if (gu) return { type: 'guest', k: +gu.dataset.guest };
  return null;
}
// 들고 있는 것이 있으면 올린 곳에 미리 보기를 띄운다
function over(h) {
  if (JSON.stringify(h) === JSON.stringify(ui.over)) return;
  ui.over = h;
  if (!mode()) return;
  if (h?.type === 'gap') previewGap(h.g); else if (h?.type === 'tile') previewTile(h.i); else clearPreview();
}
root.addEventListener('mouseover', e => {
  if (e.target.closest?.('#detail') || e.target.closest?.('#modal')) return;   // 살펴보기 창 안의 버튼을 누르러 가는 동안은 그대로 둔다
  const h = hoverOf(e.target);
  if (ui.drag) return;
  over(h);
  if (h?.type === 'gap' || JSON.stringify(h) === JSON.stringify(ui.hover)) return;
  ui.hover = h; renderDetail(); applyHighlights();
});
root.addEventListener('mouseleave', () => { ui.hover = null; ui.over = null; if (!ui.drag) clearPreview(); renderDetail(); applyHighlights(); });

// 끌어다 놓기: 받은 카드 → 칸, 틈, 버리는 자리 / 보드의 건물 → 다른 칸, 틈 / 보상의 특수 칸 → 틈
root.addEventListener('dragstart', e => {
  if (ui.playing) return e.preventDefault();
  const hd = e.target.closest?.('[data-hand]'), t = e.target.closest?.('[data-tile]'), rw = e.target.closest?.('[data-reward]');
  if (hd && game.state.phase === 'prep') ui.drag = { type: 'card', h: +hd.dataset.hand };
  else if (rw && game.state.phase === 'reward') ui.drag = { type: 'reward', id: rw.dataset.reward };
  else if (t && game.canMove() && game.state.st.board[+t.dataset.tile]) ui.drag = { type: 'tile', i: +t.dataset.tile };
  else return e.preventDefault();
  e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'x');
  ui.sel = null; ui.over = null;
  $('board').className = boardClass(); document.querySelector('.discard')?.classList.toggle('ready', ui.drag.type === 'card');
});
root.addEventListener('dragover', e => {
  if (!ui.drag) return;
  const h = hoverOf(e.target), dis = e.target.closest?.('[data-discard]');
  if (dis && ui.drag.type === 'card') { e.preventDefault(); over(null); return; }
  if (h?.type === 'gap' || (h?.type === 'tile' && !(ui.drag.type === 'tile' && ui.drag.i === h.i))) { e.preventDefault(); over(h); } else over(null);
});
root.addEventListener('drop', e => {
  const d = ui.drag; if (!d) return;
  e.preventDefault();
  const h = hoverOf(e.target), dis = e.target.closest?.('[data-discard]');
  if (dis && d.type === 'card') { ui.sel = d; ui.drag = null; return act('discard'); }
  if (h?.type === 'gap') return place({ gap: h.g });
  if (h?.type === 'tile') return place({ tile: h.i });
  ui.drag = null; clearPreview(); render();
});
root.addEventListener('dragend', () => { if (ui.drag) { ui.drag = null; clearPreview(); render(); } });

let seed0 = null;
try { seed0 = new URLSearchParams(location.search).get('seed'); } catch { /* 주소를 못 읽는 곳 */ }
newGame(seed0 || undefined);
window.__yolo = { get game() { return game; }, ui, settings, newGame, render };   // 콘솔에서 들여다보기용
