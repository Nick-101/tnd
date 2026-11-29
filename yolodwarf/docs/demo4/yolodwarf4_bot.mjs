// 욜로드워프 데모 4.0: 한 판을 처음부터 끝까지 굴리는 봇. 난수, 덱, 팩 뽑기, 사는 손, 놓는 손이 여기에 있다.
// 쓰는 법: node yolodwarf4_bot.mjs <판 수> [씨앗] [스위치 JSON] [옵션 JSON]     (스위치 handCap: 패의 상한. 기본 5. 0이면 정비가 끝날 때 패가 사라진다)
//   옵션: { "eliminate": true(최소 환전액에 못 미치면 끝낸다) | false(끝까지 돌려 매출만 본다), "donate": "max" | "none" | "low", "buyer": "smart" | "random" }
// 봇은 구조만 잰다. 사람은 봇보다 잘한다. 숫자는 비로만 읽는다.
import { readFileSync } from 'node:fs';
import * as E from './reference_engine4.mjs';

export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (r, a) => a[Math.floor(r() * a.length)];
const pickW = (r, items, weights) => { const tot = weights.reduce((a, b) => a + b, 0); let x = r() * tot; for (let i = 0; i < items.length; i++) { x -= weights[i]; if (x < 0) return items[i]; } return items[items.length - 1]; };
const shuffle = (r, a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

// 덱: 인기 업종 둘, 비인기 업종 하나로 무게를 주어 30마리를 뽑고 10마리에 특성을 붙인다 (규칙 4.1)
export function makeDeck(ix, r) {
  const c = ix.c.deck, kinds = ix.c.kinds.filter(k => k !== '휴식');
  const pop = shuffle(r, kinds).slice(0, c.popularKinds), unpop = shuffle(r, kinds.filter(k => k !== '식당' && !pop.includes(k))).slice(0, c.unpopularKinds);
  const w = d => { let x = 1; for (const k of d.likes) x *= pop.includes(k) ? c.weights.likePopular : unpop.includes(k) ? c.weights.likeUnpopular : 1;
    x *= unpop.includes(d.dislike) ? c.weights.dislikeUnpopular : pop.includes(d.dislike) ? c.weights.dislikePopular : 1; return x; };
  let pool = [...ix.data.dwarves]; const deck = [];
  while (deck.length < c.size) { const d = pickW(r, pool, pool.map(w)); pool = pool.filter(x => x !== d); deck.push({ id: d.id, likes: d.likes, dislike: d.dislike }); }
  const order = shuffle(r, deck.map((d, i) => i)); let k = 0;
  for (const t of ix.data.traits) for (let n = 0; n < c.traitsEach; n++) deck[order[k++]].trait = t.id;
  return { deck, pop, unpop };
}

// 상점: 팩 셋을 깐다 (규칙 3.1, 3.2). 카드는 { t: 'shop' | 'support' | 'fitting' | 'lot' | 'tile', id }
export function genShop(ix, st, r, level, guestId, hand = [], first = false) {
  const cs = ix.c.shop, third = cs.thirdSlot[String(level)];
  const grades = ['N', 'G', pickW(r, ['N', 'G', 'R'], [third.N, third.G, third.R])];
  const usedSup = new Set([...st.board.filter(b => b && ix.supports.has(b)), ...hand.filter(cd => cd.t === 'support').map(cd => cd.id)]);   // 보드와 패에 있는 지원 건물은 나오지 않는다
  const usedTile = new Set(st.tiles.filter(Boolean));
  const shops = ix.data.shops.map(s => s.id), fits = ix.data.fittings.map(f => f.id);
  const guestShops = guestId ? ix.data.shops.filter(s => s.kinds.some(k => ix.guests.get(guestId).likes.includes(k))).map(s => s.id) : shops;
  const builtOk = () => st.board.map((b, i) => i).filter(i => st.board[i] && ix.shops.has(st.board[i]) && st.stars[i] < E.starCap(ix, st));
  const tilesLeft = () => ix.data.tiles.filter(t => t.special && !usedTile.has(t.id)).map(t => t.id);
  const draw = kind => {
    if (kind === 'shop') return { t: 'shop', id: pick(r, shops) };
    if (kind === 'guestShop') return { t: 'shop', id: pick(r, guestShops) };
    if (kind === 'fitting') return { t: 'fitting', id: pick(r, fits) };
    if (kind === 'support') { const left = ix.data.supports.map(s => s.id).filter(s => !usedSup.has(s)); if (!left.length) return draw('fitting'); const id = pick(r, left); usedSup.add(id); return { t: 'support', id }; }
    if (kind === 'builtShop') return { t: 'shop', id: st.board[pick(r, builtOk())], built: true };
    if (kind === 'emptyLot') return { t: 'lot', id: 'empty_lot' };
    if (kind === 'specialTile') { const id = pick(r, tilesLeft()); usedTile.add(id); return { t: 'tile', id }; }
    throw new Error(kind);
  };
  return grades.map(g => {
    const cands = ix.data.packs.filter(p => p.grade === g && (!p.minShopLevel || level >= p.minShopLevel));
    let p = pickW(r, cands, cands.map(x => x.weight));
    if ((p.head === 'builtShop' && !builtOk().length) || (p.head === 'specialTile' && !tilesLeft().length)) p = ix.data.packs.find(x => x.id === p.fallback);
    const nInner = g === 'G' ? ix.sw.premiumPackCards - 1 : p.inner;
    const head = draw(p.head), kinds = Object.keys(p.innerWeights), inner = [];
    for (let k = 0; k < nInner; k++) inner.push(draw(pickW(r, kinds, kinds.map(x => p.innerWeights[x]))));
    if (first && ix.c.firstPrep.guaranteeShop && head.t !== 'shop' && !inner.some(cd => cd.t === 'shop')) inner[0] = draw('shop');   // 첫 정비의 팩에는 매장이 한 장 이상 들어 있다
    return { pack: p.id, grade: g, head, inner, sold: false };
  });
}

// 보드의 값: 덱에서 뽑은 표본 드워프의 평균 매출 × 보내는 횟수 + 다가오는 귀빈의 몫
function evalBoard(ix, st, ctx) {
  let v = 0; for (const d of ctx.sample) v += E.runDwarf(ix, st, d).sales;
  v = v / ctx.sample.length * E.sends(ix, st);
  if (ctx.guest && ctx.guestW > 0) v += E.runDwarf(ix, st, { ...ix.guests.get(ctx.guest), guest: true }).sales * ctx.guestW;
  return v;
}
// 자리 바꾸기로 더 나아지는 동안 바꾼다
function improve(ix, st, ctx, passes = 2) {
  let cur = st, base = evalBoard(ix, cur, ctx); const N = cur.board.length;
  for (let p = 0; p < passes; p++) {
    let moved = false;
    for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) {
      if (cur.board[a] === null && cur.board[b] === null) continue; if (cur.board[a] === cur.board[b] && cur.stars[a] === cur.stars[b] && !cur.fit[a].length && !cur.fit[b].length && cur.grow[a] === cur.grow[b]) continue;
      const nx = E.apply(ix, cur, { type: 'swap', a, b }); const v = evalBoard(ix, nx, ctx);
      if (v > base * 1.005 + 0.5) { cur = nx; base = v; moved = true; }
    }
    if (!moved) break;
  }
  return cur;
}
// 카드 한 장을 가장 좋은 자리에 놓는다. 놓아서 나아지지 않으면 버린다(칸은 꼭 놓는다). { st, v, used }를 돌려준다.
function placeCard(ix, st, card, ctx, mode = 'smart') {
  const N = st.board.length, base = evalBoard(ix, st, ctx); const opts = [];
  const tryOp = op => { const nx = E.apply(ix, st, op); if (!nx.illegal) opts.push(nx); };
  if (card.t === 'lot') return { st: E.apply(ix, st, { type: 'addTile', pos: N, special: null }), v: base, used: true };
  if (card.t === 'tile') {
    for (let pos = 1; pos <= N; pos++) { const nx = E.apply(ix, st, { type: 'addTile', pos, special: card.id }); if (nx.illegal) continue; opts.push(nx);
      for (let j = 0; j < nx.board.length; j++) if (j !== pos && nx.board[j]) opts.push(E.apply(ix, nx, { type: 'swap', a: j, b: pos })); }
  } else if (card.t === 'fitting') {
    for (let i = 0; i < N; i++) { if (!st.board[i]) continue; if (st.fit[i].length >= E.fitCap(ix, st) && E.fitCap(ix, st) > 1) { for (const d of st.fit[i]) tryOp({ type: 'attach', tile: i, fitting: card.id, drop: d }); } else tryOp({ type: 'attach', tile: i, fitting: card.id }); }
  } else {
    for (let i = 0; i < N; i++) {
      if (st.board[i] === null) tryOp({ type: 'build', tile: i, id: card.id });
      else if (st.board[i] === card.id && card.t === 'shop') tryOp({ type: 'overlap', tile: i, id: card.id });
      else tryOp({ type: 'replace', tile: i, id: card.id });
    }
  }
  if (!opts.length) return { st, v: base, used: false };
  if (mode === 'random') { const nx = pick(ctx.r, opts); return { st: nx, v: evalBoard(ix, nx, ctx), used: true }; }
  let best = null, bv = -1; for (const nx of opts) { const v = evalBoard(ix, nx, ctx); if (v > bv) { bv = v; best = nx; } }
  if (card.t !== 'tile' && bv < base * 1.001 && base > 0) return { st, v: base, used: false };
  return { st: best, v: bv, used: true };
}

