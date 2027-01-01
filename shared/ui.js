// Utilidades de UI comunes para pantalla redonda 454x454 (GTR 3).
// Fondo negro AMOLED, contenido centrado dentro del área segura circular.

export const COLOR = {
  BG: 0x000000,
  TEXT: 0xffffff,
  MUTED: 0x9e9e9e,
  PRIMARY: 0x2e7d32,
  PRIMARY_PRESS: 0x1b5e20,
  SECONDARY: 0x2c2c2c,
  SECONDARY_PRESS: 0x1c1c1c,
  ACCENT: 0xf9a825,
  ACCENT_PRESS: 0xc17900,
  DANGER: 0xb71c1c,
  DANGER_PRESS: 0x7f0000,
  TIMER: 0x00695c,
  TIMER_PRESS: 0x004d40,
  WARMUP: 0xffb74d,
  TRACK: 0x222222
}

export const PAGES = {
  HOME: 'page/gtr3/home/index.page',
  WORKOUT: 'page/gtr3/workout/index.page',
  REST: 'page/gtr3/rest/index.page',
  SUMMARY: 'page/gtr3/summary/index.page'
}

const { width: DEVICE_WIDTH, height: DEVICE_HEIGHT } = hmSetting.getDeviceInfo()
export { DEVICE_WIDTH, DEVICE_HEIGHT }

const VARIANTS = {
  primary: [COLOR.PRIMARY, COLOR.PRIMARY_PRESS],
  secondary: [COLOR.SECONDARY, COLOR.SECONDARY_PRESS],
  accent: [COLOR.ACCENT, COLOR.ACCENT_PRESS],
  danger: [COLOR.DANGER, COLOR.DANGER_PRESS],
  timer: [COLOR.TIMER, COLOR.TIMER_PRESS]
}

export function text(opts) {
  return hmUI.createWidget(hmUI.widget.TEXT, {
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
  const widget = hmUI.createWidget(hmUI.widget.BUTTON, cfg)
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
 * Fila "[ - ]  valor  [ + ]" segura dentro del bisel circular (x = 44..410).
 * Si se pasa `onValueClick`, el valor central es un botón pulsable (crono isométrico).
 * Devuelve el widget con `.setLabel(str)` unificado para TEXT y BUTTON.
 */
export function stepperRow({ y, h = px(68), value, onStep, onValueClick }) {
  const bw = px(84)
  const side = px(44)
  const gap = px(8)
  const centerX = side + bw + gap
  const centerW = DEVICE_WIDTH - 2 * centerX

  button({
    x: side,
    y,
    w: bw,
    h,
    text: '-',
    text_size: px(42),
    click_func: () => onStep(-1, false),
    longpress_func: () => onStep(-1, true)
  })
  button({
    x: DEVICE_WIDTH - side - bw,
    y,
    w: bw,
    h,
    text: '+',
    text_size: px(42),
    click_func: () => onStep(1, false),
    longpress_func: () => onStep(1, true)
  })

  if (onValueClick) {
    return button({
      x: centerX,
      y,
      w: centerW,
      h,
      variant: 'timer',
      text: value,
      text_size: px(30),
      click_func: onValueClick
    })
  }
  const label = text({
    x: centerX,
    w: centerW,
    y,
    h,
    text: value,
    text_size: px(34)
  })
  label.setLabel = (newText) => label.setProperty(hmUI.prop.TEXT, newText)
  return label
}
