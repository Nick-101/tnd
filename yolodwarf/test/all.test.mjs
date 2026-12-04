// 검증. 쓰는 법: node test/all.test.mjs  (또는 npm test)
// 1) 데모 1의 검증 사례(스위치를 끈 엔진)  2) 6.0의 검증 사례 424개  3) 손 계산  4) 한 판 진행 규칙  5) 데모 1 그대로  6) 6.0에서 바뀐 곳
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { makeEngine, formulaText } from '../js/engine.js';
import { createGame, dataWithOldTexts } from '../js/game.js';
import { makeRng } from '../js/rng.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const data = JSON.parse(readFileSync(join(dir, 'yolodwarf6_data.json'), 'utf8'));
// 데모 1의 사례와 기준은 1.0의 이름으로 적혀 있다. 데이터의 oldName으로 6.0의 이름으로 옮겨 읽는다(낱말 바꾸기가 아니라 이름 통째로).
const rename = new Map(data.buildings.filter(b => b.oldName).map(b => [b.oldName, b.name]));
const newNames = new Set(data.buildings.map(b => b.name));
const renamed = v => (Array.isArray(v) ? v.map(renamed) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, renamed(x)])) : typeof v === 'string' && rename.has(v) ? rename.get(v) : v);
const tests = renamed(JSON.parse(readFileSync(join(dir, 'demo1_testcases.json'), 'utf8')));          // 데모 1의 사례 136개
const tests6 = JSON.parse(readFileSync(join(dir, 'yolodwarf6_testcases.json'), 'utf8'));    // 6.0의 사례 424개
const baseline = renamed(JSON.parse(readFileSync(join(dir, 'demo1_baseline.json'), 'utf8')));        // 데모 1의 코드로 굴린 24판
const data1 = dataWithOldTexts(data);       // "꽃밭의 새 효과"를 끈 데이터
const engine6 = makeEngine(data);
const engine = makeEngine(data1);               // 아래 1과 3은 데모 1의 사례라서 꽃밭이 옛 효과인 엔진으로 본다

