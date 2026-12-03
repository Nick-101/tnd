// 욜로드워프 데모 5.2 계산 엔진. docs/demo5/reference_engine5.mjs를 그대로 옮기고 두 가지를 더했다.
//   1) runDwarf가 화면이 재생할 기록(events)을 남긴다   2) 상태에 uid(건물마다의 표)가 있으면 건물을 따라 옮긴다
// 셈은 참고 엔진과 같다(검증 사례 1,076개와 무작위 보드로 맞춘다). DOM도 난수도 쓰지 않는다. 숫자는 모두 데이터 파일에서 읽는다.
// 5.1에서 바뀐 것(데모 5.2. 2026-12-03): 업종 여섯에 매장 여섯, 같은 매장끼리 III까지, 서로 다른 업종의 III 둘은 랜드마크(nextTier, apply의 merge. 인허가료를 낸다).
//   만족도가 없다. 행복이 쌓이고, 하루를 마칠 때 행복이 문턱 이상이면 하루 더 묵는다(runDwarf의 끝). 기운 세 칸(s.tired는 쓴 기운).
//   문턱이 없다. 스택이 있으면 곧 상태다: 허기짐은 술집의 취기를 두 배로, 배부름은 식당을, 취함은 운동을, 피곤함은 여관 말고 모두를 닫는다(use).
//   취기는 건물을 지날 때마다 1씩 깬다(visit). 여관은 기운을 채우고 취기와 포만감을 풀고 행복 1을 준다. 랜드마크 열 곳의 일은 use의 landmark 대목에 있다.
//   2호점과 대관람차의 이용은 기운을 쓰지 않는다. 회전교차로, 단골 손님, 역 앞으로 한 번 더 이용하면 기운을 쓴다.
// 5.0에서 바뀐 것: 귀빈의 날(runWave, dayDwarf), 되팔기(paid, apply의 demolish와 replace, sellValue), 철거 업체, 귀빈의 보상(guestReward), 설비 꾸러미의 값(cardPrice),
//   야간 조명이 듣는 건물 넷(명예의 전당, 이벤트 부스, 야간 개장, 스탬프 투어). 상점의 단계와 지은 매장의 보정은 없어졌다(상점의 카드 뽑기는 봇에 있다).
// 기준은 욜로드워프_데모5_규칙.md다. 화면, 난수, 상점의 카드 뽑기, 덱은 들어 있지 않다(yolodwarf5_bot.mjs의 genShop과 makeDeck에 있다).
//
// 상태(st): {
//   board: 0번 칸(입구)부터의 건물 id. 빈 칸은 null. 큰 건물은 첫 칸에 id, 나머지 칸에 '#'(몸통),
//   grow:  건물의 첫 칸에 적는 키운 배율(0.1 단위의 정수. 5면 +0.5),   fit: 건물의 첫 칸에 적는 설비 id의 배열,
//   paid:  건물의 첫 칸에 적는, 그 건물에 낸 상품권(합친 매장은 들어간 카드의 값을 모두 더한다). 되팔 때 본다. 없으면 보통 값으로 친다   ← 셋 다 건물을 따라 움직인다
//   tiles: 칸마다의 특수 칸 id (보통 칸은 null). 칸은 움직이지 않는다,
//   kept:  터줏자리에 남은 배율(수 하나. 터줏자리는 한 판에 하나다),
//   coupons: 쥐고 있는 상품권, perks: 받은 특혜 id의 배열,
//   wreckerUsed: 철거 업체가 이번 정비에 이미 일했는가,
//   back: 합치면서 자리가 없어 패로 돌아온 설비 id의 배열(화면이 패로 옮기고 비운다) }

export function index(data, sw = {}) {
  const m = a => new Map(a.map(x => [x.id, x]));
  return { data, c: data.constants, sw: { ...data.constants.switches, ...sw },
    shops: m(data.shops), supports: m(data.supports), fittings: m(data.fittings), guests: m(data.guests), traits: m(data.traits), perks: m(data.perks), tiles: m(data.tiles) };
}
const mod = (a, n) => ((a % n) + n) % n;
export const BODY = '#';
const hasPerk = (st, id) => st.perks.includes(id);
// 건물이 지금 차지하는 칸 수(보드에서 센다)
export const sizeAt = (st, j) => { let k = 1; while (j + k < st.board.length && st.board[j + k] === BODY) k++; return k; };
export const headOf = (st, t) => { while (t > 0 && st.board[t] === BODY) t--; return t; };
// 건물이 차지해야 하는 칸 수. 매장은 등급, 지원 건물은 크기. 용적률 상향이 있으면 2등급 이상인 매장은 한 칸 덜 차지한다
export const footprint = (ix, st, id) => {
  if (ix.shops.has(id)) { const t = ix.shops.get(id).tier; return t >= 2 && hasPerk(st, 'far_bonus') ? t - ix.perks.get('far_bonus').effect.shrink : t; }
  return ix.supports.get(id).size;
};
// 등급: 매장은 등급, 지원 건물은 크기. 설비 자리는 등급만큼이다(간판 규제 완화가 있으면 +1)
export const gradeOf = (ix, id) => (ix.shops.has(id) ? ix.shops.get(id).tier : ix.supports.has(id) ? ix.supports.get(id).size : 0);
export const fitCapAt = (ix, st, j) => gradeOf(ix, st.board[j]) + (hasPerk(st, 'sign_dereg') ? ix.perks.get('sign_dereg').effect.fittingSlots : 0);
// 보통 값: 첫 구매 할인이 아닌 값. 합친 매장은 등급만큼의 매장 카드 값이다
export const stdPaid = (ix, id) => (ix.shops.has(id) ? ix.shops.get(id).tier * ix.c.cardShop.prices.shop : ix.supports.has(id) ? ix.c.cardShop.prices['support' + ix.supports.get(id).size] : 0);
const paidOf = (ix, st) => (st.paid ? [...st.paid] : st.board.map(b => (b && b !== BODY ? stdPaid(ix, b) : 0)));
const clone = (st, ix) => ({ ...st, board: [...st.board], grow: [...st.grow], fit: st.fit.map(f => [...f]), tiles: [...st.tiles], perks: [...st.perks], back: [...(st.back || [])], ...(st.uid ? { uid: [...st.uid] } : {}), ...(ix ? { paid: paidOf(ix, st) } : st.paid ? { paid: [...st.paid] } : {}) });
export function emptyState(ix, n = ix.c.tilesStart) {
  return { board: Array(n).fill(null), grow: Array(n).fill(0), fit: Array.from({ length: n }, () => []), paid: Array(n).fill(0), tiles: Array(n).fill(null), kept: 0, coupons: ix.c.startCoupons, perks: [], wreckerUsed: false, back: [] };
}
// 보드에 그 일을 하는 지원 건물이 있으면 그 건물(데이터)을 돌려준다
const onBoard = (ix, st, type) => { for (const b of st.board) if (b && b !== BODY && ix.supports.has(b) && ix.supports.get(b).effect.type === type) return ix.supports.get(b); return null; };
const growMult = (ix, fit) => (fit.includes('savings_book') ? ix.fittings.get('savings_book').effect.growMult : 1);

