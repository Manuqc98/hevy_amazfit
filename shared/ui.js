// Utilidades de UI con estética Hevy Dark AMOLED para pantalla redonda 454x454 (GTR 3).
// Paleta: negro puro #000000, Azul Hevy #1780EA, superficies #1C1C1E, bordes #3A3A3C,
// badge calentamiento #F5A623 y pulso #FF453A.

export const COLOR = {
  BG: 0x000000,
  SURFACE: 0x1c1c1e,
  SURFACE_PRESS: 0x2c2c2e,
  BOX_BG: 0x121214,
  BORDER: 0x3a3a3c,
  TEXT: 0xffffff,
  MUTED: 0x8e8e93,
  PRIMARY: 0x1780ea, // Hevy Blue
  PRIMARY_PRESS: 0x0f5eb3,
  SECONDARY: 0x1c1c1e,
  SECONDARY_PRESS: 0x2c2c2e,
  ACCENT: 0xf5a623, // Hevy Warmup Amber
  ACCENT_PRESS: 0xc27d0e,
  DANGER: 0x991b1b,
  DANGER_PRESS: 0x7f1d1d,
  TIMER: 0x14385c, // Deep Hevy Blue for active duration box
  TIMER_PRESS: 0x0e2842,
  WARMUP: 0xf5a623,
  DROPSET: 0x38bdf8,
  FAILURE: 0xff453a,
  HEART: 0xff453a,
  TRACK: 0x1c1c1e
}

export const PAGES = {
  HOME: 'page/gtr3/home/index.page',
  WORKOUT: 'page/gtr3/workout/index.page',
  SESSION: 'page/gtr3/session/index.page',
  REST: 'page/gtr3/rest/index.page',
  SUMMARY: 'page/gtr3/summary/index.page'
}

const { width: DEVICE_WIDTH, height: DEVICE_HEIGHT } = hmSetting.getDeviceInfo()
export { DEVICE_WIDTH, DEVICE_HEIGHT }

let activeSink = null

/** Inicia recolección de widgets para poder limpiarlos atómicamente al cambiar de sub-vista. */
export function beginView(sink) {
  activeSink = sink
}

/** Elimina todos los widgets de una sub-vista anterior sin recargar la página (0 parpadeo). */
export function clearView(sink) {
  if (!Array.isArray(sink)) return
  for (let i = sink.length - 1; i >= 0; i--) {
    try {
      hmUI.deleteWidget(sink[i])
    } catch (_) {}
  }
  sink.length = 0
}

export function track(widget) {
  if (activeSink && widget) activeSink.push(widget)
  return widget
}

let swapTimer = null
let swapCurtain = null
let swapAccent = null

function cleanupSwap() {
  if (swapTimer != null) {
    timer.stopTimer(swapTimer)
    swapTimer = null
  }
  if (swapCurtain) {
    try { hmUI.deleteWidget(swapCurtain) } catch (_) {}
    swapCurtain = null
  }
  if (swapAccent) {
    try { hmUI.deleteWidget(swapAccent) } catch (_) {}
    swapAccent = null
  }
}

/**
 * Transición direccional ligera (~95 ms, 4 pasos) para cambios de vista sin reloadPage.
 * Usa solo 2 rectángulos temporales sobre el framebuffer y los destruye al terminar.
 * @param {'left'|'right'} direction dirección del movimiento ('left' = avanzar, 'right' = volver)
 * @param {() => void} onSwap callback que sustituye los widgets en el punto medio
 */
export function smoothSwap(direction, onSwap) {
  cleanupSwap()
  const dir = direction === 'right' ? 1 : -1
  const W = DEVICE_WIDTH
  const H = DEVICE_HEIGHT

  // Telón que entra en 2 pasos, intercambia la vista y sale en 2 pasos (~95 ms total)
  const frames = [
    { x: dir < 0 ? Math.round(W * 0.45) : -Math.round(W * 0.45), swap: false },
    { x: 0, swap: true },
    { x: dir < 0 ? -Math.round(W * 0.5) : Math.round(W * 0.5), swap: false }
  ]

  const accentX = (x) => (dir < 0 ? x : x + W - px(4))
  const f0 = frames[0]

  swapCurtain = hmUI.createWidget(hmUI.widget.FILL_RECT, {
    x: f0.x,
    y: 0,
    w: W,
    h: H,
    color: COLOR.BG
  })
  swapAccent = hmUI.createWidget(hmUI.widget.FILL_RECT, {
    x: accentX(f0.x),
    y: 0,
    w: px(4),
    h: H,
    color: COLOR.PRIMARY
  })

  let step = 1
  swapTimer = timer.createTimer(28, 28, () => {
    if (step >= frames.length) {
      cleanupSwap()
      return
    }
    const f = frames[step]
    step++
    if (f.swap) {
      // Mueve el telón a pantalla completa, intercambia widgets debajo y vuelve a subir el telón encima
      swapCurtain.setProperty(hmUI.prop.X, 0)
      swapAccent.setProperty(hmUI.prop.X, accentX(0))
      onSwap()
      // Re-crea el telón arriba del z-order tras pintar los nuevos widgets para el barrido de salida
      try { hmUI.deleteWidget(swapCurtain) } catch (_) {}
      try { hmUI.deleteWidget(swapAccent) } catch (_) {}
      swapCurtain = hmUI.createWidget(hmUI.widget.FILL_RECT, {
        x: 0,
        y: 0,
        w: W,
        h: H,
        color: COLOR.BG
      })
      swapAccent = hmUI.createWidget(hmUI.widget.FILL_RECT, {
        x: accentX(0),
        y: 0,
        w: px(4),
        h: H,
        color: COLOR.PRIMARY
      })
    } else {
      swapCurtain.setProperty(hmUI.prop.X, f.x)
      swapAccent.setProperty(hmUI.prop.X, accentX(f.x))
    }
  }, {})
}

