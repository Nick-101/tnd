// 한 판의 진행 (데모 5.2. 규칙 문서의 1~4절, 12~13절). DOM을 쓰지 않는다. 계산과 보드에 손대는 일은 engine.js에 맡긴다.
// 단계(phase): intro → prep(정비: 상점과 패) → pick(드워프 고르기) … → guest(귀빈이 돌 차례) → judge(판정, 웨이브 끝에 일하는 건물)
//   → donate(기부) → perk(특혜가 나온다) → exchange(환전) → reward(귀빈의 보상) → prep … → over
import * as E from './engine.js';
import { makeRng } from './rng.js';

export function createGame(data0, { seed, switches = {}, tilesStart = null } = {}) {
  const data = tilesStart == null ? data0 : { ...data0, constants: { ...data0.constants, tilesStart } };
  const c = data.constants, ix = E.index(data, switches), sw = ix.sw;
  const isShop = id => ix.shops.has(id), isSup = id => ix.supports.has(id);
  const LAST = data.waves.length - 1, KEEP = sw.handCap ?? c.hand.cap;
  const pick = (r, a) => a[r.int(a.length)];
  const PACK = { id: 'fitpack', name: '설비 꾸러미', text: `설비 ${['영', '하나', '둘', '셋', '넷', '다섯'][c.cardShop.packSize] || c.cardShop.packSize}을 보고 하나를 골라요.` };
  const def = cd => (cd.t === 'fitpack' ? PACK : cd.t === 'fitting' ? ix.fittings.get(cd.id) : cd.t === 'lot' || cd.t === 'tile' ? ix.tiles.get(cd.id) : isShop(cd.id) ? ix.shops.get(cd.id) : ix.supports.get(cd.id));
  const cardName = cd => def(cd).name;
  const bname = id => (ix.shops.get(id) || ix.supports.get(id)).name;
  const isLand = cd => cd.t === 'lot' || cd.t === 'tile';

  const st0 = E.emptyState(ix);
  const s = {
    seed: String(seed),
    options: { switches: { ...sw }, tilesStart: c.tilesStart },
    phase: 'intro', wave: 0,
    st: { ...st0, paid: st0.board.map(() => 0), uid: st0.board.map(() => 0), nextUid: 1 },   // uid: 건물마다의 표. 건물을 따라 움직인다
    hand: [],                                  // 패: { t: 'shop' | 'support' | 'fitting' | 'lot' | 'tile', id, paid(그 카드에 낸 값) }
    shop: [], rerolls: 0, pin: null, carry: null, shopRng: null, packRng: null, pack: null,   // pack: 산 꾸러미가 열려 있는 동안 { offer: [설비 id], price }
    deck: [], guests: [],
    hand3: [], order: [], orderPos: 0, sendIndex: 0,
    waveSales: 0, waveSends: [], raw: { tip: 0, duty: 0, jars: {} }, guestRun: null,
    results: [], log: [], total: 0, bestPay: null, maxLaps: 0,
    end: null, outcome: null,
  };
  const waveNo = () => s.wave + 1;
  const minOf = wave => E.minExchange(ix, wave + 1);
  const noteLog = () => s.log[s.wave];
  const guestOfWave = (w = s.wave) => { const k = c.guests.waves.indexOf(w + 1); return k >= 0 && s.guests[k] ? ix.guests.get(s.guests[k]) : null; };
  const nextGuest = (w = s.wave) => { const k = c.guests.waves.findIndex(x => x >= w + 1); return k >= 0 && s.guests[k] ? { k, wave: c.guests.waves[k], guest: ix.guests.get(s.guests[k]) } : null; };

  function setup() {
    const rng = makeRng(`${s.seed}/deck`), dk = c.deck;
    s.deck = rng.shuffle(data.dwarves).slice(0, dk.size).map(d => ({ ...d, trait: null }));
    const lucky = rng.shuffle(s.deck.map((_, i) => i));
    let k = 0; for (const t of data.traits) for (let n = 0; n < dk.traitsEach && k < lucky.length; n++) s.deck[lucky[k++]].trait = t.id;
    s.guests = makeRng(`${s.seed}/start`).shuffle(data.guests.map(g => g.id)).slice(0, c.guests.waves.length);
  }

  // ── 상점: 카드 다섯 장. 장마다 갈래를 확률로 뽑는다. 확률은 판 내내 같고 첫 정비만 다르다 (규칙 3.1). 참고: docs/demo5/yolodwarf5_bot.mjs의 genShop ──
  function genShop(st, r, held, first) {
    const cfg = c.cardShop, w = first ? cfg.firstOdds : cfg.odds;
    const usedSup = new Set([...st.board.filter(b => b && isSup(b)), ...held.filter(cd => cd.t === 'support').map(cd => cd.id)]);
    const usedTile = new Set([...st.tiles.filter(Boolean), ...held.filter(cd => cd.t === 'tile').map(cd => cd.id)]);
    const base = data.shops.filter(x => x.tier === 1), wOf = x => (x.kindKey === 'rest' ? cfg.restWeight ?? 1 : 1);   // 여관은 다른 매장의 절반 확률
    const draw = kind => {
      if (kind === 'shop') return { t: 'shop', id: r.weighted(base, wOf).id };   // 1칸 매장 여섯에서
      if (kind === 'fitpack') return { t: 'fitpack', id: 'fitpack' };
      if (kind.startsWith('support')) {
        const size = +kind.slice(-1), left = data.supports.filter(x => x.size === size && !usedSup.has(x.id)).map(x => x.id);
        if (!left.length) return draw('fitpack'); const id = pick(r, left); usedSup.add(id); return { t: 'support', id };
      }
      if (kind === 'tile') {
        const left = data.tiles.filter(t => t.special && !usedTile.has(t.id)).map(t => t.id);
        if (left.length && r.rand() < cfg.specialShare) { const id = pick(r, left); usedTile.add(id); return { t: 'tile', id }; }
        return { t: 'lot', id: 'empty_lot' };
      }
      throw new Error('모르는 갈래: ' + kind);
    };
    const kinds = Object.keys(w), picks = [];
    for (let k = 0; k < cfg.slots; k++) picks.push(r.weighted(kinds, x => w[x]));
    return picks.map(kind => ({ card: draw(kind), sold: false }));
  }
  // 설비 꾸러미를 연다: 서로 다른 설비 packSize개 (참고: 봇의 openPack)
  const openPack = r => r.shuffle(data.fittings.map(f => f.id)).slice(0, c.cardShop.packSize);
  const first = () => s.wave === 0;
  // 다섯 장을 새로 깐다. 지난 정비에서 남겨 온 카드와 이번에 남겨 두기로 한 카드(수의 계약)는 그대로 둔다
  function layShop() {
    const kept = s.shop.filter((x, i) => !x.sold && (x.carried || i === s.pin)), pinned = s.pin != null ? s.shop[s.pin] : null;
    for (const x of kept) x.extra = true;   // 다섯 장 밖의 자리
    s.shop = [...genShop(s.st, s.shopRng, [...s.hand, ...kept.map(x => x.card)], first()), ...kept];
    s.pin = pinned && kept.includes(pinned) ? s.shop.indexOf(pinned) : null;
    noteLog().shown.push(s.shop.filter(x => !x.extra).map(x => cardName(x.card)));
  }

  // ── 보드에 손대는 일. 엔진의 apply 하나로 미리 보기와 실제 결과가 나온다 ──
  const simulate = op => E.apply(ix, s.st, op);
  const sellValue = tile => E.sellValue(ix, s.st, tile);
  const wreckerWorks = tile => sw.resale && !s.st.wreckerUsed && s.st.board.includes('wrecker') && s.st.board[tile] !== 'wrecker';
  function applyOp(op) {
    const before = s.st.coupons, r = simulate(op);
    if (r.illegal) return r;
    const back = r.back || []; r.back = [];
    if (op.type === 'demolish' || op.type === 'replace') {   // 되팔기
      const got = r.coupons - before, l = noteLog(); l.coupons.resale += got;
      l.sold.push({ building: bname(s.st.board[op.tile]), paid: s.st.paid[op.tile], coupons: got, ...(wreckerWorks(op.tile) ? { wrecker: true } : {}), ...(op.type === 'replace' ? { replacedBy: bname(op.id) } : {}) });
    }
    s.st = r;
    for (const f of back) { s.hand.push({ t: 'fitting', id: f }); noteLog().returned.push(ix.fittings.get(f).name); }   // 합치면서 패로 돌아온 설비
    return { ok: true, back };
  }
  // 패의 카드를 where에 쓰면 무슨 일이 되는가. where: { gap } | { tile } | { pos }. 건물 위에 놓으면 합칠 수 있으면 합치고, 아니면 바꿔 짓는다
  function opFor(card, where, extra = {}) {
    if (isLand(card)) return where.pos == null ? null : { type: 'addTile', pos: where.pos, special: card.t === 'lot' ? null : card.id };
    if (card.t === 'fitting') return where.tile == null ? null : { type: 'attach', tile: where.tile, fitting: card.id, ...(extra.drop ? { drop: extra.drop } : {}) };
    const paid = card.paid != null ? { paid: card.paid } : {};
    if (where.gap != null) return { type: 'build', id: card.id, gap: where.gap, ...paid };
    if (where.tile == null) return null;
    const at = s.st.board[where.tile];
    if (at === null) return { type: 'build', id: card.id, gap: where.tile, ...paid };
    if (card.t === 'shop' && isShop(at) && E.nextTier(ix, at, card.id)) return { type: 'merge', tile: where.tile, id: card.id, ...paid };
    return { type: 'replace', tile: where.tile, id: card.id, ...paid, ...(extra.transfer ? { transfer: extra.transfer } : {}) };
  }
  // 보드의 건물(첫 칸 from)을 where에 놓으면 무슨 일이 되는가: 틈이나 빈 칸이면 옮기기, 합칠 수 있는 매장이면 합치기, 아니면 자리 바꾸기
  function boardOp(from, where) {
    if (where.gap != null) return { type: 'move', from, gap: where.gap };
    const at = s.st.board[where.tile]; if (where.tile === from) return null;
    if (at === null) return { type: 'move', from, gap: where.tile };
    if (isShop(at) && isShop(s.st.board[from]) && E.nextTier(ix, at, s.st.board[from])) return { type: 'merge', tile: where.tile, from };
    return { type: 'swap', a: from, b: where.tile };
  }
  const canTransfer = tile => !!s.st.board.some(b => b && isSup(b) && ix.supports.get(b).effect.type === 'relocate') && s.st.fit[tile].length > 0 && E.heads(s.st).length > 1 && s.st.board[tile] !== 'relocation_office';
  const needsDrop = (tile, fitting) => { const cap = E.fitCapAt(ix, s.st, tile); return s.st.fit[tile].length >= cap && !s.st.fit[tile].includes(fitting); };
  const boardSnap = () => E.heads(s.st).map(i => ({ tile: i, size: E.sizeAt(s.st, i), building: bname(s.st.board[i]), grade: E.gradeOf(ix, s.st.board[i]), grow: s.st.grow[i] / 10, paid: s.st.paid[i], fittings: s.st.fit[i].map(f => ix.fittings.get(f).name) }));
  const tilesSnap = () => s.st.tiles.map((t, i) => (t ? { tile: i, special: ix.tiles.get(t).name } : null)).filter(Boolean);

  function enterPrep() {
    s.phase = 'prep'; s.end = null; s.guestRun = null;
    const before = s.st.coupons;
    s.st = E.startPrep(ix, s.st, waveNo());                       // 이자, 철거 업체
    s.log[s.wave] = { wave: waveNo(), couponsBeforeInterest: before, couponsAfterInterest: s.st.coupons, interest: s.st.coupons - before, shown: [], bought: [], rerolls: 0, used: [], merged: [], discarded: [], returned: [], demolished: [], sold: [], packs: [], landmarks: [], keptCards: [],
      coupons: { exchange: 0, interest: s.st.coupons - before, lottery: 0, tip: 0, duty: 0, jar: 0, resale: 0, permit: 0 }, donation: null, perk: null, endEvents: [], reward: null, board: null, tiles: null };
    s.shopRng = makeRng(`${s.seed}/shop/${s.wave}`); s.packRng = makeRng(`${s.seed}/pack/${s.wave}`); s.pack = null;
    s.shop = s.carry ? [{ card: s.carry, sold: false, carried: true, extra: true }] : []; s.carry = null;
    s.rerolls = 0; s.pin = null;
    layShop();
    { const g = guestOfWave(); if (g) noteLog().guestDay = { guest: g.name, quirk: g.text, on: !!sw.guestDay }; }
  }
  const priceOf = idx => E.cardPrice(ix, s.shop[idx].card, first());
  const rerollCost = () => E.rerollPrice(ix, s.rerolls);
  const canMove = () => s.phase === 'prep' || s.phase === 'pick';
  const sendsNow = () => E.sends(ix, s.st);

  function nextHand() { const take = E.offerSize(ix, s.st); s.hand3 = s.order.slice(s.orderPos, s.orderPos + take).map(i => s.deck[i]); s.orderPos += take; }
  function commitRun(r, who) {
    const out = { ...r, dwarf: who, day: who.guest ? null : guestDay(), wave: s.wave, sendIndex: s.sendIndex, sends: sendsNow(), offer: s.hand3.slice(), target: minOf(s.wave), growBefore: [...s.st.grow],
      waveSalesBefore: s.waveSales, totalBefore: s.total, bestPayBefore: s.bestPay ? s.bestPay.pay : 0 };
    s.st = { ...s.st, grow: r.grow };
    s.waveSales += r.sales; s.total += r.sales;
    s.raw.tip += r.coupons.tip; s.raw.duty += r.coupons.duty;
    for (const [k, x] of Object.entries(r.coupons.jars)) { const key = 'u' + s.st.uid[k]; s.raw.jars[key] = (s.raw.jars[key] || 0) + x; }   // 항아리는 건물의 표로 센다(건물이 옮겨져도 이어진다)
    if (r.laps > s.maxLaps) s.maxLaps = r.laps;
    if (r.bestPay > (s.bestPay ? s.bestPay.pay : 0)) s.bestPay = { pay: r.bestPay, dwarf: who.name, wave: s.wave };
    out.earned = E.capEarned(ix, s.st, s.raw);
    return out;
  }
  // 귀빈의 날: 이 웨이브의 드워프에게 귀빈의 버릇을 건다
  const dayOf = d => { const g = guestOfWave(); return g ? E.dayDwarf(ix, g.id, d) : d; };
  const guestDay = () => (sw.guestDay ? guestOfWave() : null);
  const earnedNow = () => E.capEarned(ix, s.st, s.raw);

  // 웨이브의 끝 (12절): 판정 → 웨이브 끝에 일하는 건물 → 기부 → 환전 → 귀빈의 보상
  function finishWave() {
    const T = minOf(s.wave), passed = s.waveSales >= T, cleared = passed && s.wave === LAST;
    s.end = { passed, cleared, sales: s.waveSales, min: T, ratio: s.waveSales / T, events: [], options: null, donation: null, perk: null, exchange: null, reward: null };
    s.results.push({ wave: s.wave, sales: s.waveSales, min: T, passed, sends: s.waveSends, guest: s.guestRun, coupons: null, donated: 0, tier: null, perk: null });
    if (passed && !cleared) {
      const earned = earnedNow(), r = E.endWave(ix, s.st, earned);
      const l = noteLog();
      for (const e of r.events) {
        if (e.type === 'merger') { const to = r.state.board[e.growTo] ? bname(r.state.board[e.growTo]) : '?'; s.end.events.push({ type: 'merger', demolished: bname(e.shop), growTo: to }); l.demolished.push(`${bname(e.shop)}(대기업 사옥)`); l.endEvents.push(`대기업 사옥: ${bname(e.shop)} 철거, ${to} 배율 +${ix.supports.get('conglomerate_tower').effect.amount / 10}`); }
        else if (e.type === 'stock') { s.end.events.push({ type: 'stock', shop: bname(r.state.board[e.tile]), grow: r.state.grow[e.tile] }); l.endEvents.push(`증권 거래소: ${bname(r.state.board[e.tile])}의 키운 배율 두 배(+${r.state.grow[e.tile] / 10}), 상품권 −1`); }
        else if (e.type === 'lottery') { s.end.events.push(e); l.coupons.lottery += e.coupons; l.endEvents.push(`복권 판매점: 상품권 +${e.coupons}`); }
        else if (e.type === 'earned') { s.end.events.push(e); l.coupons.tip += e.tip; l.coupons.duty += e.duty; l.coupons.jar += e.jar; l.endEvents.push(`드워프가 낸 상품권: 팁 상자 ${e.tip}, 면세점 ${e.duty}, 팁 항아리 ${e.jar}`); }
      }
      s.st = r.state;
    }
    s.hand3 = []; s.phase = 'judge';
  }
  function doExchange() {
    const res = s.results[s.results.length - 1], d = s.end.donation;
    const ex = E.exchange(ix, s.st, waveNo(), s.end.sales, d && d.tier ? d.tier : null);
    s.st = { ...s.st, coupons: s.st.coupons + ex.coupons };
    s.end.exchange = { ...ex, base: c.exchange.base + (s.st.perks.includes('local_currency') ? ix.perks.get('local_currency').effect.exchangeBase : 0), couponsAfter: s.st.coupons };
    res.coupons = ex.coupons; noteLog().coupons.exchange = ex.coupons;
    s.phase = 'exchange';
  }
  function nextPrep() { s.wave += 1; enterPrep(); }

  const api = {
    state: s, data, ix, E, c, sw, handCap: KEEP,
    minOf, canMove, sendsNow, simulate, opFor, boardOp, canTransfer, needsDrop, guestOfWave, nextGuest, sellValue, wreckerWorks, dayOf, priceOf, rerollCost, cardName, isLand, def, first, earnedNow, boardSnap,
    info: () => E.read(ix, s.st),
    isGuestWave: () => !!guestOfWave(), guestDay,
    quarter: (w = s.wave) => ({ q: Math.floor(w / c.wavesPerQuarter) + 1, n: (w % c.wavesPerQuarter) + 1 }),
    interestNext: () => E.interest(ix, s.st),

    begin() { if (s.phase !== 'intro') return false; enterPrep(); return true; },

    buy(idx) {
      const x = s.shop[idx];
      if (s.phase !== 'prep' || s.pack || !x || x.sold) return { illegal: '지금은 살 수 없다' };
      const price = priceOf(idx);
      if (s.st.coupons < price) return { illegal: '상품권이 모자라다' };
      s.st = { ...s.st, coupons: s.st.coupons - price };
      x.sold = true; if (s.pin === idx) s.pin = null;
      noteLog().bought.push({ card: cardName(x.card), price });
      if (x.card.t === 'fitpack') { s.pack = { offer: openPack(s.packRng), price }; return { ok: true, card: x.card, price, pack: s.pack }; }   // 꾸러미는 사는 자리에서 연다
      s.hand.push({ t: x.card.t, id: x.card.id, paid: price });
      return { ok: true, card: x.card, price };
    },
    // 열린 꾸러미에서 설비 하나를 고른다. 나머지는 사라진다
    choosePack(id) {
      if (!s.pack || !s.pack.offer.includes(id)) return { illegal: '고를 수 없다' };
      noteLog().packs.push({ shown: s.pack.offer.map(f => ix.fittings.get(f).name), chosen: ix.fittings.get(id).name, price: s.pack.price });
      s.hand.push({ t: 'fitting', id }); s.pack = null;
      return { ok: true };
    },
    // 다시 뽑기: 상품권을 내고 다섯 장을 모두 새로 깐다. 값은 1장에서 시작해 뽑을 때마다 +1장
    reroll() {
      if (s.phase !== 'prep' || s.pack) return { illegal: '지금은 뽑을 수 없다' };
      const price = rerollCost();
      if (s.st.coupons < price) return { illegal: '상품권이 모자라다' };
      s.st = { ...s.st, coupons: s.st.coupons - price };
      s.rerolls += 1; noteLog().rerolls += 1;
      layShop();
      return { ok: true, price };
    },
    // 수의 계약: 사지 않은 카드 한 장을 다음 정비까지 남겨 둔다. 다시 누르면 푼다
    canPin: idx => s.phase === 'prep' && s.st.perks.includes('private_contract') && !!s.shop[idx] && !s.shop[idx].sold && !s.shop[idx].carried,
    pin(idx) { if (!api.canPin(idx)) return false; s.pin = s.pin === idx ? null : idx; return true; },

    // 패의 카드를 쓴다. 할 수 없으면 { illegal }
    playCard(h, where, extra = {}) {
      const card = s.hand[h];
      if (s.phase !== 'prep' || s.pack || !card) return { illegal: '지금은 쓸 수 없다' };
      const op = opFor(card, where, extra);
      if (!op) return { illegal: '여기에는 놓을 수 없다' };
      const was = op.type === 'replace' || op.type === 'merge' ? s.st.board[op.tile] : null, name = cardName(card), sell = op.type === 'replace' ? sellValue(op.tile) : 0;
      const r = applyOp(op);
      if (r.illegal) return r;
      s.hand.splice(s.hand.indexOf(card), 1);
      const l = noteLog();
      if (op.type === 'merge') { const now = bname(E.nextTier(ix, was, card.id)); l.merged.push(`${bname(was)} + ${name}(패) → ${now}`); return { ok: true, op, back: r.back, text: `합치기: ${bname(was)} + ${name} → ${now}` }; }
      const verb = { build: '짓기', replace: '바꿔 짓기', attach: '달기', addTile: '칸 끼워 넣기' }[op.type];
      const at = op.type === 'build' ? `틈 ${op.gap}` : op.type === 'addTile' ? `${op.pos}번 칸 자리` : op.type === 'attach' ? `${bname(s.st.board[op.tile])}${op.drop ? `, ${ix.fittings.get(op.drop).name} 덮음` : ''}` : `${op.tile}번, ${bname(was)} 되팔기 🎟 +${sell}`;
      l.used.push(`${verb} ${name}(${at})${op.transfer ? ' · 이전 등록소로 설비 옮김' : ''}`);
      if (op.type === 'replace') l.demolished.push(bname(was));
      return { ok: true, op, back: r.back, text: l.used[l.used.length - 1] };
    },
    discard(h) {
      const card = s.hand[h];
      if (s.phase !== 'prep' || !card) return false;
      noteLog().discarded.push(cardName(card)); s.hand.splice(h, 1);
      return true;
    },

    // 보드의 건물: 옮기기, 자리 바꾸기, 보드의 매장끼리 합치기, 철거. 정비 때와 드워프를 고르기 전에 할 수 있다
    boardPlay(from, where) {
      if (!canMove() || s.pack) return { illegal: '지금은 할 수 없다' };
      const op = boardOp(from, where); if (!op) return { illegal: '같은 자리다' };
      const a = s.st.board[from], z = op.type === 'merge' || op.type === 'swap' ? s.st.board[where.tile] : null;
      const r = applyOp(op); if (r.illegal) return r;
      let text;
      if (op.type === 'merge') { const nid = E.nextTier(ix, z, a), now = bname(nid);
        if (E.isLandmark(ix, nid)) { const permit = c.landmark.permit, l = noteLog(); l.coupons.permit -= permit; l.landmarks.push({ landmark: now, materials: [bname(z), bname(a)], permit }); l.merged.push(`${bname(z)} + ${bname(a)}(보드) → 랜드마크 ${now} · 인허가료 ${permit}장`); text = `랜드마크: ${bname(z)} + ${bname(a)} → ${now} · 시장의 인허가 🎟 −${permit}장`; }
        else { text = `합치기: ${bname(z)} + ${bname(a)}(보드) → ${now}`; noteLog().merged.push(`${bname(z)} + ${bname(a)}(보드) → ${now}`); } }
      else if (op.type === 'swap') text = `자리 바꾸기: ${bname(a)} ↔ ${z ? bname(z) : '빈 칸'}`;
      else text = `옮기기: ${bname(a)} ${from}번 → 틈 ${op.gap}`;
      return { ok: true, op, back: r.back, text };
    },
    demolish(tile, transfer = null) {
      if (!canMove() || s.pack || !s.st.board[tile] || s.st.board[tile] === E.BODY) return { illegal: '건물이 없다' };
      const name = bname(s.st.board[tile]), sell = sellValue(tile);
      const r = applyOp({ type: 'demolish', tile, ...(transfer ? { transfer } : {}) });
      if (r.illegal) return r;
      noteLog().demolished.push(name + (transfer ? '(이전 등록소로 설비 옮김)' : ''));
      return { ok: true, sell, text: sw.resale ? `되팔기: ${name} · 🎟 +${sell}장` : `철거: ${name}` };
    },

    // 정비를 마친다. 패는 KEEP장까지 남긴다(넘는 만큼은 플레이어가 골라 버린다). 사지 않은 카드는 사라진다
    blockStart: () => (KEEP > 0 && s.hand.length > KEEP ? `패는 ${KEEP}장까지 남길 수 있어요. ${s.hand.length - KEEP}장을 쓰거나 버려 주세요.` : null),
    startWave() {
      if (s.phase !== 'prep' || s.pack || api.blockStart()) return false;
      const l = noteLog();
      if (KEEP === 0) { for (const cd of s.hand) l.discarded.push(`${cardName(cd)}(남아서 사라짐)`); s.hand = []; }
      l.keptCards = s.hand.map(cardName); l.board = boardSnap(); l.tiles = tilesSnap();
      s.carry = s.pin != null && s.shop[s.pin] && !s.shop[s.pin].sold ? { ...s.shop[s.pin].card } : null;
      if (s.carry) l.keptInShop = cardName(s.carry);
      s.phase = 'pick';
      s.order = makeRng(`${s.seed}/dwarves/${s.wave}`).shuffle(s.deck.map((_, i) => i));
      s.orderPos = 0; s.sendIndex = 0; s.waveSales = 0; s.waveSends = []; s.raw = { tip: 0, duty: 0, jars: {} }; s.guestRun = null;
      nextHand();
      return true;
    },

    previewSend(choice) { const r = E.runDwarf(ix, s.st, dayOf(s.hand3[choice]), { events: false }); return { sales: r.sales, laps: r.laps }; },
    send(choice) {
      const dwarf = s.hand3[choice];
      if (s.phase !== 'pick' || !dwarf) return null;
      const offered = s.hand3.map(d => ({ name: d.name, trait: d.trait ? ix.traits.get(d.trait).name : null }));
      const out = commitRun(E.runDwarf(ix, s.st, dayOf(dwarf)), dwarf);
      s.waveSends.push({ name: dwarf.name, trait: dwarf.trait ? ix.traits.get(dwarf.trait).name : null, likes: dwarf.likes, dislike: dwarf.dislike, sales: out.sales, laps: out.laps, days: out.laps, happyByDay: out.happyByDay, offered });
      s.sendIndex += 1;
      if (s.sendIndex < sendsNow()) nextHand();
      else if (api.isGuestWave()) { s.hand3 = []; s.phase = 'guest'; }
      else finishWave();
      return out;
    },
    runGuest() {
      if (s.phase !== 'guest') return null;
      const g = { ...guestOfWave(), guest: true };
      const out = commitRun(E.runDwarf(ix, s.st, g), g);
      s.guestRun = { id: g.id, name: g.name, sales: out.sales, laps: out.laps, extraLaps: out.extraLaps, happyByDay: out.happyByDay };
      finishWave();
      return out;
    },

    proceed() {
      const e = s.end;
      if (s.phase === 'judge') {
        if (!e.passed || e.cleared) { s.outcome = e.cleared ? 'clear' : 'fail'; s.phase = 'over'; }
        else if (sw.donation && c.donation.waves.includes(waveNo())) { e.options = E.donationOptions(ix, waveNo(), e.sales); s.phase = 'donate'; }
        else doExchange();
      } else if (s.phase === 'perk') { if (!e.perk.chosen) return false; doExchange(); }
      else if (s.phase === 'exchange') {
        if (c.guests.rewardWaves.includes(waveNo()) && s.guestRun) {
          const count = E.guestReward(ix, waveNo(), s.guestRun.extraLaps);
          const held = [...s.hand, ...(s.carry ? [s.carry] : [])].filter(cd => cd.t === 'tile').map(cd => cd.id);
          const pool = makeRng(`${s.seed}/reward/${s.wave}`).shuffle(data.tiles.filter(t => t.special && !s.st.tiles.includes(t.id) && !held.includes(t.id)).map(t => t.id));
          e.reward = { count, offer: pool.slice(0, count) };
          noteLog().reward = { extraLaps: s.guestRun.extraLaps, offer: e.reward.offer.map(id => ix.tiles.get(id).name), chosen: null, pos: null };
        }
        if (e.reward && e.reward.offer.length) s.phase = 'reward'; else nextPrep();
      } else return false;
      return true;
    },
    donate(tierId) {
      if (s.phase !== 'donate') return false;
      const e = s.end;
      if (!tierId) { e.donation = { declined: true }; noteLog().donation = '거절'; doExchange(); return true; }
      const o = e.options.find(x => x.id === tierId);
      if (!o || !o.affordable) return false;
      const left = makeRng(`${s.seed}/perk/${s.wave}`).shuffle(data.perks.filter(p => p.grade === o.grade && !s.st.perks.includes(p.id)).map(p => p.id));
      if (!left.length) return false;
      const tier = c.donation.tiers.find(t => t.id === tierId);
      e.donation = { tier: tierId, name: tier.name, cost: o.cost, grade: o.grade };
      const res = s.results[s.results.length - 1]; res.donated = o.cost; res.tier = tier.name;
      noteLog().donation = `${tier.name} ${o.cost}`;
      e.perk = { offer: left.slice(0, Math.max(1, sw.perkPick)), chosen: null, cards: 0 };
      s.phase = 'perk';
      if (e.perk.offer.length === 1) api.choosePerk(e.perk.offer[0]);
      return true;
    },
    choosePerk(id) {
      const e = s.end;
      if (s.phase !== 'perk' || e.perk.chosen || !e.perk.offer.includes(id)) return false;
      const r = E.grantPerk(ix, s.st, id);
      if (r.illegal) return false;
      s.st = r.state;
      for (const cid of r.cards) { s.hand.push({ t: 'lot', id: cid }); e.perk.cards += 1; }
      e.perk.chosen = id;
      s.results[s.results.length - 1].perk = ix.perks.get(id).name; noteLog().perk = ix.perks.get(id).name;
      return true;
    },
    chooseReward(special, pos) {
      if (s.phase !== 'reward' || !s.end.reward.offer.includes(special)) return { illegal: '고를 수 없다' };
      const r = applyOp({ type: 'addTile', pos, special });
      if (r.illegal) return r;
      Object.assign(noteLog().reward, { chosen: ix.tiles.get(special).name, pos });
      nextPrep();
      return { ok: true };
    },

    // 판의 기록 (제작 요청서 3.8절). 판 도중에도 낼 수 있다
    record() {
      const st = s.st;
      return {
        game: '욜로드워프 데모 5.2', version: data.version || 'demo5.2', data: `${data.version || ''} ${data.date || ''}`.trim(), seed: s.seed,
        switches: { ...sw, tilesStart: c.tilesStart },
        guests: s.guests.map((id, k) => ({ wave: c.guests.waves[k], name: ix.guests.get(id).name })),
        result: { outcome: s.outcome === 'clear' ? '완주' : s.outcome === 'fail' ? `웨이브 ${waveNo()}에서 쫓겨남` : `진행 중(웨이브 ${waveNo()}, ${s.phase})`, wave: waveNo(), totalSales: s.total, coupons: st.coupons,
          perks: st.perks.map(id => ix.perks.get(id).name), bestPay: s.bestPay ? s.bestPay.pay : 0, maxDays: s.maxLaps, landmarks: s.log.flatMap(l => l.landmarks.map(x => x.landmark)), permitPaid: s.log.reduce((a, l) => a + l.landmarks.reduce((b, x) => b + x.permit, 0), 0), finite: Number.isFinite(s.total) },
        waves: s.log.map((l, w) => { const r = s.results[w]; return { wave: w + 1, sales: r ? r.sales : null, minExchange: minOf(w), passed: r ? r.passed : null,
          couponsBeforeInterest: l.couponsBeforeInterest, couponsAfterInterest: l.couponsAfterInterest, guestDay: l.guestDay || null, couponsReceived: l.coupons, cardsShown: l.shown, cardsBought: l.bought, rerolls: l.rerolls, cardKeptInShop: l.keptInShop || null,
          cardsPlaced: l.used, merged: l.merged, fittingsReturned: l.returned, cardsDiscarded: l.discarded, cardsKeptInHand: l.keptCards, fittingPacks: l.packs, landmarks: l.landmarks, sold: l.sold, demolished: l.demolished,
          sends: (r ? r.sends : s.waveSends).map(({ laps, ...x }) => x), guest: r && r.guest ? { name: r.guest.name, sales: r.guest.sales, days: r.guest.laps, extraDays: r.guest.extraLaps, happyByDay: r.guest.happyByDay } : null,
          donation: l.donation, perk: l.perk, endOfWave: l.endEvents, reward: l.reward, boardAtEndOfPrep: l.board, specialTiles: l.tiles }; }),
        boardNow: boardSnap(), specialTilesNow: tilesSnap(), tiles: st.board.length, hand: s.hand.map(cardName),
      };
    },
  };
  setup();
  return api;
}
