import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { LEVELS } from '../src/levels.js'
import { ROLL, better, isOpen, isPerfect, mark, nextLevel, openSave, parseSave, refund, shareText, today } from '../src/progress.js'

const memory = (text = null) => ({ text, full: false, getItem() { return this.text }, setItem(_, v) { if (this.full) throw new Error('꽉 참'); this.text = v } })
const win = (id) => (d) => { d.done[id] = { presses: 1, hints: 0 } }
const doneUpTo = (last) => Object.fromEntries(LEVELS.filter((l) => l.id >= last).map((l) => [l.id, { presses: 1, hints: 0 }]))

describe('저장', () => {
  it('쓴 것을 그대로 다시 읽는다', () => {
    const storage = memory()
    const a = openSave(storage)
    a.change(win(40))
    a.change((d) => { d.sound = false; d.daily['2026-12-30'] = { presses: 4, hints: 1, marks: ['✕', '⚑'] } })
    assert.deepEqual(openSave(storage).data, a.data)
  })
  it('깨진 저장 내용은 버리고 쓸 수 있는 것만 남긴다', () => {
    for (const bad of [null, '', '{', '[]', '3', 'null']) assert.equal(parseSave(bad), null)
    const d = parseSave(JSON.stringify({ lang: 'fr', best: -1, presses: 'x', done: { 40: { presses: 2, hints: 0 }, 41: { presses: 1, hints: 0 }, 39: { presses: 'a', hints: 0 }, 38: null }, daily: { 어제: { presses: 1, hints: 0, marks: [] }, '2026-01-01': { presses: 1, hints: 0 } } }))
    assert.deepEqual([d.lang, d.best, d.presses, Object.keys(d.done), d.daily], [null, 0, 0, ['40'], {}])
  })
  it('풀던 판의 횟수와 끝없는 패배의 회차를 다시 읽고, 모양이 틀린 것은 버린다', () => {
    const tries = { 39: { presses: 2, hints: 1, marks: ['3'] }, '2026-12-30': { presses: 1, hints: 0, marks: [] } }
    const endless = { run: 'k3x', n: 4, left: 9 }
    const good = parseSave(JSON.stringify({ tries, endless }))
    assert.deepEqual([good.tries, good.endless], [tries, endless])
    for (const bad of [{ run: '<b>', n: 1, left: 1 }, { run: 'a', n: -1, left: 1 }, { run: 'a', n: 1 }, 3]) assert.equal(parseSave(JSON.stringify({ endless: bad })).endless, null)
    assert.deepEqual(parseSave(JSON.stringify({ tries: { 99: tries[39], 39: { presses: 1, hints: 0 } } })).tries, {})
  })
  it('되돌려 둔 줄과 이미 설명한 것을 다시 읽고, 모양이 틀린 것은 버린다', () => {
    const tried = (undone) => ({ endless: { presses: 1, hints: 0, marks: [], undone } })
    assert.deepEqual(parseSave(JSON.stringify({ tries: tried([4, 0]) })).tries, tried([4, 0]))
    for (const bad of [[-1], ['1'], 3, null]) assert.deepEqual(parseSave(JSON.stringify({ tries: tried(bad) })).tries, {}, JSON.stringify(bad))
    assert.deepEqual(parseSave(JSON.stringify({ known: [40, 99, null, 25] })).known, [40, 25])
    assert.deepEqual(parseSave(JSON.stringify({ known: { 40: 1 } })).known, [])
  })
  it('값을 낸 힌트를 다시 읽고, 줄 번호가 아니면 그 시도를 버린다', () => {
    const at = (hinted) => parseSave(JSON.stringify({ tries: { endless: { presses: 0, hints: 1, marks: [], undone: [], hinted } } })).tries.endless
    assert.equal(at(3).hinted, 3)
    assert.equal(at('length'), undefined)
  })
  it('저장소가 막혀 있어도 게임은 돌아간다', () => {
    const blocked = { getItem() { throw new Error('막힘') }, setItem() { throw new Error('막힘') } }
    for (const storage of [blocked, null]) {
      const s = openSave(storage)
      assert.equal(s.data.sound, true)
      s.change(win(40))
      s.change((d) => { d.sound = false })
      assert.deepEqual([s.data.sound, Object.keys(s.data.done), s.failed], [false, ['40'], true])
    }
  })
  it('공간이 꽉 차 쓰기만 실패해도 이번 방문의 진행이 남고, 다시 써지면 한꺼번에 저장한다', () => {
    const storage = memory('{"lang":"ko","done":{"40":{"presses":3,"hints":1}},"presses":3}')
    const s = openSave(storage)
    storage.full = true
    s.change((d) => { d.lang = 'en' })
    s.change((d) => { win(39)(d); d.presses++ })
    storage.text = '{"lang":"ko","done":{"40":{"presses":3,"hints":1},"38":{"presses":1,"hints":0}},"presses":5}' // 그사이 다른 탭이 저장했다
    s.read()
    assert.deepEqual([s.data.lang, Object.keys(s.data.done), s.data.presses, s.failed], ['en', ['38', '39', '40'], 6, true])
    storage.full = false
    s.change((d) => { d.sound = false })
    const { lang, sound, done, presses } = openSave(storage).data
    assert.deepEqual([lang, sound, Object.keys(done), presses, s.failed], ['en', false, ['38', '39', '40'], 6, false])
  })
  it('쓰는 도중에 저장된 값이 지워지거나 깨져도 이번 방문의 진행은 남는다', () => {
    const storage = memory()
    const s = openSave(storage)
    s.change(win(40))
    for (const [n, bad] of [null, '{', '3'].entries()) {
      storage.text = bad
      s.change(win(39 - n))
    }
    assert.deepEqual(Object.keys(openSave(storage).data.done), ['37', '38', '39', '40'])
  })
})

