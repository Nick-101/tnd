// 욜로드워프 데모 5.1: 손으로 셈한 값과 참고 엔진을 맞춰 본다.
// 쓰는 법: node yolodwarf5_hand_check.mjs   (같은 폴더에 yolodwarf5_data.json, reference_engine5.mjs)
// 기대값은 규칙 문서를 보고 손으로 셈했다. 엔진으로 만든 값이 아니다.
import { readFileSync } from 'node:fs';
import { index, runDwarf, runWave, apply, endWave, exchange, donationOptions, grantPerk, startPrep, emptyState, sends, offerSize, cardPrice, rerollPrice, interest, nextTier, sellValue, guestReward, stdPaid } from './reference_engine5.mjs';
const data = JSON.parse(readFileSync('yolodwarf5_data.json', 'utf8')); const ix = index(data);
let pass = 0, fail = 0;
const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; else { fail++; console.log('다르다:', name, '\n   엔진  ', JSON.stringify(got), '\n   기대값', JSON.stringify(want)); } };
// 상태를 만든다. 큰 건물은 첫 칸에 id, 나머지 칸에 '#'. o: { grow, fit, tiles, coupons, perks, kept, paid }. 낸 값(paid)은 안 적으면 보통 값이다
const S = (board, o = {}) => { const st = emptyState(ix, board.length); st.board = [...board]; st.paid = board.map(b => (b && b !== '#' ? stdPaid(ix, b) : 0)); if (o.paid) o.paid.forEach((v, i) => { if (v !== undefined && v !== null) st.paid[i] = v; });
  for (const k of ['grow', 'tiles']) if (o[k]) o[k].forEach((v, i) => { if (v !== undefined && v !== null) st[k][i] = v; });
  if (o.fit) o.fit.forEach((v, i) => { if (v) st.fit[i] = [].concat(v); });
  st.coupons = o.coupons ?? 0; st.perks = o.perks ?? []; st.kept = o.kept ?? 0; return st; };
const D = (likes, dislike, trait) => ({ likes, dislike, trait });
const NEUTRAL = D(['운동', '카페'], '공연');
const SHOPPER = D(['쇼핑', '카페'], '운동');
const DRINKER = D(['술집', '카페'], '운동');
const PLAIN = D(['운동', '카페'], '술집');
const G = id => ({ ...ix.guests.get(id), guest: true });
const run = (st, d) => { const r = runDwarf(ix, st, d); return [r.sales, r.laps, r.satLeft]; };
const ok = r => (r.illegal ? 'illegal' : r.board);

// ── 설비 ──
eq('기념품 가게 하나', run(S(['gift_shop']), NEUTRAL), [20, 2, 0]);
// 대용량: 취기 3 × 1.5 = 4.5 → 올림 5. 포토 부스 8 + 20 = 28, 선술집 2
eq('대용량', run(S(['dive_bar', 'photo_booth'], { fit: ['jumbo'] }), NEUTRAL), [60, 2, 0]);
// 곱빼기: 취기 3 × 4 × 2 = 24. 8 + 24 = 32, 선술집 2
eq('곱빼기', run(S(['dive_bar', 'photo_booth'], { fit: [null, 'double_portion'] }), NEUTRAL), [68, 2, 0]);
// 금박 간판: 요금 두 배. 20 + 흥 2 × 3 = 26, 야외무대 4
eq('금박 간판', run(S(['outdoor_stage', 'gift_shop'], { fit: [null, 'gold_sign'] }), PLAIN), [60, 2, 0]);
// 무한 리필: 당구장 4 + 24 = 28, 취기가 남아 포토 부스 8 + 12 = 20. 한 바퀴 2 + 28 + 20 = 50
eq('무한 리필', run(S(['dive_bar', 'billiard_hall', 'photo_booth'], { fit: [null, 'free_refill'] }), NEUTRAL), [100, 2, 0]);
eq('무한 리필 없이', run(S(['dive_bar', 'billiard_hall', 'photo_booth']), NEUTRAL), [76, 2, 0]);
// 퓨전 메뉴: 기념품 가게가 취기 3을 읽는다. 10 + 9 = 19, 선술집 2
eq('퓨전 메뉴', run(S(['dive_bar', 'gift_shop'], { fit: [null, 'fusion_menu'] }), NEUTRAL), [42, 2, 0]);
// 사은품: 첫 가게 10, 흥 +3, 둘째 가게 19
eq('사은품', run(S(['gift_shop', 'gift_shop'], { fit: ['giveaway'] }), NEUTRAL), [58, 2, 0]);
// 맛집 인증: 20, 피로 +2. 공원: 피로 2당 만족도 +1. 두 바퀴 뒤 만족도 2 < 3
eq('맛집 인증', run(S(['gift_shop', 'park'], { fit: ['famous'] }), NEUTRAL), [40, 2, 2]);
eq('오픈런', run(S(['gift_shop'], { fit: ['open_run'] }), NEUTRAL), [60, 2, 0]);
eq('단골 장부', run(S(['gift_shop'], { fit: ['regulars_book'] }), SHOPPER), [40, 2, 2]);
eq('단골 장부 좋아하지 않으면', run(S(['gift_shop'], { fit: ['regulars_book'] }), NEUTRAL), [20, 2, 0]);
// 네온 간판: 펍을 누구나 좋아한다. 6 × 3 = 18, 만족도 +1
eq('네온 간판', run(S(['pub'], { fit: ['neon_sign'] }), NEUTRAL), [36, 2, 2]);
// 적금 통장: 단골 명부의 +0.5가 +1.0이 된다. 첫 바퀴 10, 둘째 바퀴 10 × 2.0 = 20
eq('적금 통장', (() => { const r = runDwarf(ix, S(['gift_shop', 'regular_ledger'], { fit: ['savings_book'] }), SHOPPER); return [r.sales, r.grow[0]]; })(), [30, 20]);
eq('적금 통장 없이', (() => { const r = runDwarf(ix, S(['gift_shop', 'regular_ledger']), SHOPPER); return [r.sales, r.grow[0]]; })(), [25, 10]);
// 포인트 카드: 이용할 때마다 배율 +0.1. 10, 그다음 11
eq('포인트 카드', (() => { const r = runDwarf(ix, S(['gift_shop'], { fit: ['point_card'] }), NEUTRAL); return [r.sales, r.grow[0]]; })(), [21, 2]);
// 놀이방: 이용할 때마다 만족도 +1
eq('놀이방', run(S(['gift_shop'], { fit: ['playroom'] }), NEUTRAL), [20, 2, 2]);
// 배달 창구: VIP 라운지 때문에 지나치는 드워프에게 매출의 절반. 10 × 3 ÷ 2 = 15
eq('배달 창구', (() => { const r = runDwarf(ix, S(['vip_lounge', 'gift_shop'], { fit: [null, 'delivery'] }), NEUTRAL); return [r.sales, r.uses, r.satLeft]; })(), [30, 0, 0]);
// 팁 항아리: 좋아하는 드워프가 이용하면 1장, 웨이브마다 2장까지
eq('팁 항아리', runWave(ix, S(['gift_shop'], { fit: ['tip_jar'] }), [SHOPPER, SHOPPER, SHOPPER]).earned, { tip: 0, duty: 0, jar: 2 });
eq('팁 항아리 좋아하지 않으면', runWave(ix, S(['gift_shop'], { fit: ['tip_jar'] }), [NEUTRAL, NEUTRAL, NEUTRAL]).earned, { tip: 0, duty: 0, jar: 0 });
// 비상 발전기: 회전교차로가 두 번 일한다. 기념품 가게를 한 바퀴에 세 번
eq('비상 발전기', run(S(['gift_shop', 'roundabout'], { fit: [null, 'generator'] }), NEUTRAL), [60, 2, 0]);
// 야간 조명: 원조 간판의 ×5가 추가 바퀴에서 ×10. 단골 손님으로 두 번씩. 기본 바퀴 100씩, 추가 바퀴 200
eq('야간 조명', run(S(['regular_customer', 'gift_shop', 'original_sign'], { fit: [null, null, 'night_light'] }), SHOPPER), [400, 3, 3]);

