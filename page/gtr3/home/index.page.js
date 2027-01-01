import { gettext } from 'i18n'
import {
  COLOR,
  PAGES,
  DEVICE_WIDTH,
  DEVICE_HEIGHT,
  createInHost,
  mountGroupView,
  destroyGroup,
  cancelTransition,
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
    group: null,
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

  renderHome(direction = null) {
    this.stopProgressTimer()
    const active = loadActive()
    const pending = loadPending()
    const routines = sortRoutinesByUpcomingDay(loadRoutines() || MOCK_ROUTINES, new Date())

    const estHeight = Math.max(
      DEVICE_HEIGHT,
      px(360) + (active ? px(150) : 0) + (pending.length > 0 ? px(75) : 0) + routines.length * px(88)
    )

    this.state.group = mountGroupView({
      oldGroup: this.state.group,
      direction,
      height: estHeight,
      render: () => {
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
              // reloadPage sustituye este HOME. gotoPage lo dejaba en la pila,
              // y el gesto atrás no vuelve a ejecutar build().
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
              vibrateTap()
              clearActive()
              this.renderHome('up')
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
                  this.renderHome('up')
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

        // Barra de progreso visual para "Sincronizar Hevy" (oculta hasta pulsar)
        const barW = px(280)
        const barH = px(14)
        const barX = Math.round((DEVICE_WIDTH - barW) / 2)
        const barY = y + px(10)

        const progTrack = createInHost(hmUI.widget.FILL_RECT, {
          x: barX,
          y: barY,
          w: barW,
          h: barH,
          radius: px(7),
          color: COLOR.SURFACE
        })
        const progFill = createInHost(hmUI.widget.FILL_RECT, {
          x: barX,
          y: barY,
          w: px(16),
          h: barH,
          radius: px(7),
          color: COLOR.PRIMARY
        })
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
            let barPx = Math.max(px(16), Math.round((barW * pct) / 100))
            this.state.progressTimer = timer.createTimer(250, 250, () => {
              if (pct >= 86) return
              pct = Math.min(86, pct + Math.max(4, Math.round((88 - pct) * 0.22)))
              const next = Math.max(px(16), Math.round((barW * pct) / 100))
              if (next === barPx) return
              barPx = next
              setBar(pct)
            }, {})

            const fail = (code) => {
              this.stopProgressTimer()
              this.state.busy = false
              progTrack.setProperty(hmUI.prop.VISIBLE, false)
              progFill.setProperty(hmUI.prop.VISIBLE, false)
              statusWidget.setProperty(hmUI.prop.TEXT, formatBleError(code))
            }

            syncRoutinesFromPhone().then((res) => {
              this.stopProgressTimer()
              this.state.busy = false
              if (res && res.ok) {
                setBar(100)
                this.state.progressTimer = timer.createTimer(140, 140, () => {
                  this.stopProgressTimer()
                  this.renderHome('left')
                }, {})
              } else {
                fail(res && res.error)
              }
            }).catch(() => {
              fail(ERROR_CODES.NO_BLE)
            })
          }
        })
        y += px(74)

        text({ y, h: px(60), text: '' })
      }
    })
  },

  build() {
    releaseScreen()
    this.renderHome()
  },

  onDestroy() {
    this.stopProgressTimer()
    cancelTransition()
    destroyGroup(this.state.group)
    this.state.group = null
    stopVibrate()
  }
})
