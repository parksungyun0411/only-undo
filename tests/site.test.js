import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { describe, it } from 'node:test'
import { TEXT, say } from '../src/i18n.js'
import { CHAPTERS, LEVELS } from '../src/levels.js'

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
