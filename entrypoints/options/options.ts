// MoonHunt options — HTTP-only connection settings
import { EXTENSION_LOCALES, applyExtensionLocale, applyExtensionLocaleOnly, getExtensionLocale, loadExtensionLocale, t } from '../../lib/i18n'

const $ = (id: string) => document.getElementById(id)!

// ─── Theme ─────────────────────────────────────────────
const THEMES: Record<string, { accent: string; bodyClass: string; swatch: string; labelKey: string }> = {
  dark: { accent: '', bodyClass: '', swatch: 'linear-gradient(135deg, #4fc3f7, #2ab7ff)', labelKey: 'Dark' },
  light: { accent: '#ff9f43', bodyClass: 'light', swatch: 'linear-gradient(135deg, #ff9f43, #f368e0)', labelKey: 'Light' },
  'linear-dark': { accent: '#5e6ad2', bodyClass: 'linear-dark', swatch: 'linear-gradient(135deg, #5e6ad2, #8593f0)', labelKey: 'Linear' },
}
const DEFAULT_THEME = THEMES.dark!

let currentTheme = 'dark'
let stagedLanguage = getExtensionLocale()

function applyTheme(name: string) {
  currentTheme = name
  const theme = THEMES[name] ?? DEFAULT_THEME
  document.body.className = ''
  if (theme.bodyClass) document.body.classList.add(theme.bodyClass)
  if (theme.accent) document.body.style.setProperty('--accent', theme.accent)
  else document.body.style.removeProperty('--accent')
  const btn = $('themeBtn')
  if (btn) btn.style.background = theme.swatch
  document.querySelectorAll('.theme-option').forEach((o) => {
    const active = (o as HTMLElement).dataset.theme === name
    o.classList.toggle('active', active)
    o.setAttribute('aria-checked', String(active))
  })
}

function showStatus(msg: string, type: 'success' | 'error') {
  const el = $('status')
  el.textContent = msg
  el.className = `status show ${type}`
  setTimeout(() => { el.className = 'status' }, 4000)
}

function langShort(code: string): string {
  return EXTENSION_LOCALES.find((l) => l.code === code)?.short ?? 'EN'
}

function updateLangButton() {
  const label = $('langBtnLabel')
  if (label) label.textContent = langShort(stagedLanguage)
}

function setLangMenu(open: boolean) {
  const menu = $('langMenu')
  const btn = $('langBtn')
  if (!menu || !btn) return
  menu.classList.toggle('open', open)
  btn.setAttribute('aria-expanded', String(open))
}

function setThemeMenu(open: boolean) {
  const menu = $('themeMenu')
  const btn = $('themeBtn')
  if (!menu || !btn) return
  menu.classList.toggle('open', open)
  btn.setAttribute('aria-expanded', String(open))
}

function buildThemeMenu() {
  const menu = $('themeMenu')
  if (!menu) return
  menu.innerHTML = ''
  for (const [code, theme] of Object.entries(THEMES)) {
    const option = document.createElement('button')
    option.type = 'button'
    option.className = `theme-option${currentTheme === code ? ' active' : ''}`
    option.dataset.theme = code
    option.setAttribute('role', 'menuitemradio')
    option.setAttribute('aria-checked', String(currentTheme === code))
    option.title = t(theme.labelKey)
    option.setAttribute('aria-label', t(theme.labelKey))
    option.style.background = theme.swatch
    const check = document.createElement('i')
    check.className = 'material-icons'
    check.textContent = 'check'
    option.append(check)
    option.addEventListener('click', () => {
      applyTheme(code)
      setThemeMenu(false)
    })
    menu.appendChild(option)
  }
}

function buildLanguageMenu() {
  const menu = $('langMenu')
  if (!menu) return
  menu.innerHTML = ''
  for (const loc of EXTENSION_LOCALES) {
    const option = document.createElement('button')
    option.type = 'button'
    option.className = `lang-option${stagedLanguage === loc.code ? ' active' : ''}`
    option.dataset.locale = loc.code
    option.setAttribute('role', 'menuitemradio')
    option.setAttribute('aria-checked', String(stagedLanguage === loc.code))
    option.title = loc.label
    option.setAttribute('aria-label', loc.label)
    const img = document.createElement('img')
    img.className = 'lang-flag'
    img.src = loc.flag
    img.alt = ''
    const check = document.createElement('i')
    check.className = 'material-icons'
    check.textContent = 'check'
    option.append(img, check)
    option.addEventListener('click', () => {
      stagedLanguage = loc.code
      menu.querySelectorAll('.lang-option').forEach((c) => {
        const active = c === option
        c.classList.toggle('active', active)
        c.setAttribute('aria-checked', String(active))
      })
      updateLangButton()
      setLangMenu(false)
    })
    menu.appendChild(option)
  }
}


