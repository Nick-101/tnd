// 욜로드워프 계산 엔진. 제작 요청서 5.5~5.8절.
// 화면과 무관한 순수 계산이다. DOM도 무작위도 쓰지 않는다.
// prepareBoard(board)      → 지원 효과를 정리한 값 (5.5)
// simulateDwarf(prep, ...) → 드워프 한 마리의 수입과 "어느 칸에서 얼마를 왜 냈는지"의 기록 (5.7, 5.8)
// simulateWave(board, ...) → 보낸 순서대로, 마친 바퀴 수 g가 이어진다 (5.6)

export function makeEngine(data) {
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
  function prepareBoard(board, ctx = {}) {   // 6.1: ctx.counters는 판 내내 자라는 건물의 센 값(건물 이름 → 횟수)
    const counters = ctx.counters || {};
    const levels = ctx.levels || [], trend = ctx.trend || null;   // 6.5: 칸마다의 ★ 수, 이번 웨이브의 유행하는 업종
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
    // 6.5: 칸마다의 업종. 구름다리(shareKinds)의 양옆이 모두 매장이면 두 매장은 서로가 본래 가진 업종도 갖는다.
    const kindsAt = board.map(n => (isShop(n) ? [...byName.get(n).kinds] : null));
    for (const s of supports) if (s.e.type === 'shareKinds') {
      const a = prev(s.i), b = next(s.i);
      if (isShop(board[a]) && isShop(board[b]) && a !== b) {
        for (const k of byName.get(board[b]).kinds) if (!kindsAt[a].includes(k)) kindsAt[a].push(k);
        for (const k of byName.get(board[a]).kinds) if (!kindsAt[b].includes(k)) kindsAt[b].push(k);
      }
    }
    const hasKindAt = (j, kind) => kindsAt[j].includes(kind);
    const empties = board.filter(x => x == null).length;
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
      else if (e.type === 'feeKindWithin2') { for (const j of within2(s.i)) if (hasKindAt(j, e.kind)) { fee[j] += e.amount * s.m; note(s, j, 'fee', e.amount * s.m); } }
      else if (e.type === 'feeBuildingAll') { for (const j of shops) if (board[j] === e.building) { fee[j] += e.amount * s.m; note(s, j, 'fee', e.amount * s.m); } }
      else if (e.type === 'feePerEmpty') { if (empties) for (const j of shops) { fee[j] += e.amount * empties; note(s, j, 'fee', e.amount * empties); } }   // 6.5: 광장(시제품 1차)
      else if (e.type === 'smelter') for (const j of shops) { fee[j] += e.feeAll; note(s, j, 'fee', e.feeAll); }
      else if (e.type === 'feeKindAll') { for (const j of shops) if (hasKindAt(j, e.kind)) { fee[j] += e.amount * s.m; note(s, j, 'fee', e.amount * s.m); } }   // 6.0: 꽃밭
    }
    // (3) 요금이 가장 높은 건물. 같으면 칸 번호가 작은 쪽
    let top = null;
    for (const i of shops) if (top === null || fee[i] > fee[top]) top = i;
    // (4) 곱, (5) 한 번 더, (6) 성장
    const mult = new Array(N).fill(1);
    // 6.1: 조합. 이웃한 매장의 배열이 족보에 맞으면 그 매장들의 매출에 ×가 걸린다.
    const combos = [], comboOf = new Array(N).fill(-1);
    const C = cfg.combos;
    if (C) {
      const adds = {};
      for (const s of supports) if (s.e.type === 'comboMultAdd') adds[s.e.combo] = (adds[s.e.combo] || 0) + s.e.add * s.m;
      const isBridge = i => board[i] != null && !isShop(board[i]) && byName.get(board[i]).effect.type === 'comboBridge';
      const nextShop = i => (isShop(board[next(i)]) ? next(i) : isBridge(next(i)) && isShop(board[next(next(i))]) ? next(next(i)) : -1);
      const tableOf = (type, L) => { const t = C[type].mult, keys = Object.keys(t).map(Number); const k = Math.min(L, Math.max(...keys)); return t[k] == null ? null : t[k] + (adds[type] || 0); };
      const kindsOf = i => kindsAt[i];
      const distinct = (tiles, used = new Set(), k = 0) => k === tiles.length || kindsOf(tiles[k]).some(x => !used.has(x) && (used.add(x), distinct(tiles, used, k + 1) || (used.delete(x), false)));
      // 한 구간(span)이 될 수 있는 가장 센 조합
      const bestCombo = tiles => {
        const L = tiles.length; let best = null;
        const tryType = (type, kind) => { const m = tableOf(type, L); if (m != null && (!best || m > best.mult)) best = { type, mult: m, kind }; };
        if (L === 2 && board[tiles[0]] === board[tiles[1]] && C.twins) tryType('twins', null);
        const common = kindsOf(tiles[0]).filter(x => tiles.every(t => kindsOf(t).includes(x)));
        if (L >= 2 && common.length && C.street) tryType('street', common[0]);
        if (L >= 3 && L <= cfg.kindsCount && C.rainbow && distinct(tiles)) tryType('rainbow', null);
        return best;
      };
      // 한 줄(chain)을 가장 유리하게 나눈다. 값은 칸마다의 (× − 1)의 합.
      const split = chain => {
        const n = chain.length, val = new Array(n + 1).fill(0), pick = new Array(n).fill(null);
        for (let i = n - 1; i >= 0; i--) {
          val[i] = val[i + 1];
          for (let L = 2; i + L <= n; L++) {
            const c = bestCombo(chain.slice(i, i + L)); if (!c) continue;
            const v = L * (c.mult - 1) + val[i + L];
            if (v > val[i] + 1e-9) { val[i] = v; pick[i] = { ...c, size: L }; }
          }
        }
        const groups = [];
        for (let i = 0; i < n;) { if (pick[i]) { groups.push({ ...pick[i], tiles: chain.slice(i, i + pick[i].size) }); i += pick[i].size; } else i++; }
        return { value: val[0], groups };
      };
      const hasPrev = new Set(shops.map(nextShop).filter(j => j >= 0));
      const starts = shops.filter(i => !hasPrev.has(i));
      const chainFrom = i => { const c = [i]; for (let j = nextShop(i); j >= 0 && j !== i && c.length < shops.length; j = nextShop(j)) c.push(j); return c; };
      let groups = [];
      if (starts.length) for (const st of starts) groups.push(...split(chainFrom(st)).groups);
      else if (shops.length > 1) { let best = null; for (const st of shops) { const r = split(chainFrom(st)); if (!best || r.value > best.value + 1e-9) best = r; } groups = best.groups; }
      for (const gr of groups) {
        for (const j of gr.tiles) { comboOf[j] = combos.length; mult[j] *= gr.mult; }
        combos.push(gr);
      }
      for (const s of supports) if (s.e.type === 'comboMultAdd') combos.forEach(gr => { if (gr.type === s.e.combo) for (const j of gr.tiles) note(s, j, 'comboAdd', s.e.add * s.m); });
    }
    const dyn = { sober: null, afterRefuse: 1, lastSend: 1, onLike: 0, onFever: 1, onDrunk: 1, onDislike: 1, lapFirst: 0, onAgain: 1, cleanLap: 1 };   // 6.1, 6.4: 드워프가 도는 동안 걸리는 것
    const again = new Array(N).fill(0);
    const growFee = new Array(N).fill(0);
    const growMult = new Array(N).fill(0);
    // 6.5: 시제품 1차의 건물이 쓰는 것
    const growFeeX = new Array(N).fill(0), restMult = new Array(N).fill(1), giveBonus = new Array(N).fill(0), vip = new Array(N).fill(false);
    const walk = { roundabout: -1, roundTiles: 0, keepHype: false, tipDivisor: 0, eventTile: null, eventEvery: 0, eventMult: 1, likeAll: null };
    for (const s of supports) {
      const e = s.e;
      if (e.type === 'multDuplicates') { for (const j of shops) if (shops.filter(q => board[q] === board[j]).length >= 2) { mult[j] *= e.mult; note(s, j, 'mult', e.mult); } }
      else if (e.type === 'multAll') for (const j of shops) { mult[j] *= e.mult; note(s, j, 'mult', e.mult); }
      else if (e.type === 'growFeeAllExtra') for (const j of shops) { growFeeX[j] += e.amountPerExtraLap; note(s, j, 'growFee', e.amountPerExtraLap); }
      else if (e.type === 'restMultAdjacent') { for (const j of adjacentShops(s.i)) if (hasKindAt(j, '휴식')) { restMult[j] *= e.mult; note(s, j, 'rest', e.mult); } }
      else if (e.type === 'campus') for (const j of adjacentShops(s.i)) { mult[j] *= e.mult; giveBonus[j] += e.giveBonus; note(s, j, 'mult', e.mult); }
      else if (e.type === 'smelter') for (const j of adjacentShops(s.i)) { mult[j] *= e.multAdj; note(s, j, 'mult', e.multAdj); }
      else if (e.type === 'popup') for (const j of adjacentShops(s.i)) { mult[j] *= e.mult; note(s, j, 'mult', e.mult); }
      else if (e.type === 'vip') for (const j of adjacentShops(s.i)) { mult[j] *= e.mult; vip[j] = true; note(s, j, 'mult', e.mult); }
      else if (e.type === 'original') {   // 이전 칸의 매장. 그 매장의 업종을 가진 매장이 보드에 또 있으면 효과가 없다
        const j = prev(s.i);
        if (isShop(board[j])) { if (!shops.some(q => q !== j && kindsAt[q].some(k => kindsAt[j].includes(k)))) { mult[j] *= e.mult; note(s, j, 'mult', e.mult); } else targets[s.i].push(j); }
      } else if (e.type === 'streak') {   // 같은 업종을 가진 매장이 e.min칸 이상 이어진 구간. 한 매장에는 한 번만 건다
        const marked = new Set();
        for (const k of data.kinds.map(x => x.name)) {
          const has = j => isShop(board[j]) && kindsAt[j].includes(k);
          for (let j = 0; j < N; j++) if (has(j) && !has(prev(j))) { const run = []; for (let q = j; has(q) && run.length < N; q = next(q)) run.push(q); if (run.length >= e.min) run.forEach(q => marked.add(q)); }
        }
        for (const j of [...marked].sort((a, b) => a - b)) { mult[j] *= e.mult; note(s, j, 'mult', e.mult); }
      } else if (e.type === 'trend') { if (trend) for (const j of shops) if (kindsAt[j].includes(trend)) { mult[j] *= e.mult; note(s, j, 'mult', e.mult); } }
      else if (e.type === 'roundabout') { if (walk.roundabout < 0) { walk.roundabout = s.i; walk.roundTiles = e.tiles; for (let k = Math.max(0, s.i - e.tiles); k < s.i; k++) targets[s.i].push(k); } }
      else if (e.type === 'keepStack') walk.keepHype = true;
      else if (e.type === 'tip') walk.tipDivisor = e.divisor;
      else if (e.type === 'everyNth') { if (walk.eventEvery === 0) { walk.eventEvery = e.every; walk.eventMult = e.mult; if (isShop(board[prev(s.i)])) { walk.eventTile = prev(s.i); note(s, prev(s.i), 'cond', e.mult); } } }
      else if (e.type === 'likeMost') {   // 거리 표지판: 휴식을 뺀 업종 가운데 매장이 가장 많은 업종. 같으면 첫 매장이 입구에 가까운 쪽, 그것도 같으면 업종의 순서
        let bestCount = 0, bestFirst = N;
        for (const k of data.kinds.map(x => x.name)) {
          if (k === '휴식') continue;
          const tiles = shops.filter(j => kindsAt[j].includes(k)); if (!tiles.length) continue;
          if (tiles.length > bestCount || (tiles.length === bestCount && tiles[0] < bestFirst)) { walk.likeAll = k; bestCount = tiles.length; bestFirst = tiles[0]; }
        }
      }
    }
    for (const j of shops) if (levels[j]) mult[j] *= (cfg.starMult || 2) ** levels[j];   // ★ 하나마다 ×2
    for (const s of supports) {
      const e = s.e;
      if (e.type === 'multAdjacent') for (const j of adjacentShops(s.i)) { mult[j] *= e.mult ** s.m; note(s, j, 'mult', e.mult ** s.m); }
      else if (e.type === 'multKindAll') { for (const j of shops) if (hasKindAt(j, e.kind)) { mult[j] *= e.mult ** s.m; note(s, j, 'mult', e.mult ** s.m); } }
      else if (e.type === 'multBuildingAll') { for (const j of shops) if (board[j] === e.building) { mult[j] *= e.mult ** s.m; note(s, j, 'mult', e.mult ** s.m); } }
      else if (e.type === 'multTop') { if (top !== null) { mult[top] *= e.mult ** s.m; note(s, top, 'mult', e.mult ** s.m); } }
      else if (e.type === 'againPrevious') { if (isShop(board[prev(s.i)])) { again[prev(s.i)] += s.m; note(s, prev(s.i), 'again', s.m); } }
      else if (e.type === 'againKindAdjacent') { for (const j of adjacentShops(s.i)) if (hasKindAt(j, e.kind)) { again[j] += s.m; note(s, j, 'again', s.m); } }
      else if (e.type === 'growFeeAll') for (const j of shops) { growFee[j] += e.amountPerLap * s.m; note(s, j, 'growFee', e.amountPerLap * s.m); }
      else if (e.type === 'growFeeAdjacent') for (const j of adjacentShops(s.i)) { growFee[j] += e.amountPerLap * s.m; note(s, j, 'growFee', e.amountPerLap * s.m); }
      else if (e.type === 'growMultAdjacent') for (const j of adjacentShops(s.i)) { growMult[j] += e.addPerLap * s.m; note(s, j, 'growMult', e.addPerLap * s.m); }
      else if (e.type === 'growMultTop') { if (top !== null) { growMult[top] += e.addPerLap * s.m; note(s, top, 'growMult', e.addPerLap * s.m); } }
      else if (e.type === 'useTopHere') { if (top !== null) note(s, top, 'branch', s.m); }
      // 6.1: 새 지원 건물
      else if (e.type === 'multUncombined') { for (const j of shops) if (comboOf[j] < 0) { mult[j] *= e.mult ** s.m; note(s, j, 'mult', e.mult ** s.m); } }
      else if (e.type === 'multPerEmpty') { const f = 1 + e.per * s.m * board.filter(x => x == null).length; for (const j of shops) { mult[j] *= f; note(s, j, 'mult', f); } }
      else if (e.type === 'runMult') {
        const count = counters[s.name] || 0, f = 1 + e.per * s.m * count;
        for (const j of shops) { mult[j] *= f; note(s, j, 'mult', f); }
        if (e.on === 'sober') dyn.sober = { name: s.name, per: e.per * s.m, count };
        if (e.on === 'longRun') dyn.longRun = e.laps;
      }
      else if (e.type === 'multAfterRefuse') { dyn.afterRefuse *= e.mult ** s.m; for (const j of shops) note(s, j, 'cond', e.mult ** s.m); }
      else if (e.type === 'multLastSend') { dyn.lastSend *= e.mult ** s.m; for (const j of shops) note(s, j, 'cond', e.mult ** s.m); }
      // 6.2: 자리를 읽는 지원 건물
      else if (['multOpposite', 'multCorners', 'multLastShop', 'multAfter', 'multSameSide'].includes(e.type)) {
        const n = board.length;
        const hit = e.type === 'multOpposite' ? [(s.i + n / 2) % n]
          : e.type === 'multCorners' ? (cfg.corners || [])
          : e.type === 'multLastShop' ? shops.slice(-1)
          : e.type === 'multAfter' ? shops.filter(j => j > s.i)
          : [...new Set((cfg.sides || []).filter(side => side.includes(s.i)).flat())];
        for (const j of hit) if (j !== s.i && isShop(board[j])) { mult[j] *= e.mult ** s.m; note(s, j, 'mult', e.mult ** s.m); }
      }
      // 6.4: 걷는 도중의 일에 반응하는 지원 건물. 여기서는 세기만 모아 두고, 드워프가 돌 때 건다.
      else if (e.type === 'onLikeRunMult') { dyn.onLike += e.add * s.m; for (const j of shops) note(s, j, 'cond', null); }
      else if (e.type === 'lapFirstMult') { dyn.lapFirst += s.m; for (const j of shops) note(s, j, 'cond', null); }
      else if (['onFeverMult', 'onDrunkLapMult', 'onDislikeMult', 'onAgainMult', 'cleanLapMult'].includes(e.type)) {
        const key = { onFeverMult: 'onFever', onDrunkLapMult: 'onDrunk', onDislikeMult: 'onDislike', onAgainMult: 'onAgain', cleanLapMult: 'cleanLap' }[e.type];
        dyn[key] *= e.mult ** s.m; for (const j of shops) note(s, j, 'cond', e.mult ** s.m);
      }
      else if (e.type === 'comboBridge') { for (const j of [prev(s.i), next(s.i)]) if (isShop(board[j])) targets[s.i].push(j); }
      else if (e.type === 'repeatAdjacentSupports') {
        for (const j of [prev(s.i), next(s.i)]) if (board[j] != null && !isShop(board[j]) && !isRepeater(board[j])) { sources[j].push({ from: s.i, name: s.name, type: 'repeat', value: 1, m: 1 }); targets[s.i].push(j); }
      }
    }
    return { board, shops, supportMult: m, fee, mult, again, growFee, growMult, top, sources, targets, combos, comboOf, dyn, kindsAt, growFeeX, restMult, giveBonus, vip, walk, levels, trend };
  }

  // 5.6 그 바퀴의 요금과 곱. g는 이 웨이브에서 마친 바퀴 수.
  const feeAt = (prep, i, g) => prep.fee[i] + prep.growFee[i] * g;
  const multAt = (prep, i, g) => prep.mult[i] * (1 + prep.growMult[i] * g);

  // 5.7, 5.8 드워프 한 마리. lapsDoneBefore는 이 웨이브에서 지금까지 마친 바퀴 수(5.6의 g).
  function simulateDwarf(prep, dwarfName, lapsDoneBefore = 0, options = {}) {
    const dwarf = typeof dwarfName === 'string' ? dwarfByName.get(dwarfName) : dwarfName;   // 6.5: 검증 사례는 이름 없는 드워프를 넣는다
    const useDislike = options.dislike !== false;
    const board = prep.board;
    let gauge = 0, drunk = 0, hype = 0;       // 눈금(양수 허기짐, 음수 포만감), 취함, 흥
    let satisfaction = options.startSat || 0, lapCost = cfg.lapCostStart;   // 6.3: 단골 쿠폰
    // 6.0: 특성. 바퀴를 시작할 때의 스택과 기본 바퀴 수를 바꾼다.
    const trait = options.trait ? traitById.get(options.trait) : null;
    const tStart = (trait && trait.effect.lapStart) || {};
    const baseLaps = (trait && trait.effect.baseLaps) || cfg.baseLaps;
    const startStacks = () => { gauge = (tStart.hunger || 0) - (tStart.fullness || 0); drunk = tStart.drunk || 0; hype = tStart.hype || 0; };
    let laps = 0, income = 0;
    const incomePerLap = [], events = [];
    // 6.5: 시제품 1차의 건물이 쓰는 것. 피로, 구름다리가 건넨 업종, 거리 표지판, 이벤트 부스, 칸마다의 매출
    const W = prep.walk || { roundabout: -1 };
    const likes = W.likeAll && !dwarf.likes.includes(W.likeAll) ? [...dwarf.likes, W.likeAll] : dwarf.likes;
    const kindsOfTile = j => (prep.kindsAt ? prep.kindsAt[j] : byName.get(board[j]).kinds);
    const tasteOf = j => { const ks = kindsOfTile(j), l = ks.some(k => likes.includes(k)), d = ks.includes(dwarf.dislikes); return l && !d ? 'like' : d && !l ? 'dislike' : l && d ? 'both' : 'none'; };
    const fat = cfg.fatiguePerUse || 0;
    let tired = 0, eventCount = options.eventCount || 0, carryHype = 0;
    const sales = new Array(N).fill(0);
    const dyn = { sober: null, afterRefuse: 1, lastSend: 1, onLike: 0, onFever: 1, onDrunk: 1, onDislike: 1, lapFirst: 0, onAgain: 1, cleanLap: 1, ...(prep.dyn || {}) };   // 6.1, 6.4
    let pending = 1, sobered = 0;
    // 6.4: 걷는 도중에 걸리는 ×. likeX와 feverX는 이 드워프가 떠날 때까지, lapX는 이 바퀴 동안. firstOfLap은 이 바퀴에 아직 매장을 이용하지 않았다는 표시.
    let likeX = 1, feverX = 1, lapX = 1, lapLabel = '', firstOfLap = true, cleanNext = false, liked4 = 0;                    // 지나친 뒤의 ×(그 바퀴 동안), 이 드워프가 매장에서 만취를 푼 횟수

    function useOnce(tile, shopTile, lap, feeNow, multNow, countsSatisfaction, via, restOk = false) {
      const b = byName.get(board[shopTile]);
      const e = b.effect;
      const before = { gauge, drunk, hype, satisfaction, tired };
      // 1. 받지 않는 조건
      if (b.refuses === 'drunk' && drunk >= cfg.drunkThreshold) { events.push({ type: 'refused', lap, tile, shopTile, building: b.name, reason: 'drunk', via, before }); pending *= dyn.afterRefuse; return false; }
      if (b.refuses === 'full' && -gauge >= cfg.fullThreshold) { events.push({ type: 'refused', lap, tile, shopTile, building: b.name, reason: 'full', via, before }); pending *= dyn.afterRefuse; return false; }
      if (prep.vip && prep.vip[shopTile] && !kindsOfTile(shopTile).some(k => likes.includes(k))) { events.push({ type: 'refused', lap, tile, shopTile, building: b.name, reason: 'vip', via, before }); return false; }   // 6.5: VIP 라운지
      // 2. 더하기 (이용 직전의 스택)
      const hunger = Math.max(0, gauge), fullness = Math.max(0, -gauge);
      let add = (e.feePerFullness ?? 0) * fullness + (e.feePerHunger ?? 0) * hunger + (e.feePerDrunk ?? 0) * drunk + (e.feePerHype ?? 0) * hype;
      if (e.consumeAllHypeFeePer) add += e.consumeAllHypeFeePer * hype;
      const terms = [];
      if (e.feePerHunger) terms.push({ stack: '허기', count: hunger, per: e.feePerHunger });
      if (e.feePerFullness) terms.push({ stack: '포만감', count: fullness, per: e.feePerFullness });
      if (e.feePerDrunk) terms.push({ stack: '취기', count: drunk, per: e.feePerDrunk });
      if (e.feePerHype) terms.push({ stack: '흥', count: hype, per: e.feePerHype });
      if (e.consumeAllHypeFeePer) terms.push({ stack: '흥', count: hype, per: e.consumeAllHypeFeePer });
      // 3. 낸 돈
      let mult = multNow;
      const arcade = e.doubleIfDrunkAtLeast != null && drunk >= e.doubleIfDrunkAtLeast;
      if (arcade) mult *= 2;
      let thr = null;   // 6.5: 스택이 문턱을 넘으면 ×
      if (e.threshold) { const t = e.threshold, v = t.stack === 'hunger' ? hunger : t.stack === 'fullness' ? fullness : t.stack === 'drunk' ? drunk : hype;
        if (v >= t.at) { mult *= t.mult; thr = { x: t.mult, label: t.stack === 'hunger' ? `허기 ${t.at} 이상` : t.stack === 'fullness' ? '포만 상태' : t.stack === 'drunk' ? '만취 상태' : `흥 ${t.at} 이상` }; } }
      const extra = [];   // 6.1: 드워프가 도는 동안 걸리는 ×
      if (pending !== 1) { extra.push({ label: '지나친 뒤', x: pending }); mult *= pending; pending = 1; }
      if (dyn.lastSend !== 1 && options.lastSend) { extra.push({ label: '마지막 드워프', x: dyn.lastSend }); mult *= dyn.lastSend; }
      const tasteNow = tasteOf(shopTile);
      if (likeX !== 1) { extra.push({ label: `좋아하는 매장 ${liked4}번`, x: likeX }); mult *= likeX; }
      if (feverX !== 1) { extra.push({ label: '추가 바퀴', x: feverX }); mult *= feverX; }
      if (lapX !== 1) { extra.push({ label: lapLabel, x: lapX }); mult *= lapX; }
      if (firstOfLap && dyn.lapFirst && lap > 1) { const x = lap ** dyn.lapFirst; extra.push({ label: `${lap}번째 바퀴의 첫 매장`, x }); mult *= x; }
      if ((via === 'again' || via === 'round') && dyn.onAgain !== 1) { extra.push({ label: '한 번 더', x: dyn.onAgain }); mult *= dyn.onAgain; }
      if (tasteNow === 'dislike' && useDislike && dyn.onDislike !== 1) { extra.push({ label: '싫어하는 매장', x: dyn.onDislike }); mult *= dyn.onDislike; }
      firstOfLap = false;
      if (shopTile === W.eventTile) { eventCount += 1; if (eventCount % W.eventEvery === 0) { extra.push({ label: `이벤트 부스 ${W.eventEvery}번째`, x: W.eventMult }); mult *= W.eventMult; } }   // 6.5
      if (dyn.sober && sobered) { const x = (1 + dyn.sober.per * (dyn.sober.count + sobered)) / (1 + dyn.sober.per * dyn.sober.count); extra.push({ label: `${dyn.sober.name} +${sobered}`, x }); mult *= x; }
      const raw = (feeNow + add) * mult;
      const pay = Math.floor(raw);
      income += pay; sales[shopTile] += pay;
      // 6.5: 피로와 휴식. 휴식의 일은 매장이 본래 가진 업종으로만 본다. [휴식]은 피로를 주지 않고, 처음 이용할 때 피로를 만족도로 바꾼다.
      let rest = null;
      if (fat) {
        if (b.kinds.includes('휴식')) {
          if (restOk && e.rest) {
            const r = e.rest, gain0 = r.mode === 'threshold' ? (tired >= r.at ? r.gain : 0) : Math.floor(tired / r.per), gain = gain0 * (prep.restMult ? prep.restMult[shopTile] : 1);
            rest = { tired, gain }; if (r.mode === 'consumePer') tired = 0;
            satisfaction += gain;
          }
        } else tired += fat;
      }
      // 4. 만족도
      let satChange = 0;
      const taste = tasteNow;
      if (countsSatisfaction) {
        if (taste === 'like') { satisfaction += cfg.likeSatisfaction; satChange = cfg.likeSatisfaction; }
        else if (taste === 'dislike' && useDislike) { const b4 = satisfaction; satisfaction = cfg.noSatFloor ? satisfaction + cfg.dislikeSatisfaction : Math.max(0, satisfaction + cfg.dislikeSatisfaction); satChange = satisfaction - b4; }
      }
      // 5. 스택을 쓰거나 없앤다
      if (e.consumeAllHypeFeePer) hype = 0;
      if (e.clearDrunk) drunk = 0;
      if (e.clearAll) { gauge = 0; drunk = 0; hype = 0; }
      if (e.reduceDrunk) drunk = Math.max(0, drunk - e.reduceDrunk);
      // 6. 스택을 준다
      const bonus = prep.giveBonus ? prep.giveBonus[shopTile] : 0, plus = x => (x > 0 ? x + bonus : 0);   // 6.5: 대학교는 그 매장이 주는 스택마다 더 준다
      gauge += plus(e.giveHunger ?? 0) - plus(e.giveFullness ?? 0);
      drunk += plus(e.giveDrunk ?? 0);
      hype += plus(e.giveHype ?? 0);
      // 6.4: 이 이용으로 일어난 일. 다음 이용부터 걸린다.
      if (tasteNow === 'like' && dyn.onLike) { liked4 += 1; likeX = 1 + dyn.onLike * liked4; }
      const drunkNow = before.drunk < cfg.drunkThreshold && drunk >= cfg.drunkThreshold;
      if (drunkNow && dyn.onDrunk !== 1) { lapX *= dyn.onDrunk; lapLabel = lapLabel ? `${lapLabel}, 만취` : '만취한 뒤'; }
      const soberNow = before.drunk >= cfg.drunkThreshold && drunk < cfg.drunkThreshold;   // 6.1: 매장에서 만취 상태가 풀렸다
      if (soberNow) sobered += 1;
      events.push({
        extra, soberNow, drunkNow, thr, rest, eventCount: shopTile === W.eventTile ? eventCount : null,
        type: 'use', lap, tile, shopTile, building: b.name, via,
        fee: feeNow, terms, add, baseMult: multNow, mult, arcadeDoubled: arcade, raw, pay,
        taste, countsSatisfaction, satChange, before, after: { gauge, drunk, hype, satisfaction, tired }, incomeSoFar: income,
      });
      return true;
    }

    while (true) {
      const g = lapsDoneBefore + laps;
      const lap = laps + 1;
      const before = income;
      startStacks(); hype += carryHype; carryHype = 0; tired = 0;   // 6.5: 전광판이 있으면 흥이 남는다. 피로는 바퀴마다 0에서
      const gx = (options.extraBefore || 0) + Math.max(0, laps - baseLaps + 1);   // 6.5: 이 웨이브에서 들어선 추가 바퀴 수(시제품 1차의 신문사)
      // 6.4: 바퀴를 시작할 때. 앞 바퀴를 스택 없이 마쳤으면 이 바퀴 동안 ×, 추가 바퀴면 떠날 때까지 ×
      lapX = 1; lapLabel = ''; firstOfLap = true;
      if (cleanNext && dyn.cleanLap !== 1) { lapX = dyn.cleanLap; lapLabel = '스택 없이 마친 뒤'; }
      if (laps >= baseLaps && dyn.onFever !== 1) feverX *= dyn.onFever;
      events.push({ type: 'lapStart', lap, g, gx, extra: laps >= baseLaps, satisfaction, lapCost, stacks: { gauge, drunk, hype } });
      const feeNow = j => feeAt(prep, j, g) + (prep.growFeeX ? prep.growFeeX[j] * gx : 0);
      const visit = (i, round) => {   // 칸 하나를 지난다. round: 회전교차로로 다시 지나는 중
        const name = board[i];
        if (name == null) return;
        if (isShop(name)) {
          for (let k = 0; k < 1 + prep.again[i]; k++) if (!useOnce(i, i, lap, feeNow(i), multAt(prep, i, g), true, k === 0 ? (round ? 'round' : null) : 'again', k === 0)) break;
          return;
        }
        const e = byName.get(name).effect;
        if (e.type === 'useTopHere' && prep.top !== null) {
          for (let k = 0; k < prep.supportMult[i]; k++) if (!useOnce(i, prep.top, lap, feeNow(prep.top), multAt(prep, prep.top, g), false, 'branch')) break;
        } else if (e.type === 'pass') {   // 6.5: 산책로, 언덕길, 버스킹 존
          const before = { gauge, drunk, hype, satisfaction, tired };
          for (const k of e.consume || []) { if (k === 'fullness') { if (gauge < 0) gauge = 0; } else if (k === 'drunk') drunk = 0; else if (k === 'hype') hype = 0; }
          if (e.convert) { hype += drunk; drunk = 0; }
          if (e.give) { gauge += (e.give.hunger || 0) - (e.give.fullness || 0); drunk += e.give.drunk || 0; hype += e.give.hype || 0; if (fat) tired += e.give.fatigue || 0; }
          events.push({ type: 'pass', lap, tile: i, building: name, round, before, after: { gauge, drunk, hype, satisfaction, tired } });
        }
      };
      for (let i = 0; i < N; i++) {
        if (i === W.roundabout) {   // 6.5: 회전교차로. 이전 칸들을 한 번 더 지난다. 입구 앞으로는 넘어가지 않는다
          const from = Math.max(0, i - W.roundTiles);
          if (from < i) events.push({ type: 'roundabout', lap, tile: i, from });
          for (let k = from; k < i; k++) visit(k, true);
        } else visit(i, false);
      }
      laps += 1;
      incomePerLap.push(income - before);
      const stacksBefore = { gauge, drunk, hype };
      cleanNext = gauge === 0 && drunk === 0 && hype === 0;
      if (W.keepHype) carryHype = hype;
      gauge = 0; drunk = 0; hype = 0;      // 한 바퀴가 하루다
      pending = 1;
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
    // 6.5: 팁 상자. 떠날 때 남은 만족도 1당 매출의 10분의 1. 매출 기록에는 넣지 않는다
    const tip = W.tipDivisor && satisfaction > 0 ? Math.floor(income * satisfaction / W.tipDivisor) : 0;
    if (tip) events.push({ type: 'tip', amount: tip, satisfaction });
    return { tip, extraLaps: laps - baseLaps, eventCount, sales, dwarf: typeof dwarfName === 'string' ? dwarfName : null, trait: options.trait || null, sobered, longRun: dyn.longRun && laps >= dyn.longRun ? 1 : 0, income, laps, incomePerLap, events, lapsDoneBefore };
  }

  // 5.6 웨이브: 보낸 순서대로, 마친 바퀴 수가 이어진다.
  function simulateWave(board, sendOrder, options = {}) {
    const prep = prepareBoard(board, options);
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
export const fmtNum = x => (Number.isInteger(x) ? String(x) : String(Math.round(x * 1000) / 1000));

// 이용 기록 한 줄을 계산식 글자로. 예: "6 + 허기짐 3 × 8 = 30", "(12 + 0) × 2.5 × 2(만취) = 60"
export function formulaText(ev) {
  const terms = ev.terms.filter(t => t.count > 0).map(t => `${t.stack} ${t.count} × ${t.per}`);
  const sum = [fmtNum(ev.fee), ...terms].join(' + ');
  const mults = [];
  if (ev.baseMult !== 1) mults.push(fmtNum(ev.baseMult));
  if (ev.arcadeDoubled) mults.push('2(만취 상태)');
  if (ev.thr) mults.push(`${fmtNum(ev.thr.x)}(${ev.thr.label})`);   // 6.5
  for (const x of ev.extra || []) mults.push(`${fmtNum(x.x)}(${x.label})`);   // 6.1
  if (!mults.length) return terms.length ? `${sum} = ${ev.pay}` : `요금 ${ev.pay}`;
  const floored = ev.raw !== ev.pay ? ' (소수 버림)' : '';
  return `${terms.length ? `(${sum})` : sum} × ${mults.join(' × ')} = ${ev.pay}${floored}`;
}

// 눈금 숫자를 글자로. 양수면 허기짐, 음수면 포만감.
export const gaugeText = g => (g > 0 ? `허기 ${g}` : g < 0 ? `포만감 ${-g}` : '허기 0');
