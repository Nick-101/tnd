// 욜로드워프 데모 4.0: 손으로 셈한 값과 참고 엔진을 맞춰 본다.
// 쓰는 법: node yolodwarf4_hand_check.mjs   (같은 폴더에 yolodwarf4_data.json, reference_engine4.mjs)
// 기대값은 규칙 문서를 보고 손으로 셈했다. 엔진으로 만든 값이 아니다.
import { readFileSync } from 'node:fs';
import { index, runDwarf, runWave, apply, endWave, exchange, donationOptions, grantPerk, startPrep, emptyState, sends, offerSize, packPrice } from './reference_engine4.mjs';
const data = JSON.parse(readFileSync('yolodwarf4_data.json', 'utf8')); const ix = index(data);
let pass = 0, fail = 0;
const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; else { fail++; console.log('다르다:', name, '\n   엔진  ', JSON.stringify(got), '\n   기대값', JSON.stringify(want)); } };
// 상태를 만든다. o: { stars, grow, fit, tiles, coupons, recycle, perks }
const S = (board, o = {}) => { const st = emptyState(ix, board.length); st.board = [...board];
  for (const k of ['stars', 'grow', 'tiles']) if (o[k]) o[k].forEach((v, i) => { if (v !== undefined && v !== null) st[k][i] = v; });
  if (o.fit) o.fit.forEach((v, i) => { if (v) st.fit[i] = [].concat(v); });
  st.coupons = o.coupons ?? 0; st.recycle = o.recycle ?? 0; st.perks = o.perks ?? []; return st; };
const D = (likes, dislike, trait) => ({ likes, dislike, trait });
const NEUTRAL = D(['운동', '카페'], '공연');          // 아래 보드의 매장을 좋아하지도 싫어하지도 않는 드워프
const SHOPPER = D(['쇼핑', '카페'], '운동');
const G = id => ({ ...ix.guests.get(id), guest: true });
const run = (st, d) => { const r = runDwarf(ix, st, d); return [r.sales, r.laps, r.satLeft]; };

