# 🏋️ Hevy para Amazfit GTR 3 (`hevy_amazfit`) — Arquitectura e Implementación

Diseño técnico e hoja de ruta para construir una aplicación nativa de **Zepp OS** para el **Amazfit GTR 3** conectada con **Hevy**, permitiendo descargar tus rutinas, registrar series (peso, repeticiones y tiempo), controlar descansos con vibración y subir el entrenamiento completado a tu cuenta de Hevy sin sacar el móvil durante la sesión.

---

## 1. Alcance y Requisitos del MVP

| Característica | Detalle |
| :--- | :--- |
| **Dispositivo objetivo** | Amazfit GTR 3 (`454×454 px`, pantalla AMOLED redonda, **Zepp OS 1.0**) |
| **Entorno de desarrollo** | Node.js `v22+`, `@zeppos/zeus-cli`, `@zeppos/zml`, Zepp OS Simulator |
| **Flujo principal** | Descargar rutinas → Entrenar 100% offline en el reloj → Subir entreno completado a Hevy |
| **Funciones en reloj** | Selección de rutina, marcar serie `✓`, editar peso (`±2.5 kg` / `±1 kg`) y reps (`±1`), cronómetro de descanso automático con vibración (`+15s` / `Saltar`), persistencia local anti-cortes |
| **Sincronización Hevy** | **API Oficial de Hevy v1** (`https://api.hevyapp.com/v1` con `api-key` introducida por cada usuario en Ajustes de Zepp), diseñada desde el día 1 para cumplir las políticas de la **Zepp App Store** |
| **Distribución** | **Zepp App Store** (Zepp Open Platform) · Pruebas locales en GTR 3 vía Modo Desarrollador (QR) |

> **Matiz clave de arquitectura:** Hevy no ofrece un protocolo de control remoto en vivo para relojes ajenos a Apple Watch / Wear OS. Por tanto, el reloj actúa como **registrador autónomo**: descargas tus rutinas antes de entrenar, registras toda la sesión en el GTR 3 (incluso sin cobertura en el gimnasio) y, al pulsar **Finalizar**, se sube el entrenamiento completo a Hevy.

---

## 2. Arquitectura de 3 Capas

En Zepp OS el reloj no tiene acceso directo a Internet: las peticiones HTTP las ejecuta un **App Side Service** dentro de la app **Zepp** del móvil, comunicado con el reloj por Bluetooth Low Energy (BLE).

```mermaid
flowchart LR
    subgraph Watch["⌚ Amazfit GTR 3 (Zepp OS 1.0)"]
        UI["UI hmUI (454×454)\nRutinas · Serie · Timer · Resumen"]
        State["Estado + Persistencia Local\n(hmFS / JSON workout activo)"]
        Vib["Motor Háptico + Timer\n(Descansos con vibración)"]
        UI <--> State
        UI --> Vib
    end

    subgraph Phone["📱 Móvil (App Zepp)"]
        Side["App Side Service\n(@zeppos/zml + fetch HTTPS)"]
        Settings["Settings Page\n(Credenciales / API Key / Modo)"]
        Queue["Cola de Subida\n(settingsStorage)"]
        Settings --> Side
        Side <--> Queue
    end

    subgraph Cloud["☁️ Hevy Cloud"]
        WebAPI["Hevy Web API\n(Uso personal / Tier gratis)"]
        OfficialAPI["Hevy Official API v1\n(api.hevyapp.com/v1 · API Key)"]
    end

    Watch <-->|"BLE Messaging\n(@zeppos/zml)"| Side
    Side <-->|"HTTPS JSON"| WebAPI
    Side <-->|"HTTPS JSON"| OfficialAPI
```

### Separación de responsabilidades
1. **Device App (`page/` — Reloj):**
   * Renderizado ligero con `hmUI` (`454×454 px`).
   * **Cero dependencia de red durante el entreno:** cada vez que completas una serie se guarda el estado en fichero local del reloj (`hmFS`) para sobrevivir a cierres accidentales, reinicios o cortes de Bluetooth.
   * Gestiona el temporizador de descanso (`timer.createTimer`) y la vibración (`hmSensor.VIBRATE`).
2. **App Side Service (`app-side/` — Móvil):**
   * Escucha comandos BLE desde el reloj (`SYNC_ROUTINES`, `UPLOAD_WORKOUT`, `PING_AUTH`).
   * Traduce los payloads compactos del reloj al formato exacto de la API de Hevy mediante un **adaptador intercambiable** (`hevy-web-adapter.js` o `hevy-v1-adapter.js`).
   * Maneja reintentos de subida si el gimnasio no tiene buena cobertura.
