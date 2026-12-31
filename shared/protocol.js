// Contrato compartido Reloj <-> Móvil (BLE) y claves de settingsStorage.
// Módulo puro sin dependencias de Zepp OS (testeable en Node).

import { ENV_CONFIG } from './config.js'

export const APP_ID = ENV_CONFIG.appId

export const BLE_METHODS = {
  SYNC_ROUTINES: 'SYNC_ROUTINES',
  UPLOAD_WORKOUT: 'UPLOAD_WORKOUT',
  PING_AUTH: 'PING_AUTH',
  GET_PREFS: 'GET_PREFS',
  PREFS_UPDATED: 'PREFS_UPDATED'
}

export const API_MODES = {
  V1: 'v1', // API Oficial Hevy v1 (https://api.hevyapp.com/v1 con header api-key)
  WEB: 'web' // Hevy Web API personal / tier gratuito (Bearer JWT + refresh_token)
}

export const SETTINGS_KEYS = {
  API_MODE: 'hevy_api_mode',
  API_KEY: 'hevy_api_key',
  WEB_ACCESS_TOKEN: 'hevy_web_access_token',
  WEB_REFRESH_TOKEN: 'hevy_web_refresh_token',
  WEB_EXPIRES_AT: 'hevy_web_expires_at',
  WEIGHT_STEP: 'pref_weight_step',
  DEFAULT_REST: 'pref_default_rest',
  SIDE_UPLOAD_QUEUE: 'side_pending_uploads'
}

export const ERROR_CODES = {
  NO_BLE: 'NO_BLE',
  TIMEOUT: 'TIMEOUT',
  NO_AUTH: 'NO_AUTH',
  ADAPTER_PENDING: 'ADAPTER_PENDING',
  INVALID_PAYLOAD: 'INVALID_PAYLOAD',
  NETWORK: 'NETWORK'
}

export const DEFAULT_PREFS = {
  weightStep: ENV_CONFIG.defaultWeightStep,
  defaultRest: ENV_CONFIG.defaultRestSeconds
}

const VALID_WEIGHT_STEPS = [2.5, 1.25, 1, 0.5]

function cleanStr(val) {
  if (val == null) return ''
  const s = String(val).trim()
  // Zepp settingsStorage a veces envuelve strings con comillas JSON si viene de ciertos widgets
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

/** Extrae configuración de autenticación de Hevy desde `settingsStorage`. */
export function parseAuthConfig(getItem) {
  const rawMode = cleanStr(getItem(SETTINGS_KEYS.API_MODE))
  const mode =
    rawMode === API_MODES.WEB || rawMode === API_MODES.V1
      ? rawMode
      : ENV_CONFIG.defaultApiMode
  return {
    mode,
    apiKey: cleanStr(getItem(SETTINGS_KEYS.API_KEY)),
    accessToken: cleanStr(getItem(SETTINGS_KEYS.WEB_ACCESS_TOKEN)),
    refreshToken: cleanStr(getItem(SETTINGS_KEYS.WEB_REFRESH_TOKEN)),
    expiresAt: cleanStr(getItem(SETTINGS_KEYS.WEB_EXPIRES_AT))
  }
}

export function isAuthConfigured(auth) {
  if (!auth) return false
  if (auth.mode === API_MODES.WEB) {
    return Boolean(auth.accessToken || auth.refreshToken)
  }
  return Boolean(auth.apiKey)
}

/**
 * Si el usuario pega un objeto JSON `{ access_token, refresh_token, expires_at }` en Settings,
 * extrae los campos automáticamente. Si no es JSON válido, devuelve `null`.
 */
export function tryParseAuthJson(input) {
  if (typeof input !== 'string') return null
  const trimmed = input.trim()
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null
  try {
    const obj = JSON.parse(trimmed)
    if (obj && (obj.access_token || obj.refresh_token)) {
      return {
        accessToken: String(obj.access_token || '').trim(),
        refreshToken: String(obj.refresh_token || '').trim(),
        expiresAt: String(obj.expires_at || '').trim()
      }
    }
  } catch (_) {}
  return null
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