export function playRun(ix, seed, opt = {}) {
  const r = rng(seed), o = { eliminate: true, donate: 'max', buyer: 'smart', ...opt }; const c = ix.c;
  const { deck } = makeDeck(ix, r);
  const guestIds = shuffle(r, ix.data.guests.map(g => g.id)).slice(0, c.guests.waves.length);
  const guestOf = w => { const k = c.guests.waves.indexOf(w); return k >= 0 ? guestIds[k] : null; };
  const nextGuest = w => { const k = c.guests.waves.findIndex(x => x >= w); return k >= 0 ? { id: guestIds[k], in: c.guests.waves[k] - w } : null; };
  let st = E.emptyState(ix), level = 1, total = 0, alive = true; const log = [];
  let hand = [];   // 처음에는 패가 없다. 첫 정비의 팩은 첫 구매 할인이다
  const stat = { packs: 0, cards: hand.length, used: 0, discarded: 0, supSeen: new Set(), supGot: new Set(), donations: [], perks: [] };
  const handCap = ix.sw.handCap ?? 0;

  for (let w = 1; w <= c.waves && alive; w++) {
    // 정비
    st = E.startPrep(ix, st);
    const ng = nextGuest(w); const sample = shuffle(r, deck).slice(0, 6);
    const ctx = { sample, guest: ng ? ng.id : null, guestW: ng ? [1, 0.5, 0.25][ng.in] ?? 0 : 0, r };
    // 패의 카드를 놓아 본다. 놓지 못한(놓아서 나아지지 않는) 카드는 패에 남는다
    const tryCards = cards => { const left = []; for (const cd of cards) { const res = placeCard(ix, st, cd, ctx, o.buyer === 'random' ? 'random' : 'smart'); if (res.used) { st = res.st; stat.used++; } else left.push(cd); } return left; };
    const boardBefore = new Set(st.board);
    let held = tryCards(hand); hand = [];
    const first = w === 1;
    const shop = genShop(ix, st, r, level, ng ? ng.id : null, held, first);
    for (const p of shop) for (const cd of [p.head]) if (cd.t === 'support') stat.supSeen.add(cd.id);
    let bought = 0;
    for (;;) {
      const base = evalBoard(ix, st, ctx); let best = null;
      for (const p of shop) {
        if (p.sold) continue; const price = E.packPrice(ix, p.grade, bought, first); if (st.coupons < price) continue;
        let gain;
        if (o.buyer === 'random') gain = r();
        else if (p.head.t === 'lot') gain = st.board.includes(null) ? 0.03 : 0.3;
        else { const res = placeCard(ix, st, p.head, ctx); gain = res.used ? (base > 0 ? res.v / base - 1 : 1) : 0; if (p.head.t === 'tile') gain += 0.1; }
        gain += 0.04 * p.inner.length;                      // 속의 값은 모른다. 조금 쳐준다
        if (best === null || gain / price > best.score) best = { p, price, score: gain / price, gain };
      }
      if (first && o.firstBuy === 'cheapest') {   // 아끼는 손: 첫 정비에 가장 싼 팩 하나만 산다
        if (bought >= 1) break; const cheap = shop.filter(p => !p.sold).sort((a, b) => E.packPrice(ix, a.grade, 0, true) - E.packPrice(ix, b.grade, 0, true))[0]; best = { p: cheap, price: E.packPrice(ix, cheap.grade, 0, true), gain: 1 }; }
      if (!best || (o.buyer !== 'random' && best.gain < 0.08)) break;
      st = { ...st, coupons: st.coupons - best.price }; best.p.sold = true; bought++; stat.packs++;
      for (const cd of [best.p.head, ...best.p.inner]) if (cd.t === 'support') { stat.supSeen.add(cd.id); }
      stat.cards += 1 + best.p.inner.length; held.push(...tryCards([best.p.head, ...best.p.inner]));
    }
    held = tryCards(held);
    for (const b of st.board) if (b && ix.supports.has(b) && !boardBefore.has(b)) stat.supGot.add(b);
    // 정비를 마칠 때 패는 상한까지만 남긴다. 봇은 칸, 지원 건물, 설비, 매장의 차례로 남긴다
    const pri = { tile: 0, lot: 0, support: 1, fitting: 2, shop: 3 }; held.sort((a, b) => pri[a.t] - pri[b.t]);
    stat.discarded += Math.max(0, held.length - handCap); hand = held.slice(0, handCap);
    if (o.buyer !== 'random') st = improve(ix, st, ctx);

    // 웨이브
    let pile = shuffle(r, deck), revenue = 0; const salesByTile = st.board.map(() => 0); let extra = 0;
    const runOne = d => { const res = E.runDwarf(ix, st, d); st = { ...st, grow: res.grow }; res.salesByTile.forEach((v, i) => { salesByTile[i] += v; }); revenue += res.sales; return res; };
    for (let k = 0; k < E.sends(ix, st); k++) {
      const offer = pile.splice(0, E.offerSize(ix, st)); if (!offer.length) break;
      let bd = null, bs = -1; for (const d of offer) { const s = E.runDwarf(ix, st, d).sales; if (s > bs) { bs = s; bd = d; } }
      runOne(bd);
    }
    const gid = guestOf(w); if (gid) extra = runOne({ ...ix.guests.get(gid), guest: true }).extraLaps;
    total += revenue;
    // 웨이브의 끝
    const T = E.minExchange(ix, w); const row = { wave: w, revenue, T, ratio: revenue / T, tiles: st.board.length, shops: st.board.filter(b => b && ix.shops.has(b)).length, bought, left: st.coupons, coupons: 0, donated: null };
    if (revenue < T && o.eliminate) { alive = false; row.out = true; log.push(row); break; }
    st = E.endWave(ix, st, salesByTile).state;
    let tier = null;
    if (revenue >= T && o.donate !== 'none') { const ok = E.donationOptions(ix, w, revenue).filter(x => x.affordable); if (ok.length) tier = (o.donate === 'low' ? ok[0] : ok[ok.length - 1]).id; }
    const ex = revenue >= T ? E.exchange(ix, st, w, revenue, tier) : { coupons: ix.c.exchange.base, grade: 0 };   // 끝까지 돌리는 판에서는 못 미쳐도 기본 묶음을 준다
    if (ex.grade) {
      const left = ix.data.perks.filter(p => p.grade === ex.grade && !st.perks.includes(p.id));
      if (left.length) { const pk = pick(r, left).id; const g = E.grantPerk(ix, st, pk); st = g.state; hand.push(...g.cards.map(() => ({ t: 'lot', id: 'empty_lot' }))); stat.perks.push(pk); }
      stat.donations.push(tier); row.donated = tier;
    }
    // 기부로 받은 지역 화폐 우대는 이번 환전부터 듣는다
    const ex2 = revenue >= T ? E.exchange(ix, st, w, revenue, tier) : ex;
    st = { ...st, coupons: st.coupons + ex2.coupons }; row.coupons = ex2.coupons;
    if (gid && revenue >= T) {
      const n = E.guestReward(ix, w, extra);
      if (n > 0) { const left = shuffle(r, ix.data.tiles.filter(t => t.special && !st.tiles.includes(t.id)).map(t => t.id)).slice(0, n);
        const ctx2 = { sample: shuffle(r, deck).slice(0, 6), guest: null, guestW: 0, r }; let best = null;
        for (const id of left) { const res = placeCard(ix, st, { t: 'tile', id }, ctx2); if (res.used && (!best || res.v > best.v)) best = res; }
        if (best) st = best.st; }
      if (c.guests.shopLevelUpWaves.includes(w)) level = Math.min(3, level + 1);
    } else if (gid && !o.eliminate && c.guests.shopLevelUpWaves.includes(w)) level = Math.min(3, level + 1);
    log.push(row);
  }
  const isShop = b => b && ix.shops.has(b), isSup = b => b && ix.supports.has(b);
  return { seed, cleared: alive && log.length === c.waves && !log.some(x => x.out), waves: log.filter(x => !x.out).length, total, log,
    end: { tiles: st.board.length, shops: st.board.filter(isShop).length, supports: st.board.filter(isSup).map(b => b), empty: st.board.filter(b => !b).length, maxStars: Math.max(0, ...st.stars), fittings: st.fit.flat().length, special: st.tiles.filter(Boolean), perks: st.perks, coupons: st.coupons },
    stat: { packs: stat.packs, cards: stat.cards, used: stat.used, discarded: stat.discarded, supSeen: stat.supSeen.size, supGot: stat.supGot.size, donations: stat.donations, perks: stat.perks } };
}

