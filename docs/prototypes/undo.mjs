// 시제품 A: 앞사람의 조작 기록에서 줄을 지워 결과를 바꾼다.
export const D = { R: [1, 0], L: [-1, 0], U: [0, -1], D: [0, 1] }
export const ARROW = { R: '→', L: '←', U: '↑', D: '↓' }
export function run(map, tape, undone = new Set()) {
  let y = map.findIndex((r) => r.includes('S')), x = map[y].indexOf('S')
  const path = [[x, y]]
  for (let i = 0; i < tape.length; i++) {
    if (undone.has(i)) continue
    const nx = x + D[tape[i]][0], ny = y + D[tape[i]][1]
    if ((map[ny]?.[nx] ?? '#') !== '#') [x, y] = [nx, ny]
    path.push([x, y])
    if (map[y][x] === 'o') return { end: 'pit', x, y, path }
  }
  return { end: map[y][x] === 'F' ? 'win' : 'off', x, y, path }
}
export function subsets(n, k) {
  const out = []
  const go = (s, a) => { if (a.length === k) return out.push(a); for (let i = s; i < n; i++) go(i + 1, [...a, i]) }
  go(0, [])
  return out
}
export const LEVELS = [
  { k: 1, map: ['S..F.'], tape: 'RRRR' },
  { k: 1, map: ['S....', '.o...', '..F..'], tape: 'RDRDD' },
  { k: 2, map: ['S...#', '.#...', '..o..', '...F.'], tape: 'RLRDURDD' },
  { k: 3, map: ['S..#.', '.#...', '..o..', '#...F', '..#..'], tape: 'URRDRLLDRDU' },
]
