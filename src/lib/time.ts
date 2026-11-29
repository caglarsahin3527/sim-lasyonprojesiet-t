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
 * Tarih damgalı dosya adı üretir.
 */
export function getExportFileName(extension: 'xlsx' | 'csv'): string {
  const now = new Date()
  const yyyy = now.getFullYear()
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  const hh = String(now.getHours()).padStart(2, '0')
  const min = String(now.getMinutes()).padStart(2, '0')
  return `zaman-etudu_${yyyy}-${mm}-${dd}_${hh}-${min}.${extension}`
}