const q = (a, p) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.min(b.length - 1, Math.floor(p * b.length))] : 0; };
if (process.argv[1] && process.argv[1].endsWith('yolodwarf4_bot.mjs')) {
  const n = +(process.argv[2] || 100), seed0 = +(process.argv[3] || 20261129), sw = JSON.parse(process.argv[4] || '{}'), opt = JSON.parse(process.argv[5] || '{}');
  const ix = E.index(JSON.parse(readFileSync('yolodwarf4_data.json', 'utf8')), sw);
  const runs = []; for (let k = 0; k < n; k++) runs.push(playRun(ix, seed0 + k * 7919, opt));
  const out = { runs: n, cleared: Math.round(100 * runs.filter(x => x.cleared).length / n), wavesMedian: q(runs.map(x => x.waves), 0.5), totalMedian: q(runs.map(x => x.total), 0.5) };
  out.perWave = []; for (let w = 1; w <= ix.c.waves; w++) { const rows = runs.map(x => x.log.find(y => y.wave === w)).filter(Boolean); if (!rows.length) break;
    out.perWave.push({ wave: w, n: rows.length, T: rows[0].T, p10: q(rows.map(x => x.revenue), 0.1), p25: q(rows.map(x => x.revenue), 0.25), p50: q(rows.map(x => x.revenue), 0.5), p75: q(rows.map(x => x.revenue), 0.75), p90: q(rows.map(x => x.revenue), 0.9),
      pass: Math.round(100 * rows.filter(x => x.revenue >= x.T).length / rows.length), coupons: +(rows.reduce((a, x) => a + x.coupons, 0) / rows.length).toFixed(1), tiles: +(rows.reduce((a, x) => a + x.tiles, 0) / rows.length).toFixed(1) }); }
  const avg = f => +(runs.reduce((a, x) => a + f(x), 0) / n).toFixed(1);
  out.avg = { packs: avg(x => x.stat.packs), cards: avg(x => x.stat.cards), used: avg(x => x.stat.used), discarded: avg(x => x.stat.discarded), supSeen: avg(x => x.stat.supSeen), supGot: avg(x => x.stat.supGot), endTiles: avg(x => x.end.tiles), endShops: avg(x => x.end.shops), endSupports: avg(x => x.end.supports.length), endEmpty: avg(x => x.end.empty), maxStars: avg(x => x.end.maxStars), fittings: avg(x => x.end.fittings), special: avg(x => x.end.special.length), perks: avg(x => x.end.perks.length) };
  const cnt = {}; for (const x of runs) for (const s of x.end.supports) cnt[s] = (cnt[s] || 0) + 1; out.endSupportShare = Object.fromEntries(Object.entries(cnt).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, Math.round(100 * v / n)]));
  const pc = {}; for (const x of runs) for (const s of x.end.perks) pc[s] = (pc[s] || 0) + 1; out.perkShare = pc;
  console.log(JSON.stringify(out, null, process.argv.includes('brief') ? 0 : 1));
}
