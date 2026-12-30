import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseLevel, simulate } from '../src/engine.js'
import { generate, good, greedyWins, random } from '../src/generate.js'
import { CHAPTERS, LEVELS, dailySpec, endlessSpec, lessons } from '../src/levels.js'
import { solve } from '../src/solver.js'

const day = (i) => new Date(Date.UTC(2026, 11, 29 + i)).toISOString().slice(0, 10)

const PINNED = [
  '.%.S/.Fo./.o.. R L D L D L U D R D',
  '.BSF./..o#./...../....B L D D U U R L L R D',
  'o.o#S/..F../...#T/..F.. D U L U L L L U D R ~10',
]

describe('설명', () => {
  it('판에 나오는 것만 고른다', () => {
    const pick = (map, tape) => lessons({ map, tape })
    assert.deepEqual(pick(['S.F'], 'R R'), [40])
    assert.deepEqual(pick(['SoF'], 'R R'), [40, 39])
    assert.deepEqual(pick(['S%F'], 'R ~1 R'), [40, 39, 32, 25])
    assert.deepEqual(pick(['S.F'], 'R ~1 ~2'), [40, 32, 30])
    assert.deepEqual(pick(['SBF'], 'R'), [40, 19])
    assert.deepEqual(pick(['SBoF'], 'R'), [40, 39, 19, 18])
    assert.deepEqual(pick(['SFTF'], 'R'), [40, 13])
    assert.deepEqual(pick(['SFT.'], 'R'), [40, 13, 10])
    assert.deepEqual(pick(['S>F'], 'R'), [40, 8])
  })
  it('본편에서 어떤 장치가 처음 나오는 판에 그 장치의 설명이 있다', () => {
    const met = new Set()
    for (const def of LEVELS) for (const id of lessons(def)) {
      if (id === 18 && def.id === 19) continue // 상자를 처음 만나는 19번에서는 미는 것만 말하고, 구멍을 메우는 이야기는 다음 판에서 한다
      if (!met.has(id)) assert.equal(id, def.id, `${def.id}번에 ${id}번의 설명이 필요하다`)
      met.add(id)
    }
    assert.deepEqual([...met].sort((a, b) => b - a), [40, 39, 32, 30, 25, 19, 18, 13, 10, 8])
  })
})

describe('본편', () => {
  it('40 번째 패배에서 1 번째 패배까지 내려간다', () => {
    assert.deepEqual(LEVELS.map((l) => l.id), Array.from({ length: 40 }, (_, i) => 40 - i))
    assert.equal(new Set(LEVELS.map((l) => l.map.join('/') + l.tape)).size, 40)
  })
  for (const def of LEVELS) {
    it(`${def.id}번: 처음에는 지고, 정확히 ${def.k}번 되돌리면 풀리며, 더 적게는 안 풀린다`, () => {
      const level = parseLevel(def)
      assert.notEqual(simulate(level).end, 'win')
      const { min, kinds } = solve(level)
      assert.equal(min, def.k)
      assert.equal(kinds, 1, '남는 기록은 한 가지여야 한다')
    })
  }
  it('지도는 5칸 너비 안이라 320px 화면에서도 손가락으로 볼 수 있다', () => {
    for (const { map } of LEVELS) assert.ok(map[0].length <= 5 && map.length <= 5)
  })
  it('두 번 이상 되돌리는 판은 거리만 줄여서는 안 풀린다', () => {
    for (const def of LEVELS.filter((l) => l.k > 1)) assert.equal(greedyWins(parseLevel(def)), false, `${def.id}번`)
  })
  it('장치를 소개하는 판은 죽은 자리만 지워서는 안 풀린다', () => {
    const taught = CHAPTERS.slice(1, -1).map((c) => c.levels[0])
    for (const def of taught) {
      const level = parseLevel(def)
      const { at } = simulate(level)
      if (at >= 0) assert.notEqual(simulate(level, new Set([at])).end, 'win', def.map.join('/'))
    }
  })
  it('장은 새 장치를 하나씩 소개하고, 소개하기 전에는 쓰지 않는다', () => {
    const glyphs = { undo: '~', crack: '%', box: 'B', twin: 'T', clock: '^v<>' }
    const seen = new Set()
    for (const { id, levels } of CHAPTERS) {
      seen.add(id)
      const text = levels.map((l) => l.map.join('') + l.tape).join('')
      for (const [chapter, marks] of Object.entries(glyphs)) {
        const uses = [...marks].some((g) => text.includes(g))
        if (chapter === id) assert.ok(uses, `${id} 장에 ${chapter} 장치가 없다`)
        else if (!seen.has(chapter)) assert.ok(!uses, `${id} 장에 아직 소개하지 않은 ${chapter} 가 있다`)
      }
    }
  })
  it('마지막 판의 지도는 첫 판과 같다', () => assert.deepEqual(LEVELS.at(-1).map, LEVELS[0].map))
})

