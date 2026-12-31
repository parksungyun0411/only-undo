// 화면 전환. 주소의 # 뒤가 곧 화면이라서 브라우저의 뒤로 가기도 되돌리기로 동작한다.
import { dotText, el, undoIcon, undoRow } from './dom.js'
import { generate } from './generate.js'
import { TEXT, say } from './i18n.js'
import { CHAPTERS, LEVELS, dailySpec, endlessSpec, lessons } from './levels.js'
import { createPlay } from './play.js'
import { HINT_COST, ROLL, better, isOpen, isPerfect, nextLevel, openSave, refund, shareText, today } from './progress.js'
import { setSound } from './sound.js'

const sheet = document.getElementById('sheet')
const status = document.getElementById('say')
let storage = null
try { storage = window.localStorage } catch { /* 접근 자체가 막힌 환경 */ }
const save = openSave(storage)
const { data } = save
data.lang ??= navigator.language?.startsWith('ko') ? 'ko' : 'en'
setSound(data.sound)

let lang = data.lang // 지금 화면의 말. 다른 탭에서 말을 바꿔도 풀던 판은 하던 말로 끝난다
const t = (key, vars) => say(lang, key, vars)
const announce = (text) => { status.textContent = text }
const go = (hash) => { location.hash = hash }
const url = () => location.href.split('#')[0]
const change = (how) => { save.change(how); showUnsaved() }
/** 저장하지 못한 것이 있는 동안 화면 맨 위에 알린다. */
function showUnsaved() {
  const note = document.getElementById('unsaved')
  const text = save.failed ? t('unsaved') : ''
  if (note.textContent !== text) note.textContent = text
}

let play = null

/**
 * 풀던 판을 저장해 둔다. 되돌린 줄은 그대로 남고, 힌트나 헛손질은 새로 고침으로 지울 수 없다.
 * key 는 본편의 번호, 오늘의 날짜, 'endless' 가운데 하나. also(kind) 는 함께 저장할 변경을 준다.
 */
const keeping = (key, also = () => () => {}) => ({
  saved: data.tries[key],
  onUse(saved, kind) {
    const more = also(kind)
    const mine = { ...saved, marks: saved.marks.slice(-40) }
    change((d) => { more(d); d.tries[key] = mine })
  },
})

/** 본편을 거치지 않고 온 사람도 풀 수 있게, 이 판에 나오는 것 가운데 아직 이겨 본 적 없는 것만 설명한다. */
const teach = (def) => lessons(def).filter((id) => !data.done[id] && !data.known.includes(id)).map((id) => t(`note.${id}`))
const learn = (d, def) => { d.known = [...new Set([...d.known, ...lessons(def)])] }

/** 이 화면의 기록: 설정과 이동도 모두 되돌리기 줄이다. */
const soundRow = () => {
  const { sound } = data
  return undoRow(t(sound ? 'row.sound' : 'row.muted'), t(sound ? 'row.sound.do' : 'row.muted.do'), () => {
    change((d) => { d.sound = !sound })
    drawSound()
  }, { class: 'sound' })
}
/** 소리를 바꾸고 그 줄만 다시 쓴다. */
function drawSound() {
  setSound(data.sound)
  const old = sheet.querySelector('.row.sound')
  if (!old) return
  const held = old === document.activeElement
  const next = soundRow()
  old.replaceWith(next)
  if (held) next.focus()
}
const langRow = () => {
  const other = lang === 'ko' ? 'en' : 'ko'
  return undoRow(t('row.lang'), t('row.lang.do'), () => {
    change((d) => { d.lang = other })
    redraw()
  }, { lang: other })
}
const homeRow = () => undoRow(t('row.home'), t('row.home.do'), () => go(''))

function shareRow(text, label = t('row.share.do')) {
  const row = undoRow(t('row.share'), label, async () => {
    const what = row.querySelector('.what')
    try {
      await navigator.clipboard.writeText(text)
      what.textContent = t('row.shared')
    } catch {
      what.textContent = t('row.shareFail')
      if (!row.nextElementSibling?.matches('.share')) row.after(el('textarea', { class: 'share', readonly: true, rows: 4, 'aria-label': label }, text))
    }
    announce(what.textContent)
  })
  return row
}

