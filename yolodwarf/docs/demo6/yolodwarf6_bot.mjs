// 욜로드워프 데모 6.0의 봇. 한 판을 끝까지 굴린다. 구조만 잰다(재미는 재지 못한다).
// 쓰는 법: node yolodwarf6_bot.mjs [판 수] [정책] [난이도] [특성 on|off]
//   정책: plain(새로고침 안 함), scout(다 짓고 값싸면 엿보고 얼린다. 정비마다 2번까지)
//   난이도: normal, hard, expert, free(목표 없이 다섯 웨이브. 분포를 볼 때)
// 계산은 정확하고 앞은 못 보는 봇이다. 후보를 빈 칸마다 놓아 보고 가장 좋은 것을 짓고, 자리를 맞바꿔 본다.
import { readFileSync } from 'node:fs';
import { createGame } from './reference_engine6.mjs';

const data = JSON.parse(readFileSync(new URL('../../data/yolodwarf6_data.json', import.meta.url), 'utf8'));
const isSupport = name => data.buildings.find(b => b.name === name).group === 'support';
const rarityOf = name => data.buildings.find(b => b.name === name).rarity;

// 보드의 값: 덱의 드워프를 모두 보내 본 수입에서 위쪽 절반의 평균(셋 가운데 하나를 고르니까).
// 웨이브 가운데쯤(마친 바퀴 4)의 값으로 본다. 그래야 자라는 지원의 값이 보인다.
function boardValue(game, board) {
  const prep = game.engine.prepareBoard(board);
  const xs = data.dwarves.map(d => game.engine.simulateDwarf(prep, d.name, 4, game.optsFor(d.name)).income).sort((a, b) => b - a);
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

export function playGame(seed, { policy = 'scout', difficulty = 'normal', traits = true, endless = true } = {}) {
  const game = createGame(data, { seed, difficulty: difficulty === 'free' ? 'normal' : difficulty, traits });
  const s = game.state; const free = difficulty === 'free';
  game.begin();
  const moneyAt = [], laps = [], picks = [];
  while (s.phase !== 'over') {
    prepPhase(game, policy);
    game.startWave();
    while (s.phase === 'pick') {
      let bi = 0, bv = -1; const vs = s.choices.map((_, i) => game.preview(i).income); vs.forEach((v, i) => { if (v > bv) { bv = v; bi = i; } });
      picks.push({ same: vs.every(v => v === vs[0]), ratio: bv / (vs.reduce((x, y) => x + y, 0) / vs.length || 1) });
      const r = game.send(bi); laps.push(r.laps);
    }
    moneyAt.push(s.money);
    if (free) { if (s.wave >= game.cfg.waves - 1) break; s.judge.passed = true; s.judge.cleared = false; game.proceed(); continue; }
    if (s.judge.cleared && endless) game.continueRun(); else game.proceed();
    if (s.wave > 30) break;
  }
  return { seed, moneyAt, cleared: free ? null : s.cleared, reached: moneyAt.length, failedAt: s.outcome === 'fail' ? s.wave + 1 : null, laps, picks, board: s.board.slice(),
    rares: s.board.filter(b => b && rarityOf(b) === 'rare').length, supports: s.board.filter(b => b && isSupport(b)).length };
}

const q = (xs, p) => { const a = xs.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };

if (process.argv[1] && process.argv[1].endsWith('yolodwarf6_bot.mjs')) {
  const N = +(process.argv[2] || 100), policy = process.argv[3] || 'scout', difficulty = process.argv[4] || 'normal', traits = (process.argv[5] || 'on') !== 'off';
  const runs = []; for (let i = 0; i < N; i++) runs.push(playGame(`bot${i}`, { policy, difficulty, traits }));
  console.log(`판 ${N} · 정책 ${policy} · 난이도 ${difficulty} · 특성 ${traits ? '켬' : '끔'}`);
  if (difficulty === 'free') {
    for (let w = 0; w < 5; w++) { const xs = runs.map(r => r.moneyAt[w]); console.log(`웨이브 ${w + 1} 끝의 돈: 10% ${q(xs, 0.1)} · 25% ${q(xs, 0.25)} · 가운데 ${q(xs, 0.5)} · 75% ${q(xs, 0.75)} · 90% ${q(xs, 0.9)} · 95% ${q(xs, 0.95)} · 최고 ${Math.max(...xs)}`); }
  } else {
    const fails = [1, 2, 3, 4, 5].map(w => runs.filter(r => r.failedAt === w).length);
    const cleared = runs.filter(r => r.cleared);
    console.log(`클리어 ${(cleared.length / N * 100).toFixed(0)}% · 웨이브마다 진 판 ${fails.join(', ')}`);
    const reach = cleared.map(r => r.reached);
    if (cleared.length) console.log(`이어 하기: 닿은 웨이브의 가운데 ${q(reach, 0.5)} · 90% ${q(reach, 0.9)} · 최고 ${Math.max(...reach)} · 여섯째를 넘긴 판 ${(cleared.filter(r => r.reached >= 7).length / cleared.length * 100).toFixed(0)}% · 일곱째를 넘긴 판 ${(cleared.filter(r => r.reached >= 8).length / cleared.length * 100).toFixed(0)}%`);
    const end = runs.map(r => r.moneyAt[r.moneyAt.length - 1]);
    console.log(`끝 돈: 가운데 ${q(end, 0.5)} · 90% ${q(end, 0.9)} · 최고 ${Math.max(...end)}`);
  }
  const pk = runs.flatMap(r => r.picks); console.log(`드워프 고르기: 셋이 똑같은 때 ${(pk.filter(x => x.same).length / pk.length * 100).toFixed(0)}% · 골라 보낸 값 ÷ 셋의 평균 ${(pk.reduce((x, y) => x + y.ratio, 0) / pk.length).toFixed(2)}`);
  const lp = runs.flatMap(r => r.laps); console.log(`바퀴 평균 ${(lp.reduce((a, b) => a + b, 0) / lp.length).toFixed(2)} · 끝 보드의 드문 지원 ${(runs.reduce((a, r) => a + r.rares, 0) / N).toFixed(2)}채 · 지원 ${(runs.reduce((a, r) => a + r.supports, 0) / N).toFixed(1)}채`);
}