// 보드를 읽는다. 드워프를 보낼 때마다 다시 읽는다.
export function read(ix, st) {
  const { board, tiles, fit } = st; const N = board.length;
  const shopAt = board.map(b => (b && ix.shops.get(b)) || null);
  const effAt = board.map(b => (b && ix.supports.has(b) ? ix.supports.get(b).effect : null));
  const typeAt = effAt.map(e => (e ? e.type : null));
  const shopTiles = []; for (let i = 0; i < N; i++) if (shopAt[i]) shopTiles.push(i);
  const hasFit = (j, id) => fit[j].includes(id);
  const fx = id => ix.fittings.get(id).effect;
  const sizeOf = j => sizeAt(st, j);
  const tileHas = (j, id) => { for (let k = 0; k < sizeOf(j); k++) if (tiles[j + k] === id) return true; return false; };   // 걸친 칸의 효과를 모두 얻는다
  const tierOf = j => shopAt[j].tier;

  // 겨냥. 지원 건물은 칸이 아니라 차례로 매장을 겨냥한다.
  //   prev: 이전 매장, next: 다음 매장, adj: 앞뒤 매장 (사이의 지원 건물과 빈 칸은 건너뛴다. 고리라서 끝과 처음이 이어진다)
  //   after: 이 건물 뒤의 모든 매장, before: 앞의 모든 매장, last: 마지막 매장 (입구에서 센다. 고리를 넘지 않는다)
  // prev, next, adj는 도로 확장, 확성기, 전망대 터가 있으면 매장을 하나씩 더 겨냥한다. 로터리도 이 셋에만 듣는다.
  let rotary = tiles.indexOf('rotary'); if (rotary >= 0) rotary = headOf(st, rotary);
  const widenAll = hasPerk(st, 'road_widening') ? ix.perks.get('road_widening').effect.widen : 0;
  const walk = (i, dir, w) => {
    const out = [], from = dir > 0 ? i + sizeOf(i) - 1 : i;
    for (let k = 1; k < N && out.length < w; k++) { const j = mod(from + dir * k, N); if (j === i) break; if (shopAt[j]) out.push(j); }
    return out;
  };
  const near = (i, which) => {
    if (which === 'after') { const last = i + sizeOf(i) - 1; return shopTiles.filter(j => j > last); }
    if (which === 'before') return shopTiles.filter(j => j < i);
    if (which === 'last') return shopTiles.length ? [shopTiles[shopTiles.length - 1]] : [];
    if (i === rotary) return shopTiles.filter(j => j !== i);
    const w = 1 + widenAll + (hasFit(i, 'megaphone') ? fx('megaphone').widen : 0) + (tileHas(i, 'lookout') ? ix.tiles.get('lookout').effect.widen : 0);
    const base = which === 'prev' ? walk(i, -1, w) : which === 'next' ? walk(i, 1, w) : [...walk(i, -1, w), ...walk(i, 1, w)];
    if (rotary >= 0 && shopAt[rotary]) base.push(rotary);
    return [...new Set(base)].filter(j => j !== i);
  };

  // 업종. 구름다리: 이전 매장과 다음 매장은 서로의 업종도 갖는다 (본래 가진 업종만 건넨다). 로터리, 확성기, 전망대 터, 도로 확장과 상관없다.
  const kindsAt = board.map((b, i) => (shopAt[i] ? [...shopAt[i].kinds] : null));
  for (let i = 0; i < N; i++) if (typeAt[i] === 'shareKinds') {
    const a = walk(i, -1, 1)[0], b = walk(i, 1, 1)[0];
    if (a !== undefined && b !== undefined && a !== b) {
      for (const k of shopAt[b].kinds) if (!kindsAt[a].includes(k)) kindsAt[a].push(k);
      for (const k of shopAt[a].kinds) if (!kindsAt[b].includes(k)) kindsAt[b].push(k);
    }
  }
  // 가장 큰 매장: 등급이 가장 높은 매장(2등급 이상). 같으면 요금이 높은 쪽, 그것도 같으면 입구에서 먼저 나오는 쪽. 2등급 이상인 매장이 없으면 없다
  let top = null;
  for (const j of shopTiles) { if (tierOf(j) < 2) continue; if (top === null || tierOf(j) > tierOf(top) || (tierOf(j) === tierOf(top) && shopAt[j].fee > shopAt[top].fee)) top = j; }
  const keep = new Set(); for (const j of shopTiles) if (shopAt[j].keep) keep.add(shopAt[j].keep);

  // 지원 건물이 매장에 거는 것. 드워프와 상관없이 정해지는 것만 여기서 셈한다.
  const mods = board.map(() => ({ num: 1, den: 1, giveMult: 1, vip: false, booth: null, night: 0, repeat: false, readAll: false, hall: 0, hallNl: false, nl: [], noPay: false, duty: false }));
  const mul = (i, j, n, d = 1) => { if (hasFit(i, 'night_light')) mods[j].nl.push([n, d]); else { mods[j].num *= n; mods[j].den *= d; } };   // 야간 조명을 단 지원 건물의 곱은 따로 모아 추가 바퀴에서 두 배로 친다
  const empties = board.filter(b => b === null).length, archHit = new Set();
  for (let i = 0; i < N; i++) {
    const e = effAt[i]; if (!e) continue;
    if (e.type === 'university') for (const j of near(i, e.target)) { mods[j].den *= e.div; mods[j].giveMult *= e.giveMult; }
    else if (e.type === 'vip') for (const j of near(i, e.target)) { mods[j].vip = true; mul(i, j, e.mult); }
    else if (e.type === 'original') { for (const j of near(i, e.target)) if (tierOf(j) === 1) mul(i, j, e.mult); }
    else if (e.type === 'arch') {   // 매장이 3곳 이상 이어져 있으면(사이에 지원 건물이나 빈 칸이 없이). 큰 건물은 한 곳으로 센다. 고리의 끝과 처음도 이어진다
      const ent = []; for (let j = 0; j < N; j++) if (board[j] !== BODY) ent.push({ j, shop: !!shopAt[j] });
      const M = ent.length, hit = archHit;
      if (ent.every(x => x.shop)) { if (M >= e.run) ent.forEach(x => hit.add(x.j)); }
      else for (let a = 0; a < M; a++) if (ent[a].shop && !ent[mod(a - 1, M)].shop) { let len = 0; while (ent[mod(a + len, M)].shop) len++; if (len >= e.run) for (let q = 0; q < len; q++) hit.add(ent[mod(a + q, M)].j); }
      for (const j of hit) mul(i, j, e.mult);
    }
    else if (e.type === 'plaza') for (const j of shopTiles) mul(i, j, e.den + e.num * empties, e.den);
    else if (e.type === 'booth') for (const j of near(i, e.target)) mods[j].booth = { every: e.every, mult: e.mult, nl: hasFit(i, 'night_light') };
    else if (e.type === 'hall') { if (top !== null) { mods[top].hall = e.mult; mods[top].hallNl = hasFit(i, 'night_light'); } }
    else if (e.type === 'night') for (const j of near(i, e.target)) mods[j].night = e.mult * (hasFit(i, 'night_light') ? fx('night_light').extraLapMult : 1);   // 야간 개장은 추가 바퀴에만 열어서 야간 조명을 달면 늘 두 배다
    else if (e.type === 'vault') for (const j of near(i, e.target)) mul(i, j, e.den + e.num * st.coupons, e.den);
    else if (e.type === 'showroom') for (const j of near(i, e.target)) mul(i, j, e.den + e.num * fit[j].length, e.den);
    else if (e.type === 'terminus') for (const j of near(i, 'last')) mul(i, j, e.mult);
    else if (e.type === 'overpass') { for (const j of near(i, 'after')) mul(i, j, e.mult); for (const j of near(i, 'before')) mods[j].noPay = true; }
    else if (e.type === 'duty') for (const j of near(i, e.target)) { mods[j].noPay = true; mods[j].duty = true; }
    else if (e.type === 'repeat') for (const j of near(i, e.target)) mods[j].repeat = true;
    else if (e.type === 'readAll') for (const j of near(i, e.target)) mods[j].readAll = true;
  }
  for (const j of shopTiles) if (tierOf(j) === 1 && tiles[j] === 'stall_spot') mods[j].num *= ix.tiles.get('stall_spot').effect.mult;   // 노점 자리: 1등급 매장만
  return { N, shopAt, typeAt, effAt, shopTiles, kindsAt, near, walk, top, mods, hasFit, fx, sizeOf, tileHas, keep, archHit, has: t => typeAt.includes(t), eff: t => effAt.find(e => e && e.type === t) };
}

