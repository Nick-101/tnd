// 욜로드워프 6.1 실험판의 봇. 받은 6.0의 봇(docs/demo6/yolodwarf6_bot.mjs)에 조합과 새 지원 건물을 읽는 곳만 붙였다. 구조만 잰다(재미는 재지 못한다).
// 쓰는 법: node docs/demo61/yolodwarf61_bot.mjs [판 수] [정책] [난이도] [조합 on|off] [특성 on|off]
//   조합 off는 6.0과 같은 판이다(받은 봇의 수와 같게 나온다).
//   이 봇은 지금 보드의 값만 본다. 판 내내 자라는 건물(재개발 조합, 전단지 인쇄소, 해장 연구소)이 앞으로 자랄 몫은 셈하지 못한다.
//   정책: plain(새로고침 안 함), scout(다 짓고 값싸면 엿보고 얼린다. 정비마다 2번까지)
//   난이도: normal, hard, expert, free(목표 없이 다섯 웨이브. 분포를 볼 때)
// 계산은 정확하고 앞은 못 보는 봇이다. 후보를 빈 칸마다 놓아 보고 가장 좋은 것을 짓고, 자리를 맞바꿔 본다.
import { readFileSync } from 'node:fs';
import { createGame, dataWithAdditions } from '../../js/game.js';

const data6 = JSON.parse(readFileSync(new URL('../../data/yolodwarf6_data.json', import.meta.url), 'utf8'));
const add = JSON.parse(readFileSync(new URL('../../data/yolodwarf61_additions.json', import.meta.url), 'utf8'));
const data = dataWithAdditions(data6, add);   // 건물을 찾을 때는 얹은 쪽을 본다. 판은 playGame이 고른 데이터로 만든다.
const isSupport = name => data.buildings.find(b => b.name === name).group === 'support';
const rarityOf = name => data.buildings.find(b => b.name === name).rarity;

// 보드의 값: 덱의 드워프를 모두 보내 본 수입에서 위쪽 절반의 평균(셋 가운데 하나를 고르니까).
// 웨이브 가운데쯤(마친 바퀴 4)의 값으로 본다. 그래야 자라는 지원의 값이 보인다.
function boardValue(game, board) {
  const prep = game.prep(board);
  const last = prep.dyn.lastSend !== 1;   // 마지막 드워프에게만 걸리는 ×는 세 번 가운데 한 번으로 친다
  const xs = data.dwarves.map(d => { const o = game.optsFor(d.name); const v = game.engine.simulateDwarf(prep, d.name, 4, { ...o, lastSend: false }).income;
    return last ? (2 * v + game.engine.simulateDwarf(prep, d.name, 4, { ...o, lastSend: true }).income) / 3 : v; }).sort((a, b) => b - a);
  const n = Math.ceil(xs.length / 2);
  return xs.slice(0, n).reduce((a, b) => a + b, 0) / n;
}

function arrange(game) {   // 자리 맞바꾸기로 값이 오르는 동안 되풀이
  const s = game.state; let best = boardValue(game, s.board), moved = true, guard = 0;
  while (moved && guard++ < 6) {
    moved = false;
    for (let i = 0; i < s.board.length; i++) for (let j = i + 1; j < s.board.length; j++) {
      if (s.board[i] == null && s.board[j] == null) continue;
      const b = s.board.slice(); [b[i], b[j]] = [b[j], b[i]];
      const v = boardValue(game, b);
      if (v > best * 1.0001) { game.move(s.board[i] != null ? i : j, s.board[i] != null ? j : i); best = v; moved = true; }
    }
  }
  return best;
}

function bestBuild(game) {   // (후보, 칸)의 가장 좋은 짝. 보드가 차 있으면 철거하고 짓는 것까지 본다
  const s = game.state; const base = boardValue(game, s.board); let best = null;
  const empties = s.board.map((b, i) => (b == null ? i : -1)).filter(i => i >= 0);
  s.candidates.forEach((c, slot) => {
    if (!c) return;
    if (isSupport(c.name) && s.board.includes(c.name)) return;
    const tiles = empties.length ? empties : s.board.map((_, i) => i);
    for (const t of tiles) {
      const b = s.board.slice(); b[t] = c.name;
      const v = boardValue(game, b);
      if (!best || v > best.v) best = { slot, tile: t, v, demolish: !empties.length };
    }
  });
  return best && best.v > base * (best.demolish ? 1.05 : 0.999) ? { ...best, base } : null;
}