// 바탕
eq('기념품 가게 하나', run(S(['gift_shop']), NEUTRAL), [20, 2, 0]);
// 주는 매장의 ★: 선술집 ★ → 요금 2×2 = 4, 취기 3+1 = 4. 포토 부스 8 + 16 = 24. 한 바퀴 28
eq('주는 매장의 ★', run(S(['dive_bar', 'photo_booth'], { stars: [1] }), NEUTRAL), [56, 2, 0]);
// 대용량: 취기 4. 2 + 24 = 26
eq('대용량', run(S(['dive_bar', 'photo_booth'], { fit: ['jumbo'] }), NEUTRAL), [52, 2, 0]);
// 곱빼기: 취기 3 × 4 × 2 = 24. 8 + 24 = 32, 선술집 2
eq('곱빼기', run(S(['dive_bar', 'photo_booth'], { fit: [null, 'double_portion'] }), NEUTRAL), [68, 2, 0]);
// 금박 간판: ×2
eq('금박 간판', run(S(['gift_shop'], { fit: ['gold_sign'] }), NEUTRAL), [40, 2, 0]);
eq('금박 간판 ★★★', run(S(['gift_shop'], { fit: ['gold_sign'], stars: [3] }), NEUTRAL), [320, 2, 0]);
// 무한 리필: 당구장 4 + 24 = 28, 취기가 남아 포토 부스 8 + 12 = 20. 한 바퀴 2 + 28 + 20 = 50
eq('무한 리필', run(S(['dive_bar', 'billiard_hall', 'photo_booth'], { fit: [null, 'free_refill'] }), NEUTRAL), [100, 2, 0]);
eq('무한 리필 없이', run(S(['dive_bar', 'billiard_hall', 'photo_booth']), NEUTRAL), [76, 2, 0]);
// 퓨전 메뉴: 기념품 가게가 취기 3을 읽는다. 10 + 9 = 19, 선술집 2
eq('퓨전 메뉴', run(S(['dive_bar', 'gift_shop'], { fit: [null, 'fusion_menu'] }), NEUTRAL), [42, 2, 0]);
// 퓨전 메뉴: 같으면 본래 읽던 스택. 야외무대 흥 2, 수영장 허기 2 → 흥을 읽는다(같은 값). 보석상이면 흥을 소모한다
eq('퓨전 메뉴 같을 때', run(S(['swimming_pool', 'outdoor_stage', 'jewelry_store', 'gift_shop'], { fit: [null, null, 'fusion_menu'] }), D(['카페', '술집'], '오락')), [2 * (6 + 4 + 20 + 10), 2, 0]);
// 사은품: 첫 가게 10, 흥 +1, 둘째 가게 13
eq('사은품', run(S(['gift_shop', 'gift_shop'], { fit: ['giveaway'] }), NEUTRAL), [46, 2, 0]);
// 맛집 인증: 20, 피로 +2. 공원: 피로 2당 만족도 +1. 두 바퀴 뒤 만족도 2 < 3
eq('맛집 인증', run(S(['gift_shop', 'park'], { fit: ['famous'] }), NEUTRAL), [40, 2, 2]);
// 오픈런: 스택이 없으면 ×3. 흥이 있으면 아니다(4 + 16)
eq('오픈런', run(S(['gift_shop'], { fit: ['open_run'] }), NEUTRAL), [60, 2, 0]);
eq('오픈런 스택이 있을 때', run(S(['outdoor_stage', 'gift_shop'], { fit: [null, 'open_run'] }), D(['운동', '카페'], '술집')), [40, 2, 0]);
// 단골 장부: 좋아하는 드워프 ×2. 만족도 +1씩
eq('단골 장부', run(S(['gift_shop'], { fit: ['regulars_book'] }), SHOPPER), [40, 2, 2]);
eq('단골 장부 좋아하지 않으면', run(S(['gift_shop'], { fit: ['regulars_book'] }), NEUTRAL), [20, 2, 0]);
// 네온 간판: 펍을 누구나 좋아한다. 6 × 3 = 18, 만족도 +1
eq('네온 간판', run(S(['pub'], { fit: ['neon_sign'] }), NEUTRAL), [36, 2, 2]);
// 적금 통장과 한도: 배율 +2.8에서 단골 명부 +0.5 → +3.0에서 멈춘다. 38 + 40. 적금 통장이면 +3.3: 38 + 43
eq('키운 배율의 한도', (() => { const r = runDwarf(ix, S(['gift_shop', 'regular_ledger'], { grow: [28] }), SHOPPER); return [r.sales, r.grow[0]]; })(), [78, 30]);
eq('적금 통장', (() => { const r = runDwarf(ix, S(['gift_shop', 'regular_ledger'], { grow: [28], fit: ['savings_book'] }), SHOPPER); return [r.sales, r.grow[0]]; })(), [81, 38]);

