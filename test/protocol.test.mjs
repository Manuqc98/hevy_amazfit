import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  SETTINGS_KEYS,
  DEFAULT_PREFS,
  nextDefaultRest,
  parsePrefs,
  parseAuthConfig,
  isAuthConfigured,
  compactRoutines,
  validateUploadPayload
} from '../shared/protocol.js'

const makeGetter = (map) => (key) => map[key]

test('parsePrefs aplica valores por defecto y limpia strings JSON', () => {
  assert.deepEqual(parsePrefs(makeGetter({})), DEFAULT_PREFS)
  assert.deepEqual(
    parsePrefs(makeGetter({
      [SETTINGS_KEYS.WEIGHT_STEP]: '"1.25"',
      [SETTINGS_KEYS.DEFAULT_REST]: '150'
    })),
    { weightStep: 1.25, defaultRest: 150 }
  )
  assert.deepEqual(
    parsePrefs(makeGetter({
      [SETTINGS_KEYS.WEIGHT_STEP]: '99',
      [SETTINGS_KEYS.DEFAULT_REST]: '-10'
    })),
    DEFAULT_PREFS
  )
})

test('nextDefaultRest recorre 60, 90, 120 y 150', () => {
  assert.equal(nextDefaultRest(60), 90)
  assert.equal(nextDefaultRest(90), 120)
  assert.equal(nextDefaultRest(120), 150)
  assert.equal(nextDefaultRest(150), 60)
  assert.equal(nextDefaultRest(45), 60)
})

test('parseAuthConfig e isAuthConfigured validan la API Key de Hevy v1', () => {
  const empty = parseAuthConfig(makeGetter({}))
  assert.equal(empty.apiKey, '')
  assert.equal(isAuthConfigured(empty), false)

  const configured = parseAuthConfig(makeGetter({
    [SETTINGS_KEYS.API_KEY]: '  abc-123-uuid  '
  }))
  assert.equal(configured.apiKey, 'abc-123-uuid')
  assert.equal(isAuthConfigured(configured), true)
})

test('compactRoutines descarta metadatos extra y campos no usados por el tipo', () => {
  const raw = [
    {
      id: 'r-1',
      title: 'Push Day',
      notes: 'texto largo que no debe viajar por BLE',
      exercises: [
        {
          tid: 'E1',
          name: 'Plank',
          type: 'duration',
          extraField: 123,
          sets: [{ t: 'n', kg: 99, r: 10, s: 45.2 }]
        }
      ]
    }
  ]
  const compact = compactRoutines(raw, 75)
  assert.deepEqual(compact, [
    {
      id: 'r-1',
      title: 'Push Day',
      exercises: [
        {
          tid: 'E1',
          name: 'Plank',
          type: 'duration',
          rest: 75,
          sets: [{ t: 'n', s: 45 }]
        }
      ]
    }
  ])
})

test('validateUploadPayload comprueba estructura mínima', () => {
  assert.equal(validateUploadPayload(null), false)
  assert.equal(
    validateUploadPayload({ title: 'A', startTime: 1, endTime: 2, exercises: [] }),
    false
  )
  assert.equal(
    validateUploadPayload({
      title: 'A',
      startTime: 1,
      endTime: 2,
      exercises: [{ tid: 'T1', sets: [{ t: 'n', kg: 50, r: 5, done: true }] }]
    }),
    true
  )
})
