// 욜로드워프 데모 6.0: 검증 사례를 만든다. node yolodwarf6_gen_cases.mjs → yolodwarf6_testcases.json
// 참고 엔진이 낸 값을 기대값으로 적는다. 만든 게임의 엔진이 같은 값을 내야 한다.
import { readFileSync, writeFileSync } from 'node:fs';
import { makeEngine, makeRng, createGame } from './reference_engine6.mjs';
const data = JSON.parse(readFileSync(new URL('../../data/yolodwarf6_data.json', import.meta.url), 'utf8'));
const E = makeEngine(data), rng = makeRng('cases6');
const shops = data.buildings.filter(b => b.group === 'shop').map(b => b.name), supports = data.buildings.filter(b => b.group === 'support').map(b => b.name);
const traits = [null, null, ...data.traits.map(t => t.id)];
const dwarfCases = [];
for (let n = 0; n < 400; n++) {   // 드워프 한 마리: 보드, 드워프, 마친 바퀴 수, 특성 → 수입, 바퀴 수, 바퀴마다의 수입
  const board = new Array(12).fill(null), used = new Set();
  const count = 2 + rng.int(10);
  for (let k = 0; k < count; k++) {
    const i = rng.int(12); if (board[i]) continue;
    if (rng.rand() < 0.4) { const s = supports[rng.int(supports.length)]; if (used.has(s)) continue; used.add(s); board[i] = s; } else board[i] = shops[rng.int(shops.length)];
  }
  const dwarf = data.dwarves[rng.int(30)].name, g = rng.int(9), trait = traits[rng.int(traits.length)];
  const r = E.simulateDwarf(E.prepareBoard(board), dwarf, g, { trait });
  dwarfCases.push({ board, dwarf, lapsDoneBefore: g, trait, income: r.income, laps: r.laps, incomePerLap: r.incomePerLap });
}
const gameCases = [];
for (let n = 0; n < 24; n++) {   // 한 판: 정해진 손(후보 0과 1을 앞의 빈 칸에, 가끔 철거와 새로고침, 첫 드워프를 보낸다)으로 끝까지
  const seed = `case${n}`, difficulty = ['normal', 'hard', 'expert'][n % 3], useTraits = n % 4 !== 3;
  const g = createGame(data, { seed, difficulty, traits: useTraits }), s = g.state; g.begin(); s.money += 3000 * (n % 5);   // 몇 판은 돈을 쥐여 주어 뒤쪽 웨이브까지 간다
  const waves = [];
  while (s.phase !== 'over' && s.wave < 9) {
    if (s.wave % 3 === 2 && s.board[0] != null) g.demolish(0);
    if (n % 2 === 0 && g.canRefresh() && g.refreshCost() * 4 < s.money) g.refresh();
    for (const slot of [0, 1]) { const t = s.board.indexOf(null); if (t >= 0) g.build(slot, t); }
    const cost = g.refreshCost(), cands = s.candidates.map(c => (c ? c.name : null));
    g.startWave(); const sent = [];
    while (s.phase === 'pick') { const name = s.choices[0]; const r = g.send(0); sent.push({ dwarf: name, trait: s.traits[name] || null, income: r.income, laps: r.laps }); }
    waves.push({ wave: s.wave, target: g.target(), refreshCostAfterPrep: cost, candidatesAfterBuild: cands, board: s.board.slice(), sent, money: s.money, passed: s.judge.passed, cleared: s.judge.cleared });
    if (s.judge.cleared) g.continueRun(); else g.proceed();
  }
  gameCases.push({ seed, difficulty, traits: useTraits, startBonus: 3000 * (n % 5), traitMap: s.traits, waves, outcome: s.outcome, cleared: s.cleared });
}
writeFileSync(new URL('../../data/yolodwarf6_testcases.json', import.meta.url), JSON.stringify({ note: '데모 6.0의 검증 사례. dwarfCases는 엔진의 simulateDwarf, gameCases는 진행(game)의 기대값이다.', dwarfCases, gameCases }));
console.log(`드워프 사례 ${dwarfCases.length}개, 한 판 사례 ${gameCases.length}개를 썼다. 특성이 붙은 드워프 사례 ${dwarfCases.filter(c => c.trait).length}개, 이어 하기에 들어간 판 ${gameCases.filter(c => c.waves.length > 5).length}개.`);
