// 지나온 길과 그 옆에 적을 번호의 자리를 정한다. 화면을 모르는 계산이라서 모든 판을 테스트로 확인할 수 있다.
import { DIRS } from './engine.js'

export const C = 48 // 한 칸의 크기
export const MARGIN = 6 // 지도 바깥에 두는 여백
export const FONT = 9.5
const DIGIT = 0.62 * FONT
const DOT = 0.36 * FONT
const LINE = 8 // 번호 한 줄의 높이
const REACH = 34 // 길의 가운데에서 이만큼 안에서만 자리를 찾는다

export const center = (w, at) => [(at % w) * C + C / 2, Math.floor(at / w) * C + C / 2]

/** 두 말이 겹쳐 서면 둘 다 보이도록 조금씩 비켜 그린다. */
export const shift = (pieces, i) => (pieces.length > 1 && pieces[0] === pieces[1] ? [[-6, -4], [6, 5]][i] : [0, 0])

/** 지나온 길을 "어느 말이 어느 칸에서 어느 쪽으로"로 묶는다. 같은 길을 여러 번 지났으면 번호가 여러 개다. */
export function legs(level, run) {
  const found = new Map()
  run.frames.forEach(({ entry, state }, f) => {
    if (!f) return
    const dir = level.tape[entry].move
    state.pieces.forEach((to, p) => {
      const from = run.frames[f - 1].state.pieces[p]
      const key = `${p} ${from} ${dir} ${from === to}`
      if (!found.has(key)) {
        const [x, y] = center(level.w, from)
        const [dx, dy] = DIRS[dir]
        const [sx, sy] = [-dy * 9, dx * 9] // 오가는 길이 겹치지 않게 진행 방향의 오른쪽으로 비킨다
        const reach = from === to ? 20.5 : C - 15 // 말에 가리지 않게 말의 테두리 밖에서만 긋는다
        const along = (d, side) => [x + sx + dx * d - dy * side, y + sy + dy * d + dx * side]
        const tip = from === to ? [along(reach, -6), along(reach, 6)] : [along(reach - 5, -4), along(reach - 5, 4)] // 막힌 표시의 가로대, 또는 화살촉
        found.set(key, { p, bump: from === to, lines: [], a: along(15, 0), b: along(reach, 0), tip })
      }
      found.get(key).lines.push(entry)
    })
  })
  return [...found.values()]
}

export const textWidth = (lines) => lines.reduce((sum, i) => sum + String(i + 1).length * DIGIT, 0) + (lines.length - 1) * DOT

/** 번호 n 개를 1줄, 2줄, … 로 나누는 방법들 */
function layouts(lines) {
  return Array.from({ length: Math.min(lines.length, 4) }, (_, i) => {
    const per = Math.ceil(lines.length / (i + 1))
    const rows = []
    for (let j = 0; j < lines.length; j += per) rows.push(lines.slice(j, j + per))
    return { rows, w: Math.max(...rows.map(textWidth)), h: rows.length * LINE }
  })
}

export const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
const square = ([x, y], half) => ({ x: x - half, y: y - half, w: half * 2, h: half * 2 })
/** 상자와 원이 겹치는 깊이 */
export const depth = (box, [x, y], r) => Math.max(0, r - Math.hypot(x - Math.max(box.x, Math.min(x, box.x + box.w)), y - Math.max(box.y, Math.min(y, box.y + box.h))))
/** 상자와, 가로나 세로로만 뻗은 선분 사이의 거리 */
function away(box, [a, b]) {
  const [x1, x2, y1, y2] = [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])]
  return Math.hypot(Math.max(0, x1 - box.x - box.w, box.x - x2), Math.max(0, y1 - box.y - box.h, box.y - y2))
}
const gap = (box, { a, b, tip }) => Math.min(away(box, [a, b]), away(box, tip))

/** 번호가 피해야 할 것들. 말과 벽은 꼭, 나머지는 되도록 피한다. */
export function obstacles(level, run) {
  const { cells, pieces, boxes, clocks } = run.frames.at(-1).state
  const at = (pos) => center(level.w, pos)
  return {
    pieces: pieces.map((pos, i) => { const [x, y] = at(pos); const [sx, sy] = shift(pieces, i); return { round: i === 0, at: [x + sx, y + sy] } }),
    walls: cells.flatMap((c, pos) => (c === '#' ? [square(at(pos), 22)] : [])),
    soft: [
      ...cells.flatMap((c, pos) => (c === 'F' ? [square(at(pos), 17)] : c === 'o' ? [square(at(pos), 14)] : [])),
      ...boxes.map((pos) => square(at(pos), 18)),
      ...clocks.map((c) => square(at(c.at), 16)),
    ],
  }
}

/** 번호 묶음마다 자리를 하나씩 정한다. 돌려주는 rows 는 줄마다의 번호, x y w h 는 차지하는 네모다. */
export function placeLabels(level, run) {
  const all = legs(level, run)
  const { pieces, walls, soft } = obstacles(level, run)
  const board = { x: -MARGIN, y: -MARGIN, w: level.w * C + MARGIN * 2, h: level.h * C + MARGIN * 2 }
  const spots = all.filter((leg) => leg.p === 0).map((leg) => {
    const [mx, my] = [(leg.a[0] + leg.b[0]) / 2, (leg.a[1] + leg.b[1]) / 2]
    const list = []
    for (const { rows, w, h } of layouts(leg.lines)) {
      for (let cx = mx - REACH; cx <= mx + REACH; cx += 2) {
        for (let cy = my - REACH; cy <= my + REACH; cy += 2) {
          const box = { rows, x: cx - w / 2, y: cy - h / 2, w, h }
          if (box.x < board.x || box.y < board.y || box.x + w > board.x + board.w || box.y + h > board.y + board.h) continue
          const own = gap(box, leg)
          let cost = own * 5 + rows.length * 3 + Math.hypot(cx - mx, cy - my) * 0.2
          if (own < 2) cost += 40 * (2 - own)
          for (const other of all) {
            if (other === leg) continue
            const d = gap(box, other)
            if (d < 1.5) cost += 30
            if (other.p === 0 && d < own) cost += 18 // 남의 길에 더 가까우면 헷갈린다
          }
          for (const { round, at } of pieces) cost += 400 * (round ? depth(box, at, 16.2) : overlap(box, square(at, 15.2)))
          for (const wall of walls) cost += 30 * overlap(box, wall)
          for (const thing of soft) cost += 1.5 * overlap(box, thing)
          list.push({ cost, box })
        }
      }
    }
    return list.sort((p, q) => p.cost - q.cost)
  })
  // 자리가 가장 빠듯한 묶음부터 놓고, 서로 비켜 주며 더 나아지지 않을 때까지 되풀이한다.
  const order = spots.map((_, i) => i).sort((i, j) => spots[j][0].cost - spots[i][0].cost)
  const chosen = new Array(spots.length).fill(null)
  for (let round = 0, moved = true; moved && round < 12; round++) {
    moved = false
    for (const i of order) {
      let best = null
      for (const { cost, box } of spots[i]) {
        if (best && cost >= best.cost) break
        const near = { x: box.x - 4, y: box.y - 3, w: box.w + 8, h: box.h + 6 } // 붙어 있으면 한 묶음으로 읽힌다
        const total = chosen.reduce((sum, other, j) => sum + (other && j !== i ? 60 * overlap(box, other) + 1.5 * overlap(near, other) : 0), cost)
        if (!best || total < best.cost) best = { cost: total, box }
      }
      if (best.box !== chosen[i]) { chosen[i] = best.box; moved = true }
    }
  }
  return chosen
}
