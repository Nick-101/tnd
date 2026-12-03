// 욜로드워프 데모 5.2: 한 판을 처음부터 끝까지 굴리는 봇. 난수, 덱, 상점의 카드 뽑기, 사는 손, 놓는 손이 여기에 있다.
// 쓰는 법: node yolodwarf5_bot.mjs <판 수> [씨앗] [스위치 JSON] [옵션 JSON]
//   옵션: { "eliminate": true(최소 환전액에 못 미치면 끝낸다) | false(끝까지 돌려 매출만 본다), "donate": "max" | "none" | "low", "buyer": "smart" | "random", "couponWorth": 0.1 }
// 봇은 구조만 잰다. 사람은 봇보다 잘한다. 숫자는 비로만 읽는다.
// 봇이 못 하는 것: 웨이브 끝에 일하는 건물(대기업 사옥, 증권 거래소)과 철거를 읽는 건물의 값을 보지 못한다. 미리 짜야 값이 나오는 건물을 버린다.
//   갈래를 미리 고르지 않는다. 다시 뽑기를 첫 정비에 쓰지 않는다. 수의 계약(카드 남기기)과 이전 등록소(설비 옮기기)를 쓰지 않는다.
//   비싼 카드를 보고 상품권을 모으지 않는다. 되팔기는 살 수 없는 카드를 사려고 할 때만 쓴다. 귀빈의 날은 그 정비에만 대비한다(판을 시작할 때 보이는 귀빈을 미리 보고 짜지 않는다).
import { readFileSync } from 'node:fs';
import * as E from './reference_engine5.mjs';

