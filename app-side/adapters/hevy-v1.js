// Adaptador para la API Oficial de Hevy v1 (https://api.hevyapp.com/v1).
// Autenticación con header `api-key` configurada por el usuario en Zepp Settings.
// Diseñado para cumplimiento íntegro de las políticas de la Zepp App Store.

import { ERROR_CODES } from '../../shared/protocol.js'
import {
  requestJson,
  normalizeHevyRoutine,
  toHevySetType,
  extractWorkoutId,
  makeError
} from './common.js'

const BASE_URL = 'https://api.hevyapp.com/v1'
const MAX_ROUTINE_PAGES = 5
const PAGE_SIZE = 10

function buildHeaders(auth) {
  if (!auth || !auth.apiKey) {
    throw makeError(ERROR_CODES.NO_AUTH, 'Missing Hevy API key')
  }
  return {
    'api-key': auth.apiKey
  }
}

function throwForStatus(res, label) {
  if (res.status === 401 || res.status === 403) {
    throw makeError(ERROR_CODES.NO_AUTH, `${label}: invalid Hevy API key (${res.status})`, res.status)
  }
  const detail = typeof res.data === 'string' ? res.data : JSON.stringify(res.data || '')
  throw makeError(ERROR_CODES.NETWORK, `${label} failed (${res.status}): ${detail}`, res.status)
}

function formatPrevMark(type, set) {
  if (!set) return ''
  const kg = set.weight_kg != null ? Math.round(Number(set.weight_kg) * 100) / 100 : null
  const reps = set.reps != null ? Math.round(Number(set.reps)) : null
  const sec = set.duration_seconds != null ? Math.round(Number(set.duration_seconds)) : null
  if (type === 'weight_reps' && kg != null && reps != null) return `${kg} kg × ${reps}`
  if (type === 'reps_only' && reps != null) return `${reps} reps`
  if (type === 'duration' && sec != null) return `${sec} s`
  if (type === 'weight_duration' && kg != null && sec != null) return `${kg} kg · ${sec} s`
  return ''
}

export function createHevyV1Adapter(httpFetch) {
  return {
    name: 'v1',

    async fetchRoutines(auth) {
      const headers = buildHeaders(auth)
      const routines = []

      for (let page = 1; page <= MAX_ROUTINE_PAGES; page++) {
        const res = await requestJson(
          {
            url: `${BASE_URL}/routines?page=${page}&pageSize=${PAGE_SIZE}`,
            method: 'GET',
            headers
          },
          httpFetch
        )
        if (!res.ok) throwForStatus(res, 'GET /v1/routines')

        const list = (res.data && res.data.routines) || []
        for (let i = 0; i < list.length; i++) {
          routines.push(normalizeHevyRoutine(list[i]))
        }

        const pageCount = Number((res.data && res.data.page_count) || 1)
        if (page >= pageCount || list.length === 0) break
      }

      // Obtiene los últimos 10 entrenos para mostrar `prev.` real en cada serie (estilo Hevy Watch).
      // Si falla por cualquier motivo, no bloquea la descarga de rutinas.
      try {
        const wkRes = await requestJson(
          {
            url: `${BASE_URL}/workouts?page=1&pageSize=10`,
            method: 'GET',
            headers
          },
          httpFetch
        )
        if (wkRes.ok && wkRes.data && Array.isArray(wkRes.data.workouts)) {
          const lastByTid = {}
          for (let i = 0; i < wkRes.data.workouts.length; i++) {
            const exs = wkRes.data.workouts[i].exercises || []
            for (let j = 0; j < exs.length; j++) {
              const tid = String(exs[j].exercise_template_id || '')
              if (tid && !lastByTid[tid] && Array.isArray(exs[j].sets) && exs[j].sets.length > 0) {
                lastByTid[tid] = exs[j].sets
              }
            }
          }
          for (let r = 0; r < routines.length; r++) {
            for (let e = 0; e < routines[r].exercises.length; e++) {
              const ex = routines[r].exercises[e]
              const prevSets = lastByTid[ex.tid]
              if (!prevSets) continue
              for (let s = 0; s < ex.sets.length; s++) {
                const match = prevSets[s] || prevSets[prevSets.length - 1]
                const label = formatPrevMark(ex.type, match)
                if (label) ex.sets[s].p = label
              }
            }
          }
        }
      } catch (_) {}

      return routines
    },

    async uploadWorkout(payload, auth) {
      const headers = buildHeaders(auth)
      const body = {
        workout: {
          title: payload.title,
          description: '',
          start_time: new Date(payload.startTime * 1000).toISOString(),
          end_time: new Date(payload.endTime * 1000).toISOString(),
          is_private: false,
          exercises: payload.exercises.map((ex) => ({
            exercise_template_id: ex.tid,
            superset_id: null,
            notes: '',
            sets: ex.sets.map((s) => ({
              type: toHevySetType(s.t),
              weight_kg: s.kg != null ? s.kg : null,
              reps: s.r != null ? s.r : null,
              distance_meters: null,
              duration_seconds: s.s != null ? s.s : null,
              rpe: null
            }))
          }))
        }
      }

      const res = await requestJson(
        {
          url: `${BASE_URL}/workouts`,
          method: 'POST',
          headers,
          body
        },
        httpFetch
      )
      if (!res.ok) throwForStatus(res, 'POST /v1/workouts')

      return {
        workoutId: extractWorkoutId(res.data)
      }
    }
  }
}

export const hevyV1Adapter = createHevyV1Adapter()
