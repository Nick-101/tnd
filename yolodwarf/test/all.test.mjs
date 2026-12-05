// 검증. 쓰는 법: node test/all.test.mjs  (또는 npm test)
// 1) 데모 1의 검증 사례(스위치를 끈 엔진)  2) 6.0의 검증 사례 424개  3) 손 계산  4) 한 판 진행 규칙  5) 데모 1 그대로  6) 6.0에서 바뀐 곳  7) 6.1 실험판(조합과 새 지원 건물)  8) 6.2 실험판(자리 지원, 긴 판)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { makeEngine, formulaText } from '../js/engine.js';
import { createGame, dataWithOldTexts, dataWithAdditions, dataWithBase } from '../js/game.js';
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

// ── 7. 6.1 실험판: 조합과 새 지원 건물 ───────────────────────
{
  const before = checks;
  const add = JSON.parse(readFileSync(join(dir, 'yolodwarf61_additions.json'), 'utf8'));
  const data61 = dataWithAdditions(data, add), E = makeEngine(data61);
  const bd = o => { const b = new Array(data.config.boardSize).fill(null); for (const k in o) b[k] = o[k]; return b; };
  const combos = (o, ctx) => E.prepareBoard(bd(o), ctx).combos.map(c => `${c.type}${c.size}×${c.mult}@${c.tiles}`);
  const mult = (o, ctx) => E.prepareBoard(bd(o), ctx).mult;
  // 얹지 않은 데이터는 6.0 그대로다
  check(!data.config.combos && data.buildings.every(b => b.since !== '6.1') && engine6.prepareBoard(bd({ 0: '수영장', 1: '수영장' })).mult[0] === 1, '얹지 않으면 조합이 없다');
  check(data61.buildings.length === data.buildings.length + 10 && add.buildings.every(b => b.group === 'support' && b.text && b.since === '6.1'), '새 지원 건물 열 채');
  // 조합 판정
  check(same(combos({ 0: '수영장', 1: '헬스장' }), ['street2×1.5@0,1']), '거리 2');
  check(same(combos({ 0: '수영장', 1: '수영장' }), ['twins2×2@0,1']), '쌍둥이');
  check(same(combos({ 0: '수영장', 1: '수영장', 2: '수영장' }), ['street3×2.5@0,1,2']), '같은 매장 셋은 거리 3');
  check(same(combos({ 0: '수영장', 1: '국숫집', 2: '선술집' }), ['rainbow3×1.5@0,1,2']), '무지개 3');
  check(combos({ 0: '수영장', 1: '국숫집' }).length === 0, '서로 다른 업종 둘은 조합이 아니다');
  check(same(combos({ 11: '수영장', 0: '헬스장' }), ['street2×1.5@11,0']), '12번 칸과 1번 칸은 이웃');
  check(combos({ 0: '수영장', 1: '광고탑', 2: '헬스장' }).length === 0 && combos({ 0: '수영장', 2: '헬스장' }).length === 0, '지원 건물과 빈 칸은 조합을 끊는다');
  check(same(combos({ 0: '수영장', 1: '구름다리', 2: '헬스장' }), ['street2×1.5@0,2']), '구름다리는 양옆을 잇는다');
  check(same(combos({ 0: '수영장', 1: '헬스장', 2: '국숫집', 3: '선술집', 4: '오락실' }), ['rainbow4×2@1,2,3,4']), '가장 유리하게 나눈다');
  check(same(combos({ 0: '볼링장', 1: '노래방', 2: '재즈 바' }), ['rainbow3×1.5@0,1,2']) && same(combos({ 0: '볼링장', 1: '노래방', 2: '오락실' }), ['street3×2.5@0,1,2']), '겹업종 매장');
  check(same(combos({ 0: '수영장', 1: '헬스장', 5: '상인회' }), ['street2×2.5@0,1']) && same(combos({ 0: '수영장', 1: '국숫집', 2: '선술집', 5: '여행사' }), ['rainbow3×2.5@0,1,2']), '상인회와 여행사');
  check(same(combos({ 0: '수영장', 1: '헬스장', 5: '상인회', 6: '발전소' }), ['street2×3.5@0,1']), '발전소 옆의 상인회는 한 번 더');
  const ring = Object.fromEntries([...Array(12)].map((_, i) => [i, '수영장']));
  check(mult(ring).every(x => x === 6), '한 바퀴를 같은 업종으로 채우면 모두 ×6');
  // 조합의 ×는 매출에 곱해진다
  const st = E.simulateDwarf(E.prepareBoard(bd({ 0: '수영장', 1: '헬스장' })), '삼두 브롬', 0);
  check(same(st.events.filter(e => e.type === 'use').map(e => e.pay).slice(0, 4), [9, 12, 9, 12]) && st.income === 63, '거리 2의 수영장 9, 헬스장 12 (세 바퀴 63)');
  // 새 지원 건물
  check(same(mult({ 0: '수영장', 1: '헬스장', 3: '국숫집', 6: '나 홀로 명소' }).slice(0, 4), [1.5, 1.5, 1, 2]), '나 홀로 명소');
  check(mult({ 0: '수영장', 6: '광장' })[0] === 3 && Math.abs(mult({ 0: '수영장', 1: '국숫집', 6: '광장' })[0] - 2.8) < 1e-9, '광장: 빈 칸 10칸이면 ×3, 9칸이면 ×2.8');
  check(mult({ 0: '수영장', 6: '재개발 조합' })[0] === 1 && mult({ 0: '수영장', 6: '재개발 조합' }, { counters: { '재개발 조합': 3 } })[0] === 1.75, '재개발 조합');
  check(Math.abs(mult({ 0: '수영장', 6: '전단지 인쇄소' }, { counters: { '전단지 인쇄소': 5 } })[0] - 1.5) < 1e-9, '전단지 인쇄소');
  const hang = o => E.simulateDwarf(E.prepareBoard(bd({ 0: '선술집', 1: '오락실', 3: '공원', 6: '해장 연구소' }), o), '한판만 구스타', 0);
  check(hang().sobered === 2 && same(hang().incomePerLap, [26, 27]) && same(hang({ counters: { '해장 연구소': 10 } }).incomePerLap, [39, 40]), '해장 연구소: 풀린 바로 다음부터 커진다');
  const mon = E.simulateDwarf(E.prepareBoard(bd({ 0: '고깃집', 1: '국숫집', 2: '수영장', 3: '헬스장', 6: '문전박대 기념비' })), '삼두 브롬', 0).events.filter(e => e.type === 'use' || e.type === 'refused').slice(0, 4);
  check(same(mon.map(e => e.type), ['use', 'refused', 'use', 'use']), '고깃집 다음의 국숫집은 지나친다');
  check(mon[2].extra.length === 1 && mon[2].extra[0].x === 2 && mon[3].extra.length === 0, '문전박대 기념비: 지나친 다음 매장 한 곳만 ×2');
  const mon2 = E.simulateDwarf(E.prepareBoard(bd({ 0: '고깃집', 1: '국숫집', 2: '국숫집', 3: '수영장', 6: '문전박대 기념비' })), '삼두 브롬', 0).events.filter(e => e.type === 'use' || e.type === 'refused').slice(0, 4);
  check(same(mon2.map(e => e.type), ['use', 'refused', 'refused', 'use']) && mon2[3].extra[0].x === 4 && mon2[3].pay === Math.floor((mon2[3].fee + mon2[3].add) * mon2[3].mult), '문전박대 기념비: 두 번 지나치면 ×4로 쌓인다');
  const fin = last => E.simulateDwarf(E.prepareBoard(bd({ 0: '수영장', 6: '피날레 무대' })), '삼두 브롬', 0, { lastSend: last }).income;
  check(fin(true) === 24 && fin(false) === 12, '피날레 무대');
  // 기록: 낸 돈 = floor((요금 + 더하기) × 곱)
  for (const r of [st, hang(), hang({ counters: { '해장 연구소': 10 } })]) check(r.events.filter(e => e.type === 'use').every(e => e.pay === Math.floor((e.fee + e.add) * e.mult)), '6.1 기록의 계산식');
  // 판 진행: 세는 값
  const g = createGame(data61, { seed: 't61' }), s = g.state; g.begin();
  s.board[0] = '재개발 조합'; s.board[1] = '전단지 인쇄소'; s.board[2] = '수영장'; s.board[3] = '광고탑'; s.money = 1e6;
  g.refresh(); g.refresh(); g.demolish(3);
  check(same(s.counters, { '전단지 인쇄소': 2, '재개발 조합': 1 }) && g.prep().mult[2] === 1.25 * 1.2, '새로고침 2번, 철거 1번을 센다');
  g.demolish(1); check(same(s.counters, { '재개발 조합': 2 }), '자라던 건물을 철거하면 처음으로');
  s.board[4] = '선술집'; s.board[5] = '공원'; s.board[6] = '해장 연구소'; g.startWave();
  check(g.optsFor('x').lastSend === false, '첫 드워프는 마지막이 아니다');
  g.send(0); g.send(0); check(g.optsFor('x').lastSend === true, '셋째 드워프가 마지막'); g.send(0);
  check(s.counters['해장 연구소'] > 0, '만취가 풀린 횟수가 웨이브를 넘어 쌓인다');
  // 6.1의 판 300판: 끝까지 어긋남 없이 돈다
  let bad = 0;
  for (let i = 0; i < 300; i++) {
    const gg = createGame(data61, { seed: 'r61-' + i, difficulty: ['normal', 'hard', 'expert'][i % 3], traits: true }), ss = gg.state, rng = makeRng('p' + i); gg.begin();
    for (let step = 0; step < 4000 && ss.phase !== 'over'; step++) {
      if (ss.phase === 'prep') {
        for (let k = 0; k < 2; k++) { const empty = ss.board.map((x, t) => (x == null ? t : -1)).filter(t => t >= 0); const c = ss.candidates.map((x, j) => (x ? j : -1)).filter(j => j >= 0); if (empty.length && c.length) gg.build(c[rng.int(c.length)], empty[rng.int(empty.length)]); }
        if (rng.int(3) === 0 && gg.canRefresh()) gg.refresh();
        if (rng.int(6) === 0) { const t = ss.board.findIndex(x => x != null); if (t >= 0) gg.demolish(t); }
        gg.startWave();
      } else if (ss.phase === 'pick') { const r = gg.send(rng.int(ss.choices.length)); if (!r.events.filter(e => e.type === 'use').every(e => e.pay === Math.floor((e.fee + e.add) * e.mult))) bad++; }
      else if (ss.phase === 'judge') { if (ss.judge.cleared && i % 2) gg.continueRun(); else gg.proceed(); }
    }
    if (ss.phase !== 'over') bad++;
  }
  check(bad === 0, `6.1의 판 300판 가운데 어긋난 판 ${bad}`);
  console.log(`[6.1 실험판] 확인 ${checks - before}개`);
}

