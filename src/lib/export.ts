import * as XLSX from 'xlsx'
import type { StudyCell, StudyColumn, StudyRow, StudySheet } from '../types'
import { getExportFileName } from './time'

function buildMatrix(
  columns: StudyColumn[],
  rows: StudyRow[],
  cellMap: Map<string, StudyCell>
): string[][] {
  const headers = ['Müşteri No', ...columns.map((col) => col.title)]

  // Yalnızca veri girilmiş satırları veya en son dolu satıra kadar olanları dışa aktar
  let lastFilledIndex = -1
  rows.forEach((row, idx) => {
    const hasData = columns.some((col) => {
      const cell = cellMap.get(`${row.id}:${col.id}`)
      return Boolean(cell && cell.value.trim() !== '')
    })
    if (hasData) {
      lastFilledIndex = idx
    }
  })

  const exportRows = lastFilledIndex >= 0 ? rows.slice(0, lastFilledIndex + 1) : rows

  const body = exportRows.map((row) => {
    return [
      String(row.row_number),
      ...columns.map((col) => cellMap.get(`${row.id}:${col.id}`)?.value ?? ''),
    ]
  })

  return [headers, ...body]
}

/**
 * Excel sekme adlarını geçerli (maks. 31 karakter, yasaklı karakterler temizlenmiş) ve benzersiz hale getirir.
 */
function sanitizeExcelSheetName(rawName: string, usedNames: Set<string>, fallbackIndex: number): string {
  const cleaned = rawName
    .replace(/[\\/?*[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 31)

  const base = cleaned || `Sayfa ${fallbackIndex}`
  let candidate = base
  let counter = 2

  while (usedNames.has(candidate.toLowerCase())) {
    const suffix = ` (${counter})`
    candidate = `${base.slice(0, Math.max(1, 31 - suffix.length))}${suffix}`
    counter++
  }

  usedNames.add(candidate.toLowerCase())
  return candidate
}

export function exportToExcel(
  sheets: StudySheet[],
  allColumns: StudyColumn[],
  allRows: StudyRow[],
  allCells: StudyCell[]
): void {
  const workbook = XLSX.utils.book_new()
  const usedNames = new Set<string>()
  const orderedSheets = [...sheets].sort((a, b) => a.position - b.position)

  orderedSheets.forEach((sheet, idx) => {
    const sheetColumns = allColumns
      .filter((c) => c.sheet_id === sheet.id)
      .sort((a, b) => a.position - b.position)
    const sheetRows = allRows
      .filter((r) => r.sheet_id === sheet.id)
      .sort((a, b) => a.row_number - b.row_number)

    const cellMap = new Map<string, StudyCell>()
    for (const cell of allCells) {
      if (cell.sheet_id === sheet.id) {
        cellMap.set(`${cell.row_id}:${cell.column_id}`, cell)
      }
    }

    const matrix = buildMatrix(sheetColumns, sheetRows, cellMap)
    const worksheet = XLSX.utils.aoa_to_sheet(matrix)

    worksheet['!cols'] = [
      { wch: 13 },
      ...sheetColumns.map((col) => ({ wch: Math.max(16, col.title.length + 4) })),
    ]

    const tabName = sanitizeExcelSheetName(sheet.name, usedNames, idx + 1)
    XLSX.utils.book_append_sheet(workbook, worksheet, tabName)
  })

  XLSX.writeFile(workbook, getExportFileName('xlsx'))
}

export function exportToCsv(
  sheetName: string,
  columns: StudyColumn[],
  rows: StudyRow[],
  cellMap: Map<string, StudyCell>
): void {
  const matrix = buildMatrix(columns, rows, cellMap)

  const escapeCsvValue = (val: string): string => {
    if (val.includes(',') || val.includes('"') || val.includes('\n')) {
      return `"${val.replace(/"/g, '""')}"`
    }
    return val
  }

  const csvContent = matrix
    .map((row) => row.map(escapeCsvValue).join(','))
    .join('\r\n')

  // UTF-8 BOM ekleyerek Excel'de Türkçe karakterlerin bozulmasını önle
  const blob = new Blob(['\uFEFF' + csvContent], {
    type: 'text/csv;charset=utf-8;',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = getExportFileName('csv', sheetName)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
