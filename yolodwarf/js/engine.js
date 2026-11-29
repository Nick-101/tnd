// 욜로드워프 데모 4.0 계산 엔진. 규칙 문서(docs/demo4/욜로드워프_데모4_규칙.md)의 2~13절.
// 화면과 무관한 순수 계산이다. DOM도 난수도 쓰지 않는다. 숫자는 모두 데이터 파일에서 읽는다.
// 계산은 docs/demo4/reference_engine4.mjs와 같다(검증 사례로 맞춘다). 여기에는 화면이 쓸 기록(events)과 건물의 표(uid)를 더했다.
//
// 상태(st): { board: 건물 id(빈 칸은 null), stars: ★ 수, grow: 키운 배율(0.1 단위의 정수), fit: 단 설비 id의 배열,   ← 건물을 따라 움직인다
//   tiles: 특수 칸 id, kept: 터줏자리에 남은 배율, recycle, coupons, perks, wreckerUsed,
//   uid?: 건물마다의 표(있을 때만 건물을 따라 옮긴다), nextUid? }
const mod = (a, n) => ((a % n) + n) % n;

export function makeEngine(data, switches = {}) {
  const c = data.constants;
  const sw = { surcharge: c.shop.surchargePerExtraPack, ...c.switches, ...switches };
  const m = a => new Map((a || []).map(x => [x.id, x]));
  const shops = m(data.shops), supports = m(data.supports), fittings = m(data.fittings), guests = m(data.guests), traits = m(data.traits), perks = m(data.perks), tilesDef = m(data.tiles);
  const clone = st => ({ ...st, board: [...st.board], stars: [...st.stars], grow: [...st.grow], fit: st.fit.map(f => [...f]), tiles: [...st.tiles], kept: [...st.kept], perks: [...st.perks], ...(st.uid ? { uid: [...st.uid] } : {}) });
  function emptyState(n = c.tilesStart) {
    return { board: Array(n).fill(null), stars: Array(n).fill(0), grow: Array(n).fill(0), fit: Array.from({ length: n }, () => []), tiles: Array(n).fill(null), kept: Array(n).fill(0),
      recycle: 0, coupons: c.startCoupons, perks: [], wreckerUsed: false };
  }
  const hasPerk = (st, id) => st.perks.includes(id) && perks.has(id);
  const fx = id => (fittings.has(id) ? fittings.get(id).effect : {});     // 데이터에서 지운 설비는 아무 일도 하지 않는다
  const starCap = st => (hasPerk(st, 'far_bonus') ? perks.get('far_bonus').effect.starCap : c.stars.max);
  const fitCap = st => (hasPerk(st, 'sign_dereg') ? perks.get('sign_dereg').effect.fittingsPerBuilding : c.fittings.perBuilding);
  const growCapOf = fit => (sw.growCap ? c.growth.cap * (fit.includes('savings_book') ? fx('savings_book').growCapMult || 1 : 1) : Infinity);

  // 보드를 읽는다. 드워프를 보낼 때마다 다시 읽는다.
  function read(st) {
    const { board, stars, tiles, fit } = st; const N = board.length;
    const shopAt = board.map(b => (b && shops.get(b)) || null);
    const effAt = board.map(b => (b && supports.has(b) ? supports.get(b).effect : null));
    const typeAt = effAt.map(e => (e ? e.type : null));
    const shopTiles = []; for (let i = 0; i < N; i++) if (shopAt[i]) shopTiles.push(i);
    const prev = i => mod(i - 1, N), next = i => mod(i + 1, N);
    const hasFit = (j, id) => fit[j].includes(id) && fittings.has(id);

    // 이웃. 로터리의 건물은 모든 칸과 이웃하고, 모든 칸은 로터리의 건물과 이웃한다.
    // "양옆 1칸"은 도로 확장이 있으면 한 칸, 확성기를 달았으면 또 한 칸 넓어진다.
    const rotary = tiles.indexOf('rotary');
    const widenAll = hasPerk(st, 'road_widening') ? perks.get('road_widening').effect.widen : 0;
    const near = (i, which) => {
      if (i === rotary) return board.map((b, j) => j).filter(j => j !== i);
      let base = [];
      if (which === 'adj') { const w = 1 + widenAll + (hasFit(i, 'megaphone') ? fx('megaphone').widen : 0); for (let k = 1; k <= w; k++) base.push(mod(i - k, N), mod(i + k, N)); }
      else base = which === 'prev' ? [prev(i)] : [next(i)];
      if (rotary >= 0) base.push(rotary);
      return [...new Set(base)].filter(j => j !== i);
    };

    // 업종. 구름다리: 실제 양옆 칸이 모두 매장이면 두 매장은 서로의 업종도 갖는다 (본래 가진 업종만 건넨다). 로터리, 도로 확장과 상관없다.
    const kindsAt = board.map((b, i) => (shopAt[i] ? [...shopAt[i].kinds] : null));
    for (let i = 0; i < N; i++) if (typeAt[i] === 'shareKinds') {
      const a = prev(i), b = next(i);
      if (shopAt[a] && shopAt[b] && a !== b) {
        for (const k of shopAt[b].kinds) if (!kindsAt[a].includes(k)) kindsAt[a].push(k);
        for (const k of shopAt[a].kinds) if (!kindsAt[b].includes(k)) kindsAt[b].push(k);
      }
    }
    // ★. 금박 간판을 단 매장은 ★이 하나 더 있는 것으로 친다.
    const starsEff = j => stars[j] + (hasFit(j, 'gold_sign') ? fx('gold_sign').star : 0);
    // ★이 가장 많은 매장. ★이 하나 이상인 매장이 없으면 없다. 같으면 요금이 높은 쪽, 그것도 같으면 입구에서 먼저 나오는 칸
    let top = null;
    for (const j of shopTiles) { if (starsEff(j) < 1) continue; if (top === null || starsEff(j) > starsEff(top) || (starsEff(j) === starsEff(top) && shopAt[j].fee > shopAt[top].fee)) top = j; }

    // 지원 건물이 매장에 거는 것. 드워프와 상관없이 정해지는 것만 여기서 셈한다. why는 화면에 풀어 적을 때 쓴다.
    const mods = board.map(() => ({ feeAdd: 0, num: 1, den: 1, giveBonus: 0, vip: false, booth: null, night: 0, repeat: false, readAll: false, hall: 0, why: [] }));
    const empties = board.filter(b => b === null).length;
    const shopsNear = (i, which) => near(i, which).filter(j => shopAt[j]);
    const archHit = new Set();
    for (let i = 0; i < N; i++) {
      const e = effAt[i]; if (!e) continue; const by = board[i];
      const mul = (j, x) => { mods[j].num *= x; mods[j].why.push({ by, mult: x }); };
      const fee = (j, x) => { mods[j].feeAdd += x; if (x) mods[j].why.push({ by, fee: x }); };
      if (e.type === 'university') for (const j of shopsNear(i, 'adj')) { mods[j].den *= e.div; mods[j].giveBonus += e.giveBonus; mods[j].why.push({ by, div: e.div, give: e.giveBonus }); }
      else if (e.type === 'vip') for (const j of shopsNear(i, 'adj')) { mods[j].vip = true; mul(j, e.mult); }
      else if (e.type === 'original') { for (const j of shopsNear(i, 'prev')) if (!shopTiles.some(q => q !== j && kindsAt[q].some(k => kindsAt[j].includes(k)))) mul(j, e.mult); }
      else if (e.type === 'arch') {   // 같은 업종의 매장이 칸이 붙어서 3곳 이상 이어져 있으면. 고리의 끝과 처음도 붙어 있다
        for (const k of c.kinds) {
          const has = j => !!shopAt[j] && kindsAt[j].includes(k);
          if (board.every((b, j) => has(j))) { if (N >= e.run) for (let j = 0; j < N; j++) archHit.add(j); continue; }
          for (let s = 0; s < N; s++) if (has(s) && !has(prev(s))) { let len = 0; while (has(mod(s + len, N))) len++; if (len >= e.run) for (let q = 0; q < len; q++) archHit.add(mod(s + q, N)); }
        }
        for (const j of archHit) mul(j, e.mult);
      }
      else if (e.type === 'plaza') for (const j of shopTiles) fee(j, e.perEmpty * empties);
      else if (e.type === 'booth') for (const j of shopsNear(i, 'prev')) mods[j].booth = { every: e.every, mult: e.mult };
      else if (e.type === 'hall') { if (top !== null) mods[top].hall = e.mult; }
      else if (e.type === 'night') for (const j of shopsNear(i, 'next')) mods[j].night = e.mult;
      else if (e.type === 'vault') for (const j of shopsNear(i, 'adj')) fee(j, e.perCoupon * st.coupons);
      else if (e.type === 'showroom') { for (const j of shopsNear(i, 'adj')) if (fit[j].length > 0) mul(j, e.mult); }
      else if (e.type === 'recycle') for (const j of shopTiles) fee(j, Math.min(c.recycle.cap, st.recycle) * e.per);
      else if (e.type === 'repeat') for (const j of shopsNear(i, 'adj')) mods[j].repeat = true;
      else if (e.type === 'readAll') for (const j of shopsNear(i, 'next')) mods[j].readAll = true;
    }
    return { N, shopAt, typeAt, effAt, shopTiles, kindsAt, near, starsEff, top, mods, hasFit, archHit, prev, next, has: t => typeAt.includes(t) };
  }

  // 화면용: 이 드워프가 좋아하는 매장과 싫어하는 매장(가이드 투어를 지나기 전의 것)
  function tastes(st, info, dwarf) {
    const liked = st.board.map(() => false), disliked = st.board.map(() => false);
    for (const j of info.shopTiles) {
      const like = info.kindsAt[j].some(k => dwarf.likes.includes(k)), dis = dwarf.dislike != null && info.kindsAt[j].includes(dwarf.dislike);
      if (info.hasFit(j, 'neon_sign')) { liked[j] = true; continue; }
      liked[j] = like && !dis; disliked[j] = dis && !like;
    }
    return { liked, disliked };
  }

  // 드워프 한 마리를 보낸다. 상태를 바꾸지 않는다. 키운 배율은 결과의 grow로 돌려준다.
  // dwarf: { likes, dislike, trait } 또는 귀빈 { likes, dislike: null, quirk, baseLaps?, guest: true }
  // opt.events가 false면 기록을 남기지 않는다.
  function runDwarf(st, dwarf, opt = {}) {
    const info = read(st), N = info.N, tiles = st.tiles, hasFit = info.hasFit; const grow = [...st.grow];
    const trait = dwarf.trait && traits.has(dwarf.trait) ? traits.get(dwarf.trait).effect : {};
    const quirk = dwarf.quirk || null;
    const start = trait.lapStart || {};
    const baseLaps = (dwarf.baseLaps || trait.baseLaps || c.baseLaps) + (hasPerk(st, 'night_permit') ? perks.get('night_permit').effect.baseLaps : 0);
    const payMult = dwarf.guest ? c.guests.payMult : 1;
    const noStars = quirk === 'noStars';                       // 감사관: ★을 세지 않는다
    const top = noStars ? null : info.top;
    const starsOf = j => (noStars ? 0 : info.starsEff(j));
    const gainH = x => (quirk === 'noHunger' ? 0 : x), gainD = x => (quirk === 'noTipsy' ? 0 : x), gainY = x => (quirk === 'noHype' ? 0 : x);
    const fresh = () => ({ h: gainH(start.hunger || 0) - (start.fullness || 0), d: gainD(start.tipsy || 0), y: gainY(start.hype || 0), tired: 0 });   // h: 양수는 허기, 음수는 포만감
    const log = opt.events === false ? null : [];

    // 좋아하는 매장, 싫어하는 매장. 좋아하는 업종과 싫어하는 업종을 함께 가진 매장은 어느 쪽도 아니다. 네온 간판을 단 매장은 누구나 좋아한다.
    // 가이드 투어를 지난 뒤에는 그 바퀴 동안 싫어하는 업종이 없다.
    let guide = false;
    const likeK = j => info.kindsAt[j].some(k => dwarf.likes.includes(k));
    const disK = j => !guide && dwarf.dislike !== null && info.kindsAt[j].includes(dwarf.dislike);
    const liked = j => hasFit(j, 'neon_sign') || (likeK(j) && !disK(j));
    const disliked = j => !hasFit(j, 'neon_sign') && disK(j) && !likeK(j);

    let s = fresh(), sat = 0, cost = c.extraLapCost.first, laps = 0, total = 0, uses = 0, bestPay = 0;
    let step = 0, path = [], back = 0;   // 화면용: 이 바퀴에 걷는 칸의 차례
    const sales = st.board.map(() => 0), useCount = st.board.map(() => 0);
    const amount = name => (name === 'hunger' ? Math.max(s.h, 0) : name === 'fullness' ? Math.max(-s.h, 0) : name === 'tipsy' ? s.d : name === 'hype' ? s.y : s.tired);
    const FOUR = ['hunger', 'fullness', 'tipsy', 'hype'];
    const drop = name => { if (name === 'hunger') { if (s.h > 0) s.h = 0; } else if (name === 'fullness') { if (s.h < 0) s.h = 0; } else if (name === 'tipsy') s.d = 0; else if (name === 'hype') s.y = 0; };
    const isShop = j => !!info.shopAt[j];
    const snap = () => ({ h: s.h, d: s.d, y: s.y, tired: s.tired, sat });
    const fires = i => 1 + (tiles[i] === 'station_front' ? 1 : 0);   // 역 앞의 지원 건물은 한 번 더 일한다
    const addGrow = (j, amt, changes) => {
      const cap = growCapOf(st.fit[j]), was = grow[j];
      if (grow[j] < cap) grow[j] = Math.min(cap, grow[j] + amt);
      if (changes) changes.push({ tile: j, amount: grow[j] - was, now: grow[j], capped: grow[j] >= cap });
    };

    // 매장 이용 한 번. 지나치면 null. 매출을 셈한 뒤에 스택을 소모하고, 그 뒤에 스택을 준다.
    const use = (j, ev) => {
      const shop = info.shopAt[j], md = info.mods[j];
      const skip = why => { if (ev) ev.skip = why; return null; };
      if (md.night && laps < baseLaps) return skip('night');             // 야간 개장: 기본 바퀴에는 닫는다. 뒷문도 넘지 못한다
      if (tiles[j] !== 'back_door') {
        if (shop.skip === 'drunk' && s.d >= c.thresholds.drunk) return skip('drunk');
        if (shop.skip === 'full' && -s.h >= c.thresholds.full) return skip('full');
        if (quirk === 'skipUnliked' && !liked(j)) return skip('unliked');
        if (md.vip && !liked(j)) return skip('vip');
      }
      useCount[j] += 1;
      let add = 0; const eaten = [], terms = [];
      for (const r of shop.read) {
        let amt;
        if (md.readAll) { amt = FOUR.reduce((a, k) => a + amount(k), 0); if (r.consume) eaten.push(...FOUR); terms.push({ stack: 'all', count: amt, per: r.per }); }      // 종합 메뉴판
        else if (hasFit(j, 'fusion_menu')) { let best = r.stack; for (const k of FOUR) if (amount(k) > amount(best)) best = k; amt = amount(best); if (r.consume) eaten.push(best); terms.push({ stack: best, count: amt, per: r.per }); }
        else { amt = amount(r.stack); if (r.consume) eaten.push(r.stack); terms.push({ stack: r.stack, count: amt, per: r.per }); }
        add += r.per * amt;
      }
      const doubled = hasFit(j, 'double_portion') ? fx('double_portion').readMult : 1;
      add *= doubled;
      const lk = liked(j), parts = [];
      const part = (label, x) => { num *= x; parts.push({ label, x }); };
      let num = (10 + grow[j]) * Math.pow(c.stars.multPerStar, starsOf(j)) * md.num * payMult;
      for (const w of md.why) if (w.mult) parts.push({ by: w.by, x: w.mult });
      if (payMult !== 1) parts.push({ label: 'guest', x: payMult });
      if (shop.fanMult && lk) part('fan', shop.fanMult);
      if (lk && hasFit(j, 'regulars_book')) part('regulars_book', fx('regulars_book').likedMult);
      if (hasFit(j, 'famous')) part('famous', fx('famous').mult);
      if (hasFit(j, 'open_run') && FOUR.every(k => amount(k) === 0)) part('open_run', fx('open_run').emptyMult);
      if (md.booth && useCount[j] % md.booth.every === 0) part('booth', md.booth.mult);
      if (md.hall && j === top) part('hall', md.hall);
      if (md.night) part('night', md.night);
      const raw = (shop.fee + md.feeAdd + add) * num / (10 * md.den);
      const pay = Math.floor(raw);
      if (ev) Object.assign(ev, { fee: shop.fee, feeAdd: md.feeAdd, terms, doubled, add, base10: (10 + grow[j]) * Math.pow(c.stars.multPerStar, starsOf(j)), num, den: md.den, parts, raw, pay, useNo: useCount[j] });
      if (!hasFit(j, 'free_refill')) for (const k of eaten) drop(k);
      const bonus = md.giveBonus + (hasFit(j, 'jumbo') ? fx('jumbo').giveBonus : 0) + starsOf(j) * c.stars.giveBonusPerStar;
      const plus = x => (x > 0 ? x + bonus : 0), g = shop.give;
      s.h += gainH(plus(g.hunger)) - plus(g.fullness); s.d += gainD(plus(g.tipsy));
      s.y += gainY(plus(g.hype) + (hasFit(j, 'giveaway') ? fx('giveaway').giveHype : 0));
      return pay;
    };

    // 칸 하나를 지난다
    const visit = i => {
      const base = (shopTile, via) => (log ? { type: 'use', lap: laps + 1, step, tile: i, shopTile, via, before: snap() } : null);
      if (isShop(i)) {
        const shop = info.shopAt[i];
        const times = 1 + (tiles[i] === 'station_front' ? 1 : 0) + (info.mods[i].repeat && liked(i) ? 1 : 0);   // 역 앞, 단골 손님
        for (let u = 0; u < times; u++) {
          const ev = base(i, u > 0 ? 'again' : back ? 'roundabout' : null);
          const pay = use(i, ev);
          if (pay === null) { if (log) { ev.type = 'skip'; log.push(ev); } break; }
          total += pay; sales[i] += pay; uses += 1; if (pay > bestPay) bestPay = pay;
          let restGain = 0, restFrom = null, satChange = 0;
          if (shop.rest) {   // 휴식: 피로를 만족도로 바꾼다. 한 번 지나갈 때 한 번만 바꾼다
            if (u === 0) { restFrom = s.tired; restGain = Math.floor(s.tired / shop.rest.per) * shop.rest.gain; sat += restGain; if (shop.rest.mode === 'consumePer' && !hasFit(i, 'free_refill')) s.tired = 0; }
          } else if (liked(i)) s.tired += c.fatigue.perLikedUse;
          if (hasFit(i, 'famous')) s.tired += fx('famous').tired;
          if (liked(i)) { sat += c.satisfaction.like; satChange = c.satisfaction.like; } else if (disliked(i)) { sat += c.satisfaction.dislike; satChange = c.satisfaction.dislike; }
          if (log) { Object.assign(ev, { satChange, restGain, restFrom, after: snap(), total }); log.push(ev); }
        }
        return;
      }
      const e = info.effAt[i]; if (!e) return;
      if (e.type === 'guide') { if (log && !guide && dwarf.dislike != null) log.push({ type: 'guide', lap: laps + 1, step, tile: i }); guide = true; return; }
      for (let f = 0; f < fires(i); f++) {
        if (e.type === 'branch') {   // 2호점: ★이 가장 많은 매장을 이 칸에서 이용한다. 매출과 스택만 바뀐다
          if (top !== null) {
            const ev = base(top, 'branch');
            const pay = use(top, ev);
            if (pay !== null) { total += pay; sales[top] += pay; if (pay > bestPay) bestPay = pay; if (log) { Object.assign(ev, { satChange: 0, restGain: 0, restFrom: null, after: snap(), total }); log.push(ev); } }
            else if (log) { ev.type = 'skip'; log.push(ev); }
          }
        } else if (e.type === 'roundabout') {   // 회전교차로: 이전 칸들을 한 번 더 지난다. 입구 앞으로는 넘어가지 않는다
          const here = step;
          for (let k = Math.max(0, i - e.tiles); k < i; k++) { path.push({ tile: k, back: true }); step = path.length - 1; back++; visit(k); back--; }
          if (f + 1 < fires(i)) { path.push({ tile: i, back: true }); step = path.length - 1; } else step = here;
        } else if (e.type === 'pass') {   // 산책로, 버스킹 존
          const before = log ? snap() : null;
          for (const k of e.consume || []) drop(k);
          if (e.convert) { const v = amount(e.convert.from); drop(e.convert.from); s.y += gainY(v); }
          if (e.give) s.h += gainH(e.give.hunger || 0);
          if (log) log.push({ type: 'pass', lap: laps + 1, step, tile: i, before, after: snap() });
        } else if (e.type === 'grower') {   // 야시장, 단골 명부
          const n = e.cond === 'stacks3' ? [...FOUR, 'tired'].filter(k => amount(k) >= c.thresholds.nightMarket).length : 1;
          if (n === 0) continue;
          let targets = info.near(i, e.target).filter(isShop);
          if (e.cond === 'likesPrev') targets = targets.filter(liked);
          const changes = log ? [] : null;
          for (const j of targets) addGrow(j, e.amount * n, changes);
          if (log && targets.length) log.push({ type: 'grow', lap: laps + 1, step, tile: i, changes });
        }
      }
    };

    for (;;) {
      path = []; step = 0;
      if (log) log.push({ type: 'lapStart', lap: laps + 1, extra: laps >= baseLaps, extraNo: Math.max(0, laps - baseLaps + 1), stacks: snap(), sat, cost, baseLaps, path });
      for (let i = 0; i < N; i++) { path.push({ tile: i, back: false }); step = path.length - 1; visit(i); }
      laps += 1; guide = false;
      const end = log ? { type: 'lapEnd', lap: laps, total, stacksBefore: snap(), satBefore: sat } : null;
      const kept = s; s = fresh();
      if (info.has('keepStack')) s.y += kept.y;          // 전광판: 흥은 바퀴를 넘어 남는다
      let result = 'base';
      if (laps >= baseLaps) {
        if (sat >= cost && laps < c.maxLaps) { sat -= cost; if (end) end.paid = cost; cost *= c.extraLapCost.multiplier; result = 'extra'; }
        else { result = 'leave'; if (end) end.needed = cost; }
      }
      if (end) { Object.assign(end, { result, sat, cost, keptHype: info.has('keepStack') ? kept.y : 0 }); log.push(end); }
      if (result === 'leave') break;
    }
    return { sales: total, laps, extraLaps: laps - baseLaps, uses, satLeft: sat, salesByTile: sales, grow, top, bestPay, events: log, baseLaps, info };
  }

  // 웨이브 하나: 보낸 순서대로 드워프를 돌리고, 귀빈이 있으면 마지막에 돌린다. 키운 배율은 다음 드워프에게 이어진다. 검증 사례와 같은 꼴을 돌려준다.
  function runWave(st, dwarves, guestId = null) {
    const cur = clone(st); const salesByTile = st.board.map(() => 0); const perDwarf = [];
    const one = d => {
      const r = runDwarf(cur, d, { events: false }); cur.grow = r.grow; r.salesByTile.forEach((v, i) => { salesByTile[i] += v; });
      return { sales: r.sales, laps: r.laps, extraLaps: r.extraLaps, uses: r.uses, satLeft: r.satLeft, top: r.top };
    };
    for (const d of dwarves) perDwarf.push(one(d));
    const guest = guestId ? one({ ...guests.get(guestId), guest: true }) : null;
    return { perDwarf, guest, waveSales: perDwarf.reduce((a, r) => a + r.sales, 0) + (guest ? guest.sales : 0), salesByTile, growAfter: cur.grow, kindsByTile: read(st).kindsAt };
  }

  // 보드에 손대는 일들. 새 상태를 돌려준다. 할 수 없는 일이면 { illegal: 까닭 }을 돌려준다.
  // op: { type: 'build' | 'overlap' | 'replace', tile, id, transfer? } | { type: 'demolish', tile, transfer? } | { type: 'swap', a, b }
  //   | { type: 'insert', gap, from } (보드의 건물을 틈에 끼워 넣는다) | { type: 'insert', gap, id } (받은 카드를 틈에 끼워 넣는다)
  //   | { type: 'addTile', pos, special } (pos번 칸 자리에 새 칸을 끼워 넣는다. pos는 1부터 칸 수까지. special이 null이면 빈 부지)
  //   | { type: 'attach', tile, fitting, drop? } (설비를 단다. 자리가 차 있고 설비를 둘까지 다는 판이면 drop에 덮을 설비를 적는다)
  // transfer: { to, stars?, fitting? } (이전 등록소: 철거하는 매장의 ★과 설비를 to번 칸의 매장에 옮긴다)
  // 틈 gap은 (gap − 1)번 칸과 gap번 칸의 사이다. 0은 마지막 칸과 0번 칸의 사이다.
  function apply(st0, op) {
    const st = clone(st0), N = st.board.length; const isShop = id => shops.has(id), isSup = id => supports.has(id);
    const known = id => isShop(id) || isSup(id);
    const empty = i => st.board[i] === null;
    const put = (i, b) => { st.board[i] = b.id; st.stars[i] = b.stars; st.grow[i] = b.grow; st.fit[i] = b.fit; if (st.uid) st.uid[i] = b.uid || 0; };
    const take = i => { const b = { id: st.board[i], stars: st.stars[i], grow: st.grow[i], fit: st.fit[i], uid: st.uid ? st.uid[i] : 0 }; st.board[i] = null; st.stars[i] = 0; st.grow[i] = 0; st.fit[i] = []; if (st.uid) st.uid[i] = 0; return b; };
    const fresh = id => ({ id, stars: 0, grow: 0, fit: [], uid: st.uid ? st.nextUid++ : 0 });
    const trim = i => { const cap = growCapOf(st.fit[i]); if (st.grow[i] > cap) st.grow[i] = cap; };
    const bad = why => ({ illegal: why });
    const demolish = (i, transfer) => {
      const id = st.board[i], shop = isShop(id);
      if (transfer) {
        if (!st.board.includes('relocation_office')) return '이전 등록소가 없다';
        if (!shop || transfer.to === i || !isShop(st.board[transfer.to])) return '옮길 수 없다';
        if (transfer.stars) st.stars[transfer.to] = Math.min(starCap(st), st.stars[transfer.to] + st.stars[i]);
        if (transfer.fitting && st.fit[i].length) { st.fit[transfer.to] = [...st.fit[i]]; trim(transfer.to); }
      }
      demolishHooks(st, i);
      take(i); return null;
    };
    const dupSupport = id => isSup(id) && st.board.includes(id);
    if (op.type === 'build') {
      if (!known(op.id)) return bad('없는 건물'); if (!empty(op.tile)) return bad('빈 칸이 아니다'); if (dupSupport(op.id)) return bad('같은 지원 건물은 한 채');
      put(op.tile, fresh(op.id));
    } else if (op.type === 'overlap') {
      if (!isShop(op.id) || st.board[op.tile] !== op.id) return bad('같은 이름의 매장이 아니다'); if (st.stars[op.tile] >= starCap(st)) return bad('★이 가득 찼다');
      st.stars[op.tile] += 1;
    } else if (op.type === 'replace') {
      if (!known(op.id)) return bad('없는 건물'); if (empty(op.tile)) return bad('빈 칸이다'); if (st.board[op.tile] === op.id) return bad('같은 건물이다');
      const why = demolish(op.tile, op.transfer); if (why) return bad(why); if (dupSupport(op.id)) return bad('같은 지원 건물은 한 채');
      put(op.tile, fresh(op.id));
    } else if (op.type === 'demolish') {
      if (empty(op.tile)) return bad('빈 칸이다'); const why = demolish(op.tile, op.transfer); if (why) return bad(why);
    } else if (op.type === 'swap') {
      const a = take(op.a), b = take(op.b); put(op.a, b); put(op.b, a);
    } else if (op.type === 'insert') {
      if (op.id !== undefined) { if (!known(op.id)) return bad('없는 건물'); if (dupSupport(op.id)) return bad('같은 지원 건물은 한 채'); }
      else if (empty(op.from)) return bad('빈 칸이다');
      const b = op.id !== undefined ? null : take(op.from);   // 보드의 건물은 먼저 들어 올린다. 그 칸은 빈 칸이 된다
      let dL = -1, dR = -1;
      for (let k = 0; k < N && dR < 0; k++) if (empty(mod(op.gap + k, N))) dR = k;          // 가는 방향으로 가장 가까운 빈 칸
      for (let k = 0; k < N && dL < 0; k++) if (empty(mod(op.gap - 1 - k, N))) dL = k;      // 오는 방향으로 가장 가까운 빈 칸
      if (dR < 0) return bad('빈 칸이 없다');
      const b2 = b || fresh(op.id);
      if (dR <= dL) {   // 틈의 뒤쪽 건물들이 가는 방향으로 한 칸씩 밀린다. 거리가 같으면 이쪽이다
        for (let k = dR; k >= 1; k--) put(mod(op.gap + k, N), take(mod(op.gap + k - 1, N)));
        put(mod(op.gap, N), b2);
      } else {          // 틈의 앞쪽 건물들이 오는 방향으로 한 칸씩 밀린다
        for (let k = dL; k >= 1; k--) put(mod(op.gap - 1 - k, N), take(mod(op.gap - k, N)));
        put(mod(op.gap - 1, N), b2);
      }
    } else if (op.type === 'addTile') {
      const special = op.special === 'empty_lot' ? null : (op.special || null);
      if (op.pos < 1 || op.pos > N) return bad('끼워 넣을 수 없는 자리');
      if (special && (!tilesDef.has(special) || st.tiles.includes(special))) return bad('같은 특수 칸은 한 판에 한 번');
      st.board.splice(op.pos, 0, null); st.stars.splice(op.pos, 0, 0); st.grow.splice(op.pos, 0, 0); st.fit.splice(op.pos, 0, []); st.tiles.splice(op.pos, 0, special); st.kept.splice(op.pos, 0, 0);
      if (st.uid) st.uid.splice(op.pos, 0, 0);
    } else if (op.type === 'attach') {
      const f = fittings.get(op.fitting); if (!f) return bad('없는 설비'); if (empty(op.tile)) return bad('빈 칸이다');
      const id = st.board[op.tile];
      if (f.on === 'shop' ? !isShop(id) : !(isSup(id) && supports.get(id).megaphone)) return bad('달 수 없는 건물');
      if (st.fit[op.tile].includes(op.fitting)) return bad('같은 설비가 이미 있다');
      const cap = fitCap(st);
      if (st.fit[op.tile].length < cap) st.fit[op.tile].push(op.fitting);
      else if (cap === 1) st.fit[op.tile] = [op.fitting];
      else { const k = st.fit[op.tile].indexOf(op.drop); if (k < 0) return bad('덮을 설비를 골라야 한다'); st.fit[op.tile][k] = op.fitting; }
      trim(op.tile);
    } else return bad('모르는 일');
    // 터줏자리에 남은 배율은 그 칸에 놓인 매장이 가져간다. 그 매장의 한도를 넘는 만큼은 버려진다
    for (let i = 0; i < st.board.length; i++) if (st.kept[i] > 0 && isShop(st.board[i])) { st.grow[i] += st.kept[i]; st.kept[i] = 0; trim(i); }
    return st;
  }
  // 건물이 철거될 때 일어나는 일(플레이어의 철거, 바꿔 짓기, 대기업 사옥). st를 바꾼다. 건물을 치우기 전에 부른다.
  function demolishHooks(st, i) {
    const id = st.board[i], shop = shops.has(id);
    if (shop && st.tiles[i] === 'old_site') st.kept[i] += st.grow[i];                                          // 터줏자리
    if (id === 'recycling_center') st.recycle = 0;                                                             // 재활용 센터: 지은 뒤의 철거만 센다
    else if (st.board.includes('recycling_center')) st.recycle = Math.min(c.recycle.cap, st.recycle + 1);
    if (shop && st.board.includes('wrecker') && supports.has('wrecker') && !st.wreckerUsed) { st.coupons += supports.get('wrecker').effect.coupons; st.wreckerUsed = true; }   // 철거 업체
  }

  // 웨이브가 끝났을 때(판정을 통과한 뒤) 보드에 일어나는 일: 대기업 사옥.
  // salesByTile: 방금 끝난 웨이브에 칸마다 들어온 매출
  function endWave(st0, salesByTile) {
    const st = clone(st0), N = st.board.length, events = []; const isShop = i => !!st.board[i] && shops.has(st.board[i]);
    const hq = supports.has('conglomerate_tower') ? st.board.indexOf('conglomerate_tower') : -1;
    if (hq >= 0) {
      const a = mod(hq - 1, N), b = mod(hq + 1, N);
      if (a !== b && isShop(a) && isShop(b)) {
        // 매출이 높은 쪽이 남는다. 같으면 ★이 많은 쪽, 그것도 같으면 입구에서 먼저 나오는 쪽
        const lo = Math.min(a, b), hi = Math.max(a, b);
        const win = salesByTile[lo] !== salesByTile[hi] ? (salesByTile[lo] > salesByTile[hi] ? lo : hi) : st.stars[lo] !== st.stars[hi] ? (st.stars[lo] > st.stars[hi] ? lo : hi) : lo;
        const lose = win === lo ? hi : lo;
        if (st.stars[win] < starCap(st)) {   // 남는 쪽의 ★이 한도면 아무 일도 없다
          events.push({ type: 'merger', demolished: lose, shop: st.board[lose], starTo: win });
          demolishHooks(st, lose);
          st.board[lose] = null; st.stars[lose] = 0; st.grow[lose] = 0; st.fit[lose] = []; st.stars[win] += 1;
          if (st.uid) st.uid[lose] = 0;
        }
      }
    }
    return { state: st, events };
  }

  // 그 웨이브의 최소 환전액 (난이도 스위치를 곱한다)
  const minExchange = waveNo => Math.round(data.waves[waveNo - 1].minExchange * sw.difficulty);
  // 기부의 세 단계와 낼 수 있는가. 그 웨이브에 번 돈에서 내고 최소 환전액은 남겨야 한다.
  function donationOptions(waveNo, revenue) {
    const T = minExchange(waveNo), on = sw.donation && c.donation.waves.includes(waveNo) && revenue >= T;
    return c.donation.tiers.map(t => { const cost = Math.round(T * t.mult); return { id: t.id, grade: t.grade, cost, affordable: on && revenue - cost >= T }; });
  }
  // 판정과 환전. tierId: 기부한 단계(없으면 null). 돌려주는 coupons는 이번 환전으로 받는 상품권이다.
  function exchange(st, waveNo, revenue, tierId = null) {
    const T = minExchange(waveNo);
    if (revenue < T) return { pass: false, minExchange: T };
    let donated = 0, grade = 0;
    if (tierId) { const o = donationOptions(waveNo, revenue).find(t => t.id === tierId); if (!o || !o.affordable) return { illegal: '낼 수 없는 기부' }; donated = o.cost; grade = o.grade; }
    const x = revenue - donated, base = c.exchange.base + (hasPerk(st, 'local_currency') ? perks.get('local_currency').effect.exchangeBase : 0);
    if (sw.exchange !== 'log') return { pass: true, minExchange: T, donated, grade, exchanged: x, coupons: Math.floor(base * x / T), nextStepAt: null };
    let k = 0; while (x >= T * Math.pow(2, k + 1)) k++;
    return { pass: true, minExchange: T, donated, grade, exchanged: x, coupons: base + k * c.exchange.bonusPerDoubling, nextStepAt: T * Math.pow(2, k + 1) };
  }
  // 특혜를 받는다. 새 상태와 받은 카드(그린벨트 해제의 빈 부지)를 돌려준다.
  function grantPerk(st0, id) {
    if (!perks.has(id) || st0.perks.includes(id)) return { illegal: '받을 수 없는 특혜' };
    const st = clone(st0); st.perks.push(id); const cards = [];
    if (id === 'far_bonus') { const top = read(st).top; if (top !== null) st.stars[top] = Math.min(starCap(st), st.stars[top] + perks.get(id).effect.bonusStar); }
    if (id === 'green_belt') for (let k = 0; k < perks.get(id).effect.lots; k++) cards.push('empty_lot');
    return { state: st, cards };
  }
  // 정비를 시작할 때: 철거 업체가 다시 일할 수 있게 되고, 은행이 이자를 준다.
  function startPrep(st0) {
    const st = clone(st0); st.wreckerUsed = false;
    if (st.board.includes('bank') && supports.has('bank')) st.coupons += Math.min(c.bank.cap, Math.floor(st.coupons / c.bank.per));
    return st;
  }
  // 팩의 값. bought: 이번 정비에 이미 산 팩의 수
  // first: 첫 정비인가(첫 구매 할인)
  const packPrice = (grade, bought, first = false) => (first && c.firstPrep ? c.firstPrep.prices[grade] : c.shop.prices[grade]) + (first && c.firstPrep && c.firstPrep.noSurcharge ? 0 : sw.surcharge * bought);
  // 이 웨이브에 드워프를 보내는 횟수, 한 번에 보여 주는 드워프의 수
  const sends = st => c.sendsPerWave + (hasPerk(st, 'bus_route') ? perks.get('bus_route').effect.extraSend : 0);
  const offerSize = st => (hasPerk(st, 'tourism') ? perks.get('tourism').effect.offerSize : c.offerSize);
  // 귀빈의 보상으로 나오는 특수 칸 후보의 수
  const guestReward = (waveNo, extraLaps) => (c.guests.rewardWaves.includes(waveNo) ? Math.min(c.guests.rewardMax, Math.max(0, extraLaps)) : 0);

  // 화면용: 이 칸의 지원 건물이 닿는 칸
  function reach(st, i) {
    const info = read(st), e = info.effAt[i]; if (!e) return [];
    if (e.target) return info.near(i, e.target).filter(j => info.shopAt[j]);
    if (e.type === 'branch' || e.type === 'hall') return info.top === null ? [] : [info.top];
    if (e.type === 'arch') return [...info.archHit];
    if (e.type === 'plaza' || e.type === 'recycle') return info.shopTiles;
    if (e.type === 'roundabout') { const out = []; for (let k = Math.max(0, i - e.tiles); k < i; k++) out.push(k); return out; }
    if (e.type === 'shareKinds' || e.type === 'merger') { const a = info.prev(i), b = info.next(i); return a !== b && info.shopAt[a] && info.shopAt[b] ? [a, b] : []; }
    return [];
  }

  return { sw, read, tastes, runDwarf, runWave, apply, endWave, startPrep, minExchange, donationOptions, exchange, grantPerk, packPrice, sends, offerSize, guestReward, reach, clone, emptyState,
    starCap, fitCap, growCapOf, hasPerk,
    shop: id => shops.get(id), support: id => supports.get(id), building: id => shops.get(id) || supports.get(id), fitting: id => fittings.get(id), guest: id => guests.get(id), trait: id => traits.get(id), perk: id => perks.get(id), tile: id => tilesDef.get(id) };
}

