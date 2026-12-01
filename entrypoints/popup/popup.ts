// MoonHunt popup — dashboard
import { applyExtensionLocale, loadExtensionLocale, t } from '../../lib/i18n'
import { buildProtocolUrl, openProtocolTab, wakeAndWaitForApi } from '../../lib/desktop'
import { clearSentDownloads, getSentDownloads, markSentDownloadFinal, type SentDownload } from '../../lib/sent-downloads'

const $ = (id: string) => document.getElementById(id)!
const HOST = '127.0.0.1'
const DOWNLOAD_POLL_MS = 1000

let httpPort = 6802
let appConnected = false
let appOutdated = false

function formatSpeed(bytesPerSec: number): string {
  if (bytesPerSec <= 0) return '—'
  if (bytesPerSec < 1000) return `${bytesPerSec} B/s`
  if (bytesPerSec < 1000000) return `${(bytesPerSec / 1000).toFixed(1)} KB/s`
  return `${(bytesPerSec / 1000000).toFixed(1)} MB/s`
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1000) return `${bytes} B`
  if (bytes < 1_000_000) return `${(bytes / 1000).toFixed(1)} KB`
  if (bytes < 1_000_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`
  return `${(bytes / 1_000_000_000).toFixed(2)} GB`
}

function normUrl(raw: string): string {
  try {
    const u = new URL(raw)
    u.hash = ''
    return u.toString()
  } catch {
    return raw.trim()
  }
}

async function authHeaders(): Promise<Record<string, string>> {
  const { token } = await chrome.storage.sync.get({ extensionAuthToken: '' })
  const headers: Record<string, string> = {}
  if (typeof token === 'string' && token) headers['X-MoonHunt-Token'] = token
  return headers
}

function setStats(active: string, paused: string, done: string) {
  $('statActive').textContent = active
  $('statPaused').textContent = paused
  $('statCompleted').textContent = done
}

function setSpeed(bytesPerSec: number) {
  $('statSpeed').textContent = formatSpeed(bytesPerSec)
  $('speedPill').classList.toggle('active', bytesPerSec > 0)
}

async function updateUI() {
  const connBadge = $('connBadge')
  const openBtn = $('openBtn')
  const headers = await authHeaders()
  const { interceptDownloads } = await chrome.storage.sync.get({ interceptDownloads: true })
  const interceptOn = interceptDownloads !== false
  const setBadge = (text: string, cls: string) => {
    connBadge.textContent = '● ' + text
    connBadge.className = cls
  }
  try {
    const r = await fetch(`http://${HOST}:${httpPort}/api/ping`, { headers })
    if (r.status === 401) {
      appConnected = false
      setBadge(interceptOn ? 'Unauthorized' : t('Disabled'), interceptOn ? 'badge rejected' : 'badge')
      setStats('-', '-', '-')
      // App is up (auth is wrong) — button disabled.
      openBtn.classList.add('disabled')
      openBtn.setAttribute('aria-disabled', 'true')
      return
    }
    if (r.ok) {
      appConnected = true
      setBadge(interceptOn ? t('Connected') : t('Disabled'), interceptOn ? 'badge connected' : 'badge')
      // Stats are filled by the download poll below; "Open MoonHunt" has
      // nothing to open while the app is running.
      openBtn.classList.add('disabled')
      openBtn.setAttribute('aria-disabled', 'true')
    } else { throw new Error() }
  } catch {
    appConnected = false
    setBadge(interceptOn ? t('Disconnected') : t('Disabled'), interceptOn ? 'badge disconnected' : 'badge')
    setStats('-', '-', '-')
    // App is closed — the button launches it.
    openBtn.classList.remove('disabled')
    openBtn.setAttribute('aria-disabled', 'false')
  }
}

// ─── Downloads sent to the app ────────────────────────────────────

interface AppDownload {
  gid: string
  url: string
  filename: string
  status: string
  progress: number
  total: number
  completed: number
  speed: number
  path?: string
  errorMessage?: string
}

const dlList = $('dlList')
const dlEmpty = $('dlEmpty')
const dlRows = new Map<string, HTMLElement>()
let dlOrder: string[] = []
let currentMatches = new Map<string, AppDownload>()

function statusText(match: AppDownload | undefined, entry: SentDownload): string {
  if (match) {
    switch (match.status) {
      case 'active': return `${Math.min(100, Math.round(match.progress))}%`
      case 'waiting': return t('Waiting…')
      case 'paused': return t('Paused')
      case 'complete': return t('Complete')
      case 'error': return t('Error')
      case 'cancelled': return t('Cancelled')
      default: return match.status
    }
  }
  if (entry.final === 'complete') return t('Complete')
  if (entry.final === 'error') return t('Error')
  if (entry.final === 'cancelled') return t('Cancelled')
  return t('Waiting…')
}

const CONTROL_ICONS: Record<'pause' | 'resume' | 'stop', string> = {
  pause: 'pause',
  resume: 'play_arrow',
  stop: 'stop',
}