// ── 지원 건물 ──
// 대학교: 앞뒤 매장(고리라서 이전 매장은 포토 부스)은 매출 절반, 주는 스택 두 배. 선술집 1, 취기 6. 포토 부스 (8 + 24) ÷ 2 = 16
eq('대학교', run(S(['university', 'dive_bar', 'photo_booth', null]), NEUTRAL), [34, 2, 0]);
eq('VIP 라운지', run(S(['vip_lounge', 'gift_shop', null]), SHOPPER), [60, 2, 2]);
eq('VIP 라운지 지나침', run(S(['vip_lounge', 'gift_shop', null]), NEUTRAL), [0, 2, 0]);
eq('VIP 라운지와 뒷문', run(S(['vip_lounge', 'gift_shop', null], { tiles: [null, 'back_door'] }), NEUTRAL), [60, 2, 0]);
// 원조 간판: 이전 매장이 1등급이면 ×5
eq('원조 간판', run(S(['gift_shop', 'original_sign']), NEUTRAL), [100, 2, 0]);
eq('원조 간판 2등급에는', run(S(['mall_A2', '#', 'original_sign']), NEUTRAL), [80, 2, 0]);
// 상점가 아치: 매장 셋이 이어지면 ×2. 큰 매장은 한 곳으로 센다. 빈 칸이 끼면 끊긴다
eq('상점가 아치', run(S(['gift_shop', 'pub', 'park', 'arcade_arch']), NEUTRAL), [64, 2, 0]);
eq('상점가 아치 큰 매장', run(S(['mall_A2', '#', 'pub', 'park', 'arcade_arch']), NEUTRAL), [184, 2, 0]);
eq('상점가 아치 끊김', run(S(['gift_shop', 'pub', null, 'park', 'arcade_arch']), NEUTRAL), [32, 2, 0]);
// 광장: 빈 칸 둘 → +100%
eq('광장', run(S(['gift_shop', 'plaza', null, null]), NEUTRAL), [40, 2, 0]);
// 이벤트 부스: 역 앞의 기념품 가게를 한 바퀴에 두 번. 3번째 이용에 ×4. 10 + 10 + 40 + 10
eq('이벤트 부스', run(S(['gift_shop', 'event_booth'], { tiles: ['station_front'] }), NEUTRAL), [70, 2, 0]);
// 명예의 전당과 2호점: 가장 큰 매장(기념품 가게 II, 요금 40) ×2. 2호점에서 한 번 더
eq('명예의 전당과 2호점', run(S(['mall_A2', '#', 'hall_of_fame', 'second_branch']), NEUTRAL), [320, 2, 0]);
eq('2등급 매장이 없으면 둘 다 쉰다', run(S(['gift_shop', 'hall_of_fame', 'second_branch']), NEUTRAL), [20, 2, 0]);
// 야간 개장: 기본 바퀴에는 닫는다. 펍 둘(좋아함, 18씩)로 만족도 4 → 추가 바퀴 한 번. 그 바퀴에 기념품 가게 10 × 3
eq('야간 개장', run(S(['pub', 'pub', 'night_opening', 'gift_shop']), DRINKER), [138, 3, 3]);
// 금고: 상품권 5장 → +50%
eq('금고', run(S(['vault', 'gift_shop', null], { coupons: 5 }), NEUTRAL), [30, 2, 0]);
// 쇼룸: 설비 하나마다 +50%
eq('쇼룸', run(S(['showroom', 'gift_shop'], { fit: [null, 'giveaway'] }), NEUTRAL), [30, 2, 0]);
eq('쇼룸 설비 둘', run(S(['showroom', 'mall_A2', '#'], { fit: [null, ['famous', 'giveaway']] }), NEUTRAL), [320, 2, 0]);
// 종점: 마지막 매장(펍) ×8. 고가도로: 뒤의 매장 ×8, 앞의 매장은 0
eq('종점', run(S(['gift_shop', 'terminus', '#', 'pub']), NEUTRAL), [116, 2, 0]);
eq('고가도로', run(S(['gift_shop', 'overpass', '#', '#', 'pub']), NEUTRAL), [96, 2, 0]);
// 야시장: 취기 3 → 다음 매장 배율 +0.2. 포토 부스 20 × 1.2 = 24, 둘째 바퀴 20 × 1.4 = 28
eq('야시장', (() => { const r = runDwarf(ix, S(['dive_bar', 'night_market', 'photo_booth']), NEUTRAL); return [r.sales, r.grow[2]]; })(), [56, 4]);
eq('단골 명부', (() => { const r = runDwarf(ix, S(['gift_shop', 'regular_ledger']), NEUTRAL); return [r.sales, r.grow[0]]; })(), [20, 0]);
// 회전교차로: 이전 건물 둘(빈 칸은 세지 않는다)을 한 번 더
eq('회전교차로', run(S(['gift_shop', null, 'pub', 'roundabout']), NEUTRAL), [64, 2, 0]);
// 단골 손님: 좋아하는 드워프는 두 번 이용. 한 바퀴 20, 만족도 +2. 두 바퀴 뒤 4 → 3을 내고 한 바퀴 더
eq('단골 손님', run(S(['regular_customer', 'gift_shop', null]), SHOPPER), [60, 3, 3]);
// 야외 축제장: 만족도와 피로가 두 배. 기념품 가게 만족도 +2, 피로 +2. 공원 피로 2당 +1의 두 배 = +2. 바퀴마다 +4. 8 → 5 → 9 → 3 → 7
eq('야외 축제장', run(S(['festival', '#', 'gift_shop', 'park']), SHOPPER), [40, 4, 7]);
// 대관람차: 가장 큰 매장을 네 번 이용. 40 + 160
eq('대관람차', run(S(['mall_A2', '#', 'ferris', '#', '#']), NEUTRAL), [400, 2, 0]);
// 구름다리: 펍이 쇼핑도 가져서 좋아하는 매장이 된다(×3). 한 바퀴 10 + 18, 만족도 +2
eq('구름다리', run(S(['gift_shop', 'skybridge', 'pub']), SHOPPER), [84, 3, 3]);
eq('가이드 투어', run(S(['guide_tour', 'gift_shop']), D(['운동', '카페'], '쇼핑')), [20, 2, 0]);
eq('가이드 투어 없이', run(S(['gift_shop', 'guide_tour']), D(['운동', '카페'], '쇼핑')), [20, 2, -2]);
// 종합 메뉴판: 취기 3 + 흥 2 = 5를 읽는다. 10 + 15. 한 바퀴 2 + 4 + 25
eq('종합 메뉴판', run(S(['dive_bar', 'outdoor_stage', 'combined_menu', 'gift_shop']), D(['운동', '카페'], '오락')), [62, 2, 0]);
// 스탬프 투어: 운동, 술집, 공연, 카페를 이용하고 지나면 그 뒤로 ×6. 기념품 가게 (10 + 6) × 6 = 96. 한 바퀴 6 + 2 + 4 + 6 + 96
eq('스탬프 투어', run(S(['swimming_pool', 'dive_bar', 'outdoor_stage', 'coffee_shop', 'stamp_tour', '#', 'gift_shop']), D(['식당', '오락'], null)), [228, 2, 0]);
eq('스탬프 투어 업종 셋이면', run(S(['dive_bar', 'outdoor_stage', 'coffee_shop', 'stamp_tour', '#', 'gift_shop']), D(['식당', '오락'], null)), [56, 2, 0]);
// 대형 전광판: 스택이 절반 남는다. 첫 바퀴 취기 3 → 20. 둘째 바퀴 1 + 3 = 4 → 24
eq('대형 전광판', run(S(['dive_bar', 'photo_booth', 'jumbotron', '#']), NEUTRAL), [48, 2, 0]);
// 컨벤션 센터: 취기 3 → 12. 포토 부스 8 + 48. 역 앞에 걸쳐도 한 바퀴에 한 번
eq('컨벤션 센터', run(S(['dive_bar', 'convention', '#', '#', 'photo_booth']), NEUTRAL), [116, 2, 0]);
eq('컨벤션 센터와 역 앞', run(S(['dive_bar', 'convention', '#', '#', 'photo_booth'], { tiles: [null, null, 'station_front'] }), NEUTRAL), [116, 2, 0]);
// 포토존: 피로 1을 흥으로. 둘째 기념품 가게 10 + 3. 한 바퀴 23, 만족도 +2
eq('포토존', run(S(['gift_shop', 'photo_zone', 'gift_shop']), SHOPPER), [69, 3, 3]);
eq('버스킹 존', run(S(['dive_bar', 'busking_spot', 'gift_shop']), NEUTRAL), [42, 2, 0]);
// 팁 상자: 추가 바퀴마다 1장, 웨이브마다 3장까지. 면세점: 다음 매장은 매출 0, 이용마다 1장, 4장까지
eq('팁 상자', runWave(ix, S(['regular_customer', 'gift_shop', 'tip_box']), [SHOPPER, SHOPPER, SHOPPER, SHOPPER]).earned, { tip: 3, duty: 0, jar: 0 });
eq('면세점', (() => { const r = runWave(ix, S(['duty_free', '#', 'gift_shop']), [NEUTRAL, NEUTRAL, NEUTRAL]); return [r.waveSales, r.earned]; })(), [0, { tip: 0, duty: 4, jar: 0 }]);