export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (r, a) => a[Math.floor(r() * a.length)];
const pickW = (r, items, weights) => { const tot = weights.reduce((a, b) => a + b, 0); let x = r() * tot; for (let i = 0; i < items.length; i++) { x -= weights[i]; if (x < 0) return items[i]; } return items[items.length - 1]; };
const shuffle = (r, a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

// 덱: 드워프 90마리에서 30마리를 고르게 뽑고 10마리에 특성을 붙인다 (규칙 4.1)
export function makeDeck(ix, r) {
  const c = ix.c.deck;
  const deck = shuffle(r, ix.data.dwarves).slice(0, c.size).map(d => ({ id: d.id, likes: d.likes, dislike: d.dislike }));
  const order = shuffle(r, deck.map((d, i) => i)); let k = 0;
  for (const t of ix.data.traits) for (let n = 0; n < c.traitsEach; n++) deck[order[k++]].trait = t.id;
  return { deck };
}

// 상점: 카드 다섯 장. 자리에 갈래를 맡기지 않고 장마다 갈래를 확률로 뽑는다. 확률은 판 내내 같고 첫 정비만 다르다 (규칙 3.1)
// 카드: { t: 'shop' | 'support' | 'fitpack'(설비 꾸러미) | 'tile'(특수 칸) | 'lot'(빈 부지), id }. 꾸러미에서 고른 설비는 { t: 'fitting', id }
export function genShop(ix, st, r, hand = [], first = false) {
  const cfg = ix.c.cardShop, w = first ? cfg.firstOdds : cfg.odds;
  const usedSup = new Set([...st.board.filter(b => b && ix.supports.has(b)), ...hand.filter(cd => cd.t === 'support').map(cd => cd.id)]);
  const usedTile = new Set([...st.tiles.filter(Boolean), ...hand.filter(cd => cd.t === 'tile').map(cd => cd.id)]);
  const base = ix.data.shops.filter(s => s.tier === 1), baseW = base.map(s => (s.kindKey === 'rest' ? cfg.restWeight : 1));   // 여관은 다른 매장의 절반 확률
  const draw = kind => {
    if (kind === 'shop') return { t: 'shop', id: pickW(r, base, baseW).id };   // 매장: 1칸 매장 여섯에서. 지은 매장이 더 잘 뜨는 보정은 없다
    if (kind === 'fitpack') return { t: 'fitpack', id: 'fitpack' };
    if (kind.startsWith('support')) {   // 지원 건물: 그 크기에서, 보드와 패와 이 상점에 없는 것 가운데 고르게. 남은 것이 없으면 설비 꾸러미가 된다
      const size = +kind.slice(-1); const left = ix.data.supports.filter(s => s.size === size && !usedSup.has(s.id)).map(s => s.id);
      if (!left.length) return draw('fitpack'); const id = pick(r, left); usedSup.add(id); return { t: 'support', id };
    }
    if (kind === 'tile') {   // 칸: specialShare의 확률로 특수 칸(보드와 패와 이 상점에 없는 것). 아니면 빈 부지
      const left = ix.data.tiles.filter(t => t.special && !usedTile.has(t.id)).map(t => t.id);
      if (left.length && r() < cfg.specialShare) { const id = pick(r, left); usedTile.add(id); return { t: 'tile', id }; }
      return { t: 'lot', id: 'empty_lot' };
    }
    throw new Error(kind);
  };
  const kinds = Object.keys(w); const picks = []; for (let k = 0; k < cfg.slots; k++) picks.push(pickW(r, kinds, kinds.map(x => w[x])));
  return picks.map(kind => ({ card: draw(kind), sold: false }));
}
// 설비 꾸러미를 연다: 서로 다른 설비 packSize개
export const openPack = (ix, r) => shuffle(r, ix.data.fittings.map(f => f.id)).slice(0, ix.c.cardShop.packSize);

// 보드의 값: 덱에서 뽑은 표본 드워프의 평균 매출 × 보내는 횟수 + 다가오는 귀빈의 매출. 상품권을 내는 조각은 한 장을 매출의 worth로 친다
function evalBoard(ix, st, ctx) {
  let v = 0; const raw = { tip: 0, duty: 0, jars: {} };
  for (const d of ctx.sample) { const res = E.runDwarf(ix, st, d); v += res.sales; raw.tip += res.coupons.tip; raw.duty += res.coupons.duty; for (const [k, x] of Object.entries(res.coupons.jars)) raw.jars[k] = (raw.jars[k] || 0) + x; }
  const n = ctx.sample.length, sd = E.sends(ix, st); v = v / n * sd;
  if (ctx.worth) {
    const sc = x => x / n * sd, jars = {}; for (const [k, x] of Object.entries(raw.jars)) jars[k] = sc(x);
    const e = E.capEarned(ix, st, { tip: sc(raw.tip), duty: sc(raw.duty), jars });
    const has = t => st.board.some(b => b && ix.supports.has(b) && ix.supports.get(b).effect.type === t);
    const cps = e.tip + e.duty + e.jar + (has('lottery') ? ix.supports.get('lottery').effect.coupons : 0) + (has('bank') ? 1 : 0);
    v = (v + 1) * (1 + ctx.worth * cps);
  }
  if (ctx.guest && ctx.guestW > 0) v += E.runDwarf(ix, st, { ...ix.guests.get(ctx.guest), guest: true }).sales * ctx.guestW;   // 다가오는 귀빈의 매출
  return v;
}
const heads = st => st.board.map((b, i) => (b && b !== E.BODY ? i : -1)).filter(i => i >= 0);
// 자리 바꾸기와 보드의 매장끼리 합치기로 더 나아지는 동안 손본다
function improve(ix, st, ctx, passes = 2) {
  let cur = st, base = evalBoard(ix, cur, ctx);
  for (let p = 0; p < passes; p++) {
    let moved = false; const N = cur.board.length;
    for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) {
      if (cur.board[a] === E.BODY || cur.board[b] === E.BODY) continue; if (cur.board[a] === null && cur.board[b] === null) continue;
      if (cur.board[a] === cur.board[b] && !cur.fit[a].length && !cur.fit[b].length && cur.grow[a] === cur.grow[b]) continue;
      const nx = E.apply(ix, cur, { type: 'swap', a, b }); if (nx.illegal) continue; const v = evalBoard(ix, nx, ctx);
      if (v > base * 1.005 + 0.5) { cur = nx; base = v; moved = true; }
      if (cur.board[a] === E.BODY) break;   // 크기가 다른 것끼리 바꾸면 칸이 밀린다
    }
    if (!ctx.noMerge) for (const h of heads(cur)) {
      if (cur.board[h] === E.BODY || !cur.board[h] || !ix.shops.has(cur.board[h])) continue;
      for (const from of heads(cur)) { if (from === h || !E.nextTier(ix, cur.board[h], cur.board[from])) continue; const nx = E.apply(ix, cur, { type: 'merge', tile: h, from }); if (nx.illegal) continue; const v = evalBoard(ix, nx, ctx); if (v > base * 1.005 + 0.5) { cur = nx; base = v; moved = true; break; } }
    }
    if (!moved) break;
  }
  return cur;
}
// 카드 한 장을 가장 좋은 자리에 놓는다. 놓아서 나아지지 않으면 놓지 않는다(칸은 꼭 놓는다). { st, v, used }를 돌려준다.
function placeCard(ix, st, card, ctx, mode = 'smart') {
  const N = st.board.length, base = evalBoard(ix, st, ctx); const opts = [];
  const tryOp = op => { const nx = E.apply(ix, st, op); if (!nx.illegal) opts.push(nx); };
  if (card.t === 'lot') return { st: E.apply(ix, st, { type: 'addTile', pos: N, special: null }), v: base, used: true };
  if (card.t === 'tile') {
    for (let pos = 1; pos <= N; pos++) { const nx = E.apply(ix, st, { type: 'addTile', pos, special: card.id }); if (nx.illegal) continue; opts.push(nx);
      for (const j of heads(nx)) { const sw = E.apply(ix, nx, { type: 'swap', a: j, b: pos }); if (!sw.illegal) opts.push(sw); } }
  } else if (card.t === 'fitting') {
    for (const i of heads(st)) { const cap = E.fitCapAt(ix, st, i); if (st.fit[i].length >= cap) { for (const d of st.fit[i]) tryOp({ type: 'attach', tile: i, fitting: card.id, drop: d }); } else tryOp({ type: 'attach', tile: i, fitting: card.id }); }
  } else {
    const big = card.t === 'support' && ix.supports.get(card.id).size > 1;
    for (let i = 0; i < N; i++) {
      if (st.board[i] === E.BODY) continue;
      if (big || st.board[i] === null) tryOp({ type: 'build', id: card.id, gap: i, paid: card.paid });   // 큰 지원 건물은 어느 틈에나 놓아 본다
      else tryOp({ type: 'replace', tile: i, id: card.id, paid: card.paid });
      if (card.t === 'shop' && !ctx.noMerge && st.board[i] && ix.shops.has(st.board[i]) && E.nextTier(ix, st.board[i], card.id)) tryOp({ type: 'merge', tile: i, id: card.id, paid: card.paid });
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
  const { deck } = makeDeck(ix, r); const noMerge = !!o.noMerge, worth = o.couponWorth ?? 0.1;
  const guestIds = shuffle(r, ix.data.guests.map(g => g.id)).slice(0, c.guests.waves.length);
  const guestOf = w => { const k = c.guests.waves.indexOf(w); return k >= 0 ? guestIds[k] : null; };
  const nextGuest = w => { const k = c.guests.waves.findIndex(x => x >= w); return k >= 0 ? { id: guestIds[k], in: c.guests.waves[k] - w } : null; };
  let st = E.emptyState(ix), total = 0, alive = true; const log = [];
  let hand = [];   // 처음에는 패가 없다. 첫 정비는 첫 구매 할인이다
  const stat = { sells: 0, packs: 0, packUsed: 0, fitSeen: 0, cardsSeen: 0, bought: 0, used: 0, discarded: 0, supSeen: new Set(), supGot: new Set(), donations: [], perks: [], rerolls: 0, interest: 0, back: 0, econ: { lottery: 0, stock: 0, wrecker: 0, tip: 0, duty: 0, jar: 0, exchange: 0 }, events: {} };
  const handCap = ix.sw.handCap ?? 0;

  for (let w = 1; w <= c.waves && alive; w++) {
    // 정비
    { const c0 = st.coupons; st = E.startPrep(ix, st, w); stat.interest += st.coupons - c0; }
    const day = d => E.dayDwarf(ix, guestOf(w), d);   // 귀빈의 날이면 이 웨이브의 드워프는 모두 귀빈의 버릇을 갖는다
    const ng = nextGuest(w); const sample = shuffle(r, deck).slice(0, 6).map(day);
    const ctx = { sample, guest: ng ? ng.id : null, guestW: ng ? [1, 0.5, 0.25][ng.in] ?? 0 : 0, r, noMerge, worth };
    // 패의 카드를 놓아 본다. 놓지 못한(놓아서 나아지지 않는) 카드는 패에 남는다. 합치면서 돌아온 설비는 패로 온다
    const drain = () => { const b = st.back.map(id => ({ t: 'fitting', id })); if (b.length) { stat.back += b.length; st = { ...st, back: [] }; } return b; };
    const tryCards = cards => { const left = []; const q = [...cards]; while (q.length) { const cd = q.shift(); const res = placeCard(ix, st, cd, ctx, o.buyer === 'random' ? 'random' : 'smart'); if (res.used) { st = res.st; stat.used++; left.push(...drain()); } else left.push(cd); } return left; };
    const boardBefore = new Set(st.board);
    let held = tryCards(hand); hand = [];
    const first = w === 1;
    let shop = genShop(ix, st, r, held, first);
    const see = () => { for (const p of shop) { if (p.card.t === 'support') stat.supSeen.add(p.card.id); if (p.card.t === 'fitpack') stat.fitSeen++; } stat.cardsSeen += shop.length; }; see();
    const c0prep = st.coupons; const bigSeen = new Set(); let bigBought = 0;
    // 랜드마크: 서로 다른 업종의 III 둘이 보드에 있으면 인허가료를 모은다(그동안 카드를 사지 않는다). 모였으면 세운다
    const lmPairs = s0 => { const hs = []; s0.board.forEach((id, i) => { if (id && id !== E.BODY && ix.shops.has(id) && ix.shops.get(id).tier === 3) hs.push(i); }); const out = []; for (const a of hs) for (const b2 of hs) if (a < b2 && E.nextTier(ix, s0.board[a], s0.board[b2])) out.push([a, b2]); return out; };
    for (;;) { const ps = lmPairs(st); if (!ps.length || st.coupons < ix.c.landmark.permit) break; let bl = null; for (const [a, b2] of ps) { const nx = E.apply(ix, st, { type: 'merge', tile: a, from: b2 }); if (nx.illegal) continue; const im = improve(ix, nx, ctx); const v = evalBoard(ix, im, ctx); if (!bl || v > bl.v) bl = { v, st: im }; } if (!bl || bl.v <= evalBoard(ix, st, ctx)) break; st = bl.st; stat.landmarks = (stat.landmarks || 0) + 1; }
    const lmReserve = () => (o.noSave ? 0 : lmPairs(st).length ? ix.c.landmark.permit : 0);
    let bought = 0, rerolls = 0;
    for (;;) {
      if (first && o.firstMax && bought >= o.firstMax) break;
      const base = evalBoard(ix, st, ctx); let best = null;
      for (const p of shop) {
        if (p.sold) continue; const price = E.cardPrice(ix, p.card, first); if (price >= 5) bigSeen.add(p); if (st.coupons < price || st.coupons - price < lmReserve()) continue;
        let gain;
        if (o.buyer === 'random') gain = r();
        else if (p.card.t === 'lot') gain = st.board.includes(null) ? 0.03 : 0.3;
        else if (p.card.t === 'fitpack') { gain = 0; for (let z = 0; z < 2; z++) { let g = 0; for (const id of openPack(ix, r)) { const res = placeCard(ix, st, { t: 'fitting', id }, ctx); if (res.used && base > 0) g = Math.max(g, res.v / base - 1); } gain += g / 2; } }   // 꾸러미의 값은 두 번 열어 본 어림이다(실제로 열리는 것은 따로 뽑는다)
        else { const res = placeCard(ix, st, { ...p.card, paid: price }, ctx); gain = res.used ? (base > 0 ? res.v / base - 1 : 1) : 0; if (p.card.t === 'tile') gain += 0.1; }
        if (best === null || gain / price > best.score) best = { p, price, score: gain / price, gain };
      }
      if (!best || (o.buyer !== 'random' && best.gain < 0.08)) {
        // 살 수 없는 카드가 값을 한다면 건물 하나를 되팔아 산다
        if (!first && o.buyer !== 'random' && o.sell !== false && base > 0) {
          let pl = null;
          for (const p of shop) {
            if (p.sold || p.card.t === 'fitpack' || p.card.t === 'lot') continue; const price = E.cardPrice(ix, p.card, first); const need = price - st.coupons; if (need <= 0) continue;
            for (const h of heads(st)) {
              if (E.sellValue(ix, st, h) < need) continue;
              const s2 = E.apply(ix, st, { type: 'demolish', tile: h }); if (s2.illegal) continue; const res = placeCard(ix, s2, { ...p.card, paid: price }, ctx); const g = res.used ? res.v / base - 1 : 0;
              if (g >= (o.sellMin ?? 0.15) && (!pl || g > pl.g)) pl = { p, price, g, st: res.st };
            }
          }
          if (pl) { stat.sells++; st = { ...pl.st, coupons: pl.st.coupons - pl.price }; pl.p.sold = true; bought++; stat.bought++; if (pl.price >= 5) bigBought++; held.push(...drain()); continue; }
        }
        const rc = E.rerollPrice(ix, rerolls);
        if (!first && o.buyer !== 'random' && rerolls < (o.maxRerolls ?? 3) && st.coupons >= rc + (o.rerollReserve ?? 3) + lmReserve()) {
          st = { ...st, coupons: st.coupons - rc }; rerolls++; stat.rerolls++;
          shop = genShop(ix, st, r, held, first); see(); continue;
        }
        break;
      }
      st = { ...st, coupons: st.coupons - best.price }; best.p.sold = true; bought++; stat.bought++; if (best.price >= 5) bigBought++;
      if (best.p.card.t === 'fitpack') {   // 꾸러미: 설비 셋을 보고 하나를 고른다. 나머지는 사라진다. 달 곳이 없으면 고르지 않는다
        stat.packs++; let bb = null; for (const id of openPack(ix, r)) { const res = placeCard(ix, st, { t: 'fitting', id }, ctx, o.buyer === 'random' ? 'random' : 'smart'); if (res.used && (!bb || res.v > bb.v)) bb = res; }
        if (bb) { st = bb.st; stat.used++; stat.packUsed++; held.push(...drain()); }
      } else held.push(...tryCards([{ ...best.p.card, paid: best.price }]));
    }
    held = tryCards(held);
    for (const b of st.board) if (b && ix.supports.has(b) && !boardBefore.has(b)) stat.supGot.add(b);
    // 정비를 마칠 때 패는 상한까지만 남긴다. 봇은 칸, 지원 건물, 설비, 매장의 차례로 남긴다
    const pri = { tile: 0, lot: 0, support: 1, fitting: 2, shop: 3 };   // 꾸러미는 사는 자리에서 연다. 패에 들지 않는다 held.sort((a, b) => pri[a.t] - pri[b.t]);
    stat.discarded += Math.max(0, held.length - handCap); hand = held.slice(0, handCap);
    if (o.buyer !== 'random') { st = improve(ix, st, ctx); hand.push(...drain()); }

    // 웨이브
    let pile = shuffle(r, deck), revenue = 0; const salesByTile = st.board.map(() => 0); let extra = 0;
    const raw = { tip: 0, duty: 0, jars: {} };
    const runOne = d => { const res = E.runDwarf(ix, st, d); st = { ...st, grow: res.grow }; raw.tip += res.coupons.tip; raw.duty += res.coupons.duty; for (const [k, x] of Object.entries(res.coupons.jars)) raw.jars[k] = (raw.jars[k] || 0) + x; res.salesByTile.forEach((v, i) => { salesByTile[i] += v; }); revenue += res.sales; return res; };
    for (let k = 0; k < E.sends(ix, st); k++) {
      const offer = pile.splice(0, E.offerSize(ix, st)); if (!offer.length) break;
      let bd = null, bs = -1; for (const d0 of offer) { const d = day(d0); const s = E.runDwarf(ix, st, d).sales; if (s > bs) { bs = s; bd = d; } }
      runOne(bd);
    }
    const gid = guestOf(w); if (gid) extra = runOne({ ...ix.guests.get(gid), guest: true }).extraLaps;
    total += revenue;
    // 웨이브의 끝
    const T = E.minExchange(ix, w);
    const row = { wave: w, revenue, T, ratio: revenue / T, tiles: st.board.length, shops: st.board.filter(b => b && ix.shops.has(b)).length, maxTier: Math.max(1, ...st.board.map(b => (b && ix.shops.has(b) ? ix.shops.get(b).tier : 1))), bought, left: st.coupons, coupons: 0, donated: null, c0: c0prep, bigSeen: bigSeen.size, bigBought, firstBig: st.board.some(b => b && ix.supports.has(b) && ix.supports.get(b).size > 1) };
    if (revenue < T && o.eliminate) { alive = false; row.out = true; log.push(row); break; }
    { const c0 = st.coupons, wu = st.wreckerUsed; const ew = E.endWave(ix, st, E.capEarned(ix, st, raw)); st = ew.state;
      for (const ev of ew.events) { stat.events[ev.type] = (stat.events[ev.type] || 0) + 1; if (ev.type === 'lottery') stat.econ.lottery += ev.coupons; if (ev.type === 'stock') stat.econ.stock -= 1; if (ev.type === 'earned') { stat.econ.tip += ev.tip; stat.econ.duty += ev.duty; stat.econ.jar += ev.jar; } }
      if (!wu && st.wreckerUsed) stat.econ.wrecker += 1; void c0; }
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
    st = { ...st, coupons: st.coupons + ex2.coupons }; row.coupons = ex2.coupons; stat.econ.exchange += ex2.coupons;
    if (gid && revenue >= T) {
      const n = E.guestReward(ix, w, extra);
      if (n > 0) { const left = shuffle(r, ix.data.tiles.filter(t => t.special && !st.tiles.includes(t.id) && !hand.some(cd => cd.t === 'tile' && cd.id === t.id)).map(t => t.id)).slice(0, n);
        const ctx2 = { sample: shuffle(r, deck).slice(0, 6), guest: null, guestW: 0, r, noMerge, worth }; let best = null;
        for (const id of left) { const res = placeCard(ix, st, { t: 'tile', id }, ctx2); if (res.used && (!best || res.v > best.v)) best = res; }
        if (best) st = best.st; }
    }
    log.push(row);
  }
  const isShop = b => b && ix.shops.has(b), isSup = b => b && ix.supports.has(b);
  return { seed, cleared: alive && log.length === c.waves && !log.some(x => x.out), waves: log.filter(x => !x.out).length, total, log, st,
    end: { tiles: st.board.length, shops: st.board.filter(isShop).length, supports: st.board.filter(isSup), empty: st.board.filter(b => !b).length, fittings: st.fit.flat().length, special: st.tiles.filter(Boolean), perks: st.perks, coupons: st.coupons },
    stat: { ...stat, supSeen: stat.supSeen.size, supGot: stat.supGot.size } };
}

const q = (a, p) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.min(b.length - 1, Math.floor(p * b.length))] : 0; };
if (process.argv[1] && process.argv[1].endsWith('yolodwarf5_bot.mjs')) {
  const n = +(process.argv[2] || 100), seed0 = +(process.argv[3] || 20261201), sw = JSON.parse(process.argv[4] || '{}'), opt = JSON.parse(process.argv[5] || '{}');
  const ix = E.index(JSON.parse(readFileSync('yolodwarf5_data.json', 'utf8')), sw);
  const runs = []; for (let k = 0; k < n; k++) runs.push(playRun(ix, seed0 + k * 7919, opt));
  const out = { runs: n, cleared: Math.round(100 * runs.filter(x => x.cleared).length / n), wavesMedian: q(runs.map(x => x.waves), 0.5), totalMedian: q(runs.map(x => x.total), 0.5) };
  out.perWave = []; for (let w = 1; w <= ix.c.waves; w++) { const rows = runs.map(x => x.log.find(y => y.wave === w)).filter(Boolean); if (!rows.length) break;
    out.perWave.push({ wave: w, n: rows.length, T: rows[0].T, p10: q(rows.map(x => x.revenue), 0.1), p50: q(rows.map(x => x.revenue), 0.5), p90: q(rows.map(x => x.revenue), 0.9),
      pass: Math.round(100 * rows.filter(x => x.revenue >= x.T).length / rows.length), coupons: +(rows.reduce((a, x) => a + x.coupons, 0) / rows.length).toFixed(1), tiles: +(rows.reduce((a, x) => a + x.tiles, 0) / rows.length).toFixed(1) }); }
  const avg = f => +(runs.reduce((a, x) => a + f(x), 0) / n).toFixed(1);
  out.avg = { bought: avg(x => x.stat.bought), used: avg(x => x.stat.used), discarded: avg(x => x.stat.discarded), rerolls: avg(x => x.stat.rerolls), interest: avg(x => x.stat.interest), supSeen: avg(x => x.stat.supSeen), supGot: avg(x => x.stat.supGot), endTiles: avg(x => x.end.tiles), endShops: avg(x => x.end.shops), endSupports: avg(x => x.end.supports.length), endEmpty: avg(x => x.end.empty), fittings: avg(x => x.end.fittings), special: avg(x => x.end.special.length), perks: avg(x => x.end.perks.length) };
  const cnt = {}; for (const x of runs) for (const s of x.end.supports) cnt[s] = (cnt[s] || 0) + 1; out.endSupportShare = Object.fromEntries(Object.entries(cnt).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, Math.round(100 * v / n)]));
  console.log(JSON.stringify(out, null, process.argv.includes('brief') ? 0 : 1));
}