function controlActions(status: string): Array<'pause' | 'resume' | 'stop'> {
  if (status === 'active' || status === 'waiting') return ['pause', 'stop']
  if (status === 'paused') return ['resume', 'stop']
  return []
}

function buildRow(): HTMLElement {
  const row = document.createElement('div')
  row.className = 'dl-item'
  row.innerHTML =
    '<div class="dl-top"><span class="dl-name"></span><span class="dl-status"></span><span class="dl-controls"></span></div>' +
    '<div class="dl-bar"><div class="dl-fill"></div></div>'
  return row
}

function updateRow(row: HTMLElement, entry: SentDownload, match: AppDownload | undefined) {
  const nameEl = row.querySelector('.dl-name') as HTMLElement
  const statusEl = row.querySelector('.dl-status') as HTMLElement
  const fillEl = row.querySelector('.dl-fill') as HTMLElement
  const controlsEl = row.querySelector('.dl-controls') as HTMLElement

  row.dataset.key = entry.url
  const filename = match?.filename || entry.filename || 'download'
  if (nameEl.textContent !== filename) nameEl.textContent = filename

  const status = match?.status || entry.final || 'pending'
  row.dataset.status = status
  statusEl.textContent = statusText(match, entry)

  let percent = 0
  if (match) percent = match.status === 'complete' ? 100 : Math.round(match.progress)
  else if (entry.final === 'complete') percent = 100
  fillEl.style.width = `${Math.max(0, Math.min(100, percent))}%`

  let meta = ''
  if (match) {
    const sizes = `${formatBytes(match.completed)} / ${formatBytes(match.total)}`
    if (match.status === 'active') meta = `${formatSpeed(match.speed)} · ${sizes}`
    else if (match.status === 'error') meta = match.errorMessage || t('Error')
    else meta = sizes
  } else if (!entry.final) {
    meta = appOutdated ? 'Update the MoonHunt app' : t('Waiting for MoonHunt…')
  }
  nameEl.title = [match?.url || entry.url, meta].filter(Boolean).join('\n')

  const actions = match ? controlActions(match.status) : []
  const signature = actions.join(',')
  if (controlsEl.dataset.actions !== signature) {
    controlsEl.dataset.actions = signature
    controlsEl.replaceChildren()
    for (const action of actions) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'dl-btn' + (action === 'stop' ? ' danger' : '')
      btn.dataset.action = action
      btn.title = t(action === 'pause' ? 'Pause' : action === 'resume' ? 'Resume' : 'Stop')
      btn.setAttribute('aria-label', btn.title)
      const icon = document.createElement('i')
      icon.className = 'material-icons'
      icon.textContent = CONTROL_ICONS[action]
      btn.append(icon)
      controlsEl.append(btn)
    }
  }
}

async function refreshDownloads() {
  const ledger = await getSentDownloads()
  let list: AppDownload[] | null = null
  try {
    const r = await fetch(`http://${HOST}:${httpPort}/downloads`, { headers: await authHeaders() })
    if (r.ok) {
      list = (await r.json()) as AppDownload[]
      appOutdated = false
    } else if (r.status === 404) {
      // Older app builds don't expose /downloads — the popup can't track them.
      appOutdated = true
    }
  } catch { /* app not running */ }

  if (list) {
    const active = list.filter((d) => d.status === 'active' || d.status === 'waiting').length
    const paused = list.filter((d) => d.status === 'paused').length
    const speed = list.filter((d) => d.status === 'active').reduce((sum, d) => sum + (d.speed || 0), 0)
    const done = list.filter((d) => d.status === 'complete').length
    setStats(String(active), String(paused), String(done))
    setSpeed(speed)
  } else if (!appConnected) {
    setStats('-', '-', '-')
    setSpeed(0)
  }

  const byUrl = new Map<string, AppDownload>()
  const byFilename = new Map<string, AppDownload | null>()
  for (const d of list ?? []) {
    if (d.url) byUrl.set(normUrl(d.url), d)
    const f = (d.filename || '').toLowerCase()
    if (f) byFilename.set(f, byFilename.has(f) ? null : d)
  }
  const nextMatches = new Map<string, AppDownload>()
  const claimed = new Set<string>()

  const entries = [...ledger].sort((a, b) => b.sentAt - a.sentAt)
  const nextOrder: string[] = []
  const seen = new Set<string>()
  for (const entry of entries) {
    if (seen.has(entry.url)) continue
    seen.add(entry.url)
    nextOrder.push(entry.url)

    const urlMatch = byUrl.get(normUrl(entry.url))
    const fileMatch = byFilename.get((entry.filename || '').toLowerCase())
    const match =
      urlMatch ??
      (fileMatch && !claimed.has(fileMatch.gid) ? fileMatch : undefined)
    if (match) {
      claimed.add(match.gid)
      nextMatches.set(entry.url, match)
    }
    // Persist terminal states so a finished/stopped row doesn't fall back to
    // "waiting" after aria2 forgets it or the popup is reopened.
    if (match && (match.status === 'complete' || match.status === 'error' || match.status === 'cancelled')) {
      if (entry.final !== match.status) {
        void markSentDownloadFinal(entry.url, match.status as NonNullable<SentDownload['final']>)
      }
    }

    let row = dlRows.get(entry.url)
    if (!row) {
      row = buildRow()
      dlRows.set(entry.url, row)
    }
    updateRow(row, entry, match)
  }

  for (const [key, row] of dlRows) {
    if (!seen.has(key)) { row.remove(); dlRows.delete(key) }
  }
  currentMatches = nextMatches

  // Only touch the DOM order when it actually changed, so hovering a row
  // isn't disturbed by the 1s refresh.
  if (nextOrder.join('\n') !== dlOrder.join('\n')) {
    dlOrder = nextOrder
    const frag = document.createDocumentFragment()
    for (const key of nextOrder) {
      const row = dlRows.get(key)
      if (row) frag.append(row)
    }
    dlList.append(frag)
  }

  dlEmpty.hidden = nextOrder.length > 0
}