// ── 윗등급 매장 ──
// 섞는 길: 읽은 뒤 절반을 쓴다. 취기 3 → 포토 부스·당구장 II 24 + 72 = 96, 취기 1 → 포토 부스 8 + 4
eq('섞는 길', run(S(['dive_bar', 'fun_M2', '#', 'photo_booth']), NEUTRAL), [220, 2, 0]);
// 다 쓰는 길의 4등급: 쓴 취기 7의 절반(3)을 다음 바퀴에 갖고 시작한다. 8 + (64 + 896) + 8 + (64 + 1280)
eq('다 쓰는 길 IV', run(S(['bar_A2', '#', 'fun_B4', '#', '#', '#']), NEUTRAL), [2320, 2, 0]);
// 많이 주는 길의 4등급: 취기가 바퀴를 넘어 남는다. 32 + (8 + 72) + 32 + (8 + 144)
eq('많이 주는 길 IV', run(S(['bar_A4', '#', '#', '#', 'photo_booth']), NEUTRAL), [296, 2, 0]);
// 단골의 길: 좋아하지 않는 드워프는 지나친다. 좋아하면 12 × 6. 4등급은 24 × 12에 만족도 +2
eq('단골의 길 지나침', run(S(['bar_B2', '#']), NEUTRAL), [0, 2, 0]);
eq('단골의 길', run(S(['bar_B2', '#']), DRINKER), [144, 2, 2]);
eq('단골의 길 IV', run(S(['bar_B4', '#', '#', '#']), DRINKER), [864, 3, 3]);
// 읽는 길의 4등급: 취기 12 ≥ 10이면 ×2. (128 + 768) × 2 + 18
eq('읽는 길 IV', run(S(['bar_A3', '#', '#', 'fun_A4', '#', '#', '#']), NEUTRAL), [3620, 2, 0]);
// 식당: 고깃집 II는 허기 2를 포만감 2로 바꾸고 +3. 커피숍 6 + 20. 한 바퀴 6 + 48 + 26
eq('고깃집 II', run(S(['swimming_pool', 'food_B2', '#', 'coffee_shop']), NEUTRAL), [240, 3, 3]);
eq('국숫집·고깃집 II', run(S(['swimming_pool', 'food_M2', '#', 'coffee_shop']), NEUTRAL), [216, 3, 3]);
eq('고깃집 IV', run(S(['swimming_pool', 'food_B4', '#', '#', '#', 'coffee_shop']), NEUTRAL), [696, 3, 3]);
// 휴식: 공원 II는 피로 1당 +1. 여관 II는 다 쓰고 1당 +2(요금 16)
eq('공원 II', run(S(['gift_shop', 'rest_A2', '#']), SHOPPER), [30, 3, 3]);
eq('여관 II', run(S(['gift_shop', 'rest_B2', '#']), SHOPPER), [104, 4, 3]);