describe('판 생성', () => {
  const valid = ({ seed, spec }) => {
    const def = generate(seed, spec)
    assert.ok(def, `${seed} 생성 실패`)
    const level = parseLevel(def)
    assert.notEqual(simulate(level).end, 'win', seed)
    const { min, kinds } = solve(level)
    assert.deepEqual([min, kinds], [spec.k, 1], seed)
  }
  it('난수는 씨앗이 같으면 같고 0 이상 1 미만이다', () => {
    const draw = (s) => { const r = random(s); return Array.from({ length: 50 }, r) }
    assert.deepEqual(draw('a'), draw('a'))
    assert.notDeepEqual(draw('a'), draw('b'))
    assert.ok(draw('c').every((v) => v >= 0 && v < 1))
  })
  it('난수열이 바뀌면 지난 날의 판이 달라지므로 값을 고정해 둔다', () => {
    const r = random('only-undo')
    assert.deepEqual([r(), r(), r()].map((v) => Math.floor(v * 1e6)), [933049, 174622, 660758])
  })
  it('장치별로 하루씩 골라 판을 통째로 고정한다. 생성기를 고치면 여기서 알 수 있다', () => {
    const made = ['2026-12-30', '2027-01-01', '2027-01-03'].map((d) => { const { seed, spec } = dailySpec(d); const { map, tape } = generate(seed, spec); return `${map.join('/')} ${tape}` })
    assert.deepEqual(made, PINNED)
  })
  it('치울 수 있는 장애물이 남아 있지 않다', () => {
    for (let i = 0; i < 21; i++) {
      const { seed, spec } = dailySpec(day(i))
      const def = generate(seed, spec)
      const { end } = simulate(parseLevel(def))
      def.map.forEach((row, y) => [...row].forEach((c, x) => {
        if (!'#o%'.includes(c)) return
        const less = { ...def, map: def.map.with(y, `${row.slice(0, x)}.${row.slice(x + 1)}`) }
        assert.ok(simulate(parseLevel(less)).end !== end || !good(less, spec), `${seed} ${x},${y}`)
      }))
    }
  })
  it('같은 날짜는 늘 같은 판이고 다른 날짜는 다른 판이다', () => {
    const make = (d) => { const { seed, spec } = dailySpec(d); return generate(seed, spec) }
    assert.deepEqual(make('2026-12-29'), make('2026-12-29'))
    assert.notDeepEqual(make('2026-12-29'), make('2027-01-05'))
  })
  it('오늘의 패배는 앞으로 60일치가 모두 만들어지고 풀린다', () => {
    for (let i = 0; i < 60; i++) valid(dailySpec(day(i)))
  })
  it('끝없는 패배는 세 회차의 15판이 모두 만들어지고 풀린다', () => {
    for (const run of ['a', 'b', 'c']) for (let n = 0; n < 15; n++) valid(endlessSpec(run, n))
  })
  it('조건을 맞출 수 없으면 null 을 돌려준다', () => {
    assert.equal(generate('x', { w: 1, h: 1, moves: 3, k: 1 }, 20), null)
  })
})