// 드워프 한 마리를 보낸다. 상태를 바꾸지 않는다. 키운 배율은 결과의 grow로 돌려준다.
// dwarf: { likes, dislike, trait } 또는 귀빈 { likes, dislike: null, quirk, baseLaps?, guest: true }
// opt.events가 false면 기록을 남기지 않는다(셈은 같다).
export function runDwarf(ix, st, dwarf, opt = {}) {
  const c = ix.c, info = read(ix, st), N = info.N, hasFit = info.hasFit, fx = info.fx; const grow = [...st.grow];
  const trait = dwarf.trait ? ix.traits.get(dwarf.trait).effect : {};
  const quirk = dwarf.quirk || null;
  const start = trait.lapStart || {};
  const baseLaps = (dwarf.baseLaps || trait.baseLaps || c.baseLaps) + (hasPerk(st, 'night_permit') ? ix.perks.get('night_permit').effect.baseLaps : 0);
  const payMult = dwarf.guest ? c.guests.payMult : 1;
  const top = info.top;
  const log = opt.events === false ? null : [];
  const gainH = x => (quirk === 'noHunger' ? 0 : x), gainD = x => (quirk === 'noTipsy' ? 0 : x), gainY = x => (quirk === 'noHype' ? 0 : x);
  const fresh = () => ({ h: gainH(start.hunger || 0) - (start.fullness || 0), d: gainD(start.tipsy || 0), y: gainY(start.hype || 0), tired: 0 });   // h: 양수는 허기, 음수는 포만감

  // 좋아하는 매장, 싫어하는 매장. 좋아하는 업종과 싫어하는 업종을 함께 가진 매장은 어느 쪽도 아니다. 네온 간판을 단 매장은 누구나 좋아한다.
  // 가이드 투어를 지난 뒤에는 그 바퀴 동안 싫어하는 업종이 없다.
  let guide = false;
  const likeK = j => info.kindsAt[j].some(k => dwarf.likes.includes(k));
  const disK = j => !guide && dwarf.dislike !== null && info.kindsAt[j].includes(dwarf.dislike);
  const liked = j => hasFit(j, 'neon_sign') || (likeK(j) && !disK(j));
  const disliked = j => !hasFit(j, 'neon_sign') && disK(j) && !likeK(j);

  let s = fresh(), cost = c.stay.first, laps = 0, total = 0, uses = 0, happyEnd = 0, bestPay = 0;
  let step = 0, path = [], back = 0;   // 화면용: 이 바퀴에 걷는 칸의 차례
  const happyByDay = [];   // cost: 하루를 더 묵는 행복의 문턱
  const tiredNow = () => s.tired >= c.energy;   // 피곤함: 기운 세 칸을 다 썼다(s.tired는 쓴 기운이다)
  const sales = st.board.map(() => 0), useCount = st.board.map(() => 0);
  const amount = name => (name === 'hunger' ? Math.max(s.h, 0) : name === 'fullness' ? Math.max(-s.h, 0) : name === 'tipsy' ? s.d : name === 'hype' ? s.y : s.tired);
  const snap = () => ({ h: s.h, d: s.d, y: s.y, tired: s.tired });
  const FOUR = ['hunger', 'fullness', 'tipsy', 'hype'];
  const drop = name => { if (name === 'hunger') { if (s.h > 0) s.h = 0; } else if (name === 'fullness') { if (s.h < 0) s.h = 0; } else if (name === 'tipsy') s.d = 0; else if (name === 'hype') s.y = 0; else if (name === 'tired') s.tired = 0; };
  const isShop = j => !!info.shopAt[j];
  const fires = i => 1 + (info.tileHas(i, 'station_front') ? ix.tiles.get('station_front').effect.extra : 0) + (hasFit(i, 'generator') ? fx('generator').fires : 0);   // 역 앞, 비상 발전기
  let fest = 1, stamp = 0, wasSkip = false, multiplied = false; const kindsUsed = new Set(), cp = { duty: 0, jars: {} };
  const carry = { hunger: 0, fullness: 0, tipsy: 0, hype: 0, tired: 0 };
  const addStack = (name, v) => { if (name === 'hunger') s.h += gainH(v); else if (name === 'fullness') s.h -= v; else if (name === 'tipsy') s.d += gainD(v); else if (name === 'hype') s.y += gainY(v); else s.tired += v; };
  const addGrow = (j, amt, changes) => { const v = amt * growMult(ix, st.fit[j]); grow[j] += v; if (changes) changes.push({ tile: j, amount: v, now: grow[j] }); };

  // 매장 이용 한 번. 지나치면 null. 매출을 셈한 뒤에 스택을 소모하고, 그 뒤에 스택을 준다.
  // 상태로 닫히는 문: 배부름은 식당을, 취함은 운동을, 피곤함은 여관 말고 모두를 닫는다. 랜드마크는 피곤할 때만 닫힌다.
  const use = (j, ev) => {
    const shop = info.shopAt[j], m = info.mods[j];
    if (m.night && laps < baseLaps) { if (ev) ev.skip = 'night'; return null; }             // 야간 개장: 기본 바퀴에는 닫는다. 뒷문도 배달 창구도 넘지 못한다
    wasSkip = false;
    if (!info.tileHas(j, 'back_door')) {
      const K = shop.kindKey;
      const why = (K === 'food' && s.h < 0) ? 'full' : (K === 'gym' && s.d > 0) ? 'drunk' : (K !== 'rest' && tiredNow()) ? 'tired'
        : (quirk === 'skipUnliked' && !liked(j)) ? 'unliked' : (m.vip && !liked(j)) ? 'vip' : (quirk === 'skipTop' && j === top) ? 'top' : null;
      if (why) { if (ev) ev.skip = why; if (!hasFit(j, 'delivery')) return null; wasSkip = true; }   // 배달 창구: 지나치는 드워프에게도 매출의 절반
    }
    if (!wasSkip) useCount[j] += 1;
    const emptyStomach = shop.kindKey === 'bar' && s.h > 0;   // 허기짐: 술집에서 취기를 두 배로 받는다
    const L = shop.landmark || null, lmGive = x => (x > 0 ? Math.ceil(x * m.giveMult * (hasFit(j, 'jumbo') ? fx('jumbo').giveNum : 1) / (hasFit(j, 'jumbo') ? fx('jumbo').giveDen : 1)) : 0);
    let lmRead = 0;
    if (L && !wasSkip) {   // 랜드마크: 글에 적힌 차례대로. 먼저 주는 것(프로틴 식당, 다트 바, 스포츠 바)을 주고, 읽을 양을 적어 둔다
      const h0 = s.h, d0 = s.d;
      if (L.preHunger) s.h += gainH(lmGive(L.preHunger));
      if (L.preTipsy) s.d += gainD(lmGive(L.preTipsy) * (s.h > 0 ? 2 : 1));
      if (L.from) lmRead = amount(L.from);
      if (ev && (s.h !== h0 || s.d !== d0)) ev.pre = { hunger: s.h - h0, tipsy: s.d - d0 };
    }
    let add = 0; const eaten = [], halved = [], terms = [];
    for (const r of shop.read) {
      let amt;
      if (m.readAll) { amt = FOUR.reduce((a, k) => a + amount(k), 0); if (r.consume) eaten.push(...FOUR); if (r.half) halved.push(...FOUR); terms.push({ stack: 'all', count: amt, per: r.per }); }      // 종합 메뉴판
      else if (hasFit(j, 'fusion_menu')) { let best = r.stack; for (const k of FOUR) if (amount(k) > amount(best)) best = k; amt = amount(best); if (r.consume) eaten.push(best); if (r.half) halved.push(best); terms.push({ stack: best, count: amt, per: r.per }); }
      else { amt = amount(r.stack); if (r.consume) eaten.push(r.stack); if (r.half) halved.push(r.stack); terms.push({ stack: r.stack, count: amt, per: r.per }); }
      add += r.per * amt;
    }
    if (L && L.product) { add += L.product.per * amount(L.product.a) * amount(L.product.b); terms.push({ stack: L.product.a, stack2: L.product.b, count: amount(L.product.a), count2: amount(L.product.b), per: L.product.per }); }   // 읽는 것 둘의 랜드마크: 두 스택을 곱해서 읽는다
    const doubled = hasFit(j, 'double_portion') ? fx('double_portion').readMult : 1;
    add *= doubled;
    const lk = liked(j), parts = [];
    let num = (10 + grow[j]) * m.num * payMult;
    const part = (label, x) => { num *= x; parts.push({ label, x }); };
    if (m.num !== 1 || m.den !== 1) parts.push({ label: 'support', x: m.num / m.den });
    if (payMult !== 1) parts.push({ label: 'guest', x: payMult });
    if (lk && hasFit(j, 'regulars_book')) part('regulars_book', fx('regulars_book').likedMult);
    if (hasFit(j, 'famous')) part('famous', fx('famous').mult);
    if (hasFit(j, 'open_run') && s.h === 0 && s.d === 0 && !tiredNow()) part('open_run', fx('open_run').emptyMult);   // 오픈런: 상태가 하나도 없는 드워프
    const nlx = laps >= baseLaps ? fx('night_light').extraLapMult : 1;   // 야간 조명: 추가 바퀴에서 그 건물의 곱이 두 배
    if (m.booth && !wasSkip && useCount[j] % m.booth.every === 0) part('booth', m.booth.mult * (m.booth.nl ? nlx : 1));
    if (m.hall && j === top) part('hall', m.hall * (m.hallNl ? nlx : 1));
    if (m.night) part('night', m.night);
    if (stamp) part('stamp', stamp);
    let den = 10 * m.den; for (const [n2, d2] of m.nl) { const x = n2 * nlx; num *= x; den *= d2; parts.push({ label: 'night_light', x: x / d2 }); }
    const fee = shop.fee * (hasFit(j, 'gold_sign') ? fx('gold_sign').feeMult : 1);
    const pay = m.noPay ? 0 : Math.floor((fee + add) * num / den);
    if (ev) Object.assign(ev, { fee, terms, doubled, add, base10: 10 + grow[j], x: num / den, parts, noPay: m.noPay, raw: m.noPay ? 0 : (fee + add) * num / den, pay, useNo: useCount[j], empty: emptyStomach });
    if (wasSkip) { const got = Math.floor(pay / fx('delivery').div); if (ev) { ev.delivery = true; ev.pay = got; } return got; }
    if (hasFit(j, 'point_card')) addGrow(j, fx('point_card').grow, ev ? (ev.grew = []) : null);
    if (m.duty) { cp.duty += 1; if (ev) ev.coupon = 'duty'; } if (lk && hasFit(j, 'tip_jar')) { cp.jars[j] = (cp.jars[j] || 0) + 1; if (ev) ev.jar = true; }
    for (const k of info.kindsAt[j]) kindsUsed.add(k);
    if (!hasFit(j, 'free_refill')) { for (const k of eaten) { if (shop.carryHalf) carry[k] += amount(k); drop(k); } for (const k of halved) { const v = amount(k); drop(k); addStack(k, Math.floor(v / 2)); } }
    if (shop.convert) { if (s.h > 0) s.h = -s.h; else if (s.h === 0) s.h = -1; }   // 식당: 허기를 포만감으로 뒤집는다. 허기가 없어도 먹으면 포만감 1이 생긴다
    const jn = hasFit(j, 'jumbo') ? fx('jumbo').giveNum : 1, jd = hasFit(j, 'jumbo') ? fx('jumbo').giveDen : 1;
    const plus = x => (x > 0 ? Math.ceil(x * m.giveMult * (emptyStomach ? 2 : 1) * jn / jd) : 0), g = shop.give;   // 대학교는 두 배, 대용량은 +50%(올림)
    s.h += gainH(plus(g.hunger)) - plus(g.fullness); s.d += gainD(plus(g.tipsy));
    s.y += gainY(plus(g.hype) + (hasFit(j, 'giveaway') ? fx('giveaway').giveHype : 0));
    if (L && L.to) { const v = lmGive(lmRead); if (L.to === 'hunger') s.h += gainH(v); else s.d += gainD(v * (L.emptyStomach || s.h > 0 ? 2 : 1)); }   // 읽은 만큼 옆 줄을 준다. 취기는 빈속이면 두 배
    return pay;
  };

  // 건물 하나를 지난다 (i는 건물의 첫 칸). 취기는 건물을 하나 지날 때마다 1씩 깬다. 그 건물에서 취기가 늘었으면 깨지 않는다.
  const visit = i => { const d0 = s.d; pass(i); if (st.board[i] !== null && st.board[i] !== BODY && s.d > 0 && s.d <= d0) { s.d -= 1; if (log) log.push({ type: 'sober', lap: laps + 1, step, tile: i, d: s.d }); } };
  const pass = i => {
    if (isShop(i)) {
      const shop = info.shopAt[i];
      const times = 1 + (info.tileHas(i, 'station_front') ? ix.tiles.get('station_front').effect.extra : 0) + (info.mods[i].repeat && liked(i) ? 1 : 0);   // 역 앞, 단골 손님
      const base = (shopTile, via) => (log ? { type: 'use', lap: laps + 1, step, tile: i, shopTile, via, before: snap() } : null);
      for (let u = 0; u < times; u++) {
        const ev = base(i, u > 0 ? 'again' : back ? 'roundabout' : null);
        const drunk0 = s.d > 0; const pay = use(i, ev); if (pay === null) { if (log) { ev.type = 'skip'; log.push(ev); } break; }   // drunk0: 들어설 때 취해 있었는가
        total += pay; sales[i] += pay; if (pay > bestPay) bestPay = pay;
        if (wasSkip) { if (log) { Object.assign(ev, { after: snap(), total }); log.push(ev); } break; } uses += 1;
        const y0 = s.y, t0 = s.tired;
        if (shop.rest) {   // 여관: 기운을 다 채우고 취기와 포만감을 푼다. 행복 +1. 한 번 지나갈 때 한 번만 한다. 기운을 쓰지 않는다
          if (u === 0) { if (ev) ev.rest = { tired: s.tired, tipsy: s.d, fullness: Math.max(-s.h, 0) }; s.tired = 0; s.d = 0; if (s.h < 0) s.h = 0; s.y += gainY(c.happy.rest * fest); }
        } else {
          s.tired += fest;   // 매장을 이용할 때마다 기운 한 칸(야외 축제장을 지났으면 두 칸)
          if (hasFit(i, 'famous')) s.tired += fx('famous').tired;   // 맛집 인증: 기운을 한 칸 더 쓴다
          if (liked(i)) s.y += gainY(c.happy.like * (drunk0 ? 2 : 1) * fest);   // 좋아하는 매장: 행복 +1. 취해 있으면 두 배
          else if (disliked(i)) s.y = Math.max(0, s.y + c.happy.dislike);        // 싫어하는 매장: 행복 −1. 0 아래로는 내려가지 않는다
        }
        if (log) { Object.assign(ev, { after: snap(), total, taste: shop.rest ? 0 : liked(i) ? 1 : disliked(i) ? -1 : 0, tasteGain: shop.rest ? 0 : s.y - y0, restGain: shop.rest ? s.y - y0 : 0, energyUsed: shop.rest ? 0 : s.tired - t0, drunk0 }); log.push(ev); }
      }
      return;
    }
    const e = info.effAt[i]; if (!e) return;
    const note = (what, on) => { if (log) log.push({ type: 'note', what, on, lap: laps + 1, step, tile: i }); };
    if (e.type === 'guide') { if (!guide && dwarf.dislike != null) note('guide', true); guide = true; return; }
    if (e.type === 'festival') { if (fest === 1) note('festival', true); fest = e.mult; return; }
    if (e.type === 'stamp') { if (kindsUsed.size >= e.kinds) { if (!stamp) note('stamp', true); stamp = e.mult * (hasFit(i, 'night_light') && laps >= baseLaps ? fx('night_light').extraLapMult : 1); } else note('stamp', false); return; }
    for (let f = 0; f < fires(i); f++) {
      if (e.type === 'branch') {   // 2호점, 대관람차: 가장 큰 매장을 이 건물에서 이용한다. 매출과 스택만 바뀐다
        if (top !== null) for (let t = 0; t < e.times; t++) {
          const ev = log ? { type: 'use', lap: laps + 1, step, tile: i, shopTile: top, via: 'branch', before: snap() } : null; const pay = use(top, ev);
          if (pay !== null) { total += pay; sales[top] += pay; if (pay > bestPay) bestPay = pay; if (log) { Object.assign(ev, { after: snap(), total, taste: 0, tasteGain: 0, restGain: 0, energyUsed: 0 }); log.push(ev); } } else if (log) { ev.type = 'skip'; log.push(ev); }
        }
      } else if (e.type === 'roundabout') {   // 회전교차로: 이전 건물 둘을 한 번 더 지난다. 입구 앞으로는 넘어가지 않는다. 빈 칸은 세지 않는다
        const heads = []; for (let k = i - 1; k >= 0 && heads.length < e.buildings; k--) if (st.board[k] !== null && st.board[k] !== BODY) heads.push(k);
        const here = step;
        for (const k of heads.reverse()) { path.push({ tile: k, back: true }); step = path.length - 1; back++; visit(k); back--; }
        if (f + 1 < fires(i)) { path.push({ tile: i, back: true }); step = path.length - 1; } else step = here;
      } else if (e.type === 'pass') {   // 산책로, 컨벤션 센터
        const before = log ? snap() : null;
        for (const k of e.consume || []) drop(k);
        if (e.give) s.h += gainH(e.give.hunger || 0);
        if (e.multiply && !(e.once && multiplied)) { s.h *= e.multiply; s.d *= e.multiply; multiplied = true; }   // 컨벤션 센터: 허기, 포만감, 취기만. 행복과 기운은 그대로다
        if (log) log.push({ type: 'pass', lap: laps + 1, step, tile: i, before, after: snap() });
      } else if (e.type === 'grower') {   // 번화가, 단골 명부
        const n = e.cond === 'states' ? (s.h !== 0 ? 1 : 0) + (s.d > 0 ? 1 : 0) + (tiredNow() ? 1 : 0) : 1;   // 번화가: 드워프의 상태 하나마다(허기짐이나 배부름, 취함, 피곤함)
        if (n === 0) continue;
        let targets = info.near(i, e.target);
        if (e.cond === 'likesPrev') targets = targets.filter(liked);
        const changes = log ? [] : null;
        for (const j of targets) addGrow(j, e.amount * n, changes);
        if (log && targets.length) log.push({ type: 'grow', lap: laps + 1, step, tile: i, changes, states: e.cond === 'states' ? n : 0 });
      }
    }
  };

  const half = info.eff('keepHalf');
  for (;;) {
    path = []; step = 0;
    if (log) log.push({ type: 'lapStart', lap: laps + 1, extra: laps >= baseLaps, extraNo: Math.max(0, laps - baseLaps + 1), stacks: snap(), cost, baseLaps, path });
    for (let i = 0; i < N; i++) { path.push({ tile: i, back: false }); step = path.length - 1; visit(i); }
    const end = log ? { type: 'lapEnd', lap: laps + 1, total, stacksBefore: snap() } : null;
    laps += 1; guide = false; fest = 1; stamp = 0; multiplied = false; kindsUsed.clear();
    // 하루를 마치면 허기, 포만감, 취기가 사라지고 기운이 다 찬다. 행복은 남는다. 대형 전광판은 허기, 포만감, 취기를 절반 남긴다.
    const kept = s; s = fresh(); s.y += kept.y; happyEnd = kept.y; happyByDay.push(kept.y);
    if (half) { s.d += Math.floor(kept.d / half.div); if (kept.h > 0) s.h += Math.floor(kept.h / half.div); else s.h -= Math.floor(-kept.h / half.div); }
    // 하루 더 묵기: 기본 날수를 채운 뒤로는, 하루를 마칠 때의 행복이 문턱 이상이면 하루 더 묵는다. 행복은 내지 않는다. 문턱은 묵을 때마다 오른다
    let result = 'base'; const need = cost;
    if (laps >= baseLaps) { if (kept.y >= cost && laps < c.maxLaps) { cost *= c.stay.multiplier; result = 'extra'; } else result = 'leave'; }
    if (end) { const f0 = fresh(); Object.assign(end, { result, happy: kept.y, need, cost, capped: result === 'leave' && kept.y >= need, next: snap(), carried: s.h !== f0.h || s.d !== f0.d }); log.push(end); }
    if (result === 'leave') break;
  }
  return { sales: total, laps, extraLaps: laps - baseLaps, uses, happyLeft: happyEnd, salesByTile: sales, grow, top, coupons: { tip: info.has('tip_box') ? laps - baseLaps : 0, duty: cp.duty, jars: cp.jars },
    bestPay, events: log, baseLaps, info, happyByDay };
}

