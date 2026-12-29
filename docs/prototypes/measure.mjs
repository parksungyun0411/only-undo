// 시제품 비교에 쓴 숫자를 다시 뽑는다: node docs/prototypes/measure.mjs
import { run, subsets, D } from './undo.mjs'
import { play } from './comparator.mjs'
import { survive } from './trail.mjs'

let s = 20261229
const rnd = (n) => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return (s >>> 8) % n }
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]] } return a }
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length

// A: 같은 방향 줄 중 "어느 것"을 지우느냐가 결말을 가르는 판의 비율.
// 빈 판에서는 덧셈처럼 순서가 상관없어서 0 이 나와야 하고, 0 이면 퍼즐이 아니라 산수다.
const size = 7, pad = 8
const board = (cells) => {
  const m = Array.from({ length: size }, () => Array.from({ length: size }, () => cells[rnd(cells.length)]))
  m[3][3] = 'S'
  return m.map((r) => r.join(''))
}
const open = Array.from({ length: size + 2 * pad }, (_, y) => '.'.repeat(size + 2 * pad).replace(/./g, (c, x) => (x === pad + 3 && y === pad + 3 ? 'S' : c)))
const matters = (rows, tape) => Object.keys(D).some((d) => {
  const ends = subsets(tape.length, 1).filter(([i]) => tape[i] === d).map((u) => { const r = run(rows, tape, new Set(u)); return `${r.x},${r.y}` })
  return new Set(ends).size > 1
})
for (const [name, make] of [['빈 판', () => open], ['벽만', () => board('....##')], ['벽과 구덩이', () => board('....##o')]]) {
  let hit = 0
  for (let t = 0; t < 1000; t++) if (matters(make(), Array.from({ length: 12 }, () => 'RLUD'[rnd(4)]))) hit++
  console.log(`A 어느 줄을 지우느냐가 결말을 가르는 판(${name}): ${(hit / 10).toFixed(1)}%`)
}

// B: "목표 카드만 늘 작다고 답하고 나머지는 사실대로" 라는 한 가지 전략의 성공률.
let win = 0, n = 2000
for (let t = 0; t < n; t++) {
  const c = shuffle([1, 2, 3, 4, 5, 6, 7]), goal = 4 + rnd(4)
  if (play(c, (a, b) => (a === goal ? true : b === goal ? false : a < b)).result[0] === goal) win++
}
console.log(`B 한 가지 전략의 성공률: ${win}/${n}`)

// C: 벽에 붙어 걷기 전략과 아무 최단 경로.
const hug = (a) => a
console.log(`C 7×7 에서 위쪽 벽에 붙어 걷기: ${survive(7, hug)}번(이론상 최대 7번), 무작위 최단 경로: 평균 ${mean(Array.from({ length: 300 }, () => survive(7, shuffle))).toFixed(2)}번`)
