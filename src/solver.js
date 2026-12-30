// 전수 탐색 풀이기. 판이 작아서(기록 16줄 안팎, 4번 이하) 모든 경우를 셀 수 있다.
import { simulate, formatTape } from './engine.js'

/** 0..n-1 에서 size 개를 고르는 모든 경우를 사전 순서로 내놓는다. */
export function* choose(n, size, from = 0, picked = []) {
  if (picked.length === size) { yield picked; return }
  for (let i = from; i <= n - (size - picked.length); i++) yield* choose(n, size, i + 1, [...picked, i])
}

/** 남는 이동 순서가 같으면 같은 풀이로 본다. → → 중 앞을 지우나 뒤를 지우나 똑같기 때문이다. */
export function remaining(level, live) {
  return formatTape(level.tape.filter((e, i) => live[i] && e.move))
}

/**
 * 가장 적게 되돌리는 풀이를 모두 찾는다.
 * maxKinds 를 주면 서로 다른 풀이가 그보다 많아지는 순간 멈춘다(판 생성 때 시간을 아낀다).
 */
export function solve(level, { maxKinds = Infinity } = {}) {
  for (let size = 0; size <= level.k; size++) {
    const solutions = []
    const kinds = new Set()
    for (const picked of choose(level.tape.length, size)) {
      const run = simulate(level, new Set(picked))
      if (run.end !== 'win') continue
      solutions.push(picked)
      kinds.add(remaining(level, run.live))
      if (kinds.size > maxKinds) break
    }
    if (solutions.length) return { min: size, solutions, kinds: kinds.size }
  }
  return { min: Infinity, solutions: [], kinds: 0 }
}

/**
 * 힌트: 지금 지운 것과 가장 많이 겹치는 풀이를 골라 줄 하나를 알려 준다.
 * wrong 이 참이면 "괜히 지운 줄"이고, 거짓이면 "더 지워야 할 줄"이다. 이미 풀었으면 line 은 null.
 */
export function hint(level, undone) {
  const { solutions } = solve(level)
  const overlap = (s) => s.filter((i) => undone.has(i)).length
  const best = solutions.reduce((a, b) => (overlap(b) > overlap(a) ? b : a))
  const extra = [...undone].find((i) => !best.includes(i))
  if (extra !== undefined) return { wrong: true, line: extra }
  return { wrong: false, line: best.find((i) => !undone.has(i)) ?? null }
}