3. **Settings Page (`setting/` — Móvil):**
   * Interfaz React-like nativa de Zepp para configurar:
     * Modo de conexión (`Personal Web API` vs `Oficial API Key v1`).
     * Credenciales / API Key (almacenadas en `settingsStorage`, nunca hardcodeadas en el código).
     * Incremento de peso por defecto (`2.5 kg`, `1.25 kg` o `1 kg`) y descanso por defecto (`90 s`).

---

## 3. Estructura del Repositorio

```text
hevy_amazfit/
├── docs/
│   └── ARQUITECTURA_E_IMPLEMENTACION.md   # Este documento
├── app.json                               # Manifiesto Zepp OS (target gtr3 454x454, permisos)
├── app.js                                 # Ciclo de vida global + inicialización BLE
├── package.json                           # Dependencias (@zeppos/zml, utilidades)
├── assets/
│   └── gtr3/                              # Icono app (100x100) e iconos mínimos (check, timer, sync)
├── shared/
│   ├── protocol.js                        # Constantes de mensajes BLE y compresión de payloads
│   └── workout-model.js                   # Esquema ligero de rutina/ejercicio/serie
├── page/
│   └── gtr3/
│       ├── home/
│       │   └── index.page.js              # Lista de rutinas + botón Sincronizar + Reanudar entreno
│       ├── workout/
│       │   └── index.page.js              # Pantalla activa: ejercicio, serie, ±kg, ±reps, ✓
│       ├── rest/
│       │   └── index.page.js              # Temporizador de descanso con vibración (+15s / Saltar)
│       └── summary/
│           └── index.page.js              # Resumen final + Guardar en Hevy (con estado BLE)
├── app-side/
│   ├── index.js                           # Router de mensajes BLE (BaseSideService)
│   └── adapters/
│       ├── hevy-web.js                    # Adaptador Hevy Web API (tier gratuito personal)
│       └── hevy-v1.js                     # Adaptador Hevy API Oficial v1 (api.hevyapp.com/v1)
└── setting/
    └── index.js                           # Pantalla de ajustes dentro de la app Zepp
```

---

## 4. Contrato de Mensajería BLE (Reloj ⟷ Móvil)

En **Zepp OS 1.0** el ancho de banda BLE y la RAM del reloj (~2 MB de heap JS) son ajustados. Por eso el Side Service **filtra y compacta** el JSON de Hevy antes de enviarlo al reloj (eliminando descripciones largas, imágenes y metadatos innecesarios).

### 4.1. `SYNC_ROUTINES` (Reloj → Móvil → Reloj)
* **Request:** `{ method: "SYNC_ROUTINES" }`
* **Response (compacto):**
```json
{
  "ok": true,
  "syncedAt": 1798661700,
  "routines": [
    {
      "id": "500086fb-...",
      "title": "Lunes — Pierna #1",
      "exercises": [
        {
          "tid": "D04AC939",
          "name": "Squat (Barbell)",
          "type": "weight_reps",
          "rest": 150,
          "sets": [
            { "t": "w", "kg": 50, "r": 5 },
            { "t": "n", "kg": 95, "r": 5 },
            { "t": "n", "kg": 97.5, "r": 5 }
          ]
        }
      ]
    }
  ]
}
```
> *Tipos de ejercicio soportados:* `weight_reps` (kg + reps), `reps_only` (dominadas, V-up), `duration` (Air Bike, plancha), `weight_duration` (ejercicios isométricos con carga).

### 4.2. `UPLOAD_WORKOUT` (Reloj → Móvil → Hevy)
* **Request:**
```json
{
  "method": "UPLOAD_WORKOUT",
  "payload": {
    "routineId": "500086fb-...",
    "title": "Lunes — Pierna #1",
    "startTime": 1798661700,
    "endTime": 1798665300,
    "exercises": [
      {
        "tid": "D04AC939",
        "sets": [
          { "t": "w", "kg": 50, "r": 5, "done": true },
          { "t": "n", "kg": 95, "r": 5, "done": true },
          { "t": "n", "kg": 97.5, "r": 5, "done": true }
        ]
      }
    ]
  }
}
```
* **Response:** `{ "ok": true, "workoutId": "..." }` o `{ "ok": false, "queued": true, "error": "Sin red" }`.
* Si el Bluetooth o Internet fallan al terminar en el gimnasio, el reloj conserva el entreno en `pending_uploads.json` y muestra un botón **"Reintentar subida"** al llegar a casa.

