/**
 * Cihazın anlık yerel saatini SS:DD:sn (HH:MM:SS) formatında döndürür.
 */
export function getCurrentTimeString(date: Date = new Date()): string {
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  const seconds = String(date.getSeconds()).padStart(2, '0')
  return `${hours}:${minutes}:${seconds}`
}

/**
 * 0-bazlı sütun indeksini Excel harfine dönüştürür (0 -> A, 25 -> Z, 26 -> AA).
 */
export function getExcelColumnLetter(index: number): string {
  let letter = ''
  let n = index
  while (n >= 0) {
    letter = String.fromCharCode((n % 26) + 65) + letter
    n = Math.floor(n / 26) - 1
  }
  return letter
}

/**
 * Dosya adı için güvenli parça üretir.
 */
function sanitizeFilePart(raw: string): string {
  return raw
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
}

/**
 * Tarih damgalı dosya adı üretir.
 */
export function getExportFileName(extension: 'xlsx' | 'csv', suffix?: string): string {
  const now = new Date()
  const yyyy = now.getFullYear()
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  const hh = String(now.getHours()).padStart(2, '0')
  const min = String(now.getMinutes()).padStart(2, '0')
  const cleanSuffix = suffix ? `_${sanitizeFilePart(suffix)}` : ''
  return `zaman-etudu${cleanSuffix}_${yyyy}-${mm}-${dd}_${hh}-${min}.${extension}`
}
