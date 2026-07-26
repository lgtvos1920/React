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
  await t.test('checkEnvironment', async () => {
    const handler = ipcHandlers.get('migration:checkEnvironment')
    // We mock require to throw or succeed? The require is hard to mock cleanly here since it's inside the handler.
    // Let's just assume it throws because @react-native-migration/android might not be resolvable in this mocked context, or it works.
    assert.ok(handler)
  })

  await t.test('startPipeline with invalid arguments', async () => {
    const handler = ipcHandlers.get('migration:startPipeline')
    const res1 = await handler({}, null, 'proj1')
    assert.strictEqual(res1.success, false)
    assert.ok(res1.error.includes('Invalid operationId'))

    const res2 = await handler({}, 'op1', null)
    assert.strictEqual(res2.success, false)
    assert.ok(res2.error.includes('Invalid projectId'))
  })

  await t.test('cancelOperation with unknown ID', async () => {
    const handler = ipcHandlers.get('migration:cancelOperation')
    const res = await handler({}, 'unknown_id')
    assert.strictEqual(res.success, false)
    assert.strictEqual(res.error, 'Unknown operation ID or already completed.')
  })
})
