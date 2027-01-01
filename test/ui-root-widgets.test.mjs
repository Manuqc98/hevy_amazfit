// En Zepp OS 1.0 un BUTTON creado dentro de un GROUP reinicia el reloj al pulsarlo.
// El commit 86b67c3 metió todos los botones en un GROUP. Este test lo impide.

import { test } from 'node:test'
import assert from 'node:assert/strict'

test('los botones se crean en la página y la página nueva entra deslizándose', async () => {
  const rootTypes = []
  const groupTypes = []
  const deleted = []
  const moves = []
  let tick = null
  let timerId = 1
  const button = 2
  globalThis.px = (n) => n
  globalThis.timer = {
    createTimer(_delay, _repeat, cb) {
      tick = cb
      return timerId++
    },
    stopTimer() {
      tick = null
    }
  }
  globalThis.hmSetting = { getDeviceInfo: () => ({ width: 454, height: 454 }) }
  globalThis.hmUI = {
    widget: { GROUP: 1, BUTTON: button, TEXT: 3, FILL_RECT: 4, STROKE_RECT: 5, CIRCLE: 6 },
    align: { CENTER_H: 0, CENTER_V: 0, LEFT: 1 },
    text_style: { ELLIPSIS: 0 },
    prop: { MORE: 1, TEXT: 2, X: 3, Y: 4, W: 5, VISIBLE: 6 },
    createWidget(type) {
      rootTypes.push(type)
      const widget = {
        setProperty(prop, value) {
          moves.push([widget, prop, value])
        },
        createWidget(childType) {
          groupTypes.push(childType)
          return { setProperty() {} }
        }
      }
      return widget
    },
    deleteWidget(widget) {
      deleted.push(widget)
    }
  }

  const { mountGroupView, button: makeButton } = await import('../shared/ui.js')
  const first = mountGroupView({
    render() {
      makeButton({ y: 40, text: 'Serie', click_func() {} })
    }
  })
  const restX = Math.round((454 - 300) / 2)
  moves.length = 0

  mountGroupView({
    oldGroup: first,
    direction: 'left',
    render() {
      makeButton({ y: 80, text: 'Sesión', click_func() {} })
    }
  })

  assert.equal(groupTypes.includes(button), false, 'BUTTON dentro de GROUP: el toque reinicia el reloj')
  assert.equal(rootTypes.includes(button), true)
  assert.equal(rootTypes.includes(1), false)
  const openedAt = moves.find((row) => row[1] === 3)
  assert.ok(openedAt, 'la página nueva no entra desde la derecha')
  assert.equal(openedAt[2], restX + 454)

  let guard = 0
  while (tick && guard < 20) {
    const step = tick
    step()
    guard += 1
  }
  assert.equal(tick, null)
  const landed = moves.filter((row) => row[0] === openedAt[0] && row[1] === 3).pop()
  assert.equal(landed[2], restX)
  assert.ok(deleted.length >= 1)
})
