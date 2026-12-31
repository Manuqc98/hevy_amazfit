import { gettext } from 'i18n'
import { COLOR, PAGES, text, button, confirmButton, stepperRow } from '../../../shared/ui'
import { loadActive, saveActive, clearActive, loadPrefs } from '../../../shared/storage'
import {
  usesWeight,
  usesReps,
  usesDuration,
  currentExercise,
  currentSet,
  progress,
  adjust,
  completeSet,
  moveExercise,
  isFinished,
  summarize,
  fmtKg,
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

const REPS_STEP = 1
const REPS_LONG_STEP = 5
const SEC_STEP = 5
const SEC_LONG_STEP = 15

Page({
  state: {
    workout: null,
    isoTimer: null,
    isoRunning: false,
    isoStartedAt: 0,
    isoElapsedBase: 0,
    isoDone: false
  },

  stopIsoTimer() {
    if (this.state.isoTimer != null) {
      timer.stopTimer(this.state.isoTimer)
      this.state.isoTimer = null
    }
    this.state.isoRunning = false
  },

  currentIsoElapsed() {
    if (!this.state.isoRunning) return this.state.isoElapsedBase
    return this.state.isoElapsedBase + Math.max(0, nowSec() - this.state.isoStartedAt)
  },

  build() {
    const w = loadActive()
    if (!w) {
      hmApp.reloadPage({ url: PAGES.HOME })
      return
    }
    if (isFinished(w)) {
      hmApp.reloadPage({ url: PAGES.SUMMARY })
      return
    }
    this.state.workout = w
    keepScreenOn(90)

    const ex = currentExercise(w)
    const set = currentSet(w)
    const prog = progress(w)

    // --- Zona superior: progreso + badge CALENT. + nombre ejercicio ---
    const isWarmup = set.t === 'w'
    const headerStr =
      `${gettext('exerciseShort')} ${prog.exIndex}/${prog.exCount} · ` +
      `${gettext('setShort')} ${prog.setIndex}/${prog.setCount}` +
      (isWarmup ? ` · ${gettext('warmupBadge')}` : '')

    text({
      x: px(92),
      w: px(270),
      y: px(26),
      h: px(32),
      text: headerStr,
      color: isWarmup ? COLOR.WARMUP : COLOR.MUTED,
      text_size: px(21)
    })

    text({
      x: px(64),
      w: px(326),
      y: px(58),
      h: px(66),
      text: ex.name,
      text_size: px(26),
      text_style: hmUI.text_style.WRAP
    })

    // --- Zona central: controles adaptados a los 4 tipos de ejercicio ---
    const hasKg = usesWeight(ex.type)
    const hasReps = usesReps(ex.type)
    const hasDur = usesDuration(ex.type)
    const twoRows = hasKg && (hasReps || hasDur)

    if (hasKg) {
      const prefs = loadPrefs()
      const kgStep = prefs.weightStep || 2.5
      const kgLongStep = kgStep <= 1 ? 0.5 : 1
      const kgLabel = () => `${fmtKg(set.kg)} ${gettext('unitKg')}`
      const kgWidget = stepperRow({
        y: twoRows ? px(132) : px(170),
        h: twoRows ? px(68) : px(74),
        value: kgLabel(),
        onStep: (sign, isLong) => {
          adjust(w, 'kg', sign * (isLong ? kgLongStep : kgStep))
          saveActive(w)
          kgWidget.setProperty(hmUI.prop.TEXT, kgLabel())
        }
      })
    }

    if (hasReps) {
      const repsLabel = () => `${set.r} ${gettext('unitReps')}`
      const repsWidget = stepperRow({
        y: twoRows ? px(210) : px(170),
        h: twoRows ? px(68) : px(74),
        value: repsLabel(),
        onStep: (sign, isLong) => {
          adjust(w, 'r', sign * (isLong ? REPS_LONG_STEP : REPS_STEP))
          saveActive(w)
          repsWidget.setProperty(hmUI.prop.TEXT, repsLabel())
        }
      })
    }

    if (hasDur) {
      const durLabel = () => {
        if (this.state.isoDone) return `✓ ${fmtClock(set.s)}`
        const elapsed = this.currentIsoElapsed()
        const rem = Math.max(0, set.s - elapsed)
        if (this.state.isoRunning) return `⏸ ${fmtClock(rem)}`
        if (elapsed > 0) return `▶ ${fmtClock(rem)} (${elapsed}s)`
        return `▶ ${fmtClock(set.s)}`
      }

      let durWidget = null
      const toggleIso = () => {
        if (set.s <= 0) return
        vibrateTap()
        if (this.state.isoRunning) {
          this.state.isoElapsedBase = this.currentIsoElapsed()
          this.stopIsoTimer()
          durWidget.setProperty(hmUI.prop.TEXT, durLabel())
          return
        }
        if (this.state.isoDone) {
          this.state.isoDone = false
          this.state.isoElapsedBase = 0
        }
        this.state.isoStartedAt = nowSec()
        this.state.isoRunning = true
        keepScreenOn(Math.max(90, set.s - this.state.isoElapsedBase + 30))
        durWidget.setProperty(hmUI.prop.TEXT, durLabel())

        this.state.isoTimer = timer.createTimer(500, 500, () => {
          const elapsed = this.currentIsoElapsed()
          if (elapsed >= set.s) {
            this.stopIsoTimer()
            this.state.isoElapsedBase = set.s
            this.state.isoDone = true
            durWidget.setProperty(hmUI.prop.TEXT, durLabel())
            vibrateAlert(3)
            return
          }
          durWidget.setProperty(hmUI.prop.TEXT, durLabel())
        }, {})
      }

      durWidget = stepperRow({
        y: twoRows ? px(210) : px(170),
        h: twoRows ? px(68) : px(74),
        value: durLabel(),
        onValueClick: toggleIso,
        onStep: (sign, isLong) => {
          if (this.state.isoRunning) return
          adjust(w, 's', sign * (isLong ? SEC_LONG_STEP : SEC_STEP))
          this.state.isoElapsedBase = 0
          this.state.isoDone = false
          saveActive(w)
          durWidget.setProperty(hmUI.prop.TEXT, durLabel())
        }
      })
    }

    // --- Zona inferior: COMPLETAR SERIE + navegación entre ejercicios ---
    button({
      y: px(292),
      w: px(304),
      h: px(68),
      variant: 'primary',
      text: gettext('completeSet'),
      text_size: px(28),
      click_func: () => {
        const elapsed = hasDur ? this.currentIsoElapsed() : 0
        const stoppedEarly = hasDur && (this.state.isoRunning || (elapsed > 0 && !this.state.isoDone))
        this.stopIsoTimer()

        const { finished, rest } = completeSet(w, nowSec(), stoppedEarly ? elapsed : undefined)
        saveActive(w)
        vibrateTap()

        if (finished) {
          hmApp.reloadPage({ url: PAGES.SUMMARY })
        } else if (rest > 0) {
          hmApp.reloadPage({ url: PAGES.REST })
        } else {
          hmApp.reloadPage({ url: PAGES.WORKOUT })
        }
      }
    })

    const navY = px(368)
    const navH = px(48)
    const navW = px(78)

    button({
      x: px(102),
      y: navY,
      w: navW,
      h: navH,
      text: gettext('prevEx'),
      text_size: px(22),
      click_func: () => {
        this.stopIsoTimer()
        moveExercise(w, -1)
        saveActive(w)
        hmApp.reloadPage({ url: PAGES.WORKOUT })
      }
    })

    confirmButton({
      x: px(188),
      y: navY,
      w: navW,
      h: navH,
      variant: 'danger',
      text: gettext('finishShort'),
      confirmText: gettext('confirmFinish'),
      text_size: px(22),
      onConfirm: () => {
        this.stopIsoTimer()
        if (summarize(w, nowSec()).setsDone > 0) {
          hmApp.reloadPage({ url: PAGES.SUMMARY })
        } else {
          clearActive()
          hmApp.reloadPage({ url: PAGES.HOME })
        }
      }
    })

    button({
      x: px(274),
      y: navY,
      w: navW,
      h: navH,
      text: gettext('nextEx'),
      text_size: px(22),
      click_func: () => {
        this.stopIsoTimer()
        moveExercise(w, 1)
        saveActive(w)
        hmApp.reloadPage({ url: PAGES.WORKOUT })
      }
    })
  },

  onDestroy() {
    this.stopIsoTimer()
    stopVibrate()
    releaseScreen()
  }
})