// ── 칸 ──
eq('노점 자리', run(S(['gift_shop'], { tiles: ['stall_spot'] }), NEUTRAL), [60, 2, 0]);
eq('노점 자리 큰 매장에는', run(S(['mall_A2', '#'], { tiles: ['stall_spot'] }), NEUTRAL), [80, 2, 0]);
// 걸친 칸의 효과를 모두 얻는다: 둘째 칸이 역 앞이어도 두 번 이용
eq('걸친 역 앞', run(S(['mall_A2', '#'], { tiles: [null, 'station_front'] }), NEUTRAL), [160, 2, 0]);
// 로터리: 원조 간판이 로터리에 있으면 모든 매장을 겨냥한다. 매장이 로터리에 있으면 원조 간판이 그 매장도 겨냥한다
eq('로터리 없이', run(S(['gift_shop', 'pub', 'original_sign']), NEUTRAL), [80, 2, 0]);
eq('로터리의 지원 건물', run(S(['gift_shop', 'pub', 'original_sign'], { tiles: [null, null, 'rotary'] }), NEUTRAL), [160, 2, 0]);
eq('로터리의 매장', run(S(['gift_shop', 'pub', 'original_sign'], { tiles: ['rotary'] }), NEUTRAL), [160, 2, 0]);
eq('로터리와 종점', run(S(['gift_shop', 'terminus', '#', 'pub'], { tiles: [null, 'rotary'] }), NEUTRAL), [116, 2, 0]);
// 확성기, 전망대 터, 도로 확장: 매장 하나를 더 겨냥한다
eq('확성기', run(S(['gift_shop', 'pub', 'original_sign'], { fit: [null, null, 'megaphone'] }), NEUTRAL), [160, 2, 0]);
eq('전망대 터', run(S(['gift_shop', 'pub', 'original_sign'], { tiles: [null, null, 'lookout'] }), NEUTRAL), [160, 2, 0]);
eq('도로 확장', run(S(['gift_shop', 'pub', 'original_sign'], { perks: ['road_widening'] }), NEUTRAL), [160, 2, 0]);
// 터줏자리: 걸친 매장을 철거하면 배율이 칸에 남고, 그 칸에 걸친 다음 매장이 가져간다
eq('터줏자리', (() => { let r = apply(ix, S(['mall_A2', '#'], { grow: [20], tiles: [null, 'old_site'] }), { type: 'demolish', tile: 0 }); const k = r.kept; r = apply(ix, r, { type: 'build', id: 'pub', gap: 0 }); const k2 = [r.kept, r.grow[0]]; r = apply(ix, r, { type: 'build', id: 'gift_shop', gap: 1 }); return [k, k2, r.kept, r.grow[1]]; })(), [20, [20, 0], 0, 20]);

// ── 귀빈 (매출 3배) ──
eq('금주가', run(S(['dive_bar', 'photo_booth']), G('teetotaler')), [60, 2, 0]);
eq('소식가', run(S(['swimming_pool', 'noodle_shop']), G('light_eater')), [60, 2, 0]);
eq('무뚝뚝이', run(S(['outdoor_stage', 'gift_shop']), G('stoic')), [84, 2, 0]);
// 감사관(식당, 술집, 쇼핑): 가장 큰 매장을 지나친다. 기념품 가게 10 × 3, 만족도 +1
eq('감사관', run(S(['mall_A2', '#', 'gift_shop']), G('auditor')), [60, 2, 2]);
eq('순례자', run(S(['gift_shop']), G('pilgrim')), [30, 1, 1]);
eq('순례자와 야간 영업 허가', run(S(['gift_shop'], { perks: ['night_permit'] }), G('pilgrim')), [60, 2, 2]);
eq('미식가', run(S(['gift_shop', 'pub']), G('gourmet')), [108, 2, 2]);

