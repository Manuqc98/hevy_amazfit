// El botón "Sincronizar Hevy" reinicia el reloj. Estos tests fijan las tres
// condiciones que en Zepp OS 1.0 (GTR 3 y el resto de Amazfit de la misma
// generación) tiran el firmware: ráfaga BLE, JSON.parse dentro del callback
// hmBle y una sola hmFS.write enorme. El bucle es rojo con el código actual.

import { test } from 'node:test'
import assert from 'node:assert/strict'

function fatRoutine(i) {
  const exercises = []
  for (let e = 0; e < 8; e++) {
    const sets = []
    for (let s = 0; s < 5; s++) {
      sets.push({ t: 'n', kg: 60 + s, r: 8, p: `${60 + s}kg x 8` })
    }
    exercises.push({
      tid: `TMPL_${i}_${e}`,
      name: `Sentadilla bulgara ${e} con barra`,
      type: 'weight_reps',
      rest: 120,
      sets
    })
  }
  return { id: `routine-${i}`, title: `Lunes - Pierna ${i}`, exercises }
}

function fatList(count) {
  return Array.from({ length: count }, (_, i) => fatRoutine(i))
}

test('la caché de rutinas no se escribe en una sola hmFS.write', async () => {
  const files = new Map()
  const open = new Map()
  const writes = []
  let nextFd = 1
  globalThis.hmFS = {
    O_RDONLY: 0,
    O_RDWR: 2,
    O_CREAT: 64,
    O_TRUNC: 512,
    SEEK_SET: 0,
    open(name, flags) {
      const fd = nextFd++
      let data = files.get(name) || new Uint8Array(0)
      if (flags & this.O_TRUNC) data = new Uint8Array(0)
      files.set(name, data)
      open.set(fd, { name, pos: 0 })
      return fd
    },
    seek(fd, pos) {
      open.get(fd).pos = pos
    },
    write(fd, buffer, bufPos, len) {
      writes.push(len)
      const slot = open.get(fd)
      const src = new Uint8Array(buffer, bufPos, len)
      const prev = files.get(slot.name)
      const size = Math.max(prev.length, slot.pos + len)
      const next = new Uint8Array(size)
      next.set(prev)
      next.set(src, slot.pos)
      files.set(slot.name, next)
      slot.pos += len
    },
    read(fd, buffer, bufPos, len) {
      const slot = open.get(fd)
      const file = files.get(slot.name)
      new Uint8Array(buffer).set(file.subarray(slot.pos, slot.pos + len), bufPos)
      slot.pos += len
    },
    close() {},
    stat(name) {
      const data = files.get(name)
      if (!data || data.length === 0) return [null, 1]
      return [{ size: data.length }, 0]
    },
    remove(name) {
      files.delete(name)
    }
  }

  const { saveRoutines, loadRoutines } = await import('../shared/storage.js')
  const routines = fatList(8)
  saveRoutines(routines)
  assert.ok(writes.length > 1, `una sola escritura (${writes.join(',')}) tumba hmFS en Zepp OS 1.0`)
  assert.ok(writes.every((n) => n > 0 && n <= 2048), `trozo > 2048: ${writes.join(',')}`)
  assert.deepEqual(loadRoutines(), routines)
})

test('un SYNC_ROUTINES gordo no sale en una sola ráfaga BLE', async () => {
  globalThis.Logger = { getLogger: () => ({}) }
  globalThis.messaging = { peerSocket: { send() {}, addListener() {} } }
  const { MessageBuilder, MessagePayloadType, BLE_CHUNK_GAP_MS } = await import('../shared/ble/message.js')
  const mb = new MessageBuilder({ appId: 20000, appDevicePort: 20, appSidePort: 17 })
  const sends = []
  mb.sendMsg = (buf) => {
    sends.push(buf.byteLength)
  }
  const json = { ok: true, routines: fatList(6), prefs: { weightStep: 2.5, defaultRest: 90 } }
  const bodyLen = Buffer.byteLength(JSON.stringify(json))
  assert.ok(bodyLen > mb.chunkSize, `fixture demasiado pequeña (${bodyLen})`)
  const chunks = Math.ceil(bodyLen / mb.chunkSize)
  mb.sendJson({ json, type: MessagePayloadType.Response })
  assert.equal(sends.length, 1, `ráfaga de ${sends.length} trozos en el mismo turno; el BLE del reloj se cae`)
  await new Promise((resolve) => setTimeout(resolve, BLE_CHUNK_GAP_MS * (chunks - 1) + 200))
  assert.equal(sends.length, chunks, `se perdieron trozos: ${sends.length} de ${chunks}`)
})

test('la respuesta BLE no se parsea dentro del callback de recepción', async () => {
  globalThis.Logger = { getLogger: () => ({}) }
  globalThis.messaging = { peerSocket: { send() {}, addListener() {} } }
  const { MessageBuilder, MessagePayloadType, MessagePayloadOpCode } = await import('../shared/ble/message.js')
  const mb = new MessageBuilder({ appId: 20000, appDevicePort: 20, appSidePort: 17 })
  mb.waitingShakePromise = Promise.resolve()
  const sends = []
  mb.sendMsg = (buf) => {
    sends.push(Buffer.from(buf))
  }

  let resolved = false
  let body = null
  const pending = mb.request({ method: 'SYNC_ROUTINES', payload: {} }, { timeout: 80 })
  pending.then((res) => {
    resolved = true
    body = res
  })
  for (let i = 0; i < 8; i++) await Promise.resolve()
  assert.equal(sends.length, 1)

  const traceId = mb.readPayload(sends[0]).traceId
  const response = { ok: true, routines: fatList(1), prefs: { weightStep: 1, defaultRest: 60 } }
  const jsonBuf = Buffer.from(JSON.stringify(response))
  const packet = mb.buildPayload({
    traceId,
    spanId: 1,
    seqId: 1,
    totalLength: jsonBuf.length,
    type: MessagePayloadType.Response,
    opCode: MessagePayloadOpCode.Finished,
    payload: jsonBuf
  })

  mb.onMessage(packet)
  for (let i = 0; i < 8; i++) await Promise.resolve()
  assert.equal(resolved, false, 'buf2Json corrió en el mismo turno que hmBle; el reloj no vuelve del callback')
  await new Promise((resolve) => setTimeout(resolve, 40))
  assert.equal(resolved, true)
  assert.deepEqual(body, response)
})

test('el payload que llega al reloj cabe en el heap de los Amazfit más justos', async () => {
  const { selectRoutinesForBle, MAX_BLE_PAYLOAD_BYTES } = await import('../shared/workout-model.js')
  const routines = fatList(20)
  routines[7].title = 'Jueves - Empuje especial'
  const now = new Date(2026, 10, 30) // lunes
  const uncapped = Buffer.byteLength(JSON.stringify(routines.slice(0, 20)))
  assert.ok(uncapped > MAX_BLE_PAYLOAD_BYTES, `el fixture no supera el tope (${uncapped})`)
  const selected = selectRoutinesForBle(routines, now)
  const bytes = Buffer.byteLength(JSON.stringify(selected))
  assert.ok(bytes <= MAX_BLE_PAYLOAD_BYTES, `payload ${bytes} > ${MAX_BLE_PAYLOAD_BYTES}`)
  assert.ok(selected.length >= 1)
  assert.ok(selected.length < 20)
  assert.match(selected[0].title, /^Lunes/)
})