// 숫자를 화면에 적는 법
export const fmtNum = x => (Number.isInteger(x) ? String(x) : String(Math.round(x * 1000) / 1000));
// 배율(10을 곱한 정수)을 화면에 적는 법: 124 → "12.4", 10 → "1"
export const fmtMult = m10 => (m10 % 10 === 0 ? String(m10 / 10) : (m10 / 10).toFixed(1));
// 곱을 모두 합친 배율: 12.4, 0.75, 37.5
export const fmtX = x => String(Math.round(x * 100) / 100);

// 이용 기록 한 줄을 계산식 글자로. 배율은 하나로 합쳐 적는다. 예: "(4 + 허기 3 × 4) × 12.4 = 198"
export function formulaText(ev, stackNames) {
  const terms = ev.terms.filter(t => t.count > 0).map(t => `${stackNames[t.stack]} ${t.count} × ${t.per}${ev.doubled !== 1 ? ` × ${ev.doubled}` : ''}`);
  const sum = [fmtNum(ev.fee), ...(ev.feeAdd ? [`요금 덤 ${ev.feeAdd}`] : []), ...terms].join(' + ');
  const x = ev.num / (10 * ev.den), plain = sum === fmtNum(ev.fee);
  if (x === 1) return plain ? `요금 ${ev.pay}` : `${sum} = ${ev.pay}`;
  const floored = ev.raw !== ev.pay ? ' (소수 버림)' : '';
  return `${plain ? sum : `(${sum})`} × ${fmtX(x)} = ${ev.pay}${floored}`;
}

// 허기와 포만감은 한 눈금이다. 양수면 허기, 음수면 포만감.
export const gaugeText = h => (h > 0 ? `허기 ${h}` : h < 0 ? `포만감 ${-h}` : '허기 0');
