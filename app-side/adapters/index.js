// Exporta el adaptador oficial de Hevy API v1 (`https://api.hevyapp.com/v1`).

import { hevyV1Adapter } from './hevy-v1.js'

export function getAdapter() {
  return hevyV1Adapter
}
