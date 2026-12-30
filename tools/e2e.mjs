// 실제 브라우저에서 처음부터 끝까지 플레이한다. 풀이기가 알려 주는 줄을 화면에서 눌러 이긴다.
// 준비: 임시 폴더에 playwright 를 설치하고 PLAYWRIGHT 로 그 경로를 알려 준다(README 의 "테스트" 참고).
// 사용: PLAYWRIGHT=/tmp/pw/node_modules/playwright/index.mjs node tools/e2e.mjs http://localhost:8000/ [스크린샷 폴더]
import assert from 'node:assert/strict'
import { parseLevel } from '../src/engine.js'
import { generate } from '../src/generate.js'
import { LEVELS, dailySpec, endlessSpec } from '../src/levels.js'
import { today } from '../src/progress.js'
import { solve } from '../src/solver.js'

const playwright = await import(process.env.PLAYWRIGHT ?? 'playwright')
const [base = 'http://localhost:8000/', shots] = process.argv.slice(2)
const browser = await playwright[process.env.BROWSER ?? 'chromium'].launch()
const problems = []
const only = process.env.ONLY?.split(',') // 예: ONLY=3,4 로 일부 단계만

async function visit({ width = 390, height = 780, ...rest } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, locale: 'ko-KR', deviceScaleFactor: 2, ...rest })
  const page = await context.newPage()
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text()))
  page.on('pageerror', (e) => problems.push(String(e)))
  page.on('request', (r) => !r.url().startsWith(base) && !r.url().startsWith('data:') && problems.push(`밖으로 나간 요청 ${r.url()}`))
  await page.goto(base)
  return page
}
const snap = (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png` })
const settled = (page) => page.waitForSelector('.play.settled', { timeout: 15000 })
const opened = async (page, name) => { await page.getByRole('heading', { name, exact: true }).waitFor(); await settled(page) }
const noOverflow = async (page, what) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${what}: 가로로 넘친다`)
const answer = (def) => solve(parseLevel(def)).solutions[0]
async function win(page, picked) {
  for (const i of picked) await page.locator('.line').nth(i).click()
  await page.waitForSelector('.play.settled.is-won', { timeout: 15000 })
}

// 1. 본편 40판을 순서대로 끝까지
if (!only || only.includes('1')) {
  const page = await visit()
  await snap(page, 'title')
  await page.click('.main')
  for (const def of LEVELS) {
    await opened(page, `${def.id}번째 패배`)
    assert.equal(await page.locator('.play.is-won').count(), 0, `${def.id}번이 이긴 채로 시작한다`)
    if (def.id === 26) await snap(page, 'play')
    await win(page, answer(def))
    if (def.id === 36) await snap(page, 'won')
    await page.click('.row.main')
  }
  await page.waitForSelector('.ending')
  assert.match(await page.locator('.lead').textContent(), /40판은 헛손질 없이/)
  await snap(page, 'ending')
  await page.click('.main')
  await page.waitForSelector('.dark')
  await snap(page, 'off')
  await page.click('.dark .row')
  await page.waitForSelector('.title .over')
  await page.reload()
  assert.equal(await page.evaluate(() => Object.keys(JSON.parse(localStorage['only-undo']).done).length), 40, '새로 고침 뒤에도 진행이 남는다')
  console.log('본편 40판 완주, 엔딩, 끄고 켜기, 저장 확인')
  await page.context().close()
}

// 2. 틀렸을 때의 안내: 횟수 초과, 이미 없던 줄, 모두 원래대로, 힌트
if (!only || only.includes('2')) {
  const page = await visit()
  await page.click('.main')
  await settled(page)
  await page.locator('.line').nth(0).click()
  await page.waitForSelector('.is-won')
  await page.evaluate(() => { localStorage['only-undo'] = JSON.stringify({ lang: 'ko', done: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [40 - i, { presses: 3, hints: 0 }])) }) })
  await page.goto('about:blank')
  await page.goto(`${base}#29`)
  await settled(page)
  await page.locator('.line').nth(1).click()
  assert.match(await page.locator('.report').textContent(), /2번은 3번이 이미 되돌렸다/)
  await page.locator('.line').nth(7).click()
  await page.locator('.line').nth(8).click()
  await page.locator('.line').nth(9).click()
  assert.match(await page.locator('.report').textContent(), /되돌리기를 다 썼다/)
  await page.getByRole('button', { name: '2개를 되돌렸다' }).click()
  assert.equal(await page.locator('.line[aria-pressed=true]').count(), 0)
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: /막혔다/ }).click()
    await page.locator('.line.hinted').click()
  }
  await page.waitForSelector('.play.settled.is-won')
  assert.match(await page.locator('.report').textContent(), /힌트 2번/)
  await page.goto(`${base}#3`)
  await page.waitForSelector('.list')
  console.log('안내 문구, 힌트만으로 풀기, 잠긴 판 막기 확인')
  await page.context().close()
}

