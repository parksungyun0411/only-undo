import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { arrived, cancelledBy, formatTape, lane, miss, parseLevel, parseTape, resolve, simulate, step, toggle } from '../src/engine.js'

const level = (map, tape, k = 1) => parseLevel({ map, tape, k })
/** 사람이 센 줄 번호(1부터)로 지운 결과를 본다. */
const run = (l, ...lines) => simulate(l, new Set(lines.map((n) => n - 1)))
const last = (r) => r.frames.at(-1).state

describe('기록 읽기', () => {
  it('이동과 되돌리기 줄을 읽고 같은 글자로 되돌려 쓴다', () => {
    const text = 'R U ~1 L ~3'
    assert.equal(formatTape(parseTape(text)), text)
    assert.deepEqual(parseTape(text)[2], { undo: 0 })
  })
  it('빈 기록은 빈 배열이다', () => assert.deepEqual(parseTape('  '), []))
  it('모르는 글자, 0번, 자기 자신, 아직 안 나온 줄은 거절한다', () => {
    for (const bad of ['X', '~0', 'R ~2', 'R ~3 L', '~', 'r']) assert.throws(() => parseTape(bad), /읽을 수 없다/)
  })
})

describe('지도 읽기', () => {
  it('말, 상자, 순찰, 깃발의 자리를 읽는다', () => {
    const { start, w, h } = level(['TB.', '>SF'], 'R')
    assert.deepEqual([w, h], [3, 2])
    assert.deepEqual(start.pieces, [4, 0], 'S 가 첫째 말, T 가 둘째 말')
    assert.deepEqual(start.boxes, [1])
    assert.deepEqual(start.clocks, [{ at: 3, dir: 'R' }])
    assert.equal(start.cells[5], 'F')
  })
  it('줄 길이가 다르거나 말이나 깃발이 없으면 거절한다', () => {
    assert.throws(() => level(['S.', 'F'], 'R'), /길이/)
    assert.throws(() => level(['..F'], 'R'), /말과 깃발/)
    assert.throws(() => level(['S..'], 'R'), /말과 깃발/)
  })
})

describe('되돌리기 풀기', () => {
  const live = (text, ...lines) => resolve(parseTape(text), new Set(lines.map((n) => n - 1))).map(Number).join('')
  it('아무것도 안 지우면 모두 살아 있다', () => assert.equal(live('R U L'), '111'))
  it('지운 줄만 죽는다', () => assert.equal(live('R U L', 2), '101'))
  it('기록 속의 되돌리기는 가리킨 줄을 죽인다', () => assert.equal(live('R U ~1'), '011'))
  it('되돌리기를 지우면 가리킨 줄이 살아난다', () => assert.equal(live('R U ~1', 3), '110'))
  it('되돌리기를 되돌린 줄은 맨 처음 줄을 살린다', () => assert.equal(live('R ~1 ~2'), '101'))
  it('세 겹이면 다시 죽는다', () => assert.equal(live('R ~1 ~2 ~3'), '0101'))
  it('세 겹의 마지막을 지우면 처음 줄이 살아난다', () => assert.equal(live('R ~1 ~2 ~3', 4), '1010'))
  it('플레이어가 지운 줄은 되돌리기가 사라져도 살아나지 않는다', () => assert.equal(live('R ~1', 1, 2), '00'))
  it('무효로 만든 줄 번호를 알려 준다', () => {
    const tape = parseTape('R U ~1')
    assert.equal(cancelledBy(tape, resolve(tape, new Set()), 0), 2)
    assert.equal(cancelledBy(tape, resolve(tape, new Set([2])), 0), -1)
  })
})

