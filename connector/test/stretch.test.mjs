import assert from 'node:assert/strict'
import { test } from 'node:test'
import { stretchVoice } from '../preview-audio.mjs'
test('Narration timing stays independent of sample pitch', () => {
  const rate = 48000
  const testTone = Float32Array.from({ length: rate }, (_, i) =>
    Math.sin((i * 2 * Math.PI * 220) / rate),
  )
  assert.equal(stretchVoice(testTone, rate, 1), testTone)
  for (const ratio of [2 ** (-6 / 12) / 1.6, 0.8, 1.25, 2 ** (6 / 12) / 0.6]) {
    const result = stretchVoice(testTone, rate, ratio)
    assert.equal(result.length, Math.round(testTone.length * ratio))
    assert.ok(result.every((x) => Number.isFinite(x) && Math.abs(x) <= 1))
    const steady = result.slice(rate * 0.035, -rate * 0.035)
    const edges = steady.reduce((n, x, i) => n + (x > 0 && steady[i - 1] <= 0), 0)
    assert.ok(Math.abs((edges * rate) / steady.length - 220) < 4)
  }
})