// 3. 키보드만으로: Ctrl+Z 로 시작, 화살표로 고르고, Ctrl+Z 로 되돌리고, Enter 로 다음 판
if (!only || only.includes('3')) {
  const page = await visit({ width: 1100, height: 800 })
  await page.keyboard.press('Control+z')
  for (const def of LEVELS.slice(0, 5)) {
    await opened(page, `${def.id}번째 패배`)
    await page.keyboard.press('Control+z') // 첫 줄로 간다
    for (const i of answer(def)) {
      await page.keyboard.press('Home')
      for (let n = 0; n < i; n++) await page.keyboard.press('ArrowRight')
      await page.keyboard.press('Control+z')
    }
    await page.waitForSelector('.play.settled.is-won')
    await page.keyboard.press('Enter')
  }
  await opened(page, '35번째 패배')
  await page.goBack()
  await opened(page, '36번째 패배')
  await snap(page, 'desktop')
  console.log('키보드만으로 5판, 뒤로 가기 확인')
  await page.context().close()
}

// 4. 오늘의 패배, 끝없는 패배, 영어, 소리, 공유
if (!only || only.includes('4')) {
  const page = await visit({ width: 320, height: 568, hasTouch: true, isMobile: true })
  await noOverflow(page, '첫 화면')
  await page.getByRole('button', { name: /소리가 켜졌다/ }).tap()
  await page.getByRole('button', { name: /소리가 꺼졌다/ }).waitFor()
  await page.getByRole('button', { name: /오늘도 졌다/ }).tap()
  await settled(page)
  await noOverflow(page, '오늘의 패배')
  const { seed, spec } = dailySpec(today())
  await win(page, answer(generate(seed, spec)))
  await page.evaluate(() => { navigator.clipboard.writeText = async (text) => { window.copied = text } })
  await page.getByRole('button', { name: /결과를 혼자 봤다/ }).tap()
  const text = await page.evaluate(() => window.copied)
  assert.match(text, /^되돌리기만 · 오늘의 패배 \d{4}-\d{2}-\d{2}\n.*⚑\n되돌리기 \d번 · 힌트 0번\nhttp.*#daily$/)
  await page.evaluate(() => { Math.random = () => 0.5 }) // 회차 이름을 고정해서 어떤 판이 나올지 알 수 있게 한다
  const round = (0.5).toString(36).slice(2, 8)
  await page.goto(`${base}#endless`)
  for (let n = 0; n < 12; n++) {
    await opened(page, `끝없는 패배 ${n + 1}판째`)
    await noOverflow(page, `끝없는 패배 ${n + 1}`)
    const { seed, spec } = endlessSpec(round, n)
    await win(page, answer(generate(seed, spec)))
    await page.locator('.row.main').tap()
  }
  // 이제 일부러 테이프를 다 쓴다: 지웠다 살리기를 되풀이하면 한 번에 한 칸씩 준다
  await opened(page, '끝없는 패배 13판째')
  const free = await page.evaluate(() => [...document.querySelectorAll('.line')].findIndex((b) => b.dataset.state === 'death' || b.dataset.state === 'live'))
  while (await page.locator('.line:enabled').count()) await page.locator('.line').nth(free).tap()
  await page.getByRole('button', { name: /테이프를 다 썼다/ }).tap()
  await page.getByRole('heading', { name: '끝없는 패배 1판째', exact: true }).waitFor()
  await page.goto(base)
  await page.getByRole('button', { name: /최고 12판/ }).waitFor()
  await page.getByRole('button', { name: /English/ }).tap()
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'en')
  await noOverflow(page, '영어 첫 화면')
  await snap(page, 'english-320')
  console.log('오늘의 패배, 공유 문구, 끝없는 패배, 영어, 320px 확인')
  await page.context().close()
}

