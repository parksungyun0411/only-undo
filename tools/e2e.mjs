// 실제 브라우저에서 처음부터 끝까지 플레이한다. 풀이기가 알려 주는 줄을 화면에서 눌러 이긴다.
// 준비: 임시 폴더에 playwright 를 설치하고 PLAYWRIGHT 로 그 경로를 알려 준다(README 의 "테스트" 참고).
// 사용: PLAYWRIGHT=/tmp/pw/node_modules/playwright/index.mjs node tools/e2e.mjs http://localhost:8000/ [스크린샷 폴더]
import assert from 'node:assert/strict'
import { parseLevel, simulate, toggle } from '../src/engine.js'
import { generate } from '../src/generate.js'
import { TEXT } from '../src/i18n.js'
import { LEVELS, dailySpec, endlessSpec, lessons } from '../src/levels.js'
import { today } from '../src/progress.js'
import { solve } from '../src/solver.js'
import { pressEach, tabDuring, blocked, full } from './checks.mjs'

const playwright = await import(process.env.PLAYWRIGHT ?? 'playwright')
const [base = 'http://localhost:8000/', shots] = process.argv.slice(2)
const browser = await playwright[process.env.BROWSER ?? 'chromium'].launch()
const problems = []
const only = process.env.ONLY?.split(',') // 예: ONLY=3,4 로 일부 단계만