// ── 보드에 손대는 일 ──
// 큰 지원 건물을 틈에 지으면 뒤의 건물이 밀린다
eq('큰 건물을 짓는다', ok(apply(ix, S(['gift_shop', 'pub', null, null]), { type: 'build', id: 'terminus', gap: 1 })), ['gift_shop', 'terminus', '#', 'pub']);
// 빈 칸이 앞뒤에 하나씩이면 둘 다 쓴다
eq('앞뒤의 빈 칸을 쓴다', ok(apply(ix, S([null, 'gift_shop', 'pub', null]), { type: 'build', id: 'terminus', gap: 2 })), ['gift_shop', 'terminus', '#', 'pub']);
eq('빈 칸이 모자라면', ok(apply(ix, S(['gift_shop', 'pub', null]), { type: 'build', id: 'terminus', gap: 1 })), 'illegal');
eq('같은 지원 건물은 한 채', ok(apply(ix, S(['plaza', null]), { type: 'build', id: 'plaza', gap: 1 })), 'illegal');
eq('윗등급 매장은 지을 수 없다', ok(apply(ix, S([null, null]), { type: 'build', id: 'bar_A2', gap: 0 })), 'illegal');
// 합치기: 같은 것 둘이면 그 매장의 길, 다른 둘이면 섞는 길. 뒤의 건물이 밀린다
eq('합치기', ok(apply(ix, S(['dive_bar', 'photo_booth', null]), { type: 'merge', tile: 0, id: 'dive_bar' })), ['bar_A2', '#', 'photo_booth']);
eq('섞는 길로 합치기', ok(apply(ix, S(['dive_bar', 'photo_booth', null]), { type: 'merge', tile: 0, id: 'pub' })), ['bar_M2', '#', 'photo_booth']);
eq('다른 업종은 합칠 수 없다', ok(apply(ix, S(['dive_bar', null]), { type: 'merge', tile: 0, id: 'gift_shop' })), 'illegal');
// 덜 미는 쪽의 빈 칸을 쓴다: 앞이 비어 있으면 앞으로 늘어난다
eq('앞으로 늘어난다', ok(apply(ix, S([null, 'dive_bar', 'photo_booth']), { type: 'merge', tile: 1, id: 'dive_bar' })), ['bar_A2', '#', 'photo_booth']);
eq('빈 칸이 없으면 합칠 수 없다', ok(apply(ix, S(['dive_bar', 'photo_booth']), { type: 'merge', tile: 0, id: 'dive_bar' })), 'illegal');
// 섞는 길은 3등급까지. 그 매장의 길은 4등급까지(재료는 같은 업종의 1등급 매장 아무것이나)
eq('섞는 길은 3등급까지', [nextTier(ix, 'bar_M2', 'dive_bar'), nextTier(ix, 'bar_M3', 'pub'), nextTier(ix, 'bar_A3', 'pub'), nextTier(ix, 'bar_A4', 'dive_bar'), nextTier(ix, 'bar_A2', 'bar_A2')], ['bar_M3', null, 'bar_A4', null, null]);
// 보드의 매장끼리 합치기: 키운 배율은 더하고 설비는 모두 갖는다. 겹치는 설비는 패로 돌아온다
eq('보드에서 합치기', (() => { const r = apply(ix, S(['dive_bar', 'pub', 'photo_booth'], { grow: [5, 7], fit: ['jumbo', 'jumbo'] }), { type: 'merge', tile: 0, from: 1 }); return [r.board, r.grow[0], r.fit[0], r.back]; })(), [['bar_M2', '#', 'photo_booth'], 12, ['jumbo'], ['jumbo']]);
eq('보드에서 합치기 설비 둘', (() => { const r = apply(ix, S(['dive_bar', 'gift_shop', 'pub'], { fit: ['jumbo', null, 'neon_sign'] }), { type: 'merge', tile: 0, from: 2 }); return [r.board, r.fit[0], r.back]; })(), [['bar_M2', '#', 'gift_shop'], ['jumbo', 'neon_sign'], []]);
// 용적률 상향: 2등급 이상인 매장이 한 칸 덜 차지한다. 뒤쪽 끝이 빈다. 그 뒤에 합쳐도 한 칸 덜 차지한다
eq('용적률 상향', grantPerk(ix, S(['bar_A3', '#', '#', 'gift_shop']), 'far_bonus').state.board, ['bar_A3', '#', null, 'gift_shop']);
eq('용적률 상향 뒤의 합치기', [ok(apply(ix, S(['dive_bar', 'gift_shop'], { perks: ['far_bonus'] }), { type: 'merge', tile: 0, id: 'dive_bar' })), ok(apply(ix, S(['bar_A3', '#', null, 'gift_shop'], { perks: ['far_bonus'] }), { type: 'merge', tile: 0, id: 'pub' }))], [['bar_A2', 'gift_shop'], ['bar_A4', '#', '#', 'gift_shop']]);
// 옮기기와 자리 바꾸기: 큰 건물은 덩어리째 움직인다
eq('큰 건물을 옮긴다', ok(apply(ix, S(['bar_A2', '#', 'gift_shop', null]), { type: 'move', from: 0, gap: 3 })), [null, 'gift_shop', 'bar_A2', '#']);
eq('크기가 다른 건물을 맞바꾼다', ok(apply(ix, S(['bar_A2', '#', 'gift_shop']), { type: 'swap', a: 0, b: 2 })), ['gift_shop', 'bar_A2', '#']);
eq('바꿔 짓는다', ok(apply(ix, S(['bar_A2', '#', 'gift_shop']), { type: 'replace', tile: 0, id: 'pub' })), ['pub', null, 'gift_shop']);
// 설비 자리는 등급만큼. 꽉 차면 덮을 것을 고른다. 간판 규제 완화는 +1
const f0 = S(['mall_A2', '#', 'gift_shop', 'plaza', 'convention', '#', '#', 'terminus', '#', 'vault'], { fit: [['jumbo', 'neon_sign'], null, 'jumbo'] });
eq('설비 자리', [apply(ix, f0, { type: 'attach', tile: 0, fitting: 'famous' }).illegal ? 'illegal' : 'ok', apply(ix, f0, { type: 'attach', tile: 0, fitting: 'famous', drop: 'jumbo' }).fit[0], apply(ix, f0, { type: 'attach', tile: 2, fitting: 'famous' }).fit[2], apply(ix, { ...f0, perks: ['sign_dereg'] }, { type: 'attach', tile: 0, fitting: 'famous' }).fit[0]], ['illegal', ['famous', 'neon_sign'], ['famous'], ['jumbo', 'neon_sign', 'famous']]);
eq('같은 설비는 하나', !!apply(ix, f0, { type: 'attach', tile: 0, fitting: 'jumbo', drop: 'neon_sign' }).illegal, true);
// 지원 건물용 설비: 확성기는 겨냥하는 건물에, 비상 발전기는 지나갈 때 일하는 건물에, 야간 조명은 매출에 곱을 거는 건물에
eq('지원 건물용 설비', [3, 4, 7, 9].map(t => ['megaphone', 'generator', 'night_light'].map(f => (apply(ix, f0, { type: 'attach', tile: t, fitting: f }).illegal ? 0 : 1)).join('')), ['001', '000', '001', '101']);
eq('칸은 건물 사이에 끼워 넣지 못한다', [ok(apply(ix, S(['bar_A2', '#', null]), { type: 'addTile', pos: 1, special: null })), ok(apply(ix, S(['bar_A2', '#', null]), { type: 'addTile', pos: 2, special: 'rotary' }))], ['illegal', ['bar_A2', '#', null, null]]);
// 철거(되팔기): 재활용 센터(다른 모든 매장 배율 +0.5), 철거 업체(정비마다 처음 되파는 건물은 낸 값을 모두), 이전 등록소(설비를 옮긴다)
// 기념품 가게에 낸 값 2. 철거 업체가 있어 2장을 모두 돌려받는다
const b0 = S(['gift_shop', 'plaza', 'wrecker', 'recycling_center', 'relocation_office', 'pub', null], { fit: ['jumbo'] });
eq('철거', (() => { const r = apply(ix, b0, { type: 'demolish', tile: 0, transfer: { to: 5, fittings: ['jumbo'] } }); return [r.board[0], r.fit[5], r.grow[5], r.coupons, r.wreckerUsed]; })(), [null, ['jumbo'], 5, 2, true]);
// 광장에 낸 값 3. 철거 업체가 있어 3장
eq('지원 건물의 철거', (() => { const r = apply(ix, b0, { type: 'demolish', tile: 1 }); return [r.grow[0], r.grow[5], r.coupons]; })(), [5, 5, 3]);
eq('재활용 센터 자신의 철거', (() => { const r = apply(ix, b0, { type: 'demolish', tile: 3 }); return [r.grow[0], r.grow[5]]; })(), [0, 0]);
eq('철거 업체는 정비마다 한 번', (() => { let r = apply(ix, b0, { type: 'demolish', tile: 0 }); r = apply(ix, r, { type: 'demolish', tile: 5 }); const a = r.coupons; r = startPrep(ix, r, 1); r = apply(ix, r, { type: 'build', id: 'pub', gap: 0 }); r = apply(ix, r, { type: 'demolish', tile: 0 }); return [a, r.coupons]; })(), [3, 5]);   // 2(모두) + 1(절반) = 3. 다음 정비에 다시 2(모두)
eq('옮길 자리가 없으면', !!apply(ix, S(['gift_shop', 'relocation_office', 'pub'], { fit: ['jumbo', null, 'neon_sign'] }), { type: 'demolish', tile: 0, transfer: { to: 2, fittings: ['jumbo'] } }).illegal, true);
eq('빈 부지', ok(apply(ix, S(['gift_shop', 'pub']), { type: 'addTile', pos: 1, special: 'empty_lot' })), ['gift_shop', null, 'pub']);

