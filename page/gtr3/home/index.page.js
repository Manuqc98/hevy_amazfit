import { gettext } from 'i18n'
import {
  COLOR,
  PAGES,
  DEVICE_WIDTH,
  beginView,
  clearView,
  track,
  smoothSwap,
  cancelSmoothSwap,
  text,
  button,
  confirmButton
} from '../../../shared/ui'
import { MOCK_ROUTINES } from '../../../shared/mock-routines'
import { ERROR_CODES } from '../../../shared/protocol'
import {
  loadActive,
  saveActive,
  clearActive,
  loadRoutines,
  loadPending,
  loadPrefs
} from '../../../shared/storage'
import {
  syncRoutinesFromPhone,
  flushPendingUploads,
  fetchPrefsFromPhone
} from '../../../shared/ble-client'
import { createWorkout, isFinished, sortRoutinesByUpcomingDay } from '../../../shared/workout-model'
import { nowSec, vibrateTap, stopVibrate, releaseScreen } from '../../../shared/device'

function formatBleError(code) {
  if (code === ERROR_CODES.NO_AUTH) return gettext('errNoAuth')
  return gettext('errNoBle')
}

Page({
  state: {
    busy: false,
    widgets: [],
    progressTimer: null
  },

  stopProgressTimer() {
    if (this.state.progressTimer != null) {
      timer.stopTimer(this.state.progressTimer)
      this.state.progressTimer = null
    }
  },

  onInit() {
    // Intenta refrescar preferencias en segundo plano sin bloquear el arranque offline.
    fetchPrefsFromPhone(2500)
  },

  renderHome() {
    this.stopProgressTimer()
    clearView(this.state.widgets)
    beginView(this.state.widgets)

    const active = loadActive()
    const pending = loadPending()
    const routines = sortRoutinesByUpcomingDay(loadRoutines() || MOCK_ROUTINES, new Date())

    let y = px(32)
    text({ y, h: px(44), text: gettext('appTitle'), text_size: px(32) })
    y += px(50)

    if (active) {
      button({
        y,
        w: px(316),
        h: px(68),
        variant: 'accent',
        text: gettext('resumeWorkout'),
        click_func: () => {
          vibrateTap()
          const target = isFinished(active) ? PAGES.SUMMARY : PAGES.WORKOUT
          hmApp.gotoPage({ url: target })
        }
      })
      y += px(76)

      confirmButton({
        y,
        w: px(270),
        h: px(50),
        variant: 'danger',
        text: gettext('discardWorkout'),
        confirmText: gettext('confirmDiscard'),
        text_size: px(24),
        onConfirm: () => {
          vibrateTap()
          clearActive()
          smoothSwap('right', () => this.renderHome())
        }
      })
      y += px(60)
    }

    let statusWidget = null

    if (pending.length > 0) {
      let retryBtn = null
      retryBtn = button({
        y,
        w: px(306),
        h: px(60),
        variant: 'timer',
        text: `${gettext('retryUploads')} (${pending.length})`,
        text_size: px(24),
        click_func: () => {
          if (this.state.busy) return
          this.state.busy = true
          vibrateTap()
          retryBtn.setLabel(gettext('uploading'))
          flushPendingUploads().then(({ sent, remaining, lastError }) => {
            this.state.busy = false
            if (sent > 0) {
              smoothSwap('left', () => this.renderHome())
            } else {
              retryBtn.setLabel(`${gettext('retryUploads')} (${remaining})`)
              if (statusWidget) statusWidget.setProperty(hmUI.prop.TEXT, formatBleError(lastError))
            }
          })
        }
      })
      y += px(70)
    }

    text({
      y,
      h: px(34),
      text: gettext('routinesHeader'),
      color: COLOR.MUTED,
      text_size: px(22)
    })
    y += px(40)

    routines.forEach((routine) => {
      const label = `${routine.title} (${routine.exercises.length} ${gettext('exercisesShort')})`
      const startRoutine = () => {
        const prefs = loadPrefs()
        const workout = createWorkout(routine, nowSec(), prefs.defaultRest)
        saveActive(workout)
        vibrateTap()
        hmApp.gotoPage({ url: PAGES.WORKOUT })
      }

      if (active) {
        confirmButton({
          y,
          w: px(336),
          h: px(74),
          variant: 'secondary',
          text: label,
          confirmText: `▶ ${routine.title}?`,
          text_size: px(24),
          onConfirm: startRoutine
        })
      } else {
        button({
          y,
          w: px(336),
          h: px(74),
          variant: 'secondary',
          text: label,
          text_size: px(24),
          click_func: startRoutine
        })
      }
      y += px(84)
    })

    // Barra de progreso visual para "Sincronizar Hevy" (oculta hasta pulsar)
    const barW = px(280)
    const barH = px(14)
    const barX = Math.round((DEVICE_WIDTH - barW) / 2)
    const barY = y + px(10)

    const progTrack = track(hmUI.createWidget(hmUI.widget.FILL_RECT, {
      x: barX,
      y: barY,
      w: barW,
      h: barH,
      radius: px(7),
      color: COLOR.SURFACE
    }))
    const progFill = track(hmUI.createWidget(hmUI.widget.FILL_RECT, {
      x: barX,
      y: barY,
      w: px(16),
      h: barH,
      radius: px(7),
      color: COLOR.PRIMARY
    }))
    progTrack.setProperty(hmUI.prop.VISIBLE, false)
    progFill.setProperty(hmUI.prop.VISIBLE, false)

    statusWidget = text({
      y,
      h: px(34),
      text: '',
      color: COLOR.WARMUP,
      text_size: px(20)
    })
    y += px(38)

    button({
      y,
      w: px(296),
      h: px(64),
      variant: 'primary',
      text: gettext('syncHevy'),
      text_size: px(26),
      click_func: () => {
        if (this.state.busy) return
        this.state.busy = true
        vibrateTap()

        // Muestra barra de progreso animada en lugar del texto plano
        statusWidget.setProperty(hmUI.prop.TEXT, '')
        progTrack.setProperty(hmUI.prop.VISIBLE, true)
        progFill.setProperty(hmUI.prop.VISIBLE, true)

        let pct = 12
        const setBar = (p) => {
          const wPx = Math.max(px(16), Math.round((barW * p) / 100))
          progFill.setProperty(hmUI.prop.W, wPx)
        }
        setBar(pct)

        this.stopProgressTimer()
        this.state.progressTimer = timer.createTimer(80, 80, () => {
          // Avance suave con desaceleración hasta el 86% mientras llega la respuesta BLE
          if (pct < 86) {
            pct = Math.min(86, pct + Math.max(2, Math.round((88 - pct) * 0.14)))
            setBar(pct)
          }
        }, {})

        syncRoutinesFromPhone().then((res) => {
          this.stopProgressTimer()
          this.state.busy = false
          if (res && res.ok) {
            setBar(100)
            this.state.progressTimer = timer.createTimer(140, 140, () => {
              this.stopProgressTimer()
              smoothSwap('left', () => this.renderHome())
            }, {})
          } else {
            progTrack.setProperty(hmUI.prop.VISIBLE, false)
            progFill.setProperty(hmUI.prop.VISIBLE, false)
            statusWidget.setProperty(hmUI.prop.TEXT, formatBleError(res && res.error))
          }
        })
      }
    })
    y += px(74)

    // Espaciador inferior para que el bisel circular no recorte el último botón al hacer scroll.
    text({ y, h: px(60), text: '' })
  },

  build() {
    releaseScreen()
    this.renderHome()
  },

  onDestroy() {
    this.stopProgressTimer()
    cancelSmoothSwap()
    beginView(null)
    stopVibrate()
  }
})