---

## 5. Diseño UX para Pantalla Redonda `454×454 px` (Amazfit GTR 3)

Principios de diseño para entrenar sudando entre series:
* **Fondo negro puro (`#000000`)** para máximo contraste y mínimo consumo AMOLED.
* **Botones grandes (`≥ 64×64 px`)** centrados en el área segura circular (evitando las esquinas recortadas de `454×454`).
* **Máximo 1 acción principal por pantalla:**

1. **Home (`home/index.page.js`):**
   * Si hay un entreno interrumpido en `hmFS`, botón destacado amarillo **"▶ Reanudar entreno"**.
   * Lista vertical de tus rutinas activas (`3–4` tarjetas grandes).
   * Botón inferior **"↻ Sincronizar Hevy"**.
2. **Entrenamiento Activo (`workout/index.page.js`):**
   * Zona superior: nombre del ejercicio + indicador `Ej 3/7 · Serie 2/4` (con badge `CALENT.` si `t === "w"`).
   * Zona central: dos controles grandes lado a lado:
     * **Peso:** `[ − ] 97.5 kg [ + ]` *(pasos de `2.5 kg`; pulsación larga `±0.5` o `±1 kg`)*.
     * **Reps / Segundos:** `[ − ] 5 reps [ + ]` *(si `type === "duration"`, muestra cronómetro `▶ 45s` con vibración al acabar la serie isométrica!)*.
   * Zona inferior: botón grande verde **`✓ COMPLETAR SERIE`** (marca hecha, guarda en disco y abre automáticamente la pantalla de descanso) + flechas `‹ Ant` / `Sig ›` para cambiar de ejercicio o saltar superseries.
3. **Temporizador de Descanso (`rest/index.page.js`):**
   * Cuenta atrás gigante en el centro (`01:45`), barra circular de progreso y vista previa abajo: *"Siguiente: Squat · 97.5 kg × 5"*.
   * Botones **`−15s`**, **`+15s`** y **`Saltar`**.
   * Al llegar a `00:00`: patrón de **3 vibraciones cortas** y vuelta automática a la siguiente serie.
4. **Resumen y Subida (`summary/index.page.js`):**
   * Duración total, series completadas y tonelaje movido (`kg`).
   * Botón **`☁ Guardar en Hevy`** (envía `UPLOAD_WORKOUT`; si ok, limpia el estado local y vuelve a Home con check verde).

---

## 6. Restricciones Técnicas de Zepp OS 1.0 y Mitigaciones

| Restricción (GTR 3 / Zepp OS 1.0) | Mitigación en el diseño |
| :--- | :--- |
| **Pantalla se apaga rápido (~5–10 s)** | Usar `hmSetting.setBrightScreen(60)` solo durante la serie activa / timer y restaurar con `setBrightScreenCancel()` al salir para no drenar batería. |
| **Heap JS reducido (~2 MB)** | No cargar el catálogo completo de ejercicios en el reloj; solo las 3–4 rutinas activas (~3–5 KB JSON). |
| **Sin red en sótanos / gimnasios** | Persistencia inmediata en `hmFS` tras cada serie + cola `pending_uploads.json` en reloj y Side Service. |
| **Zepp OS 1.0 vs APIs nuevas (`@zos/*`)** | En GTR 3 (Zepp OS 1.0) se usa la API clásica (`hmUI`, `hmFS`, `hmSensor`, `hmSetting`, `timer`) junto a `@zeppos/zml` compatible con v1.0 (`runtime.apiVersion: "1.0"`). |

---

## 7. Plan de Implementación por Fases

### Fase 1 — Entorno y Scaffolding
1. Instalar Zeus CLI globalmente:
   ```bash
   npm install -g @zeppos/zeus-cli
   ```
2. Crear el esqueleto Zepp OS v1.0 con target `gtr3` (`454×454`, `deviceSource: 226` / `227`).
3. Verificar compilación y ejecución en **Zepp OS Simulator** (y preview QR en Amazfit GTR 3 con Modo Desarrollador activo en la app Zepp).

