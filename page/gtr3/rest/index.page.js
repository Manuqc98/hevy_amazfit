import { gettext } from 'i18n'
import { COLOR, PAGES, text, button } from '../../../shared/ui'
import { loadActive, saveActive } from '../../../shared/storage'
import {
  currentExercise,
  currentSet,
  addRest,
  clearRest,
  describeSet,
  fmtClock
} from '../../../shared/workout-model'
import {
  nowSec,
  vibrateTap,
  vibrateAlert,
  stopVibrate,
  keepScreenOn,
  releaseScreen
} from '../../../shared/device'

const ARC_BASE = {
  center_x: px(227),
  center_y: px(227),
  radius: px(214),
  start_angle: 0,
  end_angle: 360,
  line_width: px(12)
}

Page({
  state: {
    tickTimer: null,
    leaving: false
  },

  stopTick() {
    if (this.state.tickTimer != null) {
      timer.stopTimer(this.state.tickTimer)
      this.state.tickTimer = null
    }
  },

  exitToWorkout(w) {
    if (this.state.leaving) return
    this.state.leaving = true
    this.stopTick()
    clearRest(w)
    saveActive(w)
    hmApp.reloadPage({ url: PAGES.WORKOUT })
  },

  build() {
    const w = loadActive()
    if (!w) {
      hmApp.reloadPage({ url: PAGES.HOME })
      return
    }
    if (!w.restEndsAt || w.restEndsAt <= nowSec()) {
      this.exitToWorkout(w)
      return
    }

    const calcRemaining = () => Math.max(0, w.restEndsAt - nowSec())
    const calcLevel = (rem) => {
      const total = Math.max(1, w.restTotal || rem)
      return Math.max(0, Math.min(100, Math.round((rem / total) * 100)))
    }

    const initialRem = calcRemaining()
    keepScreenOn(Math.max(60, initialRem + 15))

    // Anillo circular de progreso alrededor del bisel 454x454
    hmUI.createWidget(hmUI.widget.ARC_PROGRESS, {
      ...ARC_BASE,
      color: COLOR.TRACK,
      level: 100
    })
    const progressArc = hmUI.createWidget(hmUI.widget.ARC_PROGRESS, {
      ...ARC_BASE,
      color: COLOR.PRIMARY,
      level: calcLevel(initialRem)
    })

    text({
      y: px(52),
      h: px(32),
      text: gettext('restTitle'),
      color: COLOR.MUTED,
      text_size: px(22)
    })

    const clockText = text({
      y: px(96),
      h: px(100),
      text: fmtClock(initialRem),
      text_size: px(84)
    })

    const nextEx = currentExercise(w)
    const nextSet = currentSet(w)
    text({
      x: px(52),
      w: px(350),
      y: px(202),
      h: px(72),
      text: `${gettext('nextPrefix')} ${nextEx.name}\n${describeSet(nextEx.type, nextSet)}`,
      color: COLOR.MUTED,
      text_size: px(23),
      text_style: hmUI.text_style.WRAP
    })

    const refreshDisplay = () => {
      const rem = calcRemaining()
      clockText.setProperty(hmUI.prop.TEXT, fmtClock(rem))
      progressArc.setProperty(hmUI.prop.MORE, {
        ...ARC_BASE,
        color: COLOR.PRIMARY,
        level: calcLevel(rem)
      })
      return rem
    }

    const adjustRest = (delta) => {
      if (this.state.leaving) return
      vibrateTap()
      addRest(w, delta, nowSec())
      saveActive(w)
      const rem = refreshDisplay()
      if (rem <= 0) {
        this.exitToWorkout(w)
      } else {
        keepScreenOn(Math.max(60, rem + 15))
      }
    }

    const btnY = px(288)
    const btnH = px(68)
    const btnW = px(108)

    button({
      x: px(52),
      y: btnY,
      w: btnW,
      h: btnH,
      text: '-15s',
      text_size: px(26),
      click_func: () => adjustRest(-15)
    })

    button({
      x: px(173),
      y: btnY,
      w: btnW,
      h: btnH,
      text: '+15s',
      text_size: px(26),
      click_func: () => adjustRest(15)
    })

    button({
      x: px(294),
      y: btnY,
      w: btnW,
      h: btnH,
      variant: 'primary',
      text: gettext('skipRest'),
      text_size: px(26),
      click_func: () => {
        vibrateTap()
        this.exitToWorkout(w)
      }
    })

    this.state.tickTimer = timer.createTimer(500, 500, () => {
      const rem = refreshDisplay()
      if (rem <= 0) {
        this.stopTick()
        clearRest(w)
        saveActive(w)
        vibrateAlert(3, () => this.exitToWorkout(w))
      }
    }, {})
  },

  onDestroy() {
    this.stopTick()
    stopVibrate()
    releaseScreen()
  }
})
