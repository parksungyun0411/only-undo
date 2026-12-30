// 소리는 모두 코드로 만든다. 되돌리는 소리는 보통 소리를 뒤집은 모양(점점 커지다 뚝 끊김)이다.
let ctx = null
let on = true

export const setSound = (value) => { on = value }

function audio() {
  // 브라우저는 사용자가 한 번 누르기 전에는 소리를 막는다. 그 전에는 만들지도 않는다.
  if (!on || navigator.userActivation?.hasBeenActive === false) return null
  ctx ??= new AudioContext()
  if (ctx.state === 'suspended') ctx.resume().catch(() => {}) // 새로 고치거나 떠나면 거부된다
  return ctx
}

function tone({ from, to = from, at = 0, len = 0.1, vol = 0.12, type = 'square', backwards = false }) {
  const a = audio()
  if (!a) return
  const t = a.currentTime + at
  const osc = new OscillatorNode(a, { type, frequency: from })
  const gain = new GainNode(a, { gain: 0.0001 })
  osc.frequency.setValueAtTime(from, t)
  osc.frequency.exponentialRampToValueAtTime(to, t + len)
  gain.gain.setValueAtTime(backwards ? 0.0001 : vol, t)
  gain.gain.exponentialRampToValueAtTime(backwards ? vol : 0.0001, t + len)
  gain.gain.setValueAtTime(0, t + len + 0.005)
  osc.connect(gain).connect(a.destination)
  osc.start(t)
  osc.stop(t + len + 0.02)
}

export const sound = {
  step: (i) => tone({ from: 190 + (i % 2) * 26, len: 0.035, vol: 0.05 }),
  bump: () => tone({ from: 90, len: 0.06, vol: 0.09, type: 'triangle' }),
  undo: () => { tone({ from: 160, to: 520, len: 0.2, vol: 0.1, type: 'sawtooth', backwards: true }); tone({ from: 1200, to: 2400, len: 0.2, vol: 0.02, backwards: true }) },
  redo: () => tone({ from: 520, to: 160, len: 0.16, vol: 0.08, type: 'sawtooth' }),
  deny: () => { tone({ from: 130, len: 0.07 }); tone({ from: 110, len: 0.09, at: 0.09 }) },
  pit: () => tone({ from: 420, to: 60, len: 0.4, vol: 0.12, type: 'triangle' }),
  clock: () => { for (let i = 0; i < 4; i++) tone({ from: 320 - i * 40, len: 0.05, at: i * 0.05, vol: 0.09, type: 'sawtooth' }) },
  off: () => tone({ from: 220, to: 165, len: 0.25, vol: 0.08, type: 'triangle' }),
  win: () => [392, 494, 587, 784].forEach((f, i) => tone({ from: f, len: i === 3 ? 0.5 : 0.14, at: i * 0.1, vol: 0.1, type: 'triangle', backwards: i < 3 })),
}
