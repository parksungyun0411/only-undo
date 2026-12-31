// 본편 40판. 가장 최근의 패배(40번)에서 시작해 첫 패배(1번)까지 거슬러 올라간다.
// 앞부분의 설명용 판은 손으로 만들었고, 나머지는 tools/mine.mjs 가 찾은 후보에서 골랐다.
// 풀이가 있는지, 적힌 횟수보다 적게는 못 푸는지는 tests/levels.test.js 가 전수 탐색으로 확인한다.

export const CHAPTERS = [
  {
    id: 'walk',
    levels: [
      { k: 1, map: ['S..F.'], tape: 'R R R R' },
      { k: 1, map: ['S....', '.o...', '..F..'], tape: 'R D R D D' },
      { k: 1, map: ['F#S', '...', '...'], tape: 'D L D L U R' },
      { k: 2, map: ['...', '.#S', 'F.#'], tape: 'L U D D L L D D' },
      { k: 2, map: ['F..', 'o..', 'S..'], tape: 'D U D U D R U U L' },
      { k: 2, map: ['F...', '..o.', '...S'], tape: 'R L R U L U L U' },
      { k: 3, map: ['F..', '.o.', '...', '..S', '...'], tape: 'D D U L U D U D U L L' },
      { k: 3, map: ['....', '.o.S', '.Fo.'], tape: 'U D L L D L D D R D L' },
    ],
  },
  {
    id: 'undo',
    levels: [
      { k: 1, map: ['S..F.'], tape: 'R R R ~2' },
      { k: 1, map: ['.S.', '.o.', '..F'], tape: 'L D D R ~1 R' },
      { k: 1, map: ['S..', 'o..', '..F'], tape: 'R D ~1 R ~2 ~5 R D' },
      { k: 2, map: ['o..', 'S..', 'o.F', '...'], tape: 'D R ~2 D U R ~4 R D D' },
      { k: 2, map: ['..F', '#..', 'S#.', '...'], tape: 'D U R L ~4 R ~1 U U U' },
      { k: 2, map: ['..F', 'o..', 'S..'], tape: 'D D U R U R U ~4 ~6 ~2 R' },
      { k: 3, map: ['...F.', 'o.#..', 'S....'], tape: 'D U L D R R R U ~3 ~7 R U ~12 ~13' },
    ],
  },
  {
    id: 'crack',
    levels: [
      { k: 1, map: ['....', '.S%.', '..F.'], tape: 'R U L D R R D' },
      { k: 2, map: ['..S', '.o.', '%F#'], tape: 'D D U D D L L D D R' },
      { k: 2, map: ['..%.', 'S#..', '....', '..oF'], tape: 'U D R D R D U R D D' },
      { k: 2, map: ['.So.', '%...', '...F'], tape: 'R L D R U D L R D R' },
      { k: 3, map: ['S.oF', '.o..', '....', '.%..'], tape: 'D U U D U R D R U R U U' },
      { k: 3, map: ['....', '..S.', '.o.o', '..#F', '...%'], tape: 'L R U L D D R D R L R U' },
    ],
  },
  {
    id: 'box',
    levels: [
      { k: 1, map: ['.SB.', '#oF.'], tape: 'L D R R L D' },
      { k: 1, map: ['FoB.', '.o.S'], tape: 'U R L D L L L' },
      { k: 2, map: ['...', 'BFB', '.o.', '..S'], tape: 'U R D U L L R U U R' },
      { k: 2, map: ['..#.', 'FBoS', '...B', '....'], tape: 'U D L U L L U U U D' },
      { k: 3, map: ['....', '.F..', '.B..', 'o..B', 'S...'], tape: 'D L L U U U R U U U D U' },
      { k: 3, map: ['....F', '.....', '.Boo.', 'S.Bo.'], tape: 'D U R R R R R U D U L U' },
    ],
  },
  {
    id: 'twin',
    levels: [
      { k: 1, map: ['.FT', 'FS.', 'o..'], tape: 'L R D U D L' },
      { k: 1, map: ['FTo', '.#F', '..S'], tape: 'U L D U R U' },
      { k: 2, map: ['...o', '...F', 'ST#F'], tape: 'U D R R D R U D R' },
      { k: 2, map: ['.o.', '..T', '..S', '..o', 'F..'], tape: 'R D L U L D D D L' },
      { k: 3, map: ['F.S', '.oT', '.#F', '...'], tape: 'D U D L U R U D L D L' },
    ],
  },
  {
    id: 'clock',
    levels: [
      { k: 1, map: ['S^.', 'F..'], tape: 'R R D L R L D' },
      { k: 2, map: ['..F.', '....', '..S.', '.^.#'], tape: 'R L D L L R U U R R' },
      { k: 2, map: ['.#.', 'S..', '.#F', '..v'], tape: 'R L R D D D R R L U' },
      { k: 2, map: ['.....', '#.vF.', '...oS', '.....'], tape: 'L U L L L D L U R R' },
    ],
  },
  {
    id: 'mix',
    levels: [
      { k: 2, map: ['.BS.', '.F<.', '....', '....'], tape: 'L U D D D R U U R L' },
      { k: 3, map: ['..SF', 'F#B.', '...o', '..T.', '....'], tape: 'D U L L R U U U R ~1 R' },
      { k: 3, map: ['S...o', 'FB.T.', '.%.#.', '....F'], tape: 'U U R D D L ~1 U D ~6 R U L D' },
      // 마지막 판의 지도는 첫 판과 같다. 달라진 것은 기록뿐이다.
      { k: 3, map: ['S..F.'], tape: 'R R L L ~2 ~3 L ~1 ~5 ~9 R ~10' },
    ],
  },
]

