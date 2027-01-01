// Wrappers finos sobre APIs del reloj (Zepp OS 1.0): tiempo, vibración y pantalla.

export const nowSec = () => Math.floor(Date.now() / 1000)

const SCENE_TAP = 25 // Alta intensidad, 20 ms (feedback táctil al marcar serie)
const SCENE_BUZZ = 27 // Alta intensidad, hasta 1000 ms (cortado a ~220 ms por pulso)

let vibrator = null
let pulseTimer = null

function getVibrator() {
  if (!vibrator && typeof hmSensor !== 'undefined' && hmSensor.id && hmSensor.id.VIBRATE != null) {
    vibrator = hmSensor.createSensor(hmSensor.id.VIBRATE)
  }
  return vibrator
}

function clearPulseTimer() {
  if (pulseTimer != null) {
    timer.stopTimer(pulseTimer)
    pulseTimer = null
  }
}

/** Feedback háptico corto (20 ms) al pulsar una acción principal. */
export function vibrateTap() {
  const v = getVibrator()
  if (!v) return
  v.stop()
  v.scene = SCENE_TAP
  v.start()
}

/**
 * Patrón de `pulses` vibraciones cortas pero intensas (~200 ms on / ~180 ms off)
 * para avisar fin de descanso o fin de isométrico en gimnasio.
 * Ejecuta `onDone` al terminar el patrón para no destruir la página a mitad de vibración.
 */
export function vibrateAlert(pulses = 3, onDone) {
  clearPulseTimer()
  const v = getVibrator()
  if (!v) {
    if (onDone) onDone()
    return
  }

  let step = 0
  const totalSteps = pulses * 2 // par = encender pulso, impar = apagar pulso
  const startPulse = () => {
    v.stop()
    v.scene = SCENE_BUZZ
    v.start()
  }

  startPulse()
  step = 1

  pulseTimer = timer.createTimer(200, 190, () => {
    if (step % 2 === 1) {
      v.stop()
    } else {
      startPulse()
    }
    step++
    if (step >= totalSteps) {
      clearPulseTimer()
      v.stop()
      if (onDone) onDone()
    }
  }, {})
}

/** Limpia timers y detiene el motor háptico al destruir una página (requisito Zepp OS 1.0). */
export function stopVibrate() {
  clearPulseTimer()
  if (vibrator) {
    vibrator.stop()
    vibrator = null
  }
}

/** Mantiene la pantalla encendida durante series activas o temporizador de descanso. */
export function keepScreenOn(seconds = 60) {
  if (typeof hmSetting !== 'undefined' && typeof hmSetting.setBrightScreen === 'function') {
    hmSetting.setBrightScreen(seconds)
  }
  if (typeof hmApp !== 'undefined' && typeof hmApp.setScreenKeep === 'function') {
    hmApp.setScreenKeep(true)
  }
}

export function releaseScreen() {
  if (typeof hmSetting !== 'undefined' && typeof hmSetting.setBrightScreenCancel === 'function') {
    hmSetting.setBrightScreenCancel()
  }
  if (typeof hmApp !== 'undefined' && typeof hmApp.setScreenKeep === 'function') {
    hmApp.setScreenKeep(false)
  }
}

/**
 * Suscribe a lecturas de frecuencia cardíaca del sensor óptico del GTR 3.
 * Devuelve una función `stop()` para limpiar el listener al destruir la página.
 */
export function watchHeartRate(onBpm) {
  try {
    if (typeof hmSensor === 'undefined' || !hmSensor.id || hmSensor.id.HEART == null) {
      return () => {}
    }
    const heart = hmSensor.createSensor(hmSensor.id.HEART)
    const emit = () => {
      const bpm = heart.current || heart.last || 0
      if (bpm > 0) onBpm(bpm)
    }
    emit()
    const onChange = () => emit()
    // CURRENT es la lectura continua en primer plano. LAST solo llega cada varios minutos
    // (medición de fondo) y deja el pulso congelado durante el entreno.
    const events = []
    if (hmSensor.event.CURRENT != null) events.push(hmSensor.event.CURRENT)
    if (hmSensor.event.LAST != null && hmSensor.event.LAST !== hmSensor.event.CURRENT) {
      events.push(hmSensor.event.LAST)
    }
    events.forEach((ev) => {
      try {
        heart.addEventListener(ev, onChange)
      } catch (_) {}
    })
    return () => {
      events.forEach((ev) => {
        try {
          heart.removeEventListener(ev, onChange)
        } catch (_) {}
      })
    }
  } catch (_) {
    return () => {}
  }
}