describe('탭 두 개', () => {
  it('다른 탭이 쓴 진행을 다시 읽어 합친다', () => {
    const storage = memory()
    const [a, b] = [openSave(storage), openSave(storage)]
    a.change(win(40))
    b.change(win(39)) // 바뀌었다는 알림을 받기 전이어도 남는다
    assert.deepEqual(Object.keys(openSave(storage).data.done), ['39', '40'])
  })
})

describe('진행', () => {
  it('처음에는 세 판만 열려 있다', () => {
    assert.deepEqual(LEVELS.filter((l) => isOpen({}, l.id)).map((l) => l.id), [40, 39, 38])
    assert.equal(nextLevel({}), 40)
  })
  it('한 판을 건너뛰어도 그 뒤가 열린다', () => {
    const done = { 39: { presses: 1, hints: 0 } }
    assert.deepEqual(LEVELS.filter((l) => isOpen(done, l.id)).map((l) => l.id), [40, 39, 38, 37])
    assert.equal(nextLevel(done), 40)
  })
  it('끝까지 가면 모두 열리고 다음 판은 없다', () => {
    const done = doneUpTo(1)
    assert.equal(nextLevel(done), null)
    assert.ok(LEVELS.every((l) => isOpen(done, l.id)))
  })
  it('다시 풀면 더 나은 기록만 남는다', () => {
    const a = { presses: 2, hints: 1 }, b = { presses: 5, hints: 0 }, c = { presses: 3, hints: 0 }
    assert.equal(better(undefined, a), a)
    assert.equal(better(a, b), b, '힌트를 안 쓴 쪽이 낫다')
    assert.equal(better(b, c), c)
    assert.equal(better(c, b), c)
    assert.equal(better(a, { ...a }), a, '같으면 먼저 것을 둔다')
  })
  it('최소 횟수로, 힌트 없이 풀어야 헛손질 없이 이긴 것이다', () => {
    assert.equal(isPerfect({ k: 2 }, { presses: 2, hints: 0 }), true)
    assert.equal(isPerfect({ k: 2 }, { presses: 3, hints: 0 }), false)
    assert.equal(isPerfect({ k: 2 }, { presses: 2, hints: 1 }), false)
  })
  it('끝없는 패배에서 헛손질 없이 이기면 테이프가 한 칸 는다', () => assert.equal(refund(ROLL - 2, 2), ROLL + 1))
})

describe('공유', () => {
  it('시도마다 거리만 적어서 풀이가 드러나지 않는다', () => {
    assert.equal(mark({ end: 'win', at: -1, miss: 0 }), '⚑')
    assert.equal(mark({ end: 'pit', at: 3, miss: 2 }), '✕')
    assert.equal(mark({ end: 'off', at: -1, miss: 14 }), '9')
  })
  it('빈 줄은 빼고, 시도가 많으면 가운데를 줄인다', () => {
    assert.equal(shareText({ title: '가', head: '나', marks: [], foot: '', url: 'u' }), '가 · 나\nu')
    const text = shareText({ title: '가', head: '나', marks: Array(50).fill('1'), foot: '다', url: 'u' })
    assert.equal(text.split('\n')[1].split(' ').length, 24)
    assert.ok(text.includes('…'))
  })
  it('날짜는 기기의 달력을 따른다', () => assert.equal(today(new Date(2027, 0, 5, 23, 59)), '2027-01-05'))
})
