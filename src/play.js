// 한 판을 보여 주고 조작을 받는다. 본편, 오늘의 패배, 끝없는 패배가 같이 쓴다.
import { createBoard } from './board.js'
import { arrowIcon, calm, dotText, el, undoIcon, undoRow } from './dom.js'
import { cancelledBy, parseLevel, simulate, toggle } from './engine.js'
import { mark } from './progress.js'
import { hint } from './solver.js'
import { sound } from './sound.js'

const PACE = 135 // 한 줄을 다시 보여 주는 시간(ms)

/**
 * options
 *   def 판, head 제목, notes 설명들, t 글 꺼내기, announce 화면 낭독기에 알리기
 *   roll 끝없는 패배에서 남은 테이프 { left } 또는 null, hintCost 그때 힌트에 드는 칸 수
 *   saved 앞서 나갔다가 다시 들어왔으면 그때까지의 횟수, 되돌린 줄들, 값을 낸 힌트(hinted)
 *   onUse(saved, kind) 되돌리거나('undo') 살리거나('redo') 힌트('hint')를 썼을 때, onWin(result) 이겼을 때 바로
 *   wonRows(result) 이긴 뒤에 보일 줄들, brokeRows() 테이프가 떨어졌을 때 보일 줄들, tailRows 늘 보이는 줄들
 */
