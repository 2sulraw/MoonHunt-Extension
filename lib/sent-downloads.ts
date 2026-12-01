/**
 * Ledger of downloads this extension forwarded to the MoonHunt desktop app.
 * The popup matches these entries against the app's live download list by URL,
 * so it only shows downloads the extension actually sent.
 */

export interface SentDownload {
  url: string
  filename: string
  sentAt: number
  /** Set once the app reported a terminal state, so the row survives a reopen. */
  final?: 'complete' | 'error' | 'cancelled'
}

const STORAGE_KEY = 'sentDownloads'
const MAX_ENTRIES = 100

function sanitize(value: unknown): SentDownload[] {
  if (!Array.isArray(value)) return []
  return value.filter(
    (e): e is SentDownload =>
      !!e && typeof e === 'object' && typeof (e as SentDownload).url === 'string',
  )
}

export async function getSentDownloads(): Promise<SentDownload[]> {
  try {
    const items = await chrome.storage.local.get({ [STORAGE_KEY]: [] })
    return sanitize(items[STORAGE_KEY])
  } catch {
    return []
  }
}

export async function recordSentDownload(url: string, filename: string): Promise<void> {
  if (!url) return
  try {
    const list = await getSentDownloads()
    const next = list.filter((e) => e.url !== url)
    next.push({
      url,
      filename: filename || url.split('/').pop() || 'download',
      sentAt: Date.now(),
    })
    await chrome.storage.local.set({ [STORAGE_KEY]: next.slice(-MAX_ENTRIES) })
  } catch (e) {
    console.warn('[MoonHunt] Failed to record sent download:', e)
  }
}

export async function clearSentDownloads(): Promise<void> {
  try {
    await chrome.storage.local.set({ [STORAGE_KEY]: [] })
  } catch {
    /* ignore */
  }
}

export async function markSentDownloadFinal(
  url: string,
  final: NonNullable<SentDownload['final']>,
): Promise<void> {
  if (!url) return
  try {
    const list = await getSentDownloads()
    let changed = false
    for (const entry of list) {
      if (entry.url === url && entry.final !== final) {
        entry.final = final
        changed = true
      }
    }
    if (changed) await chrome.storage.local.set({ [STORAGE_KEY]: list })
  } catch {
    /* storage may be unavailable in rare cases — ignore */
  }
}
