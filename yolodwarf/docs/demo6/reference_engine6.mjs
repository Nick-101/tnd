// 욜로드워프 데모 6.0 참고 엔진. 데모 1의 js/engine.js, js/rng.js, js/game.js에 6.0의 바뀐 곳만 넣었다("6.0:" 표시).
// 화면이 없다. node에서 그대로 돈다. 계산의 기준이다.
// ── js/engine.js
// 욜로드워프 계산 엔진. 제작 요청서 5.5~5.8절.
// 화면과 무관한 순수 계산이다. DOM도 무작위도 쓰지 않는다.
// prepareBoard(board)      → 지원 효과를 정리한 값 (5.5)
// simulateDwarf(prep, ...) → 드워프 한 마리의 수입과 "어느 칸에서 얼마를 왜 냈는지"의 기록 (5.7, 5.8)
// simulateWave(board, ...) → 보낸 순서대로, 마친 바퀴 수 g가 이어진다 (5.6)

function makeEngine(data) {
  const cfg = data.config;
  const N = cfg.boardSize;
  const byName = new Map(data.buildings.map(b => [b.name, b]));
  const dwarfByName = new Map(data.dwarves.map(d => [d.name, d]));
  const traitById = new Map((data.traits || []).map(t => [t.id, t]));   // 6.0: 특성
  const prev = i => (i - 1 + N) % N;
  const next = i => (i + 1) % N;
  const isShop = name => name != null && byName.get(name).group === 'shop';
  const hasKind = (name, kind) => byName.get(name).kinds.includes(kind);
  const isRepeater = name => name != null && byName.get(name).effect.type === 'repeatAdjacentSupports';

  // 5.5 지원 효과 정리하기. board는 길이 N의 배열(건물 이름 또는 null).
  function prepareBoard(board) {
    const shops = [];
    for (let i = 0; i < N; i++) if (isShop(board[i])) shops.push(i);
    // (1) 변전소 배수
    const m = new Array(N).fill(1);
    for (let i = 0; i < N; i++) {
      const name = board[i];
      if (name == null || isShop(name) || isRepeater(name)) continue;
      m[i] = 1 + [prev(i), next(i)].filter(j => isRepeater(board[j])).length;
    }
    const supports = [];
    for (let i = 0; i < N; i++) {
      const name = board[i];
      if (name != null && !isShop(name)) supports.push({ i, name, e: byName.get(name).effect, m: m[i] });
    }
    const adjacentShops = i => [prev(i), next(i)].filter(j => isShop(board[j]));
    const within2 = i => [...new Set([prev(prev(i)), prev(i), next(i), next(next(i))])].filter(j => isShop(board[j]));

    // 화면이 "무엇이 어디에 걸렸는지"를 보여 줄 수 있게 남기는 기록. 계산에는 쓰지 않는다.
    const sources = Array.from({ length: N }, () => []);   // 칸마다: 이 칸에 걸린 지원
    const targets = Array.from({ length: N }, () => []);   // 칸마다: 이 칸의 지원이 닿는 칸
    const note = (s, j, type, value) => { sources[j].push({ from: s.i, name: s.name, type, value, m: s.m }); targets[s.i].push(j); };

    // (2) 요금
    const fee = new Array(N).fill(0);
    for (const i of shops) fee[i] = byName.get(board[i]).fee;
    for (const s of supports) {
      const e = s.e;
      if (e.type === 'feeAdjacent') for (const j of adjacentShops(s.i)) { fee[j] += e.amount * s.m; note(s, j, 'fee', e.amount * s.m); }
      else if (e.type === 'feeAll') for (const j of shops) { fee[j] += e.amount * s.m; note(s, j, 'fee', e.amount * s.m); }
      else if (e.type === 'feeKindWithin2') { for (const j of within2(s.i)) if (hasKind(board[j], e.kind)) { fee[j] += e.amount * s.m; note(s, j, 'fee', e.amount * s.m); } }
      else if (e.type === 'feeBuildingAll') { for (const j of shops) if (board[j] === e.building) { fee[j] += e.amount * s.m; note(s, j, 'fee', e.amount * s.m); } }
      else if (e.type === 'feeKindAll') { for (const j of shops) if (hasKind(board[j], e.kind)) { fee[j] += e.amount * s.m; note(s, j, 'fee', e.amount * s.m); } }   // 6.0: 꽃밭
    }
    // (3) 요금이 가장 높은 건물. 같으면 칸 번호가 작은 쪽
    let top = null;
    for (const i of shops) if (top === null || fee[i] > fee[top]) top = i;
    // (4) 곱, (5) 한 번 더, (6) 성장
    const mult = new Array(N).fill(1);
    const again = new Array(N).fill(0);
    const growFee = new Array(N).fill(0);
    const growMult = new Array(N).fill(0);
    for (const s of supports) {
      const e = s.e;
      if (e.type === 'multAdjacent') for (const j of adjacentShops(s.i)) { mult[j] *= e.mult ** s.m; note(s, j, 'mult', e.mult ** s.m); }
      else if (e.type === 'multKindAll') { for (const j of shops) if (hasKind(board[j], e.kind)) { mult[j] *= e.mult ** s.m; note(s, j, 'mult', e.mult ** s.m); } }
      else if (e.type === 'multBuildingAll') { for (const j of shops) if (board[j] === e.building) { mult[j] *= e.mult ** s.m; note(s, j, 'mult', e.mult ** s.m); } }
      else if (e.type === 'multTop') { if (top !== null) { mult[top] *= e.mult ** s.m; note(s, top, 'mult', e.mult ** s.m); } }
      else if (e.type === 'againPrevious') { if (isShop(board[prev(s.i)])) { again[prev(s.i)] += s.m; note(s, prev(s.i), 'again', s.m); } }
      else if (e.type === 'againKindAdjacent') { for (const j of adjacentShops(s.i)) if (hasKind(board[j], e.kind)) { again[j] += s.m; note(s, j, 'again', s.m); } }
      else if (e.type === 'growFeeAll') for (const j of shops) { growFee[j] += e.amountPerLap * s.m; note(s, j, 'growFee', e.amountPerLap * s.m); }
      else if (e.type === 'growFeeAdjacent') for (const j of adjacentShops(s.i)) { growFee[j] += e.amountPerLap * s.m; note(s, j, 'growFee', e.amountPerLap * s.m); }
      else if (e.type === 'growMultAdjacent') for (const j of adjacentShops(s.i)) { growMult[j] += e.addPerLap * s.m; note(s, j, 'growMult', e.addPerLap * s.m); }
      else if (e.type === 'growMultTop') { if (top !== null) { growMult[top] += e.addPerLap * s.m; note(s, top, 'growMult', e.addPerLap * s.m); } }
      else if (e.type === 'useTopHere') { if (top !== null) note(s, top, 'branch', s.m); }
      else if (e.type === 'repeatAdjacentSupports') {
        for (const j of [prev(s.i), next(s.i)]) if (board[j] != null && !isShop(board[j]) && !isRepeater(board[j])) { sources[j].push({ from: s.i, name: s.name, type: 'repeat', value: 1, m: 1 }); targets[s.i].push(j); }
      }
    }
    return { board, shops, supportMult: m, fee, mult, again, growFee, growMult, top, sources, targets };
  }

  // 5.6 그 바퀴의 요금과 곱. g는 이 웨이브에서 마친 바퀴 수.
  const feeAt = (prep, i, g) => prep.fee[i] + prep.growFee[i] * g;
  const multAt = (prep, i, g) => prep.mult[i] * (1 + prep.growMult[i] * g);

  // 5.7, 5.8 드워프 한 마리. lapsDoneBefore는 이 웨이브에서 지금까지 마친 바퀴 수(5.6의 g).
  function simulateDwarf(prep, dwarfName, lapsDoneBefore = 0, options = {}) {
    const dwarf = dwarfByName.get(dwarfName);
    const useDislike = options.dislike !== false;
    const board = prep.board;
    let gauge = 0, drunk = 0, hype = 0;       // 눈금(양수 허기짐, 음수 포만감), 취함, 흥
    let satisfaction = 0, lapCost = cfg.lapCostStart;
    // 6.0: 특성. 바퀴를 시작할 때의 스택과 기본 바퀴 수를 바꾼다.
    const trait = options.trait ? traitById.get(options.trait) : null;
    const tStart = (trait && trait.effect.lapStart) || {};
    const baseLaps = (trait && trait.effect.baseLaps) || cfg.baseLaps;
    const startStacks = () => { gauge = (tStart.hunger || 0) - (tStart.fullness || 0); drunk = tStart.drunk || 0; hype = tStart.hype || 0; };
    let laps = 0, income = 0;
    const incomePerLap = [], events = [];

    function useOnce(tile, shopTile, lap, feeNow, multNow, countsSatisfaction, via) {
      const b = byName.get(board[shopTile]);
      const e = b.effect;
      const before = { gauge, drunk, hype, satisfaction };
      // 1. 받지 않는 조건
      if (b.refuses === 'drunk' && drunk >= cfg.drunkThreshold) { events.push({ type: 'refused', lap, tile, shopTile, building: b.name, reason: 'drunk', via, before }); return false; }
      if (b.refuses === 'full' && -gauge >= cfg.fullThreshold) { events.push({ type: 'refused', lap, tile, shopTile, building: b.name, reason: 'full', via, before }); return false; }
      // 2. 더하기 (이용 직전의 스택)
      const hunger = Math.max(0, gauge);
      let add = (e.feePerHunger ?? 0) * hunger + (e.feePerDrunk ?? 0) * drunk + (e.feePerHype ?? 0) * hype;
      if (e.consumeAllHypeFeePer) add += e.consumeAllHypeFeePer * hype;
      const terms = [];
      if (e.feePerHunger) terms.push({ stack: '허기', count: hunger, per: e.feePerHunger });
      if (e.feePerDrunk) terms.push({ stack: '취기', count: drunk, per: e.feePerDrunk });
      if (e.feePerHype) terms.push({ stack: '흥', count: hype, per: e.feePerHype });
      if (e.consumeAllHypeFeePer) terms.push({ stack: '흥', count: hype, per: e.consumeAllHypeFeePer });
      // 3. 낸 돈
      let mult = multNow;
      const arcade = e.doubleIfDrunkAtLeast != null && drunk >= e.doubleIfDrunkAtLeast;
      if (arcade) mult *= 2;
      const raw = (feeNow + add) * mult;
      const pay = Math.floor(raw);
      income += pay;
      // 4. 만족도
      let satChange = 0, taste = 'none';
      const liked = b.kinds.some(k => dwarf.likes.includes(k));
      const disliked = b.kinds.includes(dwarf.dislikes);
      if (liked && !disliked) taste = 'like';
      else if (disliked && !liked) taste = 'dislike';
      else if (liked && disliked) taste = 'both';
      if (countsSatisfaction) {
        if (taste === 'like') { satisfaction += cfg.likeSatisfaction; satChange = cfg.likeSatisfaction; }
        else if (taste === 'dislike' && useDislike) { const b4 = satisfaction; satisfaction = Math.max(0, satisfaction + cfg.dislikeSatisfaction); satChange = satisfaction - b4; }
      }
      // 5. 스택을 쓰거나 없앤다
      if (e.consumeAllHypeFeePer) hype = 0;
      if (e.clearDrunk) drunk = 0;
      if (e.clearAll) { gauge = 0; drunk = 0; hype = 0; }
      if (e.reduceDrunk) drunk = Math.max(0, drunk - e.reduceDrunk);
      // 6. 스택을 준다
      gauge += (e.giveHunger ?? 0) - (e.giveFullness ?? 0);
      drunk += e.giveDrunk ?? 0;
      hype += e.giveHype ?? 0;
      events.push({
        type: 'use', lap, tile, shopTile, building: b.name, via,
        fee: feeNow, terms, add, baseMult: multNow, mult, arcadeDoubled: arcade, raw, pay,
        taste, countsSatisfaction, satChange, before, after: { gauge, drunk, hype, satisfaction }, incomeSoFar: income,
      });
      return true;
    }

    while (true) {
      const g = lapsDoneBefore + laps;
      const lap = laps + 1;
      const before = income;
      startStacks();
      events.push({ type: 'lapStart', lap, g, extra: laps >= baseLaps, satisfaction, lapCost, stacks: { gauge, drunk, hype } });
      for (let i = 0; i < N; i++) {
        const name = board[i];
        if (name == null) continue;
        if (isShop(name)) {
          for (let k = 0; k < 1 + prep.again[i]; k++) if (!useOnce(i, i, lap, feeAt(prep, i, g), multAt(prep, i, g), true, k === 0 ? null : 'again')) break;
        } else if (byName.get(name).effect.type === 'useTopHere' && prep.top !== null) {
          for (let k = 0; k < prep.supportMult[i]; k++) if (!useOnce(i, prep.top, lap, feeAt(prep, prep.top, g), multAt(prep, prep.top, g), false, 'branch')) break;
        }
      }
      laps += 1;
      incomePerLap.push(income - before);
      const stacksBefore = { gauge, drunk, hype };
      gauge = 0; drunk = 0; hype = 0;      // 한 바퀴가 하루다
      const end = { type: 'lapEnd', lap, g: lapsDoneBefore + laps, lapIncome: income - before, incomeSoFar: income, stacksBefore, satisfactionBefore: satisfaction };
      if (laps < baseLaps) { events.push({ ...end, result: 'base', satisfaction, lapCost }); continue; }
      if (satisfaction >= lapCost) {
        satisfaction -= lapCost;
        const paid = lapCost;
        lapCost *= cfg.lapCostGrowth;
        events.push({ ...end, result: 'extra', paid, satisfaction, lapCost });
        continue;
      }
      events.push({ ...end, result: 'leave', needed: lapCost, satisfaction, lapCost });
      break;
    }
    return { dwarf: dwarfName, trait: options.trait || null, income, laps, incomePerLap, events, lapsDoneBefore };
  }

  // 5.6 웨이브: 보낸 순서대로, 마친 바퀴 수가 이어진다.
  function simulateWave(board, sendOrder, options = {}) {
    const prep = prepareBoard(board);
    let g = 0;
    const sends = sendOrder.map(name => { const r = simulateDwarf(prep, name, g, options); g += r.laps; return r; });
    return { sends, waveIncome: sends.reduce((a, s) => a + s.income, 0) };
  }

  // 5.9 새로고침 값. pressedThisPrep는 이 정비에서 이미 누른 횟수.
  // 6.0: 새로고침의 처음 값은 난이도와 상관없이 표에서 읽는다. 다섯째 웨이브 뒤로는 웨이브마다 두 배.
  const refreshBaseAt = w => (w < cfg.refreshBase.length ? cfg.refreshBase[w] : cfg.refreshBase[cfg.refreshBase.length - 1] * cfg.endless.refreshBaseGrowth ** (w - cfg.refreshBase.length + 1));
  const refreshCost = (waveIndex, pressedThisPrep) => refreshBaseAt(waveIndex) * cfg.refreshGrowth ** pressedThisPrep;

  return { prepareBoard, simulateDwarf, simulateWave, refreshCost, feeAt, multAt, isShop, building: n => byName.get(n), dwarf: n => dwarfByName.get(n), trait: id => traitById.get(id) };
}

