import type { StudyCell, StudyColumn, StudyRow, StudySheet } from '../types'

const WORKBOOK_STORAGE_KEY = 'zaman-etudu-workbook-v2'
const LEGACY_STORAGE_KEY = 'zaman-etudu-local-v1'
const ACTIVE_SHEET_COOKIE = 'zaman_etudu_active_sheet'
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365 // 1 yıl

export const DEFAULT_ROW_COUNT = 5
export const DEFAULT_SHEET_NAME = 'Gözlem 1'
export const DEFAULT_COLUMN_TITLES = [
  'Sisteme Giriş',
  'Kuyruğa Giriş',
  'Kasa Giriş',
  'Ödeme / Sipariş Bitiş',
  'Sipariş Teslim',
]

export interface WorkbookSnapshot {
  sheets: StudySheet[]
  columns: StudyColumn[]
  rows: StudyRow[]
  cells: StudyCell[]
  activeSheetId: string | null
  updatedAt: string
}

export function createLocalId(): string {
  return crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export function getCookie(name: string): string | null {
  try {
    const encodedName = `${encodeURIComponent(name)}=`
    const parts = document.cookie.split(';')
    for (const part of parts) {
      const trimmed = part.trim()
      if (trimmed.startsWith(encodedName)) {
        return decodeURIComponent(trimmed.slice(encodedName.length))
      }
    }
  } catch {
    // Cookie okunamazsa sessizce null dön
  }
  return null
}

export function setCookie(name: string, value: string, maxAgeSeconds = COOKIE_MAX_AGE_SECONDS): void {
  try {
    document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}; Max-Age=${maxAgeSeconds}; Path=/; SameSite=Lax`
  } catch {
    // Cookie yazılamazsa sessizce geç
  }
}

export function getSavedActiveSheetId(): string | null {
  const fromCookie = getCookie(ACTIVE_SHEET_COOKIE)
  if (fromCookie) return fromCookie

  try {
    const raw = localStorage.getItem(WORKBOOK_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WorkbookSnapshot>
      if (typeof parsed.activeSheetId === 'string' && parsed.activeSheetId) {
        return parsed.activeSheetId
      }
    }
  } catch {
    // Sessizce geç
  }
  return null
}

export function saveActiveSheetId(sheetId: string): void {
  if (!sheetId) return
  setCookie(ACTIVE_SHEET_COOKIE, sheetId)
}

export function createDefaultWorkbook(): WorkbookSnapshot {
  const sheetId = createLocalId()
  const now = new Date().toISOString()

  const sheets: StudySheet[] = [
    {
      id: sheetId,
      name: DEFAULT_SHEET_NAME,
      position: 1,
      created_at: now,
    },
  ]

  const columns: StudyColumn[] = DEFAULT_COLUMN_TITLES.map((title, i) => ({
    id: createLocalId(),
    sheet_id: sheetId,
    title,
    position: i + 1,
    created_at: now,
  }))

  const rows: StudyRow[] = Array.from({ length: DEFAULT_ROW_COUNT }, (_, i) => ({
    id: createLocalId(),
    sheet_id: sheetId,
    row_number: i + 1,
    created_at: now,
  }))

  return {
    sheets,
    columns,
    rows,
    cells: [],
    activeSheetId: sheetId,
    updatedAt: now,
  }
}

interface LegacySnapshot {
  columns?: Array<{ id: string; title: string; position: number; created_at?: string }>
  rows?: Array<{ id: string; row_number: number; created_at?: string }>
  cells?: Array<{ id: string; row_id: string; column_id: string; value: string; updated_at?: string }>
}

/**
 * localStorage'dan mevcut çalışma kitabını okur.
 * Eğer v2 yoksa eski v1 verisini otomatik olarak "Gözlem 1" sayfasına taşır.
 */
export function loadLocalWorkbook(): WorkbookSnapshot | null {
  try {
    const raw = localStorage.getItem(WORKBOOK_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WorkbookSnapshot>
      if (
        Array.isArray(parsed.sheets) &&
        parsed.sheets.length > 0 &&
        Array.isArray(parsed.columns) &&
        Array.isArray(parsed.rows) &&
        Array.isArray(parsed.cells)
      ) {
        const cookieActive = getCookie(ACTIVE_SHEET_COOKIE)
        const resolvedActive =
          (cookieActive && parsed.sheets.some((s) => s.id === cookieActive) && cookieActive) ||
          (parsed.activeSheetId &&
            parsed.sheets.some((s) => s.id === parsed.activeSheetId) &&
            parsed.activeSheetId) ||
          parsed.sheets[0].id

        return {
          sheets: parsed.sheets,
          columns: parsed.columns,
          rows: parsed.rows,
          cells: parsed.cells,
          activeSheetId: resolvedActive,
          updatedAt: parsed.updatedAt ?? new Date().toISOString(),
        }
      }
    }
  } catch {
    // Bozuk v2 verisi varsa legacy'ye veya varsayılana düş
  }

  // Eski tek-sayfalı v1 verisini koruyarak yeni çoklu-sayfa yapısına taşı
  try {
    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY)
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as LegacySnapshot
      if (
        Array.isArray(legacy.columns) &&
        Array.isArray(legacy.rows) &&
        Array.isArray(legacy.cells)
      ) {
        const sheetId = createLocalId()
        const now = new Date().toISOString()
        const migrated: WorkbookSnapshot = {
          sheets: [{ id: sheetId, name: DEFAULT_SHEET_NAME, position: 1, created_at: now }],
          columns: legacy.columns.map((c) => ({ ...c, sheet_id: sheetId })),
          rows: legacy.rows.map((r) => ({ ...r, sheet_id: sheetId })),
          cells: legacy.cells.map((cell) => ({ ...cell, sheet_id: sheetId })),
          activeSheetId: sheetId,
          updatedAt: now,
        }
        saveLocalWorkbook(migrated)
        return migrated
      }
    }
  } catch {
    // Legacy okunamazsa varsayılan döndürülür
  }

  return null
}

export function saveLocalWorkbook(snapshot: WorkbookSnapshot): void {
  try {
    localStorage.setItem(WORKBOOK_STORAGE_KEY, JSON.stringify(snapshot))
    if (snapshot.activeSheetId) {
      saveActiveSheetId(snapshot.activeSheetId)
    }
  } catch {
    // Depolama kotası aşılırsa sessizce geç
  }
}

export function deleteCookie(name: string): void {
  try {
    const encoded = encodeURIComponent(name)
    document.cookie = `${encoded}=; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/; SameSite=Lax`
  } catch {
    // Cookie silinemezse sessizce geç
  }
}

/**
 * Uygulamanın tuttuğu tüm çerezleri (cookie) ve localStorage kayıtlarını temizler.
 */
export function clearLocalWorkbookAndCookies(): void {
  try {
    localStorage.removeItem(WORKBOOK_STORAGE_KEY)
    localStorage.removeItem(LEGACY_STORAGE_KEY)
  } catch {
    // Sessizce geç
  }

  deleteCookie(ACTIVE_SHEET_COOKIE)

  try {
    const cookies = document.cookie.split(';')
    for (const cookie of cookies) {
      const eqIdx = cookie.indexOf('=')
      const rawName = (eqIdx >= 0 ? cookie.slice(0, eqIdx) : cookie).trim()
      if (rawName) {
        document.cookie = `${rawName}=; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/`
      }
    }
  } catch {
    // Sessizce geç
  }
}
