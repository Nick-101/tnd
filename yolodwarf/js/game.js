// 한 판의 진행 (5.1, 5.9, 5.10, 5.11). DOM을 쓰지 않는다. 계산은 engine.js에 맡긴다.
// 단계(phase): intro → prep → pick → (send ×3) → judge → prep … → over
import { makeEngine } from './engine.js';
import { makeRng } from './rng.js';

export function createGame(data, { seed, dislike = true, difficulty, traits = true } = {}) {
  const cfg = data.config;
  const engine = makeEngine(data);
  const isSupport = name => !engine.isShop(name);
  // 후보와 드워프는 서로 다른 수열을 쓴다. 새로고침을 몇 번 눌렀든 같은 시드면 드워프 순서가 같다.
  const candRng = makeRng(`${seed}/candidates`);
  // 6.5: 드워프가 덱보다 많으면(시제품 1차의 90마리) 씨앗으로 이 판의 덱을 뽑는다.
  const pool = cfg.deckSize && data.dwarves.length > cfg.deckSize ? makeRng(`${seed}/deck`).shuffle(data.dwarves.map(d => d.name)).slice(0, cfg.deckSize) : data.dwarves.map(d => d.name);
  const trendRng = makeRng(`${seed}/trend`), trends = [];
  const trendAt = w => { if (!cfg.protoBase) return null; while (trends.length <= w) { const ks = data.kinds.map(k => k.name).filter(k => k !== trends[trends.length - 1]); trends.push(ks[trendRng.int(ks.length)]); } return trends[w]; };

  const s = {
    seed: String(seed),
    options: { dislike, traits },
    difficulty: difficulty || cfg.defaultDifficulty,   // 6.0: 난이도
    traits: {},                                 // 6.0: 드워프 이름 → 특성 id (이 판에서)
    roster: cfg.regulars ? pool.slice() : null,   // 6.3: 드워프 덱. 같은 이름이 여러 장일 수 있다
    sent: {}, purged: [], choiceCount: cfg.choicesPerSend,   // 6.3: 보낸 횟수(단골), 덱에서 빠진 드워프, 이번 웨이브에 보여 주는 수
    levels: new Array(cfg.boardSize).fill(0), timers: {}, lastSales: new Array(cfg.boardSize).fill(0), waveSales: new Array(cfg.boardSize).fill(0),   // 6.5: 칸마다의 ★, 남은 횟수(팝업 스토어, 공사 현장), 지난 웨이브와 이번 웨이브의 매출
    eventCount: 0, gx: 0, borrowed: 0, sends: cfg.sendsPerWave, lastEvents: [],   // 6.5: 이벤트 부스의 세기, 이 웨이브의 추가 바퀴 수, 빌린 돈, 이번 웨이브에 보내는 횟수, 방금 일어난 일(화면이 읽는다)
    counters: {},                               // 6.1: 판 내내 자라는 건물의 센 값 (건물 이름 → 횟수)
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
  const targetAt = w => { const t = cfg.difficulties[s.difficulty].targets; let v = t[Math.min(w, t.length - 1)]; for (let k = t.length; k <= w; k++) v = Math.round(v * cfg.endless.targetRatio); return v + s.borrowed; };
  const target = () => targetAt(s.wave);
  // 6.3: 보드에 있는 덱 건물. 옆의 발전소가 거는 배수 m을 함께 돌려준다(없으면 0).
  const deckBuilding = type => { if (!cfg.regulars) return 0; const i = s.board.findIndex(n => n != null && engine.building(n).effect.type === type); return i < 0 ? 0 : prep().supportMult[i]; };
  const effectOf = type => data.buildings.find(b => b.effect.type === type).effect;
  const startSatOf = name => { const m = s.sent[name] ? deckBuilding('regularStartSat') : 0; return m ? effectOf('regularStartSat').amount * m : 0; };
  const optsFor = name => ({ dislike: s.options.dislike, trait: s.traits[name] || null, lastSend: s.sendIndex === s.sends - 1, startSat: startSatOf(name), extraBefore: s.gx, eventCount: s.eventCount });
  // 6.1: 판 내내 자라는 건물. 보드에 있는 동안 일이 일어날 때마다 센다.
  const count = (on, n = 1) => { for (const name of s.board) if (name != null) { const e = engine.building(name).effect; if (e.type === 'runMult' && e.on === on) s.counters[name] = (s.counters[name] || 0) + n; } };
  if (traits && data.traits) {   // 특성마다 드워프 둘. 씨앗으로 정해진다
    const order = makeRng(`${seed}/traits`).shuffle(pool.slice()); let k = 0;
    for (const t of data.traits) for (let n = 0; n < cfg.traitsEach; n++) s.traits[order[k++]] = t.id;
  }
  const prep = (board = s.board) => engine.prepareBoard(board, { counters: s.counters, levels: s.levels, trend: trendAt(s.wave) });
  const tileOf = type => s.board.findIndex(n => n != null && engine.building(n).effect.type === type);   // 6.5
  const clearTile = i => { s.board[i] = null; s.levels[i] = 0; s.lastSales[i] = 0; delete s.timers[i]; };
  // 6.5: 웨이브가 끝나고 판정을 통과한 뒤. 순서: 매출 기록, 대기업 사옥, 팝업 스토어와 공사 현장
  function endWave() {
    const ev = []; s.lastSales = s.waveSales.slice();
    const hq = tileOf('merger'), n = s.board.length;
    if (hq >= 0) {
      const a = (hq - 1 + n) % n, b = (hq + 1) % n;
      if (a !== b && engine.isShop(s.board[a]) && engine.isShop(s.board[b])) {
        const lo = Math.min(a, b), hi = Math.max(a, b), sl = s.lastSales, lv = s.levels;
        const win = sl[lo] !== sl[hi] ? (sl[lo] > sl[hi] ? lo : hi) : lv[lo] !== lv[hi] ? (lv[lo] > lv[hi] ? lo : hi) : lo, lose = win === lo ? hi : lo;
        if (lv[win] < (cfg.maxStars || 3)) {   // 남는 쪽이 이미 ★★★이면 아무 일도 없다
          if (tileOf('demolitionIncome') >= 0) { s.money += sl[lose]; ev.push({ type: 'demolitionIncome', tile: lose, amount: sl[lose] }); }
          ev.push({ type: 'merger', demolished: lose, shop: s.board[lose], starTo: win, winner: s.board[win] });
          clearTile(lose); lv[win] += 1; count('demolish');
        }
      }
    }
    for (const i of Object.keys(s.timers).map(Number)) {
      s.timers[i] -= 1;
      if (s.timers[i] > 0) continue;
      const e = engine.building(s.board[i]).effect; delete s.timers[i];
      if (e.type === 'construction') { s.board[i] = data.buildings.find(b => b.hidden && b.effect.type === 'multAll').name; ev.push({ type: 'built', tile: i }); }
      else { const name = s.board[i]; clearTile(i); ev.push({ type: 'gone', tile: i, name }); }
    }
    s.lastEvents = ev;
  }

  // 5.9 후보 뽑기. 보드의 지원과 후보 칸에 떠 있는 지원은 풀에서 뺀다.
  function fillSlots(slots) {
    const taken = new Set(s.board.filter(n => n != null && isSupport(n)));
    s.candidates.forEach((c, i) => { if (c && !slots.includes(i) && isSupport(c.name)) taken.add(c.name); });
    const noSite = s.board.some(n => n != null && ['construction', 'multAll'].includes(engine.building(n).effect.type) && (engine.building(n).hidden || engine.building(n).effect.type === 'construction')) || (cfg.constructionLastWave != null && s.wave > cfg.constructionLastWave);
    for (const i of slots) {
      const pool = data.buildings.filter(b => !b.hidden && !(b.effect.type === 'construction' && noSite) && !(b.group === 'support' && taken.has(b.name)));
      let pick;
      if (cfg.drawShares) {   // 6.2: 갈래(매장, 일반·고급·희귀 지원)를 정해진 몫으로 먼저 고르고, 그 안에서는 고르게 뽑는다
        const kindOf = b => (b.group === 'shop' ? 'shop' : b.rarity);
        const kinds = Object.keys(cfg.drawShares).filter(k => pool.some(b => kindOf(b) === k));
        const k = candRng.weighted(kinds, x => cfg.drawShares[x]);
        pick = candRng.weighted(pool.filter(b => kindOf(b) === k), () => 1);
      } else pick = candRng.weighted(pool, b => b.weight);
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
    const bank = tileOf('interest');   // 6.5: 은행
    if (bank >= 0) { const amount = Math.floor(s.money / engine.building(s.board[bank]).effect.divisor); if (amount > 0) { s.money += amount; s.lastEvents.push({ type: 'interest', amount }); } }
    fillSlots(unfrozenSlots());   // 얼린 후보만 남는다 (README "정해야 할 것" 1)
  }

  const refreshCost = () => engine.refreshCost(s.wave, s.refreshCount);
  const canRefresh = () => s.phase === 'prep' && s.money >= refreshCost() && unfrozenSlots().length > 0;
  const canEditBoard = () => s.phase === 'prep' || s.phase === 'pick';

  function deal() {
    s.choices = s.deck.slice(s.sendIndex * s.choiceCount, (s.sendIndex + 1) * s.choiceCount);
  }

  const api = {
    state: s, data, engine, cfg, pool, trendAt,
    target, targetAt, prep, refreshCost, canRefresh, canEditBoard, optsFor,

    begin() { if (s.phase !== 'intro') return false; enterPrep(); return true; },

    build(slot, tile) {
      const c = s.candidates[slot];
      if (s.phase !== 'prep' || !c || s.buildsLeft <= 0 || s.board[tile] != null) return false;
      if (isSupport(c.name) && s.board.includes(c.name)) return false;   // 같은 지원은 한 채만 (5.3)
      s.board[tile] = c.name;
      s.candidates[slot] = null;
      s.buildsLeft -= 1;
      s.lastPurge = null; s.lastLoan = null;
      { const e = engine.building(c.name).effect;   // 6.5
        s.levels[tile] = 0; s.lastSales[tile] = 0;
        if (e.type === 'popup' || e.type === 'construction') s.timers[tile] = e.waves;
        if (e.type === 'loan') { const amount = target(); s.money += amount; s.borrowed += amount; s.lastLoan = amount; } }
      if (cfg.regulars && engine.building(c.name).effect.type === 'deckPurge') {   // 6.3: 회원제 간판. 보드의 어느 매장도 좋아하지 않는 드워프를 뺀다
        const kinds = new Set(s.board.filter(n => n != null && engine.isShop(n)).flatMap(n => engine.building(n).kinds));
        const out = [...new Set(s.roster)].filter(n => !engine.dwarf(n).likes.some(k => kinds.has(k)));
        const keep = new Set(s.roster.filter(n => !out.includes(n)));
        // 덱이 너무 얇아지지 않게: 서로 다른 드워프가 minDeck은 남는다
        while (keep.size < cfg.regulars.minDeck && out.length) keep.add(out.pop());
        s.roster = s.roster.filter(n => keep.has(n));
        s.purged.push(...out); s.lastPurge = out;
      }
      return true;
    },

    // 자리 바꾸기: 빈 칸으로 옮기거나 두 건물을 맞바꾼다.
    move(from, to) {
      if (!canEditBoard() || from === to || s.board[from] == null) return false;
      [s.board[from], s.board[to]] = [s.board[to], s.board[from]];
      for (const arr of [s.levels, s.lastSales, s.waveSales]) [arr[from], arr[to]] = [arr[to], arr[from]];   // 6.5: ★과 기록, 남은 횟수도 건물을 따라간다
      { const a = s.timers[from], b = s.timers[to]; delete s.timers[from]; delete s.timers[to]; if (a != null) s.timers[to] = a; if (b != null) s.timers[from] = b; }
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
      count('refresh');
      fillSlots(unfrozenSlots());
      return true;
    },

    startWave() {
      if (s.phase !== 'prep') return false;
      s.phase = 'pick';
      const rng = makeRng(`${s.seed}/dwarves/${s.wave}`);
      { const bus = tileOf('extraSend'); s.sends = cfg.sendsPerWave + (bus >= 0 ? engine.building(s.board[bus]).effect.amount : 0); }   // 6.5: 버스 터미널
      if (!cfg.regulars) s.deck = rng.shuffle(pool.slice());
      else {   // 6.3: 덱(같은 이름이 여러 장)을 섞어, 보낼 때마다 서로 다른 드워프를 보여 준다
        const pile = rng.shuffle(s.roster), p = prep();
        s.choiceCount = cfg.choicesPerSend + (deckBuilding('extraChoice') ? effectOf('extraChoice').amount * deckBuilding('extraChoice') : 0);
        const topKinds = deckBuilding('dealTopKind') && p.top != null ? engine.building(s.board[p.top]).kinds : null;
        s.deck = [];
        for (let k = 0; k < s.sends; k++) {
          const trio = [];
          const take = ok => { const i = pile.findIndex(n => !trio.includes(n) && ok(n)); if (i < 0) return false; trio.push(pile.splice(i, 1)[0]); return true; };
          if (topKinds) take(n => engine.dwarf(n).likes.some(x => topKinds.includes(x)));
          while (trio.length < s.choiceCount && take(() => true));
          while (trio.length < s.choiceCount && pile.length) trio.push(pile.shift());   // 덱이 아주 얇으면 같은 드워프가 겹쳐 나온다
          s.deck.push(...trio);
        }
      }
      s.sendIndex = 0; s.g = 0; s.gx = 0; s.waveSales = new Array(cfg.boardSize).fill(0); s.waveIncome = 0; s.waveSends = [];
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
      const info = { ...result, gxBefore: s.gx, eventBefore: s.eventCount, sends: s.sends, startSat: startSatOf(s.choices[choice]), prep: p, wave: s.wave, sendIndex: s.sendIndex, moneyBefore: s.money, waveIncomeBefore: s.waveIncome, bestBefore: s.bestSend ? s.bestSend.income : 0 };
      s.money += result.income + result.tip;   // 6.5: 팁은 자금에만 든다. 매출 기록에는 넣지 않는다
      s.g += result.laps; s.gx += result.extraLaps; s.eventCount = result.eventCount;
      result.sales.forEach((v, i) => { s.waveSales[i] += v; });
      if (result.sobered) count('sober', result.sobered);
      if (result.longRun) count('longRun');   // 6.4: 명예의 전당
      if (cfg.regulars) {   // 6.3: 보낸 드워프는 단골이 된다
        const name = result.dwarf, extra = deckBuilding('deckExtraCopy');
        const copies = cfg.regulars.copiesPerSend + (extra ? effectOf('deckExtraCopy').copies * extra : 0);
        s.sent[name] = (s.sent[name] || 0) + 1;
        for (let k = 0; k < copies; k++) s.roster.push(name);
        info.regular = { copies, inDeck: s.roster.filter(n => n === name).length };
        if (deckBuilding('traitOnSend') && !s.traits[name] && data.traits) {
          const t = makeRng(`${s.seed}/club/${s.wave}/${s.sendIndex}`).shuffle(data.traits)[0];
          s.traits[name] = t.id; info.gotTrait = t.id;
        }
      }
      s.waveIncome += result.income;
      s.waveSends.push({ dwarf: result.dwarf, income: result.income, laps: result.laps });
      if (!s.bestSend || result.income > s.bestSend.income) s.bestSend = { income: result.income, dwarf: result.dwarf, wave: s.wave };
      s.sendIndex += 1;
      if (s.sendIndex < s.sends && tileOf('returnDwarf') >= 0) {   // 6.5: 쿠폰 가판대. 방금 보낸 드워프가 다음 셋 가운데 다시 나온다
        const start = s.sendIndex * s.choiceCount;
        if (!s.deck.slice(start, start + s.choiceCount).includes(result.dwarf)) s.deck[start + s.choiceCount - 1] = result.dwarf;
      }
      if (s.sendIndex < s.sends) deal();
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
      if (s.judge.passed && !s.judge.cleared) { endWave(); s.wave += 1; enterPrep(); }
      else { s.outcome = s.cleared ? 'clear' : 'fail'; s.phase = 'over'; }   // 이어 하다 모자라도 클리어는 클리어다
      return true;
    },

    // 6.0: 다섯째를 넘은 판정에서 이어 한다. 여섯째 웨이브의 정비로 간다.
    continueRun() {
      if (s.phase !== 'judge' || !s.judge.cleared) return false;
      s.cleared = true; s.endless = true; endWave(); s.wave += 1; enterPrep();
      return true;
    },

    // 6.0: 철거. 정비 때만. 돈도 건설 횟수도 돌아오지 않는다. 철거한 지원 건물은 다시 후보에 나올 수 있다.
    demolish(tile) {
      if (s.phase !== 'prep' || s.board[tile] == null) return false;
      delete s.counters[s.board[tile]];   // 6.1: 자라던 건물을 철거하면 처음으로
      s.lastDemolitionIncome = 0;
      if (engine.isShop(s.board[tile]) && tileOf('demolitionIncome') >= 0) { s.lastDemolitionIncome = s.lastSales[tile]; s.money += s.lastSales[tile]; }   // 6.5: 철거 업체
      if (engine.building(s.board[tile]).effect.type === 'everyNth') s.eventCount = 0;
      clearTile(tile);
      count('demolish');
      return true;
    },
  };
  return api;
}

// 6.0: 설정의 "꽃밭의 새 효과"를 끈 판에 쓰는 데이터. 데이터의 oldTexts(1.0의 효과와 글)로 그 건물만 바꾼다.
export function dataWithOldTexts(data) {
  const old = data.oldTexts || {};
  return { ...data, buildings: data.buildings.map(b => (old[b.name] ? { ...b, ...old[b.name] } : b)) };
}

// 6.1: 6.0의 데이터에 실험판의 것(조합, 새 지원 건물)을 얹는다. 얹지 않으면 6.0 그대로다.
// 6.5: 뼈대와 이름이 겹치는 건물은 뼈대의 renames에 적힌 이름으로 바꿔 얹는다.
export function dataWithAdditions(data, add) {
  const taken = new Set(data.buildings.map(b => b.name)), renames = data.renames || {};
  const more = add.buildings.map(b => (taken.has(b.name) ? (renames[b.name] ? { ...b, name: renames[b.name], oldName: b.name } : null) : b)).filter(Boolean);
  return { ...data, version: add.version || data.version, config: { ...data.config, ...add.config, kindsCount: data.kinds.length }, buildings: [...data.buildings, ...more] };
}

// 6.5: 뼈대를 갈아 끼운다. 매장, 지원 건물, 드워프, 업종은 뼈대의 것. 진행 규칙(config)과 특성은 6.0의 것에 뼈대가 쓰는 값만 더한다.
export function dataWithBase(data, base) {
  return { ...data, version: base.version, kinds: base.kinds, buildings: base.buildings, dwarves: base.dwarves, renames: base.renames, oldTexts: {}, config: { ...data.config, ...base.config } };
}