let fail = 0, checks = 0;
const check = (ok, msg) => { checks++; if (!ok) { fail++; console.log('  어긋남: ' + msg); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ── 1. 검증 사례 ─────────────────────────────────────────────
let caseFail = 0;
for (const c of tests.singleRuns) {
  const r = engine.simulateDwarf(engine.prepareBoard(c.board), c.dwarf, c.lapsDoneBeforeInWave);
  const ok = r.income === c.expected.income && r.laps === c.expected.laps && same(r.incomePerLap, c.expected.incomePerLap);
  if (!ok) { caseFail++; console.log(`  어긋남 singleRuns #${c.id} (${c.label}, ${c.dwarf}): 기대 ${JSON.stringify(c.expected)} / 결과 ${JSON.stringify({ income: r.income, laps: r.laps, incomePerLap: r.incomePerLap })}`); }
  // 기록이 결과와 맞는지: 낸 돈의 합 = 수입, 바퀴 끝 기록 수 = 바퀴 수
  const uses = r.events.filter(e => e.type === 'use');
  check(uses.reduce((a, e) => a + e.pay, 0) === r.income, `#${c.id} 기록의 낸 돈 합이 수입과 다르다`);
  check(r.events.filter(e => e.type === 'lapEnd').length === r.laps, `#${c.id} 바퀴 끝 기록 수`);
  check(uses.every(e => e.pay === Math.floor((e.fee + e.add) * e.mult)), `#${c.id} 기록의 계산식`);
}
for (const w of tests.waves) {
  const r = engine.simulateWave(w.board, w.sendOrder);
  const ok = r.waveIncome === w.expected.waveIncome && r.sends.every((s, i) => s.income === w.expected.sends[i].income && s.laps === w.expected.sends[i].laps);
  if (!ok) { caseFail++; console.log(`  어긋남 waves #${w.id}: 기대 ${JSON.stringify(w.expected)} / 결과 ${JSON.stringify(r.sends.map(s => ({ dwarf: s.dwarf, income: s.income, laps: s.laps })))}`); }
}
const total = tests.singleRuns.length + tests.waves.length;
console.log(`[데모 1의 검증 사례] ${total}개 가운데 ${total - caseFail}개 통과`);
fail += caseFail;

// ── 1-2. 6.0의 검증 사례 ─────────────────────────────────────
// 손(hand)은 docs/demo6/yolodwarf6_gen_cases.mjs의 것과 같다.
{
  let bad = 0;
  for (const [n, c] of tests6.dwarfCases.entries()) {
    const r = engine6.simulateDwarf(engine6.prepareBoard(c.board), c.dwarf, c.lapsDoneBefore, { trait: c.trait });
    if (!(r.income === c.income && r.laps === c.laps && same(r.incomePerLap, c.incomePerLap))) { bad++; console.log(`  어긋남 6.0 드워프 사례 #${n}`); }
    const starts = r.events.filter(e => e.type === 'lapStart');
    check(starts.length === r.laps && starts.every(e => e.stacks), `6.0 #${n} 바퀴 시작 기록`);
  }
  for (const c of tests6.gameCases) {
    const g = createGame(data, { seed: c.seed, difficulty: c.difficulty, traits: c.traits }), s = g.state; g.begin(); s.money += c.startBonus;
    const waves = []; const n = +c.seed.replace('case', '');
    while (s.phase !== 'over' && s.wave < 9) {
      if (s.wave % 3 === 2 && s.board[0] != null) g.demolish(0);
      if (n % 2 === 0 && g.canRefresh() && g.refreshCost() * 4 < s.money) g.refresh();
      for (const slot of [0, 1]) { const t = s.board.indexOf(null); if (t >= 0) g.build(slot, t); }
      const cost = g.refreshCost(), cands = s.candidates.map(x => (x ? x.name : null));
      g.startWave(); const sent = [];
      while (s.phase === 'pick') { const name = s.choices[0]; const r = g.send(0); sent.push({ dwarf: name, trait: s.traits[name] || null, income: r.income, laps: r.laps }); }
      waves.push({ wave: s.wave, target: g.target(), refreshCostAfterPrep: cost, candidatesAfterBuild: cands, board: s.board.slice(), sent, money: s.money, passed: s.judge.passed, cleared: s.judge.cleared });
      if (s.judge.cleared) g.continueRun(); else g.proceed();
    }
    if (!(same(waves, c.waves) && same(s.traits, c.traitMap) && s.outcome === c.outcome && s.cleared === c.cleared)) { bad++; console.log(`  어긋남 6.0 한 판 사례 ${c.seed}`); }
  }
  const n6 = tests6.dwarfCases.length + tests6.gameCases.length;
  console.log(`[6.0의 검증 사례] ${n6}개 가운데 ${n6 - bad}개 통과`);
  fail += bad;
}

// ── 2. 요청서 9.2의 손 계산 ──────────────────────────────────
{
  const board = ['수영장', '헬스장', '고깃집', '신문사', '야외무대', '기념품 가게', '보석상', null, null, null, null, null];
  const p = engine.prepareBoard(board);
  const r = engine.simulateDwarf(p, '삼두 브롬', 0);
  const lap1 = r.events.filter(e => e.type === 'use' && e.lap === 1);
  check(same(lap1.map(e => e.pay), [6, 8, 30, 4, 16, 28]), '9.2 첫 바퀴 칸마다 낸 돈');
  check(same(lap1.map(e => e.after.satisfaction), [1, 2, 3, 3, 3, 3]), '9.2 첫 바퀴 만족도');
  check(formulaText(lap1[2]) === '6 + 허기 3 × 8 = 30', '9.2 고깃집 계산식: ' + formulaText(lap1[2]));
  check(lap1[2].after.gauge === 0, '9.2 고깃집 뒤 눈금 0');
  check(same(r.events.filter(e => e.type === 'lapEnd').map(e => e.result), ['base', 'extra', 'extra', 'leave']), '9.2 바퀴 결과');
  check(same(r.events.filter(e => e.type === 'lapEnd').map(e => e.satisfaction), [3, 3, 0, 3]), '9.2 바퀴 뒤 남은 만족도');
  const d = engine.simulateDwarf(p, '지름신 도르카', 0);
  check(d.income === 190 && d.laps === 2, '9.2 도르카 190');
  check(engine.simulateDwarf(p, '삼두 브롬', 4).incomePerLap[0] === 116, '9.2 g=4에서 첫 바퀴 116');
  // 10절: 광산 + 변전소 = 6.25배, 관광 안내소 2 × 광산 2.5 × 도매 시장 1.5 = 7.5배
  check(engine.prepareBoard(['보석상', null, '광산', '발전소', null, null, null, null, null, null, null, null]).mult[0] === 6.25, '발전소(옛 변전소) 붙은 광산 6.25배');
  check(engine.prepareBoard(['보석상', null, '광산', null, '왕실 광고탑', null, '대형 공방', null, null, null, null, null]).mult[0] === 7.5, '곱 셋이 걸리면 7.5배');
  // 싫어하는 종류 스위치: 끄면 깎이지 않는다
  const off = engine.simulateDwarf(p, '지름신 도르카', 0, { dislike: false });
  check(off.laps > d.laps, '싫어하는 종류를 끄면 도르카가 더 돈다');
  // 새로고침 값 (5.11)
  check(same([0, 1, 2, 3, 4].map(w => engine.refreshCost(w, 0)), [3, 17, 50, 120, 250]), '첫 새로고침 값');
  check(same([0, 1, 2].map(k => engine.refreshCost(1, k)), [17, 34, 68]), '둘째 웨이브 새로고침 17/34/68');
}

// ── 3. 한 판 진행: 무작위로 누르는 봇을 여러 시드로 돌려 규칙이 지켜지는지 본다 ──
{
  const cfg = data.config;
  const supports = new Set(data.buildings.filter(b => b.group === 'support').map(b => b.name));
  const noDupSupport = g => {
    const names = [...g.state.board, ...g.state.candidates.map(c => c && c.name)].filter(n => n && supports.has(n));
    return new Set(names).size === names.length;
  };
  const play = (seed, record) => {
    const g = createGame(data1, { seed, traits: false });   // 스위치를 모두 끈 판(데모 1 그대로)
    const bot = makeRng('bot' + seed);
    const s = g.state;
    g.begin();
    let guard = 0;
    while (s.phase !== 'over' && guard++ < 100) {
      if (s.phase === 'prep') {
        check(s.candidates.every(c => c), `시드 ${seed}: 정비 시작에 후보 5칸이 차 있다`);
        check(noDupSupport(g), `시드 ${seed}: 같은 지원이 보드/후보에 두 번`);
        check(s.buildsLeft === cfg.buildsPerPrep && g.refreshCost() === cfg.refreshBase[s.wave], `시드 ${seed}: 정비 시작 값`);
        if (bot.rand() < 0.5) { const f = bot.int(5); g.toggleFreeze(f); }
        const frozenBefore = s.candidates.map(c => (c && c.frozen ? c.name : null));
        const cost = g.refreshCost(), money = s.money;
        if (g.refresh()) {
          check(s.money === money - cost && g.refreshCost() === cost * 2, `시드 ${seed}: 새로고침 값`);
          check(frozenBefore.every((n, i) => !n || s.candidates[i].name === n), `시드 ${seed}: 얼린 후보가 새로고침에 남는다`);
          check(noDupSupport(g), `시드 ${seed}: 새로고침 뒤 지원 중복`);
        } else check(money < cost || s.candidates.every(c => c && c.frozen), `시드 ${seed}: 새로고침이 막힌 까닭`);
        let built = 0;
        for (let k = 0; k < 8; k++) {
          const empty = s.board.map((b, i) => (b == null ? i : -1)).filter(i => i >= 0);
          if (g.build(bot.int(5), empty[bot.int(empty.length)])) built++;
        }
        check(built === cfg.buildsPerPrep && s.buildsLeft === 0 && s.candidates.filter(c => !c).length === built, `시드 ${seed}: 한 정비에 ${built}채를 지었다`);
        check(!g.build(0, s.board.findIndex(b => b != null)), `시드 ${seed}: 건물이 있는 칸에 지었다`);
        g.move(bot.int(12), bot.int(12));
        const frozen = s.candidates.map(c => (c && c.frozen ? c.name : null));
        record.push(s.board.slice(), s.candidates.map(c => c && c.name));
        g.startWave();
        check(new Set(s.deck).size === 30, `시드 ${seed}: 덱 30마리`);
        s._frozen = frozen;
      } else if (s.phase === 'pick') {
        check(s.choices.length === 3 && !g.build(0, 11) && !g.refresh() && !g.toggleFreeze(0), `시드 ${seed}: 웨이브 중에는 건설/새로고침/얼리기 불가`);
        const i = bot.int(3), money = s.money, gBefore = s.g, pv = g.preview(i);
        const r = g.send(i);
        check(r.income === pv.income && s.money === money + r.income && s.g === gBefore + r.laps && r.lapsDoneBefore === gBefore, `시드 ${seed}: 보내기 결과`);
        record.push(r.dwarf, r.income);
      } else if (s.phase === 'judge') {
        check(s.judge.passed === (s.money >= g.target()), `시드 ${seed}: 판정`);
        check(s.waveSends.length === 3 && s.sendIndex === 3, `시드 ${seed}: 3번 보냈다`);
        const frozen = s._frozen;
        g.proceed();
        if (s.phase === 'prep') check(frozen.every((n, i) => !n || (s.candidates[i].name === n && s.candidates[i].frozen)), `시드 ${seed}: 얼린 후보가 다음 정비에 남는다`);
      }
    }
    check(s.phase === 'over' && (s.outcome === 'clear') === (s.waveResults.length === 5 && s.waveResults[4].passed), `시드 ${seed}: 판이 끝났다`);
    check(s.money >= 0, `시드 ${seed}: 돈이 음수`);
    return s;
  };
  let clears = 0;
  for (let i = 0; i < 300; i++) {
    const a = [], b = [];
    const s = play('T' + i, a); play('T' + i, b);
    check(same(a, b), `시드 T${i}: 같은 시드, 같은 조작인데 판이 다르다`);
    if (s.outcome === 'clear') clears++;
  }
  // 후보 무게: 장사와 흔한 지원 3, 보통 2, 드묾 1
  const g = createGame(data1, { seed: 'weights', traits: false }); g.begin();
  const count = {};
  for (let i = 0; i < 4000; i++) { g.state.money = 1e9; g.state.refreshCount = 0; g.refresh(); for (const c of g.state.candidates) count[c.name] = (count[c.name] || 0) + 1; }
  const avg = w => { const bs = data.buildings.filter(b => b.weight === w); return bs.reduce((a, b) => a + (count[b.name] || 0), 0) / bs.length; };
  check(avg(3) > avg(2) && avg(2) > avg(1) && avg(1) > 0, `후보 무게 순서: ${avg(3) | 0} / ${avg(2) | 0} / ${avg(1) | 0}`);
  console.log(`[진행 규칙] 무작위 봇 300판 (그중 클리어 ${clears}판), 확인 ${checks}개`);
}

// ── 5. 데모 1 그대로: 스위치를 모두 끄고 보통이면 데모 1의 코드와 같은 판이 나온다 ──
{
  let bad = 0;
  for (const b of baseline.runs) {
    const n = b.n, g = createGame(data1, { seed: b.seed, difficulty: 'normal', traits: false }), s = g.state; g.begin(); s.money += b.startBonus;
    check(Object.keys(s.traits).length === 0, `기준 ${b.seed}: 특성이 없다`);
    const waves = [];
    while (s.phase !== 'over') {
      const first = s.candidates.map(c => c.name);
      if (n % 2 === 1 && g.canRefresh() && g.refreshCost() * 4 < s.money) g.refresh();
      if (n % 3 === 2) g.toggleFreeze(4);
      for (const slot of n === 0 ? [1, 2] : [0, 1]) { const t = s.board.indexOf(null); if (t >= 0) g.build(slot, t); }
      if (n % 5 === 4 && s.board[1] != null) g.move(0, 1);
      const cost = g.refreshCost();
      g.startWave(); const shown = [], sent = [];
      while (s.phase === 'pick') { shown.push(s.choices.slice()); const pick = n === 0 ? 1 : (s.sendIndex + n) % 3; const name = s.choices[pick]; const r = g.send(pick); sent.push({ dwarf: name, income: r.income, laps: r.laps }); }
      waves.push({ wave: s.wave, target: g.target(), firstCandidates: first, candidatesAfterBuild: s.candidates.map(c => (c ? c.name : null)), refreshCostAfterPrep: cost, board: s.board.slice(), shown, sent, money: s.money, passed: s.judge.passed });
      g.proceed();   // 이어 하기를 끈 판: 다섯째를 넘으면 바로 끝
    }
    if (!(same(waves, b.waves) && s.outcome === b.outcome)) { bad++; console.log(`  어긋남 데모 1 기준 ${b.seed}`); }
  }
  // 요청서 6.3의 첫 줄: K7QM2A
  const k = baseline.runs[0].waves[0];
  check(same(k.firstCandidates, ['농장', '극장', '기념품 가게', '공방', '휴게소']), 'K7QM2A 첫 정비의 후보');
  check(same(k.shown[0], ['어깨춤 노리트', '반짝이 릴카', '지름신 도르카']) && same(k.sent[0], { dwarf: '반짝이 릴카', income: 63, laps: 3 }), 'K7QM2A 릴카 3바퀴 63');
  // 특성을 켠 판과 끈 판은 후보와 드워프의 차례가 같다
  for (const seed of ['K7QM2A', 'same1', 'same2']) {
    const a = createGame(data, { seed, traits: true }), z = createGame(data, { seed, traits: false });
    for (const g of [a, z]) { g.begin(); g.refresh(); g.build(0, 0); g.startWave(); }
    check(same(a.state.candidates, z.state.candidates) && same(a.state.deck, z.state.deck), `시드 ${seed}: 특성을 켜도 후보와 드워프의 차례가 같다`);
    check(Object.keys(a.state.traits).length === 10 && Object.keys(z.state.traits).length === 0, `시드 ${seed}: 특성 열 마리 / 없음`);
  }
  console.log(`[데모 1 그대로] 데모 1의 코드로 굴린 ${baseline.runs.length}판 가운데 ${baseline.runs.length - bad}판이 같다`);
  fail += bad;
}

// ── 6. 6.0에서 바뀐 곳 (요청서 3, 6.3, 7) ────────────────────
{
  const cfg = data.config;
  const bd = spec => { const b = new Array(12).fill(null); for (const [i, n] of Object.entries(spec)) b[+i] = n; return b; };
  // 난이도와 새로고침
  const tg = d => { const g = createGame(data, { seed: 'x', difficulty: d }); return [0, 1, 2, 3, 4, 5, 6, 7].map(g.targetAt); };
  check(same(tg('normal'), [60, 350, 1000, 2400, 5000, 10000, 20000, 40000]), '보통의 목표');
  check(same(tg('hard').slice(0, 6), [60, 400, 1300, 4000, 11000, 22000]), '어려움의 목표');
  check(same(tg('expert').slice(0, 6), [60, 400, 1600, 5500, 18000, 36000]), '아주 어려움의 목표');
  for (const d of ['normal', 'hard', 'expert']) { const g = createGame(data, { seed: 'x', difficulty: d }); g.begin();
    check(same([0, 1, 2, 3, 4, 5, 6, 7].map(w => g.engine.refreshCost(w, 0)), [3, 17, 50, 120, 250, 500, 1000, 2000]), `${d}: 새로고침의 처음 값은 난이도를 타지 않는다`); }
  // 특성: 들뜸인 드워프의 보석상 12 + 흥 4 × 8 = 44, 바퀴마다 다시 붙는다
  const r = engine6.simulateDwarf(engine6.prepareBoard(bd({ 0: '야외무대', 1: '보석상' })), '삼두 브롬', 0, { trait: 'cheerful' });
  const jew = r.events.filter(e => e.type === 'use' && e.building === '보석상');
  check(jew.length === 2 && jew.every(e => e.pay === 44 && formulaText(e) === '12 + 흥 4 × 8 = 44'), '들뜸: 보석상 44, 두 바퀴 모두');
  check(r.events.filter(e => e.type === 'lapStart').every(e => e.stacks.hype === 2), '들뜸: 바퀴마다 흥 2로 시작');
  const ez = engine6.simulateDwarf(engine6.prepareBoard(bd({ 0: '극장', 1: '기념품 가게' })), '반짝이 릴카', 0, { trait: 'easygoing' });
  check(same(ez.events.filter(e => e.type === 'lapEnd').map(e => e.result), ['base', 'base', 'extra', 'leave']) && same(ez.events.filter(e => e.type === 'lapStart').map(e => e.extra), [false, false, false, true]), '느긋함: 셋째 바퀴까지 기본');
  const wf = engine6.simulateDwarf(engine6.prepareBoard(bd({ 0: '국숫집', 1: '국숫집' })), '덩실 스벤', 0, { trait: 'well_fed' });
  check(wf.events.filter(e => e.type === 'lapStart').every(e => e.stacks.gauge === -2) && wf.events.filter(e => e.type === 'refused').length === 2, '든든함: 눈금 −2로 시작, 둘째 국숫집은 받지 않는다');
  // 꽃밭
  const fl = bd({ 0: '공원', 1: '여관', 2: '꽃밭', 3: '휴게소', 4: '요가원', 5: '국숫집' });
  check(same(engine6.prepareBoard(fl).fee.slice(0, 6), [12, 22, 0, 16, 16, 4]), '꽃밭의 새 효과: 휴식 건물 모두');
  check(same(engine.prepareBoard(fl).fee.slice(0, 6), [12, 10, 0, 4, 4, 4]), '꽃밭의 새 효과를 끄면 공원에만');
  check(data1.buildings.find(b => b.name === '꽃밭').text === data.oldTexts['꽃밭'].text && data1.buildings.find(b => b.name === '꽃밭').effect.type === 'feeBuildingAll' && data.buildings.find(b => b.name === '꽃밭').effect.type === 'feeKindAll', '끈 데이터는 꽃밭만 다르다');
  check(data1.buildings.filter((b, i) => b !== data.buildings[i]).length === 1, '끈 데이터에서 바뀐 건물은 하나');
  // 이름과 글: 옛 이름은 모두 새 이름으로 옮겨졌다, 효과가 가리키는 이름이 데이터에 있다
  check(rename.size === 13 && [...rename.values()].every(n => newNames.has(n)), '바뀐 이름 열셋');
  check(data.buildings.every(b => !b.effect.building || newNames.has(b.effect.building)) && data.buildings.every(b => !b.effect.kind || data.kinds.some(k => k.name === b.effect.kind)), '효과의 building과 kind가 데이터에 있다');
  check(engine6.prepareBoard(bd({ 0: '오락실', 1: '고블린 공장', 2: '발전소' })).fee[0] === 24, '고블린 공장(옛 발전소)은 오락의 요금, 발전소(옛 변전소)는 한 번 더');
  // 철거와 이어 하기
  const g = createGame(data, { seed: 'demo6' }), s = g.state; g.begin();
  g.build(0, 0); check(g.demolish(0) && s.board[0] == null && s.buildsLeft === 1 && s.money === cfg.startMoney, '철거: 무료, 건설 횟수는 돌아오지 않는다');
  check(!g.demolish(0), '빈 칸은 철거할 수 없다');
  g.build(1, 0); check(s.buildsLeft === 0 && !g.build(2, 1), '철거한 뒤에도 남은 건설로만 짓는다');
  g.startWave(); check(!g.demolish(0) && g.move(0, 3), '웨이브 중에는 철거할 수 없고 자리 바꾸기는 된다');
  s.money = 1e6;
  while (s.wave < 4 || s.phase !== 'judge') { if (s.phase === 'prep') g.startWave(); else if (s.phase === 'pick') g.send(0); else g.proceed(); }
  check(s.judge.cleared && g.continueRun() && s.wave === 5 && s.endless && g.target() === 10000 && g.refreshCost() === 500 && s.buildsLeft === cfg.buildsPerPrep && s.candidates.every(c => c), '이어 하기: 여섯째 웨이브의 정비, 목표 두 배, 새로고침 500');
  check(!g.continueRun(), '이어 하기는 다섯째를 넘은 판정에서만');
  g.startWave(); while (s.phase === 'pick') g.send(0);
  check(s.judge.passed && !s.judge.cleared, '여섯째를 넘은 판정');
  g.proceed(); check(s.phase === 'prep' && s.wave === 6 && g.target() === 20000 && g.refreshCost() === 1000, '일곱째 웨이브');
  s.money = 0; g.startWave(); while (s.phase === 'pick') g.send(0); g.proceed();
  check(s.phase === 'over' && s.outcome === 'clear' && s.waveResults.length === 7 && !s.waveResults[6].passed, '이어 하다 끝난 판도 클리어');
  // 철거한 지원 건물은 다시 후보에 나올 수 있다
  const h = createGame(data, { seed: 'again' }), hs = h.state; h.begin(); hs.board[0] = '광고탑'; let seen = false;
  h.demolish(0);
  for (let i = 0; i < 200 && !seen; i++) { hs.money = 1e9; hs.refreshCount = 0; h.refresh(); seen = hs.candidates.some(c => c.name === '광고탑'); }
  check(seen, '철거한 지원 건물이 후보에 다시 나온다');
  console.log(`[6.0에서 바뀐 곳] 확인 ${checks}개까지`);
}

console.log(fail ? `\n실패 ${fail}건` : '\n모두 통과');
process.exit(fail ? 1 : 0);
