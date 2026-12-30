import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseLevel, simulate } from '../src/engine.js'
import { choose, hint, solve } from '../src/solver.js'

const level = (map, tape, k) => parseLevel({ map, tape, k })

describe('풀이기', () => {
  it('n 개에서 r 개를 빠짐없이, 겹침 없이 고른다', () => {
    const all = [...choose(6, 3)].map((p) => p.join())
    assert.equal(all.length, 20)
    assert.equal(new Set(all).size, 20)
    assert.deepEqual([...choose(4, 0)], [[]])
  })
  it('가장 적은 횟수를 찾고, 더 많이 쓰는 풀이는 세지 않는다', () => {
    const s = solve(level(['S..F.'], 'R R R R', 3))
    assert.deepEqual([s.min, s.solutions.length, s.kinds], [1, 4, 1])
  })
  it('이미 이긴 기록은 0 번이다', () => assert.equal(solve(level(['SF'], 'R', 1)).min, 0))
  it('못 푸는 판은 무한대다', () => assert.equal(solve(level(['S#F'], 'R R', 2)).min, Infinity))
  it('남는 순서가 다르면 다른 풀이로 세고, maxKinds 를 넘기면 일찍 멈춘다', () => {
    const l = level(['S.F.'], 'R R L R R', 1)
    assert.deepEqual([solve(l).solutions.length, solve(l).kinds], [4, 2])
    assert.equal(solve(l, { maxKinds: 1 }).solutions.length, 3)
  })
})

describe('힌트', () => {
  const l = level(['.S.', '.o.', '..F'], 'L D D R ~1 R', 1)
  it('풀이에 들어 있는 줄을 알려 준다', () => assert.equal(hint(l, new Set()), 4))
  it('다 맞게 지웠으면 알려 줄 것이 없다', () => assert.equal(hint(l, new Set([4])), null))
  it('힌트만 따라가면 반드시 풀린다', () => {
    const hard = level(['F..', '.o.', '...', '..S', '...'], 'D D U L U D U D U L L', 3)
    const undone = new Set()
    for (let i = hint(hard, undone); i !== null; i = hint(hard, undone)) undone.add(i)
    assert.equal(simulate(hard, undone).end, 'win')
    assert.equal(undone.size, 3)
  })
})
