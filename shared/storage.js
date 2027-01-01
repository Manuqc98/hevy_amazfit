// Persistencia local en el reloj (hmFS, directorio de datos de la app).
// Escritura UTF-8 (1 B/char en JSON ASCII). La lectura acepta ficheros viejos en UTF-16 LE.

import { DEFAULT_PREFS } from './protocol.js'
import { normalizeHaptics } from './haptics.js'

const FILES = {
  ACTIVE: 'active_workout.json',
  ROUTINES: 'routines_cache.json',
  PENDING: 'pending_uploads.json',
  PREFS: 'prefs.json',
  HAPTICS: 'haptics.json'
}

function utf8Length(str) {
  let len = 0
  for (let i = 0; i < str.length; i++) {
    let cp = str.charCodeAt(i)
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (next - 0xdc00)
        i++
      }
    }
    if (cp < 0x80) len += 1
    else if (cp < 0x800) len += 2
    else if (cp < 0x10000) len += 3
    else len += 4
  }
  return len
}

/** Codifica texto a UTF-8. Sin `Buffer`: el runtime del reloj (Zepp OS 1.0) no lo tiene. */
export function encodeStoredText(str) {
  const out = new Uint8Array(utf8Length(str))
  let o = 0
  for (let i = 0; i < str.length; i++) {
    let cp = str.charCodeAt(i)
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (next - 0xdc00)
        i++
      }
    }
    if (cp < 0x80) {
      out[o++] = cp
    } else if (cp < 0x800) {
      out[o++] = 0xc0 | (cp >> 6)
      out[o++] = 0x80 | (cp & 0x3f)
    } else if (cp < 0x10000) {
      out[o++] = 0xe0 | (cp >> 12)
      out[o++] = 0x80 | ((cp >> 6) & 0x3f)
      out[o++] = 0x80 | (cp & 0x3f)
    } else {
      out[o++] = 0xf0 | (cp >> 18)
      out[o++] = 0x80 | ((cp >> 12) & 0x3f)
      out[o++] = 0x80 | ((cp >> 6) & 0x3f)
      out[o++] = 0x80 | (cp & 0x3f)
    }
  }
  return out
}

function isUtf16LeJson(bytes) {
  if (bytes.length < 2 || bytes.length % 2 !== 0 || bytes[1] !== 0) return false
  const c = bytes[0]
  // JSON.stringify empieza por { [ " n t f - o un dígito. En UTF-16 LE el 2º byte es 0x00.
  return (
    c === 0x7b || c === 0x5b || c === 0x22 || c === 0x6e || c === 0x74 ||
    c === 0x66 || c === 0x2d || (c >= 0x30 && c <= 0x39)
  )
}

function decodeUtf16Le(bytes) {
  const chars = new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2)
  let out = ''
  // 256 argumentos: en QuickJS del reloj, apply con miles de chars desborda la pila.
  for (let i = 0; i < chars.length; i += 256) {
    out += String.fromCharCode.apply(null, chars.subarray(i, i + 256))
  }
  return out
}