// 귀빈의 날: 귀빈이 오는 웨이브에는 귀빈의 버릇이 그 웨이브의 모든 드워프에게 걸린다. 드워프를 고를 때의 어림도 이 드워프로 한다.
export function dayDwarf(ix, guestId, dwarf) {
  if (!guestId || !ix.sw.guestDay) return dwarf; const g = ix.guests.get(guestId);
  return { ...dwarf, quirk: g.quirk, ...(g.baseLaps ? { baseLaps: g.baseLaps } : {}) };
}
// 웨이브 하나: 보낸 순서대로 드워프를 돌리고, 귀빈이 있으면 마지막에 돌린다. 키운 배율은 다음 드워프에게 이어진다.
// 귀빈이 있으면 그 웨이브의 드워프는 모두 귀빈의 버릇을 갖는다(귀빈의 날).
// earned: 이 웨이브에 드워프가 돌면서 낸 상품권(한도를 친 뒤). 웨이브의 끝(endWave)에 받는다
export function runWave(ix, st, dwarves, guestId = null) {
  let cur = clone(st, ix); const salesByTile = st.board.map(() => 0); const perDwarf = []; const raw = { tip: 0, duty: 0, jars: {} };
  const one = d => {
    const r = runDwarf(ix, cur, d, { events: false }); cur.grow = r.grow; r.salesByTile.forEach((v, i) => { salesByTile[i] += v; });
    raw.tip += r.coupons.tip; raw.duty += r.coupons.duty; for (const [k, x] of Object.entries(r.coupons.jars)) raw.jars[k] = (raw.jars[k] || 0) + x;
    return { sales: r.sales, laps: r.laps, extraLaps: r.extraLaps, uses: r.uses, happyLeft: r.happyLeft, top: r.top };
  };
  for (const d of dwarves) perDwarf.push(one(dayDwarf(ix, guestId, d)));
  const guest = guestId ? one({ ...ix.guests.get(guestId), guest: true }) : null;
  return { perDwarf, guest, waveSales: perDwarf.reduce((a, r) => a + r.sales, 0) + (guest ? guest.sales : 0), salesByTile, growAfter: cur.grow, kindsByTile: read(ix, st).kindsAt, earned: capEarned(ix, st, raw) };
}
// 드워프가 돌면서 낸 상품권에 한도를 친다. 팁 상자, 면세점은 건물마다, 팁 항아리는 항아리마다 따로 센다
export function capEarned(ix, st, raw) {
  const tipBox = onBoard(ix, st, 'tip_box'), duty = onBoard(ix, st, 'duty');
  return { tip: tipBox ? Math.min(tipBox.effect.cap, raw.tip) : 0, duty: duty ? Math.min(duty.effect.cap, raw.duty) : 0,
    jar: Object.values(raw.jars).reduce((a, x) => a + Math.min(ix.fittings.get('tip_jar').effect.cap, x), 0) };
}

