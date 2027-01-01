# 🏋️ LiftSync for Hevy (`hevy_amazfit`)

Aplicación nativa de **Zepp OS** (API Level `1.0+`) para **toda la gama de relojes Amazfit** (más de **45 modelos** redondos y cuadrados: GTR 3 / 3 Pro / 4 / Mini, GTS 3 / 4 / 4 Mini, Balance / 2 / 3 / Ultra, T-Rex 2 / 3 / Ultra, Cheetah, Active / 2 / 3 / Edge, Bip 5 / 6 / Max, Falcon) conectada con **Hevy**. Permite descargar tus rutinas al reloj, entrenar **100% offline** sin sacar el móvil en el gimnasio, cronometrar series isométricas y descansos con vibración háptica, y subir el entrenamiento completado a tu cuenta de Hevy al terminar.

> **Aviso:** *LiftSync for Hevy* es un proyecto independiente y no oficial. No está afiliado ni respaldado por Hevy.

---

## ✨ Características

- **Compatible con toda la gama Amazfit (Zepp OS 1.0–5.0):** compilada sobre API Level `1.0` con escalado proporcional automático (`common` target, 101 variantes de hardware redondas y cuadradas).
- **100% Offline-First:** cada serie completada se guarda al instante en el sistema de archivos del reloj (`hmFS`). Si la app se cierra o pierdes conexión Bluetooth, puedes reanudar exactamente donde lo dejaste.
- **Estética Hevy Watch + pulso en vivo:** interfaz AMOLED oscura en Azul Hevy (`#1780EA`), tarjetas `KG` | `REPS` lado a lado, barra inferior `< [ ✓ ] >` y frecuencia cardíaca en vivo del sensor óptico del reloj.
- **Ordenación inteligente por día de la semana:** si el título de tus rutinas incluye el día (ej. *Lunes*, *Miércoles*, *Monday*...), coloca automáticamente primero el entreno de hoy o el próximo en el calendario.
- **Soporte completo de tipos de serie:**
  - `weight_reps` (peso `±2.5 / ±1.25 / ±1 kg` y repeticiones `±1` / pulsación larga `±5`)
  - `reps_only` (peso corporal: dominadas, fondos, V-ups…)
  - `duration` (cardio / planchas con cronómetro pulsable)
  - `weight_duration` (ejercicios isométricos con carga + cuenta atrás con 3 vibraciones al terminar)
- **Temporizador de descanso inteligente:** anillo circular de progreso, cuenta atrás exacta por reloj del sistema, botones `-15s` / `+15s` / `Saltar`, vista previa de la siguiente serie y patrón de **3 vibraciones intensas** al llegar a `00:00`.
- **Cola de subida en 2 niveles:** si terminas sin cobertura en el gimnasio, el móvil guarda el entrenamiento en cola; si dejas el móvil en la taquilla (sin BLE), el reloj lo conserva en `pending_uploads.json` y muestra **Reintentar subida** en la pantalla principal.
- **API Oficial de Hevy v1 (`api-key`):** integración directa contra `https://api.hevyapp.com/v1` (requiere Hevy Pro), sin caducidad de tokens y 100% compatible con la **Zepp App Store**.
- **Privacidad por diseño:** ninguna API Key se compila en el paquete `.zab`. Cada usuario introduce la suya en los **Ajustes de la app Zepp**, guardada exclusivamente en su teléfono (`settingsStorage`) y enviada directamente a `api.hevyapp.com`.
- **Internacionalización:** Inglés (`en-US`) y Español (`es-ES`).

---

## 📋 Requisitos previos

- **Node.js** `v20+` (recomendado `v22+`) y `npm`
- **Zeus CLI** de Zepp OS:
  ```bash
  npm install -g @zeppos/zeus-cli
  ```
