// 지도를 SVG 로 그린다. 상태를 받아 그리기만 하고 규칙은 모른다.
import { DIRS } from './engine.js'
import { TURN, svg } from './dom.js'

const C = 48
const xy = (w, at) => [(at % w) * C + C / 2, Math.floor(at / w) * C + C / 2]
const place = (w, at) => { const [x, y] = xy(w, at); return `translate(${x}px, ${y}px)` }

const wall = () => svg('g', { class: 'wall' },
  svg('rect', { x: -22, y: -22, width: 44, height: 44, rx: 3 }),
  svg('path', { d: 'M-22 -6L-6 -22M-22 10L10 -22M-14 22L22 -14M2 22L22 2' }))
// 구멍은 종이가 뚫린 자리라서 책상이 비친다
const hole = () => svg('g', { class: 'hole' }, svg('circle', { r: 18 }), svg('path', { d: 'M-15 -6a16 16 0 0 1 30 0', class: 'lip' }))
const crack = () => svg('g', { class: 'crack' }, svg('circle', { r: 18 }), svg('path', { d: 'M-12 -7l8 5-3 7 9 2 2 7M-4 -2l8-7 6 3' }))
const flag = () => svg('g', { class: 'flag' }, svg('path', { class: 'pole', d: 'M-9 19V-19' }), svg('path', { class: 'cloth', d: 'M-9 -19L15 -12L-9 -4Z' }), svg('path', { class: 'pole', d: 'M-15 19h12' }))
const box = () => svg('g', { class: 'box' }, svg('rect', { x: -17, y: -17, width: 34, height: 34, rx: 2 }), svg('path', { d: 'M-17 -17L17 17M17 -17L-17 17' }))
const saw = () => svg('g', { class: 'saw' },
  svg('path', { d: Array.from({ length: 16 }, (_, i) => { const r = i % 2 ? 12.5 : 19; const a = (i * Math.PI) / 8; return `${i ? 'L' : 'M'}${(r * Math.cos(a)).toFixed(1)} ${(r * Math.sin(a)).toFixed(1)}` }).join('') + 'Z' }),
  svg('path', { class: 'aim', d: 'M-6 -5L7 0L-6 5Z' }))
const piece = (i) => svg('g', { class: `piece piece${i}` }, svg('g', { class: 'body' },
  i === 0 ? svg('circle', { r: 15 }) : svg('rect', { x: -14, y: -14, width: 28, height: 28, rx: 4 }),
  svg('g', { class: 'alive' }, svg('circle', { class: 'eye', cx: -5, cy: -3, r: 2 }), svg('circle', { class: 'eye', cx: 5, cy: -3, r: 2 }), svg('path', { class: 'mouth', d: 'M-5 6h10' })),
  svg('g', { class: 'happy' }, svg('path', { d: 'M-8 -2l3-3 3 3M2 -2l3-3 3 3M-6 4a6 5 0 0 0 12 0' })),
  svg('g', { class: 'dead' }, svg('path', { d: 'M-8 -6l5 5M-3 -6l-5 5M3 -6l5 5M8 -6l-5 5M-5 8q5-5 10 0' }))))

