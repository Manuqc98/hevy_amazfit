import { gettext } from 'i18n'
import { COLOR, PAGES, text, button, confirmButton, hevyColumnStepper } from '../../../shared/ui'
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
  releaseScreen,
  watchHeartRate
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
    isoDone: false,
    stopHeart: null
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
    const isWarmup = set.t === 'w'

    // --- Zona superior estilo Hevy Watch: Nombre ejercicio + Set X/Y + Pulso en vivo ---
    text({
      x: px(74),
      w: px(306),
      y: px(28),
      h: px(42),
      text: ex.name,
      text_size: px(28)
    })

    const setBadge = isWarmup
      ? `W · ${prog.setIndex}/${prog.setCount}`
      : `${gettext('setShort')} ${prog.setIndex}/${prog.setCount}`

    text({
      x: px(86),
      w: px(160),
      y: px(72),
      h: px(28),
      text: setBadge,
      color: isWarmup ? COLOR.WARMUP : COLOR.MUTED,
      text_size: px(22),
      align_h: hmUI.align.RIGHT
    })

    const hrWidget = text({
      x: px(254),
      w: px(114),
      y: px(72),
      h: px(28),
      text: '♥ --',
      color: COLOR.HEART,
      text_size: px(22),
      align_h: hmUI.align.LEFT
    })
    this.state.stopHeart = watchHeartRate((bpm) => {
      hrWidget.setProperty(hmUI.prop.TEXT, `♥ ${bpm}`)
    })

    // --- Zona central: tarjetas lado a lado estilo Hevy (Kg | Reps / Seg) ---
    const hasKg = usesWeight(ex.type)
    const hasReps = usesReps(ex.type)
    const hasDur = usesDuration(ex.type)
    const twoCols = hasKg && (hasReps || hasDur)

    const colY = px(106)
    const colW = twoCols ? px(172) : px(224)
    const leftX = twoCols ? px(46) : px(115)
    const rightX = twoCols ? px(236) : px(115)

    if (hasKg) {
      const prefs = loadPrefs()
      const kgStep = prefs.weightStep || 2.5
      const kgLongStep = kgStep <= 1 ? 0.5 : 1
      const kgWidget = hevyColumnStepper({
        x: leftX,
        y: colY,
        w: colW,
        label: gettext('unitKg').toUpperCase(),
        value: fmtKg(set.kg),
        onStep: (sign, isLong) => {
          adjust(w, 'kg', sign * (isLong ? kgLongStep : kgStep))
          saveActive(w)
          kgWidget.setLabel(fmtKg(set.kg))
        }
      })
    }

    if (hasReps) {
      const repsWidget = hevyColumnStepper({
        x: rightX,
        y: colY,
        w: colW,
        label: gettext('unitReps').toUpperCase(),
        value: String(set.r),
        onStep: (sign, isLong) => {
          adjust(w, 'r', sign * (isLong ? REPS_LONG_STEP : REPS_STEP))
          saveActive(w)
          repsWidget.setLabel(String(set.r))
        }
      })
    }

    if (hasDur) {
      const durLabel = () => {
        if (this.state.isoDone) return `✓ ${fmtClock(set.s)}`
        const elapsed = this.currentIsoElapsed()
        const rem = Math.max(0, set.s - elapsed)
        if (this.state.isoRunning) return `⏸ ${fmtClock(rem)}`
        if (elapsed > 0) return `▶ ${fmtClock(rem)}`
        return `▶ ${fmtClock(set.s)}`
      }

      let durWidget = null
      const toggleIso = () => {
        if (set.s <= 0) return
        vibrateTap()
        if (this.state.isoRunning) {
          this.state.isoElapsedBase = this.currentIsoElapsed()
          this.stopIsoTimer()
          durWidget.setLabel(durLabel())
          return
        }
        if (this.state.isoDone) {
          this.state.isoDone = false
          this.state.isoElapsedBase = 0
        }
        this.state.isoStartedAt = nowSec()
        this.state.isoRunning = true
        keepScreenOn(Math.max(90, set.s - this.state.isoElapsedBase + 30))
        durWidget.setLabel(durLabel())

        this.state.isoTimer = timer.createTimer(500, 500, () => {
          const elapsed = this.currentIsoElapsed()
          if (elapsed >= set.s) {
            this.stopIsoTimer()
            this.state.isoElapsedBase = set.s
            this.state.isoDone = true
            durWidget.setLabel(durLabel())
            vibrateAlert(3)
            return
          }
          durWidget.setLabel(durLabel())
        }, {})
      }

      durWidget = hevyColumnStepper({
        x: rightX,
        y: colY,
        w: colW,
        label: 'TIME',
        value: durLabel(),
        onValueClick: toggleIso,
        onStep: (sign, isLong) => {
          if (this.state.isoRunning) return
          adjust(w, 's', sign * (isLong ? SEC_LONG_STEP : SEC_STEP))
          this.state.isoElapsedBase = 0
          this.state.isoDone = false
          saveActive(w)
          durWidget.setLabel(durLabel())
        }
      })
    }

    // Progreso de ejercicio discreto sobre la barra de acciones
    text({
      y: px(284),
      h: px(26),
      text: `${gettext('exerciseShort')} ${prog.exIndex}/${prog.exCount}`,
      color: COLOR.MUTED,
      text_size: px(20)
    })

    // --- Barra inferior icónica Hevy: [ < ]  [  ✓  ]  [ > ] ---
    const barY = px(316)
    const barH = px(70)

    button({
      x: px(84),
      y: barY,
      w: px(70),
      h: barH,
      text: '‹',
      text_size: px(42),
      click_func: () => {
        this.stopIsoTimer()
        moveExercise(w, -1)
        saveActive(w)
        hmApp.reloadPage({ url: PAGES.WORKOUT })
      }
    })

    button({
      x: px(164),
      y: barY,
      w: px(126),
      h: barH,
      variant: 'primary',
      text: '✓',
      text_size: px(40),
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

    button({
      x: px(300),
      y: barY,
      w: px(70),
      h: barH,
      text: '›',
      text_size: px(42),
      click_func: () => {
        this.stopIsoTimer()
        moveExercise(w, 1)
        saveActive(w)
        hmApp.reloadPage({ url: PAGES.WORKOUT })
      }
    })

    // Botón discreto para finalizar antes de completar todas las series
    confirmButton({
      y: px(394),
      w: px(136),
      h: px(40),
      variant: 'danger',
      text: gettext('finishShort'),
      confirmText: gettext('confirmFinish'),
      text_size: px(20),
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
  },

  onDestroy() {
    this.stopIsoTimer()
    if (this.state.stopHeart) {
      this.state.stopHeart()
      this.state.stopHeart = null
    }
    stopVibrate()
    releaseScreen()
  }
})
