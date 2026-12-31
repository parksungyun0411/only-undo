// 진행, 기록, 점수, 공유 문구. 저장소(storage)를 밖에서 받아서 브라우저 없이도 시험할 수 있다.
import { LEVELS } from './levels.js'

const KEY = 'only-undo'
const AHEAD = 3 // 막혀도 앞으로 두 판은 더 가 볼 수 있다

const DATE = /^\d{4}-\d{2}-\d{2}$/
const isCount = (n) => Number.isInteger(n) && n >= 0
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const keep = (v, ok) => (isObject(v) ? Object.fromEntries(Object.entries(v).filter(([k, x]) => ok(k, x))) : {})

/** 저장된 글자를 읽는다. 비었거나 깨졌으면 null */
export function parseSave(text) {
  let raw
  try { raw = JSON.parse(text) } catch { return null }
  if (!isObject(raw)) return null
  const result = (r) => isObject(r) && isCount(r.presses) && isCount(r.hints)
  const isLevel = (id) => LEVELS.some((l) => String(l.id) === id)
  const isTry = (r) => result(r) && Array.isArray(r.marks) && (r.undone === undefined || (Array.isArray(r.undone) && r.undone.every(isCount))) && (r.hinted === undefined || isCount(r.hinted))
  return {
    lang: raw.lang === 'en' || raw.lang === 'ko' ? raw.lang : null,
    sound: raw.sound !== false,
    done: keep(raw.done, (id, r) => isLevel(id) && result(r)),
    daily: keep(raw.daily, (d, r) => DATE.test(d) && result(r) && Array.isArray(r.marks)),
    tries: keep(raw.tries, (key, r) => (isLevel(key) || DATE.test(key) || key === 'endless') && isTry(r)),
    known: Array.isArray(raw.known) ? raw.known.filter((id) => isLevel(String(id))) : [],
    endless: isObject(raw.endless) && /^[a-z0-9]{0,8}$/.test(raw.endless.run) && isCount(raw.endless.n) && isCount(raw.endless.left) ? raw.endless : null,
    best: isCount(raw.best) ? raw.best : 0,
    presses: isCount(raw.presses) ? raw.presses : 0,
  }
}

/**
 * 저장할 때마다 저장된 값을 다시 읽고 이 탭이 바꾼 것만 그 위에 더하므로, 탭을 여러 개 열어도 서로가 이긴 판을 지우지 않는다.
 * 풀던 판은 나중에 누른 탭의 것이 남는다. 끝없는 패배는 회차 전체가 걸려 있어서 다른 탭이 이어 가면 화면에서 멈춘다(main.js 의 moved).
 * 쓰지 못한 변경은 들고 있다가 다음에 다시 더한다. 저장이 막히거나 공간이 모자라도 이번 방문 동안은 남는다.
 */
export function openSave(storage) {
  const data = parseSave('{}')
  let unsaved = []
  const read = () => {
    let saved = null
    try { saved = parseSave(storage.getItem(KEY)) } catch { /* 막혀 있으면 지금 값을 그대로 쓴다 */ }
    if (!saved) return
    Object.assign(data, saved, { lang: saved.lang ?? data.lang })
    for (const change of unsaved) change(data)
  }
  read()
  return {
    data,
    read,
    get failed() { return unsaved.length > 0 },
    /** change 는 data 를 받아 고친다. 나중에 다시 부를 수 있으므로 화면의 상태를 읽지 않는다. */
    change(change) {
      read()
      change(data)
      unsaved.push(change)
      try { storage.setItem(KEY, JSON.stringify(data)); unsaved = [] } catch { /* failed 로 알린다 */ }
    },
  }
}

/** 같은 판을 다시 풀면 더 나은 쪽을 남긴다. 힌트를 안 쓴 쪽이 먼저, 그다음은 누른 횟수가 적은 쪽. */
export function better(old, now) {
  if (!old) return now
  return now.hints < old.hints || (now.hints === old.hints && now.presses < old.presses) ? now : old
}

/** 아직 못 푼 판 가운데 첫 번째. 모두 풀었으면 null */
export const nextLevel = (done) => LEVELS.find((l) => !done[l.id])?.id ?? null

export function isOpen(done, id) {
  if (done[id]) return true
  const waiting = LEVELS.filter((l) => !done[l.id]).slice(0, AHEAD)
  return waiting.some((l) => l.id === id)
}

/** 한 번의 헛손질도 힌트도 없이 풀었는가 */
export const isPerfect = (def, r) => r.presses === def.k && r.hints === 0

// 끝없는 패배: 붙인 수정테이프는 떼도 돌아오지 않는다. 이기면 그 판의 최소 횟수보다 한 칸 더 받는다.
export const ROLL = 12
export const HINT_COST = 3
export const refund = (roll, k) => roll + k + 1

/** 시도 하나를 글자 하나로. 깃발까지 몇 칸이었는지만 보이므로 풀이가 드러나지 않는다. */
export const mark = (run) => (run.end === 'win' ? '⚑' : run.at >= 0 ? '✕' : String(Math.min(run.miss, 9)))

export function shareText({ title, head, marks, foot, url }) {
  const shown = marks.length > 24 ? [...marks.slice(0, 11), '…', ...marks.slice(-12)] : marks
  return [`${title} · ${head}`, shown.join(' '), foot, url].filter(Boolean).join('\n')
}

/** 기기의 달력 날짜 */
export function today(now = new Date()) {
  const two = (n) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}
