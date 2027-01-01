import { gettext } from 'i18n'
import {
  COLOR,
  PAGES,
  DEVICE_HEIGHT,
  createInHost,
  mountGroupView,
  destroyGroup,
  cancelTransition,
  pageDots,
  text,
  button,
  confirmButton,
  hevyColumnStepper
} from '../../../shared/ui'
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
  jumpToExercise,
  addSet,
  cycleSetType,
  addRest,
  clearRest,
  describeSet,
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

const ARC_BASE = {
  center_x: px(227),
  center_y: px(227),
  radius: px(214),
  start_angle: 0,
  end_angle: 360,
  line_width: px(12)
}

function getSetIndicator(setType, prog) {
  if (setType === 'w') return { label: `W · ${prog.setIndex}/${prog.setCount}`, color: COLOR.WARMUP }
  if (setType === 'd') return { label: `D · ${prog.setIndex}/${prog.setCount}`, color: COLOR.DROPSET }
  if (setType === 'f') return { label: `F · ${prog.setIndex}/${prog.setCount}`, color: COLOR.FAILURE }
  return { label: `${gettext('setShort')} ${prog.setIndex}/${prog.setCount}`, color: COLOR.MUTED }
}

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

// Pantalla de entreno reutilizable. En el listado se monta en la misma página
// para poder deslizar al abrir una rutina. La página workout sigue usándola
// cuando se llega por reloadPage (reanudar desde el resumen).
export function initialWorkoutState() {
  return {
    workout: null,
    view: 'set',
    group: null,
    activeTimer: null,
    isoRunning: false,
    isoStartedAt: 0,
    isoElapsedBase: 0,
    isoDone: false,
    restLeaving: false,
    navigatingOut: false,
    saveTimer: null,
    embedded: false,
    gesturesOn: false
  }
}

