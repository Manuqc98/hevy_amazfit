import { gettext } from 'i18n'
import { COLOR, PAGES, text, button, confirmButton } from '../../../shared/ui'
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
import { createWorkout, isFinished } from '../../../shared/workout-model'
import { nowSec, vibrateTap, stopVibrate } from '../../../shared/device'

function formatBleError(code) {
  if (code === ERROR_CODES.NO_AUTH) return gettext('errNoAuth')
  if (code === ERROR_CODES.ADAPTER_PENDING) return gettext('errAdapterPending')
  return gettext('errNoBle')
}

Page({
  state: {
    busy: false
  },

  onInit() {
    // Intenta refrescar preferencias en segundo plano sin bloquear el arranque offline.
    fetchPrefsFromPhone(2500)
  },

  build() {
    const active = loadActive()
    const pending = loadPending()
    const routines = loadRoutines() || MOCK_ROUTINES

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
          const target = isFinished(active)
            ? PAGES.SUMMARY
            : active.restEndsAt > nowSec()
              ? PAGES.REST
              : PAGES.WORKOUT
          hmApp.reloadPage({ url: target })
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
          clearActive()
          hmApp.reloadPage({ url: PAGES.HOME })
        }
      })
      y += px(60)
    }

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
          retryBtn.setProperty(hmUI.prop.TEXT, gettext('uploading'))
          flushPendingUploads().then(({ sent, remaining, lastError }) => {
            this.state.busy = false
            if (sent > 0) {
              hmApp.reloadPage({ url: PAGES.HOME })
            } else {
              retryBtn.setProperty(hmUI.prop.TEXT, `${gettext('retryUploads')} (${remaining})`)
              statusWidget.setProperty(hmUI.prop.TEXT, formatBleError(lastError))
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
        hmApp.reloadPage({ url: PAGES.WORKOUT })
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

    const statusWidget = text({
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
        statusWidget.setProperty(hmUI.prop.TEXT, gettext('syncing'))

        syncRoutinesFromPhone().then((res) => {
          this.state.busy = false
          if (res && res.ok) {
            hmApp.reloadPage({ url: PAGES.HOME })
          } else {
            statusWidget.setProperty(hmUI.prop.TEXT, formatBleError(res && res.error))
          }
        })
      }
    })
    y += px(74)

    // Espaciador inferior para que el bisel circular no recorte el último botón al hacer scroll.
    text({ y, h: px(60), text: '' })
  },

  onDestroy() {
    stopVibrate()
  }
})