// ── 보드에 손대는 일 ─────────────────────────────────────────────────────────────
// 보드를 건물과 빈 칸의 줄로 본다
const entities = st => { const L = []; for (let i = 0; i < st.board.length; i++) { const id = st.board[i]; if (id === BODY) continue; L.push({ id, grow: st.grow[i], fit: st.fit[i], paid: st.paid[i], size: id === null ? 1 : sizeAt(st, i), at: i, uid: st.uid ? st.uid[i] : 0 }); } return L; };
function layout(st, L) {
  let i = 0;
  for (const e of L) { st.board[i] = e.id; st.grow[i] = e.id ? e.grow : 0; st.fit[i] = e.id ? e.fit : []; st.paid[i] = e.id ? e.paid : 0; if (st.uid) st.uid[i] = e.id ? e.uid || 0 : 0; for (let k = 1; k < e.size; k++) { st.board[i + k] = BODY; st.grow[i + k] = 0; st.fit[i + k] = []; st.paid[i + k] = 0; if (st.uid) st.uid[i + k] = 0; } i += e.size; }
  if (i !== st.board.length) throw new Error('칸 수가 맞지 않는다');
}
// 건물을 들어 올린다. 그 건물의 칸은 빈 칸이 된다
const lift = (st, i) => { const z = sizeAt(st, i), b = { id: st.board[i], grow: st.grow[i], fit: st.fit[i], paid: st.paid[i], uid: st.uid ? st.uid[i] : 0 }; for (let k = 0; k < z; k++) { st.board[i + k] = null; st.grow[i + k] = 0; st.fit[i + k] = []; st.paid[i + k] = 0; if (st.uid) st.uid[i + k] = 0; } return b; };
// 건물 b를 틈 gap에 놓는다. 틈 gap은 (gap − 1)번 칸과 gap번 칸의 사이다(0은 입구 앞, 칸 수는 맨 뒤).
// 건물의 크기만큼 빈 칸을 쓴다. 밀리는 건물이 적은 빈 칸부터 쓰고, 같으면 뒤쪽(칸 번호가 큰 쪽)의 것, 그것도 같으면 틈에 가까운 것부터 쓴다.
// 그 사이의 건물은 순서를 지킨 채 밀린다. 입구를 넘어서는 밀리지 않는다. 안 되면 까닭을 돌려준다.
function place(ix, st, b, gap) {
  const N = st.board.length, size = footprint(ix, st, b.id);
  if (!Number.isInteger(gap) || gap < 0 || gap > N) return '없는 틈'; if (gap < N && st.board[gap] === BODY) return '건물이 걸친 칸 사이';
  const pre = [0]; for (let i = 0; i < N; i++) pre.push(pre[i] + (st.board[i] !== null ? 1 : 0));
  const cands = []; for (let e = 0; e < N; e++) if (st.board[e] === null) cands.push(e >= gap ? { e, cost: pre[e] - pre[gap], side: 0, d: e - gap } : { e, cost: pre[gap] - pre[e + 1], side: 1, d: gap - 1 - e });
  if (cands.length < size) return '빈 칸이 모자란다';
  cands.sort((x, y) => x.cost - y.cost || x.side - y.side || x.d - y.d);
  const used = new Set(cands.slice(0, size).map(x => x.e));
  const L = entities(st).filter(en => !(en.id === null && used.has(en.at)));
  let k = L.findIndex(en => en.at >= gap); if (k < 0) k = L.length;
  L.splice(k, 0, { id: b.id, grow: b.grow, fit: b.fit, paid: b.paid, size, uid: b.uid || 0 });
  layout(st, L); return null;
}
// 되파는 값: 그 건물에 낸 값의 절반(내림). 철거 업체가 있고 이번 정비에 아직 일하지 않았으면 낸 값 모두(철거 업체 자신은 절반)
export function sellValue(ix, st, i) {
  const paid = st.paid ? st.paid[i] : stdPaid(ix, st.board[i]); if (!ix.sw.resale) return 0;
  const wr = onBoard(ix, st, 'wrecker'); if (wr && !st.wreckerUsed && st.board[i] !== wr.id) return paid;
  return Math.floor(paid * ix.c.resale.num / ix.c.resale.den);
}
// 건물이 철거될 때 일어나는 일(플레이어의 철거, 바꿔 짓기, 대기업 사옥). st를 바꾼다. 건물을 치우기 전에 부른다.
function demolishHooks(ix, st, i) {
  const id = st.board[i], shop = ix.shops.has(id);
  if (shop) { for (let k = 0; k < sizeAt(st, i); k++) if (st.tiles[i + k] === 'old_site') st.kept += st.grow[i]; }   // 터줏자리
  const rc = onBoard(ix, st, 'recycle');   // 재활용 센터: 철거할 때마다 다른 모든 매장의 배율이 자란다. 재활용 센터 자신의 철거는 세지 않는다
  if (rc && id !== rc.id) for (let k = 0; k < st.board.length; k++) if (k !== i && ix.shops.has(st.board[k])) st.grow[k] += rc.effect.amount * growMult(ix, st.fit[k]);
}
// 설비를 그 건물에 달 수 있는가. 못 달면 까닭을 돌려준다(자리는 따로 본다)
function cannotAttach(ix, st, tile, fitting) {
  const f = ix.fittings.get(fitting); if (!f) return '없는 설비';
  const id = st.board[tile]; if (id === null) return '빈 칸이다'; if (id === BODY) return '건물의 첫 칸에 단다';
  if (f.on === 'shop' ? !ix.shops.has(id) : !(ix.supports.has(id) && ix.supports.get(id)[f.needs])) return '달 수 없는 건물';
  if (st.fit[tile].includes(fitting)) return '같은 설비가 이미 있다';
  return null;
}

