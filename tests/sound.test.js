import test from 'node:test'
import assert from 'node:assert/strict'
import { sound } from '../src/sound.js'

test('소리를 여는 일이 거부돼도 처리하지 않은 오류가 남지 않는다', async () => {
  let asked = 0
  Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true }) // Node 20 에는 없다
  globalThis.AudioContext = class {
    state = 'suspended'
    currentTime = 0
    resume() { asked += 1; return Promise.reject(new Error('페이지를 떠남')) }
  }
  const param = { setValueAtTime() {}, exponentialRampToValueAtTime() {} }
  class FakeNode { frequency = param; gain = param; connect(next) { return next } start() {} stop() {} }
  globalThis.OscillatorNode = FakeNode
  globalThis.GainNode = FakeNode
  const lost = []
  const note = (error) => lost.push(error.message)
  process.on('unhandledRejection', note)
  sound.bump()
  await new Promise((done) => { setTimeout(done, 5) })
  process.off('unhandledRejection', note)
  assert.ok(asked > 0)
  assert.deepEqual(lost, [])
})
