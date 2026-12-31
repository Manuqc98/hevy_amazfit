import { MessageBuilder } from '../shared/ble/message'
import {
  BLE_METHODS,
  SETTINGS_KEYS,
  ERROR_CODES,
  parsePrefs,
  parseAuthConfig,
  isAuthConfigured,
  compactRoutines,
  validateUploadPayload
} from '../shared/protocol'
import { getAdapter } from './adapters/index'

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

function buildAdapterContext(prefs) {
  return {
    defaultRest: prefs.defaultRest,
    saveTokens({ accessToken, refreshToken, expiresAt }) {
      if (accessToken) setSetting(SETTINGS_KEYS.WEB_ACCESS_TOKEN, accessToken)
      if (refreshToken) setSetting(SETTINGS_KEYS.WEB_REFRESH_TOKEN, refreshToken)
      if (expiresAt) setSetting(SETTINGS_KEYS.WEB_EXPIRES_AT, expiresAt)
    }
  }
}

async function drainSideQueue(adapter, auth, adapterCtx) {
  const list = readSideQueue()
  if (list.length === 0) return
  const remaining = []
  for (let i = 0; i < list.length; i++) {
    try {
      await adapter.uploadWorkout(list[i], auth, adapterCtx)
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

  if (method === BLE_METHODS.PING_AUTH) {
    return {
      ok: true,
      mode: auth.mode,
      configured: isAuthConfigured(auth),
      queuedCount: readSideQueue().length,
      prefs
    }
  }

  if (method === BLE_METHODS.SYNC_ROUTINES) {
    if (!isAuthConfigured(auth)) {
      return { ok: false, error: ERROR_CODES.NO_AUTH, prefs }
    }
    const adapter = getAdapter(auth.mode)
    const adapterCtx = buildAdapterContext(prefs)
    try {
      await drainSideQueue(adapter, auth, adapterCtx)
      const rawRoutines = await adapter.fetchRoutines(auth, adapterCtx)
      const routines = compactRoutines(rawRoutines, prefs.defaultRest)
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
    const adapter = getAdapter(auth.mode)
    const adapterCtx = buildAdapterContext(prefs)
    try {
      const result = await adapter.uploadWorkout(payload, auth, adapterCtx)
      await drainSideQueue(adapter, auth, adapterCtx)
      return {
        ok: true,
        workoutId: (result && result.workoutId) || ''
      }
    } catch (err) {
      const code = err && err.code
      // Si el adaptador aún no está activo (Fase 3) o las credenciales son inválidas,
      // dejamos que el reloj conserve el entreno en `pending_uploads.json`.
      if (code === ERROR_CODES.ADAPTER_PENDING || code === ERROR_CODES.NO_AUTH) {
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
