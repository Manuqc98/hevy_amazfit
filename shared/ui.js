// Utilidades de UI con estética Hevy Watch AMOLED + transiciones ease-out estilo watchOS
// mediante hmUI.widget.GROUP (deslizamiento real del contenido, sin telones ni recargas).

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
  TIMER: 0x14385c,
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

// Contenedor activo (GROUP o hmUI raíz) para que todos los helpers creen sus widgets dentro del GROUP.
let activeHost = null

export function setHost(group) {
  activeHost = group
}

export function createInHost(widgetType, opts) {
  const host = activeHost || hmUI
  return host.createWidget(widgetType, opts)
}

export function destroyGroup(group) {
  if (!group) return
  try {
    hmUI.deleteWidget(group)
  } catch (_) {}
}

let slideTimer = null
let pendingOldGroup = null

export function cancelTransition() {
  if (slideTimer != null) {
    timer.stopTimer(slideTimer)
    slideTimer = null
  }
  if (pendingOldGroup) {
    destroyGroup(pendingOldGroup)
    pendingOldGroup = null
  }
}

/**
 * Crea un GROUP de vista y lo anima con curva ease-out estilo Apple Watch (watchOS):
 *   - 'left':  avanzar (viejo sale izquierda, nuevo entra desde derecha)
 *   - 'right': volver  (viejo sale derecha, nuevo entra desde izquierda)
 *   - 'up':    colapsar/actualizar lista en Home (nuevo sube suavemente a su sitio)
 *   - null:    montaje inmediato sin animación (arranque inicial de página)
 */
export function mountGroupView({ oldGroup, direction = null, height = DEVICE_HEIGHT, render }) {
  cancelTransition()

  const isHorizontal = direction === 'left' || direction === 'right'
  const isUp = direction === 'up'
  const sign = direction === 'right' ? -1 : 1
  const startX = isHorizontal ? Math.round(DEVICE_WIDTH * 0.55) * sign : 0
  const startY = isUp ? px(44) : 0

  const newGroup = hmUI.createWidget(hmUI.widget.GROUP, {
    x: startX,
    y: startY,
    w: DEVICE_WIDTH,
    h: Math.max(DEVICE_HEIGHT, height)
  })

  setHost(newGroup)
  render()
  setHost(null)

  if (!direction) {
    destroyGroup(oldGroup)
    return newGroup
  }

  // Curva ease-out cuadrática/cúbica (5 frames * 20ms = 100ms, fluida y ligera en Zepp OS 1.0)
  const factors = [0.52, 0.24, 0.09, 0.02, 0]
  const outFactors = [0.35, 0.78]
  pendingOldGroup = oldGroup || null

  if (isUp && pendingOldGroup) {
    destroyGroup(pendingOldGroup)
    pendingOldGroup = null
  }

  let step = 0
  slideTimer = timer.createTimer(20, 20, () => {
    if (step >= factors.length) {
      cancelTransition()
      return
    }
    const f = factors[step]
    if (isHorizontal) {
      newGroup.setProperty(hmUI.prop.X, Math.round(startX * f))
      if (pendingOldGroup) {
        if (step < outFactors.length) {
          const outX = Math.round(-DEVICE_WIDTH * 0.65 * sign * outFactors[step])
          pendingOldGroup.setProperty(hmUI.prop.X, outX)
        } else {
          destroyGroup(pendingOldGroup)
          pendingOldGroup = null
        }
      }
    } else if (isUp) {
      newGroup.setProperty(hmUI.prop.Y, Math.round(startY * f))
    }
    step++
  }, {})

  return newGroup
}

/** Dibuja los dos puntos de paginación superiores estilo Hevy Watch (`● ○` o `○ ●`). */
export function pageDots(activeIdx) {
  const cy = px(16)
  const r = px(4)
  createInHost(hmUI.widget.CIRCLE, {
    center_x: Math.round(DEVICE_WIDTH / 2) - px(9),
    center_y: cy,
    radius: r,
    color: activeIdx === 0 ? COLOR.TEXT : COLOR.BORDER
  })
  createInHost(hmUI.widget.CIRCLE, {
    center_x: Math.round(DEVICE_WIDTH / 2) + px(9),
    center_y: cy,
    radius: r,
    color: activeIdx === 1 ? COLOR.TEXT : COLOR.BORDER
  })
}

const VARIANTS = {
  primary: [COLOR.PRIMARY, COLOR.PRIMARY_PRESS],
  secondary: [COLOR.SECONDARY, COLOR.SECONDARY_PRESS],
  accent: [COLOR.ACCENT, COLOR.ACCENT_PRESS],
  danger: [COLOR.DANGER, COLOR.DANGER_PRESS],
  timer: [COLOR.TIMER, COLOR.TIMER_PRESS]
}

export function text(opts) {
  return createInHost(hmUI.widget.TEXT, {
    x: px(44),
    w: DEVICE_WIDTH - px(88),
    h: px(56),
    color: COLOR.TEXT,
    text_size: px(30),
    align_h: hmUI.align.CENTER_H,
    align_v: hmUI.align.CENTER_V,
    text_style: hmUI.text_style.ELLIPSIS,
    ...opts
  })
}

/**
 * Botón redondeado; centrado horizontalmente salvo que se pase `x`.
 * Adjunta `.setLabel(newText, extraProps)` usando `hmUI.prop.MORE` (requisito Zepp OS 1.0).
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
  const widget = createInHost(hmUI.widget.BUTTON, cfg)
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
 *   Etiqueta ("KG" / "REPS" / "TIME")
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
    createInHost(hmUI.widget.FILL_RECT, {
      x,
      y: boxY,
      w,
      h: boxH,
      radius: px(16),
      color: COLOR.BOX_BG
    })
    createInHost(hmUI.widget.STROKE_RECT, {
      x,
      y: boxY,
      w,
      h: boxH,
      radius: px(16),
      line_width: px(2),
      color: COLOR.BORDER
    })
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