function show(...nodes) {
  sheet.replaceChildren(...nodes)
  document.documentElement.lang = lang
  document.title = t('title')
}

function title() {
  const left = LEVELS.filter((l) => !data.done[l.id]).length
  const next = nextLevel(data.done)
  const date = today()
  const start = () => (next ? go(next) : go('list'))
  const big = undoRow(t(left ? 'title.lead' : 'title.done', { n: left }).split('\n').at(-1), left && left < LEVELS.length ? t('title.resume', { n: next }) : t('title.go'), start, { class: 'main' })
  show(el('section', { class: 'title' },
    el('p', { class: 'name' }, t('title')),
    el('h1', { class: left ? '' : 'over', 'aria-label': 'GAME OVER' }, dotText('GAME', { rows: 17, dot: 6 }), dotText('OVER', { rows: 17, dot: 6, cls: 'word-over' })),
    left > 0 && el('p', { class: 'lead' }, t('title.lead', { n: left }).split('\n')[0]),
    big,
    el('div', { class: 'rows' },
      left < LEVELS.length && undoRow(t('row.list'), t('row.list.do'), () => go('list')),
      undoRow(...(data.daily[date] ? [t('row.dailyWon'), t('row.dailyWon.do')] : [t('row.daily'), t('row.daily.do')]), () => go('daily')),
      undoRow(t('row.endless'), data.endless?.n ? t('row.endless.on', { n: data.endless.n + 1, best: data.best }) : t('row.endless.do', { n: data.best }), () => go('endless')),
      soundRow(), langRow())))
}

function list() {
  let index = 0
  const won = LEVELS.filter((l) => data.done[l.id]).length
  const cell = (def) => {
    const r = data.done[def.id]
    const open = isOpen(data.done, def.id)
    const perfect = r && isPerfect(def, r)
    const state = r ? (perfect ? t('list.perfect') : t('list.won')) : open ? '' : t('list.locked')
    return el('button', {
      type: 'button', class: `game ${r ? 'won' : open ? 'open' : 'far'}`, disabled: !open,
      'aria-label': [t('list.level', { n: def.id }), state].filter(Boolean).join(', '), onclick: () => go(def.id),
    }, el('b', {}, def.id), r ? el('span', {}, perfect ? '◎' : '○') : open ? undoIcon() : el('span', {}, '·'))
  }
  let sure = false
  const erase = undoRow(t('row.erase', { n: won }), t('row.erase.do'), () => {
    if (!sure) { sure = true; erase.querySelector('.effect').lastChild.textContent = t('row.erase.sure'); return }
    change((d) => {
      d.done = {}
      d.known = []
      for (const { id } of LEVELS) delete d.tries[id]
      d.presses = 0
    })
    render()
  })
  show(el('section', { class: 'list' },
    el('header', { class: 'head' }, el('h1', { tabindex: -1 }, t('list.title')), el('p', {}, t('list.lead', { n: won, all: LEVELS.length }))),
    CHAPTERS.map((c) => el('section', { class: 'chapter' }, el('h2', {}, t(`chapter.${c.id}`)),
      el('div', { class: 'games' }, c.levels.map(() => cell(LEVELS[index++]))))),
    el('p', { class: 'legend' }, t('list.legend')),
    el('div', { class: 'rows' }, homeRow(), won === LEVELS.length && undoRow(t('row.end'), t('row.end.do'), () => go('end')), soundRow(), won > 0 && erase)))
  ;(sheet.querySelector('.game.open') ?? sheet.querySelector('h1')).focus({ preventScroll: true })
}

function open(options) {
  play = createPlay({ t, announce, ...options })
  show(play.root)
  play.root.querySelector('h1').focus({ preventScroll: true })
  scrollTo(0, 0)
  play.start()
}