// ── 웨이브의 끝과 시장 ──
// 대기업 사옥: 이전 매장(1등급)을 철거하고 다음 매장 배율 +3.0. 재활용 센터 +0.5. 대기업 사옥이 허는 것은 되파는 것이 아니다(상품권 0)
eq('대기업 사옥', (() => { const r = endWave(ix, S(['gift_shop', 'conglomerate_tower', 'pub', 'wrecker', 'recycling_center'])).state; return [r.board[0], r.grow[2], r.coupons]; })(), [null, 35, 0]);
eq('대기업 사옥 큰 매장은 헐지 않는다', endWave(ix, S(['mall_A2', '#', 'conglomerate_tower', 'pub'])).state.board, ['mall_A2', '#', 'conglomerate_tower', 'pub']);
// 증권 거래소: 상품권 1장을 내고 가장 큰 매장의 키운 배율을 두 배
eq('증권 거래소', (() => { const r = endWave(ix, S(['mall_A2', '#', 'stock_exchange', '#', '#'], { grow: [12], coupons: 3 })).state; return [r.grow[0], r.coupons]; })(), [24, 2]);
eq('증권 거래소 상품권이 없으면', endWave(ix, S(['mall_A2', '#', 'stock_exchange', '#', '#'], { grow: [12] })).state.grow[0], 12);
eq('증권 거래소 배율이 0이면', endWave(ix, S(['mall_A2', '#', 'stock_exchange', '#', '#'], { coupons: 3 })).state.coupons, 3);
eq('복권 판매점과 번 상품권', endWave(ix, S(['lottery'], { coupons: 1 }), { tip: 1, duty: 2, jar: 1 }).state.coupons, 7);
// 이자: 5장마다 1장, 2장까지. 둘째 웨이브의 정비부터. 은행이 있으면 4장까지
eq('이자', [startPrep(ix, S([], { coupons: 12 }), 2).coupons, startPrep(ix, S([], { coupons: 12 }), 1).coupons, startPrep(ix, S([], { coupons: 4 }), 2).coupons, startPrep(ix, S(['bank'], { coupons: 23 }), 2).coupons, interest(ix, S(['bank'], { coupons: 12 }))], [14, 12, 4, 27, 2]);
// 환전: 최소 환전액의 4배를 넘으면 6장. 후원(2배)을 하면 5장
const T2 = data.waves[1].minExchange;
eq('환전', (() => { const r = exchange(ix, S([]), 2, T2 * 4 + 80); return [r.pass, r.coupons, r.nextStepAt]; })(), [true, 6, T2 * 8]);
eq('기부한 뒤의 환전', (() => { const r = exchange(ix, S([]), 2, T2 * 4 + 80, 'sponsor'); return [r.donated, r.exchanged, r.coupons]; })(), [T2 * 2, T2 * 2 + 80, 5]);
eq('낼 수 있는 기부', donationOptions(ix, 2, T2 * 4 + 80).map(o => o.affordable), [true, true, false]);
eq('기부를 청하지 않는 웨이브', donationOptions(ix, 3, 1e15).map(o => o.affordable), [false, false, false]);
eq('쫓겨난다', exchange(ix, S([]), 2, T2 - 1).pass, false);
eq('지역 화폐 우대', exchange(ix, S([], { perks: ['local_currency'] }), 2, T2).coupons, 5);
eq('그린벨트 해제', grantPerk(ix, S(['gift_shop']), 'green_belt').cards, ['empty_lot', 'empty_lot']);
// 카드의 값: 매장과 설비 꾸러미 2, 지원 건물 3, 5, 7, 칸 5. 첫 정비는 반값(올림). 다시 뽑기는 1장부터 +1
const cards = [{ t: 'shop', id: 'pub' }, { t: 'fitpack', id: 'fitpack' }, { t: 'support', id: 'plaza' }, { t: 'support', id: 'terminus' }, { t: 'support', id: 'overpass' }, { t: 'lot', id: 'empty_lot' }, { t: 'tile', id: 'rotary' }];
eq('카드의 값', [cards.map(c => cardPrice(ix, c)), cards.map(c => cardPrice(ix, c, true)), [0, 1, 2].map(n => rerollPrice(ix, n)), emptyState(ix).coupons, emptyState(ix).board.length], [[2, 2, 3, 5, 7, 5, 5], [1, 1, 2, 3, 4, 3, 3], [1, 2, 3], 5, 12]);
eq('버스 노선과 관광객 유치', [sends(ix, S([], { perks: ['bus_route'] })), offerSize(ix, S([], { perks: ['tourism'] })), sends(ix, S([])), offerSize(ix, S([]))], [4, 4, 3, 3]);
// 웨이브: 키운 배율이 다음 드워프에게 이어진다. 10, 15 / 20, 25 (단골 명부 +0.5씩)
eq('웨이브', (() => { const r = runWave(ix, S(['gift_shop', 'regular_ledger']), [SHOPPER, SHOPPER]); return [r.perDwarf.map(x => x.sales), r.growAfter[0]]; })(), [[25, 45], 20]);

