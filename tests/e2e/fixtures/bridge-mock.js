/* global window, URLSearchParams */
// The optional sweep and secrets cases only accept synthetic fixture data, with no main process API.
const query = new URLSearchParams(window.location.search)
const sweep = query.has('sweep') || query.has('secrets')
window.privacy = {
  getCaptureStatus: async () => ({ ok: true, value: sweep ? 'best-effort' : 'error' }),
  begin: async () => ({ ok: true, value: { sessionId: 'fixture-session', deadline: Date.now() + 120000 } }),
  end: async () => ({ ok: true }),
  cleared: async () => ({ ok: true }),
  onRevoked: () => () => {},
}
window.updater = { onEvent: () => () => {} }
if (query.has('touch-id')) {
  let enabled = false
  window.touchIdTest = { calls: [] }
  window.walletTouchId = {
    status: async () => ({ enabled, availability: 'available', needsSetup: false, offer: false, entryReady: false }),
    enable: async (password) => {
      window.touchIdTest.calls.push('enable')
      if (password !== 'right') throw new Error('Incorrect password.')
      enabled = true
    },
    disable: async () => {
      enabled = false
      return 'disabled'
    },
    cancel: async () => {},
  }
}