async function sendControl(url: string, action: string, btn: HTMLButtonElement) {
  const match = currentMatches.get(url)
  if (!match) return
  btn.disabled = true
  try {
    const r = await fetch(`http://${HOST}:${httpPort}/downloads/control`, {
      method: 'POST',
      headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
      body: JSON.stringify({ gid: match.gid, action }),
    })
    if (!r.ok) console.warn('[MoonHunt] Download control failed:', r.status)
  } catch (e) {
    console.warn('[MoonHunt] Download control failed:', e)
  }
  // The next poll flips the row (pause ↔ resume) or drops it (stop); re-enable
  // in case the request was rejected and nothing changes.
  setTimeout(() => { btn.disabled = false }, 1500)
}

dlList.addEventListener('click', (event) => {
  const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('.dl-btn')
  if (!btn || btn.disabled) return
  const url = btn.closest<HTMLElement>('.dl-item')?.dataset.key
  if (!url) return
  void sendControl(url, btn.dataset.action || '', btn)
})

document.addEventListener('DOMContentLoaded', async () => {
  await loadExtensionLocale()
  applyExtensionLocale()
  $('connBadge').textContent = '● ' + t('Checking…')
  $('connBadge').className = 'badge'

  const items = await chrome.storage.sync.get({ port: 6802 })
  httpPort = Number(items.port ?? 6802)

  updateUI()
  setInterval(updateUI, 3000)
  void refreshDownloads()
  setInterval(() => { void refreshDownloads() }, DOWNLOAD_POLL_MS)

  const setInterceptUI = (on: boolean) => {
    $('interceptBtn').classList.toggle('on', on)
    $('interceptBtn').setAttribute('aria-pressed', String(on))
  }

  chrome.storage.sync.get({ interceptDownloads: true }, (items) => {
    setInterceptUI(!!items.interceptDownloads)
  })
  $('interceptBtn').addEventListener('click', () => {
    chrome.storage.sync.get({ interceptDownloads: true }, (items) => {
      const newVal = !items.interceptDownloads
      // Apply the visual state immediately so the UI never freezes on a slow or
      // failed write; revert if the write actually failed.
      setInterceptUI(newVal)
      chrome.storage.sync.set({ interceptDownloads: newVal }, () => {
        if (chrome.runtime.lastError) {
          setInterceptUI(!newVal)
          console.error('[MoonHunt] Failed to persist interceptDownloads:', chrome.runtime.lastError)
        }
      })
    })
  })

  // Reflect interception changes made in the options page (or elsewhere) while
  // the popup stays open, so the glow never displays stale state.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.interceptDownloads?.newValue !== undefined) {
      setInterceptUI(!!changes.interceptDownloads.newValue)
      void updateUI()
    }
  })

  $('openBtn').addEventListener('click', async () => {
    if ($('openBtn').classList.contains('disabled')) return
    const headers = await authHeaders()

// Button is disabled when the app is open, so this handler only runs when
    // the app is closed: launch it via the moonhunt:// protocol.
    const launched = await wakeAndWaitForApi({
      openProtocol: () => openProtocolTab(buildProtocolUrl(), true),
      forceOpenProtocol: true,
      checkApi: async () => {
        try {
          const r = await fetch(`http://${HOST}:${httpPort}/api/ping`, { headers })
          return r.ok
        } catch { return false }
      },
      maxWaitMs: 15_000,
    })
    if (!launched) {
      try { await chrome.tabs.create({ url: `http://${HOST}:${httpPort}/` }) } catch { /* ignore */ }
    }
  })

  $('settingsBtn').addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('/options.html') }).catch(() => {
      chrome.runtime.openOptionsPage?.()
    })
  })
  $('clearBtn').addEventListener('click', async () => {
    await clearSentDownloads()
    for (const row of dlRows.values()) row.remove()
    dlRows.clear()
    dlOrder = []
    currentMatches.clear()
    dlEmpty.hidden = false
  })

})