// 새 상태를 돌려준다. 할 수 없는 일이면 { illegal: 까닭 }을 돌려준다.
// op: { type: 'build', id, gap, paid? }          패의 매장(1등급)이나 지원 건물을 틈에 짓는다. 빈 칸 i에 지으려면 gap을 i로 준다. paid는 그 카드에 낸 값(안 적으면 보통 값)
//   | { type: 'move', from, gap }                보드의 건물을 틈으로 옮긴다
//   | { type: 'swap', a, b }                     두 자리의 건물(또는 건물과 빈 칸)을 맞바꾼다
//   | { type: 'replace', tile, id, paid?, transfer? }   건물을 되팔고 그 자리에 패의 카드를 짓는다
//   | { type: 'demolish', tile, transfer? }      철거한다(되판다. 낸 값의 절반이 coupons에 더해진다)
//   | { type: 'merge', tile, id, paid? }         패의 1등급 매장 카드를 보드의 매장에 합친다
//   | { type: 'merge', tile, from }              보드의 1등급 매장을 보드의 매장에 합친다
//   | { type: 'attach', tile, fitting, drop? }   설비를 단다. 자리가 차 있으면 drop에 덮을 설비를 적는다
//   | { type: 'addTile', pos, special }          pos번 칸 자리에 새 칸을 끼워 넣는다. pos는 1부터 칸 수까지. special이 null이면 빈 부지
// transfer: { to, fittings: [설비 id] } (이전 등록소: 철거하는 건물의 설비를 to번 칸의 건물에 옮긴다)
// tile, from, a, b, to는 건물의 첫 칸(이나 빈 칸)의 번호다.
export function apply(ix, st0, op) {
  const st = clone(st0, ix), N = st.board.length; const isShop = id => ix.shops.has(id), isSup = id => ix.supports.has(id);
  const bad = why => ({ illegal: why });
  const headAt = i => Number.isInteger(i) && i >= 0 && i < N && st.board[i] !== null && st.board[i] !== BODY;
  const fresh = (id, paid) => ({ id, grow: 0, fit: [], paid: paid !== undefined ? paid : stdPaid(ix, id), uid: st.uid ? st.nextUid++ : 0 });   // paid: 그 카드에 낸 값(첫 구매 할인이면 반값). 안 적으면 보통 값
  const dupSupport = id => isSup(id) && st.board.includes(id);
  const cardOk = id => (isShop(id) ? (ix.shops.get(id).tier === 1 ? null : '윗등급 매장은 지을 수 없다') : isSup(id) ? (dupSupport(id) ? '같은 지원 건물은 한 채' : null) : '없는 건물');
  const demolish = (i, transfer) => {
    if (!headAt(i)) return '건물이 없다';
    if (transfer) {
      if (!onBoard(ix, st, 'relocate')) return '이전 등록소가 없다';
      const to = transfer.to; if (to === i || !headAt(to)) return '옮길 수 없다';
      for (const f of transfer.fittings || []) {
        if (!st.fit[i].includes(f)) return '없는 설비'; const why = cannotAttach(ix, st, to, f); if (why) return why;
        if (st.fit[to].length >= fitCapAt(ix, st, to)) return '설비 자리가 없다'; st.fit[to].push(f);
      }
    }
    // 되팔기: 플레이어가 허는 것(철거, 바꿔 짓기)은 되파는 것이다. 낸 값의 절반을 돌려받는다. 철거 업체는 정비마다 처음 되파는 건물에 일한다
    if (ix.sw.resale) { const wr = onBoard(ix, st, 'wrecker'), full = wr && !st.wreckerUsed && st.board[i] !== wr.id; st.coupons += sellValue(ix, st, i); if (full) st.wreckerUsed = true; }
    demolishHooks(ix, st, i); lift(st, i); return null;
  };
  let why = null;
  if (op.type === 'build') {
    why = cardOk(op.id) || place(ix, st, fresh(op.id, op.paid), op.gap);
  } else if (op.type === 'move') {
    if (!headAt(op.from)) return bad('건물이 없다'); why = place(ix, st, lift(st, op.from), op.gap);
  } else if (op.type === 'swap') {
    const L = entities(st), ia = L.findIndex(e => e.at === op.a), ib = L.findIndex(e => e.at === op.b);
    if (ia < 0 || ib < 0 || ia === ib) return bad('맞바꿀 수 없다'); [L[ia], L[ib]] = [L[ib], L[ia]]; layout(st, L);
  } else if (op.type === 'replace') {
    if (!headAt(op.tile)) return bad('건물이 없다'); if (st.board[op.tile] === op.id) return bad('같은 건물이다');
    if (!isShop(op.id) && !isSup(op.id)) return bad('없는 건물');
    why = demolish(op.tile, op.transfer) || cardOk(op.id) || place(ix, st, fresh(op.id, op.paid), op.tile);
  } else if (op.type === 'demolish') {
    why = demolish(op.tile, op.transfer);
  } else if (op.type === 'merge') {   // 같은 매장에 1칸 매장을 합친다(등급이 하나 오르고 칸을 하나 더 차지한다). 서로 다른 업종의 III 둘은 랜드마크가 된다(4칸. 인허가료를 낸다)
    const head = op.tile; if (!headAt(head) || !isShop(st.board[head])) return bad('매장이 아니다');
    const fromBoard = op.from !== undefined;
    if (fromBoard && (op.from === head || !headAt(op.from))) return bad('재료가 없다');
    const matId = fromBoard ? st.board[op.from] : op.id; if (!isShop(matId)) return bad('재료가 매장이 아니다');
    const nid = nextTier(ix, st.board[head], matId); if (!nid) return bad('합칠 수 없다');
    if (isLandmark(ix, nid)) { if (!fromBoard) return bad('랜드마크의 재료는 보드의 III 둘이다'); if (st.coupons < ix.c.landmark.permit) return bad('인허가료가 모자란다'); st.coupons -= ix.c.landmark.permit; }   // 시장의 인허가
    const m = fromBoard ? lift(st, op.from) : null, h = lift(st, head);
    if (m) { h.grow += m.grow; h.paid += m.paid; for (const f of m.fit) { if (h.fit.includes(f)) st.back.push(f); else h.fit.push(f); } } else h.paid += op.paid !== undefined ? op.paid : stdPaid(ix, matId);   // 키운 배율은 더하고 설비는 모두 갖는다. 겹치는 설비는 패로 돌아온다
    h.id = nid; const cap = gradeOf(ix, nid) + (hasPerk(st, 'sign_dereg') ? ix.perks.get('sign_dereg').effect.fittingSlots : 0);
    while (h.fit.length > cap) st.back.push(h.fit.pop());   // 자리를 넘는 설비도 패로 돌아온다(나중에 단 것부터)
    why = place(ix, st, h, head);
  } else if (op.type === 'attach') {
    why = cannotAttach(ix, st, op.tile, op.fitting); if (why) return bad(why);
    const cap = fitCapAt(ix, st, op.tile), cur = st.fit[op.tile];
    if (cur.length < cap) cur.push(op.fitting);
    else { const k = cur.indexOf(op.drop !== undefined ? op.drop : cap === 1 ? cur[0] : undefined); if (k < 0) return bad('덮을 설비를 골라야 한다'); cur[k] = op.fitting; }
  } else if (op.type === 'addTile') {
    const special = op.special === 'empty_lot' ? null : (op.special || null);
    if (!Number.isInteger(op.pos) || op.pos < 1 || op.pos > N) return bad('끼워 넣을 수 없는 자리'); if (op.pos < N && st.board[op.pos] === BODY) return bad('건물이 걸친 칸 사이');
    if (special && (!ix.tiles.has(special) || !ix.tiles.get(special).special || st.tiles.includes(special))) return bad('같은 특수 칸은 한 판에 한 번');
    st.board.splice(op.pos, 0, null); st.grow.splice(op.pos, 0, 0); st.fit.splice(op.pos, 0, []); st.paid.splice(op.pos, 0, 0); st.tiles.splice(op.pos, 0, special); if (st.uid) st.uid.splice(op.pos, 0, 0);
  } else return bad('모르는 일');
  if (why) return bad(why);
  takeKept(ix, st);
  return st;
}
// 터줏자리에 남은 배율은 그 칸에 걸친 매장이 가져간다
function takeKept(ix, st) {
  if (st.kept <= 0) return; const t = st.tiles.indexOf('old_site'); if (t < 0) return;
  const h = headOf(st, t); if (st.board[h] && ix.shops.has(st.board[h])) { st.grow[h] += st.kept; st.kept = 0; }
}
// 합치면 무엇이 되는가. 1등급 매장끼리는 갈래가 정해지고(같은 것 둘이면 그 매장의 길, 다른 둘이면 섞는 길), 그 뒤로는 같은 갈래의 다음 등급이다.
// 재료는 같은 업종의 1등급 매장이다. 구름다리가 건넨 업종은 보지 않는다. 섞는 길은 3등급까지다(데이터에 4등급이 없다)
export function nextTier(ix, id, matId) {
  const b = ix.shops.get(id), m = ix.shops.get(matId); if (!b || !m || b.landmark || m.landmark || b.kindKey === 'rest' || m.kindKey === 'rest') return null;
  if (b.tier === 3 && m.tier === 3 && b.kindKey !== m.kindKey) { const nid = 'lm_' + [b.kindKey, m.kindKey].sort().join('_'); return ix.shops.has(nid) ? nid : null; }   // 서로 다른 업종의 III 둘: 랜드마크
  if (m.tier !== 1 || b.kindKey !== m.kindKey || b.tier >= ix.c.maxTier) return null;   // 같은 매장에 1칸 매장을 한 장씩: III까지
  const nid = `${b.kindKey}_${b.tier + 1}`; return ix.shops.has(nid) ? nid : null;
}
export const isLandmark = (ix, id) => !!(ix.shops.has(id) && ix.shops.get(id).landmark);