const flat = CHAPTERS.flatMap((c) => c.levels.map((def) => def))

/** 플레이 순서대로. id 는 "몇 번째 패배"인지라서 40 에서 1 로 줄어든다. */
export const LEVELS = flat.map((def, i) => ({ ...def, id: flat.length - i }))

/** 이 판을 처음 보는 사람에게 필요한 설명. 본편에서 그 설명이 나오는 판의 번호로 돌려준다(40 은 규칙 자체). */
export function lessons({ map, tape }) {
  const has = (glyphs) => glyphs.split('').some((c) => map.join('').includes(c))
  const undoes = tape.split(' ').map((token) => token.startsWith('~') && Number(token.slice(1)) - 1)
  return [
    [40, true],
    [39, has('o%')],
    [32, tape.includes('~')],
    [30, undoes.some((at) => at !== false && undoes[at] !== false)],
    [25, has('%')],
    [19, has('B')],
    [18, has('B') && has('o%')],
    [13, has('T')],
    [10, has('T') && map.join('').split('F').length === 2],
    [8, has('<>^v')],
  ].filter(([, needed]) => needed).map(([id]) => id)
}

/** 오늘의 패배. 요일마다 나오는 장치가 정해져 있고, 토요일과 일요일은 세 개를 되돌린다. */
const WEEK = [
  { w: 5, h: 5, moves: 8, k: 3, harm: 1, twin: 1, hard: true }, // 일
  { w: 5, h: 5, moves: 6, k: 2, hard: true }, // 월
  { w: 5, h: 5, moves: 6, k: 2, harm: 1, decoy: 1, hard: true }, // 화
  { w: 5, h: 5, moves: 8, k: 2, crack: 6, hard: true }, // 수
  { w: 5, h: 5, moves: 7, k: 2, twin: 1, hard: true }, // 목
  { w: 5, h: 5, moves: 8, k: 2, box: 2, hard: true }, // 금
  { w: 5, h: 5, moves: 9, k: 3, crack: 5, hard: true }, // 토
]

/** 'YYYY-MM-DD' → 그날의 씨앗과 생성 조건 */
export const dailySpec = (date) => ({ seed: `daily ${date}`, spec: WEEK[new Date(`${date}T00:00:00Z`).getUTCDay()] })

const ENDLESS = [
  { w: 4, h: 4, moves: 5, k: 1 },
  { w: 5, h: 4, moves: 5, k: 1, harm: 1 },
  { w: 5, h: 4, moves: 6, k: 1, box: 1 },
  ...WEEK.slice(1, 6),
  { w: 5, h: 5, moves: 7, k: 2, clock: 1, hard: true },
  WEEK[6],
  WEEK[0],
  { w: 5, h: 5, moves: 7, k: 3, harm: 1, decoy: 1, chain: 1, hard: true },
]

/** 끝없는 패배의 n 번째 판(0부터). 처음 셋은 몸풀기고, 그 뒤로는 나머지를 돌아가며 낸다. */
export function endlessSpec(run, n) {
  const spec = n < ENDLESS.length ? ENDLESS[n] : ENDLESS[3 + ((n - 3) % (ENDLESS.length - 3))]
  return { seed: `endless ${run} ${n}`, spec }
}
