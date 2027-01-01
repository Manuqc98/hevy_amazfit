// Modelo de entrenamiento: lógica pura, sin APIs del reloj (testeable en Node).
//
// Formato compacto (ver docs §4):
//   Rutina:  { id, title, exercises: [{ tid, name, type, rest, sets: [{ t, kg, r, s }] }] }
//   Serie:   t = 'w' calentamiento | 'n' normal | 'f' fallo | 'd' dropset
//            kg = peso, r = repeticiones, s = segundos
//   Workout activo = rutina + { startTime, ex, set, restEndsAt, restTotal } y `done` en cada serie.
// Los tiempos son epoch en segundos.

export const TYPE = {
  WEIGHT_REPS: 'weight_reps',
  REPS_ONLY: 'reps_only',
  DURATION: 'duration',
  WEIGHT_DURATION: 'weight_duration'
}

export const usesWeight = (type) => type === TYPE.WEIGHT_REPS || type === TYPE.WEIGHT_DURATION
export const usesReps = (type) => type === TYPE.WEIGHT_REPS || type === TYPE.REPS_ONLY
export const usesDuration = (type) => type === TYPE.DURATION || type === TYPE.WEIGHT_DURATION

const DEFAULT_REST = 90
const round2 = (n) => Math.round(n * 100) / 100

export function createWorkout(routine, now, defaultRest = DEFAULT_REST) {
  return {
    routineId: routine.id,
    title: routine.title,
    startTime: now,
    ex: 0,
    set: 0,
    restEndsAt: 0,
    restTotal: 0,
    exercises: routine.exercises
      .filter((e) => e.sets && e.sets.length > 0)
      .map((e) => ({
        tid: e.tid,
        name: e.name,
        type: e.type || TYPE.WEIGHT_REPS,
        rest: e.rest == null ? defaultRest : e.rest,
        sets: e.sets.map((s) => ({ t: s.t || 'n', kg: s.kg || 0, r: s.r || 0, s: s.s || 0, done: false }))
      }))
  }
}

export const currentExercise = (w) => w.exercises[w.ex]
export const currentSet = (w) => currentExercise(w).sets[w.set]

export function progress(w) {
  return {
    exIndex: w.ex + 1,
    exCount: w.exercises.length,
    setIndex: w.set + 1,
    setCount: currentExercise(w).sets.length
  }
}

/** Ajusta kg | r | s de la serie actual sin bajar de 0. */
export function adjust(w, field, delta) {
  const set = currentSet(w)
  set[field] = Math.max(0, round2(set[field] + delta))
  return set[field]
}

// Primera serie pendiente empezando en (ex, set) y dando la vuelta al final.
function findNextPending(w, fromEx, fromSet) {
  const n = w.exercises.length
  for (let i = 0; i <= n; i++) {
    const ex = (fromEx + i) % n
    const sets = w.exercises[ex].sets
    const start = i === 0 ? fromSet : 0
    for (let s = start; s < sets.length; s++) {
      if (!sets[s].done) return { ex, set: s }
    }
  }
  return null
}

export const isFinished = (w) => findNextPending(w, 0, 0) === null

/**
 * Marca la serie actual como hecha y avanza a la siguiente pendiente.
 * @param {number} [actualSeconds] tiempo real sostenido (series de duración paradas antes de tiempo).
 * @returns {{ finished: boolean, rest: number }}
 */
export function completeSet(w, now, actualSeconds) {
  const exercise = currentExercise(w)
  const set = currentSet(w)
  set.done = true
  if (actualSeconds != null) set.s = actualSeconds

  const next = findNextPending(w, w.ex, w.set + 1)
  if (!next) {
    clearRest(w)
    return { finished: true, rest: 0 }
  }
  w.ex = next.ex
  w.set = next.set
  const rest = exercise.rest
  w.restTotal = rest
  w.restEndsAt = rest > 0 ? now + rest : 0
  return { finished: false, rest }
}

/** Cambia de ejercicio (dir = ±1) y se sitúa en su primera serie pendiente. */
export function moveExercise(w, dir) {
  const n = w.exercises.length
  w.ex = (w.ex + dir + n) % n
  const pending = currentExercise(w).sets.findIndex((s) => !s.done)
  w.set = pending === -1 ? 0 : pending
}

export function addRest(w, delta, now) {
  w.restEndsAt = Math.max(now, w.restEndsAt + delta)
  w.restTotal = Math.max(w.restTotal, w.restEndsAt - now)
}

