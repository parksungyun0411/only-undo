// DOM 과 SVG 를 만드는 작은 도우미.
const SVG = 'http://www.w3.org/2000/svg'

function fill(node, attrs, children) {
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v)
    else if (v !== null && v !== false && v !== undefined) node.setAttribute(k, v === true ? '' : v)
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false))
  return node
}
export const el = (tag, attrs = {}, ...children) => fill(document.createElement(tag), attrs, children)
export const svg = (tag, attrs = {}, ...children) => fill(document.createElementNS(SVG, tag), attrs, children)

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export const TURN = { R: 0, D: 90, L: 180, U: 270 }
export const arrowIcon = (dir) => svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' },
  svg('path', { d: 'M4 12h15M13 5.5l6.5 6.5-6.5 6.5', transform: `rotate(${TURN[dir]} 12 12)` }))
export const undoIcon = () => svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' },
  svg('path', { d: 'M5 9h9.5a5 5 0 0 1 0 10H9M9.5 4.5L5 9l4.5 4.5' }))

/** 이 게임에 있는 단 한 가지 버튼. 왼쪽은 일어난 일, 오른쪽은 되돌렸을 때 생기는 일. */
export const undoRow = (what, effect, onclick, attrs = {}) =>
  el('button', { type: 'button', ...attrs, class: `row ${attrs.class ?? ''}`, onclick },
    el('span', { class: 'what' }, what), el('span', { class: 'effect' }, undoIcon(), effect))

/** 글자를 도트 프린터처럼 점으로 찍는다. 글자 모양은 기기 글꼴에서 얻으므로 글꼴 파일이 필요 없다. */
export function dotText(text, { rows = 15, dot = 4, cls = '' } = {}) {
  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const font = `800 ${rows}px "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", system-ui, sans-serif`
  probe.font = font
  const cols = Math.ceil(probe.measureText(text).width) + 1
  const high = rows + 1
  probe.canvas.width = cols
  probe.canvas.height = high
  probe.font = font
  probe.textBaseline = 'alphabetic'
  probe.fillText(text, 0, rows)
  const ink = probe.getImageData(0, 0, cols, high).data
  const scale = 2
  const canvas = el('canvas', { width: cols * dot * scale, height: high * dot * scale, 'aria-hidden': 'true' })
  canvas.style.width = `${cols * dot}px`
  const node = el('p', { class: `dots ${cls}`, 'aria-label': text, role: 'img' }, canvas)
  const draw = () => {
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = getComputedStyle(node).color
    for (let y = 0; y < high; y++) {
      for (let x = 0; x < cols; x++) {
        const a = ink[(y * cols + x) * 4 + 3] / 255
        if (a < 0.3) continue
        ctx.beginPath()
        ctx.arc((x + 0.5) * dot * scale, (y + 0.5) * dot * scale, dot * scale * (0.3 + 0.24 * a), 0, 7)
        ctx.fill()
      }
    }
  }
  requestAnimationFrame(draw) // 색은 문서에 붙은 뒤에야 정해진다
  return node
}
