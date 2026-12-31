import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ERROR_CODES, compactRoutines } from '../shared/protocol.js'
import { createHevyV1Adapter } from '../app-side/adapters/hevy-v1.js'
import { createHevyWebAdapter } from '../app-side/adapters/hevy-web.js'

const SAMPLE_UPLOAD = {
  routineId: '500086fb-real-id',
  title: 'Lower & Core',
  startTime: 1798661700,
  endTime: 1798665300,
  exercises: [
    {
      tid: 'D04AC939',
      sets: [
        { t: 'w', kg: 50, r: 5, done: true },
        { t: 'n', kg: 97.5, r: 5, done: true }
      ]
    },
    {
      tid: 'ISO_HOLD',
      sets: [{ t: 'n', kg: 20, s: 40, done: true }]
    }
  ]
}

test('hevy-v1: fetchRoutines pagina, envia api-key e infiere los 4 tipos de ejercicio', async () => {
  const calls = []
  const fakeFetch = async (req) => {
    calls.push(req)
    if (req.url.includes('page=1')) {
      return {
        status: 200,
        body: JSON.stringify({
          page: 1,
          page_count: 2,
          routines: [
            {
              id: 'r1',
              title: 'Lower Day',
              exercises: [
                {
                  exercise_template_id: 'D04AC939',
                  title: 'Squat (Barbell)',
                  rest_seconds: 150,
                  sets: [{ type: 'warmup', weight_kg: 50, reps: 5 }, { type: 'normal', weight_kg: 97.5, reps: 5 }]
                },
                {
                  exercise_template_id: 'ISO_HOLD',
                  title: 'Weighted Plank',
                  rest_seconds: 60,
                  sets: [{ type: 'normal', weight_kg: 20, duration_seconds: 40 }]
                }
              ]
            }
          ]
        })
      }
    }
    return {
      status: 200,
      body: {
        page: 2,
        page_count: 2,
        routines: [
          {
            id: 'r2',
            title: 'Core + Cardio',
            exercises: [
              {
                exercise_template_id: 'VUP',
                title: 'V Up',
                sets: [{ type: 'normal', reps: 16 }]
              },
              {
                exercise_template_id: 'BIKE',
                title: 'Air Bike',
                sets: [{ type: 'warmup', duration_seconds: 240 }]
              }
            ]
          }
        ]
      }
    }
  }

  const adapter = createHevyV1Adapter(fakeFetch)
  const raw = await adapter.fetchRoutines({ apiKey: 'test-uuid-key' })
  const routines = compactRoutines(raw, 90)

  assert.equal(calls.length, 2)
  assert.equal(calls[0].headers['api-key'], 'test-uuid-key')
  assert.equal(routines.length, 2)
  assert.equal(routines[0].exercises[0].type, 'weight_reps')
  assert.equal(routines[0].exercises[1].type, 'weight_duration')
  assert.equal(routines[1].exercises[0].type, 'reps_only')
  assert.equal(routines[1].exercises[0].rest, 90)
  assert.equal(routines[1].exercises[1].type, 'duration')
})

test('hevy-v1: uploadWorkout formatea timestamps ISO-8601 y sets v1', async () => {
  let captured = null
  const adapter = createHevyV1Adapter(async (req) => {
    captured = req
    return { status: 201, body: { workout: [{ id: 'wk-v1-99' }] } }
  })

  const res = await adapter.uploadWorkout(SAMPLE_UPLOAD, { apiKey: 'my-key' })
  assert.equal(res.workoutId, 'wk-v1-99')
  assert.equal(captured.url, 'https://api.hevyapp.com/v1/workouts')
  assert.equal(captured.method, 'POST')

  const body = JSON.parse(captured.body)
  assert.equal(body.workout.start_time, new Date(1798661700 * 1000).toISOString())
  assert.equal(body.workout.end_time, new Date(1798665300 * 1000).toISOString())
  assert.equal(body.workout.exercises[0].sets[0].type, 'warmup')
  assert.equal(body.workout.exercises[1].sets[0].duration_seconds, 40)
  assert.equal(body.workout.exercises[1].sets[0].weight_kg, 20)
  assert.equal(body.workout.exercises[1].sets[0].reps, null)
})

test('hevy-v1: devuelve NO_AUTH en 401', async () => {
  const adapter = createHevyV1Adapter(async () => ({ status: 401, body: 'Unauthorized' }))
  await assert.rejects(
    () => adapter.fetchRoutines({ apiKey: 'bad' }),
    (err) => err.code === ERROR_CODES.NO_AUTH
  )
})

test('hevy-web: autorefresca JWT ante 401, guarda nuevos tokens y reintenta', async () => {
  const calls = []
  let savedTokens = null
  const fakeFetch = async (req) => {
    calls.push(req)
    if (req.url.endsWith('/routines_sync_batch') && req.headers.authorization === 'Bearer old-jwt') {
      return { status: 401, body: { error: 'token expired' } }
    }
    if (req.url.endsWith('/auth/refresh_token')) {
      return {
        status: 200,
        body: {
          access_token: 'new-jwt',
          refresh_token: 'new-refresh',
          expires_at: '2027-01-01T00:00:00Z'
        }
      }
    }
    if (req.url.endsWith('/routines_sync_batch') && req.headers.authorization === 'Bearer new-jwt') {
      return {
        status: 200,
        body: {
          updated: [
            {
              id: 'w-r1',
              title: 'Push',
              exercises: [
                {
                  exercise_template_id: 'BENCH',
                  title: 'Bench Press',
                  exercise_type: 'weight_reps',
                  rest_seconds: 120,
                  sets: [{ indicator: 'warmup', weight_kg: 40, reps: 10 }]
                }
              ]
            }
          ]
        }
      }
    }
    throw new Error(`Unexpected call: ${req.url}`)
  }

  const auth = { accessToken: 'old-jwt', refreshToken: 'old-refresh', expiresAt: '' }
  const adapter = createHevyWebAdapter(fakeFetch)
  const routines = await adapter.fetchRoutines(auth, {
    saveTokens: (t) => {
      savedTokens = t
    }
  })

  assert.equal(calls.length, 3)
  assert.equal(calls[0].headers['x-api-key'], 'shelobs_hevy_web')
  assert.deepEqual(savedTokens, {
    accessToken: 'new-jwt',
    refreshToken: 'new-refresh',
    expiresAt: '2027-01-01T00:00:00Z'
  })
  assert.equal(routines.length, 1)
  assert.equal(routines[0].exercises[0].sets[0].t, 'w')
})

test('hevy-web: uploadWorkout usa epoch en segundos, indicator e incluye routine_id real', async () => {
  let captured = null
  const adapter = createHevyWebAdapter(async (req) => {
    captured = req
    return { status: 200, body: { workout: { id: 'wk-web-42' } } }
  })

  const res = await adapter.uploadWorkout(SAMPLE_UPLOAD, { accessToken: 'jwt-ok', refreshToken: 'ref' })
  assert.equal(res.workoutId, 'wk-web-42')
  assert.equal(captured.url, 'https://api.hevyapp.com/workout?sendSyncEventToMobileApp=true')

  const body = JSON.parse(captured.body)
  assert.equal(body.workout.start_time, 1798661700)
  assert.equal(body.workout.end_time, 1798665300)
  assert.equal(body.workout.routine_id, '500086fb-real-id')
  assert.equal(body.workout.exercises[0].index, 0)
  assert.equal(body.workout.exercises[0].sets[0].indicator, 'warmup')
  assert.equal(body.workout.exercises[1].sets[0].duration_seconds, 40)
})
