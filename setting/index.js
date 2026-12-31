import { gettext } from 'i18n'
import {
  API_MODES,
  SETTINGS_KEYS,
  parsePrefs,
  parseAuthConfig,
  isAuthConfigured,
  tryParseAuthJson
} from '../shared/protocol'

function maskSecret(val) {
  if (!val) return gettext('notSet')
  if (val.length <= 8) return '••••••••'
  return `${val.slice(0, 4)}••••${val.slice(-4)}`
}

const CARD_STYLE = {
  marginTop: '14px',
  padding: '14px 16px',
  border: '1px solid #e5e7eb',
  borderRadius: '12px',
  backgroundColor: '#ffffff'
}

function pillButton({ label, active, onClick }) {
  return Button({
    label,
    style: {
      flex: 1,
      margin: '0 4px',
      padding: '8px 10px',
      fontSize: '13px',
      borderRadius: '20px',
      background: active ? '#2e7d32' : '#f3f4f6',
      color: active ? '#ffffff' : '#1f2937'
    },
    onClick
  })
}

function secretField({ actionLabel, currentValue, onSave }) {
  return View(
    {
      style: {
        marginTop: '10px',
        padding: '10px 12px',
        borderRadius: '8px',
        backgroundColor: '#f9fafb',
        border: '1px solid #e5e7eb'
      }
    },
    [
      Text(
        {
          paragraph: true,
          style: { fontSize: '12px', color: '#6b7280', marginBottom: '6px' }
        },
        `${gettext('savedPrefix')} ${maskSecret(currentValue)}`
      ),
      View(
        {
          style: {
            fontSize: '13px',
            lineHeight: '34px',
            borderRadius: '8px',
            background: '#2e7d32',
            color: '#ffffff',
            textAlign: 'center',
            padding: '0 12px'
          }
        },
        [
          TextInput({
            label: actionLabel,
            value: currentValue,
            maxLength: 4096,
            onChange: (val) => onSave(String(val || '').trim())
          })
        ]
      )
    ]
  )
}

