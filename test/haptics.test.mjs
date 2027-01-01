import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_HAPTICS, normalizeHaptics, allowsHaptic } from '../shared/haptics.js'

test('sin fichero, la vibración sigue como hasta ahora', () => {
  assert.deepEqual(normalizeHaptics(null), DEFAULT_HAPTICS)
  assert.equal(allowsHaptic(null, 'tap'), true)
  assert.equal(allowsHaptic(null, 'rest'), true)
  assert.equal(allowsHaptic(null, 'timer'), true)
})

test('el interruptor maestro apaga pulsación, descanso y cronómetro', () => {
  const off = normalizeHaptics({ enabled: false, tap: true, rest: true, timer: true })
  assert.equal(allowsHaptic(off, 'tap'), false)
  assert.equal(allowsHaptic(off, 'rest'), false)
  assert.equal(allowsHaptic(off, 'timer'), false)
})

test('cada aviso se puede apagar solo', () => {
  const h = normalizeHaptics({ enabled: true, tap: false, rest: true, timer: false })
  assert.equal(allowsHaptic(h, 'tap'), false)
  assert.equal(allowsHaptic(h, 'rest'), true)
  assert.equal(allowsHaptic(h, 'timer'), false)
})
