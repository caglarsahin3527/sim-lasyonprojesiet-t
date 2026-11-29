import * as XLSX from 'xlsx'
import type { StudyCell, StudyColumn, StudyRow } from '../types'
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

export function exportToExcel(
  columns: StudyColumn[],
  rows: StudyRow[],
  cellMap: Map<string, StudyCell>
): void {
  const matrix = buildMatrix(columns, rows, cellMap)
  const worksheet = XLSX.utils.aoa_to_sheet(matrix)

  // Sütun genişliklerini okunaklı olacak şekilde ayarla
  worksheet['!cols'] = [
    { wch: 13 },
    ...columns.map((col) => ({ wch: Math.max(16, col.title.length + 4) })),
  ]

  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Zaman Etüdü')
  XLSX.writeFile(workbook, getExportFileName('xlsx'))
}

export function exportToCsv(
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
  link.download = getExportFileName('csv')
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
