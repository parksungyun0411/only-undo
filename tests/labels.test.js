import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseLevel, simulate, toggle } from '../src/engine.js'
import { generate } from '../src/generate.js'
import { C, MARGIN, depth, obstacles, overlap, placeLabels } from '../src/labels.js'
import { LEVELS, dailySpec, endlessSpec } from '../src/levels.js'
import { solve } from '../src/solver.js'

/** 한 상태의 번호를 모두 검사한다. 빠지거나, 겹치거나, 말과 벽에 가리거나, 지도 밖으로 나가면 실패한다. */
function check(level, undone, name) {
  const run = simulate(level, undone)
  const labels = placeLabels(level, run)
  const { pieces, walls } = obstacles(level, run)
  const shown = labels.flatMap((l) => l.rows.flat()).sort((a, b) => a - b)
  assert.deepEqual(shown, run.frames.slice(1).map((f) => f.entry), `${name}: 실행된 번호가 모두 한 번씩 적혀야 한다`)
  labels.forEach((box, i) => {
    const what = `${name}: ${box.rows.flat().map((n) => n + 1)}번`
    for (const other of labels.slice(0, i)) assert.equal(overlap(box, other), 0, `${what} 이 ${other.rows.flat().map((n) => n + 1)}번과 겹친다`)
    for (const { round, at: [x, y] } of pieces) assert.equal(round ? depth(box, [x, y], 15) : overlap(box, { x: x - 14, y: y - 14, w: 28, h: 28 }), 0, `${what} 이 말에 가린다`)
    for (const wall of walls) assert.equal(overlap(box, wall), 0, `${what} 이 벽에 걸친다`)
    assert.ok(box.x >= -MARGIN && box.y >= -MARGIN && box.x + box.w <= level.w * C + MARGIN && box.y + box.h <= level.h * C + MARGIN, `${what} 이 지도 밖이다`)
  })
}
const both = ({ seed, spec }) => {
  const level = parseLevel(generate(seed, spec))
  for (const picked of [[], solve(level).solutions[0]]) check(level, new Set(picked), `${seed} [${picked}]`)
}

describe('지도에 적는 번호', () => {
  it('본편 40판의 처음, 하나만 되돌린 모습, 푼 모습에서 모두 읽힌다', () => {
    for (const def of LEVELS) {
      const level = parseLevel(def)
      check(level, new Set(), `${def.id}번 처음`)
      level.tape.forEach((_, i) => {
        const r = toggle(level, new Set(), i)
        if (r.why === 'undo') check(level, r.undone, `${def.id}번 [${i + 1}]`)
      })
      for (const picked of solve(level).solutions) check(level, new Set(picked), `${def.id}번 풀이`)
    }
  })
  it('오늘의 패배 60일치에서 읽힌다', () => {
    for (let i = 0; i < 60; i++) both(dailySpec(new Date(Date.UTC(2026, 11, 29 + i)).toISOString().slice(0, 10)))
  })
  it('끝없는 패배 세 회차에서 읽힌다', () => {
    for (const run of ['a', 'b', 'c']) for (let n = 0; n < 15; n++) both(endlessSpec(run, n))
  })
})