// 대학교: 양옆의 선술집은 매출 절반(2 → 1), 취기 4. 포토 부스는 닿지 않는다(8 + 16)
eq('대학교', run(S(['university', 'dive_bar', 'photo_booth', null]), NEUTRAL), [50, 2, 0]);
// VIP 라운지: 좋아하는 드워프에게 ×3, 좋아하지 않으면 지나친다
eq('VIP 라운지', run(S(['vip_lounge', 'gift_shop', null]), SHOPPER), [60, 2, 2]);
eq('VIP 라운지 지나침', run(S(['vip_lounge', 'gift_shop', null]), NEUTRAL), [0, 2, 0]);
eq('VIP 라운지와 뒷문', run(S(['vip_lounge', 'gift_shop', null], { tiles: [null, 'back_door'] }), NEUTRAL), [60, 2, 0]);
// 원조 간판: 이전 칸 ×4. 같은 업종이 또 있으면 효과가 없다(10 + 4)
eq('원조 간판', run(S(['gift_shop', 'original_sign', null]), NEUTRAL), [80, 2, 0]);
eq('원조 간판 같은 업종', run(S(['gift_shop', 'original_sign', 'jewelry_store']), NEUTRAL), [28, 2, 0]);
// 상점가 아치: 쇼핑 셋이 이어지면 ×2. (10 + 4 + 10) × 2. 고리의 끝과 처음도 이어진다
eq('상점가 아치', run(S(['gift_shop', 'jewelry_store', 'gift_shop', 'arcade_arch']), NEUTRAL), [96, 2, 0]);
eq('상점가 아치 고리', run(S(['gift_shop', 'arcade_arch', 'gift_shop', 'jewelry_store']), NEUTRAL), [96, 2, 0]);
eq('상점가 아치 끊김', run(S(['gift_shop', 'jewelry_store', 'arcade_arch', 'gift_shop', null]), NEUTRAL), [48, 2, 0]);
// 광장: 빈 칸 둘 → 요금 +6
eq('광장', run(S(['gift_shop', 'plaza', null, null]), NEUTRAL), [32, 2, 0]);
// 이벤트 부스: 역 앞의 기념품 가게를 회전교차로로 다시 지나 한 바퀴에 4번. 5번째 이용에 ×5. 10 × 7 + 50
eq('이벤트 부스', run(S(['gift_shop', 'event_booth', 'roundabout'], { tiles: ['station_front'] }), NEUTRAL), [120, 2, 0]);
// 명예의 전당과 2호점: ★ 하나인 기념품 가게 20 × 2 = 40. 2호점에서 한 번 더 40
eq('명예의 전당과 2호점', run(S(['gift_shop', 'hall_of_fame', 'second_branch'], { stars: [1] }), NEUTRAL), [160, 2, 0]);
eq('★이 없으면 둘 다 쉰다', run(S(['gift_shop', 'hall_of_fame', 'second_branch']), NEUTRAL), [20, 2, 0]);
// 야간 개장: 기본 바퀴에는 닫는다. 펍 둘(좋아함, 18씩)로 만족도 4 → 추가 바퀴 한 번. 그 바퀴에 기념품 가게 10 × 3
eq('야간 개장', run(S(['pub', 'pub', 'night_opening', 'gift_shop']), D(['술집', '카페'], '운동')), [138, 3, 3]);
eq('야간 개장 추가 바퀴가 없으면', run(S(['pub', 'night_opening', 'gift_shop']), D(['술집', '카페'], '운동')), [36, 2, 2]);
// 금고: 상품권 5장 → 요금 +10
eq('금고', run(S(['vault', 'gift_shop', null], { coupons: 5 }), NEUTRAL), [40, 2, 0]);
// 쇼룸: 설비가 달린 매장 ×2
eq('쇼룸', run(S(['showroom', 'gift_shop', null], { fit: [null, 'giveaway'] }), NEUTRAL), [40, 2, 0]);
eq('쇼룸 설비가 없으면', run(S(['showroom', 'gift_shop', null]), NEUTRAL), [20, 2, 0]);
// 재활용 센터: 쌓인 수 4 → 요금 +4
eq('재활용 센터', run(S(['recycling_center', 'gift_shop'], { recycle: 4 }), NEUTRAL), [28, 2, 0]);
// 단골 손님: 좋아하는 드워프는 두 번 이용. 한 바퀴 20, 만족도 +2. 두 바퀴 뒤 4 → 3을 내고 한 바퀴 더
eq('단골 손님', run(S(['regular_customer', 'gift_shop', null]), SHOPPER), [60, 3, 3]);
// 가이드 투어: 지난 뒤에는 싫어하는 업종이 없다
eq('가이드 투어', run(S(['guide_tour', 'gift_shop']), D(['운동', '카페'], '쇼핑')), [20, 2, 0]);
eq('가이드 투어 없이', run(S(['gift_shop', 'guide_tour']), D(['운동', '카페'], '쇼핑')), [20, 2, -2]);
// 종합 메뉴판: 취기 3 + 흥 2 = 5를 읽는다. 10 + 15. 한 바퀴 2 + 4 + 25
eq('종합 메뉴판', run(S(['dive_bar', 'outdoor_stage', 'combined_menu', 'gift_shop']), D(['운동', '카페'], '오락')), [62, 2, 0]);
// 확성기: 금고의 양옆 2칸
eq('확성기', run(S(['gift_shop', null, 'vault', null, null], { coupons: 2, fit: [null, null, 'megaphone'] }), NEUTRAL), [28, 2, 0]);
eq('도로 확장', run(S(['gift_shop', null, 'vault', null, null], { coupons: 2, perks: ['road_widening'] }), NEUTRAL), [28, 2, 0]);
eq('확성기 없이', run(S(['gift_shop', null, 'vault', null, null], { coupons: 2 }), NEUTRAL), [20, 2, 0]);