export function createPlay(options) {
  const { def, head, notes = [], t, announce, roll = null, hintCost = 0 } = options
  const level = parseLevel(def)
  const board = createBoard(level)
  const { undone: before = [], ...counts } = options.saved ?? {}
  let undone = new Set(before)
  let run = simulate(level, undone)
  // 저장한 뒤에 판이 바뀌었으면 맞지 않는 줄이 남아 있을 수 있다. 그때는 처음 모습에서 시작한다.
  if (undone.size > level.k || before.some((i) => i >= level.tape.length) || run.end === 'win') {
    undone = new Set()
    run = simulate(level)
    delete counts.hinted
  }
  let shown = 0
  let timer = 0
  let cursor = 0
  const result = { presses: 0, hints: 0, marks: [], ...counts }
  const used = (kind) => options.onUse?.({ ...result, undone: [...undone] }, kind)

  const verdict = el('div', { class: 'verdict' })
  const report = el('p', { class: 'report' })
  const seek = el('input', { type: 'range', min: 0, value: 0, oninput: () => { const i = Number(seek.value); finish(); reveal(i) } })
  const again = el('button', { type: 'button', class: 'again', onclick: () => replay(0) }, undoIcon(), t('play.again'))
  const tickets = el('p', { class: 'tickets' })
  const lines = level.tape.map((entry, i) => el('button', {
    type: 'button',
    class: 'line',
    tabindex: i ? -1 : 0,
    onclick: () => press(i),
    onfocus: () => { cursor = i; lines.forEach((b, j) => { b.tabIndex = j === i ? 0 : -1 }); board.point(i) },
    onblur: () => board.point(null),
    onpointerenter: (e) => e.pointerType === 'mouse' && board.point(i),
    onpointerleave: () => board.point(null),
  },
  el('span', { class: 'no', 'aria-hidden': 'true' }, i + 1),
  entry.move ? arrowIcon(entry.move) : el('span', { class: 'back', 'aria-hidden': 'true' }, undoIcon(), entry.undo + 1),
  el('span', { class: 'by', 'aria-hidden': 'true' })))
  const tape = el('div', { class: 'tape', role: 'group', 'aria-label': t('play.tape'), onkeydown: walk }, lines)
  const rows = el('div', { class: 'rows' })

  const title = el('h1', { tabindex: -1 }, head)
  const root = el('section', { class: 'play' },
    el('header', { class: 'head' }, title, verdict),
    notes.length > 0 && el('div', { class: 'note' }, notes.map((note) => el('p', {}, note))),
    el('div', { class: 'stage' },
      el('div', { class: 'view' }, board.root, el('div', { class: 'seek' }, seek, again)),
      el('div', { class: 'log' }, report, tickets, tape, rows)))

  const live = () => run.live
  const won = () => run.end === 'win'
  const broke = () => roll && !won() && roll.left <= 0

  function describe(i) {
    const entry = level.tape[i]
    const what = entry.move ? t(`entry.${entry.move}`) : t('entry.undo', { n: entry.undo + 1 })
    const parts = [t('entry.label', { n: i + 1, what })]
    if (undone.has(i)) parts.push(t('entry.undone'))
    else if (!live()[i]) parts.push(t('entry.void', { n: cancelledBy(level.tape, live(), i) + 1 }))
    else if (run.at === i) parts.push(t('entry.death'))
    else if (run.at >= 0 && i > run.at && entry.move) parts.push(t('entry.dead'))
    return parts.join(', ')
  }

  function drawTape() {
    lines.forEach((b, i) => {
      const state = undone.has(i) ? 'undone' : !live()[i] ? 'void' : run.at === i ? 'death' : run.at >= 0 && i > run.at && level.tape[i].move ? 'dead' : 'live'
      b.dataset.state = state
      b.setAttribute('aria-label', describe(i))
      b.setAttribute('aria-pressed', undone.has(i))
      b.querySelector('.by').replaceChildren(...(state === 'void' ? [undoIcon(), cancelledBy(level.tape, live(), i) + 1] : []))
      b.disabled = won() || Boolean(broke())
    })
    const usable = Math.min(level.k - undone.size, roll ? roll.left : Infinity)
    const strips = Array.from({ length: level.k }, (_, i) => el('i', { class: i < usable ? 'strip' : 'strip used' }))
    tickets.replaceChildren(el('span', { class: 'strips', 'aria-hidden': 'true' }, strips),
      roll ? t('play.roll', { n: roll.left, k: level.k }) : t('play.left', { n: level.k - undone.size }))
  }

  function drawRows() {
    rows.inert = false
    if (won()) return rows.replaceChildren(...options.wonRows(result))
    if (broke()) return rows.replaceChildren(...options.brokeRows())
    const costs = roll && result.hinted === undefined // 값을 낸 힌트는 줄을 바꿀 때까지 다시 볼 수 있다
    const short = costs && roll.left <= hintCost
    rows.replaceChildren(...[
      undone.size > 0 && undoRow(t('row.clear', { n: undone.size }), t('row.clear.do'), clear),
      undoRow(t('row.stuck'), short ? t('row.stuck.short', { n: hintCost }) : costs ? t('row.stuck.cost', { n: hintCost }) : t('row.stuck.do'), help, { disabled: short }),
      ...options.tailRows(),
    ].filter(Boolean))
  }

  function summary() {
    if (won()) {
      const vars = { n: result.presses, k: level.k, h: result.hints }
      return t(result.hints ? 'end.hinted' : result.presses === level.k ? 'end.perfect' : 'end.win', vars)
    }
    if (run.at < 0) {
      if (!run.miss) return t('end.offFlag')
      if (level.start.pieces.length > 1) return t('end.offTwo', { n: run.miss })
      const passed = run.frames.some(({ state }) => state.cells[state.pieces[0]] === 'F')
      return t(passed ? 'end.passed' : 'end.off', { n: run.miss })
    }
    const after = level.tape.filter((e, i) => i > run.at && e.move && live()[i]).length
    return [t(`end.${run.end}`, { n: run.at + 1 }), after > 0 && t('end.after', { n: after })].filter(Boolean).join(' ')
  }

  function where() {
    const { state } = run.frames[shown]
    const name = (at) => t('board.at', { y: Math.floor(at / level.w) + 1, x: (at % level.w) + 1 })
    const on = (glyph) => state.cells.flatMap((c, at) => (c === glyph ? [at] : []))
    const things = [['piece', state.pieces], ['flag', on('F')], ['wall', on('#')], ['pit', on('o')], ['crack', on('%')], ['box', state.boxes], ['clock', state.clocks.map((c) => c.at)]]
    return [t('board.label', { w: level.w, h: level.h }),
      ...things.filter(([, at]) => at.length).map(([kind, at]) => `${t(`board.${kind}`)} ${at.map(name).join(', ')}.`)].join(' ')
  }

  function reveal(i, moved = false) {
    shown = i
    board.show(run, i, level.tape, { moved })
    board.label(where())
    const line = run.frames[i].entry
    seek.max = run.frames.length - 1
    seek.value = i
    seek.setAttribute('aria-label', line < 0 ? t('play.start') : t('play.seek', { n: line + 1 }))
    seek.setAttribute('aria-valuetext', seek.getAttribute('aria-label'))
    seek.title = seek.getAttribute('aria-label')
    lines.forEach((b, j) => b.classList.toggle('now', j === line))
  }

  function stop() { clearTimeout(timer); timer = 0 }

  /** 다 보여 준 뒤에 결과를 알린다. */
  function settle() {
    timer = 0
    lines.forEach((b) => b.classList.remove('now'))
    root.classList.add('settled')
    root.classList.toggle('is-won', won())
    verdict.replaceChildren(...(won()
      ? [dotText('GAME OVER', { rows: 11, dot: 3 }), el('strong', { class: 'stamp' }, t('play.won'))]
      : [dotText('GAME OVER', { rows: 11, dot: 3 })]))
    report.textContent = summary()
    announce(`${won() ? `${t('play.won')}. ` : ''}${summary()}`)
    if (rows.inert) drawRows() // 끝난 판의 줄만 미뤄 두었다. 나머지까지 새로 만들면 거기 가 있던 초점이 사라진다
    // 제목에 맡겨 둔 초점은 다음 판 줄로 옮겨서 Enter 로 이어 갈 수 있게 한다.
    const lost = document.activeElement === document.body || document.activeElement === title
    if ((won() || broke()) && lost) rows.querySelector('button').focus({ preventScroll: true })
    sound[run.end]()
  }

  /** 보여 주던 중이면 끝까지 건너뛴다. */
  function finish() {
    if (!timer) return
    stop()
    reveal(run.frames.length - 1)
    settle()
  }

  function replay(from) {
    stop()
    root.classList.remove('settled', 'is-won')
    const end = run.frames.length - 1
    if (calm() || from >= end) { reveal(end); return settle() }
    reveal(from)
    const next = () => {
      const i = shown + 1
      reveal(i, true)
      const still = run.frames[i].state.pieces.every((at, p) => at === run.frames[i - 1].state.pieces[p])
      if (still) sound.bump(); else sound.step(i)
      timer = i < end ? setTimeout(next, PACE) : setTimeout(settle, PACE * 1.5)
    }
    timer = setTimeout(next, PACE * 1.6)
  }

  /**
   * 지운 줄들이 바뀌었다. 달라지는 첫 줄 바로 앞부터 다시 실행해 보여 준다.
   * 보여 줄 것이 없으면 그 자리에서 결과 화면까지 그리므로, 기록(record)은 그 전에 끝내야 한다.
   */
  function change(next, record = () => {}) {
    const before = run
    delete result.hinted
    undone = next
    run = simulate(level, undone)
    record()
    const split = level.tape.findIndex((e, i) => e.move && before.live[i] !== run.live[i])
    const from = split < 0 ? run.frames.length - 1 : run.frames.findLastIndex((f) => f.entry < split)
    lines.forEach((b) => b.classList.remove('hinted'))
    drawTape()
    // 끝난 판은 다 보여 준 뒤에 줄을 새로 그린다. 그때까지 옛 줄을 잠가 두지 않으면 이긴 판을 되물릴 수 있다.
    // 잠긴 줄에서는 초점이 사라지므로 그동안 제목에 둔다.
    if (won() || broke()) { rows.inert = true; title.focus({ preventScroll: true }) }
    else drawRows()
    replay(from)
  }

  function press(i) {
    if (won() || broke()) return
    const r = toggle(level, undone, i)
    const refuse = (text) => {
      finish() // 보여 주던 중이면 결과 문구가 이 말을 덮어쓴다
      sound.deny()
      announce(text)
      report.textContent = text
      lines[i].classList.remove('shake')
      void lines[i].offsetWidth // 같은 줄을 연달아 눌러도 흔들림이 다시 시작되게 한다
      lines[i].classList.add('shake')
    }
    if (r.why === 'void') return refuse(t('say.void', { n: i + 1, m: cancelledBy(level.tape, live(), i) + 1 }))
    if (r.why === 'empty') return refuse(t('say.empty'))
    if (r.why === 'undo') {
      result.presses++
      if (roll) roll.left--
      sound.undo()
    } else sound.redo()
    change(r.undone, () => {
      if (r.why === 'undo' && undone.size === level.k) result.marks.push(mark(run))
      used(r.why)
      if (won()) options.onWin(result)
    })
  }

  function clear() { sound.redo(); change(new Set(), () => used('redo')); lines[cursor].focus() }

  function help() {
    finish() // 보여 주던 중이면 결과 문구가 힌트를 덮어쓴다
    const { wrong, line } = hint(level, undone)
    if (line === null) return
    // 줄을 바꾸지 않고 다시 누르면 같은 힌트다. 다시 보여 주되 값은 받지 않는다.
    if (result.hinted !== line) {
      result.hinted = line
      result.hints++
      if (roll) { roll.left -= hintCost; drawTape() }
      used('hint')
    }
    lines.forEach((b) => b.classList.remove('hinted'))
    lines[line].classList.add('hinted')
    const text = t(wrong ? 'say.hintWrong' : 'say.hint', { n: line + 1 })
    report.textContent = text
    announce(text)
    drawRows()
    lines[line].focus()
  }

  function walk(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return // Alt+← 같은 브라우저 단축키는 건드리지 않는다
    const perRow = lines.filter((b) => b.offsetTop === lines[0].offsetTop).length
    const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -perRow, ArrowDown: perRow, Home: -cursor, End: lines.length - 1 - cursor }[e.key]
    if (move === undefined) return
    e.preventDefault()
    lines[Math.max(0, Math.min(lines.length - 1, cursor + move))].focus()
  }

  drawTape()
  drawRows()
  return {
    root,
    start: () => replay(0),
    stop,
    /** Ctrl+Z, Backspace: 고른 줄을 되돌린다. 아직 고른 줄이 없으면 첫 줄로 간다. */
    undoKey() {
      if (won() || broke()) return timer ? finish() : rows.querySelector('button').click()
      if (lines.includes(document.activeElement)) press(cursor)
      else lines[cursor].focus()
    },
  }
}
