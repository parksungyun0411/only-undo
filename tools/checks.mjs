// 완주 스크립트가 쓰는 점검 도구. 자판으로 누른 뒤나 움직이는 동안 옮겨 간 초점이 남는지, 저장소가 말을 듣지 않아도 되는지 볼 때 쓴다.

/** ready 로 만든 화면에서 누를 수 있는 것을 하나씩 key 로 눌러 보고, 그 뒤 초점을 잃은 것을 모은다. */
export async function pressEach(page, ready, settle, key = 'Enter') {
  const lost = []
  let tried = 0
  for (; ; tried += 1) {
    await ready()
    const name = await page.evaluate((at) => {
      const node = [...document.querySelectorAll('a[href^="#"], button:not(:disabled), summary, textarea, [tabindex="0"]:not(:disabled)')].filter((n) => n.checkVisibility() && !n.closest('[inert]'))[at]
      node?.focus()
      if (node && document.activeElement !== node) throw new Error(`초점이 가지 않는 것을 골랐다: ${node.outerHTML.slice(0, 80)}`)
      return node && (node.getAttribute('aria-label') ?? node.textContent).trim().slice(0, 30)
    }, tried)
    if (name === undefined) return { tried, lost }
    await page.keyboard.press(key)
    await settle()
    const gone = await page.evaluate(() => {
      const node = document.activeElement
      return !node || node === document.body || node.disabled || !node.checkVisibility()
    })
    if (gone) lost.push(`${name} (${key})`)
  }
}

/**
 * ready 로 만든 화면에서 act 로 움직임을 일으키고, 그것이 끝나기 전에 Tab 을 한 번, 두 번, … 눌러 옮겨 간다.
 * 끝난 뒤(settle)에 초점을 잃은 자리를 모은다.
 */
export async function tabDuring(page, ready, act, settle) {
  const lost = []
  const tab = page.context().browser().browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab' // 사파리는 Option 을 함께 눌러야 단추에도 간다
  const held = () => page.evaluate(() => {
    const node = document.activeElement
    if (!node || node === document.body || node.disabled || !node.checkVisibility()) return null
    return (node.getAttribute('aria-label') ?? node.textContent).trim().slice(0, 30)
  })
  for (let tabs = 1; ; tabs++) {
    await ready()
    await act()
    for (let i = 0; i < tabs; i++) await page.keyboard.press(tab)
    const name = await held()
    if (name === null || tabs > 12) return { tried: tabs - 1, lost } // 화면의 끝을 지났다
    await settle()
    if (await held() === null) lost.push(`${name} (Tab ${tabs}번)`)
  }
}

/** 저장소에 손대면 바로 예외가 나는 브라우저. */
export function blocked() {
  Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('막힘', 'SecurityError'); } })
}

/** 읽기는 되고 쓰기만 실패하는, 공간이 꽉 찬 저장소. window.full 을 끄면 다시 써진다. */
export function full() {
  window.full = true
  const { setItem } = Storage.prototype
  Storage.prototype.setItem = function (...args) {
    if (window.full) throw new DOMException('꽉 참', 'QuotaExceededError')
    setItem.apply(this, args)
  }
}
