import { test } from 'node:test'
import assert from 'node:assert/strict'
import { encodeStoredText, decodeStoredText } from '../shared/storage.js'

function encodeUtf16Le(str) {
  const chars = new Uint16Array(str.length)
  for (let i = 0; i < str.length; i++) chars[i] = str.charCodeAt(i)
  return new Uint8Array(chars.buffer)
}

test('encodeStoredText escribe UTF-8 y ocupa la mitad que UTF-16 en ASCII', () => {
  const text = '{"title":"Push Day","kg":97.5}'
  const utf8 = encodeStoredText(text)
  assert.equal(decodeStoredText(utf8), text)
  assert.equal(utf8.length, text.length)
  assert.equal(utf8.length * 2, encodeUtf16Le(text).length)
})

test('decodeStoredText lee ficheros viejos en UTF-16 LE', () => {
  const text = '{"title":"Lunes — Pierna","note":"cañón 🏋️"}'
  assert.equal(decodeStoredText(encodeUtf16Le(text)), text)
  assert.equal(decodeStoredText(encodeStoredText(text)), text)
})