// 숫자를 화면에 적는 법. 2.5, 6.25, 9.375처럼 필요한 자리까지만.
const fmtNum = x => (Number.isInteger(x) ? String(x) : String(Math.round(x * 1000) / 1000));

// 이용 기록 한 줄을 계산식 글자로. 예: "6 + 허기짐 3 × 8 = 30", "(12 + 0) × 2.5 × 2(만취) = 60"
function formulaText(ev) {
  const terms = ev.terms.filter(t => t.count > 0).map(t => `${t.stack} ${t.count} × ${t.per}`);
  const sum = [fmtNum(ev.fee), ...terms].join(' + ');
  const mults = [];
  if (ev.baseMult !== 1) mults.push(fmtNum(ev.baseMult));
  if (ev.arcadeDoubled) mults.push('2(만취 상태)');
  if (!mults.length) return terms.length ? `${sum} = ${ev.pay}` : `요금 ${ev.pay}`;
  const floored = ev.raw !== ev.pay ? ' (소수 버림)' : '';
  return `${terms.length ? `(${sum})` : sum} × ${mults.join(' × ')} = ${ev.pay}${floored}`;
}

// 눈금 숫자를 글자로. 양수면 허기짐, 음수면 포만감.
const gaugeText = g => (g > 0 ? `허기 ${g}` : g < 0 ? `포만감 ${-g}` : '허기 0');

