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
    // 6.1: 조합. 이웃한 매장의 배열이 족보에 맞으면 그 매장들의 매출에 ×가 걸린다.
    const combos = [], comboOf = new Array(N).fill(-1);
    const C = cfg.combos;
    if (C) {
      const adds = {};
      for (const s of supports) if (s.e.type === 'comboMultAdd') adds[s.e.combo] = (adds[s.e.combo] || 0) + s.e.add * s.m;
      const isBridge = i => board[i] != null && !isShop(board[i]) && byName.get(board[i]).effect.type === 'comboBridge';
      const nextShop = i => (isShop(board[next(i)]) ? next(i) : isBridge(next(i)) && isShop(board[next(next(i))]) ? next(next(i)) : -1);
      const tableOf = (type, L) => { const t = C[type].mult, keys = Object.keys(t).map(Number); const k = Math.min(L, Math.max(...keys)); return t[k] == null ? null : t[k] + (adds[type] || 0); };
      const kindsOf = i => byName.get(board[i]).kinds;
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
    return { board, shops, supportMult: m, fee, mult, again, growFee, growMult, top, sources, targets, combos, comboOf, dyn };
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
    let satisfaction = options.startSat || 0, lapCost = cfg.lapCostStart;   // 6.3: 단골 쿠폰
    // 6.0: 특성. 바퀴를 시작할 때의 스택과 기본 바퀴 수를 바꾼다.
    const trait = options.trait ? traitById.get(options.trait) : null;
    const tStart = (trait && trait.effect.lapStart) || {};
    const baseLaps = (trait && trait.effect.baseLaps) || cfg.baseLaps;
    const startStacks = () => { gauge = (tStart.hunger || 0) - (tStart.fullness || 0); drunk = tStart.drunk || 0; hype = tStart.hype || 0; };
    let laps = 0, income = 0;
    const incomePerLap = [], events = [];
    const dyn = { sober: null, afterRefuse: 1, lastSend: 1, onLike: 0, onFever: 1, onDrunk: 1, onDislike: 1, lapFirst: 0, onAgain: 1, cleanLap: 1, ...(prep.dyn || {}) };   // 6.1, 6.4
    let pending = 1, sobered = 0;
    // 6.4: 걷는 도중에 걸리는 ×. likeX와 feverX는 이 드워프가 떠날 때까지, lapX는 이 바퀴 동안. firstOfLap은 이 바퀴에 아직 매장을 이용하지 않았다는 표시.
    let likeX = 1, feverX = 1, lapX = 1, lapLabel = '', firstOfLap = true, cleanNext = false, liked4 = 0;                    // 지나친 뒤의 ×(그 바퀴 동안), 이 드워프가 매장에서 만취를 푼 횟수

    function useOnce(tile, shopTile, lap, feeNow, multNow, countsSatisfaction, via) {
      const b = byName.get(board[shopTile]);
      const e = b.effect;
      const before = { gauge, drunk, hype, satisfaction };
      // 1. 받지 않는 조건
      if (b.refuses === 'drunk' && drunk >= cfg.drunkThreshold) { events.push({ type: 'refused', lap, tile, shopTile, building: b.name, reason: 'drunk', via, before }); pending *= dyn.afterRefuse; return false; }
      if (b.refuses === 'full' && -gauge >= cfg.fullThreshold) { events.push({ type: 'refused', lap, tile, shopTile, building: b.name, reason: 'full', via, before }); pending *= dyn.afterRefuse; return false; }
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
      const extra = [];   // 6.1: 드워프가 도는 동안 걸리는 ×
      if (pending !== 1) { extra.push({ label: '지나친 뒤', x: pending }); mult *= pending; pending = 1; }
      if (dyn.lastSend !== 1 && options.lastSend) { extra.push({ label: '마지막 드워프', x: dyn.lastSend }); mult *= dyn.lastSend; }
      const tasteNow = (() => { const l = b.kinds.some(k => dwarf.likes.includes(k)), d = b.kinds.includes(dwarf.dislikes); return l && !d ? 'like' : d && !l ? 'dislike' : l && d ? 'both' : 'none'; })();
      if (likeX !== 1) { extra.push({ label: `좋아하는 매장 ${liked4}번`, x: likeX }); mult *= likeX; }
      if (feverX !== 1) { extra.push({ label: '추가 바퀴', x: feverX }); mult *= feverX; }
      if (lapX !== 1) { extra.push({ label: lapLabel, x: lapX }); mult *= lapX; }
      if (firstOfLap && dyn.lapFirst && lap > 1) { const x = lap ** dyn.lapFirst; extra.push({ label: `${lap}번째 바퀴의 첫 매장`, x }); mult *= x; }
      if (via === 'again' && dyn.onAgain !== 1) { extra.push({ label: '한 번 더', x: dyn.onAgain }); mult *= dyn.onAgain; }
      if (tasteNow === 'dislike' && useDislike && dyn.onDislike !== 1) { extra.push({ label: '싫어하는 매장', x: dyn.onDislike }); mult *= dyn.onDislike; }
      firstOfLap = false;
      if (dyn.sober && sobered) { const x = (1 + dyn.sober.per * (dyn.sober.count + sobered)) / (1 + dyn.sober.per * dyn.sober.count); extra.push({ label: `${dyn.sober.name} +${sobered}`, x }); mult *= x; }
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
      // 6.4: 이 이용으로 일어난 일. 다음 이용부터 걸린다.
      if (tasteNow === 'like' && dyn.onLike) { liked4 += 1; likeX = 1 + dyn.onLike * liked4; }
      const drunkNow = before.drunk < cfg.drunkThreshold && drunk >= cfg.drunkThreshold;
      if (drunkNow && dyn.onDrunk !== 1) { lapX *= dyn.onDrunk; lapLabel = lapLabel ? `${lapLabel}, 만취` : '만취한 뒤'; }
      const soberNow = before.drunk >= cfg.drunkThreshold && drunk < cfg.drunkThreshold;   // 6.1: 매장에서 만취 상태가 풀렸다
      if (soberNow) sobered += 1;
      events.push({
        extra, soberNow, drunkNow,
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
      // 6.4: 바퀴를 시작할 때. 앞 바퀴를 스택 없이 마쳤으면 이 바퀴 동안 ×, 추가 바퀴면 떠날 때까지 ×
      lapX = 1; lapLabel = ''; firstOfLap = true;
      if (cleanNext && dyn.cleanLap !== 1) { lapX = dyn.cleanLap; lapLabel = '스택 없이 마친 뒤'; }
      if (laps >= baseLaps && dyn.onFever !== 1) feverX *= dyn.onFever;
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
      cleanNext = gauge === 0 && drunk === 0 && hype === 0;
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
    return { dwarf: dwarfName, trait: options.trait || null, sobered, longRun: dyn.longRun && laps >= dyn.longRun ? 1 : 0, income, laps, incomePerLap, events, lapsDoneBefore };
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
  for (const x of ev.extra || []) mults.push(`${fmtNum(x.x)}(${x.label})`);   // 6.1
  if (!mults.length) return terms.length ? `${sum} = ${ev.pay}` : `요금 ${ev.pay}`;
  const floored = ev.raw !== ev.pay ? ' (소수 버림)' : '';
  return `${terms.length ? `(${sum})` : sum} × ${mults.join(' × ')} = ${ev.pay}${floored}`;
}

// 눈금 숫자를 글자로. 양수면 허기짐, 음수면 포만감.
export const gaugeText = g => (g > 0 ? `허기 ${g}` : g < 0 ? `포만감 ${-g}` : '허기 0');