// 귀빈 (매출 3배)
// 금주가(운동, 카페, 쇼핑): 취기를 받지 않는다. 선술집 2×3, 포토 부스 8×3
eq('금주가', run(S(['dive_bar', 'photo_booth']), G('teetotaler')), [60, 2, 0]);
// 소식가(술집, 오락, 공연): 허기를 받지 않는다. 수영장 6×3, 국숫집 4×3
eq('소식가', run(S(['swimming_pool', 'noodle_shop']), G('light_eater')), [60, 2, 0]);
// 무뚝뚝이(운동, 식당, 오락): 흥을 받지 않는다. 야외무대 4×3, 기념품 가게 10×3
eq('무뚝뚝이', run(S(['outdoor_stage', 'gift_shop']), G('stoic')), [84, 2, 0]);
// 감사관(식당, 술집, 쇼핑): ★을 세지 않는다. 좋아하는 매장이라 만족도 +1
eq('감사관', run(S(['gift_shop'], { stars: [2] }), G('auditor')), [60, 2, 2]);
// 순례자(공연, 쇼핑, 카페): 기본 1바퀴
eq('순례자', run(S(['gift_shop']), G('pilgrim')), [30, 1, 1]);
eq('순례자와 야간 영업 허가', run(S(['gift_shop'], { perks: ['night_permit'] }), G('pilgrim')), [60, 2, 2]);
// 미식가(식당, 카페, 술집): 좋아하지 않는 매장은 지나친다
eq('미식가', run(S(['gift_shop', 'pub']), G('gourmet')), [108, 2, 2]);