// 5. 320px 에서 40판 모두 넘치지 않고, 누를 곳이 44px 이상인지. 움직임 줄이기도 켠다.
if (!only || only.includes('5')) {
  const page = await visit({ width: 320, height: 568, reducedMotion: 'reduce' })
  await page.evaluate(() => { localStorage['only-undo'] = JSON.stringify({ lang: 'ko', done: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [i + 1, { presses: 3, hints: 0 }])) }) })
  for (const { id } of LEVELS) {
    await page.goto('about:blank')
    await page.goto(`${base}#${id}`)
    await settled(page)
    await noOverflow(page, `${id}번`)
    const small = await page.evaluate(() => [...document.querySelectorAll('.line, .row')].filter((b) => { const r = b.getBoundingClientRect(); return r.width < 40 || r.height < 44 }).length)
    assert.equal(small, 0, `${id}번: 작은 버튼`)
  }
  await page.goto(`${base}#list`)
  await noOverflow(page, '판 고르기')
  console.log('320px 에서 40판 확인')
  await page.context().close()
}

// 6. 다시 실행해 보여 주는 동안 끼어들기, 탭 두 개
if (!only || only.includes('6')) {
  const page = await visit()
  const def = LEVELS.find((l) => l.id === 36)
  const [first, second] = answer(def)
  const line = (i) => page.locator('.line').nth(i)
  const fresh = async () => {
    await page.evaluate(() => { localStorage['only-undo'] = JSON.stringify({ lang: 'ko', done: { 40: { presses: 1, hints: 0 }, 39: { presses: 1, hints: 0 } } }) })
    await page.goto('about:blank')
    await page.goto(`${base}#36`)
    await opened(page, '36번째 패배')
    await line(first).click()
    await settled(page)
  }
  await fresh()
  await line(second).click()
  assert.equal(await page.locator('.play.settled').count(), 0, '아직 보여 주는 중이어야 한다')
  assert.equal(await page.locator('.rows[inert]').count(), 1, '이긴 뒤 보여 주는 동안에는 옛 줄을 누를 수 없다')
  await page.keyboard.press('Control+z')
  await page.waitForSelector('.play.settled.is-won', { timeout: 500 })
  assert.equal(await page.locator('.line[aria-pressed=true]').count(), 2, 'Ctrl+Z 는 건너뛰기만 한다')

  await fresh()
  await line(second).click()
  await page.locator('.seek input').press('ArrowRight')
  await page.waitForSelector('.play.settled.is-won', { timeout: 500 })
  await page.getByRole('button', { name: /그 전 판으로/ }).waitFor()

  await fresh()
  assert.equal(await page.locator('.board.pointing').count(), 0, '되돌린 기록에는 길이 없으므로 나머지 길을 흐리지 않는다')
  await line(0).focus()
  assert.equal(await page.evaluate(() => {
    const press = (init) => { const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }); document.activeElement.dispatchEvent(e); return e.defaultPrevented }
    return [press({ key: 'ArrowRight', altKey: true }), press({ key: 'z', code: 'KeyZ' }), press({ key: 'ㅋ', code: 'KeyZ', ctrlKey: true })].join()
  }), 'false,false,true')

  await fresh()
  const other = await page.context().newPage()
  await other.goto(`${base}#38`)
  await opened(other, '38번째 패배')
  await win(page, [second])
  await win(other, answer(LEVELS.find((l) => l.id === 38)))
  assert.deepEqual(await page.evaluate(() => Object.keys(JSON.parse(localStorage['only-undo']).done)), ['36', '38', '39', '40'], '두 탭의 진행이 모두 남는다')
  console.log('끼어들기, 단축키, 탭 두 개 확인')
  await page.context().close()
}

await browser.close()
assert.deepEqual([...new Set(problems)], [], '콘솔 오류나 외부 요청이 없어야 한다')
console.log('콘솔 오류 0, 외부 요청 0')