// ── 8. 6.2 실험판: 자리를 읽는 지원 건물, 긴 판 ───────────────
{
  const before = checks;
  const add = JSON.parse(readFileSync(join(dir, 'yolodwarf61_additions.json'), 'utf8')), add62 = JSON.parse(readFileSync(join(dir, 'yolodwarf62_additions.json'), 'utf8'));
  const dataP = dataWithAdditions(data, add62.places), E = makeEngine(dataP);
  const bd = o => { const b = new Array(data.config.boardSize).fill(null); for (const k in o) b[k] = o[k]; return b; };
  const mult = o => E.prepareBoard(bd(o)).mult;
  check(add62.places.buildings.length === 5 && add62.places.buildings.every(b => b.group === 'support' && b.text && b.since === '6.2'), '자리 지원 다섯 채');
  check(same(mult({ 2: '전망대', 8: '수영장', 7: '헬스장' }).slice(7, 9), [1, 2.5]), '전망대: 맞은편 칸(6칸 건너)만');
  check(same(mult({ 1: '사거리 신호등', 0: '수영장', 3: '헬스장', 4: '국숫집', 6: '극장', 9: '여관' }), [2, 1, 1, 2, 1, 1, 2, 1, 1, 2, 1, 1]), '사거리 신호등: 모서리 0·3·6·9');
  check(same(mult({ 0: '종점 정류장', 2: '수영장', 7: '헬스장', 9: '광고탑' }).slice(0, 8), [1, 1, 1, 1, 1, 1, 1, 2.5]), '종점 정류장: 번호가 가장 큰 매장');
  check(same(mult({ 4: '내리막길', 2: '수영장', 5: '헬스장', 11: '국숫집' }), [1, 1, 1, 1, 1, 1.5, 1, 1, 1, 1, 1, 1.5]), '내리막길: 뒤의 매장만');
  check(same(mult({ 1: '아케이드', 0: '수영장', 3: '헬스장', 4: '국숫집' }).slice(0, 5), [1.5, 1, 1, 1.5, 1]), '아케이드: 같은 변(0~3)');
  check(same(mult({ 3: '아케이드', 0: '수영장', 2: '헬스장', 5: '국숫집', 6: '극장', 7: '여관' }).slice(0, 8), [1.5, 1, 1.5, 1, 1, 1.5, 1.5, 1]), '아케이드: 모서리에 지으면 두 변');
  check(same(mult({ 2: '전망대', 3: '발전소', 8: '수영장' })[8], 6.25), '발전소 옆의 전망대는 한 번 더');
  // 긴 판
  const dataL = dataWithAdditions(dataWithAdditions(dataWithAdditions(data, add), add62.places), add62.long), L = dataL.config;
  check(L.waves === 13 && L.buildsPerPrep === 1 && L.waveZero && L.refreshBase.length === 13, '긴 판: 웨이브 13(0부터 12), 정비마다 1채');
  for (const d of Object.values(L.difficulties)) check(d.targets.length === 13 && d.targets[0] === 0 && d.targets.every((t, i) => i === 0 || t > d.targets[i - 1]), `목표 ${d.name}: 0에서 시작해 늘 오른다`);
  check(data.config.waves === 5 && data.config.buildsPerPrep === 2 && !data.config.waveZero, '얹지 않으면 6.0 그대로');
  const g = createGame(dataL, { seed: 'long' }), s = g.state; g.begin();
  check(s.buildsLeft === 1 && g.target() === 0, '웨이브 0: 건설 1, 목표 0');
  g.build(0, 0); check(!g.build(1, 1), '정비마다 한 채만');
  g.startWave(); while (s.phase === 'pick') g.send(0);
  check(s.judge.passed && !s.judge.cleared, '웨이브 0은 그냥 통과');
  g.proceed(); check(s.wave === 1 && s.buildsLeft === 1 && g.target() === L.difficulties.normal.targets[1], '웨이브 1의 정비');
  s.money = 1e9;
  while (s.phase !== 'judge' || s.wave < 12) { if (s.phase === 'prep') g.startWave(); else if (s.phase === 'pick') g.send(0); else g.proceed(); }
  check(s.judge.cleared && g.continueRun() && s.wave === 13 && g.target() === L.difficulties.normal.targets[12] * 2, '웨이브 12를 넘으면 클리어, 이어 하면 목표 두 배');
  // 후보의 몫: 갈래를 먼저 뽑는다
  const dataD = dataWithAdditions(dataL, add62.draw), cnt = { shop: 0, common: 0, uncommon: 0, rare: 0 };
  for (let i = 0; i < 600; i++) { const gg = createGame(dataD, { seed: 'draw' + i }); gg.begin(); for (const c of gg.state.candidates) { const b = dataD.buildings.find(x => x.name === c.name); cnt[b.group === 'shop' ? 'shop' : b.rarity]++; } }
  const sh = k => cnt[k] / 3000;
  check(Math.abs(sh('shop') - 0.64) < 0.04 && Math.abs(sh('common') - 0.18) < 0.03 && Math.abs(sh('uncommon') - 0.13) < 0.03 && Math.abs(sh('rare') - 0.05) < 0.02, `후보의 몫 ${JSON.stringify(cnt)}`);
  check(!data.config.drawShares, '얹지 않으면 6.0의 뽑기 그대로');
  console.log(`[6.2 실험판] 확인 ${checks - before}개`);
}