async function visit({ width = 390, height = 780, init, ...rest } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, locale: 'ko-KR', deviceScaleFactor: 2, ...rest })
  const page = await context.newPage()
  if (init) await page.addInitScript(init)
  // chrome:// 는 페이지가 아니라 Playwright 가 Firefox 안에 넣은 코드의 경고다
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !m.location().url.startsWith('chrome://') && problems.push(m.text()))
  page.on('pageerror', (e) => problems.push(String(e)))
  page.on('request', (r) => !r.url().startsWith(base) && !r.url().startsWith('data:') && problems.push(`밖으로 나간 요청 ${r.url()}`))
  await page.goto(base)
  return page
}
const snap = (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png` })
const settled = (page) => page.waitForSelector('.play.settled', { timeout: 15000 })
const opened = async (page, name) => { await page.getByRole('heading', { name, exact: true }).waitFor(); await settled(page) }
const noOverflow = async (page, what) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${what}: 가로로 넘친다`)
/** 실제로 그려진 번호를 잰다. 빠지거나, 서로 겹치거나, 말이나 벽에 걸치면 실패한다. */
let smallest = Infinity
async function readable(page, what) {
  const { shown, ran, hits, px } = await page.evaluate(() => {
    // getBoundingClientRect 는 Firefox 에서만 테두리까지 넣으므로, 테두리를 뺀 모양을 화면 좌표로 옮겨 잰다
    const box = (node) => { const b = node.getBBox(); const m = node.getScreenCTM(); return { left: m.e + b.x * m.a, right: m.e + (b.x + b.width) * m.a, top: m.f + b.y * m.d, bottom: m.f + (b.y + b.height) * m.d } }
    const board = document.querySelector('.board')
    const scale = board.getScreenCTM().a
    const origin = board.getScreenCTM().f
    const texts = [...document.querySelectorAll('.numbers text')].map((node) => {
      // 글자 상자에는 브라우저마다 다른 빈칸이 붙는다. 첫 글자의 시작과 끝 글자의 끝, 숫자의 높이만 본다
      const base = origin + Number(node.getAttribute('y')) * scale
      const x = (at) => node.getScreenCTM().e + at.x * scale
      return { name: node.textContent, left: x(node.getStartPositionOfChar(0)), right: x(node.getEndPositionOfChar(node.getNumberOfChars() - 1)), top: base - 6.6 * scale, bottom: base }
    })
    const solid = [...document.querySelectorAll('.wall rect, .piece .body > :first-child')].map((node) => ({ name: node.tagName, ...box(node) }))
    const hit = (a, b, slack) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > slack && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > slack
    // 둥근 말은 네모 상자의 모서리가 비어 있으므로 원으로 잰다
    const round = (a, b) => { const [x, y, r] = [(b.left + b.right) / 2, (b.top + b.bottom) / 2, (b.right - b.left) / 2]; return Math.hypot(x - Math.max(a.left, Math.min(x, a.right)), y - Math.max(a.top, Math.min(y, a.bottom))) < r - 0.5 }
    return {
      shown: [...document.querySelectorAll('.numbers tspan')].map((n) => Number(n.dataset.line) + 1).sort((a, b) => a - b).join(),
      ran: [...document.querySelectorAll('.line')].flatMap((b, i) => (['live', 'death'].includes(b.dataset.state) && b.querySelector(':scope > .icon') ? [i + 1] : [])).join(),
      hits: texts.flatMap((a, i) => [...texts.slice(0, i).filter((b) => hit(a, b, 0.3)), ...solid.filter((b) => (b.name === 'circle' ? round(a, b) : hit(a, b, 0.5)))].map((b) => `${a.name} / ${b.name}`)),
      px: 9.5 * scale,
    }
  })
  assert.deepEqual(hits, [], `${what}: 번호가 겹친다`)
  assert.equal(shown, ran, `${what}: 실행된 번호가 모두 지도에 있어야 한다`)
  smallest = Math.min(smallest, px)
}
const answer = (def) => solve(parseLevel(def)).solutions[0]
const pressed = (page) => page.evaluate(() => [...document.querySelectorAll('.line')].flatMap((b, i) => (b.getAttribute('aria-pressed') === 'true' ? [i] : [])))
/** 설명은 이 판에 나오는 것 가운데 아직 이겨 본 적 없는 것만, 빠짐없이 나와야 한다. */
const known = new Set()
async function taught(page, def, extra, what) {
  const expected = lessons(def).filter((id) => !known.has(id)).map((id) => TEXT.ko[`note.${id}`])
  assert.deepEqual(await page.locator('.note p').allTextContents(), [...expected, ...extra], `${what}: 설명`)
  lessons(def).forEach((id) => known.add(id))
}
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
    await readable(page, `${def.id}번 처음`)
    if (def.id === 26) await snap(page, 'play')
    await win(page, answer(def))
    await page.waitForTimeout(700) // 이긴 말이 뛰는 동안에는 재지 않는다
    await readable(page, `${def.id}번 이긴 뒤`)
    if (def.id === 36) await snap(page, 'won')
    await page.click('.row.main')
  }
  await page.waitForSelector('.ending')
  assert.match(await page.locator('.lead').textContent(), /40판은 힌트와 헛손질 없이/)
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
  await page.reload() // 새로 고쳐도 되돌린 줄과 누른 횟수가 남는다
  await opened(page, '29번째 패배')
  assert.deepEqual(await pressed(page), [7, 8])
  await page.getByRole('button', { name: '2개를 되돌렸다' }).click()
  assert.deepEqual(await pressed(page), [])
  await page.reload()
  await opened(page, '29번째 패배')
  assert.deepEqual(await pressed(page), [], '모두 원래대로 한 것도 남는다')
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: /막혔다/ }).click()
    await page.locator('.line.hinted').click()
  }
  await page.waitForSelector('.play.settled.is-won')
  assert.match(await page.locator('.report').textContent(), /^4번 눌러서 되돌렸다. 힌트 2번/)
  for (const undone of [[99], answer(LEVELS.find((l) => l.id === 28)), [0, 1, 2, 3]]) { // 판이 바뀌어 맞지 않게 된 저장값
    await page.evaluate((saved) => { const all = JSON.parse(localStorage['only-undo']); all.tries[28] = saved; localStorage['only-undo'] = JSON.stringify(all) }, { presses: 1, hints: 0, marks: [], undone })
    await page.goto('about:blank')
    await page.goto(`${base}#28`)
    await opened(page, '28번째 패배')
    assert.deepEqual([await pressed(page), await page.locator('.is-won').count()], [[], 0], `맞지 않는 저장값 ${undone}`)
  }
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
  const first = generate(seed, spec)
  await taught(page, first, [], '본편을 하지 않고 연 오늘의 패배')
  const [one, ...others] = answer(first)
  await page.locator('.line').nth(one).tap()
  await page.reload()
  await settled(page)
  assert.deepEqual(await pressed(page), [one], '새로 고쳐도 되돌린 줄이 남는다')
  await win(page, others)
  await page.evaluate(() => { navigator.clipboard.writeText = async (text) => { window.copied = text } })
  await page.getByRole('button', { name: /결과를 혼자 봤다/ }).tap()
  const text = await page.evaluate(() => window.copied)
  assert.match(text, /^되돌리기만 · 오늘의 패배 \d{4}-\d{2}-\d{2}\n.*⚑\n되돌리기 \d번 · 힌트 0번\nhttp.*#daily$/)
  await page.reload()
  await settled(page)
  await page.evaluate(() => { navigator.clipboard.writeText = async (text) => { window.copied = text } })
  await page.getByRole('button', { name: /결과를 혼자 봤다/ }).tap()
  assert.equal(await page.evaluate(() => window.copied), text, '다시 들어와도 처음 푼 결과를 복사할 수 있다')
  await page.evaluate(() => { Math.random = () => 0.5 }) // 회차 이름을 고정해서 어떤 판이 나올지 알 수 있게 한다
  const round = (0.5).toString(36).slice(2, 8)
  await page.goto(`${base}#endless`)
  for (let n = 0; n < 12; n++) {
    await opened(page, `끝없는 패배 ${n + 1}판째`)
    await noOverflow(page, `끝없는 패배 ${n + 1}`)
    const { seed, spec } = endlessSpec(round, n)
    const def = generate(seed, spec)
    await taught(page, def, n ? [] : [TEXT.ko['note.endless']], `끝없는 패배 ${n + 1}`)
    await win(page, answer(def))
    await page.locator('.row.main').tap()
  }
  // 이제 일부러 테이프를 다 쓴다: 지웠다 살리기를 되풀이하면 한 번에 한 칸씩 준다
  await opened(page, '끝없는 패배 13판째')
  const left = async () => Number((await page.locator('.tickets').textContent()).match(/테이프 (\d+)칸/)[1])
  const before = await left()
  await page.locator('.line:not([data-state=void])').first().tap()
  await page.reload()
  await opened(page, '끝없는 패배 13판째')
  assert.equal(await left(), before - 1, '새로 고쳐도 쓴 테이프는 돌아오지 않는다')
  assert.equal((await pressed(page)).length, 1, '쓴 테이프로 되돌린 줄도 그대로다')
  await page.getByRole('button', { name: '1개를 되돌렸다' }).tap()
  const free = await page.evaluate(() => [...document.querySelectorAll('.line')].findIndex((b) => b.dataset.state === 'death' || b.dataset.state === 'live'))
  while (await page.locator('.line:enabled').count()) {
    const n = await left()
    assert.ok(await page.locator('.strip:not(.used)').count() <= n, '쓸 수 있는 칸 그림은 남은 테이프보다 많을 수 없다')
    assert.equal(await page.getByRole('button', { name: /막혔다/ }).isDisabled(), n <= 3, `테이프 ${n}칸에서 힌트`)
    await page.locator('.line').nth(free).tap()
  }
  assert.equal(await page.locator('.strip:not(.used)').count(), 0, '테이프가 0칸이면 쓸 수 있는 칸도 없다')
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
    await readable(page, `320px ${id}번`)
    const small = await page.evaluate(() => [...document.querySelectorAll('.line, .row')].filter((b) => { const r = b.getBoundingClientRect(); return r.width < 40 || r.height < 44 }).length)
    assert.equal(small, 0, `${id}번: 작은 버튼`)
  }
  await page.goto(`${base}#list`)
  await noOverflow(page, '판 고르기')
  assert.ok(smallest >= 9, `가장 작은 번호가 ${smallest}px 이다`)
  console.log(`320px 에서 40판 확인, 지도 번호는 가장 작아도 ${smallest.toFixed(1)}px`)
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

  // 보여 주는 동안 더 되돌릴 수 없는 줄을 눌렀을 때, 안 되는 까닭이 결과 문구에 덮이지 않는다
  const level = parseLevel(def)
  const why = (undone, i) => toggle(level, new Set(undone), i).why
  const wrong = level.tape.findIndex((_, i) => why([first], i) === 'undo' && simulate(level, new Set([first, i])).end !== 'win')
  await fresh()
  await line(wrong).click()
  assert.equal(await page.locator('.play.settled').count(), 0, '아직 보여 주는 중이어야 한다')
  await line(level.tape.findIndex((_, i) => why([first, wrong], i) === 'empty')).click()
  await settled(page)
  assert.equal(await page.locator('.report').textContent(), TEXT.ko['say.empty'], '되돌릴 수 없는 까닭')

  await fresh()
  const other = await page.context().newPage()
  await other.goto(`${base}#38`)
  await opened(other, '38번째 패배')
  await win(page, [second])
  await win(other, answer(LEVELS.find((l) => l.id === 38)))
  assert.deepEqual(await page.evaluate(() => Object.keys(JSON.parse(localStorage['only-undo']).done)), ['36', '38', '39', '40'], '두 탭의 진행이 모두 남는다')
  await page.addInitScript(() => { delete Array.prototype.with })
  await page.reload()
  await page.getByText(/브라우저가 오래된 것입니다/).waitFor()
  assert.equal(await page.locator('button').count(), 0, '오래된 브라우저에서는 안내만 보인다')
  console.log('끼어들기, 단축키, 탭 두 개, 오래된 브라우저 안내 확인')
  await page.context().close()
}