function campaign(id) {
  const def = LEVELS.find((l) => l.id === id)
  const tail = () => [undoRow(t('row.enter'), t('row.enter.do'), () => go('list')), soundRow()]
  open({
    def, head: t('play.level', { n: id }), tailRows: tail,
    notes: `note.${id}` in TEXT.ko ? [t(`note.${id}`)] : [],
    ...keeping(id, (kind) => (d) => { if (kind === 'undo') d.presses++ }),
    onWin({ presses, hints }) { change((d) => { delete d.tries[id]; d.done[id] = better(d.done[id], { presses, hints }) }) },
    wonRows: (r) => [
      id > 1 ? undoRow(t('row.next', { n: id - 1 }), t('row.next.do'), () => go(id - 1), { class: 'main' })
        : undoRow(t('row.end'), t('row.end.do'), () => go(nextLevel(data.done) ? 'list' : 'end'), { class: 'main' }),
      undoRow(t('row.again'), t('row.again.do'), render),
      shareRow(shareText({ title: t('title'), head: t('share.level', { n: id }), marks: r.marks, foot: t('share.foot', { n: r.presses, h: r.hints }), url: url() })), // 처음 온 사람에게는 첫 화면부터 보여 준다
      ...tail(),
    ],
  })
}

/** 판을 만드는 데 0.5초쯤 걸릴 수 있어서, 안내를 먼저 그린 다음에 만든다. */
function print({ seed, spec }, then) {
  show(el('section', { class: 'loading' }, el('p', {}, t('say.loading'))))
  const note = sheet.firstChild
  setTimeout(() => { if (note.isConnected) then(generate(seed, spec)) }, 30)
}

function daily() {
  const date = today()
  const old = Object.keys(data.tries).filter((key) => key.includes('-') && key !== date)
  if (old.length) change((d) => { for (const key of old) delete d.tries[key] })
  // 공유하는 것은 그날 처음 푼 기록이다. 다시 들어왔을 때도 복사할 수 있다.
  const share = () => {
    const first = data.daily[date]
    return first && shareRow(shareText({ title: t('title'), head: t('play.daily', { date }), marks: first.marks, foot: t('share.foot', { n: first.presses, h: first.hints }), url: `${url()}#daily` }), t('row.share.first'))
  }
  print(dailySpec(date), (def) => open({
    def, head: t('play.daily', { date }), notes: teach(def), tailRows: () => [share(), homeRow(), soundRow()],
    ...keeping(date),
    onWin({ presses, hints, marks }) {
      const first = { presses, hints, marks: marks.slice(-40) }
      change((d) => { learn(d, def); delete d.tries[date]; d.daily[date] ??= first })
    },
    wonRows: () => [share(), undoRow(t('row.again'), t('row.again.do'), render), homeRow(), soundRow()],
  }))
}

/** 끝없는 패배를 다른 탭에서 이어 갔다. 여기서 옛 판을 더 누르면 그 탭의 진행을 덮어쓰므로 멈춘다. */
function moved() {
  play?.stop()
  play = null
  show(el('section', { class: 'moved' }, undoRow(t('row.moved'), t('row.moved.do'), render, { class: 'main' }), homeRow()))
  sheet.querySelector('.main').focus({ preventScroll: true })
}

/** 회차도 저장해 둔다. 나갔다 와도 같은 판을 남은 테이프로 이어서 한다. */
function nextEndless() {
  const game = { ...data.endless ?? { run: Math.random().toString(36).slice(2, 8), n: 0, left: ROLL } }
  const keep = () => { const now = { ...game }; return (d) => { d.endless = now } }
  const restart = () => { change((d) => { d.endless = null; delete d.tries.endless }); nextEndless() }
  change(keep())
  print(endlessSpec(game.run, game.n), (def) => open({
    def, head: t('play.endless', { n: game.n + 1 }), notes: [...teach(def), ...(game.n ? [] : [t('note.endless')])], roll: game, hintCost: HINT_COST,
    tailRows: () => [homeRow(), soundRow(), game.n > 0 && undoRow(t('row.fresh'), t('row.restart.do'), restart)],
    ...keeping('endless', keep),
    onWin() {
      game.n++
      game.left = refund(game.left, def.k)
      const { n } = game
      const kept = keep()
      change((d) => { learn(d, def); delete d.tries.endless; d.best = Math.max(d.best, n); kept(d) })
    },
    wonRows: () => [undoRow(t('row.more'), t('row.more.do'), nextEndless, { class: 'main' }), homeRow(), soundRow()],
    brokeRows: () => [
      undoRow(t('row.restart'), t('row.restart.do'), restart, { class: 'main' }),
      shareRow(shareText({ title: t('title'), head: t('share.endless', { n: game.n }), marks: [], url: `${url()}#endless` })),
      homeRow(),
    ],
  }))
}

