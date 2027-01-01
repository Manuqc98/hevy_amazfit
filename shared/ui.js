// Utilidades de UI con estética Hevy Watch AMOLED.
// Los widgets se crean en hmUI (la página), nunca dentro de un GROUP: en Zepp OS 1.0
// pulsar un BUTTON hijo de un GROUP reinicia el reloj. Vale para todos los Amazfit.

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
  SUMMARY: 'page/gtr3/summary/index.page'
}

const { width: DEVICE_WIDTH, height: DEVICE_HEIGHT } = hmSetting.getDeviceInfo()
export { DEVICE_WIDTH, DEVICE_HEIGHT }

// Lista de widgets de la vista que se está pintando. null = página suelta (resumen).
let activeSink = null
let slideTimer = null
let incoming = null
let outgoing = null

// Hevy Watch usa el paginador de watchOS: las dos pantallas recorren el ancho
// entero con ease-out (~300 ms). Los puntos pequeños se quedan quietos.
const SLIDE_TICK_MS = 36
const SLIDE_FRAMES = [0.22, 0.41, 0.58, 0.72, 0.83, 0.91, 0.96, 1]
const DOT_RADIUS = 12

function trackWidget(widget, opts) {
  const o = opts || {}
  const entry = { widget, x: null, center: null }
  if (typeof o.x === 'number') entry.x = o.x
  if (typeof o.center_x === 'number' && typeof o.radius === 'number' && o.radius > DOT_RADIUS) {
    entry.center = o
  }
  return entry
}

function widgetOf(entry) {
  return entry && entry.widget ? entry.widget : entry
}

function place(entry, dx) {
  const widget = widgetOf(entry)
  if (!widget || typeof widget.setProperty !== 'function' || !entry || entry.x == null && !entry.center) {
    return
  }
  try {
    if (entry.x != null) {
      widget.setProperty(hmUI.prop.X, entry.x + dx)
    } else {
      widget.setProperty(hmUI.prop.MORE, {
        ...entry.center,
        center_x: entry.center.center_x + dx
      })
    }
  } catch (_) {}
}

function placeAll(list, dx) {
  if (!list) return
  for (let i = 0; i < list.length; i++) place(list[i], dx)
}

function finishSlide() {
  const id = slideTimer
  const arrived = incoming
  const gone = outgoing
  slideTimer = null
  incoming = null
  outgoing = null
  if (id != null) {
    try {
      timer.stopTimer(id)
    } catch (_) {}
  }
  placeAll(arrived, 0)
  destroyGroup(gone)
}

export function createInHost(widgetType, opts) {
  const widget = hmUI.createWidget(widgetType, opts)
  if (activeSink) activeSink.push(trackWidget(widget, opts))
  return widget
}

export function destroyGroup(group) {
  if (!group) return
  if (Array.isArray(group)) {
    for (let i = group.length - 1; i >= 0; i--) {
      try {
        hmUI.deleteWidget(widgetOf(group[i]))
      } catch (_) {}
    }
    group.length = 0
    return
  }
  try {
    hmUI.deleteWidget(group)
  } catch (_) {}
}

export function cancelTransition() {
  if (slideTimer == null && !incoming && !outgoing) return
  finishSlide()
}

/**
 * Pinta una vista en la página.
 * 'left' / 'right' deslizan el ancho de la pantalla, como el cambio de página
 * de Hevy en el Apple Watch. Los botones siguen siendo hijos de hmUI: un BUTTON
 * dentro de un GROUP reinicia Zepp OS 1.0.
 */
export function mountGroupView({ oldGroup, direction = null, render }) {
  cancelTransition()
  const sink = []
  activeSink = sink
  try {
    render()
  } finally {
    activeSink = null
  }

  const horizontal = direction === 'left' || direction === 'right'
  const previous = Array.isArray(oldGroup) && oldGroup.length > 0 && oldGroup !== sink ? oldGroup : null
  if (!horizontal || !previous) {
    if (oldGroup && oldGroup !== sink) destroyGroup(oldGroup)
    return sink
  }

  const from = direction === 'left' ? DEVICE_WIDTH : -DEVICE_WIDTH
  placeAll(sink, from)
  incoming = sink
  outgoing = previous
  let step = 0
  slideTimer = timer.createTimer(SLIDE_TICK_MS, SLIDE_TICK_MS, () => {
    const t = SLIDE_FRAMES[step]
    step += 1
    placeAll(incoming, Math.round(from * (1 - t)))
    placeAll(outgoing, Math.round(-from * t))
    if (step >= SLIDE_FRAMES.length) finishSlide()
  }, {})
  return sink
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
