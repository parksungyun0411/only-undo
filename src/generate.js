// 씨앗(seed) 문자열 하나로 늘 같은 판을 만든다. 오늘의 패배, 끝없는 패배, 본편 판 고르기에 같이 쓴다.
//
// 거꾸로 만든다. 먼저 깃발까지 가는 "이긴 기록"을 걸어 보고, 거기에 앞사람의 실수를 k 개 섞는다.
// 그래서 k 번 되돌리면 반드시 풀린다. 더 적은 횟수로 풀리거나 풀이가 여러 갈래면 버린다.
import { DIRS, parseLevel, simulate, step } from './engine.js'
import { choose, solve } from './solver.js'

/** 문자열 씨앗 → 0 이상 1 미만의 난수를 차례로 내는 함수. 정수 연산만 써서 기기마다 결과가 같다. */
export function random(seed) {
  let a = 2166136261
  for (const c of seed) a = Math.imul(a ^ c.codePointAt(0), 16777619)
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const BACK = { R: 'L', L: 'R', U: 'D', D: 'U' }

/**
 * spec: w h 크기, moves 이긴 기록의 길이, k 되돌릴 횟수,
 *   harm 앞사람이 잘못 되돌린 줄(k 에 포함), decoy 제대로 되돌린 줄, chain 되돌리기를 되돌린 줄,
 *   crack box twin clock 장치의 수
 */
function draft(rnd, spec) {
  const int = (n) => Math.floor(rnd() * n)
  const { w, h, moves, k, harm = 0, decoy = 0, chain = 0, crack = 0, box = 0, twin = 0, clock = 0 } = spec
  const map = Array.from({ length: h }, () => Array.from({ length: w }, () => {
    const p = rnd()
    return p < 0.2 ? '#' : p < 0.32 ? 'o' : '.'
  }))
  const put = (glyph) => {
    const free = []
    map.forEach((row, y) => row.forEach((c, x) => c === '.' && free.push([x, y])))
    if (!free.length) return false
    const [x, y] = free[int(free.length)]
    map[y][x] = glyph()
    return true
  }
  const wanted = [
    () => 'S',
    ...Array(twin).fill(() => 'T'),
    ...Array(box).fill(() => 'B'),
    ...Array(crack).fill(() => '%'),
    ...Array(clock).fill(() => '><^v'[int(4)]),
  ]
  if (!wanted.every(put)) return null

  // 깃발은 걸어 본 뒤에 정하므로, 잠깐 아무 데나 꽂고 읽는다.
  const rows = map.map((r) => r.join(''))
  const probe = parseLevel({ k, tape: '', map: [...rows, 'F'.padEnd(w, '#')] })
  let state = probe.start
  let bumps = 0
  const won = []
  while (won.length < moves) {
    const options = []
    for (const move of Object.keys(DIRS)) {
      const next = step(probe, state, move)
      if (next.death) continue
      const stuck = next.state.pieces.every((at, i) => at === state.pieces[i])
      if (stuck && bumps) continue
      const weight = stuck ? 1 : won.at(-1)?.move === BACK[move] ? 1 : 6
      for (let i = 0; i < weight; i++) options.push([move, next.state])
    }
    if (!options.length) return null
    const [move, next] = options[int(options.length)]
    won.push({ move })
    if (next.pieces.every((at, i) => at === state.pieces[i])) bumps++
    state = next
  }
  for (const at of state.pieces) {
    const x = at % w, y = Math.floor(at / w)
    if (y >= h || !['.', 'F'].includes(map[y][x])) return null
    map[y][x] = 'F'
  }

  const tape = [...won]
  const insert = (entry, after) => {
    const from = after ? tape.indexOf(after) + 1 : 0
    tape.splice(from + int(tape.length - from + 1), 0, entry)
    return entry
  }
  const junk = () => insert({ move: 'RLUD'[int(4)] })
  const targets = [...won]
  const pick = () => targets.splice(int(targets.length), 1)[0]
  for (let i = 0; i < k - harm; i++) junk()
  for (let i = 0; i < harm; i++) { const t = pick(); insert({ undo: t }, t) }
  for (let i = 0; i < decoy; i++) { const t = junk(); insert({ undo: t }, t) }
  for (let i = 0; i < chain; i++) { const t = pick(); const u = insert({ undo: t }, t); insert({ undo: u }, u) }
  return {
    k,
    map: map.map((r) => r.join('')),
    tape: tape.map((e) => e.move ?? `~${tape.indexOf(e.undo) + 1}`).join(' '),
  }
}

/** 눈앞의 거리만 줄이며 한 줄씩 지우면 풀리는가. 풀리면 쉬운 판이다. */
export function greedyWins(level) {
  const cost = (r) => (r.end === 'win' ? -1 : r.miss + (r.at >= 0 ? 2 : 0))
  let undone = new Set()
  for (let n = 0; n < level.k; n++) {
    const tries = level.tape.flatMap((_, i) => (undone.has(i) ? [] : [new Set([...undone, i])]))
    undone = tries.reduce((a, b) => (cost(simulate(level, b)) < cost(simulate(level, a)) ? b : a))
  }
  return simulate(level, undone).end === 'win'
}

/** 풀이와 같은 방향 묶음을 지웠는데 자리가 달라서 실패하는 비율. 0 이면 산수, 1 에 가까우면 퍼즐이다. */
export function orderMatters(level, solution) {
  const kind = (picked) => picked.map((i) => level.tape[i].move ?? `~${i}`).sort().join('')
  const same = [...choose(level.tape.length, level.k)].filter((p) => kind(p) === kind(solution))
  return same.filter((p) => simulate(level, new Set(p)).end !== 'win').length / same.length
}

/** 장치가 풀이 안에서 실제로 쓰였는가. 장식으로만 놓인 장치를 걸러 낸다. */
function used(level, solution, spec) {
  const { frames } = simulate(level, new Set(solution))
  const first = frames[0].state
  const last = frames.at(-1).state
  if (spec.box && last.boxes.join() === first.boxes.join()) return false
  if (spec.crack && last.cells.filter((c) => c === '%').length === first.cells.filter((c) => c === '%').length) return false
  // 순찰은 "없었다면 풀이가 늘어나는" 경우에만 제 몫을 한다.
  if (spec.clock && solve({ ...level, start: { ...first, clocks: [] } }).solutions.length === solve(level).solutions.length) return false
  return true
}

/** 생성 조건을 모두 통과하는가. */
export function good(def, spec) {
  const level = parseLevel(def)
  if (simulate(level).end === 'win') return false
  const { min, kinds, solutions } = solve(level, { maxKinds: 1 })
  if (min !== spec.k || kinds !== 1 || !used(level, solutions[0], spec)) return false
  return !spec.hard || (!greedyWins(level) && orderMatters(level, solutions[0]) >= 0.5)
}

/** 빼도 조건이 그대로인 장애물과 가장자리 줄을 치운다. 남은 것은 모두 이유가 있어서 거기 있다. */
function tidy(def, spec) {
  const ending = simulate(parseLevel(def)).end
  let map = def.map
  const attempt = (next) => {
    const candidate = { ...def, map: next }
    if (simulate(parseLevel(candidate)).end === ending && good(candidate, spec)) map = next
  }
  const plain = (line) => /^[.#o%]+$/.test(line)
  const cuts = [
    [() => map[0], () => map.slice(1)],
    [() => map.at(-1), () => map.slice(0, -1)],
    [() => map.map((r) => r[0]).join(''), () => map.map((r) => r.slice(1))],
    [() => map.map((r) => r.at(-1)).join(''), () => map.map((r) => r.slice(0, -1))],
  ]
  // 하나를 치우면 아까는 못 치우던 것이 치워질 수 있어서, 더 치울 것이 없을 때까지 되풀이한다.
  for (let before = null; before !== map;) {
    before = map
    for (let y = 0; y < map.length; y++) {
      for (let x = 0; x < map[0].length; x++) {
        if ('#o%'.includes(map[y][x])) attempt(map.map((row, j) => (j === y ? `${row.slice(0, x)}.${row.slice(x + 1)}` : row)))
      }
    }
    for (const [edge, cut] of cuts) if (plain(edge())) attempt(cut())
  }
  return { ...def, map }
}

/** 조건을 통과한 판 하나. tries 번 안에 못 찾으면 null. */
export function generate(seed, spec, tries = 4000) {
  const rnd = random(seed)
  for (let n = 0; n < tries; n++) {
    const def = draft(rnd, spec)
    if (def && good(def, spec)) return tidy(def, spec)
  }
  return null
}