function decodeUtf8(bytes) {
  let out = ''
  let chunk = ''
  const push = (cp) => {
    chunk += String.fromCharCode(cp)
    if (chunk.length >= 4096) {
      out += chunk
      chunk = ''
    }
  }
  for (let i = 0; i < bytes.length; ) {
    const b0 = bytes[i]
    if (b0 < 0x80) {
      push(b0)
      i += 1
    } else if ((b0 & 0xe0) === 0xc0 && i + 1 < bytes.length) {
      push(((b0 & 0x1f) << 6) | (bytes[i + 1] & 0x3f))
      i += 2
    } else if ((b0 & 0xf0) === 0xe0 && i + 2 < bytes.length) {
      push(((b0 & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f))
      i += 3
    } else if ((b0 & 0xf8) === 0xf0 && i + 3 < bytes.length) {
      const cp =
        ((b0 & 0x07) << 18) |
        ((bytes[i + 1] & 0x3f) << 12) |
        ((bytes[i + 2] & 0x3f) << 6) |
        (bytes[i + 3] & 0x3f)
      const adj = cp - 0x10000
      push(0xd800 + (adj >> 10))
      push(0xdc00 + (adj & 0x3ff))
      i += 4
    } else {
      push(b0)
      i += 1
    }
  }
  return out + chunk
}

/** Lee bytes de hmFS. UTF-8 nuevo, o UTF-16 LE si el fichero es de una versión anterior. */
export function decodeStoredText(bytes) {
  if (!bytes || bytes.length === 0) return ''
  return isUtf16LeJson(bytes) ? decodeUtf16Le(bytes) : decodeUtf8(bytes)
}

// Una sola hmFS.read/write de toda la caché reinicia los Amazfit con Zepp OS 1.0.
const FS_IO_CHUNK = 2048

function readBytes(fd, buf) {
  let offset = 0
  while (offset < buf.length) {
    const n = Math.min(FS_IO_CHUNK, buf.length - offset)
    hmFS.seek(fd, offset, hmFS.SEEK_SET)
    hmFS.read(fd, buf.buffer, offset, n)
    offset += n
  }
}

function writeBytes(fd, bytes) {
  let offset = 0
  while (offset < bytes.byteLength) {
    const n = Math.min(FS_IO_CHUNK, bytes.byteLength - offset)
    const chunk = new Uint8Array(n)
    chunk.set(bytes.subarray(offset, offset + n))
    hmFS.seek(fd, offset, hmFS.SEEK_SET)
    hmFS.write(fd, chunk.buffer, 0, n)
    offset += n
  }
}

function readText(name) {
  const [stat, err] = hmFS.stat(name)
  if (err !== 0 || !stat || !stat.size) return null
  const buf = new Uint8Array(stat.size)
  const fd = hmFS.open(name, hmFS.O_RDONLY)
  readBytes(fd, buf)
  hmFS.close(fd)
  return decodeStoredText(buf)
}

function writeText(name, str) {
  const bytes = encodeStoredText(str)
  const fd = hmFS.open(name, hmFS.O_CREAT | hmFS.O_RDWR | hmFS.O_TRUNC)
  writeBytes(fd, bytes)
  hmFS.close(fd)
}

function readJSON(name, fallback) {
  try {
    const txt = readText(name)
    return txt ? JSON.parse(txt) : fallback
  } catch (e) {
    console.log(`[storage] read ${name} failed: ${e}`)
    return fallback
  }
}

function writeJSON(name, data) {
  writeText(name, JSON.stringify(data))
}

function remove(name) {
  try {
    hmFS.remove(name)
  } catch (_) {}
  // Fallback defensivo para Zepp OS 1.0: si hmFS.remove no borra el fichero,
  // lo truncamos a 0 bytes para que readText() devuelva null.
  try {
    const [stat, err] = hmFS.stat(name)
    if (err === 0 && stat && stat.size > 0) {
      const fd = hmFS.open(name, hmFS.O_CREAT | hmFS.O_RDWR | hmFS.O_TRUNC)
      hmFS.close(fd)
    }
  } catch (_) {}
}

// --- Atajos de dominio ---

export const loadActive = () => readJSON(FILES.ACTIVE, null)
export const saveActive = (w) => writeJSON(FILES.ACTIVE, w)
export const clearActive = () => remove(FILES.ACTIVE)

export const loadRoutines = () => readJSON(FILES.ROUTINES, null)
export const saveRoutines = (routines) => writeJSON(FILES.ROUTINES, routines)

export const loadPrefs = () => ({ ...DEFAULT_PREFS, ...readJSON(FILES.PREFS, {}) })
export const savePrefs = (prefs) => writeJSON(FILES.PREFS, { ...DEFAULT_PREFS, ...prefs })

let hapticsCache = null

export function loadHaptics() {
  if (!hapticsCache) hapticsCache = normalizeHaptics(readJSON(FILES.HAPTICS, null))
  return hapticsCache
}

export function saveHaptics(next) {
  hapticsCache = normalizeHaptics(next)
  writeJSON(FILES.HAPTICS, hapticsCache)
}

export const loadPending = () => readJSON(FILES.PENDING, [])
export function replacePending(list) {
  if (!list || list.length === 0) {
    remove(FILES.PENDING)
    return 0
  }
  writeJSON(FILES.PENDING, list)
  return list.length
}

export function enqueuePending(payload) {
  const list = loadPending()
  list.push(payload)
  writeJSON(FILES.PENDING, list)
  return list.length
}
