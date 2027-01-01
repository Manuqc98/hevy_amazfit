// Preferencias de vibración del reloj. No viajan al móvil: la API de Hevy no las usa
// y un sync de prefs del teléfono no debe borrarlas.

export const DEFAULT_HAPTICS = {
  enabled: true,
  tap: true,
  rest: true,
  timer: true
}

export function normalizeHaptics(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  return {
    enabled: src.enabled !== false,
    tap: src.tap !== false,
    rest: src.rest !== false,
    timer: src.timer !== false
  }
}

/** kind: 'tap' | 'rest' | 'timer'. Con el maestro apagado no vibra nada. */
export function allowsHaptic(raw, kind) {
  const h = normalizeHaptics(raw)
  if (!h.enabled) return false
  if (kind === 'tap') return h.tap
  if (kind === 'rest') return h.rest
  if (kind === 'timer') return h.timer
  return false
}