function load() {
  chrome.storage.sync.get({
    host: '127.0.0.1', port: 6802,
    cookieSharingEnabled: false,
    extensionAuthToken: '',
  }, (items: Record<string, unknown>) => {
    ;($('host') as HTMLInputElement).value = String(items.host ?? '127.0.0.1')
    ;($('port') as HTMLInputElement).value = String(items.port ?? 6802)
    ;($('toggleCookies') as HTMLDivElement).classList.toggle('active', !!items.cookieSharingEnabled)
    ;($('authToken') as HTMLInputElement).value = String(items.extensionAuthToken ?? '')
    ;($('authToken') as HTMLInputElement).type = 'password'
  })
}

function save() {
  applyExtensionLocaleOnly(stagedLanguage)
  chrome.storage.sync.set({
    host: ($('host') as HTMLInputElement).value || '127.0.0.1',
    port: parseInt(($('port') as HTMLInputElement).value) || 6802,
    cookieSharingEnabled: $('toggleCookies').classList.contains('active'),
    extensionAuthToken: ($('authToken') as HTMLInputElement).value.trim(),
    theme: currentTheme,
    language: stagedLanguage,
  }, () => {
    showStatus(t('Saved'), 'success')
    updateConnectionBadge()
  })
}

function updateConnectionBadge() {
  const badge = $('connBadge')
  // Reflect the SAVED config, not uncommitted input edits, so nothing changes
  // until Save Changes is pressed.
  chrome.storage.sync.get({ host: '127.0.0.1', port: 6802, extensionAuthToken: '', interceptDownloads: true }, (items) => {
    // Interception off means the extension is idle: never claim "Connected".
    if (items.interceptDownloads === false) {
      badge.textContent = '● ' + t('Disabled')
      badge.className = 'badge'
      return
    }
    const host = typeof items.host === 'string' && items.host ? items.host : '127.0.0.1'
    const port = Number(items.port) || 6802
    const token = typeof items.extensionAuthToken === 'string' ? items.extensionAuthToken.trim() : ''
    const headers: Record<string, string> = {}
    if (token) headers['X-MoonHunt-Token'] = token
    doPing(`http://${host}:${port}/api/ping`, headers, badge)
  })
}

// Live app open/closed indicator shown as an icon beside the connection badge.
// A fetch to a closed port can hang (no response, slow reject), which would
// leave the icon stuck on its previous state. AbortController forces a fast,
// deterministic "closed" verdict.
function pingWithTimeout(url: string, headers: Record<string, string>, ms: number): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  return fetch(url, { headers, signal: controller.signal }).finally(() => clearTimeout(timer))
}

function updateAppStatus() {
  const icon = $('appStatusIcon')
  if (!icon) return
  const glyph = icon.querySelector('.material-icons')
  chrome.storage.sync.get({ host: '127.0.0.1', port: 6802, extensionAuthToken: '' }, (items) => {
    const host = typeof items.host === 'string' && items.host ? items.host : '127.0.0.1'
    const port = Number(items.port) || 6802
    const token = typeof items.extensionAuthToken === 'string' ? items.extensionAuthToken.trim() : ''
    const headers: Record<string, string> = {}
    if (token) headers['X-MoonHunt-Token'] = token

    pingWithTimeout(`http://${host}:${port}/api/ping`, headers, 1500)
      .then((r) => {
        if (r.status === 401) {
          icon.className = 'app-status-icon unauthorized'
          icon.title = t('Unauthorized') + ' — ' + t('check your token')
          if (glyph) glyph.textContent = 'lock'
          return
        }
        if (!r.ok) throw new Error()
        icon.className = 'app-status-icon open'
        icon.title = t('MoonHunt is running')
        if (glyph) glyph.textContent = 'desktop_windows'
      })
      .catch(() => {
        icon.className = 'app-status-icon closed'
        icon.title = t('MoonHunt is closed')
        if (glyph) glyph.textContent = 'desktop_access_disabled'
      })
  })
}

function doPing(url: string, headers: Record<string, string>, badge: HTMLElement) {
  pingWithTimeout(url, headers, 1500)
    .then((r) => {
      if (r.status === 401) {
        badge.textContent = '● Unauthorized'
        badge.className = 'badge rejected'
        return
      }
      if (!r.ok) throw new Error()
      badge.textContent = '● ' + t('Connected')
      badge.className = 'badge connected'
    })
    .catch(() => {
      badge.textContent = '● ' + t('Disconnected')
      badge.className = 'badge disconnected'
    })
}

// Nav
document.querySelectorAll('.sidebar-item').forEach(item => {
  item.addEventListener('click', () => {
    const sec = (item as HTMLElement).dataset.section
    if (!sec) return
    document.querySelectorAll('.sidebar-item').forEach(n => n.classList.remove('active'))
    document.querySelectorAll('.settings-section').forEach(s => s.classList.remove('active'))
    item.classList.add('active')
    $(`section-${sec}`)?.classList.add('active')
  })
})

