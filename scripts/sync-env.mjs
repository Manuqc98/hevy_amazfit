#!/usr/bin/env node
/**
 * Sincroniza la configuración desde `.env` (con fallback a `.env.example`)
 * hacia `app.json` y `shared/config.js` antes de compilar o previsualizar con Zeus CLI.
 * Sin dependencias externas.
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ENV_EXAMPLE = path.join(ROOT, '.env.example')
const ENV_LOCAL = path.join(ROOT, '.env')
const APP_JSON = path.join(ROOT, 'app.json')
const CONFIG_JS = path.join(ROOT, 'shared', 'config.js')

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {}
  const out = {}
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/)
  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq === -1) continue
    const key = line.slice(0, eq).trim()
    let val = line.slice(eq + 1).trim()
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1)
    }
    out[key] = val
  }
  return out
}

const env = {
  ...parseEnvFile(ENV_EXAMPLE),
  ...parseEnvFile(ENV_LOCAL),
  ...process.env
}

const appId = Number(env.ZEPP_APP_ID) || 20000
const appName = env.ZEPP_APP_NAME || 'LiftSync for Hevy'
const appNameEs = env.ZEPP_APP_NAME_ES || 'LiftSync para Hevy'
const vendor = env.ZEPP_VENDOR || 'liftsync'
const defaultLanguage = env.ZEPP_DEFAULT_LANGUAGE || 'en-US'

const defaultApiMode = env.HEVY_DEFAULT_API_MODE === 'web' ? 'web' : 'v1'
const parsedStep = Number(env.HEVY_DEFAULT_WEIGHT_STEP)
const defaultWeightStep = [2.5, 1.25, 1, 0.5].includes(parsedStep) ? parsedStep : 2.5
const parsedRest = Number(env.HEVY_DEFAULT_REST_SECONDS)
const defaultRestSeconds =
  Number.isFinite(parsedRest) && parsedRest >= 0 && parsedRest <= 600
    ? Math.round(parsedRest)
    : 90

// 1. Actualiza app.json
const manifest = JSON.parse(fs.readFileSync(APP_JSON, 'utf8'))
manifest.app.appId = appId
manifest.app.appName = appName
manifest.app.vender = vendor
manifest.defaultLanguage = defaultLanguage
manifest.i18n = {
  ...manifest.i18n,
  'en-US': { ...(manifest.i18n && manifest.i18n['en-US']), appName },
  'es-ES': { ...(manifest.i18n && manifest.i18n['es-ES']), appName: appNameEs }
}
fs.writeFileSync(APP_JSON, JSON.stringify(manifest, null, 2) + '\n', 'utf8')

// 2. Genera shared/config.js
const configContent =
  `// Archivo generado automáticamente por scripts/sync-env.mjs desde .env / .env.example.\n` +
  `// No almacenes API keys ni tokens aquí; las credenciales se configuran en la app Zepp.\n\n` +
  `export const ENV_CONFIG = {\n` +
  `  appId: ${appId},\n` +
  `  defaultApiMode: ${JSON.stringify(defaultApiMode)},\n` +
  `  defaultWeightStep: ${defaultWeightStep},\n` +
  `  defaultRestSeconds: ${defaultRestSeconds}\n` +
  `}\n`

fs.writeFileSync(CONFIG_JS, configContent, 'utf8')
console.log(`[sync-env] Synced appId=${appId}, vendor=${vendor}, mode=${defaultApiMode}`)
