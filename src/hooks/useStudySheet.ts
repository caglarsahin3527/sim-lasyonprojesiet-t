import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  clearLocalWorkbookAndCookies,
  createDefaultWorkbook,
  createLocalId,
  DEFAULT_COLUMN_TITLES,
  DEFAULT_ROW_COUNT,
  DEFAULT_SHEET_NAME,
  getSavedActiveSheetId,
  loadLocalWorkbook,
  saveActiveSheetId,
  saveLocalWorkbook,
} from '../lib/storage'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { getCurrentTimeString } from '../lib/time'
import type { StudyCell, StudyColumn, StudyRow, StudySheet, SyncStatus } from '../types'

const BUFFER_EMPTY_ROWS = 4 // 5 varsayılan satırda 2. satıra veri girildiğinde 6. satır otomatik oluşur

function getNextDefaultSheetName(existingSheets: StudySheet[]): string {
  const used = new Set(existingSheets.map((s) => s.name.trim().toLowerCase()))
  let n = existingSheets.length + 1
  while (used.has(`gözlem ${n}`)) {
    n++
  }
  return `Gözlem ${n}`
}

export function useStudySheet() {
  const [sheets, setSheets] = useState<StudySheet[]>([])
  const [activeSheetId, setActiveSheetId] = useState<string | null>(null)
  const [allColumns, setAllColumns] = useState<StudyColumn[]>([])
  const [allRows, setAllRows] = useState<StudyRow[]>([])
  const [allCells, setAllCells] = useState<StudyCell[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(
    isSupabaseConfigured ? 'connecting' : 'local'
  )

  const sheetsRef = useRef<StudySheet[]>([])
  const activeSheetIdRef = useRef<string | null>(null)
  const allColumnsRef = useRef<StudyColumn[]>([])
  const allRowsRef = useRef<StudyRow[]>([])
  const allCellsRef = useRef<StudyCell[]>([])

  sheetsRef.current = sheets
  activeSheetIdRef.current = activeSheetId
  allColumnsRef.current = allColumns
  allRowsRef.current = allRows
  allCellsRef.current = allCells

  // Aktif sayfa görünümü (seçili sekmeye göre filtrelenmiş)
  const activeSheet = useMemo(
    () => sheets.find((s) => s.id === activeSheetId) ?? sheets[0] ?? null,
    [sheets, activeSheetId]
  )

  const resolvedActiveSheetId = activeSheet?.id ?? null

  const columns = useMemo(
    () =>
      allColumns
        .filter((c) => c.sheet_id === resolvedActiveSheetId)
        .sort((a, b) => a.position - b.position),
    [allColumns, resolvedActiveSheetId]
  )

  const rows = useMemo(
    () =>
      allRows
        .filter((r) => r.sheet_id === resolvedActiveSheetId)
        .sort((a, b) => a.row_number - b.row_number),
    [allRows, resolvedActiveSheetId]
  )

  const cells = useMemo(
    () => allCells.filter((c) => c.sheet_id === resolvedActiveSheetId),
    [allCells, resolvedActiveSheetId]
  )

  const cellMap = useMemo(() => {
    const map = new Map<string, StudyCell>()
    for (const cell of cells) {
      map.set(`${cell.row_id}:${cell.column_id}`, cell)
    }
    return map
  }, [cells])

  // Hem yerel modda hem Supabase modunda her değişikliği localStorage + cookie'ye yedekle
  useEffect(() => {
    if (loading || sheets.length === 0) return
    saveLocalWorkbook({
      sheets,
      columns: allColumns,
      rows: allRows,
      cells: allCells,
      activeSheetId: resolvedActiveSheetId,
      updatedAt: new Date().toISOString(),
    })
  }, [sheets, allColumns, allRows, allCells, resolvedActiveSheetId, loading])

  // Sekme aniden kapatıldığında son durumu garanti altına al
  useEffect(() => {
    const flushOnUnload = () => {
      if (sheetsRef.current.length === 0) return
      saveLocalWorkbook({
        sheets: sheetsRef.current,
        columns: allColumnsRef.current,
        rows: allRowsRef.current,
        cells: allCellsRef.current,
        activeSheetId: activeSheetIdRef.current,
        updatedAt: new Date().toISOString(),
      })
    }
    window.addEventListener('beforeunload', flushOnUnload)
    return () => window.removeEventListener('beforeunload', flushOnUnload)
  }, [])

  // Aktif sayfa silinirse veya geçersiz kalırsa ilk mevcut sayfaya geç
  useEffect(() => {
    if (sheets.length > 0 && (!activeSheetId || !sheets.some((s) => s.id === activeSheetId))) {
      const nextId = sheets[0].id
      setActiveSheetId(nextId)
      saveActiveSheetId(nextId)
    }
  }, [sheets, activeSheetId])

  const fetchAllFromSupabase = useCallback(async () => {
    if (!supabase) return

    const [sheetRes, colRes, rowRes, cellRes] = await Promise.all([
      supabase.from('study_sheets').select('*').order('position', { ascending: true }),
      supabase.from('study_columns').select('*').order('position', { ascending: true }),
      supabase.from('study_rows').select('*').order('row_number', { ascending: true }),
      supabase.from('study_cells').select('*'),
    ])

    if (sheetRes.error) throw sheetRes.error
    if (colRes.error) throw colRes.error
    if (rowRes.error) throw rowRes.error
    if (cellRes.error) throw cellRes.error

    let fetchedSheets = (sheetRes.data ?? []) as StudySheet[]
    let fetchedCols = (colRes.data ?? []) as StudyColumn[]
    let fetchedRows = (rowRes.data ?? []) as StudyRow[]
    const fetchedCells = (cellRes.data ?? []) as StudyCell[]

    // Hiç sayfa yoksa ilk varsayılan sayfayı oluştur
    if (fetchedSheets.length === 0) {
      const { data, error } = await supabase
        .from('study_sheets')
        .insert({ name: DEFAULT_SHEET_NAME, position: 1 })
        .select('*')
        .single()
      if (error) throw error
      if (data) {
        fetchedSheets = [data as StudySheet]
      }
    }

    const firstSheetId = fetchedSheets[0].id

    // İlk sayfada sütun yoksa varsayılan sütunları ekle
    const firstSheetCols = fetchedCols.filter((c) => c.sheet_id === firstSheetId)
    if (firstSheetCols.length === 0) {
      const seedCols = DEFAULT_COLUMN_TITLES.map((title, idx) => ({
        sheet_id: firstSheetId,
        title,
        position: idx + 1,
      }))
      const { data, error } = await supabase.from('study_columns').insert(seedCols).select('*')
      if (!error && data) {
        fetchedCols = [...fetchedCols, ...(data as StudyColumn[])].sort(
          (a, b) => a.position - b.position
        )
      }
    }

    // İlk sayfada 5'ten az satır varsa tamamla
    const firstSheetRows = fetchedRows.filter((r) => r.sheet_id === firstSheetId)
    if (firstSheetRows.length < DEFAULT_ROW_COUNT) {
      const existingNumbers = new Set(firstSheetRows.map((r) => r.row_number))
      const maxNum = firstSheetRows.reduce((m, r) => Math.max(m, r.row_number), 0)
      const toInsert: { sheet_id: string; row_number: number }[] = []
      let nextNum = maxNum === 0 ? 1 : maxNum + 1
      while (firstSheetRows.length + toInsert.length < DEFAULT_ROW_COUNT) {
        if (!existingNumbers.has(nextNum)) {
          toInsert.push({ sheet_id: firstSheetId, row_number: nextNum })
        }
        nextNum++
      }
      if (toInsert.length > 0) {
        const { data, error } = await supabase
          .from('study_rows')
          .upsert(toInsert, { onConflict: 'sheet_id,row_number' })
          .select('*')
        if (!error && data) {
          const merged = new Map<string, StudyRow>()
          for (const r of [...fetchedRows, ...(data as StudyRow[])]) {
            merged.set(r.id, r)
          }
          fetchedRows = Array.from(merged.values()).sort((a, b) => a.row_number - b.row_number)
        }
      }
    }

    const preferredId = activeSheetIdRef.current ?? getSavedActiveSheetId()
    const resolvedActive =
      (preferredId && fetchedSheets.some((s) => s.id === preferredId) && preferredId) ||
      fetchedSheets[0].id

    setSheets(fetchedSheets)
    setAllColumns(fetchedCols)
    setAllRows(fetchedRows)
    setAllCells(fetchedCells)
    setActiveSheetId(resolvedActive)
    saveActiveSheetId(resolvedActive)
  }, [])

  // İlk yükleme (anında yerel yedekten aç + Supabase varsa canlı senkronize et)
  useEffect(() => {
    const cached = loadLocalWorkbook()

    if (!isSupabaseConfigured || !supabase) {
      const wb = cached ?? createDefaultWorkbook()
      setSheets(wb.sheets)
      setAllColumns(wb.columns)
      setAllRows(wb.rows)
      setAllCells(wb.cells)
      setActiveSheetId(wb.activeSheetId ?? wb.sheets[0]?.id ?? null)
      setSyncStatus('local')
      setLoading(false)
      return
    }

    // Supabase beklenirken yerel önbelleği anında göster (sayfa kapanıp açıldığında veri kaybı hissi olmaz)
    if (cached) {
      setSheets(cached.sheets)
      setAllColumns(cached.columns)
      setAllRows(cached.rows)
      setAllCells(cached.cells)
      setActiveSheetId(cached.activeSheetId ?? cached.sheets[0]?.id ?? null)
      setLoading(false)
    }

    let isMounted = true

    const init = async () => {
      try {
        await fetchAllFromSupabase()
        if (isMounted) {
          setErrorMessage(null)
          setLoading(false)
        }
      } catch (err) {
        if (isMounted) {
          const msg = err instanceof Error ? err.message : 'Supabase bağlantı hatası'
          // Yerel önbellek bile yoksa varsayılan çalışma kitabını aç
          if (!cached) {
            const fallback = createDefaultWorkbook()
            setSheets(fallback.sheets)
            setAllColumns(fallback.columns)
            setAllRows(fallback.rows)
            setAllCells(fallback.cells)
            setActiveSheetId(fallback.activeSheetId)
          }
          setErrorMessage(
            `Veritabanına bağlanılamadı: ${msg}. Yerel yedek gösteriliyor; supabase/schema.sql (v2) dosyasını çalıştırdığınızdan emin olun.`
          )
          setSyncStatus('error')
          setLoading(false)
        }
      }
    }

    init()

    const channel = supabase
      .channel('study-workbook-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'study_sheets' },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const incoming = payload.new as StudySheet
            setSheets((prev) => {
              const filtered = prev.filter((s) => s.id !== incoming.id)
              return [...filtered, incoming].sort((a, b) => a.position - b.position)
            })
          } else if (payload.eventType === 'DELETE') {
            const oldSheet = payload.old as Partial<StudySheet>
            if (oldSheet.id) {
              setSheets((prev) => prev.filter((s) => s.id !== oldSheet.id))
              setAllColumns((prev) => prev.filter((c) => c.sheet_id !== oldSheet.id))
              setAllRows((prev) => prev.filter((r) => r.sheet_id !== oldSheet.id))
              setAllCells((prev) => prev.filter((cell) => cell.sheet_id !== oldSheet.id))
            }
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'study_columns' },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const incoming = payload.new as StudyColumn
            setAllColumns((prev) => {
              const filtered = prev.filter((c) => c.id !== incoming.id)
              return [...filtered, incoming].sort((a, b) => a.position - b.position)
            })
          } else if (payload.eventType === 'DELETE') {
            const oldCol = payload.old as Partial<StudyColumn>
            if (oldCol.id) {
              setAllColumns((prev) => prev.filter((c) => c.id !== oldCol.id))
              setAllCells((prev) => prev.filter((cell) => cell.column_id !== oldCol.id))
            }
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'study_rows' },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const incoming = payload.new as StudyRow
            setAllRows((prev) => {
              const filtered = prev.filter(
                (r) =>
                  r.id !== incoming.id &&
                  !(r.sheet_id === incoming.sheet_id && r.row_number === incoming.row_number)
              )
              return [...filtered, incoming].sort((a, b) => a.row_number - b.row_number)
            })
          } else if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as Partial<StudyRow>
            if (oldRow.id) {
              setAllRows((prev) => prev.filter((r) => r.id !== oldRow.id))
              setAllCells((prev) => prev.filter((cell) => cell.row_id !== oldRow.id))
            }
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'study_cells' },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const incoming = payload.new as StudyCell
            setAllCells((prev) => {
              const filtered = prev.filter(
                (c) =>
                  c.id !== incoming.id &&
                  !(c.row_id === incoming.row_id && c.column_id === incoming.column_id)
              )
              return [...filtered, incoming]
            })
          } else if (payload.eventType === 'DELETE') {
            const oldCell = payload.old as Partial<StudyCell>
            if (oldCell.id) {
              setAllCells((prev) => prev.filter((c) => c.id !== oldCell.id))
            }
          }
        }
      )
      .subscribe((status) => {
        if (!isMounted) return
        if (status === 'SUBSCRIBED') {
          setSyncStatus('realtime')
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setSyncStatus('error')
        }
      })

    return () => {
      isMounted = false
      supabase?.removeChannel(channel)
    }
  }, [fetchAllFromSupabase])

  // ==================== SAYFA (SHEET) İŞLEMLERİ ====================

  const selectSheet = useCallback((sheetId: string) => {
    setActiveSheetId(sheetId)
    saveActiveSheetId(sheetId)
  }, [])

  const addSheet = useCallback(async (customName?: string) => {
    const existingSheets = sheetsRef.current
    const sheetName = customName?.trim() || getNextDefaultSheetName(existingSheets)
    const nextPosition = existingSheets.reduce((m, s) => Math.max(m, s.position), 0) + 1

    // Yeni sayfa açılırken aktif sayfanın sütun şablonunu kopyala
    const currentSheetId = activeSheetIdRef.current
    const templateCols = allColumnsRef.current
      .filter((c) => c.sheet_id === currentSheetId)
      .sort((a, b) => a.position - b.position)
      .map((c) => c.title)
    const colTitles = templateCols.length > 0 ? templateCols : DEFAULT_COLUMN_TITLES

    if (!isSupabaseConfigured || !supabase) {
      const now = new Date().toISOString()
      const newSheetId = createLocalId()
      const newSheet: StudySheet = {
        id: newSheetId,
        name: sheetName,
        position: nextPosition,
        created_at: now,
      }
      const newCols: StudyColumn[] = colTitles.map((title, idx) => ({
        id: createLocalId(),
        sheet_id: newSheetId,
        title,
        position: idx + 1,
        created_at: now,
      }))
      const newRows: StudyRow[] = Array.from({ length: DEFAULT_ROW_COUNT }, (_, idx) => ({
        id: createLocalId(),
        sheet_id: newSheetId,
        row_number: idx + 1,
        created_at: now,
      }))

      setSheets((prev) => [...prev, newSheet])
      setAllColumns((prev) => [...prev, ...newCols])
      setAllRows((prev) => [...prev, ...newRows])
      setActiveSheetId(newSheetId)
      saveActiveSheetId(newSheetId)
      return newSheetId
    }

    const { data: createdSheet, error: sheetErr } = await supabase
      .from('study_sheets')
      .insert({ name: sheetName, position: nextPosition })
      .select('*')
      .single()

    if (sheetErr || !createdSheet) {
      setErrorMessage(sheetErr?.message ?? 'Yeni sayfa oluşturulamadı')
      return null
    }

    const savedSheet = createdSheet as StudySheet

    const [colRes, rowRes] = await Promise.all([
      supabase
        .from('study_columns')
        .insert(
          colTitles.map((title, idx) => ({
            sheet_id: savedSheet.id,
            title,
            position: idx + 1,
          }))
        )
        .select('*'),
      supabase
        .from('study_rows')
        .insert(
          Array.from({ length: DEFAULT_ROW_COUNT }, (_, idx) => ({
            sheet_id: savedSheet.id,
            row_number: idx + 1,
          }))
        )
        .select('*'),
    ])

    if (colRes.error) setErrorMessage(colRes.error.message)
    if (rowRes.error) setErrorMessage(rowRes.error.message)

    setSheets((prev) => {
      const filtered = prev.filter((s) => s.id !== savedSheet.id)
      return [...filtered, savedSheet].sort((a, b) => a.position - b.position)
    })

    if (colRes.data) {
      setAllColumns((prev) => {
        const merged = new Map<string, StudyColumn>()
        for (const c of [...prev, ...(colRes.data as StudyColumn[])]) {
          merged.set(c.id, c)
        }
        return Array.from(merged.values()).sort((a, b) => a.position - b.position)
      })
    }

    if (rowRes.data) {
      setAllRows((prev) => {
        const merged = new Map<string, StudyRow>()
        for (const r of [...prev, ...(rowRes.data as StudyRow[])]) {
          merged.set(r.id, r)
        }
        return Array.from(merged.values()).sort((a, b) => a.row_number - b.row_number)
      })
    }

    setActiveSheetId(savedSheet.id)
    saveActiveSheetId(savedSheet.id)
    return savedSheet.id
  }, [])

  const renameSheet = useCallback(async (sheetId: string, newName: string) => {
    const cleanName = newName.trim()
    if (!cleanName) return

    setSheets((prev) => prev.map((s) => (s.id === sheetId ? { ...s, name: cleanName } : s)))

    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase
        .from('study_sheets')
        .update({ name: cleanName })
        .eq('id', sheetId)
      if (error) setErrorMessage(error.message)
    }
  }, [])

  const deleteSheet = useCallback(async (sheetId: string) => {
    const currentSheets = sheetsRef.current
    if (currentSheets.length <= 1) return

    const idx = currentSheets.findIndex((s) => s.id === sheetId)
    const remaining = currentSheets.filter((s) => s.id !== sheetId)
    const fallbackSheet = remaining[Math.max(0, idx - 1)] ?? remaining[0]

    setSheets(remaining)
    setAllColumns((prev) => prev.filter((c) => c.sheet_id !== sheetId))
    setAllRows((prev) => prev.filter((r) => r.sheet_id !== sheetId))
    setAllCells((prev) => prev.filter((cell) => cell.sheet_id !== sheetId))

    if (activeSheetIdRef.current === sheetId && fallbackSheet) {
      setActiveSheetId(fallbackSheet.id)
      saveActiveSheetId(fallbackSheet.id)
    }

    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.from('study_sheets').delete().eq('id', sheetId)
      if (error) setErrorMessage(error.message)
    }
  }, [])

  const getSheetCellCount = useCallback((sheetId: string) => {
    return allCellsRef.current.filter((c) => c.sheet_id === sheetId && c.value.trim() !== '').length
  }, [])

  // ==================== SATIR / SÜTUN / HÜCRE İŞLEMLERİ (AKTİF SAYFA) ====================

  const ensureTrailingRows = useCallback(async (filledRowId: string, sheetId: string) => {
    const sheetRows = allRowsRef.current
      .filter((r) => r.sheet_id === sheetId)
      .sort((a, b) => a.row_number - b.row_number)

    const filledIdx = sheetRows.findIndex((r) => r.id === filledRowId)
    if (filledIdx === -1) return

    const neededTotal = Math.max(DEFAULT_ROW_COUNT, filledIdx + 1 + BUFFER_EMPTY_ROWS)
    const missingCount = neededTotal - sheetRows.length
    if (missingCount <= 0) return

    const maxRowNumber = sheetRows.reduce((m, r) => Math.max(m, r.row_number), 0)

    if (!isSupabaseConfigured || !supabase) {
      const newRows: StudyRow[] = Array.from({ length: missingCount }, (_, i) => ({
        id: createLocalId(),
        sheet_id: sheetId,
        row_number: maxRowNumber + i + 1,
      }))
      setAllRows((prev) => [...prev, ...newRows])
      return
    }

    const toInsert = Array.from({ length: missingCount }, (_, i) => ({
      sheet_id: sheetId,
      row_number: maxRowNumber + i + 1,
    }))

    const { data, error } = await supabase
      .from('study_rows')
      .upsert(toInsert, { onConflict: 'sheet_id,row_number' })
      .select('*')

    if (!error && data) {
      setAllRows((prev) => {
        const merged = new Map<string, StudyRow>()
        for (const r of [...prev, ...(data as StudyRow[])]) {
          merged.set(r.id, r)
        }
        return Array.from(merged.values()).sort((a, b) => a.row_number - b.row_number)
      })
    }
  }, [])

  const setCellValue = useCallback(
    async (rowId: string, columnId: string, rawValue: string) => {
      const sheetId = activeSheetIdRef.current
      if (!sheetId) return

      const value = rawValue.trim()

      if (value === '') {
        setAllCells((prev) =>
          prev.filter((c) => !(c.row_id === rowId && c.column_id === columnId))
        )
        if (isSupabaseConfigured && supabase) {
          const { error } = await supabase
            .from('study_cells')
            .delete()
            .eq('row_id', rowId)
            .eq('column_id', columnId)
          if (error) setErrorMessage(error.message)
        }
        return
      }

      const optimisticCell: StudyCell = {
        id:
          allCellsRef.current.find((c) => c.row_id === rowId && c.column_id === columnId)?.id ??
          createLocalId(),
        sheet_id: sheetId,
        row_id: rowId,
        column_id: columnId,
        value,
        updated_at: new Date().toISOString(),
      }

      setAllCells((prev) => {
        const filtered = prev.filter((c) => !(c.row_id === rowId && c.column_id === columnId))
        return [...filtered, optimisticCell]
      })

      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase
          .from('study_cells')
          .upsert(
            {
              sheet_id: sheetId,
              row_id: rowId,
              column_id: columnId,
              value,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'row_id,column_id' }
          )
          .select('*')
          .single()

        if (error) {
          setErrorMessage(error.message)
        } else if (data) {
          const saved = data as StudyCell
          setAllCells((prev) => {
            const filtered = prev.filter((c) => !(c.row_id === rowId && c.column_id === columnId))
            return [...filtered, saved]
          })
        }
      }

      await ensureTrailingRows(rowId, sheetId)
    },
    [ensureTrailingRows]
  )

  const stampCellNow = useCallback(
    async (rowId: string, columnId: string) => {
      const nowStr = getCurrentTimeString()
      await setCellValue(rowId, columnId, nowStr)
      return nowStr
    },
    [setCellValue]
  )

  const clearCell = useCallback(
    async (rowId: string, columnId: string) => {
      await setCellValue(rowId, columnId, '')
    },
    [setCellValue]
  )

  const addColumn = useCallback(async (title: string) => {
    const sheetId = activeSheetIdRef.current
    const cleanTitle = title.trim()
    if (!sheetId || !cleanTitle) return

    const sheetCols = allColumnsRef.current.filter((c) => c.sheet_id === sheetId)
    const nextPosition = sheetCols.reduce((max, c) => Math.max(max, c.position), 0) + 1

    if (!isSupabaseConfigured || !supabase) {
      const newCol: StudyColumn = {
        id: createLocalId(),
        sheet_id: sheetId,
        title: cleanTitle,
        position: nextPosition,
      }
      setAllColumns((prev) => [...prev, newCol])
      return
    }

    const { data, error } = await supabase
      .from('study_columns')
      .insert({ sheet_id: sheetId, title: cleanTitle, position: nextPosition })
      .select('*')
      .single()

    if (error) {
      setErrorMessage(error.message)
    } else if (data) {
      const saved = data as StudyColumn
      setAllColumns((prev) => {
        const filtered = prev.filter((c) => c.id !== saved.id)
        return [...filtered, saved].sort((a, b) => a.position - b.position)
      })
    }
  }, [])

  const renameColumn = useCallback(async (columnId: string, newTitle: string) => {
    const cleanTitle = newTitle.trim()
    if (!cleanTitle) return

    setAllColumns((prev) =>
      prev.map((col) => (col.id === columnId ? { ...col, title: cleanTitle } : col))
    )

    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase
        .from('study_columns')
        .update({ title: cleanTitle })
        .eq('id', columnId)
      if (error) setErrorMessage(error.message)
    }
  }, [])

  const deleteColumn = useCallback(async (columnId: string) => {
    setAllColumns((prev) => prev.filter((c) => c.id !== columnId))
    setAllCells((prev) => prev.filter((cell) => cell.column_id !== columnId))

    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.from('study_columns').delete().eq('id', columnId)
      if (error) setErrorMessage(error.message)
    }
  }, [])

  const deleteRow = useCallback(async (rowId: string) => {
    const sheetId = activeSheetIdRef.current
    if (!sheetId) return

    const remainingAll = allRowsRef.current.filter((r) => r.id !== rowId)
    const remainingSheetRows = remainingAll.filter((r) => r.sheet_id === sheetId)

    setAllRows(remainingAll)
    setAllCells((prev) => prev.filter((cell) => cell.row_id !== rowId))

    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.from('study_rows').delete().eq('id', rowId)
      if (error) setErrorMessage(error.message)
    }

    // Aktif sayfada minimum 5 satır kuralını koru
    if (remainingSheetRows.length < DEFAULT_ROW_COUNT) {
      const maxNum = remainingSheetRows.reduce((m, r) => Math.max(m, r.row_number), 0)
      const needed = DEFAULT_ROW_COUNT - remainingSheetRows.length
      if (!isSupabaseConfigured || !supabase) {
        const added: StudyRow[] = Array.from({ length: needed }, (_, i) => ({
          id: createLocalId(),
          sheet_id: sheetId,
          row_number: maxNum + i + 1,
        }))
        setAllRows((prev) => [...prev, ...added])
      } else {
        const toInsert = Array.from({ length: needed }, (_, i) => ({
          sheet_id: sheetId,
          row_number: maxNum + i + 1,
        }))
        const { data } = await supabase
          .from('study_rows')
          .upsert(toInsert, { onConflict: 'sheet_id,row_number' })
          .select('*')
        if (data) {
          setAllRows((prev) => {
            const merged = new Map<string, StudyRow>()
            for (const r of [...prev, ...(data as StudyRow[])]) {
              merged.set(r.id, r)
            }
            return Array.from(merged.values()).sort((a, b) => a.row_number - b.row_number)
          })
        }
      }
    }
  }, [])

  const addManualRow = useCallback(async () => {
    const sheetId = activeSheetIdRef.current
    if (!sheetId) return

    const sheetRows = allRowsRef.current.filter((r) => r.sheet_id === sheetId)
    const maxNum = sheetRows.reduce((m, r) => Math.max(m, r.row_number), 0)
    const nextNum = maxNum + 1

    if (!isSupabaseConfigured || !supabase) {
      setAllRows((prev) => [
        ...prev,
        { id: createLocalId(), sheet_id: sheetId, row_number: nextNum },
      ])
      return
    }

    const { data, error } = await supabase
      .from('study_rows')
      .upsert({ sheet_id: sheetId, row_number: nextNum }, { onConflict: 'sheet_id,row_number' })
      .select('*')
      .single()

    if (!error && data) {
      const saved = data as StudyRow
      setAllRows((prev) => {
        const filtered = prev.filter((r) => r.id !== saved.id)
        return [...filtered, saved].sort((a, b) => a.row_number - b.row_number)
      })
    }
  }, [])

  const resetActiveSheetMeasurements = useCallback(async () => {
    const sheetId = activeSheetIdRef.current
    if (!sheetId) return

    if (!isSupabaseConfigured || !supabase) {
      const freshRows: StudyRow[] = Array.from({ length: DEFAULT_ROW_COUNT }, (_, i) => ({
        id: createLocalId(),
        sheet_id: sheetId,
        row_number: i + 1,
      }))
      setAllRows((prev) => [...prev.filter((r) => r.sheet_id !== sheetId), ...freshRows])
      setAllCells((prev) => prev.filter((c) => c.sheet_id !== sheetId))
      return
    }

    // Yalnızca aktif sayfanın satırlarını (ve cascade ile hücrelerini) silip 1..5 yeniden oluştur
    const { error: delError } = await supabase
      .from('study_rows')
      .delete()
      .eq('sheet_id', sheetId)

    if (delError) {
      setErrorMessage(delError.message)
      return
    }

    const seedRows = Array.from({ length: DEFAULT_ROW_COUNT }, (_, i) => ({
      sheet_id: sheetId,
      row_number: i + 1,
    }))
    const { data, error: insError } = await supabase
      .from('study_rows')
      .insert(seedRows)
      .select('*')

    if (insError) {
      setErrorMessage(insError.message)
      return
    }

    setAllCells((prev) => prev.filter((c) => c.sheet_id !== sheetId))
    setAllRows((prev) => [
      ...prev.filter((r) => r.sheet_id !== sheetId),
      ...((data ?? []) as StudyRow[]),
    ])
  }, [])

  const clearAllDataAndCookies = useCallback(async () => {
    clearLocalWorkbookAndCookies()

    if (!isSupabaseConfigured || !supabase) {
      const fresh = createDefaultWorkbook()
      setSheets(fresh.sheets)
      setAllColumns(fresh.columns)
      setAllRows(fresh.rows)
      setAllCells(fresh.cells)
      setActiveSheetId(fresh.activeSheetId)
      setErrorMessage(null)
      return
    }

    try {
      // Tüm sayfaları sil (on delete cascade ile sütun, satır ve hücreler de silinir)
      const { error: delError } = await supabase
        .from('study_sheets')
        .delete()
        .not('id', 'is', null)

      if (delError) throw delError

      await fetchAllFromSupabase()
      setErrorMessage(null)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Veriler temizlenirken hata oluştu'
      const fresh = createDefaultWorkbook()
      setSheets(fresh.sheets)
      setAllColumns(fresh.columns)
      setAllRows(fresh.rows)
      setAllCells(fresh.cells)
      setActiveSheetId(fresh.activeSheetId)
      setErrorMessage(`Yerel veriler ve çerezler temizlendi, ancak veritabanı sıfırlanamadı: ${msg}`)
    }
  }, [fetchAllFromSupabase])

  return {
    sheets,
    activeSheet,
    activeSheetId: resolvedActiveSheetId,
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
    dismissError: () => setErrorMessage(null),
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
    resetActiveSheetMeasurements,
    clearAllDataAndCookies,
  }
}