// ── 5.1: 되팔기 ──
// 낸 값의 절반(내림). 매장 2 → 1, 지원 건물 3 → 1, 5 → 2, 7 → 3
const r0 = S(['gift_shop', 'plaza', 'terminus', '#', 'overpass', '#', '#', null]);
eq('되팔기', [0, 1, 2, 4].map(t => apply(ix, r0, { type: 'demolish', tile: t }).coupons), [1, 1, 2, 3]);
eq('되파는 값', [0, 1, 2, 4].map(t => sellValue(ix, r0, t)), [1, 1, 2, 3]);
// 첫 구매 할인으로 1장에 산 매장은 0장. 3장에 산 2칸 지원 건물은 1장
eq('첫 구매 할인으로 산 건물', (() => { let r = apply(ix, S([null, null, null]), { type: 'build', id: 'pub', gap: 0, paid: 1 }); r = apply(ix, r, { type: 'build', id: 'terminus', gap: 1, paid: 3 }); return [r.paid, apply(ix, r, { type: 'demolish', tile: 0 }).coupons, apply(ix, r, { type: 'demolish', tile: 1 }).coupons]; })(), [[1, 3, 0], 0, 1]);
// 합친 매장은 들어간 카드의 값을 모두 더한다. 2 + 2 + 2 = 6 → 3장. 첫 구매 할인의 1 + 보통 2 = 3 → 1장
eq('합친 매장을 되판다', (() => { let r = apply(ix, S([null, null, null, null]), { type: 'build', id: 'pub', gap: 0 }); r = apply(ix, r, { type: 'merge', tile: 0, id: 'pub' }); r = apply(ix, r, { type: 'merge', tile: 0, id: 'dive_bar' }); return [r.board[0], r.paid[0], apply(ix, r, { type: 'demolish', tile: 0 }).coupons]; })(), ['bar_B3', 6, 3]);
eq('합친 매장의 낸 값', (() => { let r = apply(ix, S([null, null, null]), { type: 'build', id: 'pub', gap: 0, paid: 1 }); r = apply(ix, r, { type: 'merge', tile: 0, id: 'pub' }); return [r.paid[0], apply(ix, r, { type: 'demolish', tile: 0 }).coupons]; })(), [3, 1]);
eq('보드의 매장끼리 합치면', (() => { const r = apply(ix, S(['pub', 'pub', null], { paid: [1, 2] }), { type: 'merge', tile: 0, from: 1 }); return [r.board, r.paid[0]]; })(), [['bar_B2', '#', null], 3]);
// 바꿔 짓기도 되파는 것이다. 기념품 가게 2 → 1장
eq('바꿔 지으면', (() => { const r = apply(ix, S(['gift_shop', null]), { type: 'replace', tile: 0, id: 'pub' }); return [r.board[0], r.coupons, r.paid[0]]; })(), ['pub', 1, 2]);
// 철거 업체 자신은 절반이고, 철거 업체의 한 번을 쓰지 않는다
eq('철거 업체 자신', (() => { const r = apply(ix, S(['wrecker', 'gift_shop']), { type: 'demolish', tile: 0 }); return [r.coupons, r.wreckerUsed]; })(), [1, false]);
eq('되팔기 스위치를 끄면', apply(index(data, { resale: false }), S(['gift_shop', 'wrecker']), { type: 'demolish', tile: 0 }).coupons, 0);
// 옮겨도 낸 값은 건물을 따라간다
eq('옮기면 낸 값도', apply(ix, S(['terminus', '#', null, 'pub'], { paid: [3, null, null, 1] }), { type: 'swap', a: 0, b: 3 }).paid, [1, 0, 3, 0]);

