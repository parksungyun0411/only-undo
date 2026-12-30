// 규칙 전부. 화면, 시간, 저장을 모르는 순수 함수만 둔다.
//
// 판(level)은 지도, 조작 기록, 되돌릴 수 있는 횟수 k 로 이루어진다.
// 기록의 한 줄은 이동(R L U D)이거나 "n번 줄을 되돌렸다"(~n)이다.
// 플레이어는 줄을 지울 수만 있고, 남은 줄이 처음부터 다시 실행된다.

export const DIRS = { R: [1, 0], L: [-1, 0], U: [0, -1], D: [0, 1] }

const WALL = '#'
const FLOOR = '.'
const PIT = 'o'
const CRACK = '%'
const FLAG = 'F'
const CLOCKS = { '>': 'R', '<': 'L', '^': 'U', v: 'D' }
const REVERSE = { R: 'L', L: 'R', U: 'D', D: 'U' }

/** '3번째 줄' 같은 표기와 맞추려고 ~n 의 n 은 1부터 센다. 안에서는 0부터 센 번호로 바꿔 둔다. */
export function parseTape(text) {
  return text.trim().split(/\s+/).filter(Boolean).map((token, i) => {
    if (token in DIRS) return { move: token }
    const target = /^~(\d+)$/.test(token) ? Number(token.slice(1)) - 1 : -1
    if (target < 0 || target >= i) throw new Error(`기록 ${i + 1}번째 줄을 읽을 수 없다: ${token}`)
    return { undo: target }
  })
}

export const formatTape = (tape) => tape.map((e) => e.move ?? `~${e.undo + 1}`).join(' ')

/** 지도 글자: . 바닥, # 벽, o 구덩이, % 금 간 바닥, F 깃발, S T 말, B 상자, > < ^ v 순찰(처음 방향) */
export function parseLevel(def) {
  const h = def.map.length
  const w = def.map[0].length
  const cells = []
  const pieces = []
  const boxes = []
  const clocks = []
  def.map.forEach((row, y) => {
    if (row.length !== w) throw new Error(`지도 ${y + 1}번째 줄의 길이가 다르다`)
    for (let x = 0; x < w; x++) {
      const c = row[x]
      const at = y * w + x
      if (c === 'S') pieces.unshift(at)
      else if (c === 'T') pieces.push(at)
      else if (c === 'B') boxes.push(at)
      else if (c in CLOCKS) clocks.push({ at, dir: CLOCKS[c] })
      cells.push([FLOOR, WALL, PIT, CRACK, FLAG].includes(c) ? c : FLOOR)
    }
  })
  if (!pieces.length || !cells.includes(FLAG)) throw new Error('말과 깃발이 있어야 한다')
  return { w, h, k: def.k, tape: parseTape(def.tape), start: { cells, pieces, boxes, clocks } }
}

/** 어느 줄이 실제로 일어난 일로 남는가. 뒤에서부터 보면 "되돌리기를 되돌린 줄"까지 한 번에 풀린다. */
export function resolve(tape, undone) {
  const live = new Array(tape.length).fill(true)
  for (let i = tape.length - 1; i >= 0; i--) {
    if (undone.has(i)) live[i] = false
    if (live[i] && tape[i].undo !== undefined) live[tape[i].undo] = false
  }
  return live
}

/** 이 줄을 무효로 만든, 기록 속의 되돌리기 줄 번호. 없으면 -1 */
export const cancelledBy = (tape, live, i) => tape.findIndex((e, j) => live[j] && e.undo === i)

function neighbor(w, h, at, dir) {
  const [dx, dy] = DIRS[dir]
  const x = (at % w) + dx
  const y = Math.floor(at / w) + dy
  return x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x
}

/** 톱니가 들어갈 수 있는 칸인가 */
const free = ({ cells, boxes }, at) => at >= 0 && cells[at] !== WALL && cells[at] !== PIT && !boxes.includes(at)

/** 지금 상태에서 톱니가 오가는 칸들. 지도에 길을 그릴 때 쓴다. */
export function lane({ w, h }, state, { at, dir }) {
  const track = [at]
  for (const d of [dir, REVERSE[dir]]) for (let n = neighbor(w, h, at, d); free(state, n); n = neighbor(w, h, n, d)) track.push(n)
  return track.sort((a, b) => a - b)
}