// ── 9. 6.3 실험판: 단골과 덱을 고치는 지원 건물 ───────────────
{
  const before = checks;
  const add63 = JSON.parse(readFileSync(join(dir, 'yolodwarf63_additions.json'), 'utf8'));
  const dataR = dataWithAdditions(data, add63.regulars);
  check(add63.regulars.buildings.length === 6 && !data.config.regulars, '덱 지원 여섯 채, 얹지 않으면 단골이 없다');
  const mk = seed => { const g = createGame(dataR, { seed, traits: false }); g.begin(); return g; };
  // 단골: 보낸 드워프가 덱에 한 장 더
  let g = mk('reg'), s = g.state;
  check(s.roster.length === 30, '덱은 30장으로 시작');
  s.board[0] = '수영장'; g.startWave();
  check(s.choices.length === 3 && new Set(s.choices).size === 3, '셋을 보여 주고 서로 다르다');
  const first = s.choices[0]; const r1 = g.send(0);
  check(s.roster.length === 31 && s.roster.filter(n => n === first).length === 2 && s.sent[first] === 1 && r1.regular.inDeck === 2, '보낸 드워프는 덱에 2장');
  // 단골 장부, 단골 쿠폰
  g = mk('book'); s = g.state; s.board[0] = '수영장'; s.board[5] = '단골 장부'; s.board[7] = '단골 쿠폰'; g.startWave();
  const who = s.choices[0]; check(g.optsFor(who).startSat === 0, '처음 온 드워프는 쿠폰이 없다');
  g.send(0); check(s.roster.filter(n => n === who).length === 3 && g.optsFor(who).startSat === 2, '단골 장부: 2장 더. 단골 쿠폰: 만족도 2로 출발');
  const E = makeEngine(dataR), bd = o => { const b = new Array(12).fill(null); for (const k in o) b[k] = o[k]; return b; };
  const lapsOf = sat => E.simulateDwarf(E.prepareBoard(bd({ 0: '수영장' })), '삼두 브롬', 0, { startSat: sat }).laps;
  check(lapsOf(0) === 2 && lapsOf(2) === 3, '만족도 2를 갖고 출발하면 수영장 한 채로도 셋째 바퀴를 돈다');
  // 대합실
  g = mk('wait'); s = g.state; s.board[0] = '수영장'; s.board[5] = '대합실'; g.startWave();
  check(s.choices.length === 4 && new Set(s.choices).size === 4, '대합실: 넷을 보여 준다'); g.send(3); check(s.choices.length === 4, '다음에도 넷');
  // 매표소
  let ok = true;
  for (let i = 0; i < 30; i++) { g = mk('tick' + i); s = g.state; s.board[0] = '오락실'; s.board[1] = '수영장'; s.board[5] = '매표소'; g.startWave();
    for (let k = 0; k < 3; k++) { if (!s.choices.some(n => dataR.dwarves.find(d => d.name === n).likes.includes('오락'))) ok = false; g.send(0); } }
  check(ok, '매표소: 고를 때마다 요금이 가장 높은 매장(오락실)의 업종을 좋아하는 드워프가 있다');
  // 사교 클럽
  g = mk('club'); s = g.state; s.board[0] = '수영장'; s.board[5] = '사교 클럽'; g.startWave();
  const c0 = s.choices[0]; const rc = g.send(0);
  check(s.traits[c0] && rc.gotTrait === s.traits[c0] && rc.trait === null, '사교 클럽: 보낸 뒤에 특성이 붙는다(이번 달리기에는 없다)');
  // 회원제 간판
  g = mk('sign'); s = g.state; s.board[0] = '수영장'; s.board[1] = '국숫집'; s.candidates[0] = { name: '회원제 간판', frozen: false };
  g.build(0, 5);
  const likes = n => dataR.dwarves.find(d => d.name === n).likes;
  check(s.lastPurge.length > 0 && s.lastPurge.every(n => !likes(n).includes('운동') && !likes(n).includes('식당')) && s.roster.every(n => likes(n).includes('운동') || likes(n).includes('식당')) && new Set(s.roster).size >= 12, `회원제 간판: 운동도 식당도 좋아하지 않는 ${s.lastPurge.length}마리가 빠진다`);
  g = mk('sign2'); s = g.state; s.candidates[0] = { name: '회원제 간판', frozen: false }; g.build(0, 5);
  check(new Set(s.roster).size === 12, '매장이 없을 때 지어도 서로 다른 드워프 12마리는 남는다');
  // 6.3의 판 200판: 끝까지 돈다
  const add = JSON.parse(readFileSync(join(dir, 'yolodwarf61_additions.json'), 'utf8')), add62 = JSON.parse(readFileSync(join(dir, 'yolodwarf62_additions.json'), 'utf8'));
  const all = [add, add62.places, add62.long, add62.draw, add63.regulars].reduce(dataWithAdditions, data);
  let bad = 0;
  for (let i = 0; i < 200; i++) {
    const gg = createGame(all, { seed: 'r63-' + i, traits: true }), ss = gg.state, rng = makeRng('q' + i); gg.begin();
    for (let step = 0; step < 4000 && ss.phase !== 'over'; step++) {
      if (ss.phase === 'prep') { const empty = ss.board.map((x, t) => (x == null ? t : -1)).filter(t => t >= 0), c = ss.candidates.map((x, j) => (x ? j : -1)).filter(j => j >= 0);
        if (empty.length && c.length) gg.build(c[rng.int(c.length)], empty[rng.int(empty.length)]); else if (rng.int(2)) gg.demolish(rng.int(12));
        gg.startWave(); if (ss.choices.length < 3) bad++; }
      else if (ss.phase === 'pick') { ss.money += 1e5; gg.send(rng.int(ss.choices.length)); }
      else if (ss.judge.cleared) gg.continueRun(); else gg.proceed();
      if (ss.wave > 20) break;
    }
  }
  check(bad === 0, `6.3의 판 200판 가운데 어긋난 것 ${bad}`);
  console.log(`[6.3 실험판] 확인 ${checks - before}개`);
}

