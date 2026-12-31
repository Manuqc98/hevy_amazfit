// Utilidades compartidas entre los adaptadores de Hevy (v1 oficial y Web API).
// Compatible con el `fetch({ url, method, headers, body })` del App Side Service de Zepp OS
// y con un `httpFetch` inyectable para tests unitarios en Node.

import { ERROR_CODES } from '../../shared/protocol.js'

const SHORT_TO_HEVY_SET = {
  w: 'warmup',
  n: 'normal',
  f: 'failure',
  d: 'dropset'
}

const HEVY_TO_SHORT_SET = {
  warmup: 'w',
  normal: 'n',
  failure: 'f',
  dropset: 'd'
}

export const toHevySetType = (shortType) => SHORT_TO_HEVY_SET[shortType] || 'normal'
export const toShortSetType = (hevyType) => HEVY_TO_SHORT_SET[hevyType] || 'n'

/**
 * Infiere uno de los 4 tipos soportados por el reloj a partir de `exercise_type`
 * (si la API lo devuelve) o inspeccionando las series de la rutina.
 */
export function inferExerciseType(rawExercise) {
  const explicit = rawExercise && rawExercise.exercise_type
  if (
    explicit === 'weight_reps' ||
    explicit === 'reps_only' ||
    explicit === 'duration' ||
    explicit === 'weight_duration'
  ) {
    return explicit
  }
  if (explicit === 'bodyweight_reps' || explicit === 'assisted_bodyweight') {
    return 'reps_only'
  }
  if (explicit === 'bodyweight_weighted') {
    return 'weight_reps'
  }
  if (explicit === 'distance_duration') {
    return 'duration'
  }

  const sets = (rawExercise && rawExercise.sets) || []
  const hasWeight = sets.some((s) => s && s.weight_kg != null)
  const hasReps = sets.some((s) => s && s.reps != null)
  const hasDur = sets.some((s) => s && s.duration_seconds != null)

  if (hasDur && hasWeight) return 'weight_duration'
  if (hasDur && !hasReps) return 'duration'
  if (hasReps && !hasWeight) return 'reps_only'
  return 'weight_reps'
}

/** Normaliza una rutina de Hevy (v1 o Web API) al formato intermedio previo a `compactRoutines`. */
export function normalizeHevyRoutine(raw) {
  const exercises = (raw && raw.exercises) || []
  return {
    id: String((raw && raw.id) || ''),
    title: String((raw && raw.title) || ''),
    exercises: exercises.map((ex) => {
      const type = inferExerciseType(ex)
      const sets = (ex.sets || []).map((s) => ({
        t: toShortSetType(s.type || s.indicator),
        kg: s.weight_kg != null ? Number(s.weight_kg) : null,
        r: s.reps != null ? Number(s.reps) : null,
        s: s.duration_seconds != null ? Number(s.duration_seconds) : null
      }))
      return {
        tid: String(ex.exercise_template_id || ''),
        name: String(ex.title || ex.exercise_template_id || ''),
        type,
        rest: ex.rest_seconds != null ? Number(ex.rest_seconds) : null,
        sets
      }
    })
  }
}

export function makeError(code, message, status) {
  const err = new Error(message || code)
  err.code = code
  if (status != null) err.status = status
  return err
}

/**
 * Ejecuta una petición JSON usando el `fetch` nativo de Zepp OS App Side Service
 * (o un `httpFetch` inyectado en tests). Devuelve `{ status, ok, data }`.
 */
export async function requestJson({ url, method = 'GET', headers = {}, body }, httpFetch) {
  const doFetch = httpFetch || fetch
  const req = {
    url,
    method,
    headers: {
      'Content-Type': 'application/json',
      ...headers
    }
  }
  if (body !== undefined) {
    req.body = typeof body === 'string' ? body : JSON.stringify(body)
  }

  let res
  try {
    res = await doFetch(req)
  } catch (err) {
    throw makeError(ERROR_CODES.NETWORK, String((err && err.message) || err))
  }

  const status = Number((res && res.status) || 0)
  let data = res ? res.body : null
  if (typeof data === 'string' && data.trim().length > 0) {
    try {
      data = JSON.parse(data)
    } catch (_) {
      // Mantiene el texto crudo para mensajes de error
    }
  }

  return {
    status,
    ok: status >= 200 && status < 300,
    data
  }
}

export function extractWorkoutId(data) {
  if (!data || typeof data !== 'object') return ''
  if (data.id) return String(data.id)
  if (Array.isArray(data.workout) && data.workout[0] && data.workout[0].id) {
    return String(data.workout[0].id)
  }
  if (data.workout && data.workout.id) return String(data.workout.id)
  return ''
}