// ── 5.1: 귀빈의 날 ──
// 무뚝뚝이의 날: 모든 드워프가 흥을 받지 않는다. 야외무대 4 + 기념품 가게 10 = 14, 두 바퀴 28. 귀빈은 3배라 84
eq('무뚝뚝이의 날', (() => { const r = runWave(ix, S(['outdoor_stage', 'gift_shop']), [PLAIN], 'stoic'); return [r.perDwarf.map(x => x.sales), r.guest.sales, r.waveSales]; })(), [[28], 84, 112]);
eq('귀빈이 없는 웨이브', runWave(ix, S(['outdoor_stage', 'gift_shop']), [PLAIN]).waveSales, 40);
eq('귀빈의 날 스위치를 끄면', runWave(index(data, { guestDay: false }), S(['outdoor_stage', 'gift_shop']), [PLAIN], 'stoic').perDwarf[0].sales, 40);
// 순례자의 날: 모든 드워프가 기본으로 1바퀴만 돈다. 느긋함도 1바퀴다
eq('순례자의 날', (() => { const r = runWave(ix, S(['gift_shop']), [SHOPPER, D(['쇼핑', '카페'], '운동', 'easygoing')], 'pilgrim'); return [r.perDwarf.map(x => [x.sales, x.laps]), r.guest.sales]; })(), [[[10, 1], [10, 1]], 30]);
// 미식가의 날: 모든 드워프가 좋아하지 않는 매장을 지나친다. 기념품 가게는 지나치고 펍 6 × 3 = 18, 두 바퀴 36
eq('미식가의 날', runWave(ix, S(['gift_shop', 'pub']), [DRINKER], 'gourmet').perDwarf[0].sales, 36);
// 감사관의 날: 모든 드워프가 가장 큰 매장을 지나친다. 기념품 가게 10씩 두 바퀴
eq('감사관의 날', runWave(ix, S(['mall_A2', '#', 'gift_shop']), [NEUTRAL], 'auditor').perDwarf[0].sales, 20);
// 귀빈의 보상: 넘기면 후보 하나는 늘, 귀빈의 추가 바퀴마다 하나 더, 셋까지. 아홉째 웨이브에는 없다
eq('귀빈의 보상', [[3, 0], [3, 1], [6, 2], [6, 5], [9, 2], [2, 3]].map(([w, x]) => guestReward(ix, w, x)), [1, 2, 3, 3, 0, 0]);

// ── 5.1: 야간 조명이 듣는 곱 건물 넷 ──
eq('곱 건물에는 야간 조명이 달린다', ['hall_of_fame', 'event_booth', 'night_opening', 'stamp_tour', 'convention', 'bank'].map(id => (apply(ix, S(['gift_shop', id, id === 'stamp_tour' || id === 'convention' ? '#' : null, id === 'convention' ? '#' : null]), { type: 'attach', tile: 1, fitting: 'night_light' }).illegal ? 0 : 1)), [1, 1, 1, 1, 0, 0]);
// 명예의 전당: 기념품 가게 II 40 × 2 = 80. 놀이방으로 만족도 +2씩, 셋째 바퀴(추가)에 ×2가 ×4 = 160
eq('야간 조명과 명예의 전당', run(S(['mall_A2', '#', 'hall_of_fame'], { fit: ['playroom', null, 'night_light'] }), SHOPPER), [320, 3, 3]);
// 이벤트 부스: 3번째 이용마다 ×4. 단골 손님으로 두 번씩. 10, 10 / 40, 10 / 10, 80(추가 바퀴라 ×8)
eq('야간 조명과 이벤트 부스', run(S(['regular_customer', 'gift_shop', 'event_booth'], { fit: [null, null, 'night_light'] }), SHOPPER), [160, 3, 3]);
// 야간 개장: 추가 바퀴에만 열고 ×3이 ×6. 앞의 가게 20씩 세 바퀴, 뒤의 가게는 셋째 바퀴에 60을 두 번
eq('야간 조명과 야간 개장', run(S(['regular_customer', 'gift_shop', 'night_opening', 'gift_shop'], { fit: [null, null, 'night_light'] }), SHOPPER), [180, 3, 5]);
// 스탬프 투어: 업종 넷(운동, 술집, 공연, 카페)을 이용하고 지나면 ×6. 6 + 2 + 4 + 6 = 18, 기념품 가게 16 × 6 = 96. 셋째 바퀴(추가)는 ×12라 192
eq('야간 조명과 스탬프 투어', run(S(['swimming_pool', 'dive_bar', 'outdoor_stage', 'coffee_shop', 'stamp_tour', '#', 'gift_shop'], { fit: [null, null, null, null, 'night_light'] }), D(['쇼핑', '공연'], '식당')), [438, 3, 3]);

console.log(`손으로 셈한 사례: 통과 ${pass} / ${pass + fail}`);
if (fail) process.exit(1);