// ── 10. 6.4 실험판: 걷는 도중의 일에 반응하는 지원 건물 ───────────────
{
  const before = checks;
  const add = JSON.parse(readFileSync(join(dir, 'yolodwarf61_additions.json'), 'utf8')), add62 = JSON.parse(readFileSync(join(dir, 'yolodwarf62_additions.json'), 'utf8')), add63 = JSON.parse(readFileSync(join(dir, 'yolodwarf63_additions.json'), 'utf8')), add64 = JSON.parse(readFileSync(join(dir, 'yolodwarf64_additions.json'), 'utf8'));
  const d63 = [add, add62.places, add62.long, add63.regulars, add62.draw].reduce(dataWithAdditions, data), d64 = [add, add62.places, add62.long, add63.regulars, add64.events, add62.draw].reduce(dataWithAdditions, data);
  const E = makeEngine(d64), E3 = makeEngine(d63);
  const names = add64.events.buildings.map(b => b.name);
  check(names.length === 8 && names.every(n => !data.buildings.some(b => b.name === n) && !d63.buildings.some(b => b.name === n)), '6.4의 지원 건물 여덟 채는 이름이 겹치지 않는다');
  check(add64.events.buildings.every(b => b.group === 'support' && b.text && !/인접|이웃/.test(b.text) && !b.effect.type.startsWith('add')), '여덟 채 모두 인접을 읽지 않고, 이용료를 더하지 않는다');
  const shops = d64.buildings.filter(b => b.group !== 'support'), dw = d64.dwarves;
  const board = (support, list) => { const b = Array(12).fill(null); list.forEach((n, i) => { b[i] = n; }); if (support) b[11] = support; if (list.length <= 9 && support) b[list.length] = '회전문'; return b; };
  const plain = shops.filter(b => !b.effect).map(b => b.name), sets = [shops.slice(0, 9), shops.slice(9, 18), shops.slice(18, 27), shops.slice(4, 13)].map(x => x.map(b => b.name)).concat([plain.slice(0, 9), plain.slice(0, 4)]);
  const uses = r => r.events.filter(e => e.type === 'use');
  const okPay = r => uses(r).every(e => e.pay === Math.floor((e.fee + e.add) * e.mult));
  const has = (e, label) => (e.extra || []).find(x => x.label.includes(label));
  // 건물이 없으면 6.3과 똑같다
  const some = shops.slice(0, 6).map(b => b.name);
  let same = true;
  for (const d of dw) { const a = E.simulateDwarf(E.prepareBoard(board(null, some)), d.name, 0), b = E3.simulateDwarf(E3.prepareBoard(board(null, some)), d.name, 0); if (a.income !== b.income || a.laps !== b.laps) same = false; }
  check(same, '6.4의 지원 건물이 없는 보드는 6.3과 매출이 같다');
  // 모든 건물 × 모든 드워프: 지급액은 식 그대로
  let okAll = true, hit = {};
  for (const n of names) for (const d of dw) for (const set of sets) {
    const r = E.simulateDwarf(E.prepareBoard(board(n, set), { counters: { [n]: 2 } }), d.name, 0);
    if (!okPay(r)) okAll = false;
    if (uses(r).some(e => (e.extra || []).length) || n === '명예의 전당') hit[n] = true;
  }
  check(okAll, '여덟 채 어느 것을 지어도 지급액 = 내림((이용료 + 더하기) × 곱)');
  check(names.every(n => hit[n]), `여덟 채 모두 실제로 걸리는 경우가 있다 (${names.filter(n => !hit[n]).join(',') || '모두'})`);
  // 하나씩
  const find = (n, pred) => { for (const d of dw) for (const set of sets) { const r = E.simulateDwarf(E.prepareBoard(board(n, set)), d.name, 0); const x = pred(r, d); if (x) return x; } return null; };
  check(find('불만 접수처', r => uses(r).filter(e => e.taste === 'dislike').length > 0 && uses(r).every(e => (e.taste === 'dislike') === !!has(e, '싫어하는') && (!has(e, '싫어하는') || has(e, '싫어하는').x === 3))), '불만 접수처: 싫어하는 매장에서만 ×3');
  { const d = dw[0], set = shops.filter(b => b.kinds.includes(d.dislikes) && !b.kinds.some(k => d.likes.includes(k))).slice(0, 3).map(b => b.name);
    const r = E.simulateDwarf(E.prepareBoard(board('불만 접수처', set)), d.name, 0, { dislike: false });
    check(set.length > 0 && uses(r).every(e => !has(e, '싫어하는')), '불만 접수처: 싫어하는 업종을 끄면 걸리지 않는다'); }
  check(find('앙코르 박수', r => uses(r).some(e => e.via === 'again') && uses(r).every(e => (e.via === 'again') === !!has(e, '한 번 더'))), '앙코르 박수: 한 번 더 이용하는 쪽에만 ×2');
  check(find('청소 당번', r => { const ends = r.events.filter(e => e.type === 'lapEnd'); return uses(r).some(e => has(e, '스택 없이')) && uses(r).every(e => { const prev = ends.find(x => x.lap === e.lap - 1); const clean = prev && prev.stacksBefore && prev.stacksBefore.gauge === 0 && prev.stacksBefore.drunk === 0 && prev.stacksBefore.hype === 0; return !!has(e, '스택 없이') === !!clean; }); }), '청소 당번: 스택 없이 마친 바퀴의 다음 바퀴에만 ×1.5');
  check(find('팬클럽 사무실', r => { let n = 0, ok = true, seen = false; for (const e of uses(r)) { const x = has(e, '좋아하는 매장'); if (n === 0 ? x : Math.abs(x.x - (1 + 0.1 * n)) > 1e-9) ok = false; if (x) seen = true; if (e.taste === 'like') n += 1; } return ok && seen && n >= 3; }), '팬클럽 사무실: 좋아하는 매장을 이용한 다음부터 ×0.1씩 커진다');
  check(find('포장마차 거리', r => { let on = false, lap = 0, ok = true, seen = false; for (const e of uses(r)) { if (e.lap !== lap) { lap = e.lap; on = false; } if (!!has(e, '만취') !== on) ok = false; if (on) seen = true; if (e.drunkNow) on = true; } return ok && seen; }), '포장마차 거리: 만취 상태가 된 다음 매장부터 그 바퀴 끝까지 ×2');
  check(find('개선문', r => { let lap = 0, ok = true, seen = false; for (const e of uses(r)) { const first = e.lap !== lap; lap = e.lap; const x = has(e, '첫 매장'); if (first && e.lap > 1) { if (!x || x.x !== e.lap) ok = false; seen = true; } else if (x) ok = false; } return ok && seen; }), '개선문: 바퀴의 첫 이용만 ×(바퀴 번호), 첫 바퀴는 그대로');
  check(find('불꽃놀이', r => { const base = r.events.filter(e => e.type === 'lapStart' && !e.extra).length; return r.laps >= base + 2 && uses(r).every(e => { const k = e.lap - base, x = has(e, '추가 바퀴'); return k <= 0 ? !x : x && x.x === 2 ** k; }); }), '불꽃놀이: 추가 바퀴마다 ×2가 쌓인다 (둘째에 ×4)');
  // 명예의 전당: 판 안에서 센다
  { const g = createGame(d64, { seed: 'hall', traits: false }), s = g.state; g.begin();
    ['요가원', '광산', '신문사', '명예의 전당', '보석상', '기념품 가게', '야시장', '야시장', '보석상', '휴게소', '여관', '휴게소'].forEach((n, i) => { s.board[i] = n; }); s.money += 1e6;
    let grew = true, long = 0, short = 0;
    for (let w = 0; w < 6 && s.phase !== 'over'; w++) {
      g.startWave();
      while (s.phase === 'pick') { s.money += 1e6; const c0 = s.counters['명예의 전당'] || 0, pv = s.choices.map((_, i) => g.preview(i).laps), r = g.send(pv.indexOf(Math.max(...pv))); if (r.laps >= 5) long++; else short++; if (((s.counters['명예의 전당'] || 0) - c0) !== (r.laps >= 5 ? 1 : 0)) grew = false; }
      if (s.judge.cleared) g.continueRun(); else g.proceed();
    }
    check(grew && long > 0 && short > 0, `명예의 전당: 5바퀴 이상 돌고 떠난 때만 한 번 센다 (${long + short}번 가운데 ${long}번)`);
    const p = g.engine.prepareBoard(s.board, { counters: { '명예의 전당': 3 } }), p0 = g.engine.prepareBoard(s.board, { counters: {} });
    const r3 = g.engine.simulateDwarf(p, dw[0].name, 0), r0 = g.engine.simulateDwarf(p0, dw[0].name, 0);
    check(Math.abs(uses(r3)[0].mult / uses(r0)[0].mult - 1.6) < 1e-9, '명예의 전당: 3번 세면 모든 매장 ×1.6'); }
  // 발전소가 옆에 있으면 두 배로 건다
  { const rep = d64.buildings.find(b => b.effect && b.effect.type === 'repeatAdjacentSupports');
    if (rep) { const b = board('불꽃놀이', some); b[10] = rep.name; const p = E.prepareBoard(b); check(p.dyn.onFever === 4, `${rep.name} 옆의 불꽃놀이는 추가 바퀴마다 ×4`); } }
  // 6.4의 판 200판: 끝까지 돈다
  let bad = 0;
  for (let i = 0; i < 200; i++) {
    const gg = createGame(d64, { seed: 'r64-' + i, traits: true }), ss = gg.state, rng = makeRng('q' + i); gg.begin();
    for (let step = 0; step < 4000 && ss.phase !== 'over'; step++) {
      if (ss.phase === 'prep') { const empty = ss.board.map((x, t) => (x == null ? t : -1)).filter(t => t >= 0), c = ss.candidates.map((x, j) => (x ? j : -1)).filter(j => j >= 0);
        if (empty.length && c.length) gg.build(c[rng.int(c.length)], empty[rng.int(empty.length)]); else if (rng.int(2)) gg.demolish(rng.int(12));
        gg.startWave(); if (ss.choices.length < 3) bad++; }
      else if (ss.phase === 'pick') { ss.money += 1e5; const r = gg.send(rng.int(ss.choices.length)); if (!r.events.filter(e => e.type === 'use').every(e => e.pay === Math.floor((e.fee + e.add) * e.mult))) bad++; }
      else if (ss.judge.cleared) gg.continueRun(); else gg.proceed();
      if (ss.wave > 20) break;
    }
  }
  check(bad === 0, `6.4의 판 200판 가운데 어긋난 것 ${bad}`);
  console.log(`[6.4 실험판] 확인 ${checks - before}개`);
}

