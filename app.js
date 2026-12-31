import './shared/ble/device-polyfill'
import { MessageBuilder } from './shared/ble/message'
import { APP_ID, BLE_METHODS } from './shared/protocol'
import { savePrefs } from './shared/storage'

App({
  globalData: {
    messageBuilder: null
  },

  onCreate() {
    const appId =
      typeof hmApp !== 'undefined' && typeof hmApp.packageInfo === 'function'
        ? hmApp.packageInfo().appId
        : APP_ID

    const mb = new MessageBuilder({ appId })
    this.globalData.messageBuilder = mb
    mb.connect()

    // Escucha actualizaciones de preferencias enviadas desde Settings en la app Zepp.
    mb.on('call', ({ payload }) => {
      try {
        const msg = mb.buf2Json(payload)
        if (msg && msg.method === BLE_METHODS.PREFS_UPDATED && msg.prefs) {
          savePrefs(msg.prefs)
        }
      } catch (e) {
        console.log(`[hevy_amazfit] onCall parse error: ${e}`)
      }
    })
  },

  onDestroy() {
    if (this.globalData.messageBuilder) {
      this.globalData.messageBuilder.disConnect()
      this.globalData.messageBuilder = null
    }
  }
})