- **Para probar en reloj físico:**
  - Un reloj **Amazfit con Zepp OS** emparejado con la **app Zepp** (Android o iOS).
  - Cuenta gratuita en [Zepp Open Platform](https://console.zepp.com/).
  - **Modo Desarrollador** activado en la app Zepp (*Perfil → Ajustes → Acerca de → pulsar 7 veces en el icono de Zepp*).
- **Opcional (para probar en ordenador):** [Zepp OS Simulator](https://docs.zepp.com/docs/guides/tools/simulator/download/).

---

## 🚀 Instalación y puesta en marcha paso a paso

### 1. Clonar el repositorio e instalar dependencias

```bash
git clone https://github.com/Manuqc98/hevy_amazfit.git
cd hevy_amazfit
npm install
```

### 2. Configurar variables de entorno (`.env`)

Copia la plantilla `.env.example` a `.env` y ajústala si lo necesitas:

```bash
cp .env.example .env
```

Variables disponibles en `.env`:

| Variable | Por defecto | Descripción |
| :--- | :--- | :--- |
| `ZEPP_APP_ID` | `20000` | ID de app Zepp OS. Usa `20000` para pruebas locales; para publicar en la tienda usa el ID asignado en `console.zepp.com`. |
| `ZEPP_APP_NAME` | `LiftSync for Hevy` | Nombre visible en inglés. |
| `ZEPP_APP_NAME_ES` | `LiftSync para Hevy` | Nombre visible en español. |
| `ZEPP_VENDOR` | `liftsync` | Identificador del desarrollador en `app.json`. |
| `ZEPP_DEFAULT_LANGUAGE` | `en-US` | Idioma por defecto (`en-US` o `es-ES`). |
| `HEVY_DEFAULT_WEIGHT_STEP` | `2.5` | Incremento de peso por defecto (`2.5`, `1.25`, `1` o `0.5`). |
| `HEVY_DEFAULT_REST_SECONDS` | `90` | Descanso por defecto en segundos (`0–600`). |

> Los scripts `npm run build`, `npm run dev` y `npm run preview` ejecutan automáticamente `scripts/sync-env.mjs` para aplicar tu `.env` sobre `app.json` y `shared/config.js`. Nunca subas tu `.env` a Git.

### 3. Ejecutar tests unitarios

```bash
npm test
```

### 4. Instalar en tu Amazfit GTR 3 (Modo Desarrollador por QR)

1. Inicia sesión con tu cuenta de Zepp Developer:
   ```bash
   zeus login
   ```
2. Genera el código QR de instalación:
   ```bash
   npm run preview
   ```
3. En tu móvil, abre la **app Zepp → Dispositivo (Amazfit GTR 3) → General → Modo de desarrollador → Mini Program → Escanear** y escanea el QR de la terminal. La app se instalará directamente en tu GTR 3.

### 5. Probar en el Zepp OS Simulator (sin reloj)

1. Abre el **Zepp OS Simulator** y selecciona el dispositivo **Amazfit GTR 3**.
2. En la terminal ejecuta:
   ```bash
   npm run dev
   ```

### 6. Compilar el paquete `.zab` para distribución

```bash
npm run build
```

El paquete compilado se genera en `dist/*.zab`.

---

## ⚙️ Conectar tu cuenta de Hevy

Una vez instalada la app en tu Amazfit GTR 3:

1. Obtén tu **Hevy API Key** en [hevy.com/settings?developer](https://hevy.com/settings?developer) *(requiere suscripción Hevy Pro)*.
2. Abre la **app Zepp** en el móvil → **Dispositivo (Amazfit GTR 3) → App Store / Mini Programs → LiftSync for Hevy → Ajustes**.
3. Pega tu **Hevy API Key** y ajusta tus preferencias de **incremento de peso (`±kg`)** y **descanso por defecto** (se sincronizan automáticamente con el reloj por Bluetooth).
4. En el reloj, pulsa **↻ Sincronizar Hevy** en la pantalla principal para descargar tus rutinas.

---

## 🏗️ Arquitectura del proyecto

```text
hevy_amazfit/
├── .env.example                    # Plantilla de variables de entorno
├── scripts/sync-env.mjs            # Sincroniza .env -> app.json y shared/config.js
├── app.json / app.js               # Manifiesto Zepp OS 1.0 + inicialización BLE
├── shared/
│   ├── ble/                        # Stack BLE Zepp OS 1.0 (MessageBuilder sobre hmBle)
│   ├── ble-client.js               # Cliente RPC del reloj con timeout externo
│   ├── config.js                   # Configuración generada desde .env
│   ├── device.js                   # Vibración háptica y control de pantalla encendida
│   ├── mock-routines.js            # Rutinas de demostración offline
│   ├── protocol.js                 # Contrato BLE, preferencias y compactación
│   ├── storage.js                  # Persistencia local en reloj (hmFS)
│   ├── ui.js                       # Componentes UI seguros para bisel circular 454×454
│   └── workout-model.js            # Lógica pura del entrenamiento
├── page/gtr3/
│   ├── home/index.page.js          # Rutinas, Reanudar, Reintentar subida y Sincronizar
│   ├── workout/index.page.js       # Registro de series + cronómetro isométrico
│   ├── rest/index.page.js          # Cuenta atrás circular con vibración
│   └── summary/index.page.js       # Resumen y subida a Hevy con cola offline
├── app-side/
│   ├── index.js                    # Router BLE en móvil + cola de subida en settingsStorage
│   └── adapters/
│       └── hevy-v1.js              # Adaptador API Oficial Hevy v1
├── setting/index.js                # Pantalla de Ajustes en la app Zepp (en-US / es-ES)
├── test/                           # Tests unitarios (node:test)
└── docs/ARQUITECTURA_E_IMPLEMENTACION.md
```

Consulta la especificación técnica completa en [docs/ARQUITECTURA_E_IMPLEMENTACION.md](./docs/ARQUITECTURA_E_IMPLEMENTACION.md).

---

## 📄 Licencia

Distribuido bajo licencia [MIT](./LICENSE).
