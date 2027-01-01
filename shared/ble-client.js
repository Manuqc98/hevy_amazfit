// Cliente BLE en el reloj con timeout externo garantizado (incluso si el móvil está en la taquilla
// y el handshake BLE `waitingShakePromise` aún no se ha completado).

import { BLE_METHODS, ERROR_CODES } from './protocol'
import { saveRoutines, savePrefs, loadPending, replacePending } from './storage'

function getMessageBuilder() {
  try {
    const app = typeof getApp === 'function' ? getApp() : null
    return app && app._options && app._options.globalData
      ? app._options.globalData.messageBuilder
      : null
  } catch (_) {
    return null
  }
}

/**
 * Envía una petición RPC al App Side Service con timeout externo duro.
 * Nunca lanza excepción: devuelve `{ ok: false, error }` si no hay BLE o expira.
 */
function requestBle(method, payload = {}, timeoutMs = 8000) {
  const mb = getMessageBuilder()
  if (!mb) {
    return Promise.resolve({ ok: false, error: ERROR_CODES.NO_BLE })
  }

  return new Promise((resolve) => {
    let settled = false
    const finish = (res) => {
      if (settled) return
      settled = true
      clearTimeout(tid)
      resolve(res || { ok: false, error: ERROR_CODES.NO_BLE })
    }

    const tid = setTimeout(() => {
      finish({ ok: false, error: ERROR_CODES.TIMEOUT })
    }, timeoutMs)

    mb.request({ method, payload }, { timeout: timeoutMs })
      .then(finish)
      .catch((err) => finish({ ok: false, error: String((err && err.message) || err || ERROR_CODES.NO_BLE) }))
  })
}

export function fetchPrefsFromPhone(timeoutMs = 3000) {
  return requestBle(BLE_METHODS.GET_PREFS, {}, timeoutMs).then((res) => {
    if (res && res.ok && res.prefs) savePrefs(res.prefs)
    return res
  })
}

/** Copia el descanso elegido en el reloj a los ajustes del móvil. */
export function pushPrefsToPhone(prefs, timeoutMs = 3000) {
  return requestBle(BLE_METHODS.SET_PREFS, prefs, timeoutMs)
}

/** Pide rutinas a Hevy a través del móvil y actualiza la caché local en hmFS. */
export function syncRoutinesFromPhone(timeoutMs = 12000) {
  return requestBle(BLE_METHODS.SYNC_ROUTINES, {}, timeoutMs).then((res) => {
    try {
      if (res && res.ok && Array.isArray(res.routines)) {
        saveRoutines(res.routines)
      }
      if (res && res.prefs) {
        savePrefs(res.prefs)
      }
    } catch (err) {
      return {
        ok: false,
        error: ERROR_CODES.NETWORK,
        message: String((err && err.message) || err)
      }
    }
    return res
  })
}

/** Envía un workout terminado al móvil para subirlo a Hevy (o dejarlo en la cola del móvil). */
export function uploadWorkoutToPhone(workoutPayload, timeoutMs = 12000) {
  return requestBle(BLE_METHODS.UPLOAD_WORKOUT, workoutPayload, timeoutMs)
}

/**
 * Reintenta vaciar `pending_uploads.json` del reloj hacia el móvil.
 * Si el móvil lo sube (`res.ok`) o lo acepta en su propia cola (`res.queued`), se retira del reloj.
 */
export async function flushPendingUploads() {
  const queue = loadPending()
  if (queue.length === 0) return { sent: 0, remaining: 0, lastError: null }

  const remaining = []
  let sent = 0
  let lastError = null

  for (let i = 0; i < queue.length; i++) {
    const item = queue[i]
    // Si falla el enlace BLE en uno, conservamos el resto sin esperar más timeouts.
    if (lastError === ERROR_CODES.TIMEOUT || lastError === ERROR_CODES.NO_BLE) {
      remaining.push(item)
      continue
    }
    const res = await uploadWorkoutToPhone(item, 10000)
    if (res && (res.ok || res.queued)) {
      sent++
    } else {
      lastError = (res && res.error) || ERROR_CODES.NO_BLE
      remaining.push(item)
    }
  }

  replacePending(remaining)
  return { sent, remaining: remaining.length, lastError }
}
