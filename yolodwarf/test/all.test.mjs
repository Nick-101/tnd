// 검증 (데모 4.0). 쓰는 법: node test/all.test.mjs  (또는 npm test)
// 1) yolodwarf4_testcases.json의 사례 491개  2) 참고 엔진과 무작위 보드로 맞대기  3) 팩과 덱의 몫
// 4) 판의 흐름(상점, 받은 카드, 기부, 환전, 스위치)  5) 봇으로 한 판 끝까지(쉬움)  6) 데이터를 바꾸거나 지워도 도는가
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { makeEngine, formulaText } from '../js/engine.js';
import { createGame } from '../js/game.js';
import { makeRng } from '../js/rng.js';
import * as ref from '../docs/demo4/reference_engine4.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(readFileSync(join(root, 'data/yolodwarf4_data.json'), 'utf8'));
const tc = JSON.parse(readFileSync(join(root, 'data/yolodwarf4_testcases.json'), 'utf8'));
const engine = makeEngine(data), c = data.constants;
const SN = { hunger: '허기', fullness: '포만감', tipsy: '취기', hype: '흥', all: '스택' };

let fail = 0, checks = 0;
const check = (ok, msg) => { checks++; if (!ok) { fail++; if (fail < 40) console.log('  어긋남: ' + msg); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const section = name => { const f0 = fail, c0 = checks; return () => console.log(`[${name}] 확인 ${checks - c0}개${fail > f0 ? ` · 어긋남 ${fail - f0}` : ''}`); };
const isShop = id => !!engine.shop(id);
const near = (got, want, tol, msg) => check(Math.abs(got - want) <= tol, `${msg}: ${got.toFixed(1)} (기대 ${want}±${tol})`);

// ── 1. 검증 사례 ─────────────────────────────────────────────
function runCase(E, cs) {
  if (cs.kind === 'wave') return E.runWave(cs.state, cs.dwarves, cs.guest || null);
  if (cs.kind === 'ops') { let st = cs.state; const steps = []; for (const op of cs.ops) { const r = E.apply(st, op); if (r.illegal) steps.push('illegal'); else { st = r; steps.push('ok'); } } return { steps, state: st }; }
  if (cs.kind === 'endWave') return E.endWave(cs.state, cs.salesByTile);
  if (cs.kind === 'exchange') return { options: E.donationOptions(cs.waveNo, cs.revenue), result: E.exchange(cs.state, cs.waveNo, cs.revenue, cs.tier || null) };
  if (cs.kind === 'perk') return E.grantPerk(cs.state, cs.perk);
  if (cs.kind === 'startPrep') return E.startPrep(cs.state);
  if (cs.kind === 'counts') return { sends: E.sends(cs.state), offer: E.offerSize(cs.state), reward: E.guestReward(cs.waveNo, cs.extraLaps), prices: ['N', 'G', 'R'].map(g => E.packPrice(g, cs.bought, !!cs.firstPrep)), starCap: E.starCap(cs.state), fitCap: E.fitCap(cs.state) };
  throw new Error('모르는 사례: ' + cs.kind);
}
{
  let pass = 0; const groups = {};
  for (const k of tc.cases) {
    const got = JSON.parse(JSON.stringify(runCase(k.switches ? makeEngine(data, k.switches) : engine, k))), ok = same(got, k.expected);
    groups[k.group] = groups[k.group] || [0, 0]; groups[k.group][1]++; if (ok) { pass++; groups[k.group][0]++; }
    else {
      const keys = Object.keys(k.expected).filter(x => !same(got[x], k.expected[x]));
      console.log(`  어긋남 ${k.id} (${k.group}, ${k.note}) 다른 곳: ${keys.join(', ')}`);
    }
  }
  console.log(`[검증 사례] 통과 ${pass} / ${tc.cases.length}  (${Object.entries(groups).map(([g, [a, b]]) => `${g} ${a}/${b}`).join(', ')})`);
  fail += tc.cases.length - pass;
}

// ── 2. 참고 엔진과 맞대기 + 화면이 쓰는 기록이 결과와 맞는지 ───
function randomState(rng) {
  const N = 6 + rng.int(14), used = new Set();
  const st = engine.emptyState(N);
  const perkIds = data.perks.map(p => p.id);
  st.perks = rng.shuffle(perkIds).slice(0, rng.int(4)); st.coupons = rng.int(12); st.recycle = rng.int(12);
  const cap = engine.fitCap(st);
  for (let i = 0; i < N; i++) {
    if (rng.rand() < 0.15) continue;
    const b = rng.rand() < 0.55 ? data.shops[rng.int(data.shops.length)] : data.supports[rng.int(data.supports.length)];
    if (!isShop(b.id)) { if (used.has(b.id)) continue; used.add(b.id); }
    st.board[i] = b.id;
    if (isShop(b.id)) { st.stars[i] = rng.rand() < 0.4 ? rng.int(engine.starCap(st) + 1) : 0; st.grow[i] = rng.rand() < 0.4 ? rng.int(31) : 0; }
    const ok = data.fittings.filter(f => (f.on === 'shop' ? isShop(b.id) : !!b.megaphone)).map(f => f.id);
    if (ok.length && rng.rand() < 0.4) st.fit[i] = rng.shuffle(ok).slice(0, 1 + rng.int(cap));
  }
  for (const sp of rng.shuffle(data.tiles.filter(t => t.special).map(t => t.id)).slice(0, rng.int(4))) { const at = rng.int(N); if (!st.tiles[at]) st.tiles[at] = sp; }
  return st;
}
const randomDwarf = rng => { const d = data.dwarves[rng.int(data.dwarves.length)]; return { likes: d.likes, dislike: d.dislike, trait: rng.rand() < 0.3 ? data.traits[rng.int(data.traits.length)].id : undefined }; };
{
  const done = section('참고 엔진과 무작위 보드 2,000개');
  const ix = ref.index(data), rng = makeRng('diff4');
  for (let n = 0; n < 2000; n++) {
    const st = randomState(rng), dwarves = [randomDwarf(rng), randomDwarf(rng), randomDwarf(rng)];
    const guest = rng.rand() < 0.4 ? data.guests[rng.int(data.guests.length)].id : null;
    const a = JSON.stringify(engine.runWave(st, dwarves, guest)), b = JSON.stringify(ref.runWave(ix, st, dwarves, guest));
    check(a === b, `웨이브가 참고 엔진과 다르다 (${n})`);
    // 기록: 이용한 것의 매출을 더하면 드워프의 매출이고, 계산식 글자의 끝이 그 매출이다
    const r = engine.runDwarf(st, guest ? { ...engine.guest(guest), guest: true } : dwarves[0]);
    const uses = r.events.filter(e => e.type === 'use');
    check(uses.reduce((x, e) => x + e.pay, 0) === r.sales, `기록의 매출 합이 다르다 (${n})`);
    check(uses.every(e => Math.floor((e.fee + e.feeAdd + e.add) * e.num / (10 * e.den)) === e.pay), `기록의 식이 매출과 다르다 (${n})`);
    check(uses.every(e => new RegExp(`(= |요금 )${e.pay}( \\(소수 버림\\))?$`).test(formulaText(e, SN))), `계산식 글자가 매출로 끝나지 않는다 (${n})`);
    const starts = r.events.filter(e => e.type === 'lapStart');
    check(starts.length === r.laps && r.events.every(e => e.step === undefined || e.step < starts[e.lap - 1].path.length), `바퀴의 기록이 어긋난다 (${n})`);
    // 보드에 손대는 일
    const N = st.board.length, ops = [
      { type: 'swap', a: rng.int(N), b: rng.int(N) }, { type: 'insert', gap: rng.int(N), from: rng.int(N) }, { type: 'insert', gap: rng.int(N), id: data.shops[rng.int(16)].id },
      { type: 'demolish', tile: rng.int(N), ...(rng.rand() < 0.5 ? { transfer: { to: rng.int(N), stars: true, fitting: rng.rand() < 0.5 } } : {}) },
      { type: 'replace', tile: rng.int(N), id: data.supports[rng.int(data.supports.length)].id }, { type: 'overlap', tile: rng.int(N), id: st.board[rng.int(N)] || 'pub' },
      { type: 'build', tile: rng.int(N), id: data.shops[rng.int(16)].id }, { type: 'addTile', pos: 1 + rng.int(N), special: rng.rand() < 0.5 ? null : data.tiles[rng.int(data.tiles.length)].id },
      { type: 'attach', tile: rng.int(N), fitting: data.fittings[rng.int(data.fittings.length)].id, drop: st.fit[rng.int(N)][0] }];
    let x = st, y = st;
    for (const op of ops) { const p = engine.apply(x, op), q = ref.apply(ix, y, op); check(!!p.illegal === !!q.illegal && (p.illegal || same(p, q)), `${op.type}이 참고 엔진과 다르다 (${n})`); if (!p.illegal) { x = p; y = q; } }
    const sales = st.board.map(() => rng.int(500));
    check(same(engine.endWave(st, sales), ref.endWave(ix, st, sales)), `웨이브의 끝이 다르다 (${n})`);
    check(same(engine.startPrep(st), ref.startPrep(ix, st)), `정비의 시작이 다르다 (${n})`);
    const w = 1 + rng.int(9), rev = rng.int(60000), tier = rng.rand() < 0.5 ? null : c.donation.tiers[rng.int(3)].id;
    check(same(engine.exchange(st, w, rev, tier), ref.exchange(ix, st, w, rev, tier)), `환전이 다르다 (${n})`);
    // 건물의 표(uid)는 건물을 따라 움직인다
    const withUid = { ...st, uid: st.board.map((b, i) => (b ? i + 1 : 0)), nextUid: 100 };
    const mv = engine.apply(withUid, ops[1]);
    if (!mv.illegal) check(mv.uid.every((u, i) => (u ? st.board[u - 1] === mv.board[i] : mv.board[i] === null)), `표가 건물을 따라가지 않는다 (${n})`);
  }
  done();
}

// ── 3. 팩과 덱 ───────────────────────────────────────────────
{
  const done = section('팩과 덱의 몫 (정비 30,000번)');
  for (const level of [1, 2, 3]) {
    const grade = { N: 0, G: 0, R: 0 }, concept = {}, inner = {}, headKind = {}; let dup = 0, onBoard = 0, n = 0, deadExt = 0, wrongGuest = 0, slots = 0;
    for (let k = 0; k < 10000; k++) {
      const g = createGame(data, { seed: `P${level}-${k}` }), s = g.state;
      // 보드에 건물을 몇 채 세워 두고 상점의 단계를 맞춘 뒤 정비를 시작한다
      const rng = makeRng(`pb${level}-${k}`); let st = s.st;
      for (const id of rng.shuffle(data.supports.map(x => x.id)).slice(0, rng.int(6))) st = engine.apply(st, { type: 'build', tile: st.board.indexOf(null), id });
      if (k % 2) st = engine.apply(st, { type: 'build', tile: st.board.indexOf(null), id: 'pub' });
      s.st = st; s.level = level; s.wave = 1; g.begin();   // 첫 정비가 아닌 여느 정비로 센다
      const seen = new Set(), built = s.st.board.some(b => b && isShop(b));
      check(s.shop.length === 3 && s.shop[0].grade === 'N' && s.shop[1].grade === 'G', '첫째 자리는 일반, 둘째 자리는 고급');
      grade[s.shop[2].grade]++; n++;
      const likes = g.nextGuest().guest.likes;
      for (const p of s.shop) {
        const def = data.packs.find(x => x.id === p.pack);
        concept[p.grade] = concept[p.grade] || {}; concept[p.grade][p.pack] = (concept[p.grade][p.pack] || 0) + 1;
        if (p.pack === 'extension_pack' && !built) deadExt++;
        if (p.pack === 'guest_pack' && !engine.shop(p.head.id).kinds.some(x => likes.includes(x))) wrongGuest++;
        check(p.inner.length === (p.grade === 'G' ? c.switches.premiumPackCards - 1 : def.inner), '속의 장수');
        inner[p.pack] = inner[p.pack] || {}; headKind[p.pack] = p.head.t;
        for (const cd of p.inner) { inner[p.pack][cd.t] = (inner[p.pack][cd.t] || 0) + 1; slots++; }
        for (const cd of [p.head, ...p.inner]) if (cd.t === 'support') { if (seen.has(cd.id)) dup++; seen.add(cd.id); if (s.st.board.includes(cd.id)) onBoard++; }
      }
    }
    const third = c.shop.thirdSlot[level];
    for (const gr of ['N', 'G', 'R']) near(100 * grade[gr] / n, third[gr], 1.6, `상점 ${level}단계 셋째 자리의 ${gr}`);
    check(dup === 0, `같은 정비에 같은 지원 건물이 두 번 (${dup})`); check(onBoard === 0, `보드에 있는 지원 건물이 팩에 (${onBoard})`);
    check(deadExt === 0, '지은 매장이 없는데 증축 허가 팩'); check(wrongGuest === 0, '귀빈 맞이 팩의 대표가 귀빈의 업종이 아니다');
    check(level > 1 || !(concept.R && concept.R.special_zone_pack), '상점 1단계에 특구 지정 팩');
    // 컨셉의 몫(지은 매장이 있는 판만 세면 증축 허가 팩의 몫이 그대로 나온다. 여기서는 고급과 레어만 본다)
    const share = (gr, id) => 100 * (concept[gr][id] || 0) / Object.values(concept[gr]).reduce((a, b) => a + b, 0);
    near(share('G', 'support_pack'), 70, 1.6, `상점 ${level}단계 지원 사업 팩`);
    if (level > 1) near(share('R', 'special_zone_pack'), 30, 3, `상점 ${level}단계 특구 지정 팩`);
    const inShare = (id, t) => 100 * (inner[id][t] || 0) / Object.values(inner[id]).reduce((a, b) => a + b, 0);
    near(inShare('alley_pack', 'shop'), 60, 2, '골목 상권 팩의 속: 매장'); near(inShare('guest_pack', 'shop'), 60, 2, '귀빈 맞이 팩의 속: 매장');
    near(inShare('support_pack', 'support'), 50, 2, '지원 사업 팩의 속: 지원 건물'); near(inShare('support_pack', 'shop'), 20, 2, '지원 사업 팩의 속: 매장');
    check(inShare('interior_pack', 'fitting') === 100, '인테리어 팩의 속은 설비');
    check(headKind.alley_pack === 'shop' && headKind.interior_pack === 'fitting' && headKind.support_pack === 'support' && (!headKind.redevelopment_pack || headKind.redevelopment_pack === 'lot'), '대표의 종류');
    if (level === 3) console.log(`    상점 3단계 셋째 자리: 일반 ${(100 * grade.N / n).toFixed(1)} 고급 ${(100 * grade.G / n).toFixed(1)} 레어 ${(100 * grade.R / n).toFixed(1)} (기대 ${third.N}/${third.G}/${third.R})`);
  }
  // 일반 팩의 컨셉: 지은 매장이 늘 있는 판에서
  const cnt = {}; let n = 0;
  for (let k = 0; k < 6000; k++) { const g = createGame(data, { seed: `N-${k}` }); g.state.st = engine.apply(g.state.st, { type: 'build', tile: 0, id: 'pub' }); g.state.wave = 1; g.begin(); const p = g.state.shop[0]; cnt[p.pack] = (cnt[p.pack] || 0) + 1; n++;
    if (p.pack === 'extension_pack') check(p.head.id === 'pub' && p.head.built, '증축 허가 팩의 대표는 지은 매장'); }
  near(100 * cnt.alley_pack / n, 45, 2, '골목 상권 팩'); near(100 * cnt.interior_pack / n, 25, 2, '인테리어 팩'); near(100 * cnt.extension_pack / n, 30, 2, '증축 허가 팩');
  // 첫 정비의 팩: 팩마다 매장이 한 장 이상. 보드가 비어 있어서 증축 허가 팩은 깔리지 않는다
  { let noShop = 0, ext = 0, supOnly = 0, tot = 0;
    for (let k = 0; k < 10000; k++) { const g = createGame(data, { seed: `F-${k}` }); g.begin(); for (const p of g.state.shop) { tot++; if (![p.head, ...p.inner].some(cd => cd.t === 'shop')) noShop++; if (p.pack === 'extension_pack') ext++; if (p.pack === 'support_pack' && p.inner[0].t === 'shop') supOnly++; } }
    check(noShop === 0, `첫 정비의 팩에 매장이 없다 (${noShop} / ${tot})`); check(ext === 0, '첫 정비에 증축 허가 팩'); check(supOnly > 0, '속의 첫 장이 매장으로 바뀐다'); }
  // 덱: 30마리, 서로 다르다, 특성 다섯 가지를 두 마리씩, 귀빈 셋
  const likes = {};
  for (let k = 0; k < 300; k++) {
    const s = createGame(data, { seed: `D${k}` }).state;
    check(s.deck.length === c.deck.size && new Set(s.deck.map(d => d.id)).size === c.deck.size, '덱 30마리');
    check(data.traits.every(t => s.deck.filter(d => d.trait === t.id).length === c.deck.traitsEach), '특성을 두 마리씩');
    check(s.guests.length === 3 && new Set(s.guests).size === 3, '귀빈 셋');
    check(s.hand.length === 0, '판을 시작할 때는 패가 없다');
    for (const d of s.deck) for (const x of d.likes) likes[x] = (likes[x] || 0) + 1;
  }
  const v = Object.values(likes); check(Math.max(...v) / Math.min(...v) < 1.25, '덱은 고르게 뽑는다(덱의 색이 없다)');
  done();
}

// ── 4. 판의 흐름 ─────────────────────────────────────────────
const fresh = (seed, opt = {}) => { const g = createGame(data, { seed, ...opt }); g.begin(); return g; };
// 이 웨이브의 매출을 손으로 넣고 웨이브를 끝낸다
function endWith(g, sales, guestExtra = 0) {
  const s = g.state; if (s.phase === 'prep') { for (let h = s.hand.length - 1; h >= 0; h--) if (g.isLand(s.hand[h])) g.playCard(h, { pos: s.st.board.length }); g.startWave(); }
  while (s.phase === 'pick') g.send(0);
  if (s.phase === 'guest') g.runGuest();
  s.total += sales - s.waveSales; s.waveSales = sales; s.results.pop(); s.phase = 'pick'; s.sendIndex = 99;
  if (s.guestRun) s.guestRun.extraLaps = guestExtra;
  // finishWave를 다시 부른다: 보내기를 한 번 더 하는 대신 내부 흐름을 그대로 쓴다
  s.hand3 = [{ ...s.deck[0], likes: [], dislike: null }]; const keep = s.st; s.st = { ...keep, board: keep.board.map(() => null) }; const gr = s.guestRun;
  const was = g.isGuestWave; g.isGuestWave = () => false; g.send(0); g.isGuestWave = was; s.st = { ...keep }; s.guestRun = gr; s.waveSends.pop();
}
{
  const done = section('판의 흐름');
  const g = fresh('flow'), s = g.state;
  check(s.st.board.length === c.tilesStart && s.st.coupons === c.startCoupons && c.startCoupons === 5 && s.hand.length === 0 && s.shop.length === 3, '판의 시작: 9칸, 상품권 5장, 패 없음, 팩 셋');
  check(g.quarter().q === 1 && g.quarter(4).q === 2 && g.quarter(8).n === 3, '분기');
  // 첫 구매 할인: 첫 정비의 팩은 2, 3, 4장이고 수수료가 없다
  const fp = c.firstPrep;
  check(g.discountOn() && g.priceOf(0) === fp.prices.N && g.priceOf(1) === fp.prices.G && fp.prices.R <= 4, '첫 구매 할인: 일반 2, 고급 3, 레어 4');
  const b = g.buy(0);
  check(b.ok && s.st.coupons === c.startCoupons - fp.prices.N && s.shop[0].sold && s.hand.length === 1 + s.shop[0].inner.length, '사면 대표와 속을 모두 받고 품절이 된다');
  check(g.priceOf(1) === fp.prices.G && g.buy(0).illegal, '첫 정비에는 둘째 팩의 수수료가 없다. 품절은 다시 못 산다');
  check(g.buy(1).ok && s.st.coupons === 0 && g.buy(2).illegal === '상품권이 모자라다', '5장으로 일반 팩과 고급 팩을 함께 산다. 상품권이 모자라면 못 산다');
  // 여느 정비의 값: 둘째로 사는 팩은 +1, 셋째는 +2
  s.wave = 1; const base2 = c.shop.prices[s.shop[2].grade];
  s.bought = 0; check(!g.discountOn() && g.priceOf(2) === base2, '둘째 정비부터 제값'); s.bought = 1; check(g.priceOf(2) === base2 + 1, '둘째 팩은 +1'); s.bought = 2; check(g.priceOf(2) === base2 + 2, '셋째 팩은 +2');
  s.wave = 0;
  // 받은 카드: 짓기, 겹치기, 설비, 버리기
  s.hand = [{ t: 'shop', id: 'pub' }, { t: 'shop', id: 'pub' }, { t: 'fitting', id: 'jumbo' }, { t: 'fitting', id: 'megaphone' }, { t: 'support', id: 'vault' }, { t: 'lot', id: 'empty_lot' }, { t: 'tile', id: 'rotary' }, { t: 'shop', id: 'park' }];
  check(g.playCard(0, { tile: 0 }).ok && g.playCard(0, { tile: 0 }).ok && s.st.stars[0] === 1, '짓기와 겹치기');
  check(g.playCard(1, { tile: 0 }).illegal === '달 수 없는 건물' && g.playCard(0, { tile: 0 }).ok && same(s.st.fit[0], ['jumbo']), '설비는 맞는 건물에만');
  check(g.playCard(1, { gap: 0 }).ok && s.st.board[8] === 'vault' || s.st.board.includes('vault'), '끼워 넣기');
  check(g.playCard(0, { tile: s.st.board.indexOf('vault') }).ok, '확성기는 금고에');
  check(!g.blockStart() && s.hand.length === 3, '칸 카드도 패에 쥘 수 있다(꼭 놓지 않아도 된다)');
  check(g.playCard(0, { pos: 9 }).ok && s.st.board.length === 10 && g.playCard(0, { pos: 0 }).illegal && g.playCard(0, { pos: 1 }).ok && s.st.tiles[1] === 'rotary' && s.st.board[0] === 'pub', '칸을 끼워 넣는다(0번 칸의 앞에는 못 넣는다)');
  s.hand.push(...['pub', 'pub', 'pub', 'pub'].map(id => ({ t: 'shop', id })), { t: 'support', id: 'bank' }, { t: 'lot', id: 'empty_lot' });
  check(s.hand.length === 7 && g.blockStart() && !g.startWave(), '패는 5장까지 남긴다: 넘으면 정비를 마칠 수 없다');
  check(g.discard(6) && g.discard(1) && !g.blockStart() && g.startWave() && s.hand.length === 5 && s.hand[0].id === 'park' && !s.log[0].discarded.some(x => x.includes('공원')) && s.log[0].discarded.includes('빈 부지'), '버릴 카드는 플레이어가 고른다(칸도 버릴 수 있다). 남긴 카드는 사라지지 않는다');
  // 웨이브: 셋에서 하나, 3번
  check(s.hand3.length === c.offerSize && g.sendsNow() === c.sendsPerWave, '드워프 셋, 3번');
  const seenD = new Set(); let total = 0;
  for (let k = 0; k < 3; k++) { s.hand3.forEach(d => { check(!seenD.has(d.id), '고르지 않은 드워프는 다시 나오지 않는다'); seenD.add(d.id); }); total += g.send(1).sales; }
  check(s.phase === 'judge' && s.waveSales === total && s.total === total, '세 번 보내면 판정');
  check(!s.end.passed || total >= g.minOf(0), '판정은 그 웨이브의 매출로');
  { const gk = fresh('keep'), sk = gk.state; sk.hand = [{ t: 'shop', id: 'park' }, { t: 'support', id: 'bank' }, { t: 'fitting', id: 'jumbo' }];
    endWith(gk, gk.minOf(0)); gk.proceed(); gk.proceed();
    check(sk.phase === 'prep' && sk.hand.length === 3 && sk.hand[1].id === 'bank' && !sk.shop.some(p => [p.head, ...p.inner].some(cd => cd.id === 'bank')) && same(sk.log[0].keptCards, ['공원', '은행', '대용량']), '쥐고 온 카드는 다음 정비에 그대로 있고, 쥔 지원 건물은 팩에 나오지 않는다');
    const g0 = fresh('cap0', { switches: { handCap: 0 } }); g0.state.hand = [{ t: 'shop', id: 'park' }, { t: 'lot', id: 'empty_lot' }]; check(!g0.blockStart() && g0.startWave() && g0.state.hand.length === 0 && g0.state.log[0].discarded.length === 2, '패의 상한 0: 정비를 마칠 때 남은 카드가 사라진다'); }
  if (!s.end.passed) { g.proceed(); check(s.phase === 'over' && s.outcome === 'fail', '모자라면 쫓겨난다'); }

  // 환전과 기부
  const g2 = fresh('flow2'), s2 = g2.state, T1 = g2.minOf(0), T2 = g2.minOf(1);
  endWith(g2, T1 * 4 + 5); check(s2.end.passed && s2.phase === 'judge', '통과');
  const before = s2.st.coupons; g2.proceed();
  check(s2.phase === 'exchange' && s2.st.coupons === before + c.exchange.base + 2 && s2.end.exchange.nextStepAt === T1 * 8, '첫 웨이브에는 기부가 없고, 4배면 6장');
  g2.proceed(); check(s2.phase === 'prep' && s2.wave === 1 && s2.shop.length === 3 && !s2.shop.some(p => p.sold), '다음 정비: 팩 셋이 새로 깔린다');
  endWith(g2, T2 * 4 + 80); g2.proceed();
  check(s2.phase === 'donate' && same(s2.end.options.map(o => o.affordable), [true, true, false]) && !g2.donate('patron'), '둘째 웨이브에는 기부를 청한다. 모자라는 단계는 못 고른다');
  const c0 = s2.st.coupons; check(g2.donate('sponsor') && s2.phase === 'perk' && s2.st.perks.length === 1 && engine.perk(s2.st.perks[0]).grade === 2, '후원 → 큰 특혜 한 장');
  g2.proceed(); check(s2.phase === 'exchange' && s2.end.exchange.donated === T2 * 2 && s2.st.coupons === c0 + c.exchange.base + 1 && s2.total >= T2 * 4 + 80, '기부한 돈을 뺀 나머지를 환전한다. 총매출에는 그대로다');
  g2.proceed(); endWith(g2, g2.minOf(2), 2); g2.proceed();
  check(s2.phase === 'exchange' && s2.level === 2 && s2.end.levelUp, '귀빈 웨이브를 넘기면 상점의 단계가 오른다'); g2.proceed();
  check(s2.phase === 'reward' && s2.end.reward.offer.length === 2, '추가 바퀴 2번이면 특수 칸 후보 둘');
  const N = s2.st.board.length; check(!g2.chooseReward('empty_lot', 1) && g2.chooseReward(s2.end.reward.offer[0], N) && s2.st.board.length === N + 1 && s2.st.tiles[N] && s2.phase === 'prep', '보상을 끼워 넣으면 다음 정비');
  // 거절, 그린벨트 해제, 지역 화폐 우대
  endWith(g2, g2.minOf(3)); g2.proceed(); g2.proceed();
  s2.st.perks = s2.st.perks.filter(p => engine.perk(p).grade !== 3);
  endWith(g2, g2.minOf(4) * 8); g2.proceed(); check(s2.phase === 'donate', '다섯째 웨이브의 기부');
  check(g2.donate(null) && s2.phase === 'exchange' && s2.end.donation.declined, '거절하면 바로 환전'); g2.proceed();
  const r5 = s2.results[4]; check(r5.coupons === c.exchange.base + 3 + (s2.st.perks.includes('local_currency') ? 1 : 0), '8배면 7장');
  const rec = g2.record(); check(rec.waves.length === 5 && rec.waves[1].donation.startsWith('후원') && rec.waves[4].donation === '거절' && rec.board.length === s2.st.board.length && JSON.stringify(rec).length > 500, '판의 기록');

  // 스위치
  const gp = fresh('sw', { switches: { packOpen: 'pick1', premiumPackCards: 2, surcharge: 0 } }), sp = gp.state; sp.st.coupons = 50;
  const h0 = sp.hand.length; const bb = gp.buy(1);
  check(bb.pick && bb.cards.length === 2 && sp.hand.length === h0 && gp.blockStart() && gp.buy(0).illegal, '한 장을 고르는 꼴: 고를 때까지 손에 오지 않는다. 고급 팩 2장');
  check(gp.choosePackCard(1) && sp.hand.length === h0 + 1 && (sp.wave = 1) && gp.priceOf(0) === c.shop.prices.N && !(sp.wave = 0), '한 장만 받는다. 수수료 없음');
  const gd = fresh('sw2', { switches: { donation: false, exchange: 'linear', difficulty: 0.7 }, exchangeBase: 5, tilesStart: 10 }), sd = gd.state;
  check(sd.st.board.length === 10 && gd.minOf(0) === Math.round(data.waves[0].minExchange * 0.7), '시작하는 칸 10, 쉬움');
  endWith(gd, gd.minOf(0) * 3); gd.proceed(); check(sd.end.exchange.coupons === 15, '곧게 환전: 3배면 기본 묶음 5장의 3배'); gd.proceed();
  endWith(gd, gd.minOf(1) * 9); gd.proceed(); check(sd.phase === 'exchange', '기부와 특혜를 끄면 청하지 않는다');
  const g3 = fresh('sw3', { switches: { perkPick: 2 } }), s3 = g3.state;
  endWith(g3, g3.minOf(0)); g3.proceed(); g3.proceed(); endWith(g3, g3.minOf(1) * 9); g3.proceed(); g3.donate('patron');
  check(s3.phase === 'perk' && s3.end.perk.offer.length === 2 && !s3.end.perk.chosen && !g3.proceed() && s3.st.perks.length === 0, '둘이 나오고 하나를 고른다');
  check(g3.choosePerk(s3.end.perk.offer[1]) && s3.st.perks[0] === s3.end.perk.offer[1] && g3.proceed(), '고르면 받는다');
  // 특혜들: 그린벨트 해제의 빈 부지는 다음 정비에, 수의 계약, 관광객 유치와 버스 노선
  const g4 = fresh('perks'), s4 = g4.state;
  s4.st = engine.grantPerk(engine.grantPerk(engine.grantPerk(s4.st, 'private_contract').state, 'tourism').state, 'bus_route').state;
  check(g4.pin(1) && s4.pin === 1 && g4.pin(2) && s4.pin === 2, '수의 계약: 하나만 남긴다');
  const kept = s4.shop[2]; endWith(g4, g4.minOf(0));
  check(s4.results[0].sends.length === 4, '버스 노선: 4번 보낸다'); g4.proceed(); g4.proceed();
  check(s4.shop.length === 4 && s4.shop[3].carried && s4.shop[3].pack === kept.pack && same(s4.shop[3].head, kept.head) && !g4.canPin(3), '남긴 팩은 넷째 자리에. 다시 남길 수 없다');
  for (let h = s4.hand.length - 1; h >= 0; h--) g4.discard(h); g4.startWave(); check(s4.hand3.length === 4, '관광객 유치: 넷 가운데서');
  endWith(g4, g4.minOf(1) * 9); g4.proceed(); s4.st.perks.push('far_bonus', 'road_widening'); g4.donate('patron');
  check(s4.end.perk.chosen === 'green_belt' && s4.hand.filter(cd => cd.t === 'lot').length === 2, '그린벨트 해제: 빈 부지 둘이 패로 온다'); g4.proceed(); g4.proceed();
  check(s4.shop.length === 3 && s4.hand.filter(cd => cd.t === 'lot').length === 2 && !g4.blockStart(), '빈 부지는 다음 정비에도 패에 있다');
  // 이전 등록소, 철거 업체, 설비 둘
  const g5 = fresh('reloc'), s5 = g5.state;
  s5.hand = ['pub', 'pub', 'gift_shop', 'relocation_office', 'wrecker'].map(id => ({ t: isShop(id) ? 'shop' : 'support', id })).concat([{ t: 'fitting', id: 'jumbo' }, { t: 'fitting', id: 'neon_sign' }, { t: 'fitting', id: 'famous' }, { t: 'shop', id: 'park' }]);
  g5.playCard(0, { tile: 0 }); g5.playCard(0, { tile: 0 }); g5.playCard(0, { tile: 1 }); g5.playCard(0, { tile: 2 }); g5.playCard(0, { tile: 3 }); g5.playCard(0, { tile: 0 });
  check(g5.canTransfer(0) && !g5.canTransfer(1), '이전 등록소: ★이나 설비가 있는 매장을 철거할 때 묻는다');
  s5.st.perks.push('sign_dereg'); g5.playCard(0, { tile: 0 });
  check(same(s5.st.fit[0], ['jumbo', 'neon_sign']) && g5.needsDrop(0, 'famous') && g5.playCard(0, { tile: 0 }).illegal && g5.playCard(0, { tile: 0 }, { drop: 'jumbo' }).ok && same(s5.st.fit[0], ['famous', 'neon_sign']), '설비 둘: 셋째를 달 때는 덮을 것을 고른다');
  const cp = s5.st.coupons; check(g5.playCard(0, { tile: 0 }, { transfer: { to: 1, stars: true, fitting: true } }).ok && s5.st.board[0] === 'park' && s5.st.stars[1] === 1 && s5.st.fit[1].length === 2 && s5.st.coupons === cp + 1, '바꿔 지으며 ★과 설비를 옮긴다. 철거 업체가 1장을 준다');
  g5.startWave(); check(g5.demolish(1) && s5.st.coupons === cp + 1 && g5.swap(0, 5) && s5.st.board[5] === 'park', '웨이브 도중에도 철거하고 옮긴다. 철거 업체는 한 번만');
  done();
}

// ── 5. 봇으로 한 판 끝까지 ───────────────────────────────────
// 봇은 시험에만 쓴다(게임에 넣지 않는다). 받은 카드를 표본 드워프의 매출이 가장 커지는 자리에 놓고, 살 수 있는 팩을 산다.
function botRun(seed, opt = {}, d = data, smart = true) {
  const g = createGame(d, { seed, ...opt }), s = g.state, E = g.engine, rng = makeRng('bot' + seed);
  g.begin();
  const value = st => { let v = 0; for (const dw of sample) v += E.runDwarf(st, dw, { events: false }).sales; const ng = g.nextGuest(); if (ng) v += E.runDwarf(st, { ...ng.guest, guest: true }, { events: false }).sales / 2; return v; };
  let sample = [];
  const placeAll = () => {
    for (let h = 0, guard = 0; h < s.hand.length && guard < 80; guard++) {   // 놓아서 나아지지 않는 카드는 패에 둔다
      const cd = s.hand[h], N = s.st.board.length; let best = null;
      const tryIt = (where, extra) => { const op = g.opFor(cd, where, extra); const r = op && g.simulate(op); if (!r || r.illegal) return; const v = smart ? value(r) : rng.rand(); if (!best || v > best.v) best = { where, extra, v }; };
      if (g.isLand(cd)) { for (let pos = 1; pos <= N; pos++) tryIt({ pos }); }
      else for (let i = 0; i < N; i++) { if (cd.t === 'fitting' && g.needsDrop(i, cd.id)) tryIt({ tile: i }, { drop: s.st.fit[i][0] }); else tryIt({ tile: i }, g.canTransfer(i) && rng.rand() < 0.5 ? { transfer: { to: s.st.board.findIndex((b, j) => j !== i && b && E.shop(b)), stars: true, fitting: true } } : {}); if (cd.t !== 'fitting' && rng.rand() < 0.3) tryIt({ gap: i }); }
      if (best && (g.isLand(cd) || !smart || best.v >= value(s.st))) check(!!g.playCard(h, best.where, best.extra).ok, '봇이 고른 자리에 놓인다'); else h++;
    }
  };
  for (let guard = 0; guard < 400 && s.phase !== 'over'; guard++) {
    if (s.phase === 'prep') {
      sample = rng.shuffle(s.deck).slice(0, 5);
      placeAll();
      for (const idx of [1, 0, 2, 3]) if (s.shop[idx] && !s.shop[idx].sold && s.st.coupons >= g.priceOf(idx)) { const r = g.buy(idx); if (r.pick) g.choosePackCard(0); placeAll(); }
      if (g.canPin(0)) g.pin(0);
      if (smart) for (let a = 0; a < s.st.board.length; a++) for (let b = a + 1; b < s.st.board.length; b++) { const r = g.simulate({ type: 'swap', a, b }); if (value(r) > value(s.st) * 1.01) g.swap(a, b); }
      while (g.handCap > 0 && s.hand.length > g.handCap) g.discard(s.hand.length - 1);
      const kept = g.handCap ? s.hand.map(g.cardName) : []; check(g.startWave() && same(s.hand.map(g.cardName), kept), '정비를 마친다. 패는 그대로 남는다');
    } else if (s.phase === 'pick') {
      let bi = 0, bv = -1; s.hand3.forEach((_, i) => { const v = g.previewSend(i).sales; if (v > bv) { bv = v; bi = i; } });
      const out = g.send(smart ? bi : rng.int(s.hand3.length)); check(out.events.filter(e => e.type === 'use').reduce((a, e) => a + e.pay, 0) === out.sales, '보낸 결과의 기록');
    } else if (s.phase === 'guest') g.runGuest();
    else if (s.phase === 'donate') { const ok = s.end.options.filter(o => o.affordable); if (!g.donate(ok.length ? ok[ok.length - 1].id : null)) g.donate(null); }
    else if (s.phase === 'perk') { if (!s.end.perk.chosen) g.choosePerk(s.end.perk.offer[0]); g.proceed(); }
    else if (s.phase === 'reward') g.chooseReward(s.end.reward.offer[0], 1 + rng.int(s.st.board.length));
    else g.proceed();
  }
  return g;
}
{
  const done = section('봇으로 한 판 끝까지 (쉬움, 씨앗 24개)');
  let cleared = 0, don3 = 0, rew2 = 0, lvl3 = 0, carried = 0; const reach = [];
  for (let k = 0; k < 24; k++) {
    const g = botRun('E' + k, { switches: { difficulty: 0.7 } }), s = g.state;
    check(s.phase === 'over', '판이 끝난다'); reach.push(s.results.length);
    check(s.total === s.results.reduce((a, r) => a + r.sales, 0), '총매출은 웨이브의 매출을 더한 것');
    if (s.log.some((l, w) => w % c.wavesPerQuarter === c.wavesPerQuarter - 1 && s.log[w + 1] && l.keptCards && l.keptCards.length)) carried++;   // 분기를 넘어 패를 쥐고 간 판
    check(s.log.every(l => !l.keptCards || l.keptCards.length <= c.hand.cap), '패의 상한');
    check(s.results.every(r => r.passed === (r.sales >= r.min)), '판정');
    check(new Set(s.st.board.filter(b => b && !isShop(b))).size === s.st.board.filter(b => b && !isShop(b)).length, '같은 지원 건물은 한 채');
    check(s.st.stars.every(v => v <= engine.starCap(s.st)) && s.st.fit.every(f => f.length <= engine.fitCap(s.st)) && s.st.grow.every((v, i) => v <= engine.growCapOf(s.st.fit[i])), '★, 설비, 키운 배율의 한도');
    check(new Set(s.st.tiles.filter(Boolean)).size === s.st.tiles.filter(Boolean).length, '같은 특수 칸은 한 번');
    if (s.outcome === 'clear') { cleared++; if (s.results.filter(r => r.tier).length === 3) don3++; if (s.log.filter(l => l.reward && l.reward.chosen).length === 2) rew2++; if (s.level === 3) lvl3++; check(s.results.length === 9, '아홉 웨이브'); }
    if (k < 4) check(same(botRun('E' + k, { switches: { difficulty: 0.7 } }).record(), g.record()), '같은 씨앗이면 같은 판');
  }
  console.log(`    완주 ${cleared} / 24 · 그 가운데 기부 세 번 ${don3}, 귀빈의 보상 두 번 ${rew2}, 상점 3단계 ${lvl3} · 닿은 웨이브 ${reach.join(' ')}`);
  check(cleared > 0 && lvl3 === cleared, '쉬움으로 아홉 웨이브를 넘긴 판이 있고 상점은 3단계까지 간다'); check(carried > 0, `패가 분기를 넘어 이어진 판이 있다 (${carried})`); check(don3 > 0, '기부 세 번이 나온 판이 있다'); check(rew2 > 0, '귀빈의 보상 두 번이 나온 판이 있다');
  for (let k = 0; k < 12; k++) { const s = botRun('R' + k, { switches: { difficulty: 0.05, packOpen: k % 2 ? 'pick1' : 'all', perkPick: 1 + (k % 2), growCap: k % 3 > 0, exchange: k % 4 ? 'log' : 'linear' } }, data, false).state; check(s.phase === 'over' && s.results.length >= 1, '아무 데나 놓는 봇'); }
  done();
}

// ── 6. 데이터를 바꾸면 따라 바뀌고, 지워도 돈다 ───────────────
{
  const done = section('데이터를 바꾸거나 지운다');
  const d2 = JSON.parse(JSON.stringify(data)); d2.constants.shop.prices.N = 7; d2.waves[0].minExchange = 999; d2.constants.startCoupons = 11; d2.shops.find(x => x.id === 'pub').fee = 60;
  const d2b = JSON.parse(JSON.stringify(d2)); d2b.constants.firstPrep.prices.N = 1; d2b.constants.firstPrep.noSurcharge = false; d2b.constants.switches.handCap = 2; const gb = createGame(d2b, { seed: 'chg' }); gb.begin();
  check(gb.priceOf(0) === 1 && (gb.state.bought = 1) && gb.priceOf(1) === d2b.constants.firstPrep.prices.G + 1 && gb.handCap === 2, '첫 구매 할인의 값과 수수료, 패의 상한');
  const g = createGame(d2, { seed: 'chg' }); g.begin(); g.state.wave = 1;
  check(g.priceOf(0) === 7 && g.minOf(0) === 999 && g.state.st.coupons === 11, '팩의 값, 최소 환전액, 시작하는 상품권');
  const st = { ...g.engine.emptyState(1), board: ['pub'] };
  check(g.engine.runDwarf(st, { likes: [], dislike: null }).sales === 120, '매장의 요금');
  let n = 0;
  for (const key of ['supports', 'fittings', 'tiles', 'guests', 'perks', 'packs']) for (const x of data[key]) {
    if (key === 'tiles' && !x.special) continue; if (key === 'packs' && ['alley_pack', 'support_pack', 'redevelopment_pack'].includes(x.id)) continue; if (key === 'guests' && n++ % 2) continue;
    const d3 = { ...data, [key]: data[key].filter(y => y.id !== x.id) };
    let ok; try { const s = botRun('Del' + x.id, { switches: { difficulty: 0.05 } }, d3).state; ok = s.outcome === 'clear' && !s.st.board.includes(x.id) && !s.st.fit.flat().includes(x.id) && !s.st.tiles.includes(x.id) && !s.st.perks.includes(x.id); } catch (err) { ok = false; console.log('   ', x.id, err.message); }
    check(ok, `${x.name}을(를) 데이터에서 지우고 끝까지`);
  }
  done();
}

console.log(fail ? `\n실패 ${fail}건 (확인 ${checks}개)` : `\n모두 통과 (검증 사례 ${tc.cases.length}개 + 확인 ${checks}개)`);
process.exit(fail ? 1 : 0);
