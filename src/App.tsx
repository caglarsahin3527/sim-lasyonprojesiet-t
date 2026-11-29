import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  Clock,
  Download,
  Eraser,
  FileSpreadsheet,
  Pencil,
  Plus,
  RotateCcw,
  Table2,
  Trash2,
  X,
} from 'lucide-react'
import { useStudySheet } from './hooks/useStudySheet'
import { exportToCsv, exportToExcel } from './lib/export'
import { getCurrentTimeString, getExcelColumnLetter } from './lib/time'
import type { SelectedCell } from './types'

export default function App() {
  const {
    columns,
    rows,
    cells,
    cellMap,
    loading,
    errorMessage,
    syncStatus,
    dismissError,
    stampCellNow,
    setCellValue,
    clearCell,
    addColumn,
    renameColumn,
    deleteColumn,
    deleteRow,
    addManualRow,
    resetAllMeasurements,
  } = useStudySheet()

  // Canlı cihaz saati
  const [liveClock, setLiveClock] = useState(() => getCurrentTimeString())
  useEffect(() => {
    const timer = window.setInterval(() => {
      setLiveClock(getCurrentTimeString())
    }, 250)
    return () => window.clearInterval(timer)
  }, [])

  // Seçili hücre ve düzenleme durumları
  const [selected, setSelected] = useState<SelectedCell | null>(null)
  const [formulaDraft, setFormulaDraft] = useState('')
  const [inlineEditing, setInlineEditing] = useState<SelectedCell | null>(null)
  const [inlineDraft, setInlineDraft] = useState('')
  const [justStampedKey, setJustStampedKey] = useState<string | null>(null)

  // Sütun ekleme / yeniden adlandırma durumları
  const [addingColumn, setAddingColumn] = useState(false)
  const [newColumnTitle, setNewColumnTitle] = useState('')
  const [renamingColId, setRenamingColId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')

  const newColInputRef = useRef<HTMLInputElement | null>(null)
  const renameInputRef = useRef<HTMLInputElement | null>(null)
  const inlineInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (addingColumn) newColInputRef.current?.focus()
  }, [addingColumn])

  useEffect(() => {
    if (renamingColId) renameInputRef.current?.focus()
  }, [renamingColId])

  useEffect(() => {
    if (inlineEditing) {
      inlineInputRef.current?.focus()
      inlineInputRef.current?.select()
    }
  }, [inlineEditing])

  // Seçili hücre değiştiğinde veya değeri güncellendiğinde formül çubuğunu güncelle
  const selectedCellValue = useMemo(() => {
    if (!selected) return ''
    return cellMap.get(`${selected.rowId}:${selected.columnId}`)?.value ?? ''
  }, [selected, cellMap])

  useEffect(() => {
    setFormulaDraft(selectedCellValue)
  }, [selected, selectedCellValue])

  const selectedMeta = useMemo(() => {
    if (!selected) return null
    const colIdx = columns.findIndex((c) => c.id === selected.columnId)
    const row = rows.find((r) => r.id === selected.rowId)
    if (colIdx === -1 || !row) return null
    const col = columns[colIdx]
    const letter = getExcelColumnLetter(colIdx)
    return {
      refCode: `${letter}${row.row_number}`,
      rowNumber: row.row_number,
      colTitle: col.title,
      colIdx,
    }
  }, [selected, columns, rows])

  const triggerStampHighlight = (rowId: string, columnId: string) => {
    const key = `${rowId}:${columnId}`
    setJustStampedKey(key)
    window.setTimeout(() => {
      setJustStampedKey((prev) => (prev === key ? null : prev))
    }, 700)
  }

  // Hücreye tek tık / dokunma: Boşsa anlık saat yazar, doluysa yanlışlıkla üstüne yazmamak için seçer
  const handleCellClick = async (rowId: string, columnId: string) => {
    if (inlineEditing && (inlineEditing.rowId !== rowId || inlineEditing.columnId !== columnId)) {
      await setCellValue(inlineEditing.rowId, inlineEditing.columnId, inlineDraft)
      setInlineEditing(null)
    }

    setSelected({ rowId, columnId })

    const existing = cellMap.get(`${rowId}:${columnId}`)
    if (!existing || existing.value.trim() === '') {
      await stampCellNow(rowId, columnId)
      triggerStampHighlight(rowId, columnId)
    }
  }

  // Çift tık: Hücre içi manuel saat düzenleme
  const handleCellDoubleClick = (rowId: string, columnId: string) => {
    const existing = cellMap.get(`${rowId}:${columnId}`)?.value ?? ''
    setSelected({ rowId, columnId })
    setInlineEditing({ rowId, columnId })
    setInlineDraft(existing)
  }

  const commitInlineEdit = async () => {
    if (!inlineEditing) return
    await setCellValue(inlineEditing.rowId, inlineEditing.columnId, inlineDraft)
    setInlineEditing(null)
  }

  const handleFormulaSave = async () => {
    if (!selected) return
    await setCellValue(selected.rowId, selected.columnId, formulaDraft)
  }

  const handleStampSelected = async () => {
    if (!selected) return
    await stampCellNow(selected.rowId, selected.columnId)
    triggerStampHighlight(selected.rowId, selected.columnId)
  }

  const handleClearSelected = async () => {
    if (!selected) return
    await clearCell(selected.rowId, selected.columnId)
  }

  const handleDeleteRow = async (rowId: string, rowNumber: number) => {
    const hasData = columns.some((c) => {
      const val = cellMap.get(`${rowId}:${c.id}`)?.value
      return Boolean(val && val.trim() !== '')
    })
    if (hasData) {
      const ok = window.confirm(
        `${rowNumber}. müşteri satırındaki kayıtlı saatler silinsin mi?`
      )
      if (!ok) return
    }
    if (selected?.rowId === rowId) {
      setSelected(null)
    }
    await deleteRow(rowId)
  }

  const handleAddColumnSubmit = async () => {
    if (!newColumnTitle.trim()) {
      setAddingColumn(false)
      return
    }
    await addColumn(newColumnTitle)
    setNewColumnTitle('')
    setAddingColumn(false)
  }

  const handleRenameSubmit = async () => {
    if (!renamingColId) return
    if (renameDraft.trim()) {
      await renameColumn(renamingColId, renameDraft)
    }
    setRenamingColId(null)
  }

  const handleDeleteColumn = async (colId: string, title: string) => {
    if (columns.length <= 1) {
      window.alert('Tabloda en az bir süreç sütunu kalmalıdır.')
      return
    }
    const ok = window.confirm(
      `"${title}" sütunu ve bu sütundaki tüm zaman kayıtları silinsin mi?`
    )
    if (!ok) return
    if (selected?.columnId === colId) {
      setSelected(null)
    }
    await deleteColumn(colId)
  }

  const handleResetAll = async () => {
    const ok = window.confirm(
      'Tüm zaman kayıtları silinip satırlar başlangıç haline (5 satır) sıfırlanacak. Sütun başlıklarınız korunur. Devam edilsin mi?'
    )
    if (!ok) return
    setSelected(null)
    setInlineEditing(null)
    await resetAllMeasurements()
  }

  // Klavye kısayolları (ok tuşları, Space ile damgalama, Delete ile temizleme)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return
      }
      if (!selected || columns.length === 0 || rows.length === 0) return

      const rowIdx = rows.findIndex((r) => r.id === selected.rowId)
      const colIdx = columns.findIndex((c) => c.id === selected.columnId)
      if (rowIdx === -1 || colIdx === -1) return

      if (e.key === 'ArrowDown' && rowIdx < rows.length - 1) {
        e.preventDefault()
        setSelected({ rowId: rows[rowIdx + 1].id, columnId: selected.columnId })
      } else if (e.key === 'ArrowUp' && rowIdx > 0) {
        e.preventDefault()
        setSelected({ rowId: rows[rowIdx - 1].id, columnId: selected.columnId })
      } else if (e.key === 'ArrowRight' || e.key === 'Tab') {
        if (colIdx < columns.length - 1) {
          e.preventDefault()
          setSelected({ rowId: selected.rowId, columnId: columns[colIdx + 1].id })
        }
      } else if (e.key === 'ArrowLeft' && colIdx > 0) {
        e.preventDefault()
        setSelected({ rowId: selected.rowId, columnId: columns[colIdx - 1].id })
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        void clearCell(selected.rowId, selected.columnId)
      } else if (e.key === ' ') {
        e.preventDefault()
        const existing = cellMap.get(`${selected.rowId}:${selected.columnId}`)
        if (!existing || !existing.value.trim()) {
          void stampCellNow(selected.rowId, selected.columnId).then(() => {
            triggerStampHighlight(selected.rowId, selected.columnId)
          })
        }
      } else if (e.key === 'Enter') {
        e.preventDefault()
        handleCellDoubleClick(selected.rowId, selected.columnId)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selected, columns, rows, cellMap, clearCell, stampCellNow])

  // İstatistikler (alt durum çubuğu için)
  const recordedCustomerCount = useMemo(() => {
    const filledRows = new Set<string>()
    for (const cell of cells) {
      if (cell.value.trim() !== '') {
        filledRows.add(cell.row_id)
      }
    }
    return filledRows.size
  }, [cells])

  const syncLabel =
    syncStatus === 'realtime'
      ? 'Canlı Senkron'
      : syncStatus === 'connecting'
        ? 'Bağlanıyor...'
        : syncStatus === 'error'
          ? 'Bağlantı Hatası'
          : 'Yerel Mod'

  return (
    <div className="app-shell">
      {/* ÜST EXCEL ARAÇ ÇUBUĞU */}
      <header className="ribbon">
        <div className="ribbon-left">
          <div className="brand-mark">
            <Table2 size={20} />
            <span>Zaman Etüdü</span>
          </div>
          <span className={`sync-badge ${syncStatus}`}>
            <span className="sync-dot" />
            {syncLabel}
          </span>
        </div>

        <div className="ribbon-right">
          <div className="live-clock" title="Cihazın anlık yerel saati">
            <Clock size={15} />
            <span>{liveClock}</span>
          </div>

          <button
            type="button"
            className="ribbon-btn"
            onClick={() => setAddingColumn(true)}
            title="Sağa yeni süreç sütunu ekle"
          >
            <Plus size={15} />
            <span>Sütun Ekle</span>
          </button>

          <button
            type="button"
            className="ribbon-btn"
            onClick={() => exportToExcel(columns, rows, cellMap)}
            title="Excel (.xlsx) olarak indir"
          >
            <FileSpreadsheet size={15} />
            <span>Excel (.xlsx)</span>
          </button>

          <button
            type="button"
            className="ribbon-btn"
            onClick={() => exportToCsv(columns, rows, cellMap)}
            title="CSV olarak indir"
          >
            <Download size={15} />
            <span>CSV</span>
          </button>

          <button
            type="button"
            className="ribbon-btn danger-ghost"
            onClick={handleResetAll}
            title="Tüm kayıtları temizle"
          >
            <RotateCcw size={14} />
            <span>Sıfırla</span>
          </button>
        </div>
      </header>

      {/* SUPABASE BİLGİ / HATA ŞERİDİ */}
      {syncStatus === 'local' && (
        <div className="info-banner">
          <span>
            <strong>Yerel önizleme modundasınız:</strong> Veriler şu an tarayıcınızda saklanıyor.
            Çoklu cihaz canlı senkronizasyon için <code>.env</code> dosyasına Supabase bilgilerinizi
            ekleyin.
          </span>
        </div>
      )}

      {errorMessage && (
        <div className="info-banner error">
          <span>{errorMessage}</span>
          <button type="button" className="banner-close" onClick={dismissError} aria-label="Kapat">
            <X size={15} />
          </button>
        </div>
      )}

      {/* EXCEL FORMÜL / HÜCRE DÜZENLEME ÇUBUĞU */}
      <div className="formula-bar">
        <div className="cell-ref-box" title="Seçili hücre koordinatı">
          {selectedMeta ? selectedMeta.refCode : '—'}
        </div>

        {selectedMeta && (
          <span className="cell-context-label">
            Müşteri {selectedMeta.rowNumber} · {selectedMeta.colTitle}
          </span>
        )}

        <form
          className="formula-input-wrap"
          onSubmit={(e) => {
            e.preventDefault()
            void handleFormulaSave()
          }}
        >
          <span className="fx-prefix">fx</span>
          <input
            type="text"
            className="formula-input"
            value={formulaDraft}
            disabled={!selected}
            placeholder={selected ? 'SS:DD:sn (örn. 14:32:05)' : 'Hücre seçin...'}
            onChange={(e) => setFormulaDraft(e.target.value)}
            onBlur={() => {
              if (selected && formulaDraft !== selectedCellValue) {
                void handleFormulaSave()
              }
            }}
          />
        </form>

        <div className="formula-actions">
          <button
            type="button"
            className="action-btn primary"
            disabled={!selected}
            onClick={handleStampSelected}
            title="Seçili hücreye şu anki saati yaz"
          >
            <Clock size={14} />
            <span>Şimdi Yaz</span>
          </button>

          <button
            type="button"
            className="action-btn"
            disabled={!selected || !selectedCellValue}
            onClick={handleClearSelected}
            title="Seçili hücreyi temizle"
          >
            <Eraser size={14} />
            <span>Hücreyi Sil</span>
          </button>

          <button
            type="button"
            className="action-btn danger"
            disabled={!selectedMeta}
            onClick={() => {
              if (selected && selectedMeta) {
                void handleDeleteRow(selected.rowId, selectedMeta.rowNumber)
              }
            }}
            title="Seçili müşteri satırını sil"
          >
            <Trash2 size={14} />
            <span>Satırı Sil</span>
          </button>
        </div>
      </div>

      {/* EXCEL TABLO ALANI */}
      {loading ? (
        <div className="loading-screen">
          <span>Tablo yükleniyor...</span>
        </div>
      ) : (
        <main className="sheet-viewport">
          <table className="excel-table">
            <colgroup>
              <col className="col-row-header" />
              {columns.map((col) => (
                <col key={col.id} className="col-data" />
              ))}
              <col className="col-add" />
            </colgroup>

            <thead>
              {/* 1. ÜST SATIR: EXCEL SÜTUN HARFLERİ (A, B, C...) */}
              <tr>
                <th className="corner-cell" aria-label="Köşe" />
                {columns.map((col, idx) => {
                  const isActiveCol = selected?.columnId === col.id
                  return (
                    <th
                      key={col.id}
                      className={`col-letter-cell ${isActiveCol ? 'active-col' : ''}`}
                    >
                      <div className="col-letter-inner">
                        <span>{getExcelColumnLetter(idx)}</span>
                        <div className="col-header-actions">
                          <button
                            type="button"
                            className="icon-mini-btn"
                            title="Sütun adını düzenle"
                            onClick={() => {
                              setRenamingColId(col.id)
                              setRenameDraft(col.title)
                            }}
                          >
                            <Pencil size={11} />
                          </button>
                          <button
                            type="button"
                            className="icon-mini-btn danger"
                            title="Sütunu sil"
                            onClick={() => void handleDeleteColumn(col.id, col.title)}
                          >
                            <X size={12} />
                          </button>
                        </div>
                      </div>
                    </th>
                  )
                })}
                <th>{getExcelColumnLetter(columns.length)}</th>
              </tr>

              {/* 2. ÜST SATIR: SÜREÇ BAŞLIKLARI */}
              <tr>
                <th className="corner-cell">Müşteri</th>
                {columns.map((col) => (
                  <th key={col.id} className="col-title-cell">
                    {renamingColId === col.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault()
                          void handleRenameSubmit()
                        }}
                      >
                        <input
                          ref={renameInputRef}
                          type="text"
                          className="col-title-input"
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onBlur={() => void handleRenameSubmit()}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') setRenamingColId(null)
                          }}
                        />
                      </form>
                    ) : (
                      <div
                        className="col-title-text"
                        title="Yeniden adlandırmak için çift tıklayın"
                        onDoubleClick={() => {
                          setRenamingColId(col.id)
                          setRenameDraft(col.title)
                        }}
                      >
                        <span>{col.title}</span>
                      </div>
                    )}
                  </th>
                ))}

                {/* SAĞA SÜTUN EKLEME HÜCRESİ */}
                <th className="col-title-cell">
                  {addingColumn ? (
                    <form
                      style={{ display: 'flex', gap: 4, alignItems: 'center' }}
                      onSubmit={(e) => {
                        e.preventDefault()
                        void handleAddColumnSubmit()
                      }}
                    >
                      <input
                        ref={newColInputRef}
                        type="text"
                        className="col-title-input"
                        placeholder="Süreç adı..."
                        value={newColumnTitle}
                        onChange={(e) => setNewColumnTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            setAddingColumn(false)
                            setNewColumnTitle('')
                          }
                        }}
                      />
                      <button
                        type="submit"
                        className="icon-mini-btn"
                        title="Ekle"
                        style={{ color: 'var(--excel-green)' }}
                      >
                        <Check size={15} />
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      className="add-col-header-btn"
                      onClick={() => setAddingColumn(true)}
                    >
                      <Plus size={14} />
                      <span>Sütun Ekle</span>
                    </button>
                  )}
                </th>
              </tr>
            </thead>

            <tbody>
              {rows.map((row) => {
                const isActiveRow = selected?.rowId === row.id
                return (
                  <tr key={row.id}>
                    {/* SOL SATIR NUMARASI */}
                    <td className={`row-header-cell ${isActiveRow ? 'active-row' : ''}`}>
                      <div className="row-header-inner">
                        <span>{row.row_number}</span>
                        <button
                          type="button"
                          className="row-delete-btn"
                          title={`${row.row_number}. satırı sil`}
                          onClick={(e) => {
                            e.stopPropagation()
                            void handleDeleteRow(row.id, row.row_number)
                          }}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </td>

                    {/* VERİ HÜCRELERİ */}
                    {columns.map((col) => {
                      const key = `${row.id}:${col.id}`
                      const cellValue = cellMap.get(key)?.value ?? ''
                      const isSelected =
                        selected?.rowId === row.id && selected?.columnId === col.id
                      const isEditing =
                        inlineEditing?.rowId === row.id && inlineEditing?.columnId === col.id
                      const isFlashing = justStampedKey === key

                      return (
                        <td
                          key={col.id}
                          className={[
                            'data-cell',
                            cellValue ? 'filled' : '',
                            isSelected ? 'selected' : '',
                            isFlashing ? 'just-stamped' : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                          onClick={() => void handleCellClick(row.id, col.id)}
                          onDoubleClick={() => handleCellDoubleClick(row.id, col.id)}
                        >
                          {isEditing ? (
                            <input
                              ref={inlineInputRef}
                              type="text"
                              className="cell-inline-input"
                              value={inlineDraft}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => setInlineDraft(e.target.value)}
                              onBlur={() => void commitInlineEdit()}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  void commitInlineEdit()
                                } else if (e.key === 'Escape') {
                                  setInlineEditing(null)
                                }
                              }}
                            />
                          ) : (
                            <div className="cell-content">
                              {cellValue ? (
                                <span className="cell-time">{cellValue}</span>
                              ) : (
                                <span className="cell-placeholder">+ Saat yaz</span>
                              )}
                            </div>
                          )}
                        </td>
                      )
                    })}

                    {/* SAĞDAKİ SÜTUN EKLEME SÜTUNUNUN BOŞ HÜCRESİ */}
                    <td className="spacer-cell" />
                  </tr>
                )
              })}
            </tbody>
          </table>

          <div className="sheet-footer-row">
            <button type="button" className="action-btn" onClick={() => void addManualRow()}>
              <Plus size={14} />
              <span>Manuel Satır Ekle</span>
            </button>
          </div>
        </main>
      )}

      {/* ALT DURUM ÇUBUĞU */}
      <footer className="status-bar">
        <div className="status-stats">
          <span>Kayıtlı Müşteri: {recordedCustomerCount}</span>
          <span>Toplam Kayıt: {cells.length}</span>
          <span>Sütun: {columns.length}</span>
        </div>
        <div className="status-hint">
          Boş hücreye tıkla → Anlık saat yaz · Dolu hücreye tıkla → Seç ve düzenle · Çift tıkla →
          Manuel saat gir
        </div>
      </footer>
    </div>
  )
}
