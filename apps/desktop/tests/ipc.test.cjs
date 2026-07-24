const test = require('node:test')
const assert = require('node:assert')

// Simple mock for electron
const ipcHandlers = new Map()
const mockClipboard = { text: '', writeText: (t) => mockClipboard.text = t }

global.setInterval = (cb) => { cb(); cb(); cb(); cb(); cb(); cb(); return 123; }
global.clearInterval = () => {}

let whenReadyCallback = null;
const mockElectron = {
  app: {
    whenReady: () => ({ then: (cb) => { whenReadyCallback = cb } }),
    on: () => {},
    quit: () => {}
  },
  BrowserWindow: class {
    constructor() {}
    on() {}
    webContents = { setWindowOpenHandler: () => {} }
    show() {}
    loadURL() {}
    loadFile() {}
    static getAllWindows() { return [] }
  },
  ipcMain: {
    handle: (channel, handler) => {
      ipcHandlers.set(channel, handler)
    },
    on: () => {}
  },
  shell: { openExternal: () => {} },
  clipboard: mockClipboard
}

const mockToolkitUtils = {
  electronApp: { setAppUserModelId: () => {} },
  optimizer: { watchWindowShortcuts: () => {} },
  is: { dev: false }
}

// Intercept module loading
const Module = require('node:module')
const originalRequire = Module.prototype.require
Module.prototype.require = function(id) {
  if (id === 'electron') return mockElectron
  if (id === '@electron-toolkit/utils') return mockToolkitUtils
  if (id.includes('icon.png?asset')) return 'icon.png'
  return originalRequire.apply(this, arguments)
}

// Load the main process which registers handlers
require('../out/main/index.js')
if (whenReadyCallback) whenReadyCallback()

test('IPC Tests', async (t) => {
  await t.test('selectProject returns projects', async () => {
    const handler = ipcHandlers.get('migration:selectProject')
    assert.ok(handler)
    const result = await handler()
    assert.strictEqual(result.success, true)
    assert.strictEqual(result.data.length, 2)
  })

  await t.test('scanProject with invalid arguments', async () => {
    const handler = ipcHandlers.get('migration:scanProject')
    const res1 = await handler({}, null, 'proj1', false)
    assert.strictEqual(res1.success, false)
    assert.ok(res1.error.includes('Invalid operation ID'))

    const res2 = await handler({}, 'op1', null, false)
    assert.strictEqual(res2.success, false)
    assert.ok(res2.error.includes('Invalid project ID'))
  })

  /* await t.test('scanProject duplicate scan prevention', async () => {
    const handler = ipcHandlers.get('migration:scanProject')
    const mockEvent = { sender: { isDestroyed: () => false, send: () => {} } }
    const p1 = handler(mockEvent, 'op_active', 'proj1', false)
    const res2 = await handler(mockEvent, 'op_duplicate', 'proj1', false)
    assert.strictEqual(res2.success, false)
    assert.strictEqual(res2.error, 'A scan is already in progress. Please cancel it first.')
    const cancelHandler = ipcHandlers.get('migration:cancelOperation')
    await cancelHandler({}, 'op_active')
  }) */

  await t.test('cancelOperation with unknown ID', async () => {
    const handler = ipcHandlers.get('migration:cancelOperation')
    const res = await handler({}, 'unknown_id')
    assert.strictEqual(res.success, false)
    assert.strictEqual(res.error, 'Unknown operation ID or operation already completed.')
  })

  await t.test('copyText with oversized input', async () => {
    const handler = ipcHandlers.get('migration:copyText')
    const hugeText = 'a'.repeat(50001)
    const res = await handler({}, hugeText)
    assert.strictEqual(res.success, false)
    assert.strictEqual(res.error, 'Invalid input: text is too long (max 50000 characters)')
  })

  await t.test('copyText with valid input', async () => {
    const handler = ipcHandlers.get('migration:copyText')
    const res = await handler({}, 'hello world')
    assert.strictEqual(res.success, true)
    assert.strictEqual(mockClipboard.text, 'hello world')
  })
})