const everyWin = Object.fromEntries(LEVELS.map((l) => [l.id, { presses: l.k, hints: 0 }]))
const seed = (page, saved) => page.evaluate((text) => { window.full = false; localStorage['only-undo'] = text }, typeof saved === 'string' ? saved : JSON.stringify(saved))
const reopen = async (page, hash = '') => { await page.goto('about:blank'); await page.goto(base + hash) }

// 7. 누를 수 있는 것을 모두 자판으로 눌러 보고, 그때마다 초점이 남는지
if (!only || only.includes('7')) {
  const page = await visit({ width: 1100, height: 800, reducedMotion: 'reduce' })
  const quiet = async () => {
    await page.waitForTimeout(40)
    await page.waitForFunction(() => !document.querySelector('.loading') && (!document.querySelector('.play') || document.querySelector('.play.settled')), null, { timeout: 15000 })
  }
  const screen = (hash, saved = {}, then = async () => {}) => async () => {
    await seed(page, { lang: 'ko', sound: false, ...saved })
    await reopen(page, hash)
    await page.waitForSelector('#sheet button')
    await quiet()
    await then()
  }
  const def = LEVELS.find((l) => l.id === 36)
  const [first, second] = answer(def)
  const done = { 40: { presses: 1, hints: 0 }, 39: { presses: 1, hints: 0 } }
  const tries = (key, undone = []) => ({ [key]: { presses: 1, hints: 0, marks: [], undone } })
  const beat = () => win(page, [second])
  const screens = {
    '처음 온 첫 화면': screen(''),
    '이어서 할 첫 화면': screen('', { done, endless: { run: 'abc', n: 2, left: 5 } }),
    '판 고르기': screen('#list', { done }),
    '다 이긴 판 고르기': screen('#list', { done: everyWin }),
    '정말 지울지 묻는 판 고르기': screen('#list', { done }, () => page.getByRole('button', { name: /진행 지우기/ }).click()),
    '판의 처음': screen('#36', { done }),
    '하나를 되돌린 판': screen('#36', { done, tries: tries(36, [first]) }),
    '이긴 판': screen('#36', { done, tries: tries(36, [first]) }, beat),
    '결과를 복사한 판': screen('#36', { done, tries: tries(36, [first]) }, async () => { await beat(); await page.getByRole('button', { name: /결과를 혼자 봤다/ }).click() }),
    '오늘의 패배': screen('#daily'),
    '끝없는 패배': screen('#endless', { endless: { run: 'abc', n: 1, left: 12 } }),
    '테이프가 한 칸 남은 끝없는 패배': screen('#endless', { endless: { run: 'abc', n: 1, left: 1 } }),
    '테이프를 다 쓴 끝없는 패배': screen('#endless', { endless: { run: 'abc', n: 1, left: 0 } }),
    '끝': screen('#end', { done: everyWin }),
    '꺼진 화면': screen('#end', { done: everyWin }, () => page.click('.main')),
  }
  let tried = 0
  const lost = []
  for (const [name, ready] of Object.entries(screens)) {
    for (const key of /하나를|^이긴/.test(name) ? ['Enter', 'Control+z', 'Backspace', 'ArrowRight'] : ['Enter']) {
      const found = await pressEach(page, ready, quiet, key)
      assert.ok(found.tried > 0, `${name}: 누를 것이 없다`)
      tried += found.tried
      if (found.lost.length) lost.push(`${name}: ${found.lost.join(', ')}`)
    }
  }
  assert.deepEqual(lost, [], '누른 뒤 초점을 잃는다')
  console.log(`화면 ${Object.keys(screens).length}가지에서 자판으로 ${tried}번 눌러 초점 확인`)

  // 다시 보여 주는 동안 Tab 으로 옮겨 가도 초점은 그 자리에 남는다
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const shown = async () => {
    assert.equal(await page.locator('.play.settled').count(), 0, '아직 보여 주는 중이어야 한다')
    await settled(page)
  }
  const open = (hash, saved) => async () => { await seed(page, { lang: 'ko', sound: false, ...saved }); await reopen(page, hash); await page.waitForSelector('.play') }
  const from = (hash, saved, i) => async () => { await open(hash, saved)(); await settled(page); await page.locator('.line').nth(i).focus() }
  const enter = () => page.keyboard.press('Enter')
  const replays = {
    '판을 열 때': [open('#36', { done }), async () => {}],
    '끝없는 패배를 열 때': [open('#endless', { endless: { run: 'abc', n: 1, left: 12 } }), async () => {}],
    '되돌릴 때': [from('#36', { done }, first), enter],
    '이길 때': [from('#36', { done, tries: tries(36, [first]) }, second), enter],
    '테이프가 떨어질 때': [from('#endless', { endless: { run: 'abc', n: 3, left: 1 } }, 0), enter],
  }
  let moved = 0
  for (const [name, [ready, act]] of Object.entries(replays)) {
    const { tried: n, lost: gone } = await tabDuring(page, ready, act, shown)
    assert.ok(n > 0, `${name}: 옮겨 갈 곳이 없다`)
    assert.deepEqual(gone, [], `${name}: 다시 보여 주는 동안 옮긴 초점을 잃는다`)
    moved += n
  }
  await replays['이길 때'][0]()
  await beat()
  await page.getByRole('button', { name: '다시 보기' }).focus()
  await enter()
  await page.getByRole('button', { name: /판 고르기로/ }).focus()
  await shown()
  assert.match(await page.evaluate(() => document.activeElement.textContent), /판 고르기로/, '이긴 판을 다시 보는 동안 고른 줄')
  console.log(`다시 보여 주는 동안 Tab 으로 ${moved}번 옮겨 초점 확인`)
  await page.context().close()
}