function ending() {
  const perfect = LEVELS.filter((l) => data.done[l.id] && isPerfect(l, data.done[l.id])).length
  show(el('section', { class: 'title ending' },
    el('h1', { class: 'over', 'aria-label': t('end.title') }, dotText('GAME', { rows: 17, dot: 6 }), dotText('OVER', { rows: 17, dot: 6, cls: 'word-over' })),
    el('p', { class: 'lead' }, t('end.lead', { n: data.presses, p: perfect })),
    undoRow(t('row.boot'), t('row.boot.do'), shutdown, { class: 'main' }),
    el('div', { class: 'rows' }, undoRow(t('row.list'), t('row.list.do'), () => go('list')), homeRow())))
  announce(t('end.title'))
  sheet.querySelector('.main').focus({ preventScroll: true })
}

/** 켠 일까지 되돌리면 게임이 꺼진다. */
function shutdown() {
  document.body.classList.add('off')
  show(el('section', { class: 'dark' }, el('p', {}, t('off.lead')), undoRow(t('row.shutdown'), t('row.shutdown.do'), () => go(''))))
  sheet.querySelector('button').focus()
}

/** 같은 화면을 다시 그려도 자판 초점은 같은 줄에 둔다. */
function redraw() {
  const at = [...sheet.querySelectorAll('button')].indexOf(document.activeElement)
  render()
  const next = sheet.querySelectorAll('button')[at]
  if (at >= 0) (next && !next.disabled ? next : sheet.querySelector('.main') ?? sheet.querySelector('h1')).focus({ preventScroll: true })
}

function render(e) {
  play?.stop()
  play = null
  lang = data.lang
  showUnsaved()
  document.body.classList.remove('off')
  announce('')
  const where = location.hash.slice(1)
  const id = Number(where)
  if (LEVELS.some((l) => l.id === id)) return isOpen(data.done, id) ? campaign(id) : go('list')
  if (where === 'list') return list()
  if (where === 'daily') return daily()
  if (where === 'endless') return nextEndless()
  if (where === 'end') return nextLevel(data.done) ? go('list') : ending()
  title()
  if (e?.type === 'hashchange') sheet.querySelector('.main').focus({ preventScroll: true })
}

// 오래된 브라우저에서는 index.html 에 적어 둔 안내가 그대로 보인다.
if ('with' in Array.prototype && 'inert' in HTMLElement.prototype) {
  addEventListener('hashchange', render)
  // 다른 탭에서 이긴 판을 이 탭이 덮어쓰지 않도록, 바뀔 때마다 다시 읽는다.
  addEventListener('storage', () => {
    const endless = () => location.hash === '#endless' && JSON.stringify([data.endless, data.tries.endless])
    const before = endless()
    save.read()
    if (endless() !== before) moved()
    else if (sheet.querySelector('.title, .list')) redraw()
    drawSound()
  })
  addEventListener('keydown', (e) => {
    // Enter 를 누르고 있으면 브라우저가 버튼을 거듭 누른다. 되돌리기는 테이프를 쓰므로 한 번만 듣는다.
    if (e.repeat && e.key === 'Enter') return e.preventDefault()
    // 한글 입력 상태에서는 Z 자리의 글자가 'ㅋ' 으로 들어온다.
    const z = /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() === 'z' : e.code === 'KeyZ'
    const undoKey = z && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey
    if (!(undoKey || e.key === 'Backspace') || e.target.matches('textarea')) return
    e.preventDefault() // 거듭 들어온 것도 막는다. WebKit 은 Backspace 를 누르고 있으면 앞 화면으로 나간다.
    if (e.repeat) return
    if (play) play.undoKey()
    else sheet.querySelector('.main')?.click()
  })
  render()
}
