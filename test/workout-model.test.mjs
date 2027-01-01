import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as M from '../shared/workout-model.js'
import { MOCK_ROUTINES } from '../shared/mock-routines.js'

const T0 = 1798661700
const routine = {
  id: 'r1',
  title: 'Test',
  exercises: [
    { tid: 'A', name: 'Bench', type: 'weight_reps', rest: 120, sets: [{ t: 'w', kg: 40, r: 10 }, { t: 'n', kg: 75, r: 6 }] },
    { tid: 'B', name: 'Iso', type: 'weight_duration', rest: 0, sets: [{ t: 'n', kg: 20, s: 40 }] },
    { tid: 'C', name: 'Empty', type: 'reps_only', sets: [] }
  ]
}

test('createWorkout normaliza series y descarta ejercicios vacíos', () => {
  const w = M.createWorkout(routine, T0)
  assert.equal(w.exercises.length, 2)
  assert.deepEqual(w.exercises[1].sets[0], { t: 'n', kg: 20, r: 0, s: 40, p: '', done: false })
  assert.deepEqual(M.progress(w), { exIndex: 1, exCount: 2, setIndex: 1, setCount: 2 })
})

test('adjust no baja de 0 y redondea', () => {
  const w = M.createWorkout(routine, T0)
  M.adjust(w, 'kg', 2.5)
  assert.equal(M.currentSet(w).kg, 42.5)
  M.adjust(w, 'kg', -100)
  assert.equal(M.currentSet(w).kg, 0)
  M.adjust(w, 'kg', 0.1); M.adjust(w, 'kg', 0.2)
  assert.equal(M.currentSet(w).kg, 0.3)
})

test('completeSet avanza, programa descanso y termina', () => {
  const w = M.createWorkout(routine, T0)
  assert.deepEqual(M.completeSet(w, T0 + 10), { finished: false, rest: 120 })
  assert.equal(w.restEndsAt, T0 + 130)
  assert.deepEqual([w.ex, w.set], [0, 1])

  M.completeSet(w, T0 + 200)
  assert.deepEqual([w.ex, w.set], [1, 0])

  // Duración parada antes de tiempo: guarda el tiempo real.
  assert.deepEqual(M.completeSet(w, T0 + 300, 33), { finished: true, rest: 0 })
  assert.equal(w.exercises[1].sets[0].s, 33)
  assert.equal(w.restEndsAt, 0)
  assert.ok(M.isFinished(w))
})

test('completeSet da la vuelta a series pendientes saltadas', () => {
  const w = M.createWorkout(routine, T0)
  M.moveExercise(w, 1) // salto a Iso sin hacer Bench
  M.completeSet(w, T0)
  assert.deepEqual([w.ex, w.set], [0, 0])
  assert.equal(w.restEndsAt, 0) // Iso tiene rest 0
})

test('moveExercise cicla y se sitúa en la primera pendiente', () => {
  const w = M.createWorkout(routine, T0)
  M.completeSet(w, T0)
  M.moveExercise(w, -1)
  assert.equal(w.ex, 1)
  M.moveExercise(w, 1)
  assert.deepEqual([w.ex, w.set], [0, 1])
})

test('addRest nunca deja el fin en el pasado', () => {
  const w = M.createWorkout(routine, T0)
  M.completeSet(w, T0)
  M.addRest(w, 15, T0)
  assert.equal(w.restEndsAt, T0 + 135)
  assert.equal(w.restTotal, 135)
  M.addRest(w, -500, T0 + 10)
  assert.equal(w.restEndsAt, T0 + 10)
})

test('summarize y toUploadPayload solo cuentan series hechas', () => {
  const w = M.createWorkout(routine, T0)
  M.completeSet(w, T0)
  M.completeSet(w, T0)
  const s = M.summarize(w, T0 + 3600)
  assert.deepEqual(s, { durationMin: 60, setsDone: 2, volumeKg: 40 * 10 + 75 * 6 })

  const p = M.toUploadPayload(w, T0 + 3600)
  assert.equal(p.exercises.length, 1)
  assert.deepEqual(p.exercises[0], {
    tid: 'A',
    sets: [{ t: 'w', done: true, kg: 40, r: 10 }, { t: 'n', done: true, kg: 75, r: 6 }]
  })
})

