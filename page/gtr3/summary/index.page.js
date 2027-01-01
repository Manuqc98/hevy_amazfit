import { gettext } from 'i18n'
import { COLOR, PAGES, cancelTransition, text, button, confirmButton } from '../../../shared/ui'
import { loadActive, saveActive, clearActive, enqueuePending } from '../../../shared/storage'
import { uploadWorkoutToPhone } from '../../../shared/ble-client'
import { summarize, toUploadPayload, isFinished, fmtKg } from '../../../shared/workout-model'
import { nowSec, vibrateTap, stopVibrate } from '../../../shared/device'

Page({
  state: {
    exitTimer: null
  },

  scheduleReturnHome() {
    this.state.exitTimer = timer.createTimer(900, 900, () => {
      timer.stopTimer(this.state.exitTimer)
      this.state.exitTimer = null
      hmApp.reloadPage({ url: PAGES.HOME })
    }, {})
  },

  build() {
    const w = loadActive()
    if (!w) {
      hmApp.reloadPage({ url: PAGES.HOME })
      return
    }

    // Fija endTime la primera vez que se llega al resumen para no inflar la duración.
    if (!w.endTime) {
      w.endTime = nowSec()
      saveActive(w)
    }

    const stats = summarize(w, w.endTime)

    text({
      y: px(36),
      h: px(40),
      text: gettext('summaryTitle'),
      text_size: px(30)
    })
    text({
      x: px(68),
      w: px(318),
      y: px(76),
      h: px(36),
      text: w.title,
      color: COLOR.MUTED,
      text_size: px(22)
    })

    hmUI.createWidget(hmUI.widget.FILL_RECT, {
      x: px(44),
      y: px(116),
      w: px(366),
      h: px(138),
      radius: px(18),
      color: COLOR.SURFACE
    })
    hmUI.createWidget(hmUI.widget.STROKE_RECT, {
      x: px(44),
      y: px(116),
      w: px(366),
      h: px(138),
      radius: px(18),
      line_width: px(2),
      color: COLOR.BORDER
    })

    const statRow = (y, label, value) => {
      text({
        x: px(64),
        w: px(150),
        y,
        h: px(40),
        text: label,
        color: COLOR.MUTED,
        text_size: px(23),
        align_h: hmUI.align.LEFT
      })
      text({
        x: px(214),
        w: px(176),
        y,
        h: px(40),
        text: value,
        text_size: px(28),
        align_h: hmUI.align.RIGHT
      })
    }

    statRow(px(124), gettext('statDuration'), `${stats.durationMin} ${gettext('unitMin')}`)
    statRow(px(166), gettext('statSets'), `${stats.setsDone}`)
    statRow(px(208), gettext('statVolume'), `${fmtKg(stats.volumeKg)} ${gettext('unitKg')}`)

    const statusText = text({
      y: px(254),
      h: px(36),
      text: '',
      color: COLOR.WARMUP,
      text_size: px(21)
    })

    let saving = false
    button({
      y: px(294),
      w: px(300),
      h: px(68),
      variant: 'primary',
      text: gettext('saveToHevy'),
      text_size: px(28),
      click_func: () => {
        if (saving) return
        saving = true
        vibrateTap()
        statusText.setProperty(hmUI.prop.TEXT, gettext('uploading'))

        const payload = toUploadPayload(w, w.endTime)
        uploadWorkoutToPhone(payload, 8000).then((res) => {
          if (res && res.ok) {
            clearActive()
            statusText.setProperty(hmUI.prop.TEXT, `✓ ${gettext('uploadedOk')}`)
          } else if (res && res.queued) {
            // El móvil ya guardó el entreno en su propia cola (settingsStorage) para reintentar con red.
            clearActive()
            statusText.setProperty(hmUI.prop.TEXT, `✓ ${gettext('queuedOnPhone')}`)
          } else {
            // Sin BLE o credenciales aún no configuradas: conserva en pending_uploads.json del reloj.
            enqueuePending(payload)
            clearActive()
            statusText.setProperty(hmUI.prop.TEXT, `✓ ${gettext('queuedOffline')}`)
          }
          this.scheduleReturnHome()
        })
      }
    })

    if (!isFinished(w)) {
      button({
        y: px(370),
        w: px(190),
        h: px(48),
        text: gettext('backToWorkout'),
        text_size: px(22),
        click_func: () => {
          if (saving) return
          delete w.endTime
          saveActive(w)
          // El resumen sustituyó al entreno en la pila; goBack saldría de la app.
          hmApp.reloadPage({ url: PAGES.WORKOUT })
        }
      })
    } else {
      confirmButton({
        y: px(370),
        w: px(210),
        h: px(48),
        variant: 'danger',
        text: gettext('discardWorkout'),
        confirmText: gettext('confirmDiscard'),
        text_size: px(20),
        onConfirm: () => {
          if (saving) return
          clearActive()
          hmApp.reloadPage({ url: PAGES.HOME })
        }
      })
    }
  },

  onDestroy() {
    if (this.state.exitTimer != null) {
      timer.stopTimer(this.state.exitTimer)
      this.state.exitTimer = null
    }
    cancelTransition()
    stopVibrate()
  }
})
