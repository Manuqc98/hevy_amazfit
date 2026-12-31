import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  API_MODES,
  SETTINGS_KEYS,
  DEFAULT_PREFS,
  parsePrefs,
  parseAuthConfig,
  isAuthConfigured,
  tryParseAuthJson,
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

test('parseAuthConfig e isAuthConfigured soportan modos v1 y web', () => {
  const empty = parseAuthConfig(makeGetter({}))
  assert.equal(empty.mode, API_MODES.V1)
  assert.equal(isAuthConfigured(empty), false)

  const v1 = parseAuthConfig(makeGetter({
    [SETTINGS_KEYS.API_MODE]: 'v1',
    [SETTINGS_KEYS.API_KEY]: '  abc-123  '
  }))
  assert.equal(v1.apiKey, 'abc-123')
  assert.equal(isAuthConfigured(v1), true)

  const web = parseAuthConfig(makeGetter({
    [SETTINGS_KEYS.API_MODE]: 'web',
    [SETTINGS_KEYS.WEB_REFRESH_TOKEN]: 'ref-tok'
  }))
  assert.equal(web.mode, API_MODES.WEB)
  assert.equal(isAuthConfigured(web), true)
})

test('tryParseAuthJson detecta objeto JSON con access_token y refresh_token', () => {
  assert.equal(tryParseAuthJson('normal-token'), null)
  const parsed = tryParseAuthJson(JSON.stringify({
    access_token: 'jwt-1',
    refresh_token: 'ref-2',
    expires_at: '2027-01-01T00:00:00Z'
  }))
  assert.deepEqual(parsed, {
    accessToken: 'jwt-1',
    refreshToken: 'ref-2',
    expiresAt: '2027-01-01T00:00:00Z'
  })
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