describe('걷기', () => {
  it('벽과 가장자리에 부딪히면 제자리다', () => {
    const l = level(['S#F'], 'R L')
    assert.deepEqual(last(run(l)).pieces, [0])
    assert.equal(run(l).frames.length, 3, '부딪혀도 한 줄은 지나간다')
  })
  it('기록이 끝날 때 깃발 위에 있어야 이긴다', () => {
    const l = level(['S.F.'], 'R R R')
    assert.equal(run(l).end, 'off')
    assert.equal(run(l, 3).end, 'win')
  })
  it('구덩이에 빠지면 거기서 끝나고 뒤의 줄은 실행되지 않는다', () => {
    const r = run(level(['So.F'], 'R R R'))
    assert.deepEqual([r.end, r.at, r.frames.length], ['pit', 0, 2])
  })
  it('죽은 줄을 지우면 뒤의 줄이 되살아난다', () => {
    const l = level(['S..', 'o.F'], 'D R D R')
    assert.equal(run(l).end, 'pit')
    assert.equal(run(l, 1).end, 'win')
  })
  it('받은 상태를 고치지 않는다', () => {
    const l = level(['S%BoF'], 'R')
    const copy = structuredClone(l.start)
    const one = step(l, l.start, 'R')
    step(l, one.state, 'R')
    assert.deepEqual(l.start, copy)
  })
})

describe('금 간 바닥', () => {
  it('떠나는 순간 구덩이가 된다', () => {
    const r = run(level(['S%.F'], 'R R L'))
    assert.deepEqual([r.end, r.at], ['pit', 2])
  })
  it('위에서 벽에 부딪히는 동안에는 버틴다', () => assert.equal(run(level(['S%F', '###'], 'R D U R')).end, 'win'))
  it('떠난 자리에 다른 말이 바로 들어서면 그 말이 떠날 때 꺼진다', () => {
    const { frames } = run(level(['TS%.F'], 'R R R'))
    assert.deepEqual(frames.map((f) => f.state.cells[2]), ['%', '%', '%', 'o'])
  })
  it('떠난 자리로 상자가 따라 들어오면 상자가 빠지면서 메운다', () => {
    const r = run(level(['.TBS%..F'], 'R R'))
    assert.deepEqual([last(r).cells[4], last(r).boxes], ['.', []])
  })
})

describe('상자', () => {
  it('밀면 한 칸 움직인다', () => assert.deepEqual(last(run(level(['SB.F'], 'R'))).boxes, [2]))
  it('뒤가 벽이나 다른 상자면 안 밀린다', () => {
    assert.deepEqual(last(run(level(['SB#F'], 'R'))).pieces, [0])
    assert.deepEqual(last(run(level(['SBB.F'], 'R'))).pieces, [0])
  })
  it('구덩이로 밀면 메워져서 지나갈 수 있다', () => {
    const r = run(level(['SBoF'], 'R R R'))
    assert.equal(r.end, 'win')
    assert.deepEqual(last(r).boxes, [])
  })
  it('다른 말이나 순찰이 있는 칸으로는 안 밀린다', () => {
    assert.deepEqual(last(run(level(['SBT#F'], 'R'))).boxes, [1], '벽에 막힌 말은 비키지 못한다')
    assert.deepEqual(last(run(level(['SB^#F'], 'R'))).boxes, [1])
  })
})

describe('두 말', () => {
  it('앞의 말이 비킨 칸으로는 상자가 밀린다. S 와 T 중 누가 앞이든 같다', () => {
    for (const row of ['SBT..F', 'TBS..F']) {
      const { boxes, pieces } = last(run(level([row], 'R')))
      assert.deepEqual([boxes, [...pieces].sort()], [[2], [1, 3]], row)
    }
  })
  it('한 말만 빠지면 그 말만 죽은 것으로 적힌다', () => {
    const r = run(level(['So..', 'T..F'], 'R'))
    assert.deepEqual([r.end, r.dead], ['pit', [true, false]])
  })
  it('같은 기록을 함께 듣고, 모두 깃발 위에 있어야 이긴다', () => {
    const l = level(['S.F', 'TF#'], 'R R')
    assert.equal(run(l).end, 'win')
    assert.equal(run(l, 2).end, 'off')
  })
  it('겹쳐 설 수 있고, 깃발이 하나면 함께 서면 된다', () => assert.equal(run(level(['ST.F'], 'R R R')).end, 'win'))
  it('둘이 한 깃발에 겹쳐 있고 다른 깃발이 비어 있으면 못 이긴다', () => {
    const l = level(['ST.F', '...F'], 'R R R')
    assert.equal(run(l).end, 'off')
    assert.equal(arrived(last(run(l))), false)
  })
  it('한쪽만 빠져도 진다', () => assert.equal(run(level(['S.F', 'ToF'], 'R R')).end, 'pit'))
})

