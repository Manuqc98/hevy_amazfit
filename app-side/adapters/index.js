// Registro de adaptadores de Hevy para el App Side Service.
// Conecta el adaptador oficial v1 (por defecto / Zepp App Store) y el adaptador Web API personal.

import { API_MODES } from '../../shared/protocol.js'
import { hevyV1Adapter } from './hevy-v1.js'
import { hevyWebAdapter } from './hevy-web.js'

const adapters = {
  [API_MODES.V1]: hevyV1Adapter,
  [API_MODES.WEB]: hevyWebAdapter
}

export function getAdapter(mode) {
  return adapters[mode] || adapters[API_MODES.V1]
}