AppSettingsPage({
  build(props) {
    const storage = props.settingsStorage
    const get = (k) => storage.getItem(k)
    const set = (k, v) => storage.setItem(k, String(v))

    const auth = parseAuthConfig(get)
    const prefs = parsePrefs(get)
    const configured = isAuthConfigured(auth)

    let queueCount = 0
    try {
      const q = JSON.parse(get(SETTINGS_KEYS.SIDE_UPLOAD_QUEUE) || '[]')
      queueCount = Array.isArray(q) ? q.length : 0
    } catch (_) {}

    const saveWebToken = (fieldKey, rawVal) => {
      const parsedJson = tryParseAuthJson(rawVal)
      if (parsedJson) {
        if (parsedJson.accessToken) set(SETTINGS_KEYS.WEB_ACCESS_TOKEN, parsedJson.accessToken)
        if (parsedJson.refreshToken) set(SETTINGS_KEYS.WEB_REFRESH_TOKEN, parsedJson.refreshToken)
        if (parsedJson.expiresAt) set(SETTINGS_KEYS.WEB_EXPIRES_AT, parsedJson.expiresAt)
        return
      }
      set(fieldKey, rawVal)
    }

    return View(
      {
        style: {
          padding: '16px',
          backgroundColor: '#f3f4f6'
        }
      },
      [
        // Cabecera + estado de autenticación
        View({ style: { ...CARD_STYLE, marginTop: '0' } }, [
          Text(
            { bold: true, paragraph: true, style: { fontSize: '18px', color: '#111827' } },
            gettext('settingsTitle')
          ),
          Text(
            { paragraph: true, style: { fontSize: '12px', color: '#6b7280', marginTop: '2px' } },
            gettext('settingsSubtitle')
          ),
          View(
            {
              style: {
                marginTop: '10px',
                padding: '8px 12px',
                borderRadius: '8px',
                backgroundColor: configured ? '#ecfdf5' : '#fffbeb'
              }
            },
            [
              Text(
                {
                  bold: true,
                  style: {
                    fontSize: '13px',
                    color: configured ? '#065f46' : '#92400e'
                  }
                },
                configured ? gettext('statusConfigured') : gettext('statusMissing')
              )
            ]
          ),
          queueCount > 0 &&
            View(
              {
                style: {
                  marginTop: '10px',
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between'
                }
              },
              [
                Text(
                  { style: { fontSize: '13px', color: '#374151' } },
                  `${gettext('phoneQueueLabel')} ${queueCount}`
                ),
                Button({
                  label: gettext('clearQueueBtn'),
                  style: {
                    fontSize: '12px',
                    padding: '4px 10px',
                    borderRadius: '14px',
                    background: '#b71c1c',
                    color: '#ffffff'
                  },
                  onClick: () => set(SETTINGS_KEYS.SIDE_UPLOAD_QUEUE, '[]')
                })
              ]
            )
        ]),

        // Modo de conexión + credenciales Hevy
        View({ style: CARD_STYLE }, [
          Text(
            { bold: true, paragraph: true, style: { fontSize: '15px', color: '#111827' } },
            gettext('sectionMode')
          ),
          View(
            {
              style: {
                display: 'flex',
                flexDirection: 'row',
                marginTop: '10px'
              }
            },
            [
              pillButton({
                label: gettext('modeV1'),
                active: auth.mode === API_MODES.V1,
                onClick: () => set(SETTINGS_KEYS.API_MODE, API_MODES.V1)
              }),
              pillButton({
                label: gettext('modeWeb'),
                active: auth.mode === API_MODES.WEB,
                onClick: () => set(SETTINGS_KEYS.API_MODE, API_MODES.WEB)
              })
            ]
          ),
          Text(
            {
              paragraph: true,
              style: { fontSize: '12px', color: '#6b7280', marginTop: '10px' }
            },
            auth.mode === API_MODES.V1 ? gettext('modeV1Hint') : gettext('modeWebHint')
          ),

          auth.mode === API_MODES.V1
            ? secretField({
                actionLabel: gettext('apiKeyLabel'),
                currentValue: auth.apiKey,
                onSave: (val) => set(SETTINGS_KEYS.API_KEY, val)
              })
            : View({}, [
                secretField({
                  actionLabel: gettext('accessTokenLabel'),
                  currentValue: auth.accessToken,
                  onSave: (val) => saveWebToken(SETTINGS_KEYS.WEB_ACCESS_TOKEN, val)
                }),
                secretField({
                  actionLabel: gettext('refreshTokenLabel'),
                  currentValue: auth.refreshToken,
                  onSave: (val) => saveWebToken(SETTINGS_KEYS.WEB_REFRESH_TOKEN, val)
                })
              ]),

          configured &&
            View({ style: { marginTop: '12px' } }, [
              Button({
                label: gettext('clearAuthBtn'),
                style: {
                  fontSize: '12px',
                  padding: '6px 14px',
                  borderRadius: '16px',
                  background: '#fee2e2',
                  color: '#991b1b'
                },
                onClick: () => {
                  set(SETTINGS_KEYS.API_KEY, '')
                  set(SETTINGS_KEYS.WEB_ACCESS_TOKEN, '')
                  set(SETTINGS_KEYS.WEB_REFRESH_TOKEN, '')
                  set(SETTINGS_KEYS.WEB_EXPIRES_AT, '')
                }
              })
            ])
        ]),

        // Preferencias de entrenamiento (sincronizadas al reloj por BLE)
        View({ style: CARD_STYLE }, [
          Text(
            { bold: true, paragraph: true, style: { fontSize: '15px', color: '#111827' } },
            gettext('sectionPrefs')
          ),
          Text(
            {
              paragraph: true,
              style: { fontSize: '13px', color: '#374151', marginTop: '10px', marginBottom: '6px' }
            },
            gettext('weightStepLabel')
          ),
          View({ style: { display: 'flex', flexDirection: 'row' } }, [
            pillButton({
              label: '2.5 kg',
              active: prefs.weightStep === 2.5,
              onClick: () => set(SETTINGS_KEYS.WEIGHT_STEP, '2.5')
            }),
            pillButton({
              label: '1.25 kg',
              active: prefs.weightStep === 1.25,
              onClick: () => set(SETTINGS_KEYS.WEIGHT_STEP, '1.25')
            }),
            pillButton({
              label: '1 kg',
              active: prefs.weightStep === 1,
              onClick: () => set(SETTINGS_KEYS.WEIGHT_STEP, '1')
            })
          ]),

          Text(
            {
              paragraph: true,
              style: { fontSize: '13px', color: '#374151', marginTop: '14px', marginBottom: '6px' }
            },
            gettext('defaultRestLabel')
          ),
          View({ style: { display: 'flex', flexDirection: 'row' } }, [
            ...[60, 90, 120, 150].map((sec) =>
              pillButton({
                label: `${sec}s`,
                active: prefs.defaultRest === sec,
                onClick: () => set(SETTINGS_KEYS.DEFAULT_REST, String(sec))
              })
            )
          ])
        ]),

        // Aviso de privacidad explícito (requisito Zepp App Store §8.5)
        View({ style: { marginTop: '14px', padding: '4px 6px' } }, [
          Text(
            { paragraph: true, style: { fontSize: '11px', color: '#6b7280' } },
            gettext('privacyNotice')
          )
        ])
      ]
    )
  }
})