function prepPhase(game, policy) {
  const s = game.state;
  const buildPair = () => {   // 두 채를 함께 놓아 본다(주는 건물과 읽는 건물의 짝을 본다)
    const empties = s.board.map((b, i) => (b == null ? i : -1)).filter(i => i >= 0);
    if (s.buildsLeft < 2 || empties.length < 2) return false;
    const cands = s.candidates.map((c, slot) => (c && !(isSupport(c.name) && s.board.includes(c.name)) ? { slot, name: c.name } : null)).filter(Boolean);
    const spots = empties.slice(0, 4);   // 빈 칸은 자리를 맞바꾸니 앞의 넷만 본다
    let best = null;
    for (let a = 0; a < cands.length; a++) for (let b = a + 1; b < cands.length; b++) {
      if (cands[a].name === cands[b].name && isSupport(cands[a].name)) continue;
      for (const ta of spots) for (const tb of spots) { if (ta === tb) continue;
        const bd = s.board.slice(); bd[ta] = cands[a].name; bd[tb] = cands[b].name;
        const v = boardValue(game, bd); if (!best || v > best.v) best = { a: cands[a].slot, b: cands[b].slot, ta, tb, v }; }
    }
    if (!best || best.v <= boardValue(game, s.board)) return false;
    game.build(best.a, best.ta); game.build(best.b, best.tb); arrange(game); return true;
  };
  const buildAll = () => {
    buildPair();
    while (s.buildsLeft > 0) {
      const b = bestBuild(game); if (!b) break;
      if (b.demolish) game.demolish(b.tile);
      if (!game.build(b.slot, b.tile)) break;
      arrange(game);
    }
  };
  buildAll();
  if (policy === 'scout') {
    for (let k = 0; k < 2; k++) {
      if (!game.canRefresh() || game.refreshCost() > s.money * 0.12) break;
      game.refresh();
      // 엿본 것 가운데 지금 보드를 가장 올리는 것과 드문 지원을 얼린다(셋까지)
      const base = boardValue(game, s.board);
      const gains = s.candidates.map((c, slot) => {
        if (!c || c.frozen) return null;
        if (isSupport(c.name) && s.board.includes(c.name)) return null;
        let g = 0; s.board.forEach((x, t) => { if (x != null) return; const b = s.board.slice(); b[t] = c.name; g = Math.max(g, boardValue(game, b) - base); });
        return { slot, g, rare: rarityOf(c.name) === 'rare' };
      }).filter(Boolean).sort((a, b) => b.g - a.g);
      let frozen = s.candidates.filter(c => c && c.frozen).length;
      for (const x of gains) { if (frozen >= 3) break; if (x.rare || x.g > base * 0.2) { game.toggleFreeze(x.slot); frozen++; } }
      buildAll();
    }
  }
  arrange(game);
}

export function playGame(seed, { policy = 'scout', difficulty = 'normal', traits = true, endless = true, combos = true } = {}) {
  const game = createGame(combos ? data : data6, { seed, difficulty: difficulty === 'free' ? 'normal' : difficulty, traits });
  const s = game.state; const free = difficulty === 'free';
  game.begin();
  const moneyAt = [], laps = [], picks = [], boards = [];
  while (s.phase !== 'over') {
    prepPhase(game, policy);
    game.startWave();
    while (s.phase === 'pick') {
      let bi = 0, bv = -1; const vs = s.choices.map((_, i) => game.preview(i).income); vs.forEach((v, i) => { if (v > bv) { bv = v; bi = i; } });
      picks.push({ same: vs.every(v => v === vs[0]), ratio: bv / (vs.reduce((x, y) => x + y, 0) / vs.length || 1) });
      const r = game.send(bi); laps.push(r.laps);
    }
    moneyAt.push(s.money); boards.push({ board: s.board.slice(), combos: game.prep().combos.map(c => ({ type: c.type, size: c.size, mult: c.mult })) });
    if (free) { if (s.wave >= game.cfg.waves - 1) break; s.judge.passed = true; s.judge.cleared = false; game.proceed(); continue; }
    if (s.judge.cleared && endless) game.continueRun(); else game.proceed();
    if (s.wave > 30) break;
  }
  return { seed, moneyAt, cleared: free ? null : s.cleared, reached: moneyAt.length, failedAt: s.outcome === 'fail' ? s.wave + 1 : null, laps, picks, board: s.board.slice(), boards, counters: { ...s.counters },
    rares: s.board.filter(b => b && rarityOf(b) === 'rare').length, supports: s.board.filter(b => b && isSupport(b)).length };
}

const q = (xs, p) => { const a = xs.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };

