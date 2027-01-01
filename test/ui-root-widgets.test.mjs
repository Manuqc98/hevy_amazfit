// En Zepp OS 1.0 un BUTTON creado dentro de un GROUP reinicia el reloj al pulsarlo.
// El commit 86b67c3 metió todos los botones en un GROUP. Este test lo impide.

import { test } from 'node:test'
import assert from 'node:assert/strict'

test('los botones se crean en la página, no dentro de un GROUP', async () => {
  const rootTypes = []
  const groupTypes = []
  const button = 2
  globalThis.px = (n) => n
  globalThis.timer = { createTimer: () => 1, stopTimer: () => {} }
  globalThis.hmSetting = { getDeviceInfo: () => ({ width: 454, height: 454 }) }
  globalThis.hmUI = {
    widget: { GROUP: 1, BUTTON: button, TEXT: 3, FILL_RECT: 4, STROKE_RECT: 5, CIRCLE: 6 },
    align: { CENTER_H: 0, CENTER_V: 0, LEFT: 1 },
    text_style: { ELLIPSIS: 0 },
    prop: { MORE: 1, TEXT: 2, X: 3, Y: 4, W: 5, VISIBLE: 6 },
    createWidget(type) {
      rootTypes.push(type)
      return {
        setProperty() {},
        createWidget(childType) {
          groupTypes.push(childType)
          return { setProperty() {} }
        }
      }
    },
    deleteWidget() {}
  }

  const { mountGroupView, button: makeButton } = await import('../shared/ui.js')
  mountGroupView({
    direction: 'left',
    height: 900,
    render() {
      makeButton({ y: 40, text: 'Sincronizar Hevy', click_func() {} })
    }
  })

  assert.equal(groupTypes.includes(button), false, 'BUTTON dentro de GROUP: el toque reinicia el reloj')
  assert.equal(rootTypes.includes(button), true)
})