export function cancelSmoothSwap() {
  cleanupSwap()
}

/** Dibuja los dos puntos de paginación superiores estilo Hevy Watch (`● ○` o `○ ●`). */
export function pageDots(activeIdx) {
  const cy = px(16)
  const r = px(4)
  track(hmUI.createWidget(hmUI.widget.CIRCLE, {
    center_x: Math.round(DEVICE_WIDTH / 2) - px(9),
    center_y: cy,
    radius: r,
    color: activeIdx === 0 ? COLOR.TEXT : COLOR.BORDER
  }))
  track(hmUI.createWidget(hmUI.widget.CIRCLE, {
    center_x: Math.round(DEVICE_WIDTH / 2) + px(9),
    center_y: cy,
    radius: r,
    color: activeIdx === 1 ? COLOR.TEXT : COLOR.BORDER
  }))
}

const VARIANTS = {
  primary: [COLOR.PRIMARY, COLOR.PRIMARY_PRESS],
  secondary: [COLOR.SECONDARY, COLOR.SECONDARY_PRESS],
  accent: [COLOR.ACCENT, COLOR.ACCENT_PRESS],
  danger: [COLOR.DANGER, COLOR.DANGER_PRESS],
  timer: [COLOR.TIMER, COLOR.TIMER_PRESS]
}

export function text(opts) {
  return track(hmUI.createWidget(hmUI.widget.TEXT, {
    x: px(44),
    w: DEVICE_WIDTH - px(88),
    h: px(56),
    color: COLOR.TEXT,
    text_size: px(30),
    align_h: hmUI.align.CENTER_H,
    align_v: hmUI.align.CENTER_V,
    text_style: hmUI.text_style.ELLIPSIS,
    ...opts
  }))
}

/**
 * Botón redondeado; centrado horizontalmente salvo que se pase `x`.
 * Adjunta `.setLabel(newText, extraProps)` usando `hmUI.prop.MORE` (en Zepp OS 1.0
 * `hmUI.prop.TEXT` no repinta widgets BUTTON; solo funciona con `prop.MORE`).
 */
export function button({ x, y, w = px(300), h = px(72), variant = 'secondary', ...opts }) {
  const [normal, press] = VARIANTS[variant] || VARIANTS.secondary
  const cfg = {
    x: x == null ? Math.round((DEVICE_WIDTH - w) / 2) : x,
    y,
    w,
    h,
    radius: Math.round(h / 2),
    text_size: px(28),
    color: variant === 'accent' ? 0x000000 : COLOR.TEXT,
    normal_color: normal,
    press_color: press,
    ...opts
  }
  const widget = track(hmUI.createWidget(hmUI.widget.BUTTON, cfg))
  widget.setLabel = (newText, extra = {}) => {
    Object.assign(cfg, { text: newText }, extra)
    widget.setProperty(hmUI.prop.MORE, cfg)
  }
  return widget
}

/** Botón que pide un segundo toque (cambia texto y color a ámbar) antes de ejecutar. */
export function confirmButton({ confirmText, onConfirm, ...opts }) {
  let armed = false
  let btn = null
  btn = button({
    ...opts,
    click_func: () => {
      if (armed) return onConfirm()
      armed = true
      btn.setLabel(confirmText, {
        normal_color: COLOR.ACCENT,
        press_color: COLOR.ACCENT_PRESS,
        color: 0x000000
      })
    }
  })
  return btn
}

/**
 * Tarjeta vertical estilo Hevy Watch:
 *   Etiqueta ("Kg" / "Reps" / "Seg")
 *   [ + ]
 *   ┌───────────┐
 *   │   66.5    │  (si se pasa `onValueClick`, es botón pulsable para crono isométrico)
 *   └───────────┘
 *   [ - ]
 */
export function hevyColumnStepper({
  x,
  y,
  w,
  label,
  value,
  valueSize = px(44),
  stepH = px(42),
  boxH = px(74),
  onStep,
  onValueClick
}) {
  text({
    x,
    y,
    w,
    h: px(26),
    text: label,
    color: COLOR.MUTED,
    text_size: px(21)
  })

  const boxY = y + px(28) + stepH + px(4)
  const minusY = boxY + boxH + px(4)

  button({
    x,
    y: y + px(28),
    w,
    h: stepH,
    radius: px(14),
    text: '+',
    text_size: px(32),
    click_func: () => onStep(1, false),
    longpress_func: () => onStep(1, true)
  })

  let valueWidget = null
  if (onValueClick) {
    valueWidget = button({
      x,
      y: boxY,
      w,
      h: boxH,
      radius: px(16),
      variant: 'timer',
      text: value,
      text_size: px(28),
      click_func: onValueClick
    })
  } else {
    track(hmUI.createWidget(hmUI.widget.FILL_RECT, {
      x,
      y: boxY,
      w,
      h: boxH,
      radius: px(16),
      color: COLOR.BOX_BG
    }))
    track(hmUI.createWidget(hmUI.widget.STROKE_RECT, {
      x,
      y: boxY,
      w,
      h: boxH,
      radius: px(16),
      line_width: px(2),
      color: COLOR.BORDER
    }))
    valueWidget = text({
      x,
      y: boxY,
      w,
      h: boxH,
      text: value,
      text_size: valueSize
    })
    valueWidget.setLabel = (newText) => valueWidget.setProperty(hmUI.prop.TEXT, newText)
  }

  button({
    x,
    y: minusY,
    w,
    h: stepH,
    radius: px(14),
    text: '-',
    text_size: px(34),
    click_func: () => onStep(-1, false),
    longpress_func: () => onStep(-1, true)
  })

  return valueWidget
}