if (process.argv[1] && process.argv[1].endsWith('yolodwarf61_bot.mjs')) {
  const N = +(process.argv[2] || 100), policy = process.argv[3] || 'scout', difficulty = process.argv[4] || 'normal', combos = (process.argv[5] || 'on') !== 'off', traits = (process.argv[6] || 'on') !== 'off';
  const runs = []; for (let i = 0; i < N; i++) runs.push(playGame(`bot${i}`, { policy, difficulty, traits, combos }));
  console.log(`판 ${N} · 정책 ${policy} · 난이도 ${difficulty} · 조합 ${combos ? '켬' : '끔(6.0)'} · 특성 ${traits ? '켬' : '끔'}`);
  const fails = [1, 2, 3, 4, 5].map(w => runs.filter(r => r.failedAt === w).length);
  const cleared = runs.filter(r => r.cleared);
  console.log(`클리어 ${(cleared.length / N * 100).toFixed(0)}% · 웨이브마다 진 판 ${fails.join(', ')}`);
  const reach = cleared.map(r => r.reached);
  if (cleared.length) console.log(`이어 하기: 닿은 웨이브의 가운데 ${q(reach, 0.5)} · 90% ${q(reach, 0.9)} · 최고 ${Math.max(...reach)} · 여섯째를 넘긴 판 ${(cleared.filter(r => r.reached >= 7).length / cleared.length * 100).toFixed(0)}% · 일곱째 ${(cleared.filter(r => r.reached >= 8).length / cleared.length * 100).toFixed(0)}% · 아홉째 ${(cleared.filter(r => r.reached >= 10).length / cleared.length * 100).toFixed(0)}%`);
  const pk = runs.flatMap(r => r.picks); console.log(`드워프 고르기: 셋이 똑같은 때 ${(pk.filter(x => x.same).length / pk.length * 100).toFixed(0)}% · 골라 보낸 값 ÷ 셋의 평균 ${(pk.reduce((x, y) => x + y.ratio, 0) / pk.length).toFixed(2)}`);
  const lp = runs.flatMap(r => r.laps); console.log(`바퀴 평균 ${(lp.reduce((a, b) => a + b, 0) / lp.length).toFixed(2)}`);
  // 보드의 생김새: 웨이브 3, 5의 끝과 판의 끝
  const avg = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const shape = (label, bs) => {
    if (!bs.length) return;
    const shops = bs.map(b => b.board.filter(x => x && !isSupport(x)).length), sups = bs.map(b => b.board.filter(x => x && isSupport(x)).length);
    const inCombo = bs.map(b => b.combos.reduce((a, c) => a + c.size, 0));
    const kinds = {}; for (const b of bs) for (const c of b.combos) { const k = `${add.config.combos[c.type].name} ${c.size}`; kinds[k] = (kinds[k] || 0) + 1; }
    const main = {}; for (const b of bs) { const top = b.combos.slice().sort((x, y) => y.size * (y.mult - 1) - x.size * (x.mult - 1))[0]; const k = top ? add.config.combos[top.type].name : '조합 없음'; main[k] = (main[k] || 0) + 1; }
    console.log(`[${label}] 판 ${bs.length} · 매장 ${avg(shops).toFixed(1)}채 · 지원 ${avg(sups).toFixed(1)}채 · 빈 칸 ${(12 - avg(shops) - avg(sups)).toFixed(1)} · 조합에 든 매장 ${avg(inCombo).toFixed(1)}채`);
    console.log(`   지원 채수의 분포: ${[...new Set(sups)].sort((a, b) => a - b).map(n => `${n}채 ${(sups.filter(x => x === n).length / bs.length * 100).toFixed(0)}%`).join(' · ')}`);
    if (combos) console.log(`   보드의 주된 조합: ${Object.entries(main).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${(n / bs.length * 100).toFixed(0)}%`).join(' · ')}`);
    if (combos) console.log(`   조합(보드 하나에 평균): ${Object.entries(kinds).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, n]) => `${k} ${(n / bs.length).toFixed(2)}`).join(' · ')}`);
    const cnt = {}; for (const b of bs) for (const x of b.board) if (x && isSupport(x)) cnt[x] = (cnt[x] || 0) + 1;
    console.log(`   자주 선 지원: ${Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, n]) => `${k} ${(n / bs.length * 100).toFixed(0)}%`).join(' · ')}`);
    if (combos) console.log(`   새 지원: ${add.buildings.map(b => `${b.name} ${((cnt[b.name] || 0) / bs.length * 100).toFixed(0)}%`).join(' · ')}`);
  };
  shape('웨이브 3의 끝', runs.filter(r => r.boards[2]).map(r => r.boards[2]));
  shape('웨이브 5의 끝', runs.filter(r => r.boards[4]).map(r => r.boards[4]));
  shape('판의 끝', runs.map(r => r.boards[r.boards.length - 1]));
}