export function clearRest(w) {
  w.restEndsAt = 0
  w.restTotal = 0
}

export function summarize(w, now) {
  let setsDone = 0
  let volumeKg = 0
  w.exercises.forEach((e) =>
    e.sets.forEach((s) => {
      if (!s.done) return
      setsDone++
      if (e.type === TYPE.WEIGHT_REPS) volumeKg += s.kg * s.r
    })
  )
  return {
    durationMin: Math.max(0, Math.round((now - w.startTime) / 60)),
    setsDone,
    volumeKg: round2(volumeKg)
  }
}

/** Payload UPLOAD_WORKOUT (docs §4.2): solo series hechas, solo los campos que usa cada tipo. */
export function toUploadPayload(w, endTime) {
  return {
    routineId: w.routineId,
    title: w.title,
    startTime: w.startTime,
    endTime,
    exercises: w.exercises
      .map((e) => ({
        tid: e.tid,
        sets: e.sets
          .filter((s) => s.done)
          .map((s) => {
            const out = { t: s.t, done: true }
            if (usesWeight(e.type)) out.kg = s.kg
            if (usesReps(e.type)) out.r = s.r
            if (usesDuration(e.type)) out.s = s.s
            return out
          })
      }))
      .filter((e) => e.sets.length > 0)
  }
}

export const fmtKg = (kg) => String(round2(kg))

/** "97.5 kg × 5" · "16 reps" · "240 s" · "20 kg · 40 s" */
export function describeSet(type, set) {
  const parts = []
  if (usesWeight(type)) parts.push(`${fmtKg(set.kg)} kg`)
  if (usesReps(type)) parts.push(type === TYPE.REPS_ONLY ? `${set.r} reps` : `× ${set.r}`)
  if (usesDuration(type)) parts.push(type === TYPE.DURATION ? `${set.s} s` : `· ${set.s} s`)
  return parts.join(' ')
}

export function fmtClock(totalSeconds) {
  const t = Math.max(0, Math.round(totalSeconds))
  const m = Math.floor(t / 60)
  const s = t % 60
  return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`
}

const WEEKDAY_PATTERNS = [
  [0, /\b(domingo|dom|sunday|sun)\b/],
  [1, /\b(lunes|lun|monday|mon)\b/],
  [2, /\b(martes|mar|tuesday|tue|tues)\b/],
  [3, /\b(miercoles|mie|wednesday|wed)\b/],
  [4, /\b(jueves|jue|thursday|thu|thur|thurs)\b/],
  [5, /\b(viernes|vie|friday|fri)\b/],
  [6, /\b(sabado|sab|saturday|sat)\b/]
]

function normalizeAsciiLower(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[áàä]/g, 'a')
    .replace(/[éèë]/g, 'e')
    .replace(/[íìï]/g, 'i')
    .replace(/[óòö]/g, 'o')
    .replace(/[úùü]/g, 'u')
}

/** Detecta el día de la semana (0=Dom..6=Sáb) en el título de la rutina, o null si no aparece. */
export function extractRoutineWeekday(title) {
  const norm = normalizeAsciiLower(title)
  for (let i = 0; i < WEEKDAY_PATTERNS.length; i++) {
    if (WEEKDAY_PATTERNS[i][1].test(norm)) return WEEKDAY_PATTERNS[i][0]
  }
  return null
}

/**
 * Ordena las rutinas poniendo primero la correspondiente a hoy (delta = 0) y luego
 * las siguientes en orden cíclico de la semana. Si ninguna rutina tiene día en el título,
 * devuelve el orden original intacto.
 */
export function sortRoutinesByUpcomingDay(routines, nowDate = new Date()) {
  if (!Array.isArray(routines) || routines.length <= 1) return routines || []
  const todayDow = nowDate.getDay()
  const tagged = routines.map((routine, idx) => {
    const dow = extractRoutineWeekday(routine && routine.title)
    return {
      routine,
      idx,
      delta: dow == null ? null : (dow - todayDow + 7) % 7
    }
  })

  if (!tagged.some((item) => item.delta !== null)) {
    return routines
  }

  return tagged
    .sort((a, b) => {
      if (a.delta === null && b.delta === null) return a.idx - b.idx
      if (a.delta === null) return 1
      if (b.delta === null) return -1
      if (a.delta !== b.delta) return a.delta - b.delta
      return a.idx - b.idx
    })
    .map((item) => item.routine)
}
