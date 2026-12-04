// 욜로드워프 데모 6.0: 손으로 셈한 사례. node yolodwarf6_hand_check.mjs
// 앞의 넷은 데모 1과 같은 값이 나오는지(되돌아가지 않았는지), 나머지는 6.0에서 바뀐 곳이다.
import { readFileSync } from 'node:fs';
import { makeEngine, createGame } from './reference_engine6.mjs';
const data = JSON.parse(readFileSync(new URL('../../data/yolodwarf6_data.json', import.meta.url), 'utf8'));
const E = makeEngine(data);
const board = spec => { const b = new Array(12).fill(null); for (const [i, n] of Object.entries(spec)) b[+i] = n; return b; };
const run = (spec, dwarf, g = 0, trait = null) => { const r = E.simulateDwarf(E.prepareBoard(board(spec)), dwarf, g, { trait }); return [r.income, r.laps]; };
let ok = 0, bad = 0;
const eq = (name, got, want) => { const a = JSON.stringify(got), b = JSON.stringify(want); if (a === b) ok++; else { bad++; console.log(`✗ ${name}: ${a} (기대 ${b})`); } };

// ── 데모 1과 같은가 (Claude가 데모 1을 해 보며 화면에서 본 값)
eq('1 극장과 기념품 가게, 릴카', run({ 0: '극장', 1: '기념품 가게' }, '반짝이 릴카'), [63, 3]);   // 바퀴마다 8 + (10 + 3) = 21. 만족도 2씩 → 3바퀴
const B2 = { 0: '야외무대', 1: '축제 본부', 2: '보석상', 3: '회전문', 10: '헬스장', 11: '네온사인' };
eq('2 축제 본부의 보드, 하겐 g=0', run(B2, '새벽산책 하겐', 0), [139, 2]);
eq('3 같은 보드, 솔베 g=2', run(B2, '굿즈 솔베', 2), [554, 4]);
eq('4 같은 보드, 릴카 g=6', run(B2, '반짝이 릴카', 6), [922, 4]);

// ── 특성
const B3 = { 0: '야외무대', 1: '보석상' };   // 야외무대 4(흥 +2), 보석상 12 + 흥 × 8
eq('5 특성 없음: 바퀴마다 4 + 28', run(B3, '삼두 브롬'), [64, 2]);
eq('6 들뜸: 바퀴를 시작할 때 흥 2 → 4 + (12 + 32)', run(B3, '삼두 브롬', 0, 'cheerful'), [96, 2]);
eq('7 느긋함: 기본 3바퀴', run(B3, '삼두 브롬', 0, 'easygoing'), [96, 3]);
eq('8 배고픔: 국숫집 4 + 허기 2 × 4', run({ 0: '국숫집' }, '덩실 스벤', 0, 'hungry'), [24, 2]);
eq('9 든든함: 포만감 2로 시작. 국숫집 하나는 이용한다', run({ 0: '국숫집' }, '덩실 스벤', 0, 'well_fed'), [8, 2]);
eq('10 든든함: 둘째 국숫집은 포만 상태라 지나친다', run({ 0: '국숫집', 1: '국숫집' }, '덩실 스벤', 0, 'well_fed'), [8, 2]);
eq('11 술기운: 취기 2로 시작. 호프집 뒤의 헬스장은 지나친다', run({ 0: '호프집', 1: '헬스장' }, '반짝이 릴카', 0, 'tipsy'), [12, 2]);
eq('12 술기운 없이는 이용한다', run({ 0: '호프집', 1: '헬스장' }, '반짝이 릴카'), [28, 2]);
eq('13 느긋함과 추가 바퀴: 셋째 바퀴까지 기본, 그 뒤에 만족도를 낸다', run({ 0: '극장', 1: '기념품 가게' }, '반짝이 릴카', 0, 'easygoing'), [84, 4]);   // 3바퀴 뒤 만족도 6 ≥ 3 → 넷째, 그 뒤 3 + 2 = 5 < 6

// ── 꽃밭
eq('14 꽃밭: 휴식 건물 모두 요금 +12', run({ 0: '공원', 1: '여관', 2: '꽃밭' }, '삼두 브롬'), [68, 2]);   // (0 + 12) + (10 + 12) = 34
eq('15 꽃밭: 휴게소와 요가원도', E.prepareBoard(board({ 0: '휴게소', 1: '요가원', 2: '꽃밭', 3: '국숫집' })).fee.slice(0, 4), [16, 16, 0, 4]);