// ── js/rng.js
// 시드로 다시 만들 수 있는 무작위. 같은 시드 글자 → 같은 수열.
function hash(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

function makeRng(seedText) {
  let a = hash(String(seedText));
  const rand = () => {                    // mulberry32
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    rand,
    int: n => Math.floor(rand() * n),
    shuffle(list) {
      const a2 = list.slice();
      for (let i = a2.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a2[i], a2[j]] = [a2[j], a2[i]]; }
      return a2;
    },
    weighted(items, weightOf) {
      const total = items.reduce((s, x) => s + weightOf(x), 0);
      let r = rand() * total;
      for (const x of items) { r -= weightOf(x); if (r < 0) return x; }
      return items[items.length - 1];
    },
  };
}

const randomSeed = () => Math.random().toString(36).slice(2, 8).toUpperCase();

// ── js/game.js
// 한 판의 진행 (5.1, 5.9, 5.10, 5.11). DOM을 쓰지 않는다. 계산은 engine.js에 맡긴다.
// 단계(phase): intro → prep → pick → (send ×3) → judge → prep … → over



function createGame(data, { seed, dislike = true, difficulty, traits = true } = {}) {
  const cfg = data.config;
  const engine = makeEngine(data);
  const isSupport = name => !engine.isShop(name);
  // 후보와 드워프는 서로 다른 수열을 쓴다. 새로고침을 몇 번 눌렀든 같은 시드면 드워프 순서가 같다.
  const candRng = makeRng(`${seed}/candidates`);

  const s = {
    seed: String(seed),
    options: { dislike, traits },
    difficulty: difficulty || cfg.defaultDifficulty,   // 6.0: 난이도
    traits: {},                                 // 6.0: 드워프 이름 → 특성 id (이 판에서)
    cleared: false, endless: false,             // 6.0: 다섯째를 넘었는가, 이어 하는 중인가
    phase: 'intro',
    wave: 0,                                   // 0부터. 화면에는 +1
    money: cfg.startMoney,
    board: new Array(cfg.boardSize).fill(null),
    candidates: new Array(cfg.candidates).fill(null),   // { name, frozen } 또는 null
    buildsLeft: 0,
    refreshCount: 0,
    deck: [], sendIndex: 0, choices: [],
    g: 0,                                      // 이 웨이브에서 마친 바퀴 수 (5.6)
    waveIncome: 0, waveSends: [],
    waveResults: [],                           // 웨이브마다 { wave, income, sends, moneyAfter, target, passed }
    bestSend: null,                            // 이번 판 최고 수입 { income, dwarf, wave }
    judge: null, outcome: null,                // outcome: 'clear' | 'fail'
  };

  // 6.0: 목표. 다섯째까지는 난이도의 표, 그 뒤는 웨이브마다 앞 목표의 두 배(cfg.endless.targetRatio).
  const targetAt = w => { const t = cfg.difficulties[s.difficulty].targets; let v = t[Math.min(w, t.length - 1)]; for (let k = t.length; k <= w; k++) v = Math.round(v * cfg.endless.targetRatio); return v; };
  const target = () => targetAt(s.wave);
  const optsFor = name => ({ dislike: s.options.dislike, trait: s.traits[name] || null });
  if (traits && data.traits) {   // 특성마다 드워프 둘. 씨앗으로 정해진다
    const order = makeRng(`${seed}/traits`).shuffle(data.dwarves.map(d => d.name)); let k = 0;
    for (const t of data.traits) for (let n = 0; n < cfg.traitsEach; n++) s.traits[order[k++]] = t.id;
  }
  const prep = () => engine.prepareBoard(s.board);

  // 5.9 후보 뽑기. 보드의 지원과 후보 칸에 떠 있는 지원은 풀에서 뺀다.
  function fillSlots(slots) {
    const taken = new Set(s.board.filter(n => n != null && isSupport(n)));
    s.candidates.forEach((c, i) => { if (c && !slots.includes(i) && isSupport(c.name)) taken.add(c.name); });
    for (const i of slots) {
      const pool = data.buildings.filter(b => !(b.group === 'support' && taken.has(b.name)));
      const pick = candRng.weighted(pool, b => b.weight);
      s.candidates[i] = { name: pick.name, frozen: false };
      if (pick.group === 'support') taken.add(pick.name);
    }
  }
  const unfrozenSlots = () => s.candidates.map((c, i) => (c && c.frozen ? -1 : i)).filter(i => i >= 0);

  function enterPrep() {
    s.phase = 'prep';
    s.buildsLeft = cfg.buildsPerPrep;
    s.refreshCount = 0;
    s.judge = null;
    fillSlots(unfrozenSlots());   // 얼린 후보만 남는다 (README "정해야 할 것" 1)
  }

  const refreshCost = () => engine.refreshCost(s.wave, s.refreshCount);
  const canRefresh = () => s.phase === 'prep' && s.money >= refreshCost() && unfrozenSlots().length > 0;
  const canEditBoard = () => s.phase === 'prep' || s.phase === 'pick';

  function deal() {
    s.choices = s.deck.slice(s.sendIndex * cfg.choicesPerSend, (s.sendIndex + 1) * cfg.choicesPerSend);
  }

  const api = {
    state: s, data, engine, cfg,
    target, targetAt, prep, refreshCost, canRefresh, canEditBoard, optsFor,

    begin() { if (s.phase !== 'intro') return false; enterPrep(); return true; },

    build(slot, tile) {
      const c = s.candidates[slot];
      if (s.phase !== 'prep' || !c || s.buildsLeft <= 0 || s.board[tile] != null) return false;
      if (isSupport(c.name) && s.board.includes(c.name)) return false;   // 같은 지원은 한 채만 (5.3)
      s.board[tile] = c.name;
      s.candidates[slot] = null;
      s.buildsLeft -= 1;
      return true;
    },

    // 자리 바꾸기: 빈 칸으로 옮기거나 두 건물을 맞바꾼다.
    move(from, to) {
      if (!canEditBoard() || from === to || s.board[from] == null) return false;
      [s.board[from], s.board[to]] = [s.board[to], s.board[from]];
      return true;
    },

    toggleFreeze(slot) {
      const c = s.candidates[slot];
      if (s.phase !== 'prep' || !c) return false;
      c.frozen = !c.frozen;
      return true;
    },

    refresh() {
      if (!canRefresh()) return false;
      s.money -= refreshCost();
      s.refreshCount += 1;
      fillSlots(unfrozenSlots());
      return true;
    },

    startWave() {
      if (s.phase !== 'prep') return false;
      s.phase = 'pick';
      s.deck = makeRng(`${s.seed}/dwarves/${s.wave}`).shuffle(data.dwarves.map(d => d.name));
      s.sendIndex = 0; s.g = 0; s.waveIncome = 0; s.waveSends = [];
      deal();
      return true;
    },

    // 시험용: 지금 보드에서 이 드워프를 보내면 얼마를 버는가.
    preview(choice) {
      const r = engine.simulateDwarf(prep(), s.choices[choice], s.g, optsFor(s.choices[choice]));
      return { income: r.income, laps: r.laps };
    },

    // 드워프를 보낸다. 결과(기록 포함)를 돌려주고 상태를 끝까지 진행한다. 화면은 기록을 재생만 한다.
    send(choice) {
      if (s.phase !== 'pick' || !s.choices[choice]) return null;
      const p = prep();
      const result = engine.simulateDwarf(p, s.choices[choice], s.g, optsFor(s.choices[choice]));
      const info = { ...result, prep: p, wave: s.wave, sendIndex: s.sendIndex, moneyBefore: s.money, waveIncomeBefore: s.waveIncome, bestBefore: s.bestSend ? s.bestSend.income : 0 };
      s.money += result.income;
      s.g += result.laps;
      s.waveIncome += result.income;
      s.waveSends.push({ dwarf: result.dwarf, income: result.income, laps: result.laps });
      if (!s.bestSend || result.income > s.bestSend.income) s.bestSend = { income: result.income, dwarf: result.dwarf, wave: s.wave };
      s.sendIndex += 1;
      if (s.sendIndex < cfg.sendsPerWave) deal();
      else {
        const passed = s.money >= target();
        s.judge = { passed, cleared: passed && s.wave === cfg.waves - 1, money: s.money, target: target() };   // cleared는 다섯째 웨이브를 넘은 그 순간에만 참
        s.waveResults.push({ wave: s.wave, income: s.waveIncome, sends: s.waveSends, moneyAfter: s.money, target: target(), passed });
        s.choices = [];
        s.phase = 'judge';
      }
      return info;
    },

    // 판정 뒤: 통과면 다음 정비, 다섯째를 통과했거나 모자라면 끝.
    proceed() {
      if (s.phase !== 'judge') return false;
      if (s.judge.cleared) s.cleared = true;
      if (s.judge.passed && !s.judge.cleared) { s.wave += 1; enterPrep(); }
      else { s.outcome = s.cleared ? 'clear' : 'fail'; s.phase = 'over'; }   // 이어 하다 모자라도 클리어는 클리어다
      return true;
    },

    // 6.0: 다섯째를 넘은 판정에서 이어 한다. 여섯째 웨이브의 정비로 간다.
    continueRun() {
      if (s.phase !== 'judge' || !s.judge.cleared) return false;
      s.cleared = true; s.endless = true; s.wave += 1; enterPrep();
      return true;
    },

    // 6.0: 철거. 정비 때만. 돈도 건설 횟수도 돌아오지 않는다. 철거한 지원 건물은 다시 후보에 나올 수 있다.
    demolish(tile) {
      if (s.phase !== 'prep' || s.board[tile] == null) return false;
      s.board[tile] = null;
      return true;
    },
  };
  return api;
}


export { makeEngine, makeRng, createGame, formulaText, fmtNum, gaugeText, randomSeed };
