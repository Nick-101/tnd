// 한 판의 진행 (데모 4.0 규칙 문서의 1~4절, 12~13절). DOM을 쓰지 않는다. 계산과 보드에 손대는 일은 engine.js에 맡긴다.
// 단계(phase): intro → prep(정비: 상점과 받은 카드) → pick(드워프 고르기) … → guest(귀빈이 돌 차례) → judge(판정, 대기업 사옥)
//   → donate(기부) → perk(특혜가 나온다) → exchange(환전) → reward(귀빈의 보상) → prep … → over
// 인기 업종과 비인기 업종(덱의 색)은 넣지 않았다(사용자 요청). 덱은 90마리에서 고르게 뽑는다.
import { makeEngine } from './engine.js';
import { makeRng } from './rng.js';

export function createGame(data0, { seed, switches = {}, exchangeBase = null, tilesStart = null } = {}) {
  const c0 = data0.constants;
  const data = { ...data0, constants: { ...c0, exchange: { ...c0.exchange, base: exchangeBase ?? c0.exchange.base }, tilesStart: tilesStart ?? c0.tilesStart } };
  const c = data.constants;
  const engine = makeEngine(data, switches), sw = engine.sw;
  const isShop = id => !!engine.shop(id);
  const LAST = data.waves.length - 1;
  const pick = (r, a) => a[r.int(a.length)];
  const cardName = cd => (cd.t === 'fitting' ? engine.fitting(cd.id) : cd.t === 'lot' || cd.t === 'tile' ? engine.tile(cd.id) : engine.building(cd.id)).name;
  const isLand = cd => cd.t === 'lot' || cd.t === 'tile';
  const KEEP = c.handKeep ?? 5;                // 정비를 마칠 때 쥐고 갈 수 있는 카드의 수

  const st0 = engine.emptyState();
  const s = {
    seed: String(seed),
    options: { switches: { ...sw }, exchangeBase: c.exchange.base, tilesStart: c.tilesStart },
    phase: 'intro',
    wave: 0,                                   // 0부터. 화면에는 +1
    level: 1,                                  // 상점의 단계
    st: { ...st0, uid: st0.board.map(() => 0), nextUid: 1 },   // uid: 건물마다의 표. 건물을 따라 움직인다(웨이브의 매출을 건물에 적어 두려고)
    hand: [],                                  // 받은 카드: { t: 'shop' | 'support' | 'fitting' | 'lot' | 'tile', id }
    pending: [],                               // 다음 정비에 받을 카드 (개업 세트, 그린벨트 해제의 빈 부지)
    shop: [], bought: 0, pin: null, carry: null, opening: null,
    deck: [], guests: [],                      // guests: 귀빈 웨이브 차례대로의 귀빈 id
    hand3: [], order: [], orderPos: 0, sendIndex: 0,
    waveSales: 0, waveSends: [], salesByUid: {}, guestRun: null,
    results: [], log: [], total: 0,
    bestPay: null, maxLaps: 0,
    end: null, outcome: null,
  };
  const waveNo = () => s.wave + 1;
  const minOf = wave => engine.minExchange(wave + 1);
  const noteLog = () => s.log[s.wave];
  const guestOfWave = (w = s.wave) => { const k = c.guests.waves.indexOf(w + 1); return k >= 0 && s.guests[k] ? engine.guest(s.guests[k]) : null; };
  // 이번 분기의 귀빈: 이 웨이브나 그 뒤에 처음 오는 귀빈
  const nextGuest = (w = s.wave) => { const k = c.guests.waves.findIndex(x => x >= w + 1); return k >= 0 && s.guests[k] ? { k, wave: c.guests.waves[k], guest: engine.guest(s.guests[k]) } : null; };

  // ── 판을 시작할 때: 덱, 귀빈 셋, 개업 세트 ──
  function setup() {
    const rng = makeRng(`${s.seed}/deck`), dk = c.deck;
    s.deck = rng.shuffle(data.dwarves).slice(0, dk.size).map(d => ({ ...d, trait: null }));   // 90마리에서 고르게 30마리
    const lucky = rng.shuffle(s.deck.map((_, i) => i));
    let k = 0; for (const t of data.traits) for (let n = 0; n < dk.traitsEach && k < lucky.length; n++) s.deck[lucky[k++]].trait = t.id;
    const r2 = makeRng(`${s.seed}/start`);
    s.guests = r2.shuffle((data.guests || []).map(g => g.id)).slice(0, c.guests.waves.length);
    // 개업 세트: 주는 업종의 매장 1장, 그 스택을 읽는 업종의 매장 1장, 아무 매장 1장
    const os = c.openingSet, giver = pick(r2, os.giverKinds), of = kind => { const a = data.shops.filter(x => x.kinds.includes(kind)); return pick(r2, a.length ? a : data.shops).id; };
    const ids = [of(giver), of(os.readerOf[giver]), pick(r2, data.shops).id];
    s.pending = ids.slice(0, os.cards).map(id => ({ t: 'shop', id }));
  }

  // ── 상점: 팩 셋을 깐다 (규칙 3.1, 3.2). 참고: docs/demo4/yolodwarf4_bot.mjs의 genShop ──
  function genShop(st, r, level, guestId, held = []) {   // held: 쥐고 있는 카드와 남겨 둔 팩의 카드. 거기 있는 지원 건물과 특수 칸은 새 팩에 나오지 않는다
    const cs = c.shop, third = cs.thirdSlot[String(level)];
    const grades = cs.slots.map(g => (g === 'level' ? r.weighted(Object.keys(third), k => third[k]) : g));
    const usedSup = new Set(st.board.filter(b => b && engine.support(b)));
    const usedTile = new Set(st.tiles.filter(Boolean));
    for (const cd of held) { if (cd.t === 'support') usedSup.add(cd.id); if (cd.t === 'tile') usedTile.add(cd.id); }
    const shops = data.shops.map(x => x.id), fits = data.fittings.map(f => f.id);
    const g = guestId && engine.guest(guestId);
    const gs = g ? data.shops.filter(x => x.kinds.some(k => g.likes.includes(k))).map(x => x.id) : [];
    const guestShops = gs.length ? gs : shops;
    const builtOk = () => st.board.map((b, i) => i).filter(i => st.board[i] && isShop(st.board[i]) && st.stars[i] < engine.starCap(st));
    const tilesLeft = () => data.tiles.filter(t => t.special && !usedTile.has(t.id)).map(t => t.id);
    const draw = kind => {
      if (kind === 'shop') return { t: 'shop', id: pick(r, shops) };
      if (kind === 'guestShop') return { t: 'shop', id: pick(r, guestShops) };
      if (kind === 'fitting') return fits.length ? { t: 'fitting', id: pick(r, fits) } : draw('shop');
      if (kind === 'support') { const left = data.supports.map(x => x.id).filter(x => !usedSup.has(x)); if (!left.length) return draw('fitting'); const id = pick(r, left); usedSup.add(id); return { t: 'support', id }; }
      if (kind === 'builtShop') return { t: 'shop', id: st.board[pick(r, builtOk())], built: true };
      if (kind === 'emptyLot') return { t: 'lot', id: 'empty_lot' };
      if (kind === 'specialTile') { const id = pick(r, tilesLeft()); usedTile.add(id); return { t: 'tile', id }; }
      throw new Error('모르는 카드: ' + kind);
    };
    const dead = p => (p.head === 'builtShop' && !builtOk().length) || (p.head === 'specialTile' && !tilesLeft().length);
    return grades.map(gr => {
      let cands = data.packs.filter(p => p.grade === gr && (!p.minShopLevel || level >= p.minShopLevel));
      if (!cands.length) cands = data.packs.filter(p => !p.minShopLevel || level >= p.minShopLevel);
      let p = r.weighted(cands, x => x.weight);
      for (let guard = 0; guard < 4 && dead(p); guard++) p = data.packs.find(x => x.id === p.fallback) || data.packs.find(x => !dead(x)) || p;
      const nInner = p.grade === 'G' ? sw.premiumPackCards - 1 : p.inner;
      const head = draw(p.head), kinds = Object.keys(p.innerWeights), inner = [];
      for (let k = 0; k < nInner; k++) inner.push(draw(r.weighted(kinds, x => p.innerWeights[x])));
      return { pack: p.id, grade: p.grade, head, inner, sold: false };
    });
  }

  // ── 보드에 손대는 일. 엔진의 apply 하나로 미리 보기와 실제 결과가 나온다 ──
  const simulate = op => engine.apply(s.st, op);
  function applyOp(op) { const r = simulate(op); if (!r.illegal) s.st = r; return r; }
  // 카드를 칸에 놓으면 무슨 일이 되는가: 빈 칸이면 짓기, 같은 이름의 매장이면 겹치기, 다른 건물이면 바꿔 짓기
  const cardOp = (id, tile) => (s.st.board[tile] === null ? { type: 'build', tile, id } : s.st.board[tile] === id && isShop(id) ? { type: 'overlap', tile, id } : { type: 'replace', tile, id });
  // 받은 카드를 where에 쓰는 일. where: { tile } | { gap } | { pos }(칸 카드). extra: { transfer?, drop? }
  function opFor(card, where, extra = {}) {
    if (isLand(card)) return where.pos == null ? null : { type: 'addTile', pos: where.pos, special: card.t === 'lot' ? null : card.id };
    if (card.t === 'fitting') return where.tile == null ? null : { type: 'attach', tile: where.tile, fitting: card.id, ...(extra.drop ? { drop: extra.drop } : {}) };
    if (where.gap != null) return { type: 'insert', gap: where.gap, id: card.id };
    if (where.tile == null) return null;
    const op = cardOp(card.id, where.tile);
    return op.type === 'replace' && extra.transfer ? { ...op, transfer: extra.transfer } : op;
  }
  // 이전 등록소: 이 칸의 매장을 철거하면 ★과 설비를 옮길 곳을 물어야 하는가
  const canTransfer = tile => s.st.board.includes('relocation_office') && !!engine.support('relocation_office') && isShop(s.st.board[tile]) && (s.st.stars[tile] > 0 || s.st.fit[tile].length > 0)
    && s.st.board.some((b, i) => i !== tile && b && isShop(b));
  // 설비를 둘까지 다는 판에서 자리가 찼으면 덮을 것을 골라야 한다
  const needsDrop = (tile, fitting) => engine.fitCap(s.st) > 1 && s.st.fit[tile].length >= engine.fitCap(s.st) && !s.st.fit[tile].includes(fitting);

  function enterPrep() {
    s.phase = 'prep'; s.end = null; s.guestRun = null;
    const before = s.st.coupons;
    s.st = engine.startPrep(s.st);                               // 은행, 철거 업체
    s.log[s.wave] = { wave: waveNo(), level: s.level, bank: s.st.coupons - before, packs: [], bought: [], received: [], used: [], discarded: [], demolished: [], donation: null, perk: null, coupons: null, reward: null };
    for (const cd of s.pending) noteLog().received.push(cardName(cd));
    s.hand = [...s.hand, ...s.pending]; s.pending = [];   // 쥐고 온 카드는 그대로 있다
    const ng = nextGuest(), carried = s.carry; s.carry = null;
    s.shop = genShop(s.st, makeRng(`${s.seed}/shop/${s.wave}`), s.level, ng ? ng.guest.id : null, [...s.hand, ...(carried ? [carried.head, ...carried.inner] : [])]);
    if (carried) s.shop.push({ ...carried, carried: true });     // 수의 계약으로 남긴 팩은 넷째 자리에 깔린다
    s.bought = 0; s.pin = null; s.opening = null;
    noteLog().packs = s.shop.map(p => ({ pack: packName(p.pack), grade: p.grade, head: cardName(p.head), inner: p.inner.map(cardName), carried: !!p.carried }));
  }
  const packName = id => data.packs.find(p => p.id === id).name;
  // 첫 구매 할인: 판의 첫 팩은 값을 깎아 준다(가장 비싼 팩도 maxPrice장을 넘지 않는다). 하나를 사면 나머지는 제값이다
  const FP = c.firstPurchase || null;
  const discountOn = () => !!FP && s.wave === 0 && s.bought === 0;
  const priceOf = idx => { const g = s.shop[idx].grade; return discountOn() ? Math.min(FP.maxPrice, Math[FP.round || 'ceil'](c.shop.prices[g] * FP.ratio)) : engine.packPrice(g, s.bought); };
  const canMove = () => s.phase === 'prep' || s.phase === 'pick';
  const sendsNow = () => engine.sends(s.st);

  function nextHand() {
    const take = engine.offerSize(s.st);
    s.hand3 = s.order.slice(s.orderPos, s.orderPos + take).map(i => s.deck[i]);
    s.orderPos += take;
  }

  // 드워프나 귀빈 한 마리의 결과를 상태에 넣는다
  function commitRun(r, who) {
    const out = { ...r, dwarf: who, wave: s.wave, sendIndex: s.sendIndex, sends: sendsNow(), offer: s.hand3.slice(), target: minOf(s.wave), growBefore: [...s.st.grow],
      waveSalesBefore: s.waveSales, totalBefore: s.total, bestPayBefore: s.bestPay ? s.bestPay.pay : 0 };
    s.st = { ...s.st, grow: r.grow };
    s.waveSales += r.sales; s.total += r.sales;
    r.salesByTile.forEach((v, i) => { if (v) s.salesByUid[s.st.uid[i]] = (s.salesByUid[s.st.uid[i]] || 0) + v; });   // 2호점에서 올린 것도 그 매장의 매출이다
    if (r.laps > s.maxLaps) s.maxLaps = r.laps;
    if (r.bestPay > (s.bestPay ? s.bestPay.pay : 0)) s.bestPay = { pay: r.bestPay, dwarf: who.name, wave: s.wave };
    return out;
  }

  // 웨이브의 끝 (12절): 판정 → 대기업 사옥 → 기부 → 환전 → 귀빈의 보상
  function finishWave() {
    const T = minOf(s.wave), passed = s.waveSales >= T, cleared = passed && s.wave === LAST;
    s.end = { passed, cleared, sales: s.waveSales, min: T, ratio: s.waveSales / T, events: [], options: null, donation: null, perk: null, exchange: null, levelUp: false, reward: null };
    s.results.push({ wave: s.wave, sales: s.waveSales, min: T, passed, sends: s.waveSends, guest: s.guestRun, coupons: null, donated: 0, tier: null, perk: null });
    if (passed && !cleared) {
      const r = engine.endWave(s.st, s.st.board.map((_, i) => s.salesByUid[s.st.uid[i]] || 0));
      for (const e of r.events) {
        s.end.events.push({ type: 'merger', demolished: engine.building(e.shop).name, kept: engine.building(r.state.board[e.starTo]).name, tile: e.demolished, starTo: e.starTo });
        noteLog().demolished.push(`${engine.building(e.shop).name}(대기업 사옥)`);
      }
      s.st = r.state;
    }
    s.hand3 = [];
    s.phase = 'judge';
  }
  function doExchange() {
    const res = s.results[s.results.length - 1], d = s.end.donation;
    const ex = engine.exchange(s.st, waveNo(), s.end.sales, d && d.tier ? d.tier : null);
    s.st = { ...s.st, coupons: s.st.coupons + ex.coupons };
    s.end.exchange = { ...ex, base: c.exchange.base + (engine.hasPerk(s.st, 'local_currency') ? engine.perk('local_currency').effect.exchangeBase : 0), couponsAfter: s.st.coupons };
    res.coupons = ex.coupons; noteLog().coupons = ex.coupons;
    if (c.guests.shopLevelUpWaves.includes(waveNo()) && c.shop.thirdSlot[String(s.level + 1)]) { s.level += 1; s.end.levelUp = true; }   // 귀빈 웨이브의 판정을 통과하면 상점의 단계가 오른다
    s.phase = 'exchange';
  }
  function nextPrep() { s.wave += 1; enterPrep(); }

  const api = {
    state: s, data, engine, c, sw,
    minOf, canMove, sendsNow, discountOn, simulate, cardOp, opFor, canTransfer, needsDrop, guestOfWave, nextGuest, priceOf, cardName, packName, isLand,
    info: () => engine.read(s.st),
    isGuestWave: () => !!guestOfWave(),
    quarter: (w = s.wave) => ({ q: Math.floor(w / c.wavesPerQuarter) + 1, n: (w % c.wavesPerQuarter) + 1 }),

    begin() { if (s.phase !== 'intro') return false; enterPrep(); return true; },

    // 팩을 산다. 팩을 여는 꼴이 "한 장을 고른다"면 고를 때까지 opening에 둔다
    buy(idx) {
      const p = s.shop[idx];
      if (s.phase !== 'prep' || !p || p.sold || s.opening) return { illegal: '지금은 살 수 없다' };
      const price = priceOf(idx);
      if (s.st.coupons < price) return { illegal: '상품권이 모자라다' };
      s.st = { ...s.st, coupons: s.st.coupons - price };
      p.sold = true; p.paid = price; s.bought += 1; if (s.pin === idx) s.pin = null;
      const cards = [p.head, ...p.inner];
      noteLog().bought.push({ pack: packName(p.pack), price, cards: cards.map(cardName) });
      if (sw.packOpen === 'pick1') s.opening = { idx, cards };
      else { s.hand.push(...cards); for (const cd of cards) noteLog().received.push(cardName(cd)); }
      return { ok: true, cards, price, pick: sw.packOpen === 'pick1' };
    },
    choosePackCard(k) {
      if (!s.opening || !s.opening.cards[k]) return false;
      const cd = s.opening.cards[k];
      s.hand.push(cd); noteLog().received.push(cardName(cd));
      s.opening.cards.forEach((x, i) => { if (i !== k) noteLog().discarded.push(`${cardName(x)}(고르지 않음)`); });
      s.opening = null;
      return true;
    },
    // 수의 계약: 사지 않은 팩 하나를 다음 정비까지 남겨 둔다. 다시 누르면 푼다
    canPin: idx => s.phase === 'prep' && engine.hasPerk(s.st, 'private_contract') && !!s.shop[idx] && !s.shop[idx].sold && !s.shop[idx].carried,
    pin(idx) { if (!api.canPin(idx)) return false; s.pin = s.pin === idx ? null : idx; return true; },

    // 받은 카드를 쓴다. 할 수 없으면 { illegal }
    playCard(h, where, extra = {}) {
      const card = s.hand[h];
      if (s.phase !== 'prep' || !card) return { illegal: '지금은 쓸 수 없다' };
      const op = opFor(card, where, extra);
      if (!op) return { illegal: '여기에는 놓을 수 없다' };
      const was = op.type === 'replace' ? s.st.board[op.tile] : null, name = cardName(card);
      const covered = op.type === 'attach' ? (engine.fitCap(s.st) === 1 ? s.st.fit[op.tile][0] : op.drop) : null;
      const r = applyOp(op);
      if (r.illegal) return r;
      s.hand.splice(h, 1);
      const verb = { build: '짓기', overlap: '겹치기', replace: '바꿔 짓기', insert: '끼워 넣기', attach: '달기', addTile: '칸 끼워 넣기' }[op.type];
      const at = op.type === 'insert' ? `틈 ${op.gap}` : op.type === 'addTile' ? `${op.pos}번 칸 자리` : `${op.tile}번${was ? `, ${engine.building(was).name} 철거` : ''}${op.type === 'attach' ? ` ${engine.building(s.st.board[op.tile]).name}${covered ? `, ${engine.fitting(covered).name} 덮음` : ''}` : ''}`;
      noteLog().used.push(`${verb} ${name}(${at})${op.transfer ? ' · 이전 등록소로 옮김' : ''}`);
      if (was) noteLog().demolished.push(engine.building(was).name);
      return { ok: true, op };
    },
    discard(h) {
      const card = s.hand[h];
      if (s.phase !== 'prep' || !card || isLand(card)) return false;
      noteLog().discarded.push(cardName(card));
      s.hand.splice(h, 1);
      return true;
    },

    // 보드의 건물: 자리 바꾸기, 끼워 넣기(옮기기), 철거. 정비 때와 드워프를 고르기 전에 할 수 있다
    swap(a, b) { if (!canMove() || a === b || (s.st.board[a] === null && s.st.board[b] === null)) return false; return !applyOp({ type: 'swap', a, b }).illegal; },
    insertFrom(from, gap) { if (!canMove()) return false; return !applyOp({ type: 'insert', gap, from }).illegal; },
    demolish(tile, transfer = null) {
      if (!canMove() || s.st.board[tile] === null) return false;
      const name = engine.building(s.st.board[tile]).name;
      if (applyOp({ type: 'demolish', tile, ...(transfer ? { transfer } : {}) }).illegal) return false;
      noteLog().demolished.push(name + (transfer ? '(이전 등록소로 옮김)' : ''));
      return true;
    },

    // 정비를 마친다. 칸 카드는 꼭 놓아야 한다. 받은 카드는 KEEP장까지 쥐고 간다(넘는 만큼은 플레이어가 골라 버린다). 사지 않은 팩은 사라진다
    blockStart: () => (s.opening ? '팩에서 카드를 골라 주세요.' : s.hand.some(isLand) ? '받은 칸은 이번 정비에 꼭 놓아야 해요.' : s.hand.length > KEEP ? `받은 카드는 ${KEEP}장까지 쥐고 갈 수 있어요. ${s.hand.length - KEEP}장을 쓰거나 버려 주세요.` : null),
    handKeep: KEEP,
    startWave() {
      if (s.phase !== 'prep' || api.blockStart()) return false;
      noteLog().keptCards = s.hand.map(cardName);   // 쓰지 않은 카드는 다음 정비까지 쥐고 간다
      s.carry = s.pin != null && s.shop[s.pin] && !s.shop[s.pin].sold ? { ...s.shop[s.pin] } : null;
      if (s.carry) noteLog().kept = packName(s.carry.pack);
      s.phase = 'pick';
      s.order = makeRng(`${s.seed}/dwarves/${s.wave}`).shuffle(s.deck.map((_, i) => i));
      s.orderPos = 0; s.sendIndex = 0; s.waveSales = 0; s.waveSends = []; s.salesByUid = {}; s.guestRun = null;
      nextHand();
      return true;
    },

    // 화면 편의: 지금 보드에서 이 드워프를 보내면 매출이 얼마인가. 상태를 바꾸지 않는다
    previewSend(choice) { const r = engine.runDwarf(s.st, s.hand3[choice], { events: false }); return { sales: r.sales, laps: r.laps }; },

    // 드워프를 보낸다. 결과(기록 포함)를 돌려주고 상태를 진행한다. 화면은 기록을 재생만 한다
    send(choice) {
      const dwarf = s.hand3[choice];
      if (s.phase !== 'pick' || !dwarf) return null;
      const out = commitRun(engine.runDwarf(s.st, dwarf), dwarf);
      s.waveSends.push({ name: dwarf.name, sales: out.sales, laps: out.laps });
      s.sendIndex += 1;
      if (s.sendIndex < sendsNow()) nextHand();
      else if (api.isGuestWave()) { s.hand3 = []; s.phase = 'guest'; }   // 드워프를 다 보낸 뒤에 귀빈이 마지막으로 돈다
      else finishWave();
      return out;
    },
    runGuest() {
      if (s.phase !== 'guest') return null;
      const g = { ...guestOfWave(), guest: true };
      const out = commitRun(engine.runDwarf(s.st, g), g);
      s.guestRun = { id: g.id, name: g.name, sales: out.sales, laps: out.laps, extraLaps: out.extraLaps };
      finishWave();
      return out;
    },

    // 웨이브의 끝을 한 걸음 나아간다
    proceed() {
      const e = s.end;
      if (s.phase === 'judge') {
        if (!e.passed || e.cleared) { s.outcome = e.cleared ? 'clear' : 'fail'; s.phase = 'over'; }
        else if (sw.donation && c.donation.waves.includes(waveNo())) { e.options = engine.donationOptions(waveNo(), e.sales); s.phase = 'donate'; }
        else doExchange();
      } else if (s.phase === 'perk') { if (!e.perk.chosen) return false; doExchange(); }
      else if (s.phase === 'exchange') {
        if (c.guests.rewardWaves.includes(waveNo()) && s.guestRun) {
          const count = engine.guestReward(waveNo(), s.guestRun.extraLaps);
          const held = s.carry ? [s.carry.head, ...s.carry.inner].filter(cd => cd.t === 'tile').map(cd => cd.id) : [];
          const pool = makeRng(`${s.seed}/reward/${s.wave}`).shuffle(data.tiles.filter(t => t.special && !s.st.tiles.includes(t.id) && !held.includes(t.id)).map(t => t.id));
          e.reward = { count, offer: pool.slice(0, count) };
          noteLog().reward = { extraLaps: s.guestRun.extraLaps, offer: e.reward.offer.map(id => engine.tile(id).name), chosen: null, pos: null };
        }
        if (e.reward && e.reward.offer.length) s.phase = 'reward'; else nextPrep();
      } else return false;
      return true;
    },
    // 기부한다. tierId가 null이면 거절이다. 무엇이 나올지는 내기 전에는 알 수 없다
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
      e.perk = { offer: left.slice(0, Math.max(1, sw.perkPick)), chosen: null, starTo: null };
      s.phase = 'perk';
      if (e.perk.offer.length === 1) api.choosePerk(e.perk.offer[0]);
      return true;
    },
    choosePerk(id) {
      const e = s.end;
      if (s.phase !== 'perk' || e.perk.chosen || !e.perk.offer.includes(id)) return false;
      const r = engine.grantPerk(s.st, id);
      if (r.illegal) return false;
      e.perk.starTo = r.state.stars.findIndex((v, i) => v !== s.st.stars[i]);
      s.st = r.state;
      for (const cid of r.cards) s.pending.push({ t: 'lot', id: cid });
      e.perk.chosen = id;
      s.results[s.results.length - 1].perk = engine.perk(id).name; noteLog().perk = engine.perk(id).name;
      return true;
    },

    // 귀빈의 보상: 특수 칸 하나를 골라 틈에 끼워 넣는다. pos는 1부터 칸 수까지(칸 수면 마지막 칸의 뒤)
    chooseReward(special, pos) {
      if (s.phase !== 'reward' || !s.end.reward.offer.includes(special)) return false;
      if (applyOp({ type: 'addTile', pos, special }).illegal) return false;
      Object.assign(noteLog().reward, { chosen: engine.tile(special).name, pos });
      nextPrep();
      return true;
    },

    // 판의 기록 (제작 요청서 3.6절). JSON으로 내보낸다
    record() {
      const st = s.st, info = engine.read(st);
      return {
        game: '욜로드워프 데모 4.0', data: `${data.version || ''} ${data.date || ''}`.trim(), seed: s.seed,
        switches: { ...sw, exchangeBase: c.exchange.base, tilesStart: c.tilesStart, deckColor: false },
        guests: s.guests.map((id, k) => ({ wave: c.guests.waves[k], name: engine.guest(id).name })),
        result: { outcome: s.outcome === 'clear' ? '완주' : s.outcome === 'fail' ? `웨이브 ${waveNo()}에서 쫓겨남` : '진행 중', wave: waveNo(), totalSales: s.total, coupons: st.coupons, perks: st.perks.map(id => engine.perk(id).name), shopLevel: s.level,
          bestPay: s.bestPay ? s.bestPay.pay : 0, maxLaps: s.maxLaps },
        waves: s.results.map((r, w) => { const l = s.log[w] || {}; return { wave: w + 1, sales: r.sales, minExchange: r.min, passed: r.passed, couponsReceived: r.coupons, bankCoupons: l.bank || 0, shopLevel: l.level,
          packsOffered: l.packs, packsBought: l.bought, packKept: l.kept || null, cardsReceived: l.received, cardsUsed: l.used, cardsDiscarded: l.discarded, cardsKept: l.keptCards || [], demolished: l.demolished,
          donation: l.donation, perk: l.perk, sends: r.sends, guest: r.guest ? { name: r.guest.name, sales: r.guest.sales, extraLaps: r.guest.extraLaps } : null, reward: l.reward }; }),
        board: st.board.map((b, i) => ({ tile: i, building: b ? engine.building(b).name : null, stars: st.stars[i], grow: st.grow[i] / 10, fittings: st.fit[i].map(f => engine.fitting(f).name),
          special: st.tiles[i] ? engine.tile(st.tiles[i]).name : null, kept: st.kept[i] / 10, top: info.top === i })),
      };
    },
  };
  setup();
  return api;
}