// ── 웨이브의 끝과 시장 ───────────────────────────────────────────────────────────
// 웨이브가 끝났을 때(판정을 통과한 뒤) 일어나는 일: 대기업 사옥 → 증권 거래소 → 복권 판매점 → 드워프가 돌면서 낸 상품권.
// earned: runWave가 돌려준 earned
export function endWave(ix, st0, earned = { tip: 0, duty: 0, jar: 0 }) {
  const st = clone(st0, ix), N = st.board.length, events = []; const isShopT = i => !!st.board[i] && ix.shops.has(st.board[i]);
  const hq = st.board.findIndex(b => b && ix.supports.has(b) && ix.supports.get(b).effect.type === 'merger');
  if (hq >= 0) {   // 대기업 사옥: 이전 매장이 1등급 매장이면 철거하고, 다음 매장의 배율을 올린다. 이전 매장과 다음 매장이 같은 매장이면 일하지 않는다
    let a = -1, b = -1; for (let k = 1; k < N && a < 0; k++) if (isShopT(mod(hq - k, N))) a = mod(hq - k, N); for (let k = 1; k < N && b < 0; k++) if (isShopT(mod(hq + k, N))) b = mod(hq + k, N);
    if (a >= 0 && b >= 0 && a !== b && ix.shops.get(st.board[a]).tier === 1) {
      events.push({ type: 'merger', demolished: a, shop: st.board[a], growTo: b }); demolishHooks(ix, st, a); lift(st, a);
      st.grow[b] += ix.supports.get(st.board[hq]).effect.amount * growMult(ix, st.fit[b]);
    }
  }
  const sx = onBoard(ix, st, 'stock');   // 증권 거래소: 상품권을 내고 가장 큰 매장의 키운 배율을 두 배로. 낼 상품권이 없거나 키운 배율이 0이면 일하지 않는다
  if (sx && st.coupons >= sx.effect.cost) { const top = read(ix, st).top; if (top !== null && st.grow[top] > 0) { st.coupons -= sx.effect.cost; st.grow[top] *= sx.effect.mult; events.push({ type: 'stock', tile: top }); } }
  const lt = onBoard(ix, st, 'lottery'); if (lt) { st.coupons += lt.effect.coupons; events.push({ type: 'lottery', coupons: lt.effect.coupons }); }
  const got = (earned.tip || 0) + (earned.duty || 0) + (earned.jar || 0); if (got > 0) { st.coupons += got; events.push({ type: 'earned', tip: earned.tip || 0, duty: earned.duty || 0, jar: earned.jar || 0 }); }
  takeKept(ix, st);
  return { state: st, events };
}

// 그 웨이브의 최소 환전액 (난이도 스위치를 곱한다)
export const minExchange = (ix, waveNo) => Math.round(ix.data.waves[waveNo - 1].minExchange * ix.sw.difficulty);
// 기부의 세 단계와 낼 수 있는가. 그 웨이브에 번 돈에서 내고 최소 환전액은 남겨야 한다.
export function donationOptions(ix, waveNo, revenue) {
  const T = minExchange(ix, waveNo), on = ix.sw.donation && ix.c.donation.waves.includes(waveNo) && revenue >= T;
  return ix.c.donation.tiers.map(t => { const cost = Math.round(T * t.mult); return { id: t.id, grade: t.grade, cost, affordable: on && revenue - cost >= T }; });
}
// 판정과 환전. tierId: 기부한 단계(없으면 null). 돌려주는 coupons는 이번 환전으로 받는 상품권이다.
export function exchange(ix, st, waveNo, revenue, tierId = null) {
  const T = minExchange(ix, waveNo);
  if (revenue < T) return { pass: false, minExchange: T };
  let donated = 0, grade = 0;
  if (tierId) { const o = donationOptions(ix, waveNo, revenue).find(t => t.id === tierId); if (!o || !o.affordable) return { illegal: '낼 수 없는 기부' }; donated = o.cost; grade = o.grade; }
  const x = revenue - donated, base = ix.c.exchange.base + (hasPerk(st, 'local_currency') ? ix.perks.get('local_currency').effect.exchangeBase : 0);
  if (ix.sw.exchange !== 'log') return { pass: true, minExchange: T, donated, grade, exchanged: x, coupons: Math.floor(base * x / T), nextStepAt: null };
  let k = 0; while (x >= T * Math.pow(2, k + 1)) k++;
  return { pass: true, minExchange: T, donated, grade, exchanged: x, coupons: base + k * ix.c.exchange.bonusPerDoubling, nextStepAt: T * Math.pow(2, k + 1) };
}
// 특혜를 받는다. 새 상태와 받은 카드(그린벨트 해제의 빈 부지)를 돌려준다.
export function grantPerk(ix, st0, id) {
  if (!ix.perks.has(id) || st0.perks.includes(id)) return { illegal: '받을 수 없는 특혜' };
  const st = clone(st0, ix); st.perks.push(id); const cards = [];
  if (id === 'far_bonus') for (let j = 0; j < st.board.length; j++) {   // 용적률 상향: 2등급 이상인 매장이 한 칸씩 덜 차지한다. 뒤쪽 끝의 칸이 빈다
    if (!ix.shops.has(st.board[j])) continue; const want = footprint(ix, st, st.board[j]); for (let z = sizeAt(st, j); z > want; z--) st.board[j + z - 1] = null;
  }
  if (id === 'green_belt') for (let k = 0; k < ix.perks.get(id).effect.lots; k++) cards.push('empty_lot');
  takeKept(ix, st);
  return { state: st, cards };
}
// 이자: 쥔 상품권 5장마다 1장, 2장까지. 은행이 있으면 한도가 두 배다
export function interest(ix, st) { const bank = onBoard(ix, st, 'bank'), c = ix.c.interest; return Math.min(c.cap * (bank ? bank.effect.capMult : 1), Math.floor(st.coupons / c.per)); }
// 정비를 시작할 때: 철거 업체가 다시 일할 수 있게 되고, 둘째 웨이브의 정비부터 이자를 받는다.
export function startPrep(ix, st0, waveNo = 1) {
  const st = clone(st0, ix); st.wreckerUsed = false;
  if (waveNo >= ix.c.interest.fromWave) st.coupons += interest(ix, st);
  return st;
}
// 카드의 값. card: { t: 'shop' | 'support' | 'fitpack'(설비 꾸러미) | 'tile' | 'lot', id }. first: 첫 정비인가(첫 구매 할인)
export function cardPrice(ix, card, first = false) {
  const key = card.t === 'support' ? 'support' + ix.supports.get(card.id).size : card.t === 'lot' ? 'tile' : card.t;
  return (first ? ix.c.cardShop.firstPrices : ix.c.cardShop.prices)[key];
}
// 다시 뽑기의 값. n: 이번 정비에 이미 다시 뽑은 횟수
export const rerollPrice = (ix, n) => ix.c.reroll.base + ix.c.reroll.step * n;
// 이 웨이브에 드워프를 보내는 횟수, 한 번에 보여 주는 드워프의 수
export const sends = (ix, st) => ix.c.sendsPerWave + (hasPerk(st, 'bus_route') ? ix.perks.get('bus_route').effect.extraSend : 0);
export const offerSize = (ix, st) => (hasPerk(st, 'tourism') ? ix.perks.get('tourism').effect.offerSize : ix.c.offerSize);
// 귀빈의 보상으로 나오는 특수 칸 후보의 수. 판정을 통과하면 하나는 늘 나오고, 귀빈의 추가 바퀴마다 하나 더(rewardMax까지)
export function guestReward(ix, waveNo, extraLaps) { return ix.c.guests.rewardWaves.includes(waveNo) ? Math.min(ix.c.guests.rewardMax, ix.c.guests.rewardBase + Math.max(0, extraLaps)) : 0; }