/** 한 줄을 실행한다. 받은 상태는 고치지 않는다. death 는 null, 'pit', 'clock' 중 하나이고 dead 는 말마다 죽었는지다. */
export function step({ w, h }, state, dir) {
  let { cells, boxes } = state
  const set = (at, c) => { if (cells === state.cells) cells = [...cells]; cells[at] = c }
  const pieces = [...state.pieces]
  const before = state.pieces
  const isWall = (at) => at < 0 || cells[at] === WALL

  // 앞선 말부터 움직인다. 앞의 말이 비킨 칸으로 상자가 밀리는지가 S 와 T 중 누가 앞인지에 좌우되지 않는다.
  const ahead = (at) => (at % w) * DIRS[dir][0] + Math.floor(at / w) * DIRS[dir][1]
  const order = before.map((_, i) => i).sort((a, b) => ahead(before[b]) - ahead(before[a]))
  for (const i of order) {
    const to = neighbor(w, h, before[i], dir)
    if (isWall(to)) continue
    const b = boxes.indexOf(to)
    if (b >= 0) {
      const beyond = neighbor(w, h, to, dir)
      if (isWall(beyond) || boxes.includes(beyond) || pieces.includes(beyond) || state.clocks.some((c) => c.at === beyond)) continue
      if (cells[beyond] === PIT) { set(beyond, FLOOR); boxes = boxes.filter((_, j) => j !== b) }
      else boxes = boxes.with(b, beyond)
    }
    pieces[i] = to
  }
  // 금 간 바닥은 아무도 남지 않았을 때 꺼진다. 다른 말이 바로 뒤따라 들어설 수 있어서 이동이 끝난 뒤에 본다.
  // 그 자리로 상자가 따라 들어왔으면 상자가 빠지면서 메운다.
  for (const from of before) {
    if (cells[from] !== CRACK || pieces.includes(from)) continue
    set(from, boxes.includes(from) ? FLOOR : PIT)
    boxes = boxes.filter((at) => at !== from)
  }

  const clocks = state.clocks.map((c) => {
    for (const d of [c.dir, REVERSE[c.dir]]) {
      const at = neighbor(w, h, c.at, d)
      if (free({ cells, boxes }, at)) return { at, dir: d }
    }
    return c
  })
  const fell = pieces.map((at) => cells[at] === PIT)
  // 같은 칸에서 만나도, 서로 자리를 맞바꿔도 걸린다.
  const caught = pieces.map((at, i) => clocks.some((c, j) => at === c.at || (at === state.clocks[j].at && before[i] === c.at)))
  return {
    state: { cells, pieces, boxes, clocks },
    death: fell.includes(true) ? 'pit' : caught.includes(true) ? 'clock' : null,
    dead: pieces.map((_, i) => fell[i] || caught[i]),
  }
}

/** 모든 말이 깃발 위에 있고, 빈 깃발이 없다. */
export const arrived = ({ cells, pieces }) =>
  pieces.every((at) => cells[at] === FLAG) && cells.every((c, at) => c !== FLAG || pieces.includes(at))

/** 말마다 가장 가까운 깃발까지의 칸 수를 더한 값. 공유 문구와 난이도 계산에 쓴다. */
export function miss({ w }, { cells, pieces }) {
  const flags = cells.flatMap((c, at) => (c === FLAG ? [at] : []))
  const gap = (a, b) => Math.abs((a % w) - (b % w)) + Math.abs(Math.floor(a / w) - Math.floor(b / w))
  return pieces.reduce((sum, at) => sum + Math.min(...flags.map((f) => gap(at, f))), 0)
}

/**
 * 남은 기록을 처음부터 실행한다.
 * end: 'win' | 'off'(깃발 밖에서 끝남) | 'pit' | 'clock'
 * at: 죽은 줄의 번호. 끝까지 갔으면 -1. dead: 말마다 죽었는지
 * frames: 줄마다의 상태. 첫 칸은 시작 상태다.
 */
export function simulate(level, undone = new Set()) {
  const live = resolve(level.tape, undone)
  const frames = [{ entry: -1, state: level.start }]
  for (let i = 0; i < level.tape.length; i++) {
    if (!live[i] || !level.tape[i].move) continue
    const { state, death, dead } = step(level, frames.at(-1).state, level.tape[i].move)
    frames.push({ entry: i, state })
    if (death) return { end: death, at: i, dead, live, frames, miss: miss(level, state) }
  }
  const last = frames.at(-1).state
  return { end: arrived(last) ? 'win' : 'off', at: -1, dead: last.pieces.map(() => false), live, frames, miss: miss(level, last) }
}

/**
 * 플레이어가 한 줄을 눌렀을 때.
 * why: 'undo'(지움) | 'redo'(지운 것을 살림) | 'empty'(횟수 없음) | 'void'(기록 속에서 이미 없던 일)
 */
export function toggle(level, undone, i) {
  if (undone.has(i)) return { why: 'redo', undone: new Set([...undone].filter((j) => j !== i)) }
  if (!resolve(level.tape, undone)[i]) return { why: 'void', undone }
  if (undone.size >= level.k) return { why: 'empty', undone }
  return { why: 'undo', undone: new Set([...undone, i]) }
}