// ── 진행: 난이도, 새로고침, 철거, 이어 하기, 특성 나누기
const g = createGame(data, { seed: 'HAND6', difficulty: 'hard' });
eq('16 어려움의 목표', [0, 1, 2, 3, 4].map(g.targetAt), [60, 400, 1300, 4000, 11000]);
eq('17 여섯째부터는 두 배씩', [5, 6, 7].map(g.targetAt), [22000, 44000, 88000]);
eq('18 새로고침의 처음 값은 난이도와 상관없다', [0, 1, 2, 3, 4, 5, 6].map(w => g.engine.refreshCost(w, 0)), [3, 17, 50, 120, 250, 500, 1000]);
eq('19 누를 때마다 두 배', [0, 1, 2].map(k => g.engine.refreshCost(1, k)), [17, 34, 68]);
eq('20 특성은 열 마리, 특성마다 둘', [Object.keys(g.state.traits).length, ...data.traits.map(t => Object.values(g.state.traits).filter(x => x === t.id).length)], [10, 2, 2, 2, 2, 2]);
const g2 = createGame(data, { seed: 'HAND6', difficulty: 'hard' });
eq('21 같은 씨앗이면 같은 드워프가 같은 특성', g.state.traits, g2.state.traits);
eq('22 특성을 끄면 아무도 없다', Object.keys(createGame(data, { seed: 'HAND6', traits: false }).state.traits).length, 0);
g.begin(); g.build(0, 0);
eq('23 철거: 정비 때 된다. 건설 횟수는 돌아오지 않는다', [g.demolish(0), g.state.board[0], g.state.buildsLeft], [true, null, 1]);
eq('24 빈 칸은 철거할 수 없다', g.demolish(5), false);
g.startWave();
eq('25 웨이브 중에는 철거할 수 없다', g.demolish(0), false);
// 이어 하기: 보통에서 돈을 넉넉히 쥐여 주고 다섯째를 넘긴다
const h = createGame(data, { seed: 'HAND6' }); h.begin(); h.state.money = 100000;
for (let w = 0; w < 5; w++) { h.startWave(); while (h.state.phase === 'pick') h.send(0); if (w < 4) h.proceed(); }
eq('26 다섯째를 넘은 판정', [h.state.phase, h.state.judge.cleared], ['judge', true]);
eq('27 이어 하면 여섯째 웨이브의 정비', [h.continueRun(), h.state.phase, h.state.wave, h.state.endless, h.target()], [true, 'prep', 5, true, 10000]);
h.state.money = 0; h.startWave(); while (h.state.phase === 'pick') h.send(0); h.proceed();
eq('28 이어 하다 모자라도 결과는 클리어', [h.state.phase, h.state.outcome, h.state.cleared], ['over', 'clear', true]);
const k = createGame(data, { seed: 'HAND6' }); k.begin(); k.state.money = 100000;
for (let w = 0; w < 5; w++) { k.startWave(); while (k.state.phase === 'pick') k.send(0); k.proceed(); }
eq('29 이어 하지 않으면 클리어로 끝', [k.state.phase, k.state.outcome], ['over', 'clear']);
// ── 이름과 글 (11-24의 확정안)
const names = data.buildings.map(b => b.name), texts = data.buildings.map(b => b.text).join(' ');
eq('30 건물 46채, 이름이 겹치지 않는다', [names.length, new Set(names).size], [46, 46]);
eq('31 옛 용어가 글에 남지 않았다', ['허기짐', '취함', '배부', '받지 않', '낸 돈', '장사 건물', '종류', '상점', '2배', '5배', '하나당'].filter(w => texts.includes(w)), []);
eq('32 바뀐 이름 열셋은 옛 이름을 갖고 있다', data.buildings.filter(b => b.oldName).length, 13);
eq('33 업종 이름은 쇼핑', [data.kinds.some(k => k.name === '상점'), data.dwarves.some(d => d.likes.includes('상점') || d.dislikes === '상점'), data.buildings.find(b => b.name === '보석상').kinds], [false, false, ['쇼핑']]);
eq('34 공방(옛 창고)은 쇼핑에 듣는다', E.prepareBoard(board({ 0: '기념품 가게', 1: '공방' })).fee[0], 16);
eq('35 발전소(옛 변전소)는 옆의 지원 건물을 한 번 더', E.prepareBoard(board({ 0: '기념품 가게', 1: '광고탑', 2: '발전소' })).fee[0], 20);
console.log(bad ? `틀린 사례 ${bad}개 (맞은 것 ${ok}개)` : `손 사례 ${ok}개가 모두 맞는다`);
process.exit(bad ? 1 : 0);