export function runCase(ix0, cs) {
  const ix = cs.switches ? index(ix0.data, cs.switches) : ix0;
  if (cs.kind === 'wave') return runWave(ix, cs.state, cs.dwarves, cs.guest || null);
  if (cs.kind === 'ops') { let st = cs.state; const steps = []; for (const op of cs.ops) { const r = apply(ix, st, op); if (r.illegal) { steps.push('illegal'); } else { st = r; steps.push('ok'); } } return { steps, state: st }; }
  if (cs.kind === 'endWave') return endWave(ix, cs.state, cs.earned);
  if (cs.kind === 'exchange') return { options: donationOptions(ix, cs.waveNo, cs.revenue), result: exchange(ix, cs.state, cs.waveNo, cs.revenue, cs.tier || null) };
  if (cs.kind === 'perk') return grantPerk(ix, cs.state, cs.perk);
  if (cs.kind === 'startPrep') return startPrep(ix, cs.state, cs.waveNo);
  if (cs.kind === 'counts') return { sends: sends(ix, cs.state), offer: offerSize(ix, cs.state), reward: guestReward(ix, cs.waveNo, cs.extraLaps), interest: interest(ix, cs.state),
    prices: cs.cards.map(cd => cardPrice(ix, cd, !!cs.firstPrep)), reroll: rerollPrice(ix, cs.rerolls || 0), fitCaps: cs.state.board.map((b, i) => (b && b !== BODY ? fitCapAt(ix, cs.state, i) : null)) };
  throw new Error('모르는 사례: ' + cs.kind);
}

// ── 화면용 ───────────────────────────────────────────────────────────────────
// 이 건물(첫 칸 i)이 지금 겨냥하거나 읽는 매장의 첫 칸들. zero: 매출을 0으로 만드는 매장들
export function reach(ix, st, i, info = read(ix, st)) {
  const e = info.effAt[i]; if (!e) return { hit: [], zero: [] };
  const one = dir => info.walk(i, dir, 1)[0];
  if (e.type === 'overpass') return { hit: info.near(i, 'after'), zero: info.near(i, 'before') };
  if (e.type === 'duty') return { hit: [], zero: info.near(i, e.target) };
  if (e.type === 'terminus') return { hit: info.near(i, 'last'), zero: [] };
  if (e.type === 'arch') return { hit: [...info.archHit], zero: [] };
  if (e.type === 'plaza' || e.type === 'recycle') return { hit: [...info.shopTiles], zero: [] };
  if (e.type === 'hall' || e.type === 'branch' || e.type === 'stock') return { hit: info.top === null ? [] : [info.top], zero: [] };
  if (e.type === 'shareKinds' || e.type === 'merger') { const a = one(-1), b = one(1); return { hit: a !== undefined && b !== undefined && a !== b ? [a, b] : [], zero: [] }; }
  if (e.type === 'roundabout') { const h = []; for (let k = i - 1; k >= 0 && h.length < e.buildings; k--) if (st.board[k] !== null && st.board[k] !== BODY) h.push(k); return { hit: h, zero: [] }; }
  if (e.target) return { hit: info.near(i, e.target), zero: [] };
  return { hit: [], zero: [] };
}
// 이 매장(첫 칸 j)을 겨냥하는 지원 건물의 첫 칸들
export function aimedBy(ix, st, j, info = read(ix, st)) {
  const out = []; for (let i = 0; i < info.N; i++) if (info.effAt[i]) { const r = reach(ix, st, i, info); if (r.hit.includes(j) || r.zero.includes(j)) out.push(i); }
  return out;
}
// 건물의 첫 칸들
export const heads = st => st.board.map((b, i) => (b !== null && b !== BODY ? i : -1)).filter(i => i >= 0);

// 큰 수를 줄여 적는다: 1만 아래는 그대로, 그 위는 만, 억, 조, 경으로 유효 숫자 넷. 경을 넘으면 1.234×10^20. 유한하지 않으면 "셀 수 없음"
export function fmtBig(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '셀 수 없음';
  const neg = n < 0 ? '−' : '', a = Math.abs(n);
  if (a < 1e4) return neg + Math.round(a).toLocaleString('ko-KR');
  if (a >= 1e20) { const e = Math.floor(Math.log10(a)); return `${neg}${(a / Math.pow(10, e)).toPrecision(4)}×10^${e}`; }
  for (const [u, name] of [[1e4, '만'], [1e8, '억'], [1e12, '조'], [1e16, '경']]) { const v = Number((a / u).toPrecision(4)); if (v < 10000) return neg + v.toLocaleString('ko-KR', { maximumFractionDigits: 3 }) + name; }
  const e = Math.floor(Math.log10(a)); return `${neg}${(a / Math.pow(10, e)).toPrecision(4)}×10^${e}`;
}
export const fmtFull = n => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n).toLocaleString('ko-KR') : '셀 수 없음');
// 키운 배율(0.1 단위의 정수)을 적는 법: 25 → "2.5"
export const fmtMult = m10 => (m10 % 10 === 0 ? fmtBig(m10 / 10) : m10 < 1e5 ? (m10 / 10).toFixed(1) : fmtBig(m10 / 10));
// 곱을 모두 합친 배율: 12.4, 0.75
export const fmtX = x => (!Number.isFinite(x) ? '셀 수 없음' : x >= 1e4 ? fmtBig(x) : String(Math.round(x * 100) / 100));
// 이용 기록 한 줄을 계산식 글자로. 배율은 하나로 합쳐 적는다. 예: "(4 + 허기 3 × 4) × 12.4 = 198"
export function formulaText(ev, stackNames) {
  const terms = ev.terms.filter(t => t.per > 0 && t.count > 0 && (t.stack2 === undefined || t.count2 > 0)).map(t => `${stackNames[t.stack]} ${t.count} × ${t.stack2 ? `${stackNames[t.stack2]} ${t.count2} × ` : ''}${t.per}${ev.doubled !== 1 ? ` × ${ev.doubled}` : ''}`);
  const sum = [String(ev.fee), ...terms].join(' + '), plain = !terms.length;
  if (ev.noPay) return `${plain ? sum : `(${sum})`} × 0 = 0`;
  const tail = ev.delivery ? ` → 절반 ${fmtBig(ev.pay)}` : '';
  if (ev.x === 1) return (plain ? `요금 ${fmtBig(ev.raw)}` : `${sum} = ${fmtBig(ev.raw)}`) + tail;
  return `${plain ? sum : `(${sum})`} × ${fmtX(ev.x)} = ${fmtBig(Math.floor(ev.raw))}${tail}`;
}
// 허기와 포만감은 한 눈금이다. 양수면 허기, 음수면 포만감.
export const gaugeText = h => (h > 0 ? `허기 ${h}` : h < 0 ? `포만감 ${-h}` : '허기 0');