// 8. 저장소가 막히거나 꽉 차거나 망가져도 이번 방문의 진행과 설정은 남는지
if (!only || only.includes('8')) {
  const size = { width: 1100, height: 800, reducedMotion: 'reduce' }
  const stored = (page) => page.evaluate(() => JSON.parse(localStorage['only-undo']))
  const move = async (page, hash, selector) => { await page.evaluate((h) => { location.hash = h }, hash); await page.waitForSelector(selector) }
  const beat = async (page, id) => {
    await page.evaluate((h) => { location.hash = h }, id)
    await opened(page, `${id}번째 패배`)
    await win(page, answer(LEVELS.find((l) => l.id === id)))
  }
  const counted = async (page) => { await move(page, 'list', '.list'); return page.locator('.game.won').count() }
  const muted = (page) => page.getByRole('button', { name: /소리가 꺼졌다/ }).count()
  const told = async (page) => (await page.locator('#unsaved').allTextContents()).join('') !== ''
  const mute = async (page) => { await page.getByRole('button', { name: /소리가 켜졌다/ }).click(); await page.getByRole('button', { name: /소리가 꺼졌다/ }).waitFor() }
  const erase = async (page) => {
    await move(page, 'list', '.list')
    await page.getByRole('button', { name: /진행 지우기/ }).click()
    await page.getByRole('button', { name: /정말 지우기/ }).click()
  }
  const old = { lang: 'ko', sound: true, done: { 40: { presses: 7, hints: 1 } }, presses: 7 }

  /** 소리를 끄고, 세 판과 끝없는 패배 한 판을 이기고, 말을 바꾼 뒤에 모두 그대로인지 */
  async function stay(page, name) {
    await mute(page)
    for (const id of [40, 39, 38]) await beat(page, id)
    assert.equal(await counted(page), 3, `${name}: 이긴 판이 사라졌다`)
    assert.equal(await page.locator('.game.open').count(), 3, `${name}: 다음 판이 열리지 않았다`)
    assert.equal(await muted(page), 1, `${name}: 끈 소리가 다시 켜졌다`)
    await page.evaluate(() => { Math.random = () => 0.5; location.hash = 'endless' })
    await opened(page, '끝없는 패배 1판째')
    const { seed, spec } = endlessSpec((0.5).toString(36).slice(2, 8), 0)
    await win(page, answer(generate(seed, spec)))
    await move(page, '', '.title .main')
    await page.getByRole('button', { name: /2판째 이어서 · 최고 1판/ }).waitFor({ timeout: 3000 })
    await page.getByRole('button', { name: /English/ }).click()
    await page.getByRole('button', { name: /Unmute/ }).click()
    assert.deepEqual([await page.evaluate(() => document.documentElement.lang), await page.getByRole('button', { name: /Sound came on/ }).count()], ['en', 1], `${name}: 고른 말이나 소리가 되돌아갔다`)
  }
  const rows = {
    async '저장소가 막힘'(name) {
      const page = await visit({ ...size, init: blocked })
      await stay(page, name)
      assert.ok(await told(page), '저장하지 못한다는 안내가 없다')
      return page
    },
    async '처음 왔는데 꽉 참'(name) {
      const page = await visit({ ...size, init: full })
      await stay(page, name)
      assert.ok(await told(page), '저장하지 못한다는 안내가 없다')
      return page
    },
    async '예전 진행이 있고 꽉 참, 뒤에 공간이 남'(name) {
      const page = await visit({ ...size, init: full })
      await seed(page, old)
      await reopen(page)
      await stay(page, name)
      assert.ok(await told(page), '저장하지 못한다는 안내가 없다')
      assert.deepEqual(await stored(page), old)
      await page.evaluate(() => { window.full = false })
      await page.getByRole('button', { name: /한국어/ }).click()
      const { lang, done, endless, best } = await stored(page)
      assert.deepEqual([await told(page), lang, Object.keys(done).length, done[40].hints, endless.n, best], [false, 'ko', 3, 0, 1, 1], '공간이 난 뒤에도 저장되지 않는다')
      return page
    },
    async '예전 진행이 있고 꽉 찼을 때 진행 지우기'() {
      const page = await visit({ ...size, init: full })
      await seed(page, old)
      await reopen(page)
      await erase(page)
      await mute(page)
      assert.deepEqual([await page.locator('.game.won').count(), await told(page)], [0, true], '지운 진행이 되살아났다')
      await page.evaluate(() => { window.full = false })
      await beat(page, 39)
      const { done, sound, presses } = await stored(page)
      assert.deepEqual([Object.keys(done), sound, presses], [['39'], false, answer(LEVELS.find((l) => l.id === 39)).length])
      return page
    },
    async '망가진 값'() {
      const page = await visit(size)
      const odd = '{"lang":3,"sound":"x","done":[1],"daily":"x","tries":7,"known":{},"endless":[],"best":"x","presses":-1}'
      for (const text of [odd, '', '{', '[]', 'null', '"글"']) {
        await seed(page, text)
        await reopen(page)
        assert.equal(await counted(page), 0, text)
        await beat(page, 40)
        assert.deepEqual(Object.keys((await stored(page)).done), ['40'], text)
        // 쓰는 도중에 읽을 수 없게 되어도 이번 방문의 진행은 남는다
        await seed(page, text === odd ? '' : text)
        await beat(page, 39)
        assert.deepEqual(Object.keys((await stored(page)).done), ['39', '40'], `쓰는 도중 ${text}`)
      }
      assert.ok(!(await told(page)))
      return page
    },
    async '첫 배포 때의 형식'() {
      const page = await visit(size)
      await seed(page, { lang: 'ko', sound: false, done: old.done, daily: {}, tries: { 39: { presses: 2, hints: 1, marks: ['3'] } }, endless: { run: 'k3x', n: 4, left: 9 }, best: 4, presses: 9 })
      await reopen(page)
      await page.getByRole('button', { name: /5판째 이어서 · 최고 4판/ }).waitFor()
      assert.deepEqual([await muted(page), await counted(page)], [1, 1])
      await beat(page, 39)
      const { done, best, endless } = await stored(page)
      assert.deepEqual([Object.keys(done), done[39].hints, best, endless.n], [['39', '40'], 1, 4, 4])
      return page
    },
    async '탭 두 개, 한쪽만 꽉 참, 진행 지우기'() {
      const page = await visit({ ...size, init: full })
      const other = await page.context().newPage()
      await other.goto(base)
      await beat(page, 40)
      await move(page, '', '.title .main')
      await mute(other)
      await page.getByRole('button', { name: /소리가 꺼졌다/ }).waitFor({ timeout: 3000 })
      await beat(other, 39)
      assert.equal(await counted(page), 2, '다른 탭이 저장하자 이 탭의 진행이 사라졌다')
      await page.evaluate(() => { window.full = false })
      await beat(page, 38)
      const now = await stored(page)
      assert.deepEqual([Object.keys(now.done), now.sound], [['38', '39', '40'], false])
      // 한 탭에서 지운 진행은 꽉 찬 다른 탭이 다시 저장해도 되살아나지 않는다
      await page.evaluate(() => { window.full = true })
      await move(page, '', '.title .main')
      await page.getByRole('button', { name: /소리 켜기/ }).click()
      await erase(other)
      await page.waitForFunction(() => /40번/.test(document.querySelector('.lead').textContent), null, { timeout: 3000 })
      await page.evaluate(() => { window.full = false })
      await page.getByRole('button', { name: /소리 끄기/ }).click()
      assert.deepEqual((await stored(page)).done, {})
      return page
    },
  }
  for (const [name, run] of Object.entries(rows)) {
    const page = await run(name)
    console.log(`저장: ${name}`)
    await page.context().close()
  }
}