### Fase 2 — Core del Reloj (Offline-First)
1. Implementar `shared/workout-model.js` y persistencia en `hmFS` (`active_workout.json`, `routines_cache.json`, `pending_uploads.json`).
2. Construir las 4 pantallas (`home`, `workout`, `rest`, `summary`) usando rutinas de demostración.
3. Probar soporte de los 4 tipos de serie (`weight_reps`, `reps_only`, `duration`, `weight_duration` para isométricos con carga) y vibración del timer.

### Fase 3 — Puente BLE + Settings Page
1. Integrar el transporte BLE de Zepp OS 1.0 (`MessageBuilder` sobre `hmBle`) para mensajería fiable reloj ⟷ móvil con timeout externo.
2. Implementar `setting/index.js` para introducir credenciales/API Key y preferencias desde la app Zepp del móvil.

### Fase 4 — Adaptadores de Hevy
1. Implementar `app-side/adapters/hevy-web.js` (flujo autenticado con Bearer JWT: `POST /routines_sync_batch` para leer rutinas, `POST /workout` para subir el entreno completado y autorefresco automático vía `POST /auth/refresh_token`).
2. Implementar `app-side/adapters/hevy-v1.js` contra `https://api.hevyapp.com/v1` (`GET /v1/routines`, `POST /v1/workouts` con header `api-key`) dejando la app lista para publicación pública.

### Fase 5 — Prueba Real en Gimnasio y Empaquetado
1. Instalar en Amazfit GTR 3 vía **QR (`npm run preview`)**.
2. Hacer un entreno real de prueba (verificando batería, legibilidad en gimnasio, vibración de descanso y aparición inmediata del entreno en Hevy).
3. Empaquetar `.zab` (`npm run build`) y publicar en **Zepp Open Platform**.

### Fase 6 (Futuro — Zepp App Store) — Login OAuth directo con Hevy
* **Objetivo:** eliminar la copia manual de la `api-key` para usuarios finales cuando la app esté pulida y lista para publicación pública en la Zepp App Store.
* **Plan técnico:**
  1. Solicitar acceso de **Partner / OAuth 2.0** al equipo de Hevy (`hello@hevyapp.com`).
  2. Sustituir el campo manual de `api-key` en `setting/index.js` por el componente nativo **`Auth`** de Zepp Settings (flujo OAuth 2.0 con redirección oficial de Hevy) para que el usuario inicie sesión en 1 toque y active la conexión automáticamente.
  3. Registrar `appId` definitivo en `console.zepp.com`, generar capturas `454×454` y enviar a revisión.

---

## 8. Publicación en Tiendas: Zepp App Store (Objetivo Principal)

* **Amazfit GTR 3 utiliza Zepp OS (no Wear OS):**
  * La tienda oficial es la **Zepp App Store** ([Zepp Open Platform](https://console.zepp.com/)).
  * Enfocamos la app desde el día 1 para cumplir sus requisitos de aprobación y escalar a otros modelos Amazfit (GTR 3, GTR 3 Pro, GTR 4, Balance, T-Rex, etc.).
* **Checklist obligatorio para aprobación en Zepp App Store:**
  1. **API Oficial de Hevy v1 (`https://api.hevyapp.com/v1`):** autenticación mediante `api-key` (y en Fase 6 mediante OAuth 2.0 oficial como Partner de Hevy), cero credenciales hardcodeadas y sin endpoints privados no oficiales.
  2. **Nombre y marca (evitar rechazo por *trademark*):** usar un nombre tipo **"GymLog for Hevy"** / **"LiftSync for Hevy"** indicando explícitamente *"Unofficial companion app for Hevy"* en la ficha de la tienda.
  3. **Internacionalización (`i18n`):** textos en **Inglés (`en-US`)** y **Español (`es-ES`)** en `app.json` y páginas.
  4. **Assets de tienda:** icono `100×100 px` PNG (sin esquinas recortadas manualmente), capturas reales del simulador `454×454 px` y `appId` oficial registrado en `console.zepp.com`.
  5. **Política de privacidad:** declarar explícitamente que la `api-key` se guarda solo en el dispositivo del usuario (`settingsStorage`) y las peticiones van directamente del móvil a `api.hevyapp.com` sin servidores intermedios.
* **Respecto a Wear OS (Google Play Store):**
  * El código Zepp OS (JavaScript + `hmUI`) **no es ejecutable en Wear OS** (que requiere Kotlin + Jetpack Compose for Wear OS), y Hevy ya cuenta con app oficial nativa para Wear OS.