describe('순찰', () => {
  const clocks = (map, tape) => run(level(map, tape)).frames.map((f) => f.state.clocks[0].at)
  it('한 줄마다 한 칸 움직이고 막히면 돌아선다', () => assert.deepEqual(clocks(['.>.', 'S.F'], 'L L L L'), [1, 2, 1, 0, 1]))
  it('구덩이와 상자 앞에서도 돌아선다', () => {
    assert.deepEqual(clocks(['.>o', 'S.F'], 'L'), [1, 0])
    assert.deepEqual(clocks(['.>B', 'S.F'], 'L'), [1, 0])
  })
  it('갇히면 가만히 있는다', () => assert.deepEqual(clocks(['#>#', 'S.F'], 'L L'), [1, 1, 1]))
  it('같은 칸에 들어오거나 자리를 맞바꾸면 잡힌다', () => {
    assert.equal(run(level(['S.<F'], 'R')).end, 'clock')
    assert.equal(run(level(['S<.F'], 'R')).end, 'clock')
  })
  it('떠나는 순찰의 뒤를 따라가는 것은 괜찮다', () => assert.equal(run(level(['S>..F'], 'R')).end, 'off'))
  it('오가는 길은 벽, 구덩이, 상자 앞에서 끝난다', () => {
    const l = level(['.>.#F', 'S....'], 'R')
    assert.deepEqual(lane(l, l.start, l.start.clocks[0]), [0, 1, 2])
    const m = level(['ov.B', '...o', 'S.#F'], 'R')
    assert.deepEqual(lane(m, m.start, m.start.clocks[0]), [1, 5, 9])
    assert.deepEqual(lane(m, m.start, { at: 5, dir: 'R' }), [4, 5, 6])
  })
  it('줄을 지우면 순찰의 시간도 한 칸 사라진다', () => {
    const l = level(['...', '>..', 'S.F'], 'L L')
    assert.equal(last(run(l)).clocks[0].at, 5)
    assert.equal(last(run(l, 1)).clocks[0].at, 4)
  })
})

describe('누르기', () => {
  const l = level(['S..F.'], 'R R R ~2', 1)
  it('살아 있는 줄은 지우고, 지운 줄은 살린다', () => {
    const a = toggle(l, new Set(), 3)
    assert.deepEqual([a.why, [...a.undone]], ['undo', [3]])
    const b = toggle(l, a.undone, 3)
    assert.deepEqual([b.why, [...b.undone]], ['redo', []])
  })
  it('횟수를 다 쓰면 더 못 지운다', () => assert.equal(toggle(l, new Set([0]), 2).why, 'empty'))
  it('기록 속에서 이미 없던 일이 된 줄은 횟수를 쓰지 않는다', () => {
    const r = toggle(l, new Set(), 1)
    assert.deepEqual([r.why, r.undone.size], ['void', 0])
  })
  it('받은 집합을 고치지 않는다', () => {
    const before = new Set([0])
    toggle(l, before, 0)
    assert.deepEqual([...before], [0])
  })
})

it('깃발까지의 거리는 말마다 가장 가까운 깃발로 잰다', () => {
  const l = level(['S..F', 'T...', 'F...'], 'R')
  assert.equal(miss(l, l.start), 2 + 1)
  assert.equal(run(level(['S..F.'], 'R R R R')).miss, 1)
})
