import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ERROR_CODES, compactRoutines } from '../shared/protocol.js'
import { createHevyV1Adapter } from '../app-side/adapters/hevy-v1.js'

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
    if (req.url.includes('/v1/workouts')) {
      return {
        status: 200,
        body: {
          workouts: [
            {
              exercises: [
                {
                  exercise_template_id: 'D04AC939',
                  sets: [
                    { weight_kg: 50, reps: 5 },
                    { weight_kg: 95, reps: 5 }
                  ]
                }
              ]
            }
          ]
        }
      }
    }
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

  assert.equal(calls.length, 3)
  assert.equal(calls[0].headers['api-key'], 'test-uuid-key')
  assert.equal(routines.length, 2)
  assert.equal(routines[0].exercises[0].type, 'weight_reps')
  assert.equal(routines[0].exercises[0].sets[1].p, '95 kg × 5')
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

test('hevy-v1: solapa la página 1 con /workouts y las páginas siguientes entre sí', async () => {
  const active = new Set()
  let overlappedFirst = false
  let overlappedRest = false
  const routine = {
    id: 'r1',
    title: 'Lower Day',
    exercises: [
      {
        exercise_template_id: 'D04AC939',
        title: 'Squat',
        sets: [{ type: 'normal', weight_kg: 100, reps: 5 }]
      }
    ]
  }
  const fakeFetch = async (req) => {
    active.add(req.url)
    const urls = [...active]
    const routinesPage = (n) => urls.some((u) => u.includes('/routines') && u.includes(`page=${n}`))
    if (routinesPage(1) && urls.some((u) => u.includes('/workouts'))) overlappedFirst = true
    if (routinesPage(2) && routinesPage(3)) overlappedRest = true
    await Promise.resolve()
    active.delete(req.url)
    if (req.url.includes('/workouts')) {
      return { status: 200, body: { workouts: [] } }
    }
    const page = req.url.includes('page=2') ? 2 : req.url.includes('page=3') ? 3 : 1
    return {
      status: 200,
      body: {
        page,
        page_count: 3,
        routines: page === 1 ? [routine] : []
      }
    }
  }

  const adapter = createHevyV1Adapter(fakeFetch)
  const raw = await adapter.fetchRoutines({ apiKey: 'k' })
  assert.equal(raw.length, 1)
  assert.equal(overlappedFirst, true)
  assert.equal(overlappedRest, true)
})

test('hevy-v1: un fallo de /workouts no bloquea las rutinas', async () => {
  const adapter = createHevyV1Adapter(async (req) => {
    if (req.url.includes('/workouts')) throw new Error('offline')
    return {
      status: 200,
      body: {
        page: 1,
        page_count: 1,
        routines: [
          {
            id: 'r',
            title: 'T',
            exercises: [
              {
                exercise_template_id: 'E',
                title: 'E',
                sets: [{ type: 'normal', reps: 3 }]
              }
            ]
          }
        ]
      }
    }
  })
  const raw = await adapter.fetchRoutines({ apiKey: 'k' })
  assert.equal(raw.length, 1)
  assert.equal(raw[0].exercises[0].sets[0].p, undefined)
})

test('hevy-v1: devuelve NO_AUTH en 401', async () => {
  const adapter = createHevyV1Adapter(async () => ({ status: 401, body: 'Unauthorized' }))
  await assert.rejects(
    () => adapter.fetchRoutines({ apiKey: 'bad' }),
    (err) => err.code === ERROR_CODES.NO_AUTH
  )
})
