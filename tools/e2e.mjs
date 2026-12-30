// 실제 브라우저에서 처음부터 끝까지 플레이한다. 풀이기가 알려 주는 줄을 화면에서 눌러 이긴다.
// 준비: 임시 폴더에 playwright 를 설치하고 PLAYWRIGHT 로 그 경로를 알려 준다(README 의 "테스트" 참고).
// 사용: PLAYWRIGHT=/tmp/pw/node_modules/playwright/index.mjs node tools/e2e.mjs http://localhost:8000/ [스크린샷 폴더]
import assert from 'node:assert/strict'
import { parseLevel } from '../src/engine.js'
import { generate } from '../src/generate.js'
import { TEXT } from '../src/i18n.js'
import { LEVELS, dailySpec, endlessSpec, lessons } from '../src/levels.js'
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

await browser.close()
assert.deepEqual([...new Set(problems)], [], '콘솔 오류나 외부 요청이 없어야 한다')
console.log('콘솔 오류 0, 외부 요청 0')