export function createBoard(level) {
  const { w, h } = level
  const layer = (cls) => svg('g', { class: cls })
  const [ground, trail, things, actors] = ['ground', 'trail', 'things', 'actors'].map(layer)
  const root = svg('svg', { class: 'board', viewBox: `-4 -4 ${w * C + 8} ${h * C + 8}`, role: 'img' }, ground, trail, things, actors)
  root.style.setProperty('--w', w)
  root.style.setProperty('--h', h)

  const at = (node, pos) => { node.style.transform = place(w, pos); return node }
  const pieces = level.start.pieces.map((pos, i) => at(piece(i), pos))
  let shownCells = null
  let boxes = []
  let saws = []

  function drawGround(cells) {
    if (cells === shownCells) return
    shownCells = cells
    ground.replaceChildren(
      ...cells.map((c, pos) => at(svg('rect', { class: 'cell', x: -C / 2, y: -C / 2, width: C, height: C }), pos)),
      ...level.start.pieces.map((pos, i) => at(i ? svg('rect', { class: 'origin', x: -14, y: -14, width: 28, height: 28, rx: 4 }) : svg('circle', { class: 'origin', r: 15 }), pos)),
      ...cells.flatMap((c, pos) => (c === '#' ? [at(wall(), pos)] : c === 'o' ? [at(hole(), pos)] : c === '%' ? [at(crack(), pos)] : c === 'F' ? [at(flag(), pos)] : [])),
    )
  }

  /** 지나온 길. 오가는 길이 겹치지 않게 진행 방향의 오른쪽으로 조금 비켜 그리고, 줄 번호를 적는다. */
  function drawTrail(frames, shown, tape) {
    const marks = new Map()
    for (let f = 1; f <= shown; f++) {
      const { entry, state } = frames[f]
      const dir = tape[entry].move
      state.pieces.forEach((to, p) => {
        const from = frames[f - 1].state.pieces[p]
        const key = `${p} ${from} ${dir} ${from === to}`
        if (!marks.has(key)) marks.set(key, { p, from, dir, bump: from === to, lines: [] })
        marks.get(key).lines.push(entry)
      })
    }
    trail.replaceChildren(...[...marks.values()].map(({ p, from, dir, bump, lines }) => {
      const [x, y] = xy(w, from)
      const [dx, dy] = DIRS[dir]
      const [sx, sy] = [-dy * 9, dx * 9] // 진행 방향의 오른쪽
      const g = svg('g', { class: `leg leg${p} ${bump ? 'bump' : ''}`, 'data-lines': lines.join(' ') })
      const a = [x + sx + dx * 8, y + sy + dy * 8]
      const b = bump ? [x + sx + dx * 19, y + sy + dy * 19] : [x + sx + dx * (C - 8), y + sy + dy * (C - 8)]
      g.append(svg('path', { d: `M${a}L${b}` }))
      const tip = bump ? `M${b[0] - dy * 5} ${b[1] - dx * 5}L${b[0] + dy * 5} ${b[1] + dx * 5}` : `M${b[0] - dx * 5 - dy * 4} ${b[1] - dy * 5 - dx * 4}L${b}L${b[0] - dx * 5 + dy * 4} ${b[1] - dy * 5 + dx * 4}`
      g.append(svg('path', { d: tip }))
      if (p === 0) {
        const label = lines.length > 3 ? `${lines[0] + 1}·${lines[1] + 1}…` : lines.map((i) => i + 1).join('·')
        const [lx, ly] = bump ? [x + sx + dx * 10 + sx * 0.55, y + sy + dy * 10 + sy * 0.55] : [(a[0] + b[0]) / 2 + sx * 0.75, (a[1] + b[1]) / 2 + sy * 0.75]
        g.append(svg('text', { x: lx, y: ly + 3.5, 'text-anchor': 'middle' }, label))
      }
      return g
    }))
  }

  /** frames 의 shown 번째 상태를 보여 준다. moved 면 바로 앞 상태에서 한 줄 진행한 것처럼 움직인다. */
  function show(run, shown, tape, { moved = false } = {}) {
    const { state, entry } = run.frames[shown]
    drawGround(state.cells)
    drawTrail(run.frames, shown, tape)
    if (boxes.length !== state.boxes.length) { boxes = state.boxes.map(box); things.replaceChildren(...boxes, ...saws) }
    if (saws.length !== state.clocks.length) { saws = state.clocks.map(saw); things.replaceChildren(...boxes, ...saws) }
    root.classList.toggle('moving', moved)
    boxes.forEach((b, i) => at(b, state.boxes[i]))
    saws.forEach((s, i) => { at(s, state.clocks[i].at); s.lastChild.setAttribute('transform', `rotate(${TURN[state.clocks[i].dir]})`) })
    const over = shown === run.frames.length - 1
    pieces.forEach((p, i) => {
      at(p, state.pieces[i])
      const [dx, dy] = moved ? DIRS[tape[entry].move] : [0, 0]
      const stuck = moved && run.frames[shown - 1].state.pieces[i] === state.pieces[i]
      p.style.setProperty('--dx', `${dx * 7}px`)
      p.style.setProperty('--dy', `${dy * 7}px`)
      const fell = state.cells[state.pieces[i]] === 'o'
      p.classList.toggle('nudge', stuck)
      p.classList.toggle('fell', over && fell)
      p.classList.toggle('lost', over && run.at >= 0)
      p.classList.toggle('won', over && run.end === 'win')
      if (state.pieces.length > 1 && state.pieces[0] === state.pieces[1]) p.classList.add('stacked')
      else p.classList.remove('stacked')
    })
  }

  /** 기록의 한 줄에 해당하는 길만 도드라지게 한다. null 이면 해제 */
  function point(line) {
    const legs = [...trail.children]
    const mine = legs.filter((g) => g.dataset.lines.split(' ').includes(String(line)))
    root.classList.toggle('pointing', mine.length > 0)
    for (const g of legs) g.classList.toggle('on', mine.includes(g))
  }

  actors.append(...pieces)
  return { root, show, point, label: (text) => root.setAttribute('aria-label', text) }
}