document.addEventListener('DOMContentLoaded', async () => {
  await loadExtensionLocale()
  applyExtensionLocale()
  stagedLanguage = getExtensionLocale()
  buildLanguageMenu()
  updateLangButton()
  load()

  $('connBadge').textContent = '● ' + t('Checking…')
  $('connBadge').className = 'badge'
  try {
    updateConnectionBadge()
    setInterval(updateConnectionBadge, 3000)
    updateAppStatus()
    setInterval(updateAppStatus, 3000)
  } catch (err) {
    // Surface init failures instead of silently hanging on "Checking…".
    $('connBadge').textContent = '● ERROR: ' + (err instanceof Error ? err.message : String(err))
    $('connBadge').className = 'badge disconnected'
    console.error('[MoonHunt] status init failed:', err)
  }
  // Hard fallback: if the first ping somehow never settles, never leave the
  // badge stuck on "Checking…".
  setTimeout(() => {
    if ($('connBadge').textContent.includes('Checking')) {
      $('connBadge').textContent = '● ' + t('Disconnected')
      $('connBadge').className = 'badge disconnected'
    }
  }, 2000)

  // About modal (mirrors the desktop app)
  const aboutModal = document.getElementById('aboutModal')
  const aboutCloseBtn = document.getElementById('aboutCloseBtn')
  $('aboutBtn')?.addEventListener('click', () => aboutModal?.classList.add('open'))
  aboutCloseBtn?.addEventListener('click', () => aboutModal?.classList.remove('open'))
  aboutModal?.addEventListener('mousedown', (event) => {
    if (event.target === aboutModal) aboutModal.classList.remove('open')
  })
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      aboutModal?.classList.remove('open')
      setLangMenu(false)
      setThemeMenu(false)
    }
  })

  $('langBtn')?.addEventListener('click', (event) => {
    event.stopPropagation()
    setThemeMenu(false)
    setLangMenu(!$('langMenu').classList.contains('open'))
  })
  $('themeBtn')?.addEventListener('click', (event) => {
    event.stopPropagation()
    setLangMenu(false)
    setThemeMenu(!$('themeMenu').classList.contains('open'))
  })
  document.addEventListener('click', (event) => {
    const target = event.target as Element | null
    if (!target?.closest('.lang-menu-wrap')) setLangMenu(false)
    if (!target?.closest('.theme-menu-wrap')) setThemeMenu(false)
  })

  // Theme
  buildThemeMenu()
  chrome.storage.sync.get({ theme: 'dark' }, (items: Record<string, unknown>) => applyTheme(String(items.theme ?? 'dark')))

  // Toggles only update the UI — nothing persists until Save Changes is pressed.
  document.getElementById('toggleCookies')?.addEventListener('click', () => {
    $('toggleCookies').classList.toggle('active')
  })
  let authTokenVisible = false
  document.getElementById('hideAuthBtn')?.addEventListener('click', () => {
    authTokenVisible = !authTokenVisible
    ;($('authToken') as HTMLInputElement).type = authTokenVisible ? 'text' : 'password'
    const icon = ($('hideAuthBtn') as HTMLElement).querySelector('.material-icons')
    if (icon) icon.textContent = authTokenVisible ? 'visibility' : 'visibility_off'
  })
  document.getElementById('copyAuthBtn')?.addEventListener('click', () => {
    const v = ($('authToken') as HTMLInputElement).value.trim()
    if (v) navigator.clipboard.writeText(v)
  })

  // Save
  document.querySelector('.btn-save')?.addEventListener('click', save)

  // Test connection — HTTP only
  const testBtn = $('testBtn')
  if (testBtn) {
    let testing = false
    const testIcon = testBtn.querySelector('.material-icons')
    const setTesting = (on: boolean) => {
      testing = on
      testBtn.classList.toggle('testing', on)
      testBtn.setAttribute('aria-busy', String(on))
      if (testIcon) testIcon.textContent = on ? 'sync' : 'wifi'
    }
    testBtn.addEventListener('click', async () => {
      if (testing) return
      setTesting(true)
      const host = ($('host') as HTMLInputElement).value || '127.0.0.1'
      const httpPort = parseInt(($('port') as HTMLInputElement).value) || 6802
      const token = ($('authToken') as HTMLInputElement).value.trim()
      const headers: Record<string, string> = {}
      if (token) headers['X-MoonHunt-Token'] = token

      try {
        const r = await fetch(`http://${host}:${httpPort}/api/ping`, { headers })
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        const d = await r.json()
        showStatus(`${t('Connected — MoonHunt v')}${d.version ?? '?'}`, 'success')
      } catch (e) {
        showStatus(`${t('Connection failed')}: ${e}`, 'error')
      } finally {
        setTesting(false)
      }
    })
  }

  // Copy buttons
  $('copyPortBtn')?.addEventListener('click', () => navigator.clipboard.writeText(($('port') as HTMLInputElement).value || '6802'))

  // About: open the desktop app's GitHub repository
  const readGithubUrl = (): string => {
    const url = (document.getElementById('aboutGithubUrl') as HTMLSpanElement | null)?.textContent?.trim()
    return url && /^https?:\/\//i.test(url) ? url : 'https://github.com/2sulraw/MoonHunt-DownloadManager'
  }
  $('aboutGithubBtn')?.addEventListener('click', () => {
    const url = readGithubUrl()
    try {
      chrome.tabs.create({ url })
    } catch {
      window.open(url, '_blank', 'noopener')
    }
  })
})