// 환전: 최소 환전액 180(둘째 웨이브), 매출 800. 4배(720)를 넘어 6장. 후원(360)을 하면 440이 남아 5장
const T2 = data.waves[1].minExchange;
eq('환전', (() => { const r = exchange(ix, S([]), 2, T2 * 4 + 80); return [r.pass, r.coupons, r.nextStepAt]; })(), [true, 6, T2 * 8]);
eq('기부한 뒤의 환전', (() => { const r = exchange(ix, S([]), 2, T2 * 4 + 80, 'sponsor'); return [r.donated, r.exchanged, r.coupons]; })(), [T2 * 2, T2 * 2 + 80, 5]);
eq('낼 수 있는 기부', donationOptions(ix, 2, T2 * 4 + 80).map(o => o.affordable), [true, true, false]);
eq('기부를 청하지 않는 웨이브', donationOptions(ix, 3, 99999999).map(o => o.affordable), [false, false, false]);
eq('쫓겨난다', exchange(ix, S([]), 2, T2 - 1).pass, false);
eq('지역 화폐 우대', exchange(ix, S([], { perks: ['local_currency'] }), 2, T2).coupons, 5);
// 보드에 손대는 일
const b0 = S(['gift_shop', 'vault', 'plaza', 'wrecker', 'recycling_center', 'relocation_office', 'jewelry_store', null], { stars: [2], fit: ['jumbo'] });
eq('확성기는 양옆 1칸 건물에만', [apply(ix, b0, { type: 'attach', tile: 1, fitting: 'megaphone' }).fit?.[1], !!apply(ix, b0, { type: 'attach', tile: 2, fitting: 'megaphone' }).illegal, !!apply(ix, b0, { type: 'attach', tile: 1, fitting: 'jumbo' }).illegal], [['megaphone'], true, true]);
eq('설비는 덮어쓴다', apply(ix, b0, { type: 'attach', tile: 0, fitting: 'neon_sign' }).fit[0], ['neon_sign']);
eq('설비 둘', apply(ix, { ...b0, perks: ['sign_dereg'] }, { type: 'attach', tile: 0, fitting: 'neon_sign' }).fit[0], ['jumbo', 'neon_sign']);
eq('철거: 재활용 센터, 철거 업체, 이전 등록소', (() => { const r = apply(ix, b0, { type: 'demolish', tile: 0, transfer: { to: 6, stars: true, fitting: true } }); return [r.board[0], r.stars[6], r.fit[6], r.recycle, r.coupons, r.wreckerUsed]; })(), [null, 2, ['jumbo'], 1, 1, true]);
eq('철거 업체는 정비마다 한 번', (() => { let r = apply(ix, b0, { type: 'demolish', tile: 0 }); r = apply(ix, r, { type: 'demolish', tile: 6 }); const a = [r.coupons, r.recycle]; r = startPrep(ix, r); r = apply(ix, r, { type: 'build', tile: 0, id: 'pub' }); r = apply(ix, r, { type: 'demolish', tile: 0 }); return [...a, r.coupons, r.recycle]; })(), [1, 2, 2, 3]);
eq('은행', startPrep(ix, S(['bank'], { coupons: 7 })).coupons, 9);
eq('은행의 한도', startPrep(ix, S(['bank'], { coupons: 20 })).coupons, 23);
eq('용적률 상향', (() => { const r = grantPerk(ix, S(['gift_shop', 'pub'], { stars: [3, 1] }), 'far_bonus'); return r.state.stars; })(), [4, 1]);
eq('그린벨트 해제', grantPerk(ix, S(['gift_shop']), 'green_belt').cards, ['empty_lot', 'empty_lot']);
// 첫 구매 할인: 첫 정비의 팩은 2, 3, 4장이고 둘째 팩의 수수료가 없다
eq('첫 구매 할인', [packPrice(ix, 'N', 0, true), packPrice(ix, 'G', 1, true), packPrice(ix, 'R', 2, true), emptyState(ix).coupons], [2, 3, 4, 5]);
eq('버스 노선, 관광객 유치, 팩의 값', [sends(ix, S([], { perks: ['bus_route'] })), offerSize(ix, S([], { perks: ['tourism'] })), packPrice(ix, 'G', 1), packPrice(ix, 'R', 2)], [4, 4, 6, 10]);
// 대기업 사옥: 매출이 낮은 쪽을 철거하고 높은 쪽에 ★. 철거 업체와 재활용 센터가 듣는다
eq('대기업 사옥', (() => { const r = endWave(ix, S(['gift_shop', 'conglomerate_tower', 'pub', 'wrecker', 'recycling_center']), [50, 0, 20, 0, 0]).state; return [r.board[2], r.stars[0], r.coupons, r.recycle]; })(), [null, 1, 1, 1]);
// 터줏자리: 철거한 매장의 배율이 칸에 남고 다음 매장이 가져간다. 한도까지
eq('터줏자리', (() => { let r = apply(ix, S(['gift_shop'], { grow: [20], tiles: ['old_site'] }), { type: 'demolish', tile: 0 }); const k = r.kept[0]; r = apply(ix, r, { type: 'build', tile: 0, id: 'pub' }); return [k, r.grow[0], r.kept[0]]; })(), [20, 20, 0]);
// 빈 부지를 끼워 넣는다
eq('빈 부지', apply(ix, S(['gift_shop', 'pub']), { type: 'addTile', pos: 1, special: 'empty_lot' }).board, ['gift_shop', null, 'pub']);

console.log(`손으로 셈한 사례: 통과 ${pass} / ${pass + fail}`);
if (fail) process.exit(1);
