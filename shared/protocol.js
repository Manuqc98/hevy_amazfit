// Contrato compartido Reloj <-> Móvil (BLE) y claves de settingsStorage.
// Autenticación exclusiva mediante API Oficial de Hevy v1 (`api-key`).
// Módulo puro sin dependencias de Zepp OS (testeable en Node).

import { ENV_CONFIG } from './config.js'

export const APP_ID = ENV_CONFIG.appId

export const BLE_METHODS = {
  SYNC_ROUTINES: 'SYNC_ROUTINES',
  UPLOAD_WORKOUT: 'UPLOAD_WORKOUT',
  GET_PREFS: 'GET_PREFS',
  SET_PREFS: 'SET_PREFS',
  PREFS_UPDATED: 'PREFS_UPDATED'
}

export const SETTINGS_KEYS = {
  API_KEY: 'hevy_api_key',
  WEIGHT_STEP: 'pref_weight_step',
  DEFAULT_REST: 'pref_default_rest',
  SIDE_UPLOAD_QUEUE: 'side_pending_uploads'
}

export const ERROR_CODES = {
  NO_BLE: 'NO_BLE',
  TIMEOUT: 'TIMEOUT',
  NO_AUTH: 'NO_AUTH',
  INVALID_PAYLOAD: 'INVALID_PAYLOAD',
  NETWORK: 'NETWORK'
}

export const DEFAULT_PREFS = {
  weightStep: ENV_CONFIG.defaultWeightStep,
  defaultRest: ENV_CONFIG.defaultRestSeconds
}

const VALID_WEIGHT_STEPS = [2.5, 1.25, 1, 0.5]

/** Mismos escalones que los ajustes del teléfono. */
export const REST_CHOICES = [60, 90, 120, 150]

export function nextDefaultRest(current) {
  const idx = REST_CHOICES.indexOf(Number(current))
  return REST_CHOICES[(idx + 1) % REST_CHOICES.length]
}

function cleanStr(val) {
  if (val == null) return ''
  const s = String(val).trim()
  if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) {
    try {
      const parsed = JSON.parse(s)
      if (typeof parsed === 'string') return parsed.trim()
    } catch (_) {}
  }
  return s
}

/** Extrae preferencias numéricas validadas usando una función `getItem(key)`. */
export function parsePrefs(getItem) {
  const strStep = cleanStr(getItem(SETTINGS_KEYS.WEIGHT_STEP))
  const strRest = cleanStr(getItem(SETTINGS_KEYS.DEFAULT_REST))
  const rawStep = strStep === '' ? NaN : Number(strStep)
  const rawRest = strRest === '' ? NaN : Number(strRest)
  return {
    weightStep: VALID_WEIGHT_STEPS.includes(rawStep) ? rawStep : DEFAULT_PREFS.weightStep,
    defaultRest: Number.isFinite(rawRest) && rawRest >= 0 && rawRest <= 600
      ? Math.round(rawRest)
      : DEFAULT_PREFS.defaultRest
  }
}

/** Extrae la API Key oficial de Hevy v1 desde `settingsStorage`. */
export function parseAuthConfig(getItem) {
  return {
    apiKey: cleanStr(getItem(SETTINGS_KEYS.API_KEY))
  }
}

export function isAuthConfigured(auth) {
  return Boolean(auth && auth.apiKey)
}

/**
 * Compacta una lista de rutinas antes de enviarla por BLE al reloj (~2 MB heap JS).
 * Elimina notas, imágenes y claves nulas para minimizar el payload.
 */
export function compactRoutines(routines, defaultRest = DEFAULT_PREFS.defaultRest) {
  if (!Array.isArray(routines)) return []
  return routines
    .filter((r) => r && r.title && Array.isArray(r.exercises))
    .map((r) => ({
      id: String(r.id || ''),
      title: String(r.title).slice(0, 48),
      exercises: r.exercises
        .filter((e) => e && e.tid && Array.isArray(e.sets) && e.sets.length > 0)
        .map((e) => {
          const type = e.type || 'weight_reps'
          return {
            tid: String(e.tid),
            name: String(e.name || e.tid).slice(0, 56),
            type,
            rest: Number.isFinite(e.rest) && e.rest >= 0 ? Math.round(e.rest) : defaultRest,
            sets: e.sets.map((s) => {
              const out = { t: s.t || 'n' }
              if (s.kg != null && (type === 'weight_reps' || type === 'weight_duration')) {
                out.kg = Math.round(Number(s.kg) * 100) / 100
              }
              if (s.r != null && (type === 'weight_reps' || type === 'reps_only')) {
                out.r = Math.max(0, Math.round(Number(s.r)))
              }
              if (s.s != null && (type === 'duration' || type === 'weight_duration')) {
                out.s = Math.max(0, Math.round(Number(s.s)))
              }
              if (s.p) {
                out.p = String(s.p).slice(0, 20)
              }
              return out
            })
          }
        })
        .filter((e) => e.sets.length > 0)
    }))
    .filter((r) => r.exercises.length > 0)
}

/** Valida que un payload UPLOAD_WORKOUT tenga los campos mínimos antes de subir o encolar. */
export function validateUploadPayload(payload) {
  if (!payload || typeof payload !== 'object') return false
  if (!payload.title || !Number.isFinite(payload.startTime) || !Number.isFinite(payload.endTime)) {
    return false
  }
  if (!Array.isArray(payload.exercises) || payload.exercises.length === 0) return false
  return payload.exercises.every(
    (e) => e && e.tid && Array.isArray(e.sets) && e.sets.length > 0
  )
}