test('formatos', () => {
  assert.equal(M.fmtKg(97.5), '97.5')
  assert.equal(M.fmtKg(100), '100')
  assert.equal(M.fmtClock(105), '01:45')
  assert.equal(M.fmtClock(-3), '00:00')
  assert.equal(M.describeSet('weight_reps', { kg: 97.5, r: 5 }), '97.5 kg × 5')
  assert.equal(M.describeSet('reps_only', { r: 16 }), '16 reps')
  assert.equal(M.describeSet('duration', { s: 240 }), '240 s')
  assert.equal(M.describeSet('weight_duration', { kg: 20, s: 40 }), '20 kg · 40 s')
})

test('las rutinas mock se pueden completar enteras', () => {
  for (const r of MOCK_ROUTINES) {
    const w = M.createWorkout(r, T0)
    const total = w.exercises.reduce((n, e) => n + e.sets.length, 0)
    let steps = 0
    while (!M.completeSet(w, T0).finished) steps++
    assert.equal(steps + 1, total)
    assert.equal(M.summarize(w, T0).setsDone, total)
  }
})

test('selectRoutinesForBle se queda con 20 y antepone la rutina de hoy', () => {
  const now = new Date(2026, 11, 30)
  const todayName = ['Domingo', 'Lunes', 'Martes', 'Miercoles', 'Jueves', 'Viernes', 'Sabado'][now.getDay()]
  const routines = []
  for (let i = 0; i < 22; i++) routines.push({ title: `Extra ${i}` })
  routines.push({ title: `${todayName} especial` })
  const selected = M.selectRoutinesForBle(routines, now)
  assert.equal(selected.length, 20)
  assert.equal(selected[0].title, `${todayName} especial`)
  assert.equal(selected[1].title, 'Extra 0')
  assert.equal(selected[19].title, 'Extra 18')
})

test('sortRoutinesByUpcomingDay ordena desde hoy y deja intactas las rutinas sin día', () => {
  const noDays = [{ title: 'Push' }, { title: 'Pull' }, { title: 'Legs' }]
  assert.deepEqual(
    M.sortRoutinesByUpcomingDay(noDays, new Date('2026-12-30T10:00:00')),
    noDays
  )

  const weekly = [
    { title: 'Lunes — Pierna #1' },
    { title: 'Miércoles — Torso' },
    { title: 'Viernes — Potencia' },
    { title: 'Sábado — Full Body' },
    { title: 'Movilidad extra' }
  ]

  // 2026-12-30 es Miércoles (getDay() === 3): hoy va primero
  const wed = M.sortRoutinesByUpcomingDay(weekly, new Date('2026-12-30T10:00:00'))
  assert.deepEqual(wed.map((r) => r.title), [
    'Miércoles — Torso',
    'Viernes — Potencia',
    'Sábado — Full Body',
    'Lunes — Pierna #1',
    'Movilidad extra'
  ])

  // 2026-12-31 es Jueves (sin entreno hoy): Viernes va primero
  const thu = M.sortRoutinesByUpcomingDay(weekly, new Date('2026-12-31T10:00:00'))
  assert.deepEqual(thu.map((r) => r.title), [
    'Viernes — Potencia',
    'Sábado — Full Body',
    'Lunes — Pierna #1',
    'Miércoles — Torso',
    'Movilidad extra'
  ])

  // 2027-01-03 es Domingo: Lunes va primero (cruce de semana)
  const sun = M.sortRoutinesByUpcomingDay(weekly, new Date('2027-01-03T10:00:00'))
  assert.equal(sun[0].title, 'Lunes — Pierna #1')
})

test('addSet, cycleSetType y jumpToExercise replican el panel Hevy Watch', () => {
  const w = M.createWorkout(routine, T0)
  assert.equal(M.addSet(w), 3)
  assert.equal(w.exercises[0].sets[2].kg, 75)
  assert.equal(w.exercises[0].sets[2].r, 6)

  // Serie 0 es 'w' -> d -> f -> n -> w
  assert.equal(M.cycleSetType(w), 'd')
  assert.equal(M.cycleSetType(w), 'f')
  assert.equal(M.cycleSetType(w), 'n')
  assert.equal(M.cycleSetType(w), 'w')

  M.jumpToExercise(w, 1)
  assert.deepEqual([w.ex, w.set], [1, 0])
})
