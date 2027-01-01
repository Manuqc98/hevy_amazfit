import { gettext } from 'i18n'
import { COLOR, PAGES, pageDots, text, button, confirmButton } from '../../../shared/ui'
import { loadActive, saveActive, clearActive } from '../../../shared/storage'
import {
  currentSet,
  addSet,
  cycleSetType,
  jumpToExercise,
  summarize
} from '../../../shared/workout-model'
import { nowSec, vibrateTap, stopVibrate, watchHeartRate } from '../../../shared/device'

function fmtElapsed(totalSec) {
  const t = Math.max(0, Math.floor(totalSec))
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const s = t % 60
  const pad = (n) => (n < 10 ? `0${n}` : `${n}`)
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

function setTypeText(t) {
  if (t === 'w') return gettext('typeWarmup')
  if (t === 'd') return gettext('typeDropset')
  if (t === 'f') return gettext('typeFailure')
  return gettext('typeNormal')
}

Page({
  state: {
    clockTimer: null,
    stopHeart: null
  },

  stopTimers() {
    if (this.state.clockTimer != null) {
      timer.stopTimer(this.state.clockTimer)
      this.state.clockTimer = null
    }
    if (this.state.stopHeart) {
      this.state.stopHeart()
      this.state.stopHeart = null
    }
  },

  build() {
    const w = loadActive()
    if (!w) {
      hmApp.reloadPage({ url: PAGES.HOME })
      return
    }

    // Deslizar a la derecha vuelve directamente a la serie activa
    if (typeof hmApp !== 'undefined' && typeof hmApp.registerGestureEvent === 'function') {
      hmApp.registerGestureEvent((event) => {
        if (event === hmApp.gesture.RIGHT) {
          hmApp.reloadPage({ url: PAGES.WORKOUT })
          return true
        }
        return false
      })
    }

    pageDots(1)

    let y = px(32)

    // --- Tarjeta de métricas en vivo estilo Hevy Watch (Tiempo + Pulso + Series) ---
    const totalSets = w.exercises.reduce((acc, e) => acc + e.sets.length, 0)
    const doneSets = summarize(w, nowSec()).setsDone

    hmUI.createWidget(hmUI.widget.FILL_RECT, {
      x: px(54),
      y,
      w: px(346),
      h: px(108),
      radius: px(18),
      color: COLOR.SURFACE
    })
    hmUI.createWidget(hmUI.widget.STROKE_RECT, {
      x: px(54),
      y,
      w: px(346),
      h: px(108),
      radius: px(18),
      line_width: px(2),
      color: COLOR.BORDER
    })

    const clockText = text({
      y: y + px(10),
      h: px(52),
      text: fmtElapsed(nowSec() - w.startTime),
      text_size: px(42)
    })

    const hrText = text({
      x: px(74),
      w: px(140),
      y: y + px(66),
      h: px(30),
      text: '♥ --',
      color: COLOR.HEART,
      text_size: px(22),
      align_h: hmUI.align.LEFT
    })

    text({
      x: px(220),
      w: px(160),
      y: y + px(66),
      h: px(30),
      text: `${doneSets}/${totalSets} ${gettext('statSets')}`,
      color: COLOR.MUTED,
      text_size: px(22),
      align_h: hmUI.align.RIGHT
    })

    this.state.stopHeart = watchHeartRate((bpm) => {
      hrText.setProperty(hmUI.prop.TEXT, `♥ ${bpm}`)
    })
    this.state.clockTimer = timer.createTimer(1000, 1000, () => {
      clockText.setProperty(hmUI.prop.TEXT, fmtElapsed(nowSec() - w.startTime))
    }, {})

    y += px(120)

    // Volver a la serie activa
    button({
      y,
      w: px(316),
      h: px(58),
      text: gettext('backToSet'),
      text_size: px(24),
      click_func: () => {
        vibrateTap()
        hmApp.reloadPage({ url: PAGES.WORKOUT })
      }
    })
    y += px(68)

    // --- Controles de serie estilo Hevy Watch: + Añadir serie & Tipo de serie ---
    button({
      y,
      w: px(316),
      h: px(60),
      variant: 'primary',
      text: gettext('addSet'),
      text_size: px(25),
      click_func: () => {
        addSet(w)
        saveActive(w)
        vibrateTap()
        hmApp.reloadPage({ url: PAGES.WORKOUT })
      }
    })
    y += px(70)

    let typeBtn = null
    const typeLabel = () => `${gettext('setTypeLabel')} ${setTypeText(currentSet(w).t)}`
    typeBtn = button({
      y,
      w: px(316),
      h: px(58),
      text: typeLabel(),
      text_size: px(23),
      click_func: () => {
        cycleSetType(w)
        saveActive(w)
        vibrateTap()
        typeBtn.setLabel(typeLabel())
      }
    })
    y += px(68)

    // --- Finalizar / Descartar sesión ---
    button({
      y,
      w: px(316),
      h: px(62),
      variant: 'primary',
      text: gettext('finishWorkout'),
      text_size: px(25),
      click_func: () => {
        vibrateTap()
        if (doneSets > 0) {
          hmApp.reloadPage({ url: PAGES.SUMMARY })
        } else {
          clearActive()
          hmApp.reloadPage({ url: PAGES.HOME })
        }
      }
    })
    y += px(72)

    confirmButton({
      y,
      w: px(280),
      h: px(52),
      variant: 'danger',
      text: gettext('discardWorkout'),
      confirmText: gettext('confirmDiscard'),
      text_size: px(22),
      onConfirm: () => {
        clearActive()
        hmApp.reloadPage({ url: PAGES.HOME })
      }
    })
    y += px(68)

    // --- Lista de ejercicios de la rutina (salto directo estilo Hevy Watch) ---
    text({
      y,
      h: px(34),
      text: gettext('exercisesList'),
      color: COLOR.MUTED,
      text_size: px(22)
    })
    y += px(40)

    w.exercises.forEach((ex, idx) => {
      const exDone = ex.sets.filter((s) => s.done).length
      const allDone = exDone === ex.sets.length
      const prefix = allDone ? '✓ ' : idx === w.ex ? '▶ ' : ''
      button({
        y,
        w: px(336),
        h: px(66),
        variant: idx === w.ex ? 'timer' : 'secondary',
        text: `${prefix}${ex.name} (${exDone}/${ex.sets.length})`,
        text_size: px(21),
        click_func: () => {
          jumpToExercise(w, idx)
          saveActive(w)
          vibrateTap()
          hmApp.reloadPage({ url: PAGES.WORKOUT })
        }
      })
      y += px(74)
    })

    // Espaciador inferior para bisel circular
    text({ y, h: px(60), text: '' })
  },

  onDestroy() {
    this.stopTimers()
    if (typeof hmApp !== 'undefined' && typeof hmApp.unregisterGestureEvent === 'function') {
      hmApp.unregisterGestureEvent()
    }
    stopVibrate()
  }
})
