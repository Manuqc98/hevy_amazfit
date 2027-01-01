// Persistencia local en el reloj (hmFS, directorio de datos de la app).
// Se codifica en UTF-16 (como la plantilla oficial fs.js) para conservar cualquier carácter.

import { DEFAULT_PREFS } from './protocol'

export const FILES = {
  ACTIVE: 'active_workout.json',
  ROUTINES: 'routines_cache.json',
  PENDING: 'pending_uploads.json',
  PREFS: 'prefs.json'
}

function readText(name) {
  const [stat, err] = hmFS.stat(name)
  if (err !== 0 || !stat || !stat.size) return null
  const buf = new Uint8Array(stat.size)
  const fd = hmFS.open(name, hmFS.O_RDONLY)
  hmFS.seek(fd, 0, hmFS.SEEK_SET)
  hmFS.read(fd, buf.buffer, 0, stat.size)
  hmFS.close(fd)
  const chars = new Uint16Array(buf.buffer)
  let out = ''
  // Por trozos para no reventar la pila con String.fromCharCode.apply en ficheros grandes.
  for (let i = 0; i < chars.length; i += 4096) {
    out += String.fromCharCode.apply(null, chars.subarray(i, i + 4096))
  }
  return out
}

function writeText(name, str) {
  const chars = new Uint16Array(str.length)
  for (let i = 0; i < str.length; i++) chars[i] = str.charCodeAt(i)
  const fd = hmFS.open(name, hmFS.O_CREAT | hmFS.O_RDWR | hmFS.O_TRUNC)
  hmFS.seek(fd, 0, hmFS.SEEK_SET)
  hmFS.write(fd, chars.buffer, 0, chars.byteLength)
  hmFS.close(fd)
}

export function readJSON(name, fallback) {
  try {
    const txt = readText(name)
    return txt ? JSON.parse(txt) : fallback
  } catch (e) {
    console.log(`[storage] read ${name} failed: ${e}`)
    return fallback
  }
}

export function writeJSON(name, data) {
  writeText(name, JSON.stringify(data))
}

export function remove(name) {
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
