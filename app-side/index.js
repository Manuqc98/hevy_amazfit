import { MessageBuilder } from '../shared/ble/message'
import {
  BLE_METHODS,
  SETTINGS_KEYS,
  ERROR_CODES,
  parsePrefs,
  parseAuthConfig,
  isAuthConfigured,
  compactRoutines,
  validateUploadPayload,
  REST_CHOICES
} from '../shared/protocol'
import { selectRoutinesForBle } from '../shared/workout-model'
import { hevyV1Adapter } from './adapters/hevy-v1'

const messageBuilder = new MessageBuilder()

const getSetting = (key) => settings.settingsStorage.getItem(key)
const setSetting = (key, val) => settings.settingsStorage.setItem(key, String(val))

function readSideQueue() {
  try {
    const raw = getSetting(SETTINGS_KEYS.SIDE_UPLOAD_QUEUE)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch (_) {
    return []
  }
}

function writeSideQueue(list) {
  setSetting(SETTINGS_KEYS.SIDE_UPLOAD_QUEUE, JSON.stringify(list))
}

function enqueueSideUpload(payload) {
  const list = readSideQueue()
  const dedupKey = `${payload.startTime}|${payload.title}`
  const exists = list.some((item) => `${item.startTime}|${item.title}` === dedupKey)
  if (!exists) {
    list.push(payload)
    writeSideQueue(list)
  }
  return list.length
}

async function drainSideQueue(adapter, auth) {
  const list = readSideQueue()
  if (list.length === 0) return
  const remaining = []
  for (let i = 0; i < list.length; i++) {
    try {
      await adapter.uploadWorkout(list[i], auth)
    } catch (_) {
      remaining.push(...list.slice(i))
      break
    }
  }
  writeSideQueue(remaining)
}

async function handleRequest(method, payload) {
  const prefs = parsePrefs(getSetting)
  const auth = parseAuthConfig(getSetting)

  if (method === BLE_METHODS.GET_PREFS) {
    return { ok: true, prefs }
  }

  if (method === BLE_METHODS.SET_PREFS) {
    const rest = payload && Number(payload.defaultRest)
    if (!REST_CHOICES.includes(rest)) {
      return { ok: false, error: ERROR_CODES.INVALID_PAYLOAD, prefs }
    }
    setSetting(SETTINGS_KEYS.DEFAULT_REST, rest)
    return { ok: true, prefs: parsePrefs(getSetting) }
  }

  if (method === BLE_METHODS.SYNC_ROUTINES) {
    if (!isAuthConfigured(auth)) {
      return { ok: false, error: ERROR_CODES.NO_AUTH, prefs }
    }
    const adapter = hevyV1Adapter
    // La cola del móvil se vacía en paralelo: no suma su latencia a la descarga de rutinas.
    const drainPromise = drainSideQueue(adapter, auth).catch(() => {})
    try {
      const rawRoutines = await adapter.fetchRoutines(auth)
      const routines = selectRoutinesForBle(compactRoutines(rawRoutines, prefs.defaultRest))
      void drainPromise
      return {
        ok: true,
        syncedAt: Math.floor(Date.now() / 1000),
        routines,
        prefs
      }
    } catch (err) {
      return {
        ok: false,
        error: (err && err.code) || ERROR_CODES.NETWORK,
        message: String((err && err.message) || err),
        prefs
      }
    }
  }

  if (method === BLE_METHODS.UPLOAD_WORKOUT) {
    if (!validateUploadPayload(payload)) {
      return { ok: false, error: ERROR_CODES.INVALID_PAYLOAD }
    }
    if (!isAuthConfigured(auth)) {
      return { ok: false, error: ERROR_CODES.NO_AUTH }
    }
    const adapter = hevyV1Adapter
    try {
      const result = await adapter.uploadWorkout(payload, auth)
      await drainSideQueue(adapter, auth)
      return {
        ok: true,
        workoutId: (result && result.workoutId) || ''
      }
    } catch (err) {
      const code = err && err.code
      if (code === ERROR_CODES.NO_AUTH) {
        return { ok: false, error: code }
      }
      // Fallo de red / cobertura en gimnasio: encola en el móvil (settingsStorage).
      const queuedCount = enqueueSideUpload(payload)
      return {
        ok: false,
        queued: true,
        queuedCount,
        error: code || ERROR_CODES.NETWORK
      }
    }
  }

  return { ok: false, error: 'UNKNOWN_METHOD' }
}

AppSideService({
  onInit() {
    messageBuilder.listen(() => {})

    settings.settingsStorage.addListener('change', ({ key }) => {
      if (key === SETTINGS_KEYS.WEIGHT_STEP || key === SETTINGS_KEYS.DEFAULT_REST) {
        messageBuilder.call({
          method: BLE_METHODS.PREFS_UPDATED,
          prefs: parsePrefs(getSetting)
        })
      }
    })

    messageBuilder.on('request', async (ctx) => {
      try {
        const req = messageBuilder.buf2Json(ctx.request.payload) || {}
        const data = await handleRequest(req.method, req.payload)
        ctx.response({ data })
      } catch (err) {
        ctx.response({
          data: {
            ok: false,
            error: ERROR_CODES.NETWORK,
            message: String((err && err.message) || err)
          }
        })
      }
    })
  },

  onRun() {},
  onDestroy() {}
})
