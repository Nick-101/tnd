// 검증 (데모 5.2). 쓰는 법: node test/all.test.mjs  (또는 npm test)
// 1) yolodwarf5_testcases.json의 사례 1,076개  2) 참고 엔진과 무작위 보드로 맞대기  3) 상점의 확률, 설비 꾸러미, 덱
// 4) 판의 흐름(상점, 다시 뽑기, 이자, 패, 합치기, 큰 건물 옮기기, 되팔기, 귀빈의 날, 기부, 환전, 스위치, 기록)  5) 봇으로 한 판 끝까지(쉬움)  6) 데이터를 바꾸면 따라 바뀌는가
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as E from '../js/engine.js';
import { createGame } from '../js/game.js';
import { makeRng } from '../js/rng.js';
import * as ref from '../docs/demo5/reference_engine5.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(readFileSync(join(root, 'data/yolodwarf5_data.json'), 'utf8'));
const tc = JSON.parse(readFileSync(join(root, 'data/yolodwarf5_testcases.json'), 'utf8'));
const ix = E.index(data), rx = ref.index(data), c = data.constants;
const SN = { hunger: '허기', fullness: '포만감', tipsy: '취기', hype: '행복', all: '스택' };

let fail = 0, checks = 0;
const check = (ok, msg) => { checks++; if (!ok) { fail++; if (fail < 40) console.log('  어긋남: ' + msg); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const section = name => { const f0 = fail, c0 = checks; return () => console.log(`[${name}] 확인 ${checks - c0}개${fail > f0 ? ` · 어긋남 ${fail - f0}` : ''}`); };
const near = (got, want, tol, msg) => check(Math.abs(got - want) <= tol, `${msg}: ${got.toFixed(1)} (기대 ${want}±${tol})`);
const strip = st => { const { uid, nextUid, ...rest } = st; return rest; };
const row = st => st.board.map(b => (b === null ? '_' : b === '#' ? '#' : b)).join(' ');

// ── 1. 검증 사례 ─────────────────────────────────────────────
{
  let pass = 0; const groups = {};
  for (const k of tc.cases) {
    const got = JSON.parse(JSON.stringify(E.runCase(ix, k))), ok = same(got, k.expected);
    groups[k.group] = groups[k.group] || [0, 0]; groups[k.group][1]++; if (ok) { pass++; groups[k.group][0]++; }
    else console.log(`  어긋남 ${k.id} (${k.group}, ${k.note})`);
  }
  console.log(`[검증 사례] 통과 ${pass} / ${tc.cases.length}  (${Object.entries(groups).map(([g, [a, b]]) => `${g} ${a}/${b}`).join(', ')})`);
  fail += tc.cases.length - pass;
}

// ── 2. 참고 엔진과 맞대기 + 화면이 쓰는 기록이 결과와 맞는지 ───
const tier1 = data.shops.filter(x => x.tier === 1).map(x => x.id);
function randomOp(rng, st) {
  const N = st.board.length, hs = E.heads(st), any = () => rng.int(N), head = () => (hs.length ? hs[rng.int(hs.length)] : 0), k = rng.int(12), paid = () => (rng.rand() < 0.4 ? { paid: rng.int(4) } : {});
  if (k < 3) return { type: 'build', id: rng.rand() < 0.6 ? tier1[rng.int(tier1.length)] : data.supports[rng.int(data.supports.length)].id, gap: rng.int(N + 1), ...paid() };
  if (k < 5) return rng.rand() < 0.6 ? { type: 'merge', tile: head(), id: tier1[rng.int(tier1.length)], ...paid() } : { type: 'merge', tile: head(), from: head() };
  if (k === 5) return { type: 'move', from: head(), gap: rng.int(N + 1) };
  if (k === 6) return { type: 'swap', a: any(), b: any() };
  if (k === 7) return { type: 'attach', tile: head(), fitting: data.fittings[rng.int(data.fittings.length)].id, ...(rng.rand() < 0.5 ? { drop: (st.fit[head()] || [])[0] } : {}) };
  if (k === 8) return { type: 'addTile', pos: 1 + rng.int(N), special: rng.rand() < 0.4 ? null : data.tiles[rng.int(data.tiles.length)].id };
  if (k === 9) return { type: 'demolish', tile: head(), ...(rng.rand() < 0.3 ? { transfer: { to: head(), fittings: (st.fit[head()] || []).slice(0, 1) } } : {}) };
  if (k === 10) return { type: 'replace', tile: head(), id: rng.rand() < 0.5 ? tier1[rng.int(tier1.length)] : data.supports[rng.int(data.supports.length)].id, ...paid() };
  const h = head(), sh = ix.shops.get(st.board[h]);
  return { type: 'merge', tile: h, id: sh ? tier1.find(t => ix.shops.get(t).kindKey === sh.kindKey) : 'photo_booth' };
}
const randomDwarf = rng => { const d = data.dwarves[rng.int(data.dwarves.length)]; return { likes: d.likes, dislike: d.dislike, trait: rng.rand() < 0.3 ? data.traits[rng.int(data.traits.length)].id : undefined }; };
{
  const done = section('참고 엔진과 무작위 보드 1,500개');
  const rng = makeRng('diff5'); let bigBoards = 0;
  for (let n = 0; n < 1500; n++) {
    let a = E.emptyState(ix, 8 + rng.int(10)); a.perks = rng.shuffle(data.perks.map(p => p.id)).slice(0, rng.int(4)); a.coupons = rng.int(15);
    a = { ...a, uid: a.board.map(() => 0), nextUid: 1 }; let b = strip(a);
    for (let k = 0; k < 14 + rng.int(20); k++) {
      const op = randomOp(rng, a), p = E.apply(ix, a, op), q = ref.apply(rx, b, op);
      check(!!p.illegal === !!q.illegal && (p.illegal ? p.illegal === q.illegal : same(strip(p), q)), `${op.type}이 참고 엔진과 다르다 (${n}) ${JSON.stringify(op)}`);
      if (!p.illegal) { a = p; b = q; }
      if (rng.rand() < 0.1) { a = E.startPrep(ix, a, 3); b = ref.startPrep(rx, b, 3); }   // 철거 업체가 다시 일하게
      if (!p.illegal) check(a.uid.every((u, i) => (u > 0) === (a.board[i] !== null && a.board[i] !== '#')) && new Set(a.uid.filter(Boolean)).size === a.uid.filter(Boolean).length, `건물의 표가 어긋난다 (${n}) ${op.type}`);
    }
    for (const i of E.heads(a)) if (ix.shops.has(a.board[i]) && rng.rand() < 0.4) { a.grow[i] = rng.int(60); b.grow[i] = a.grow[i]; }
    if (a.board.includes('#')) bigBoards++;
    const dwarves = [randomDwarf(rng), randomDwarf(rng), randomDwarf(rng)], guest = rng.rand() < 0.4 ? data.guests[rng.int(data.guests.length)].id : null;
    check(same(E.runWave(ix, a, dwarves, guest), ref.runWave(rx, b, dwarves, guest)), `웨이브가 참고 엔진과 다르다 (${n})`);
    const d = guest ? { ...ix.guests.get(guest), guest: true } : dwarves[0], r = E.runDwarf(ix, a, d), q = ref.runDwarf(rx, b, d);
    check(r.sales === q.sales && same(r.grow, q.grow) && same(r.coupons, q.coupons) && r.laps === q.laps, `기록을 남기는 셈이 참고 엔진과 다르다 (${n})`);
    const uses = r.events.filter(e => e.type === 'use');
    check(uses.reduce((x, e) => x + e.pay, 0) === r.sales, `기록의 매출 합이 다르다 (${n})`);
    check(uses.every(e => typeof E.formulaText(e, SN) === 'string'), `계산식 글자 (${n})`);
    const starts = r.events.filter(e => e.type === 'lapStart');
    check(starts.length === r.laps && r.events.every(e => e.step === undefined || e.step < starts[e.lap - 1].path.length), `바퀴의 기록이 어긋난다 (${n})`);
    const earned = { tip: rng.int(4), duty: rng.int(5), jar: rng.int(3) };
    const ew = E.endWave(ix, a, earned), rw = ref.endWave(rx, b, earned);
    check(same(strip(ew.state), rw.state) && same(ew.events, rw.events), `웨이브의 끝이 다르다 (${n})`);
    check(same(strip(E.startPrep(ix, a, 3)), ref.startPrep(rx, b, 3)), `정비의 시작이 다르다 (${n})`);
    const pk = data.perks[rng.int(9)].id, g1 = E.grantPerk(ix, a, pk), g2 = ref.grantPerk(rx, b, pk);
    check(!!g1.illegal === !!g2.illegal && (g1.illegal || same(strip(g1.state), g2.state)), `특혜가 다르다 (${n})`);
    for (const i of E.heads(a)) check(E.sellValue(ix, a, i) === ref.sellValue(rx, b, i), `되파는 값 (${n})`);
    check(same(E.dayDwarf(ix, guest, dwarves[0]), ref.dayDwarf(rx, guest, dwarves[0])), `귀빈의 날의 드워프 (${n})`);
    for (const i of E.heads(a)) { const rc = E.reach(ix, a, i); check(Array.isArray(rc.hit) && rc.hit.every(j => ix.shops.has(a.board[j]) || a.board[j]), `겨냥 (${n})`); }
  }
  check(bigBoards > 600, `큰 건물이 있는 보드 ${bigBoards}`);
  done();
}

// ── 3. 상점과 덱 ─────────────────────────────────────────────
{
  const done = section('상점의 확률, 설비 꾸러미, 덱 (정비마다 15,000장)');
  const packSeen = {};
  for (const later of [0, 1]) {   // 0은 첫 정비
    const cnt = {}; let n = 0, dup = 0, onBoard = 0, spec = 0, tiles = 0, dupTile = 0, big = 0; const shopSeen = {};
    for (let k = 0; k < 3000; k++) {
      const g = createGame(data, { seed: `S${later}-${k}` }), s = g.state, rng = makeRng(`sb${later}-${k}`);
      let st = s.st;
      if (later) {
        for (const id of rng.shuffle(data.supports.map(x => x.id)).slice(0, rng.int(5))) { const r = E.apply(ix, st, { type: 'build', id, gap: 0 }); if (!r.illegal) st = r; }
        st = E.apply(ix, st, { type: 'build', id: 'photo_booth', gap: 0 }); st = E.apply(ix, st, { type: 'addTile', pos: 1, special: 'rotary' });
        s.hand.push({ t: 'support', id: 'bank' }, { t: 'tile', id: 'lookout' }); s.wave = 1;
      }
      s.st = st; g.begin();
      check(s.shop.length === c.cardShop.slots, '카드 다섯 장');
      const seen = new Set(), seenT = new Set();
      for (const x of s.shop) {
        const cd = x.card, key = cd.t === 'support' ? 'support' + ix.supports.get(cd.id).size : cd.t === 'lot' || cd.t === 'tile' ? 'tile' : cd.t; cnt[key] = (cnt[key] || 0) + 1; n++;
        if (cd.t === 'support') { if (seen.has(cd.id)) dup++; seen.add(cd.id); if (s.st.board.includes(cd.id) || (later && cd.id === 'bank')) onBoard++; if (ix.supports.get(cd.id).size > 1) big++; }
        if (cd.t === 'tile') { spec++; if (seenT.has(cd.id) || cd.id === 'rotary' || cd.id === 'lookout') dupTile++; seenT.add(cd.id); }
        if (key === 'tile') tiles++;
        if (cd.t === 'shop') { shopSeen[cd.id] = (shopSeen[cd.id] || 0) + 1; check(ix.shops.get(cd.id).tier === 1, '윗등급 매장은 뜨지 않는다'); }
        check(cd.t !== 'fitting', '설비는 낱장으로 뜨지 않는다');
        check(g.priceOf(s.shop.indexOf(x)) === (later ? c.cardShop.prices : c.cardShop.firstPrices)[key], '카드의 값');
      }
      if (later && k < 400) { const i = s.shop.findIndex(x => x.card.t === 'fitpack'); if (i >= 0) { s.st.coupons = 9; const r = g.buy(i);
        check(r.ok && s.pack && s.pack.offer.length === c.cardShop.packSize && new Set(s.pack.offer).size === c.cardShop.packSize && s.pack.offer.every(f => ix.fittings.has(f)), '꾸러미: 서로 다른 설비 셋');
        check(g.buy(0).illegal && g.reroll().illegal && !g.startWave() && g.choosePack('nope').illegal, '고르기 전에는 다른 일을 못 한다');
        for (const f of s.pack.offer) packSeen[f] = (packSeen[f] || 0) + 1;
        const pick = s.pack.offer[1], h0 = s.hand.length; check(g.choosePack(pick).ok && !s.pack && s.hand.length === h0 + 1 && s.hand[h0].id === pick && s.hand[h0].t === 'fitting' && s.log[1].packs.length === 1 && s.log[1].packs[0].shown.length === 3, '하나만 패에 든다. 기록에 남는다'); } }
    }
    const w = later ? c.cardShop.odds : c.cardShop.firstOdds;
    for (const key of ['shop', 'support1', 'support2', 'support3', 'fitpack', 'tile']) near(100 * (cnt[key] || 0) / n, w[key] || 0, 1.5, `${later ? '그 뒤' : '첫 정비'} ${key}`);
    check(dup === 0, `같은 상점에 같은 지원 건물이 두 번 (${dup})`); check(onBoard === 0, `보드나 패에 있는 지원 건물이 상점에 (${onBoard})`); check(dupTile === 0, `보드나 패에 있는 특수 칸이 상점에 (${dupTile})`);
    if (!later) check(spec === 0 && tiles === 0 && big === 0, '첫 정비에는 칸과 큰 지원 건물이 없다');
    else { near(100 * spec / tiles, 100 * c.cardShop.specialShare, 5, '칸 가운데 특수 칸'); check(big > 0 && spec > 0, '둘째 정비부터 큰 지원 건물과 특수 칸이 뜬다'); }
    const others = tier1.filter(id => id !== 'inn').map(id => shopSeen[id] || 0), avg = others.reduce((a, b) => a + b, 0) / others.length;
    check(Object.keys(shopSeen).length === 6 && tier1.length === 6 && Math.max(...others) / Math.min(...others) < 1.25, `매장은 여섯 가지뿐이고 여관 말고는 고르게 (${Math.min(...others)}~${Math.max(...others)})`);
    near(shopSeen.inn / avg, c.cardShop.restWeight, 0.08, '여관은 다른 매장의 절반 확률');
  }
  check(Object.keys(packSeen).length === data.fittings.length, `꾸러미에 설비 18가지가 모두 나온다 (${Object.keys(packSeen).length})`);
  { const a = createGame(data, { seed: 'pk' }), b = createGame(data, { seed: 'pk' }); const open = g => { g.begin(); g.state.shop[0] = { card: { t: 'fitpack', id: 'fitpack' }, sold: false }; g.state.shop[1] = { card: { t: 'fitpack', id: 'fitpack' }, sold: false }; g.buy(0); const x = [...g.state.pack.offer]; g.choosePack(x[0]); g.buy(1); return [x, [...g.state.pack.offer]]; };
    const A = open(a), B = open(b); check(same(A, B) && !same(A[0], A[1]), '같은 씨앗에서 같은 순서로 사면 같은 셋'); }
  const likes = {};
  for (let k = 0; k < 300; k++) {
    const s = createGame(data, { seed: `D${k}` }).state;
    check(s.deck.length === c.deck.size && new Set(s.deck.map(d => d.id)).size === c.deck.size, '덱 30마리');
    check(data.traits.every(t => s.deck.filter(d => d.trait === t.id).length === c.deck.traitsEach), '특성을 두 마리씩');
    check(s.guests.length === 3 && new Set(s.guests).size === 3 && s.hand.length === 0, '귀빈 셋, 패 없음');
    for (const d of s.deck) for (const x of d.likes) likes[x] = (likes[x] || 0) + 1;
  }
  const v = Object.values(likes); check(Math.max(...v) / Math.min(...v) < 1.25, '덱은 고르게 뽑는다');
  done();
}

// ── 4. 판의 흐름 ─────────────────────────────────────────────
const fresh = (seed, opt = {}) => { const g = createGame(data, { seed, ...opt }); g.begin(); return g; };
const give = (g, ...cards) => { for (const cd of cards) g.state.hand.push(typeof cd === 'string' ? { t: ix.shops.has(cd) ? 'shop' : ix.supports.has(cd) ? 'support' : ix.fittings.has(cd) ? 'fitting' : cd === 'empty_lot' ? 'lot' : 'tile', id: cd } : cd); };
const play = (g, id, where, extra) => g.playCard(g.state.hand.findIndex(cd => cd.id === id), where, extra);
// 이 웨이브의 매출을 손으로 넣고 웨이브를 끝낸다
function endWith(g, sales, guestExtra = null) {
  const s = g.state; if (s.phase === 'prep') { while (g.blockStart()) g.discard(s.hand.length - 1); g.startWave(); }
  while (s.phase === 'pick') { if (s.sendIndex === g.sendsNow() - 1) { const add = sales - s.waveSales; s.waveSales += add; s.total += add; } const o = g.send(0); if (s.phase === 'guest' || s.phase === 'judge') { const d = o.sales; void d; } }
  if (s.phase === 'guest') { g.runGuest(); }
  // 마지막 드워프와 귀빈이 번 만큼은 그대로 얹힌다. 판정을 다시 맞춘다
  if (guestExtra != null && s.guestRun) s.guestRun.extraLaps = guestExtra;
}
{
  const done = section('판의 흐름');
  const g = fresh('flow'), s = g.state, P = c.cardShop;
  check(s.st.board.length === c.tilesStart && s.st.coupons === c.startCoupons && s.hand.length === 0 && s.shop.length === 5 && g.first(), '판의 시작: 12칸, 상품권 5장, 패 없음, 카드 다섯 장');
  check(s.shop.every(x => ['shop', 'support'].includes(x.card.t)), '첫 정비에는 매장과 1칸 지원 건물만');
  const p0 = g.priceOf(0), b = g.buy(0);
  check(b.ok && s.st.coupons === c.startCoupons - p0 && s.shop[0].sold && s.hand.length === 1 && g.buy(0).illegal, '산 카드는 패에 들고 품절이 된다');
  check(g.priceOf(1) === (s.shop[1].card.t === 'shop' ? P.firstPrices.shop : P.firstPrices.support1), '여러 장을 사도 값이 오르지 않는다(첫 구매 할인)');
  // 다시 뽑기: 1장에서 시작해 +1. 다섯 장이 모두 새로 깔린다
  const before = s.st.coupons;
  check(g.rerollCost() === 1 && g.reroll().ok && s.st.coupons === before - 1 && s.shop.length === 5 && !s.shop.some(x => x.sold) && g.rerollCost() === 2, '다시 뽑기 1장, 그다음 2장');
  g.reroll(); check(s.st.coupons === before - 3 && g.rerollCost() === 3 && s.log[0].rerolls === 2 && s.log[0].shown.length === 3, '다시 뽑은 횟수와 깔린 카드가 기록된다');
  s.st.coupons = 0; check(g.reroll().illegal === '상품권이 모자라다' && g.buy(1).illegal === '상품권이 모자라다', '상품권이 모자라면 못 뽑고 못 산다');

  // 합치기를 손으로: 선술집에 선술집을 두 번 → 선술집 III(3칸). 같은 매장끼리만, III까지
  s.hand = []; give(g, 'dive_bar', 'dive_bar', 'dive_bar', 'dive_bar', 'photo_booth');
  play(g, 'dive_bar', { tile: 0 });
  check(g.opFor({ t: 'shop', id: 'photo_booth' }, { tile: 0 }).type === 'replace' && E.nextTier(ix, 'dive_bar', 'photo_booth') === null && E.nextTier(ix, 'swimming_pool', 'noodle_shop') === null, '다른 매장은 합쳐지지 않는다(바꿔 짓기가 된다)');
  for (let k = 0; k < 2; k++) check(play(g, 'dive_bar', { tile: 0 }).ok, `선술집 합치기 ${k + 1}`);
  check(s.st.board[0] === 'bar_3' && same(s.st.board.slice(1, 3), ['#', '#']) && E.sizeAt(s.st, 0) === 3 && E.fitCapAt(ix, s.st, 0) === 3 && ix.shops.get('bar_3').name === '선술집 III', '선술집 III: 3칸, 설비 자리 셋');
  check(E.nextTier(ix, 'bar_3', 'dive_bar') === null && g.opFor({ t: 'shop', id: 'dive_bar' }, { tile: 0 }).type === 'replace', 'III에는 더 합치지 못한다');
  check(E.nextTier(ix, 'inn', 'inn') === null && c.maxTier === 3, '여관에는 여관이 합쳐지지 않는다');
  check(s.log[0].merged.length === 2 && s.log[0].merged[0].includes('선술집 II'), '합친 것이 기록된다');
  // 랜드마크: 서로 다른 업종의 III 둘. 인허가료 10장. 9장이면 못 세우고 10장이면 세운다
  const g2 = fresh('lm'), s2 = g2.state; give(g2, 'swimming_pool', 'swimming_pool', 'swimming_pool', 'noodle_shop', 'noodle_shop', 'noodle_shop', 'photo_booth');
  play(g2, 'swimming_pool', { tile: 0 }); play(g2, 'swimming_pool', { tile: 0 }); play(g2, 'swimming_pool', { tile: 0 }); play(g2, 'noodle_shop', { tile: 3 }); play(g2, 'noodle_shop', { tile: 3 }); play(g2, 'noodle_shop', { tile: 3 });
  check(s2.st.board[0] === 'gym_3' && s2.st.board[3] === 'food_3' && E.nextTier(ix, 'gym_3', 'food_3') === 'lm_food_gym' && E.isLandmark(ix, 'lm_food_gym') && g2.boardOp(3, { tile: 0 }).type === 'merge', '수영장 III과 국숫집 III은 랜드마크로 합칠 수 있다');
  s2.st.coupons = c.landmark.permit - 1; const empty0 = s2.st.board.filter(b => b === null).length;
  check(g2.boardPlay(3, { tile: 0 }).illegal === '인허가료가 모자란다' && s2.st.board[3] === 'food_3' && s2.st.coupons === c.landmark.permit - 1, '상품권이 9장이면 세우지 못한다');
  s2.st.coupons = c.landmark.permit; const lm = g2.boardPlay(3, { tile: 0 });
  check(lm.ok && s2.st.board[0] === 'lm_food_gym' && E.sizeAt(s2.st, 0) === 4 && s2.st.coupons === 0 && s2.st.board.filter(b => b === null).length === empty0 + 2 && E.fitCapAt(ix, s2.st, 0) === 4, '10장이면 프로틴 식당(4칸)이 서고 상품권이 10장 준다. 두 칸이 빈다');
  check(s2.log[0].landmarks.length === 1 && s2.log[0].landmarks[0].landmark === '프로틴 식당' && s2.log[0].landmarks[0].permit === 10 && s2.log[0].coupons.permit === -10 && lm.text.includes('인허가'), '세운 랜드마크와 낸 인허가료가 기록된다');
  check(s2.st.paid[0] === 12 && g2.sellValue(0) === 6 && E.nextTier(ix, 'lm_food_gym', 'swimming_pool') === null && g2.opFor({ t: 'shop', id: 'photo_booth' }, { tile: 0 }).type === 'replace', '랜드마크: 되팔면 재료에 낸 값의 절반(인허가료는 안 돌아온다). 더 합치지 못한다');
  { const rec2 = g2.record(); check(same(rec2.result.landmarks, ['프로틴 식당']) && rec2.result.permitPaid === 10 && rec2.waves[0].landmarks.length === 1, '기록: 세운 랜드마크와 인허가료'); }
  check(g2.simulate({ type: 'merge', tile: 0, id: 'gym_3' }).illegal, '랜드마크의 재료는 패의 카드가 될 수 없다');
  // 꽉 찬 보드: 카드는 합칠 수 없고 보드의 매장끼리는 합쳐진다
  const g3 = fresh('full'), s3 = g3.state; for (let k = 0; k < 12; k++) { give(g3, k < 3 ? 'dive_bar' : tier1[k % tier1.length]); g3.playCard(0, { tile: k }); }
  give(g3, 'dive_bar');
  check(!s3.st.board.includes(null) && play(g3, 'dive_bar', { tile: 0 }).illegal === '빈 칸이 모자란다' && s3.hand.length === 1, '꽉 찬 보드에서는 카드를 합칠 수 없다');
  const r3 = g3.boardPlay(1, { tile: 0 }); check(r3.ok && r3.op.type === 'merge' && s3.st.board[0] === 'bar_2' && s3.st.board[1] === '#', '보드의 매장끼리는 합쳐진다');
  check(g3.boardPlay(2, { tile: 0 }).ok && s3.st.board[0] === 'bar_3' && s3.st.board[2] === '#', '보드의 선술집을 선술집 II에 합친다');
  // 설비: 합칠 때 겹치는 설비는 패로 돌아온다
  const g4 = fresh('fit'), s4 = g4.state; give(g4, 'gift_shop', 'gift_shop', 'jumbo', 'jumbo', 'neon_sign');
  play(g4, 'gift_shop', { tile: 0 }); play(g4, 'gift_shop', { tile: 3 }); play(g4, 'jumbo', { tile: 0 }); play(g4, 'jumbo', { tile: 3 });
  check(g4.needsDrop(0, 'neon_sign') && play(g4, 'neon_sign', { tile: 0 }, { drop: 'jumbo' }).ok && same(s4.st.fit[0], ['neon_sign']), '자리가 하나여도 찼으면 묻는다(덮을 설비를 넘긴다)');
  give(g4, 'jumbo'); play(g4, 'jumbo', { tile: 0 }); s4.st.fit[0] = ['jumbo'];
  const m4 = g4.boardPlay(3, { tile: 0 }); check(m4.ok && same(m4.back, ['jumbo']) && s4.hand.some(cd => cd.id === 'jumbo') && same(s4.st.fit[0], ['jumbo']) && s4.st.back.length === 0, '겹치는 설비는 패로 돌아온다');
  give(g4, 'famous', 'open_run'); play(g4, 'famous', { tile: 0 });
  check(g4.needsDrop(0, 'open_run') && play(g4, 'open_run', { tile: 0 }).illegal === '덮을 설비를 골라야 한다' && play(g4, 'open_run', { tile: 0 }, { drop: 'jumbo' }).ok && same(s4.st.fit[0], ['open_run', 'famous']), '자리가 찼으면 덮을 설비를 고른다');
  give(g4, 'megaphone', 'vault'); play(g4, 'vault', { tile: 6 });
  check(play(g4, 'megaphone', { tile: 0 }).illegal === '달 수 없는 건물' && play(g4, 'megaphone', { tile: 6 }).ok, '확성기는 겨냥하는 지원 건물에만');

  // 큰 건물을 옮긴다: 3칸 건물을 틈으로, 크기가 다른 건물과 자리 바꾸기, 건물이 걸친 칸 사이에는 칸을 못 넣는다
  const g5 = fresh('big'), s5 = g5.state; give(g5, 'overpass', 'photo_booth', 'terminus', 'empty_lot', 'empty_lot');
  play(g5, 'overpass', { tile: 0 }); play(g5, 'photo_booth', { tile: 3 }); play(g5, 'terminus', { tile: 4 });
  check(row(s5.st).startsWith('overpass # # photo_booth terminus # _'), '3칸, 1칸, 2칸'); 
  check(g5.boardPlay(0, { gap: 12 }).ok && s5.st.board[9] === 'overpass' && s5.st.board[11] === '#', '3칸 건물을 맨 뒤의 틈으로 옮긴다(덩어리째)');
  const pubAt = s5.st.board.indexOf('photo_booth'), sw5 = g5.boardPlay(pubAt, { tile: 9 });
  check(sw5.ok && sw5.op.type === 'swap' && E.sizeAt(s5.st, s5.st.board.indexOf('overpass')) === 3 && s5.st.board.indexOf('overpass') < s5.st.board.indexOf('photo_booth') && s5.st.board[11] === 'photo_booth', '크기가 다른 건물과 자리를 바꾼다');
  const op5 = s5.st.board.indexOf('overpass');
  check(play(g5, 'empty_lot', { pos: op5 + 1 }).illegal === '건물이 걸친 칸 사이' && play(g5, 'empty_lot', { pos: 0 }).illegal && play(g5, 'empty_lot', { pos: op5 + 3 }).ok && s5.st.board.length === 13, '건물이 걸친 칸 사이에는 칸을 끼워 넣을 수 없다');
  check(g5.simulate({ type: 'build', id: 'photo_booth', gap: op5 + 1 }).illegal === '건물이 걸친 칸 사이', '건물이 걸친 칸 사이는 틈이 아니다');
  give(g5, 'relocation_office', 'night_light'); play(g5, 'relocation_office', { gap: 0 }); const ov = s5.st.board.indexOf('overpass'), tm = s5.st.board.indexOf('terminus'); play(g5, 'night_light', { tile: ov });
  check(g5.canTransfer(ov) && g5.demolish(ov, { to: tm, fittings: ['night_light'] }).ok && same(s5.st.fit[s5.st.board.indexOf('terminus')], ['night_light']) && !s5.st.board.includes('overpass'), '이전 등록소: 철거하면서 설비를 옮긴다');

  // 패의 상한, 이자, 환전과 기부
  const g6 = fresh('eco'), s6 = g6.state, T = w => g6.minOf(w);
  give(g6, 'photo_booth', 'photo_booth', 'photo_booth', 'photo_booth', 'photo_booth', 'empty_lot', 'jumbo');
  check(s6.hand.length === 7 && g6.blockStart() && !g6.startWave() && g6.discard(6) && g6.discard(5) && !g6.blockStart(), '패는 5장까지 남긴다. 버릴 카드는 플레이어가 고른다');
  s6.st.coupons = 0; endWith(g6, T(0) * 4 + 5); check(s6.phase === 'judge' && s6.end.passed && s6.hand.length === 5, '통과. 패는 그대로'); g6.proceed();
  check(s6.phase === 'exchange' && s6.st.coupons === c.exchange.base + 2 && s6.end.exchange.nextStepAt === T(0) * 8, '첫 웨이브에는 기부가 없고, 4배면 6장');
  s6.st.coupons = 12; g6.proceed();
  check(s6.phase === 'prep' && s6.wave === 1 && s6.st.coupons === 14 && s6.log[1].interest === 2 && s6.hand.length === 5 && !g6.first(), '둘째 정비: 이자 2장(12장 → 14장), 패가 이어진다, 할인이 끝난다');
  check(g6.priceOf(0) === P.prices[s6.shop[0].card.t === 'support' ? 'support' + ix.supports.get(s6.shop[0].card.id).size : s6.shop[0].card.t === 'lot' ? 'tile' : s6.shop[0].card.t], '둘째 정비부터 제값');
  s6.hand = []; endWith(g6, T(1) * 4 + 80); g6.proceed();
  check(s6.phase === 'donate' && same(s6.end.options.map(o => o.affordable), [true, true, false]) && !g6.donate('patron'), '둘째 웨이브에는 기부를 청한다');
  const c0 = s6.st.coupons; check(g6.donate('sponsor') && s6.phase === 'perk' && s6.st.perks.length === 1 && ix.perks.get(s6.st.perks[0]).grade === 2, '후원 → 큰 특혜'); g6.proceed();
  check(s6.phase === 'exchange' && s6.end.exchange.donated === T(1) * 2 && s6.st.coupons === c0 + c.exchange.base + 1, '기부한 돈을 뺀 나머지를 환전한다'); g6.proceed();
  endWith(g6, T(2), 1); g6.proceed(); check(s6.phase === 'exchange', '귀빈 웨이브의 환전'); g6.proceed();
  check(s6.phase === 'reward' && s6.end.reward.offer.length === 2, '추가 바퀴 1번이면 특수 칸 후보 둘(늘 하나 + 하나)');
  const N6 = s6.st.board.length; check(g6.chooseReward(s6.end.reward.offer[0], N6).ok && s6.st.board.length === N6 + 1 && s6.st.tiles[N6] && s6.phase === 'prep', '보상을 끼워 넣으면 다음 정비');
  const rec = JSON.parse(JSON.stringify(g6.record()));
  check(rec.seed === 'eco' && rec.waves.length === 4 && rec.waves[1].donation.startsWith('후원') && rec.waves[0].couponsReceived.exchange === 6 && rec.waves[1].couponsReceived.interest === 2 && Array.isArray(rec.waves[0].boardAtEndOfPrep) && rec.waves[2].reward.chosen && rec.result.outcome.startsWith('진행 중'), '판의 기록(판 도중에도)');
  check(rec.version === 'demo5.2' && rec.game.includes('5.2') && rec.waves[0].sends.every(x => Array.isArray(x.happyByDay) && x.happyByDay.length === x.days && !('laps' in x)) && 'maxDays' in rec.result && Array.isArray(rec.result.landmarks) && rec.waves[1].couponsBeforeInterest === 12 && rec.waves[1].couponsAfterInterest === 14 && rec.waves[2].guestDay && rec.waves[2].guestDay.quirk && Array.isArray(rec.waves[0].sold) && Array.isArray(rec.waves[0].fittingPacks) && rec.waves[0].sends.every(x => 'trait' in x && x.offered.length === 3) && rec.boardNow.every(b => 'paid' in b), '기록: version, 이자 앞뒤의 상품권, 귀빈의 날, 되판 것, 꾸러미, 드워프의 특성, 낸 값');
  { const gz = fresh('rw0'); endWith(gz, gz.minOf(0)); gz.proceed(); gz.proceed(); endWith(gz, gz.minOf(1)); gz.proceed(); if (gz.state.phase === 'donate') gz.donate(null); gz.proceed(); endWith(gz, gz.minOf(2), 0); gz.proceed(); gz.proceed();
    check(gz.state.phase === 'reward' && gz.state.end.reward.offer.length === 1, '귀빈이 추가 바퀴를 못 돌아도 후보 하나'); }

  // 웨이브 끝에 일하는 건물과 상품권을 내는 조각
  const g7 = fresh('end'), s7 = g7.state; give(g7, 'gift_shop', 'conglomerate_tower', 'photo_booth', 'lottery', 'wrecker', 'tip_box');
  ['gift_shop', 'conglomerate_tower', 'photo_booth', 'lottery', 'wrecker', 'tip_box'].forEach((id, k) => play(g7, id, { tile: k }));
  s7.st.coupons = 0; endWith(g7, T(0));
  check(s7.end.events.some(e => e.type === 'merger' && e.demolished === '기념품 가게') && !s7.st.board.includes('gift_shop') && s7.st.grow[s7.st.board.indexOf('photo_booth')] === 30, '대기업 사옥: 이전 매장을 헐고 다음 매장의 배율 +3.0');
  check(s7.log[0].coupons.lottery === 2 && s7.log[0].coupons.resale === 0 && s7.st.coupons === 2 + s7.log[0].coupons.tip && !s7.st.wreckerUsed, '복권 판매점 2장. 대기업 사옥이 허는 것은 되파는 것이 아니다(철거 업체도 일하지 않는다)');

  // 되팔기 (규칙 3.5절): 산 카드가 낸 값을 기억한다
  const nonBar = tier1.filter(id => ix.shops.get(id).kindKey !== 'fun' && ix.shops.get(id).kindKey !== 'rest'), otherA = nonBar[0], otherB = nonBar.find(id => ix.shops.get(id).kindKey !== ix.shops.get(otherA).kindKey);
  const gr = createGame(data, { seed: 'resale' }), sr = gr.state; gr.begin();
  const buyKind = (g, t, size) => { const s = g.state; for (let n = 0; n < 60; n++) { const i = s.shop.findIndex(x => !x.sold && x.card.t === t && (t !== 'support' || ix.supports.get(x.card.id).size === size) && x.card.id !== 'inn' && !(t === 'support' && ['wrecker', 'relocation_office', 'recycling_center'].includes(x.card.id))); if (i >= 0) { s.st.coupons = 20; g.buy(i); return s.hand[s.hand.length - 1]; } s.st.coupons = 99; g.reroll(); } return null; };
  const c1 = buyKind(gr, 'shop'); check(c1 && c1.paid === P.firstPrices.shop, '첫 구매 할인으로 산 카드는 반값을 기억한다');
  check(gr.playCard(sr.hand.indexOf(c1), { tile: 0 }).ok && sr.st.paid[0] === 1 && gr.sellValue(0) === 0, '첫 정비에 1장에 산 매장을 되팔면 0장');
  { const cp = sr.st.coupons, r = gr.demolish(0); check(r.ok && r.sell === 0 && sr.st.coupons === cp && sr.log[0].sold.length === 1 && sr.log[0].sold[0].coupons === 0, '되판 것이 기록된다(0장)'); }
  const s1 = buyKind(gr, 'support', 1); check(s1 && s1.paid === P.firstPrices.support1 && gr.playCard(sr.hand.indexOf(s1), { tile: 3 }).ok && gr.sellValue(3) === 1, '첫 구매 할인으로 산 지원 건물 1칸(2장)은 1장');
  sr.hand = []; sr.st.coupons = 0; endWith(gr, gr.minOf(0)); gr.proceed(); gr.proceed();
  const c2 = buyKind(gr, 'shop'); check(c2.paid === P.prices.shop && gr.playCard(sr.hand.indexOf(c2), { tile: 0 }).ok && gr.sellValue(0) === 1, '둘째 정비에 2장에 산 매장을 되팔면 1장');
  const c3 = { t: 'shop', id: c2.id, paid: 2 }; sr.hand.push(c3); gr.playCard(sr.hand.indexOf(c3), { tile: 0 });
  check(sr.st.paid[0] === 4 && gr.sellValue(0) === 2 && E.sizeAt(sr.st, 0) === 2, '합친 매장은 들어간 카드의 값을 더한다(4 → 2장)');
  check(gr.boardPlay(0, { gap: sr.st.board.length }).ok && sr.st.paid[sr.st.board.length - 2] === 4, '낸 값은 건물을 따라간다');
  give(gr, { t: 'support', id: 'wrecker', paid: 3 }, { t: 'shop', id: 'photo_booth', paid: 2 }, { t: 'shop', id: otherA, paid: 2 }); play(gr, 'wrecker', { tile: 5 }); play(gr, 'photo_booth', { tile: 6 }); play(gr, otherA, { tile: 7 });
  check(gr.wreckerWorks(6) && gr.sellValue(6) === 2 && gr.sellValue(5) === 1, '철거 업체: 정비의 첫 되팔기는 낸 값을 모두(철거 업체 자신은 절반)');
  { const cp = sr.st.coupons; gr.demolish(6); check(sr.st.coupons === cp + 2 && sr.st.wreckerUsed && gr.sellValue(7) === 1 && !gr.wreckerWorks(7) && sr.log[1].sold.slice(-1)[0].wrecker, '그다음부터는 절반'); }
  { give(gr, { t: 'shop', id: otherB, paid: 2 }); const cp = sr.st.coupons, r = play(gr, otherB, { tile: 7 }); check(r.ok && r.op.type === 'replace' && sr.st.coupons === cp + 1 && sr.st.paid[7] === 2 && sr.log[1].coupons.resale === 3, '바꿔 짓기로 헐린 건물도 되판 것이다'); }
  const gn = fresh('nors', { switches: { resale: false } }); give(gn, { t: 'shop', id: 'photo_booth', paid: 2 }); play(gn, 'photo_booth', { tile: 0 });
  { const cp = gn.state.st.coupons; check(gn.sellValue(0) === 0 && gn.demolish(0).ok && gn.state.st.coupons === cp, '되팔기 스위치를 끄면 돌려받지 못한다'); }
  // 야간 조명: 곱 꼬리표가 있는 건물에만
  const gl = fresh('nl'); give(gl, 'hall_of_fame', 'bank', 'photo_booth', 'night_light', 'night_light'); play(gl, 'hall_of_fame', { tile: 0 }); play(gl, 'bank', { tile: 1 }); play(gl, 'photo_booth', { tile: 2 });
  check(play(gl, 'night_light', { tile: 1 }).illegal === '달 수 없는 건물' && play(gl, 'night_light', { tile: 2 }).illegal === '달 수 없는 건물' && play(gl, 'night_light', { tile: 0 }).ok, '야간 조명은 명예의 전당에 달리고 은행과 매장에는 안 달린다');
  check(data.supports.filter(x => x.mult).length === 12 && data.supports.filter(x => x.aim).length === 12 && data.supports.filter(x => x.passing).length === 6 && data.fittings.every(f => f.where) && Object.keys(c.tags).length === 3, '꼬리표: 겨냥 12, 지날 때 6, 곱 12');

  // 귀빈의 날: 무뚝뚝이의 날에는 행복을 받지 않는다. 여관 뒤의 기념품 가게가 요금만 내고, 아무도 하루를 더 묵지 못한다
  const gdy = createGame(data, { seed: 'day' }), sdy = gdy.state; sdy.guests = ['stoic', 'gourmet', 'auditor']; gdy.begin();
  const dayBoard = gm => { give(gm, 'inn', 'gift_shop', 'inn', 'inn'); ['inn', 'gift_shop', 'inn', 'inn'].forEach((id, k) => play(gm, id, { tile: k })); };
  dayBoard(gdy);
  sdy.wave = 2; sdy.log[2] = sdy.log[0]; gdy.startWave();
  check(gdy.guestDay() && gdy.guestDay().id === 'stoic', '웨이브 3은 무뚝뚝이의 날');
  const d0 = sdy.hand3[0], dayRun = E.runDwarf(ix, sdy.st, E.dayDwarf(ix, 'stoic', d0)), plain = E.runDwarf(ix, sdy.st, d0);
  const usesShop = dayRun.events.filter(e => e.type === 'use' && e.tile === 1);
  check(usesShop.length > 0 && usesShop.every(e => e.add === 0 && e.pay === Math.floor(e.fee * e.x)) && plain.sales > dayRun.sales, '행복을 받지 않아 기념품 가게가 요금만 낸다');
  { const inns = E.emptyState(ix, 12); for (let k = 0; k < 4; k++) inns.board[k] = 'inn';
    check(sdy.deck.every(d => E.runDwarf(ix, inns, d, { events: false }).extraLaps > 0) && sdy.deck.every(d => { const r = E.runDwarf(ix, inns, E.dayDwarf(ix, 'stoic', d), { events: false }); return r.extraLaps === 0 && r.happyLeft === 0; }), '무뚝뚝이의 날에는 아무도 하루를 더 묵지 못한다'); }
  check(gdy.previewSend(0).sales === dayRun.sales && gdy.previewSend(0).laps === dayRun.laps, '버릇이 걸린 값으로 돈다');
  { const out = gdy.send(0); check(out.sales === dayRun.sales && out.day && out.day.id === 'stoic' && same(out.happyByDay, dayRun.happyByDay), '보낸 결과도 같다'); }
  const gno = createGame(data, { seed: 'day', switches: { guestDay: false } }); gno.state.guests = ['stoic', 'gourmet', 'auditor']; gno.begin(); dayBoard(gno); gno.state.wave = 2; gno.state.log[2] = gno.state.log[0]; gno.startWave();
  check(!gno.guestDay() && gno.previewSend(0).sales === E.runDwarf(ix, gno.state.st, gno.state.hand3[0]).sales, '귀빈의 날 스위치를 끄면 버릇이 드워프에게 걸리지 않는다');
  // 스위치
  const gd = fresh('sw', { switches: { donation: false, exchange: 'linear', difficulty: 0.7, handCap: 0 }, tilesStart: 9 }), sd = gd.state;
  check(sd.st.board.length === 9 && gd.minOf(0) === Math.round(data.waves[0].minExchange * 0.7), '시작하는 칸 9, 쉬움');
  give(gd, 'inn'); sd.st.coupons = 0; endWith(gd, gd.minOf(0) * 3); check(sd.hand.length === 0 && sd.log[0].discarded.length === 1, '패의 상한 0: 남은 카드가 사라진다'); gd.proceed();
  check(sd.end.exchange.coupons === 12, '곧게 환전: 3배면 기본 묶음의 3배'); gd.proceed(); sd.hand = [];
  endWith(gd, gd.minOf(1) * 9); gd.proceed(); check(sd.phase === 'exchange', '기부와 특혜를 끄면 청하지 않는다');
  const gp = fresh('sw3', { switches: { perkPick: 2 } }), sp = gp.state;
  endWith(gp, gp.minOf(0)); gp.proceed(); gp.proceed(); endWith(gp, gp.minOf(1) * 9); gp.proceed(); gp.donate('patron');
  check(sp.phase === 'perk' && sp.end.perk.offer.length === 2 && !sp.end.perk.chosen && !gp.proceed(), '둘이 나오고 하나를 고른다');
  check(gp.choosePerk(sp.end.perk.offer[1]) && sp.st.perks[0] === sp.end.perk.offer[1] && gp.proceed(), '고르면 받는다');
  // 특혜: 수의 계약(여섯째 카드, 다시 뽑아도 남는다), 관광객 유치, 버스 노선, 그린벨트 해제, 용적률 상향
  const g8 = fresh('perks'), s8 = g8.state;
  for (const id of ['private_contract', 'tourism', 'bus_route']) s8.st = E.grantPerk(ix, s8.st, id).state;
  check(g8.pin(1) && s8.pin === 1 && g8.pin(2) && s8.pin === 2, '수의 계약: 하나만 남긴다');
  const kept = s8.shop[2].card; s8.st.coupons = 0; endWith(g8, g8.minOf(0));
  check(s8.results[0].sends.length === 4, '버스 노선: 4번 보낸다'); g8.proceed(); g8.proceed();
  check(s8.shop.length === 6 && s8.shop[5].carried && same(s8.shop[5].card, kept) && !g8.canPin(5), '남긴 카드는 여섯째로 깔린다. 다시 남길 수 없다');
  s8.st.coupons = 9; g8.reroll(); check(s8.shop.length === 6 && s8.shop[5].carried && same(s8.shop[5].card, kept), '다음 정비에 다시 뽑아도 남는다');
  const again = s8.shop[1].card; check(g8.pin(1) && g8.reroll().ok && s8.shop.length === 7 && s8.pin >= 5 && same(s8.shop[s8.pin].card, again) && s8.shop.filter(x => x.carried).length === 1 && same(s8.shop.find(x => x.carried).card, kept), '남긴 정비에 다시 뽑아도 남는다(남겨 온 카드도 그대로)');
  check(g8.reroll().ok && s8.shop.length === 7 && same(s8.shop[s8.pin].card, again), '또 뽑아도 남는다');
  g8.startWave(); check(s8.hand3.length === 4, '관광객 유치: 넷 가운데서');
  endWith(g8, g8.minOf(1) * 9); g8.proceed(); s8.st.perks.push('far_bonus', 'road_widening'); g8.donate('patron');
  check(s8.end.perk.chosen === 'green_belt' && s8.hand.filter(cd => cd.t === 'lot').length === 2, '그린벨트 해제: 빈 부지 둘이 패로 온다');
  const g9 = fresh('far'), s9 = g9.state; give(g9, 'photo_booth', 'photo_booth', 'photo_booth'); play(g9, 'photo_booth', { tile: 0 }); play(g9, 'photo_booth', { tile: 0 }); play(g9, 'photo_booth', { tile: 0 });
  s9.st = E.grantPerk(ix, s9.st, 'far_bonus').state; check(s9.st.board[0] === 'fun_3' && E.sizeAt(s9.st, 0) === 2 && s9.st.board[2] === null, '용적률 상향: III이 2칸');
  done();
}

// ── 4.5 드워프의 몸 (요청서 5절의 손으로 해 보는 것). 화면이 재생하는 기록으로 본다 ──
{
  const done = section('드워프의 몸: 기운, 행복, 상태, 지나치는 까닭');
  const lay = (ids, n = 12) => { const st = E.emptyState(ix, n); let p = 0; for (const id of ids) { const z = E.footprint(ix, st, id); st.board[p] = id; st.paid[p] = E.stdPaid(ix, id); for (let k = 1; k < z; k++) st.board[p + k] = '#'; p += z; } return st; };
  const day1 = r => r.events.filter(e => e.lap === 1);
  const fun = { likes: ['오락'], dislike: null }, none = { likes: [], dislike: null };
  const r1 = E.runDwarf(ix, lay(['swimming_pool', 'dive_bar', 'photo_booth', 'inn', 'noodle_shop', 'gift_shop']), fun);
  const u1 = day1(r1).filter(e => e.type === 'use');
  check(same(u1.map(e => e.pay), [6, 2, 24, 4, 12, 28]) && r1.laps === 2 && r1.sales === 152, '손 사례 1: 하루에 6, 2, 24, 4, 12, 28을 내고 이틀 뒤에 떠난다');
  check(u1[0].after.h > 0 && u1[1].empty && u1[1].after.d === 4 && u1[2].drunk0 && u1[2].tasteGain === 2 && u1[2].after.tired >= c.energy && u1[3].rest && u1[3].after.tired === 0 && u1[3].after.d === 0 && u1[4].after.h < 0, '허기짐, 취함(빈속의 두 배), 피곤함, 여관에서 풀림, 배부름이 차례로 켜진다');
  check(same(u1.map(e => e.energyUsed), [1, 1, 1, 0, 1, 1]) && same(r1.happyByDay, [0, 0]), '기운은 매장마다 한 칸, 여관은 쓰지 않는다. 기념품 가게가 행복을 다 쓴다');
  const r2 = E.runDwarf(ix, lay(['swimming_pool', 'dive_bar', 'photo_booth', 'inn', 'noodle_shop']), fun);
  check(r2.laps === 4 && r2.sales === 192 && same(r2.happyByDay, [3, 6, 9, 12]), '손 사례 2: 기념품 가게를 빼면 나흘을 묵는다(행복 3, 6, 9, 12)');
  const ends = r2.events.filter(e => e.type === 'lapEnd');
  check(same(ends.map(e => e.result), ['base', 'extra', 'extra', 'leave']) && same(ends.map(e => e.need), [3, 3, 9, 27]) && same(ends.map(e => e.happy), [3, 6, 9, 12]), '하루를 마칠 때 행복을 문턱 3, 9, 27과 견준다');
  const r3 = E.runDwarf(ix, lay(['swimming_pool', 'swimming_pool', 'swimming_pool', 'swimming_pool']), none), s3 = day1(r3).filter(e => e.type === 'skip');
  check(s3.length === 1 && s3[0].tile === 3 && s3[0].skip === 'tired', '매장 넷을 여관 없이 놓으면 넷째를 "피곤해서" 지나친다');
  const r4 = E.runDwarf(ix, lay(['dive_bar', 'swimming_pool']), none), r5 = E.runDwarf(ix, lay(['noodle_shop', 'noodle_shop']), none);
  check(day1(r4).some(e => e.type === 'skip' && e.tile === 1 && e.skip === 'drunk') && day1(r5).some(e => e.type === 'skip' && e.tile === 1 && e.skip === 'full'), '선술집 다음의 수영장은 "취해서", 국숫집 다음의 국숫집은 "배불러서" 지나친다');
  const r6 = E.runDwarf(ix, lay(['dive_bar', 'photo_booth', 'photo_booth']), none), u6 = day1(r6).filter(e => e.type === 'use');
  check(u6[1].terms[0].count === 2 && u6[2].terms[0].count === 1 && day1(r6).filter(e => e.type === 'sober').length === 2 && same(day1(r6).filter(e => e.type === 'sober').map(e => e.d), [1, 0]), '선술집 뒤의 포토 부스 둘: 첫째가 취기 2를, 둘째가 취기 1을 읽는다. 깨는 것이 기록된다');
  const r7 = E.runDwarf(ix, lay(['gym_2', 'second_branch']), none), u7 = day1(r7).filter(e => e.type === 'use');
  check(u7.length === 2 && u7[1].via === 'branch' && u7[1].energyUsed === 0 && u7[1].after.tired === 1, '2호점의 이용은 기운을 쓰지 않는다');
  const r8 = E.runDwarf(ix, lay(['gym_2', 'roundabout']), none), u8 = day1(r8).filter(e => e.type === 'use');
  check(u8.length === 2 && u8[1].via === 'roundabout' && u8[1].energyUsed === 1 && u8[1].after.tired === 2, '회전교차로로 다시 이용하면 기운을 쓴다');
  const lmSt = lay(['lm_food_gym']);
  const r9 = E.runDwarf(ix, lmSt, none), u9 = day1(r9).filter(e => e.type === 'use');
  check(u9[0].pay === 928 && u9[0].pre && u9[0].pre.hunger === 12 && E.formulaText(u9[0], SN).includes('허기 12 × 64'), '프로틴 식당: 먼저 허기 +12, 160 + 12 × 64 = 928');
  const pr = E.runDwarf(ix, lay(['dive_bar', 'lm_food_fun']), { likes: [], dislike: null, trait: 'hungry' });
  check(E.formulaText(pr.events.filter(e => e.type === 'use')[1], SN).includes('허기 2 × 취기 4 × 10'), '테마 레스토랑: 허기와 취기를 곱해서 읽는다');
  check(pr.events.filter(e => e.type === 'use').every(e => typeof E.formulaText(e, SN) === 'string'), '곱해서 읽는 랜드마크의 계산식');
  done();
}

// ── 5. 봇으로 한 판 끝까지 ───────────────────────────────────
// 봇은 시험에만 쓴다(게임에 넣지 않는다). 패의 카드를 표본 드워프의 매출이 가장 커지는 자리에 놓고, 살 수 있는 카드를 산다.
function botRun(seed, opt = {}, d = data, smart = true) {
  const g = createGame(d, { seed, ...opt }), s = g.state, rng = makeRng('bot' + seed), X = g.ix;
  g.begin();
  let sample = [];
  const value = st => { let v = 0; for (const dw of sample) v += E.runDwarf(X, st, g.dayOf(dw), { events: false }).sales; const ng = g.nextGuest(); if (ng) v += E.runDwarf(X, st, { ...ng.guest, guest: true }, { events: false }).sales / 2; return v; };
  // 카드 한 장의 가장 좋은 자리. { where, extra, v }
  const bestSpot = cd => {
    const N = s.st.board.length; let best = null;
    const tryIt = (where, extra) => { const op = g.opFor(cd, where, extra); const r = op && g.simulate(op); if (!r || r.illegal) return; const v = smart ? value(r) : rng.rand(); if (!best || v > best.v) best = { where, extra, v }; };
    if (g.isLand(cd)) { tryIt({ pos: N }); if (!smart) tryIt({ pos: 1 + rng.int(N) }); }
    else if (cd.t === 'fitting') { for (const i of E.heads(s.st)) tryIt({ tile: i }, g.needsDrop(i, cd.id) ? { drop: s.st.fit[i][0] } : {}); }
    else { for (let gap = 0; gap <= N; gap++) if (smart || rng.rand() < 0.4) tryIt({ gap }); for (const i of E.heads(s.st)) if (X.shops.has(s.st.board[i]) && cd.t === 'shop' && E.nextTier(X, s.st.board[i], cd.id)) tryIt({ tile: i }); else if (!smart && rng.rand() < 0.1) tryIt({ tile: i }); }
    return best;
  };
  const placeAll = () => {
    for (let h = 0, guard = 0; h < s.hand.length && guard < 60; guard++) {
      const cd = s.hand[h], base = smart ? value(s.st) : 0, best = bestSpot(cd);
      if (best && (!smart || best.v > base || (g.isLand(cd) && !s.st.board.includes(null)))) { const r = g.playCard(h, best.where, best.extra); check(!!r.ok, `봇이 고른 자리에 놓인다: ${r.illegal}`); } else h++;
    }
  };
  // 옮겨서 나아지는 동안 옮긴다
  const improve = () => {
    for (let pass = 0; pass < 2; pass++) { let moved = false;
      for (const i of E.heads(s.st)) { if (s.st.board[i] === null || s.st.board[i] === '#') continue; let base = value(s.st), bg = -1;
        for (let gap = 0; gap <= s.st.board.length; gap++) { const r = g.simulate({ type: 'move', from: i, gap }); if (r.illegal) continue; const v = value(r); if (v > base * 1.01 + 0.5) { base = v; bg = gap; } }
        if (bg >= 0) { g.boardPlay(i, { gap: bg }); moved = true; break; } }
      if (!moved) break; }
  };
  for (let guard = 0; guard < 500 && s.phase !== 'over'; guard++) {
    if (s.phase === 'prep') {
      sample = rng.shuffle(s.deck).slice(0, 6);
      placeAll();
      for (let round = 0, buys = 0; round < 4 && buys < 30; ) {
        let pickIdx = -1, score = 0; const base = smart ? value(s.st) : 0;
        s.shop.forEach((x, i) => { const price = g.priceOf(i); if (x.sold || s.st.coupons < price) return;
          let gain; if (!smart) gain = rng.rand() - 0.3; else if (x.card.t === 'fitpack') gain = E.heads(s.st).length ? base * 0.04 : 0; else if (g.isLand(x.card)) gain = s.st.board.includes(null) ? 0 : base * 0.1; else { const b = bestSpot(x.card); gain = b ? (base > 0 ? b.v - base : b.v + 1) : 0; if (x.card.t === 'shop' && gain <= 0 && base > 0 && E.heads(s.st).some(h => X.shops.has(s.st.board[h]) && E.nextTier(X, s.st.board[h], x.card.id))) gain = base * 0.02; }
          if (gain / price > score) { score = gain / price; pickIdx = i; } });
        if (pickIdx >= 0) { g.buy(pickIdx); buys++;
          if (s.pack) { let bf = s.pack.offer[0], bv = -1; for (const f of s.pack.offer) { const b = smart ? bestSpot({ t: 'fitting', id: f }) : { v: rng.rand() }; if (b && b.v > bv) { bv = b.v; bf = f; } } check(g.choosePack(bf).ok, '꾸러미에서 고른다'); }
          placeAll(); continue; }
        if (s.st.coupons >= g.rerollCost() + (smart ? 2 : 0) && (smart || rng.rand() < 0.5)) { g.reroll(); round++; } else break;
      }
      if (smart) improve();
      for (const i of E.heads(s.st)) for (const j of E.heads(s.st)) if (i !== j && s.st.board[i] && s.st.board[j] && X.shops.has(s.st.board[i]) && X.shops.has(s.st.board[j]) && E.isLandmark(X, E.nextTier(X, s.st.board[i], s.st.board[j])) && s.st.coupons >= X.c.landmark.permit) { check(!!g.boardPlay(j, { tile: i }).ok, '봇이 랜드마크를 세운다'); break; }
      if (g.canPin(0)) g.pin(0);
      if (!smart) for (let k = 0; k < 4; k++) { const hs = E.heads(s.st); if (hs.length > 1) g.boardPlay(hs[rng.int(hs.length)], rng.rand() < 0.5 ? { gap: rng.int(s.st.board.length + 1) } : { tile: hs[rng.int(hs.length)] }); if (rng.rand() < 0.1 && hs.length) g.demolish(hs[0]); }
      while (g.blockStart()) g.discard(s.hand.length - 1);
      const kept = g.handCap ? s.hand.map(g.cardName) : []; check(g.startWave() && same(s.hand.map(g.cardName), kept), '정비를 마친다. 패는 그대로 남는다');
    } else if (s.phase === 'pick') {
      let bi = 0, bv = -1; s.hand3.forEach((_, i) => { const v = g.previewSend(i).sales; if (v > bv) { bv = v; bi = i; } });
      const out = g.send(smart ? bi : rng.int(s.hand3.length)); check(out.events.filter(e => e.type === 'use').reduce((a, e) => a + e.pay, 0) === out.sales, '보낸 결과의 기록');
    } else if (s.phase === 'guest') g.runGuest();
    else if (s.phase === 'donate') { const ok = s.end.options.filter(o => o.affordable); if (!g.donate(ok.length ? ok[ok.length - 1].id : null)) g.donate(null); }
    else if (s.phase === 'perk') { if (!s.end.perk.chosen) g.choosePerk(s.end.perk.offer[0]); g.proceed(); }
    else if (s.phase === 'reward') { for (let pos = s.st.board.length; pos >= 1; pos--) if (g.chooseReward(s.end.reward.offer[0], pos).ok) break; }
    else g.proceed();
  }
  return g;
}
{
  const done = section('봇으로 한 판 끝까지 (쉬움, 씨앗 30개)');
  let cleared = 0, don3 = 0, rew2 = 0, packs = 0, sold = 0, carried = 0, big = 0, lms = 0, t3 = 0, maxDays = 0; const reach = [];
  for (let k = 0; k < 30; k++) {
    const g = botRun('E' + k, { switches: { difficulty: 0.7 } }), s = g.state;
    check(s.phase === 'over', '판이 끝난다'); reach.push(s.results.length);
    check(s.total === s.results.reduce((a, r) => a + r.sales, 0), '총매출은 웨이브의 매출을 더한 것');
    check(s.results.every(r => r.passed === (r.sales >= r.min)), '판정');
    const sup = s.st.board.filter(b => b && b !== '#' && ix.supports.has(b)); check(new Set(sup).size === sup.length, '같은 지원 건물은 한 채');
    check(E.heads(s.st).every(i => s.st.fit[i].length <= E.fitCapAt(ix, s.st, i) && E.sizeAt(s.st, i) === E.footprint(ix, s.st, s.st.board[i])), '설비 자리와 건물의 크기');
    check(new Set(s.st.tiles.filter(Boolean)).size === s.st.tiles.filter(Boolean).length, '같은 특수 칸은 한 번');
    check(s.log.every(l => l.keptCards.length <= c.hand.cap), '패의 상한');
    if (s.log.some((l, w) => w % 3 === 2 && s.log[w + 1] && l.keptCards.length)) carried++;
    if (s.st.board.includes('#')) big++;
    lms += s.log.reduce((a, l) => a + l.landmarks.length, 0); if (s.st.board.some(b => b && ix.shops.has(b) && ix.shops.get(b).tier === 3)) t3++; maxDays = Math.max(maxDays, s.maxLaps);
    packs += s.log.reduce((a, l) => a + l.packs.length, 0); sold += s.log.reduce((a, l) => a + l.sold.length, 0);
    check(E.heads(s.st).every(i => Number.isInteger(s.st.paid[i]) && s.st.paid[i] >= 0) && s.st.paid.every((v, i) => v === 0 || (s.st.board[i] && s.st.board[i] !== '#')), '낸 값은 건물의 첫 칸에만');
    if (s.outcome === 'clear') { cleared++; if (s.results.filter(r => r.tier).length === 3) don3++; if (s.log.filter(l => l.reward && l.reward.chosen).length === 2) rew2++; check(s.results.length === 9, '아홉 웨이브'); }
    if (k < 4) check(same(botRun('E' + k, { switches: { difficulty: 0.7 } }).record(), g.record()), '같은 씨앗이면 같은 판');
    check(typeof JSON.stringify(g.record()) === 'string', '기록은 JSON이 된다');
  }
  console.log(`    완주 ${cleared} / 30 · 그 가운데 기부 세 번 ${don3}, 귀빈의 보상 두 번 ${rew2} · 연 꾸러미 ${packs} · 패가 분기를 넘은 판 ${carried} · 큰 건물을 만든 판 ${big} · III이 있는 판 ${t3} · 세운 랜드마크 ${lms} · 가장 오래 묵은 날수 ${maxDays} · 닿은 웨이브 ${reach.join(' ')}`);
  check(cleared > 0, '쉬움으로 아홉 웨이브를 넘긴 판이 있다'); check(packs > 0, '꾸러미를 연 판이 있다'); check(don3 > 0, '기부 세 번이 나온 판이 있다'); check(rew2 > 0, '귀빈의 보상 두 번이 나온 판이 있다'); check(carried > 0, '패가 분기를 넘어 이어진 판이 있다');
  for (let k = 0; k < 20; k++) { const s = botRun('R' + k, { switches: { difficulty: 0.01, perkPick: 1 + (k % 2), handCap: k % 3 ? 5 : 0, exchange: k % 4 ? 'log' : 'linear' }, tilesStart: k % 2 ? 12 : 9 }, data, false).state; check(s.phase === 'over' && s.results.length >= 1, '아무 데나 놓는 봇'); }
  done();
}

// ── 6. 데이터를 바꾸면 따라 바뀐다 ────────────────────────────
{
  const done = section('데이터를 바꾼다');
  const d2 = JSON.parse(JSON.stringify(data)); d2.constants.cardShop.firstPrices.shop = 3; d2.constants.cardShop.firstOdds = { shop: 100 }; d2.constants.resale = { num: 1, den: 1 }; d2.constants.cardShop.packSize = 5; d2.waves[0].minExchange = 999; d2.constants.startCoupons = 11; d2.constants.reroll.base = 4;
  d2.shops.find(x => x.id === 'photo_booth').fee = 60; d2.supports.find(x => x.id === 'terminus').effect.mult = 100;
  const g = createGame(d2, { seed: 'chg' }); g.begin();
  check(g.priceOf(0) === 3 && g.minOf(0) === 999 && g.state.st.coupons === 11 && g.rerollCost() === 4, '카드의 값, 최소 환전액, 시작하는 상품권, 다시 뽑기의 값');
  g.buy(0); g.playCard(0, { tile: 0 }); check(g.sellValue(0) === 3, '되파는 값의 비');
  g.state.shop[1] = { card: { t: 'fitpack', id: 'fitpack' }, sold: false }; g.buy(1); check(g.state.pack.offer.length === 5, '꾸러미에서 보이는 수');
  let st = E.emptyState(g.ix, 4); st = E.apply(g.ix, st, { type: 'build', id: 'photo_booth', gap: 0 });
  check(E.runDwarf(g.ix, st, { likes: [], dislike: null }).sales === 120, '매장의 요금');
  st = E.apply(g.ix, st, { type: 'build', id: 'terminus', gap: 1 }); check(E.runDwarf(g.ix, st, { likes: [], dislike: null }).sales === 12000, '종점의 곱');
  done();
}

console.log(fail ? `\n실패 ${fail}건 (확인 ${checks}개)` : `\n모두 통과 (검증 사례 ${tc.cases.length}개 + 확인 ${checks}개)`);
process.exit(fail ? 1 : 0);
