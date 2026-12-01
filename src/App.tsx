import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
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
    sheets,
    activeSheet,
    activeSheetId,
    allColumns,
    allRows,
    allCells,
    columns,
    rows,
    cells,
    cellMap,
    loading,
    errorMessage,
    syncStatus,
    dismissError,
    selectSheet,
    addSheet,
    renameSheet,
    deleteSheet,
    getSheetCellCount,
    stampCellNow,
    setCellValue,
    clearCell,
    addColumn,
    renameColumn,
    deleteColumn,
    deleteRow,
    addManualRow,
    clearAllDataAndCookies,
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

  // Sayfa sekmesi yeniden adlandırma durumları
  const [renamingSheetId, setRenamingSheetId] = useState<string | null>(null)
  const [sheetRenameDraft, setSheetRenameDraft] = useState('')

  // Sayfayı Temizle (Cookie + Tüm Veriler) onay modalı durumları
  const [showClearModal, setShowClearModal] = useState(false)
  const [clearConfirmed, setClearConfirmed] = useState(false)
  const [isClearing, setIsClearing] = useState(false)

  const newColInputRef = useRef<HTMLInputElement | null>(null)
  const renameInputRef = useRef<HTMLInputElement | null>(null)
  const inlineInputRef = useRef<HTMLInputElement | null>(null)
  const sheetRenameInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (addingColumn) newColInputRef.current?.focus()
  }, [addingColumn])

  useEffect(() => {
    if (renamingColId) renameInputRef.current?.focus()
  }, [renamingColId])

  useEffect(() => {
    if (renamingSheetId) {
      sheetRenameInputRef.current?.focus()
      sheetRenameInputRef.current?.select()
    }
  }, [renamingSheetId])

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

  const handleSelectSheet = (sheetId: string) => {
    if (sheetId === activeSheetId) return
    setSelected(null)
    setInlineEditing(null)
    setAddingColumn(false)
    setRenamingColId(null)
    selectSheet(sheetId)
  }

  const handleAddSheet = async () => {
    setSelected(null)
    setInlineEditing(null)
    setAddingColumn(false)
    setRenamingColId(null)
    await addSheet()
  }

  const handleSheetRenameSubmit = async () => {
    if (!renamingSheetId) return
    if (sheetRenameDraft.trim()) {
      await renameSheet(renamingSheetId, sheetRenameDraft)
    }
    setRenamingSheetId(null)
  }

  const handleDeleteSheet = async (sheetId: string, sheetName: string) => {
    if (sheets.length <= 1) {
      window.alert('En az bir gözlem sayfası kalmalıdır.')
      return
    }
    const cellCount = getSheetCellCount(sheetId)
    const message =
      cellCount > 0
        ? `"${sheetName}" sayfası ve içindeki ${cellCount} zaman kaydı kalıcı olarak silinsin mi?`
        : `"${sheetName}" sayfası silinsin mi?`
    if (!window.confirm(message)) return

    if (sheetId === activeSheetId) {
      setSelected(null)
      setInlineEditing(null)
    }
    await deleteSheet(sheetId)
  }

  const handleOpenClearModal = () => {
    setClearConfirmed(false)
    setShowClearModal(true)
  }

  const handleCloseClearModal = () => {
    if (isClearing) return
    setShowClearModal(false)
    setClearConfirmed(false)
  }

  const handleConfirmClearAll = async () => {
    if (!clearConfirmed || isClearing) return
    setIsClearing(true)
    try {
      setSelected(null)
      setInlineEditing(null)
      setAddingColumn(false)
      setRenamingColId(null)
      setRenamingSheetId(null)
      await clearAllDataAndCookies()
      setShowClearModal(false)
      setClearConfirmed(false)
    } finally {
      setIsClearing(false)
    }
  }

  // Klavye kısayolları (ok tuşları, Space ile damgalama, Delete ile temizleme)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showClearModal) {
        if (e.key === 'Escape' && !isClearing) {
          setShowClearModal(false)
          setClearConfirmed(false)
        }
        return
      }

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
  }, [selected, columns, rows, cellMap, clearCell, stampCellNow, showClearModal, isClearing])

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
            onClick={() => exportToExcel(sheets, allColumns, allRows, allCells)}
            title="Tüm gözlem sayfalarını tek Excel (.xlsx) dosyası olarak indir"
          >
            <FileSpreadsheet size={15} />
            <span>Excel (.xlsx)</span>
          </button>

          <button
            type="button"
            className="ribbon-btn"
            onClick={() =>
              exportToCsv(activeSheet?.name ?? 'gozlem', columns, rows, cellMap)
            }
            title="Aktif sayfayı CSV olarak indir"
          >
            <Download size={15} />
            <span>CSV</span>
          </button>

          <button
            type="button"
            className="ribbon-btn danger-ghost"
            onClick={handleOpenClearModal}
            title="Tutulan çerezleri ve tüm verileri temizleyerek sayfayı sıfırla"
          >
            <RotateCcw size={14} />
            <span>Sayfayı Temizle</span>
          </button>
        </div>
      </header>

      {/* SUPABASE BİLGİ / HATA ŞERİDİ */}
      {syncStatus === 'local' && (
        <div className="info-banner">
          <span>
            <strong>Yerel depolama aktif:</strong> Tüm gözlem sayfalarınız ve saat kayıtlarınız
            tarayıcınızda otomatik saklanır (sayfa kapansa bile veriler korunur). Çoklu cihaz canlı
            senkronizasyon için <code>.env</code> dosyasına Supabase bilgilerinizi ekleyebilirsiniz.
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

      {/* EXCEL TARZI SAYFA SEKMELERİ ÇUBUĞU */}
      <nav className="sheet-tabs-bar" aria-label="Gözlem sayfaları">
        <div className="sheet-tabs-list" role="tablist">
          {sheets.map((sheet) => {
            const isActive = sheet.id === activeSheetId
            const isRenaming = renamingSheetId === sheet.id

            return (
              <div
                key={sheet.id}
                role="tab"
                aria-selected={isActive}
                tabIndex={0}
                className={`sheet-tab ${isActive ? 'active' : ''}`}
                onClick={() => handleSelectSheet(sheet.id)}
                onDoubleClick={() => {
                  setRenamingSheetId(sheet.id)
                  setSheetRenameDraft(sheet.name)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    if (!isRenaming) {
                      e.preventDefault()
                      handleSelectSheet(sheet.id)
                    }
                  }
                }}
                title="Sayfaya geçmek için tıklayın, yeniden adlandırmak için çift tıklayın"
              >
                {isRenaming ? (
                  <form
                    className="sheet-tab-rename-form"
                    onSubmit={(e) => {
                      e.preventDefault()
                      void handleSheetRenameSubmit()
                    }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      ref={sheetRenameInputRef}
                      type="text"
                      className="sheet-tab-input"
                      value={sheetRenameDraft}
                      onChange={(e) => setSheetRenameDraft(e.target.value)}
                      onBlur={() => void handleSheetRenameSubmit()}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.stopPropagation()
                          setRenamingSheetId(null)
                        }
                      }}
                    />
                  </form>
                ) : (
                  <>
                    <span className="sheet-tab-name">{sheet.name}</span>
                    <div className="sheet-tab-actions">
                      <button
                        type="button"
                        className="sheet-tab-icon-btn"
                        title="Sayfa adını düzenle"
                        onClick={(e) => {
                          e.stopPropagation()
                          setRenamingSheetId(sheet.id)
                          setSheetRenameDraft(sheet.name)
                        }}
                      >
                        <Pencil size={11} />
                      </button>
                      {sheets.length > 1 && (
                        <button
                          type="button"
                          className="sheet-tab-icon-btn danger"
                          title={`"${sheet.name}" sayfasını sil`}
                          onClick={(e) => {
                            e.stopPropagation()
                            void handleDeleteSheet(sheet.id, sheet.name)
                          }}
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            )
          })}
        </div>

        <button
          type="button"
          className="add-sheet-btn"
          onClick={() => void handleAddSheet()}
          title="Mevcut sütun şablonuyla yeni gözlem sayfası ekle"
        >
          <Plus size={14} />
          <span>Yeni Sayfa</span>
        </button>
      </nav>

      {/* ALT DURUM ÇUBUĞU */}
      <footer className="status-bar">
        <div className="status-stats">
          <span>
            Sayfa: <strong>{activeSheet?.name ?? '—'}</strong> ({sheets.length})
          </span>
          <span>Kayıtlı Müşteri: {recordedCustomerCount}</span>
          <span>Toplam Kayıt: {cells.length}</span>
          <span>Sütun: {columns.length}</span>
        </div>
        <div className="status-hint">
          Boş hücreye tıkla → Anlık saat yaz · Dolu hücreye tıkla → Seç ve düzenle · Çift tıkla →
          Manuel saat gir
        </div>
      </footer>

      {/* SAYFAYI TEMİZLE EKSTRA ONAY MODALI */}
      {showClearModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-modal-title"
          onClick={handleCloseClearModal}
        >
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-icon-danger">
                <AlertTriangle size={22} />
              </div>
              <div className="modal-header-text">
                <h2 id="clear-modal-title" className="modal-title">
                  Tüm verileriniz silinecek, emin misiniz?
                </h2>
                <p className="modal-subtitle">Bu işlem geri alınamaz.</p>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={handleCloseClearModal}
                disabled={isClearing}
                aria-label="Kapat"
              >
                <X size={18} />
              </button>
            </div>

            <div className="modal-body">
              <p>Onayladığınızda aşağıdaki işlemler gerçekleştirilecektir:</p>
              <ul className="modal-list">
                <li>Tarayıcıda tutulan tüm çerezler (cookie) ve yerel önbellek temizlenir.</li>
                <li>Tüm gözlem sayfalarındaki zaman kayıtları ve sonradan eklenen sütunlar silinir.</li>
                <li>
                  Tablo varsayılan 5 sütun (<em>Sisteme Giriş, Kuyruğa Giriş, Kasa Giriş, Ödeme /
                  Sipariş Bitiş, Sipariş Teslim</em>) ve 5 boş satır ile sıfırdan açılır.
                </li>
                {syncStatus === 'realtime' && (
                  <li>
                    <strong>Canlı Senkron aktif:</strong> Supabase veritabanındaki mevcut kayıtlar
                    da sıfırlanır.
                  </li>
                )}
              </ul>

              <label className="modal-confirm-check">
                <input
                  type="checkbox"
                  checked={clearConfirmed}
                  disabled={isClearing}
                  onChange={(e) => setClearConfirmed(e.target.checked)}
                />
                <span>Tüm verilerimin ve çerezlerin kalıcı olarak silinmesini onaylıyorum.</span>
              </label>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="action-btn"
                onClick={handleCloseClearModal}
                disabled={isClearing}
              >
                Vazgeç
              </button>
              <button
                type="button"
                className="btn-danger-solid"
                disabled={!clearConfirmed || isClearing}
                onClick={() => void handleConfirmClearAll()}
              >
                <Trash2 size={14} />
                <span>{isClearing ? 'Temizleniyor...' : 'Evet, Tümünü Sil'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