// 9. 결과에 적는 말, 누르고 있는 Enter, 같은 힌트, 끝없는 패배를 열어 둔 탭 두 개
if (!only || only.includes('9')) {
  const page = await visit({ width: 1100, height: 800, reducedMotion: 'reduce' })
  const stored = () => page.evaluate(() => JSON.parse(localStorage['only-undo']))
  const line = (i, on = page) => on.locator('.line').nth(i)
  const report = () => page.locator('.report').textContent()
  const left = async (on = page) => Number((await on.locator('.tickets').textContent()).match(/테이프 (\d+)칸/)[1])
  const stuck = () => page.getByRole('button', { name: /막혔다/ }).click()
  const hold = async (key) => { for (let i = 0; i < 8; i++) await page.keyboard.down(key); await page.keyboard.up(key) } // 브라우저는 둘째부터 거듭 누름으로 받는다
  const round = (n) => { const { seed, spec } = endlessSpec('abc', n); return generate(seed, spec) }
  const endless = async (n, more = {}) => {
    await seed(page, { lang: 'ko', sound: false, done: everyWin, endless: { run: 'abc', n, left: 12 }, ...more })
    await reopen(page, '#endless')
    await opened(page, `끝없는 패배 ${n + 1}판째`)
  }
  const def = LEVELS.find((l) => l.id === 36)
  const [first, second] = answer(def)
  await seed(page, { lang: 'ko', sound: false, done: { 40: { presses: 1, hints: 0 }, 39: { presses: 1, hints: 0 } } })

  // 같은 판을 다시 풀 때마다 그 판에서 누른 횟수를 적고, 목록에는 가장 나은 기록이 남는다
  for (const [what, wasted, hints, text, mark, best] of [
    ['처음, 힌트만 씀', 0, 1, '2번 눌러서 되돌렸다. 힌트 1번.', '○', [2, 1]],
    ['힌트 없이 처음', 3, 0, '5번 눌러서 되돌렸다. 2번이면 됐다.', '○', [5, 0]],
    ['같음', 3, 0, '5번 눌러서 되돌렸다. 2번이면 됐다.', '○', [5, 0]],
    ['더 나음', 1, 0, '3번 눌러서 되돌렸다. 2번이면 됐다.', '○', [3, 0]],
    ['가장 적음', 0, 0, '2번 눌러서 되돌렸다. 한 번도 헛손질하지 않았다.', '◎', [2, 0]],
    ['더 못함', 2, 0, '4번 눌러서 되돌렸다. 2번이면 됐다.', '◎', [2, 0]],
    ['힌트를 씀', 0, 1, '2번 눌러서 되돌렸다. 힌트 1번.', '◎', [2, 0]],
  ]) {
    await reopen(page, '#36')
    await opened(page, '36번째 패배')
    for (let i = 0; i < wasted * 2; i++) await line(first).click()
    if (hints) await stuck()
    await win(page, [first, second])
    assert.equal(await report(), text, `본편 ${what}`)
    const { done } = await stored()
    assert.deepEqual([done[36].presses, done[36].hints], best, `본편 ${what}: 남는 기록`)
    await reopen(page, '#list')
    assert.equal(await page.getByRole('button', { name: /^36번째 패배/ }).locator('span').textContent(), mark, `본편 ${what}: 목록`)
  }
  for (const [what, n, best, then] of [['처음', 0, 0, 1], ['더 적음', 0, 3, 3], ['같음', 2, 3, 3], ['더 많음', 3, 3, 4]]) {
    await endless(n, { best })
    await win(page, answer(round(n)))
    await reopen(page)
    await page.getByRole('button', { name: `${n + 2}판째 이어서 · 최고 ${then}판` }).waitFor({ timeout: 3000 }).catch(() => assert.fail(`끝없는 패배 ${what}`))
  }
  // 오늘의 패배는 몇 번을 다시 풀어도 처음 이긴 결과를 복사하고, 버튼에 그렇게 적는다
  const day = dailySpec(today())
  const picked = answer(generate(day.seed, day.spec))
  const copies = []
  for (const wasted of [1, 0, 1, 2]) {
    await reopen(page, '#daily')
    await settled(page)
    for (let i = 0; i < wasted * 2; i++) await line(picked[0]).click()
    await win(page, picked)
    await page.evaluate(() => { navigator.clipboard.writeText = async (text) => { window.copied = text } })
    await page.getByRole('button', { name: /처음 이긴 결과 복사/ }).click({ timeout: 3000 })
    copies.push(await page.evaluate(() => window.copied))
  }
  assert.match(copies[0], new RegExp(`되돌리기 ${picked.length + 1}번 · 힌트 0번`))
  assert.deepEqual(copies, Array(4).fill(copies[0]), '오늘의 패배에서 복사하는 결과')

  // Enter 를 누르고 있어도 한 번만 되돌리고, 결과 화면을 지나치지 않는다
  await endless(3)
  await line(0).focus()
  await hold('Enter')
  assert.deepEqual([await left(), (await pressed(page)).length], [11, 1], 'Enter 를 누르고 있으면 테이프가 계속 준다')
  await page.keyboard.down('Control')
  await hold('z') // 되돌린 줄을 살리고
  await page.keyboard.up('Control')
  await hold('Backspace') // 다시 되돌린다
  assert.equal(await left(), 10, 'Ctrl+Z 와 Backspace 도 누르고 있는 동안 한 번만 듣는다')
  await seed(page, { lang: 'ko', sound: false, done: everyWin, tries: { 36: { presses: 1, hints: 0, marks: [], undone: [first] } } })
  await reopen(page, '#36')
  await opened(page, '36번째 패배')
  await line(second).focus()
  await hold('Enter')
  await page.waitForTimeout(100)
  assert.equal(await page.locator('.play.is-won').count(), 1, 'Enter 를 누르고 있으면 결과를 못 보고 지나간다')

  // 줄을 바꾸지 않고 다시 누르면 같은 힌트다. 다시 보여 주되 값은 한 번만 받는다
  await endless(3)
  for (const again of [false, false, true]) {
    if (again) { await page.reload(); await opened(page, '끝없는 패배 4판째') }
    await stuck()
    assert.equal(await page.locator('.line.hinted').count(), 1)
    assert.match(await report(), /되돌려 보자/)
    assert.equal(await page.getByRole('button', { name: /막혔다/ }).locator('.effect').textContent(), '힌트', '이미 값을 낸 힌트')
    assert.deepEqual([await left(), (await stored()).tries.endless.hints], [9, 1], `같은 힌트에 값을 또 낸다${again ? '(새로 고친 뒤)' : ''}`)
  }
  await page.locator('.line.hinted').click()
  await stuck()
  assert.equal(await left(), 5, '다음 힌트는 새로 값을 낸다')

  // 끝없는 패배를 연 탭이 둘이면, 한쪽에서 이어 간 순간 다른 쪽은 멈추고 옛 판으로 덮어쓰지 않는다
  await endless(0)
  const other = await page.context().newPage()
  await other.goto(`${base}#endless`)
  await opened(other, '끝없는 패배 1판째')
  assert.equal(await page.locator('.line').count(), round(0).tape.split(' ').length, '열기만 해서는 다른 탭이 멈추지 않는다')
  await win(other, answer(round(0)))
  const here = (on) => on.getByRole('button', { name: /여기서 이어서 하기/ })
  await here(page).waitFor({ timeout: 3000 })
  assert.equal(await page.evaluate(() => document.activeElement.matches('.row.main')), true, '멈춘 탭의 초점')
  assert.equal((await stored()).endless.n, 1)
  await here(page).click()
  await opened(page, '끝없는 패배 2판째')
  const before = await left()
  await page.locator('.line:not([data-state=void])').first().click()
  await here(other).waitFor({ timeout: 3000 })
  await here(other).click()
  await opened(other, '끝없는 패배 2판째')
  assert.deepEqual([await left(other), (await pressed(other)).length], [before - 1, 1], '옮겨 온 탭에 되돌린 줄과 테이프가 그대로 온다')
  console.log('결과 문구, 누르고 있는 Enter, 같은 힌트, 끝없는 패배를 연 탭 두 개 확인')
  await page.context().close()
}

await browser.close()
assert.deepEqual([...new Set(problems)], [], '콘솔 오류나 외부 요청이 없어야 한다')
console.log('콘솔 오류 0, 외부 요청 0')
