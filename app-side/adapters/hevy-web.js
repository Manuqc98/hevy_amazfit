// Adaptador para Hevy Web API (uso personal / cuenta gratuita).
// Flujo autenticado con Bearer JWT:
//   - POST /routines_sync_batch
//   - POST /workout?sendSyncEventToMobileApp=true
//   - Autorefresco automático de JWT vía POST /auth/refresh_token (guardando nuevos tokens en settingsStorage)

import { API_MODES, ERROR_CODES } from '../../shared/protocol.js'
import {
  requestJson,
  normalizeHevyRoutine,
  toHevySetType,
  extractWorkoutId,
  makeError
} from './common.js'

const BASE_URL = 'https://api.hevyapp.com'
const WEB_HEADERS = {
  'x-api-key': 'shelobs_hevy_web',
  'Hevy-Platform': 'web'
}

function isTokenExpiring(expiresAt, skewSec = 120) {
  if (!expiresAt) return false
  const ms = Date.parse(expiresAt)
  if (!Number.isFinite(ms)) return false
  return ms - Date.now() < skewSec * 1000
}

export function createHevyWebAdapter(httpFetch) {
  async function refreshTokens(auth, ctx) {
    if (!auth || !auth.refreshToken) {
      throw makeError(ERROR_CODES.NO_AUTH, 'Missing Hevy refresh_token')
    }
    const res = await requestJson(
      {
        url: `${BASE_URL}/auth/refresh_token`,
        method: 'POST',
        headers: {
          ...WEB_HEADERS,
          authorization: `Bearer ${auth.accessToken || ''}`,
          'x-client-time': String(Date.now() / 1000)
        },
        body: { refresh_token: auth.refreshToken }
      },
      httpFetch
    )

    if (!res.ok || !res.data || !res.data.access_token) {
      const code = res.status === 401 || res.status === 403 ? ERROR_CODES.NO_AUTH : ERROR_CODES.NETWORK
      throw makeError(code, `Hevy refresh_token failed (${res.status})`, res.status)
    }

    const updated = {
      accessToken: String(res.data.access_token),
      refreshToken: String(res.data.refresh_token || auth.refreshToken),
      expiresAt: String(res.data.expires_at || '')
    }
    auth.accessToken = updated.accessToken
    auth.refreshToken = updated.refreshToken
    auth.expiresAt = updated.expiresAt

    if (ctx && typeof ctx.saveTokens === 'function') {
      ctx.saveTokens(updated)
    }
    return updated.accessToken
  }

  async function authedRequest({ path, method, body }, auth, ctx) {
    if (!auth || (!auth.accessToken && !auth.refreshToken)) {
      throw makeError(ERROR_CODES.NO_AUTH, 'Missing Hevy Web tokens')
    }

    let token = auth.accessToken
    if (!token || isTokenExpiring(auth.expiresAt)) {
      try {
        token = await refreshTokens(auth, ctx)
      } catch (err) {
        if (!token) throw err
      }
    }

    const doCall = (bearer) =>
      requestJson(
        {
          url: `${BASE_URL}/${path.replace(/^\//, '')}`,
          method,
          headers: {
            ...WEB_HEADERS,
            authorization: `Bearer ${bearer}`
          },
          body
        },
        httpFetch
      )

    let res = await doCall(token)
    if (res.status === 401 && auth.refreshToken) {
      token = await refreshTokens(auth, ctx)
      res = await doCall(token)
    }

    if (!res.ok) {
      const code = res.status === 401 || res.status === 403 ? ERROR_CODES.NO_AUTH : ERROR_CODES.NETWORK
      const detail = typeof res.data === 'string' ? res.data : JSON.stringify(res.data || '')
      throw makeError(code, `${method} ${path} failed (${res.status}): ${detail}`, res.status)
    }

    return res.data
  }

  return {
    name: API_MODES.WEB,

    async fetchRoutines(auth, ctx) {
      const data = await authedRequest(
        { path: 'routines_sync_batch', method: 'POST', body: {} },
        auth,
        ctx
      )
      const updated = (data && data.updated) || []
      return updated.map(normalizeHevyRoutine)
    },

    async uploadWorkout(payload, auth, ctx) {
      const workout = {
        title: payload.title,
        description: '',
        start_time: Math.round(payload.startTime),
        end_time: Math.round(payload.endTime),
        is_private: false,
        exercises: payload.exercises.map((ex, exIdx) => ({
          index: exIdx,
          exercise_template_id: ex.tid,
          superset_id: null,
          notes: '',
          sets: ex.sets.map((s, setIdx) => ({
            index: setIdx,
            indicator: toHevySetType(s.t),
            weight_kg: s.kg != null ? s.kg : null,
            reps: s.r != null ? s.r : null,
            duration_seconds: s.s != null ? s.s : null,
            distance_meters: null,
            rpe: null,
            custom_metric: null
          }))
        }))
      }
      if (payload.routineId && !String(payload.routineId).startsWith('mock-')) {
        workout.routine_id = payload.routineId
      }

      const data = await authedRequest(
        {
          path: 'workout?sendSyncEventToMobileApp=true',
          method: 'POST',
          body: { workout }
        },
        auth,
        ctx
      )

      return {
        workoutId: extractWorkoutId(data)
      }
    }
  }
}

export const hevyWebAdapter = createHevyWebAdapter()