export const workoutMethods = {

  cancelScheduledSave() {
    if (this.state.saveTimer != null) {
      timer.stopTimer(this.state.saveTimer)
      this.state.saveTimer = null
    }
  },

  // Escribe ya el entreno y cancela un +/- que aún no haya llegado a flash.
  persistActiveNow() {
    this.cancelScheduledSave()
    if (this.state.workout) saveActive(this.state.workout)
  },

  // Solo vuelca si hay un +/- pendiente. Evita una segunda escritura cuando
  // completeSet acaba de guardar.
  flushPendingActive() {
    if (this.state.saveTimer == null) return
    this.persistActiveNow()
  },

  scheduleActiveSave() {
    this.cancelScheduledSave()
    this.state.saveTimer = timer.createTimer(400, 400, () => {
      this.persistActiveNow()
    }, {})
  },

  stopSubTimers() {
    if (this.state.activeTimer != null) {
      timer.stopTimer(this.state.activeTimer)
      this.state.activeTimer = null
    }
    this.state.isoRunning = false
    this.state.isoElapsedBase = 0
    this.state.isoDone = false
    this.state.restLeaving = false
  },

  currentIsoElapsed() {
    if (!this.state.isoRunning) return this.state.isoElapsedBase
    return this.state.isoElapsedBase + Math.max(0, nowSec() - this.state.isoStartedAt)
  },

  goToSummary() {
    this.state.navigatingOut = true
    this.flushPendingActive()
    this.stopSubTimers()
    hmApp.reloadPage({ url: PAGES.SUMMARY })
  },

  goToHome() {
    this.flushPendingActive()
    this.stopSubTimers()
    if (this.state.embedded && typeof this.renderHome === 'function') {
      this.unregisterWorkoutGestures()
      this.state.embedded = false
      this.state.workout = null
      this.state.view = 'home'
      this.state.navigatingOut = false
      releaseScreen()
      this.renderHome('right')
      return
    }
    this.state.navigatingOut = true
    hmApp.reloadPage({ url: PAGES.HOME })
  },

  switchView(nextView, dir = null) {
    this.flushPendingActive()
    this.stopSubTimers()
    this.state.view = nextView

    const w = this.state.workout
    if (!w) return this.goToHome()
    if (isFinished(w) && nextView !== 'session') return this.goToSummary()

    const estHeight =
      nextView === 'session'
        ? Math.max(DEVICE_HEIGHT, px(540) + w.exercises.length * px(76))
        : DEVICE_HEIGHT

    this.state.group = mountGroupView({
      oldGroup: this.state.group,
      direction: dir,
      height: estHeight,
      render: () => {
        if (nextView === 'rest') {
          this.renderRestView(w)
        } else if (nextView === 'session') {
          this.renderSessionView(w)
        } else {
          this.renderSetView(w)
        }
      }
    })
  },

  unregisterWorkoutGestures() {
    if (!this.state.gesturesOn) return
    this.state.gesturesOn = false
    if (typeof hmApp !== 'undefined' && typeof hmApp.unregisterGestureEvent === 'function') {
      hmApp.unregisterGestureEvent()
    }
  },

  registerWorkoutGestures() {
    this.unregisterWorkoutGestures()
    if (typeof hmApp === 'undefined' || typeof hmApp.registerGestureEvent !== 'function') return
    this.state.gesturesOn = true
    // Izquierda: panel de sesión. Derecha en sesión: vuelve a la serie.
    // Derecha en la serie o el descanso: vuelve al listado.
    hmApp.registerGestureEvent((event) => {
      if (event === hmApp.gesture.LEFT && this.state.view === 'set') {
        vibrateTap()
        this.switchView('session', 'left')
        return true
      }
      if (event === hmApp.gesture.RIGHT && this.state.view === 'session') {
        vibrateTap()
        this.switchView('set', 'right')
        return true
      }
      if (
        event === hmApp.gesture.RIGHT &&
        (this.state.view === 'set' || this.state.view === 'rest')
      ) {
        vibrateTap()
        this.goToHome()
        return true
      }
      return false
    })
  },

  // direction 'left' desliza el listado hacia la serie. null pinta al instante
  // (página workout abierta con reloadPage).
  openWorkout(direction) {
    const w = loadActive()
    if (!w) {
      if (typeof this.renderHome === 'function') {
        this.renderHome()
        return
      }
      hmApp.reloadPage({ url: PAGES.HOME })
      return
    }
    if (isFinished(w)) {
      this.state.navigatingOut = true
      hmApp.reloadPage({ url: PAGES.SUMMARY })
      return
    }
    this.state.embedded = typeof this.renderHome === 'function'
    this.state.navigatingOut = false
    this.state.workout = w
    keepScreenOn(120)
    this.registerWorkoutGestures()
    const startView = w.restEndsAt > nowSec() ? 'rest' : 'set'
    this.switchView(startView, direction || null)
  },

  destroyWorkoutScreen() {
    this.flushPendingActive()
    this.stopSubTimers()
    cancelTransition()
    destroyGroup(this.state.group)
    this.state.group = null
    this.unregisterWorkoutGestures()
    stopVibrate()
    if (!this.state.navigatingOut) releaseScreen()
  },

  // ============================================================================
  // VISTA 1: LOGGER ACTIVO ESTILO HEVY WATCH (`● ○`)
  // ============================================================================
  renderSetView(w) {
    keepScreenOn(120)
    const ex = currentExercise(w)
    const set = currentSet(w)
    const prog = progress(w)
    const indicator = getSetIndicator(set.t, prog)

    pageDots(0)

    const titleWidget = text({
      x: px(74),
      w: px(306),
      y: px(28),
      h: px(40),
      text: ex.name,
      text_size: px(28)
    })
    titleWidget.addEventListener(hmUI.event.CLICK_UP, () => {
      vibrateTap()
      this.switchView('session', 'left')
    })

    text({
      x: px(54),
      w: px(346),
      y: px(70),
      h: px(28),
      text: indicator.label,
      color: indicator.color,
      text_size: px(22)
    })

    const hasKg = usesWeight(ex.type)
    const hasReps = usesReps(ex.type)
    const hasDur = usesDuration(ex.type)
    const twoCols = hasKg && (hasReps || hasDur)

    const colY = px(104)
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
          this.scheduleActiveSave()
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
          this.scheduleActiveSave()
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
          if (this.state.activeTimer != null) {
            timer.stopTimer(this.state.activeTimer)
            this.state.activeTimer = null
          }
          this.state.isoRunning = false
          durWidget.setLabel(durLabel())
          return
        }
        if (this.state.isoDone) {
          this.state.isoDone = false
          this.state.isoElapsedBase = 0
        }
        this.state.isoStartedAt = nowSec()
        this.state.isoRunning = true
        keepScreenOn(Math.max(120, set.s - this.state.isoElapsedBase + 30))
        durWidget.setLabel(durLabel())

        this.state.activeTimer = timer.createTimer(500, 500, () => {
          const elapsed = this.currentIsoElapsed()
          if (elapsed >= set.s) {
            if (this.state.activeTimer != null) {
              timer.stopTimer(this.state.activeTimer)
              this.state.activeTimer = null
            }
            this.state.isoRunning = false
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
          this.scheduleActiveSave()
          durWidget.setLabel(durLabel())
        }
      })
    }

    const subLine = set.p
      ? `${gettext('prevPrefix')} ${set.p}`
      : `${gettext('exerciseShort')} ${prog.exIndex}/${prog.exCount}`
    text({
      x: px(54),
      w: px(346),
      y: px(298),
      h: px(28),
      text: subLine,
      color: COLOR.MUTED,
      text_size: px(22)
    })

    const barY = px(334)
    const barH = px(76)

    button({
      x: px(78),
      y: barY,
      w: px(76),
      h: barH,
      text: '‹',
      text_size: px(44),
      click_func: () => {
        vibrateTap()
        moveExercise(w, -1)
        this.persistActiveNow()
        this.switchView('set', 'right')
      }
    })

    button({
      x: px(164),
      y: barY,
      w: px(126),
      h: barH,
      variant: 'primary',
      text: '✓',
      text_size: px(42),
      click_func: () => {
        const elapsed = hasDur ? this.currentIsoElapsed() : 0
        const stoppedEarly = hasDur && (this.state.isoRunning || (elapsed > 0 && !this.state.isoDone))
        const { finished, rest } = completeSet(w, nowSec(), stoppedEarly ? elapsed : undefined)
        this.persistActiveNow()
        vibrateTap()

        if (finished) {
          this.goToSummary()
        } else if (rest > 0) {
          this.switchView('rest', 'left')
        } else {
          this.switchView('set', 'left')
        }
      }
    })

    button({
      x: px(300),
      y: barY,
      w: px(76),
      h: barH,
      text: '›',
      text_size: px(44),
      click_func: () => {
        vibrateTap()
        moveExercise(w, 1)
        this.persistActiveNow()
        this.switchView('set', 'left')
      }
    })
  },

  // ============================================================================
  // VISTA 2: TEMPORIZADOR DE DESCANSO CON ANILLO HEVY BLUE (SIN RECARGA)
  // ============================================================================
  renderRestView(w) {
    const calcRemaining = () => Math.max(0, w.restEndsAt - nowSec())
    const calcLevel = (rem) => {
      const total = Math.max(1, w.restTotal || rem)
      return Math.max(0, Math.min(100, Math.round((rem / total) * 100)))
    }

    const initialRem = calcRemaining()
    if (initialRem <= 0) {
      clearRest(w)
      this.persistActiveNow()
      return this.switchView('set')
    }

    keepScreenOn(Math.max(120, initialRem + 20))

    createInHost(hmUI.widget.ARC_PROGRESS, {
      ...ARC_BASE,
      color: COLOR.TRACK,
      level: 100
    })
    const progressArc = createInHost(hmUI.widget.ARC_PROGRESS, {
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

    const leaveRest = () => {
      if (this.state.restLeaving) return
      this.state.restLeaving = true
      clearRest(w)
      this.persistActiveNow()
      this.switchView('set', 'right')
    }

    const adjustRest = (delta) => {
      if (this.state.restLeaving) return
      vibrateTap()
      addRest(w, delta, nowSec())
      this.persistActiveNow()
      const rem = refreshDisplay()
      if (rem <= 0) {
        leaveRest()
      } else {
        keepScreenOn(Math.max(120, rem + 20))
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
        leaveRest()
      }
    })

    this.state.activeTimer = timer.createTimer(500, 500, () => {
      const rem = refreshDisplay()
      if (rem <= 0) {
        if (this.state.activeTimer != null) {
          timer.stopTimer(this.state.activeTimer)
          this.state.activeTimer = null
        }
        clearRest(w)
        this.persistActiveNow()
        vibrateAlert(3, () => leaveRest(), 'rest')
      }
    }, {})
  },

  // ============================================================================
  // VISTA 3: PANEL DE SESIÓN ESTILO HEVY WATCH (`○ ●`)
  // ============================================================================
  renderSessionView(w) {
    keepScreenOn(120)
    pageDots(1)

    let y = px(32)
    const totalSets = w.exercises.reduce((acc, e) => acc + e.sets.length, 0)
    const doneSets = summarize(w, nowSec()).setsDone

    createInHost(hmUI.widget.FILL_RECT, {
      x: px(54),
      y,
      w: px(346),
      h: px(108),
      radius: px(18),
      color: COLOR.SURFACE
    })
    createInHost(hmUI.widget.STROKE_RECT, {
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

    text({
      x: px(74),
      w: px(306),
      y: y + px(66),
      h: px(30),
      text: `${doneSets}/${totalSets} ${gettext('statSets')}`,
      color: COLOR.MUTED,
      text_size: px(22)
    })

    this.state.activeTimer = timer.createTimer(1000, 1000, () => {
      clockText.setProperty(hmUI.prop.TEXT, fmtElapsed(nowSec() - w.startTime))
    }, {})

    y += px(120)

    button({
      y,
      w: px(316),
      h: px(58),
      text: gettext('backToSet'),
      text_size: px(24),
      click_func: () => {
        vibrateTap()
        this.switchView('set', 'right')
      }
    })
    y += px(68)

    button({
      y,
      w: px(316),
      h: px(60),
      variant: 'primary',
      text: gettext('addSet'),
      text_size: px(25),
      click_func: () => {
        addSet(w)
        this.persistActiveNow()
        vibrateTap()
        this.switchView('set', 'right')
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
        this.persistActiveNow()
        vibrateTap()
        typeBtn.setLabel(typeLabel())
      }
    })
    y += px(68)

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
          this.goToSummary()
        } else {
          clearActive()
          this.goToHome()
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
        this.goToHome()
      }
    })
    y += px(68)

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
          this.persistActiveNow()
          vibrateTap()
          this.switchView('set', 'right')
        }
      })
      y += px(74)
    })

    text({ y, h: px(60), text: '' })
  },

}