// ── 11. 6.5 실험판: 시제품 1차의 건물을 뼈대로 ───────────────
{
  const before = checks;
  const J = f => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const base = J('yolodwarf65_proto_base.json'), tc = J('yolodwarf_proto1_testcases.json'), a61 = J('yolodwarf61_additions.json'), a62 = J('yolodwarf62_additions.json'), a63 = J('yolodwarf63_additions.json'), a64 = J('yolodwarf64_additions.json');
  // (1) 시제품 1차의 검증 사례 가운데 웨이브 계산 272개. 그때의 규칙대로 만족도의 바닥을 없애고(noSatFloor) 보드 크기를 사례에 맞춘다.
  const nameOf = Object.fromEntries(base.buildings.map(b => [b.id, b.name])), engines = {};
  const eng = n => (engines[n] ||= makeEngine({ ...data, kinds: base.kinds, buildings: base.buildings, dwarves: [], config: { ...data.config, ...base.config, boardSize: n, noSatFloor: true } }));
  let pass = 0, waves = 0;
  for (const c of tc.cases) {
    if (c.kind !== 'wave') continue; waves++;
    const E = eng(c.state.board.length), board = c.state.board.map(x => (x ? nameOf[x] : null));
    const p = E.prepareBoard(board, { levels: c.state.levels, trend: c.state.trend });
    let g = 0, gx = 0, ec = c.state.eventCount || 0; const sales = board.map(() => 0), per = [];
    for (const w of c.wave) { const r = E.simulateDwarf(p, { likes: w.likes, dislikes: w.dislike }, g, { trait: w.trait, extraBefore: gx, eventCount: ec }); g += r.laps; gx += r.extraLaps; ec = r.eventCount; r.sales.forEach((v, i) => { sales[i] += v; }); per.push({ sales: r.income, laps: r.laps, extraLaps: r.extraLaps, tip: r.tip }); }
    const got = { perDwarf: per, waveSales: per.reduce((x, r) => x + r.sales, 0), tips: per.reduce((x, r) => x + r.tip, 0), salesByTile: sales, topTile: p.top, feeByTile: board.map((b, i) => (p.kindsAt[i] ? p.fee[i] : null)), multByTile: board.map((b, i) => (p.kindsAt[i] ? p.mult[i] : null)), kindsByTile: p.kindsAt, likeAll: p.walk.likeAll, eventCount: ec };
    if (Object.keys(c.expected).every(k => JSON.stringify(got[k]) === JSON.stringify(c.expected[k]))) pass++;
  }
  check(waves === 272 && pass === waves, `시제품 1차의 검증 사례(웨이브 계산) ${waves}개 가운데 ${pass}개가 같다`);
  // (2) 데이터
  const pb = dataWithBase(data, base), full = [a61, a62.places, a62.long, base.long, a63.regulars, a64.events, a62.draw].reduce(dataWithAdditions, pb);
  const names = full.buildings.map(b => b.name);
  check(pb.buildings.filter(b => b.group === 'shop').length === 16 && pb.buildings.filter(b => b.group === 'support').length === 31 && pb.dwarves.length === 90 && pb.kinds.length === 8, '뼈대: 매장 16곳, 지원 31채, 드워프 90마리, 업종 8가지');
  check(new Set(names).size === names.length && names.includes('육교') && names.includes('중앙 광장') && full.buildings.find(b => b.name === '구름다리').effect.type === 'shareKinds' && full.buildings.find(b => b.name === '광장').effect.type === 'feePerEmpty', '이름이 겹치는 둘(구름다리, 광장)은 뼈대의 것이 이름을 갖고, 6.1의 것은 육교와 중앙 광장이 된다');
  check(full.config.boardSize === 12 && full.config.waves === 13 && full.config.buildsPerPrep === 1 && full.config.waveZero && !!full.config.combos && !!full.config.regulars, '진행 규칙은 그대로다(12칸, 웨이브 0~12, 정비마다 1채, 조합, 단골)');
  check(full.config.difficulties.normal.targets[12] === base.long.config.difficulties.normal.targets[12] && full.config.difficulties.normal.targets[0] === 0, '긴 판의 목표는 뼈대의 것으로 덮인다');
  const mk = (seed, d = full) => { const g = createGame(d, { seed, traits: true }); g.begin(); return g; };
  const put = (g, list) => { g.state.board.fill(null); list.forEach((n, i) => { g.state.board[i] = n; }); };
  const wave = (g, pick = () => 0) => { g.startWave(); const rs = []; while (g.state.phase === 'pick') { g.state.money += 1e6; rs.push(g.send(pick(g))); } return rs; };
  // (3) 덱
  { const g = mk('deck'), g2 = mk('deck'), g3 = mk('deck2');
    check(g.pool.length === 30 && new Set(g.pool).size === 30 && g.state.roster.length === 30 && g.pool.join() === g2.pool.join() && g.pool.join() !== g3.pool.join(), '덱은 90마리에서 씨앗으로 뽑은 30마리');
    check(Object.keys(g.state.traits).every(n => g.pool.includes(n)) && Object.keys(g.state.traits).length === 10, '특성은 덱에 든 드워프에게 붙는다'); }
  // (4) 흐름에 드는 건물
  { const g = mk('merger'), s = g.state; put(g, ['국숫집', '대기업 사옥', '기념품 가게', '철거 업체']);
    wave(g); const money = s.money, a = s.waveSales[0], b = s.waveSales[2]; g.proceed();
    const win = a >= b ? 0 : 2, lose = win === 0 ? 2 : 0;
    check(s.board[lose] === null && s.levels[win] === 1 && s.lastEvents.some(e => e.type === 'merger') && s.money === money + Math.min(a, b), `대기업 사옥: 매출이 낮은 쪽(${Math.min(a, b)})을 철거하고 높은 쪽에 ★ +1, 철거 업체가 그만큼 준다`);
    const m0 = g.prep().mult[win]; s.levels[win] = 0; const m1 = g.prep().mult[win]; s.levels[win] = 1;
    check(m0 === m1 * 2, '★ 하나는 매출 ×2');
    g.move(win, 7); check(s.levels[7] === 1 && s.levels[win] === 0, '자리를 옮기면 ★도 따라간다');
    g.demolish(7); check(s.levels[7] === 0 && s.board[7] === null, '철거하면 ★도 사라진다'); }
  { const g = mk('timers'), s = g.state; put(g, ['국숫집']); s.candidates[0] = { name: '팝업 스토어', frozen: false }; g.build(0, 1);
    check(s.timers[1] === 2, '팝업 스토어: 지을 때 남은 횟수 2');
    wave(g); g.proceed(); check(s.board[1] === '팝업 스토어' && s.timers[1] === 1, '웨이브를 치르면 하나 준다');
    s.buildsLeft = 1; s.candidates[0] = { name: '공사 현장', frozen: false }; g.build(0, 5); g.move(1, 2);
    check(s.timers[2] === 1 && s.timers[1] == null, '자리를 옮겨도 남은 횟수는 그대로다');
    wave(g); g.proceed(); check(s.board[2] === null && s.timers[2] == null && s.board[5] === '공사 현장' && s.timers[5] === 2, '0이 되면 팝업 스토어가 사라진다');
    let offered = false; for (let k = 0; k < 40; k++) { s.money = 1e9; g.refresh(); if (s.candidates.some(c => c && (c.name === '공사 현장' || c.name === '랜드마크'))) offered = true; }
    check(!offered, '공사 현장이 보드에 있으면 공사 현장도 랜드마크도 후보에 나오지 않는다');
    wave(g); g.proceed(); wave(g); g.proceed();
    check(s.board[5] === '랜드마크' && g.prep().mult[0] === 2, '공사 현장은 웨이브 3번 뒤에 랜드마크(모든 매장 ×2)가 된다'); }
  { const g = mk('bank'), s = g.state; put(g, ['국숫집', '은행']); wave(g); const m = s.money; g.proceed();
    check(s.money === m + Math.floor(m / 10) && s.lastEvents.some(e => e.type === 'interest'), '은행: 정비를 시작할 때 자금의 10분의 1');
    const t0 = g.target(), t5 = g.targetAt(5), m1 = s.money; s.candidates[0] = { name: '대출 창구', frozen: false }; g.build(0, 4);
    check(t0 > 0 && s.money === m1 + t0 && g.target() === 2 * t0 && g.targetAt(5) === t5 + t0 && s.borrowed === t0, `대출 창구: 이번 목표(${t0})만큼 받고 남은 목표가 모두 그만큼 오른다`); }
  { const g = mk('bus'), s = g.state; put(g, ['국숫집', '버스 터미널', '쿠폰 가판대']); g.startWave();
    check(s.sends === 4, '버스 터미널: 그 웨이브에 4번 보낸다');
    let ok = true, n = 0; while (s.phase === 'pick') { s.money += 1e6; const r = g.send(0); n++; if (s.phase === 'pick' && !s.choices.includes(r.dwarf)) ok = false; }
    check(n === 4 && ok, '쿠폰 가판대: 방금 보낸 드워프가 다음 셋 가운데 다시 나온다'); }
  { const g = mk('demo'), s = g.state; put(g, ['국숫집', '철거 업체', '이벤트 부스']); wave(g); g.proceed();
    const m = s.money, v = s.lastSales[0]; g.demolish(0); check(v > 0 && s.money === m + v, `철거 업체: 지난 웨이브의 매출(${v})만큼 받는다`);
    s.eventCount = 7; g.demolish(2); check(s.eventCount === 0, '이벤트 부스를 철거하면 세기가 사라진다'); }
  { const g = mk('tip'), s = g.state; put(g, ['공원', '언덕길', '공원', '팁 상자']); g.startWave(); s.money = 0; const r = g.send(0);
    check(r.tip === Math.floor(r.income * r.events.filter(e => e.type === 'lapEnd').pop().satisfaction / 10) && s.money === r.income + r.tip && s.waveIncome === r.income, '팁 상자: 팁은 자금에만 들고 매출 기록에는 들지 않는다');
    const t = []; for (let w = 0; w < 30; w++) t.push(g.trendAt(w));
    check(t.every((k, i) => full.kinds.some(x => x.name === k) && (i === 0 || k !== t[i - 1])), '잡지사: 유행하는 업종은 웨이브마다 하나, 바로 앞과 같지 않다'); }
  // (5) 우리가 얹은 것이 뼈대 위에서도 돈다
  { const E = makeEngine(full);
    const b = Array(12).fill(null); ['수영장', '헬스장', '국숫집', '뷔페', '커피숍'].forEach((n, i) => { b[i] = n; });
    const p = E.prepareBoard(b); check(p.combos.length > 0 && p.mult[0] > 1, `뼈대의 매장으로도 조합이 선다 (${p.combos.map(c => c.type + c.size).join(', ')})`);
    const b2 = Array(12).fill(null); ['국숫집', '회전교차로', '앙코르 박수'].forEach((n, i) => { b2[i] = n; });
    const r = E.simulateDwarf(E.prepareBoard(b2), full.dwarves[0].name, 0);
    check(r.events.some(e => e.type === 'use' && e.via === 'round' && (e.extra || []).some(x => x.label === '한 번 더')), '회전교차로로 다시 한 이용에 앙코르 박수가 걸린다');
    const b3 = Array(12).fill(null); ['수영장', '구름다리', '국숫집'].forEach((n, i) => { b3[i] = n; });
    check(E.prepareBoard(b3).kindsAt[0].join() === '운동,식당' && E.prepareBoard(b3).kindsAt[2].join() === '식당,운동', '구름다리: 양옆의 두 매장이 서로의 업종을 갖는다'); }
  // (6) 6.5의 판 200판: 끝까지 돈다
  let bad = 0;
  for (let i = 0; i < 200; i++) {
    const gg = createGame(full, { seed: 'r65-' + i, traits: true }), ss = gg.state, rng = makeRng('q' + i); gg.begin();
    for (let step = 0; step < 4000 && ss.phase !== 'over'; step++) {
      if (ss.phase === 'prep') { const empty = ss.board.map((x, t) => (x == null ? t : -1)).filter(t => t >= 0), c = ss.candidates.map((x, j) => (x ? j : -1)).filter(j => j >= 0);
        if (empty.length && c.length) gg.build(c[rng.int(c.length)], empty[rng.int(empty.length)]); else if (rng.int(2)) gg.demolish(rng.int(12));
        if (rng.int(3) === 0) gg.move(rng.int(12), rng.int(12));
        gg.startWave(); if (ss.choices.length < 3) bad++; }
      else if (ss.phase === 'pick') { ss.money += 1e5; const r = gg.send(rng.int(ss.choices.length)); if (!r.events.filter(e => e.type === 'use').every(e => e.pay === Math.floor((e.fee + e.add) * e.mult))) bad++; }
      else if (ss.judge.cleared) gg.continueRun(); else gg.proceed();
      if (ss.levels.some((l, t) => l && !gg.engine.isShop(ss.board[t])) || Object.keys(ss.timers).some(t => ss.board[t] == null)) bad++;
      if (ss.wave > 20) break;
    }
  }
  check(bad === 0, `6.5의 판 200판 가운데 어긋난 것 ${bad}`);
  console.log(`[6.5 실험판] 확인 ${checks - before}개`);
}

console.log(fail ? `\n실패 ${fail}건` : '\n모두 통과');
process.exit(fail ? 1 : 0);
