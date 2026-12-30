// 본편에 넣을 판을 고르는 도구. 씨앗을 많이 돌려 점수가 높은 판을 보여 주면, 사람이 보고 src/levels.js 에 옮긴다.
// 사용: node tools/mine.mjs '{"w":6,"h":5,"moves":8,"k":2,"hard":true}' [씨앗 수=200] [보여 줄 수=3] [씨앗 머리말=m]
import { formatTape, parseLevel, simulate } from '../src/engine.js'
import { generate, greedyWins, orderMatters } from '../src/generate.js'
import { solve } from '../src/solver.js'

/** 높을수록 좋다: 풀이가 처음 길과 많이 다르고, 자리를 따져야 하고, 기록이 짧고, 답이 하나로 떨어진다. */
export function rate(def) {
  const level = parseLevel(def)
  const { solutions } = solve(level)
  const lost = simulate(level)
  const won = simulate(level, new Set(solutions[0]))
  const cells = (run) => new Set(run.frames.flatMap((f) => f.state.pieces))
  const old = cells(lost)
  const fresh = [...cells(won)].filter((at) => !old.has(at)).length / cells(won).size
  const revived = lost.at < 0 ? 0 : (level.tape.length - 1 - lost.at) / level.tape.length
  const matters = orderMatters(level, solutions[0])
  const greedy = greedyWins(level)
  return {
    score: 3 * fresh + 2 * matters + (greedy ? 0 : 1.5) - 0.12 * level.tape.length - 0.02 * level.w * level.h - 0.2 * (solutions.length - 1),
    fresh, revived, matters, greedy, lost: lost.end, solutions,
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [spec, count = 200, show = 3, head = 'm'] = process.argv.slice(2)
  const parsed = JSON.parse(spec)
  const found = []
  for (let i = 0; i < Number(count); i++) {
    const def = generate(`${head}${i}`, parsed, 400)
    if (def) found.push({ def, ...rate(def) })
  }
  found.sort((a, b) => b.score - a.score)
  for (const f of found.slice(0, Number(show))) {
    const n = (v) => v.toFixed(2)
    console.log(`점수 ${n(f.score)}  새 길 ${n(f.fresh)}  자리 ${n(f.matters)}  되살아남 ${n(f.revived)}  욕심쟁이 ${f.greedy ? '풀림' : '막힘'}  처음 결말 ${f.lost}`)
    console.log(`  { k: ${f.def.k}, map: [${f.def.map.map((r) => `'${r}'`).join(', ')}], tape: '${formatTape(parseLevel(f.def).tape)}' },`)
    console.log(f.def.map.map((r) => `    ${r}`).join('\n'))
    console.log(`  풀이 ${f.solutions.map((s) => s.map((i) => i + 1).join('+')).join(' | ')}\n`)
  }
}
