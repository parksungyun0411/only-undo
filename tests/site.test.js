import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { describe, it } from 'node:test'
import { TEXT, say } from '../src/i18n.js'
import { CHAPTERS, LEVELS, dailySpec } from '../src/levels.js'
import { HINT_COST, ROLL, isOpen, isPerfect, mark, refund, shareText } from '../src/progress.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const sources = readdirSync(new URL('../src/', import.meta.url)).map((f) => `src/${f}`)

describe('글', () => {
  it('한국어와 영어의 열쇠와 빈칸 이름이 같다', () => {
    const holes = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join()
    assert.deepEqual(Object.keys(TEXT.ko).sort(), Object.keys(TEXT.en).sort())
    for (const key of Object.keys(TEXT.ko)) assert.equal(holes(TEXT.ko[key]), holes(TEXT.en[key]), key)
  })
  it('빈칸을 채우고, 없는 열쇠는 바로 알린다', () => {
    assert.equal(say('ko', 'play.level', { n: 7 }), '7번째 패배')
    assert.throws(() => say('ko', '없음'), /없는 글/)
  })
  it('코드가 부르는 글이 모두 있고, 안 쓰는 글이 없다', () => {
    const code = sources.filter((f) => f !== 'src/i18n.js').map(read).join('\n')
    const called = new Set([...code.matchAll(/'((?:row|title|list|play|end|say|entry|board|note|off|share)\.[\w.]+)'/g)].map((m) => m[1]))
    for (const key of called) assert.ok(key in TEXT.ko, key)
    const dynamic = [...CHAPTERS.map((c) => `chapter.${c.id}`), ...LEVELS.map((l) => `note.${l.id}`), ...['R', 'L', 'U', 'D'].map((d) => `entry.${d}`), 'end.pit', 'end.clock', 'title', 'unsaved', ...['piece', 'flag', 'wall', 'pit', 'crack', 'box', 'clock'].map((k) => `board.${k}`)]
    for (const key of Object.keys(TEXT.ko)) assert.ok(called.has(key) || dynamic.includes(key), `안 쓰는 글: ${key}`)
  })
})

describe('조건을 적은 문장이 판정과 같다', () => {
  const readme = read('README.md').split('\n')
  const mode = (name) => readme.find((line) => line.startsWith(`| ${name} |`))
  it('◎ 를 설명하는 곳마다 힌트와 헛손질을 함께 적는다', () => {
    const [def] = LEVELS
    const judged = [[0, 0], [1, 0], [0, 1]].map(([wasted, hints]) => isPerfect(def, { presses: def.k + wasted, hints }))
    assert.deepEqual(judged, [true, false, false])
    const about = (line) => line.slice(line.indexOf('◎'))
    const places = (t) => [about(t['list.legend']), t['list.perfect'], t['end.lead'].split('\n')[1]]
    for (const place of [...places(TEXT.ko), about(mode('본편'))]) assert.match(place, /힌트와 헛손질 없이/)
    for (const place of places(TEXT.en)) assert.match(place, /without a hint or a wasted press/)
  })
  it('README 의 본편: 판 수와 건너뛸 수 있는 판', () => {
    assert.equal(LEVELS.length, 40)
    assert.equal(LEVELS.filter((l) => isOpen({}, l.id)).length, 3)
    assert.match(mode('본편'), /40판\. 막히면 두 판까지 건너뛸 수 있음/)
  })
  it('README 의 오늘의 패배: 요일별 개수와 공유 기호', () => {
    const week = Array.from({ length: 7 }, (_, i) => dailySpec(`2026-12-${20 + i}`).spec.k) // 20일이 일요일
    assert.deepEqual(week, [3, 2, 2, 2, 2, 2, 3])
    assert.match(mode('오늘의 패배'), /토요일과 일요일은 세 개를 되돌림/)
    const marks = [{ end: 'off', at: -1, miss: 4 }, { end: 'pit', at: 2, miss: 4 }, { end: 'clock', at: 2, miss: 4 }, { end: 'win', at: -1, miss: 0 }].map(mark)
    assert.deepEqual(marks, ['4', '✕', '✕', '⚑'])
    assert.match(mode('오늘의 패배'), /몇 칸이었는지\(숫자, 말이 둘이면 더한 값\), 죽었는지\(✕\), 이겼는지\(⚑\)/)
    const cut = (n) => shareText({ title: '', head: '', marks: Array(n).fill('1') }).includes('…')
    assert.deepEqual([cut(24), cut(25)], [false, true])
    assert.match(mode('오늘의 패배'), /24번을 넘으면 가운데를 줄임/)
  })
  it('끝없는 패배: 테이프와 힌트의 값', () => {
    assert.deepEqual([ROLL, HINT_COST, refund(0, 2)], [12, 3, 3])
    assert.match(mode('끝없는 패배'), /테이프 12칸으로 시작해.*최대 개수보다 한 칸 더 받음\. 힌트에는 3칸이 듦/)
    assert.match(TEXT.ko['note.endless'], /최대 개수보다 한 칸 더 받는다/)
    assert.match(TEXT.en['note.endless'], /one strip more than the most you can undo/)
  })
})

describe('배포', () => {
  it('하위 경로에서도 열리도록 경로가 모두 상대 경로다', () => {
    const html = read('index.html')
    const links = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1])
    assert.ok(links.length >= 3)
    for (const link of links) assert.doesNotMatch(link, /^(\/|https?:)/, link)
  })
  it('바깥 주소를 부르지 않는다', () => {
    const quiet = (text) => text.replaceAll('http://www.w3.org/2000/svg', '').replace(/<meta property="og:[^>]+>/g, '') // og: 는 브라우저가 부르지 않는다
    for (const file of ['index.html', 'styles.css', ...sources]) assert.doesNotMatch(quiet(read(file)), /https?:\/\//, file)
  })
  it('공유 미리보기 그림이 저장소에 있다', () => {
    const [, path] = read('index.html').match(/og:image" content="https:\/\/parksungyun0411\.github\.io\/only-undo\/([^"]+)"/)
    assert.ok(existsSync(new URL(`../${path}`, import.meta.url)), path)
  })
  it('규칙 모듈은 화면을 모른다', () => {
    for (const file of ['engine', 'solver', 'generate', 'levels', 'progress', 'labels']) assert.doesNotMatch(read(`src/${file}.js`), /\b(document|window|localStorage)\b/, file)
  })
})
