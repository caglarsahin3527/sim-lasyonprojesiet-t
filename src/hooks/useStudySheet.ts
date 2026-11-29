import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { getCurrentTimeString } from '../lib/time'
import type { StudyCell, StudyColumn, StudyRow, SyncStatus } from '../types'

const DEFAULT_ROW_COUNT = 5
const BUFFER_EMPTY_ROWS = 4 // 5 varsayılan satırda 2. satıra veri girildiğinde 6. satır otomatik oluşur
const LOCAL_STORAGE_KEY = 'zaman-etudu-local-v1'

const DEFAULT_COLUMN_TITLES = [
  'İşletmeye Giriş',
  'Kasa Giriş',
  'Ödeme / Sipariş Bitiş',
  'Sipariş Teslim',
]

function createLocalId(): string {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

interface LocalSnapshot {
  columns: StudyColumn[]
  rows: StudyRow[]
  cells: StudyCell[]
}

function loadLocalSnapshot(): LocalSnapshot {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as LocalSnapshot
      if (Array.isArray(parsed.columns) && Array.isArray(parsed.rows) && Array.isArray(parsed.cells)) {
        return parsed
      }
    }
  } catch {
    // Bozuk localStorage durumunda varsayılan veri oluştur
  }

  const columns: StudyColumn[] = DEFAULT_COLUMN_TITLES.map((title, i) => ({
    id: createLocalId(),
    title,
    position: i + 1,
  }))
  const rows: StudyRow[] = Array.from({ length: DEFAULT_ROW_COUNT }, (_, i) => ({
    id: createLocalId(),
    row_number: i + 1,
  }))
  return { columns, rows, cells: [] }
}

function saveLocalSnapshot(snapshot: LocalSnapshot): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(snapshot))
  } catch {
    // Depolama kotası aşılırsa sessizce geç
  }
}

export function useStudySheet() {
  const [columns, setColumns] = useState<StudyColumn[]>([])
  const [rows, setRows] = useState<StudyRow[]>([])
  const [cells, setCells] = useState<StudyCell[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(
    isSupabaseConfigured ? 'connecting' : 'local'
  )

  const rowsRef = useRef<StudyRow[]>([])
  const columnsRef = useRef<StudyColumn[]>([])
  const cellsRef = useRef<StudyCell[]>([])

  rowsRef.current = rows
  columnsRef.current = columns
  cellsRef.current = cells

  // Yerel modda değişiklikleri localStorage'a yaz
  useEffect(() => {
    if (!isSupabaseConfigured && !loading) {
      saveLocalSnapshot({ columns, rows, cells })
    }
  }, [columns, rows, cells, loading])

  const cellMap = useMemo(() => {
    const map = new Map<string, StudyCell>()
    for (const cell of cells) {
      map.set(`${cell.row_id}:${cell.column_id}`, cell)
    }
    return map
  }, [cells])

  const fetchAllFromSupabase = useCallback(async () => {
    if (!supabase) return

    const [colRes, rowRes, cellRes] = await Promise.all([
      supabase.from('study_columns').select('*').order('position', { ascending: true }),
      supabase.from('study_rows').select('*').order('row_number', { ascending: true }),
      supabase.from('study_cells').select('*'),
    ])

    if (colRes.error) throw colRes.error
    if (rowRes.error) throw rowRes.error
    if (cellRes.error) throw cellRes.error

    let fetchedCols = (colRes.data ?? []) as StudyColumn[]
    let fetchedRows = (rowRes.data ?? []) as StudyRow[]
    const fetchedCells = (cellRes.data ?? []) as StudyCell[]

    // Tablo tamamen boşsa varsayılan sütunları ve 5 satırı oluştur
    if (fetchedCols.length === 0) {
      const seedCols = DEFAULT_COLUMN_TITLES.map((title, idx) => ({
        title,
        position: idx + 1,
      }))
      const { data, error } = await supabase.from('study_columns').insert(seedCols).select('*')
      if (!error && data) {
        fetchedCols = (data as StudyColumn[]).sort((a, b) => a.position - b.position)
      }
    }

    if (fetchedRows.length < DEFAULT_ROW_COUNT) {
      const existingNumbers = new Set(fetchedRows.map((r) => r.row_number))
      const maxNum = fetchedRows.reduce((m, r) => Math.max(m, r.row_number), 0)
      const toInsert: { row_number: number }[] = []
      let nextNum = maxNum === 0 ? 1 : maxNum + 1
      while (fetchedRows.length + toInsert.length < DEFAULT_ROW_COUNT) {
        if (!existingNumbers.has(nextNum)) {
          toInsert.push({ row_number: nextNum })
        }
        nextNum++
      }
      if (toInsert.length > 0) {
        const { data, error } = await supabase
          .from('study_rows')
          .upsert(toInsert, { onConflict: 'row_number' })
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

    setColumns(fetchedCols)
    setRows(fetchedRows)
    setCells(fetchedCells)
  }, [])

  // İlk yükleme + Supabase Realtime aboneliği
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      const snap = loadLocalSnapshot()
      setColumns(snap.columns)
      setRows(snap.rows)
      setCells(snap.cells)
      setSyncStatus('local')
      setLoading(false)
      return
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
          setErrorMessage(
            `Veritabanına bağlanılamadı: ${msg}. supabase/schema.sql dosyasını çalıştırdığınızdan emin olun.`
          )
          setSyncStatus('error')
          setLoading(false)
        }
      }
    }

    init()

    const channel = supabase
      .channel('study-sheet-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'study_columns' },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const incoming = payload.new as StudyColumn
            setColumns((prev) => {
              const filtered = prev.filter((c) => c.id !== incoming.id)
              return [...filtered, incoming].sort((a, b) => a.position - b.position)
            })
          } else if (payload.eventType === 'DELETE') {
            const oldCol = payload.old as Partial<StudyColumn>
            if (oldCol.id) {
              setColumns((prev) => prev.filter((c) => c.id !== oldCol.id))
              setCells((prev) => prev.filter((cell) => cell.column_id !== oldCol.id))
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
            setRows((prev) => {
              const filtered = prev.filter((r) => r.id !== incoming.id && r.row_number !== incoming.row_number)
              return [...filtered, incoming].sort((a, b) => a.row_number - b.row_number)
            })
          } else if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as Partial<StudyRow>
            if (oldRow.id) {
              setRows((prev) => prev.filter((r) => r.id !== oldRow.id))
              setCells((prev) => prev.filter((cell) => cell.row_id !== oldRow.id))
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
            setCells((prev) => {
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
              setCells((prev) => prev.filter((c) => c.id !== oldCell.id))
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

  /**
   * Veri girildiğinde satırların aşağı doğru otomatik genişlemesini sağlar.
   * Örnek: 5 varsayılan satır varken 2. satıra veri girildiğinde 6. satır otomatik eklenir.
   */
  const ensureTrailingRows = useCallback(async (filledRowId: string) => {
    const currentRows = rowsRef.current
    const filledIdx = currentRows.findIndex((r) => r.id === filledRowId)
    if (filledIdx === -1) return

    const neededTotal = Math.max(DEFAULT_ROW_COUNT, filledIdx + 1 + BUFFER_EMPTY_ROWS)
    const missingCount = neededTotal - currentRows.length
    if (missingCount <= 0) return

    const maxRowNumber = currentRows.reduce((m, r) => Math.max(m, r.row_number), 0)

    if (!isSupabaseConfigured || !supabase) {
      const newRows: StudyRow[] = Array.from({ length: missingCount }, (_, i) => ({
        id: createLocalId(),
        row_number: maxRowNumber + i + 1,
      }))
      setRows((prev) => [...prev, ...newRows])
      return
    }

    const toInsert = Array.from({ length: missingCount }, (_, i) => ({
      row_number: maxRowNumber + i + 1,
    }))

    const { data, error } = await supabase
      .from('study_rows')
      .upsert(toInsert, { onConflict: 'row_number' })
      .select('*')

    if (!error && data) {
      setRows((prev) => {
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
      const value = rawValue.trim()

      if (value === '') {
        // Hücreyi temizle
        setCells((prev) => prev.filter((c) => !(c.row_id === rowId && c.column_id === columnId)))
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
          cellsRef.current.find((c) => c.row_id === rowId && c.column_id === columnId)?.id ??
          createLocalId(),
        row_id: rowId,
        column_id: columnId,
        value,
        updated_at: new Date().toISOString(),
      }

      // Anında ekrana yansıt (0ms tepki)
      setCells((prev) => {
        const filtered = prev.filter((c) => !(c.row_id === rowId && c.column_id === columnId))
        return [...filtered, optimisticCell]
      })

      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase
          .from('study_cells')
          .upsert(
            {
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
          setCells((prev) => {
            const filtered = prev.filter((c) => !(c.row_id === rowId && c.column_id === columnId))
            return [...filtered, saved]
          })
        }
      }

      await ensureTrailingRows(rowId)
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
    const cleanTitle = title.trim()
    if (!cleanTitle) return

    const nextPosition =
      columnsRef.current.reduce((max, c) => Math.max(max, c.position), 0) + 1

    if (!isSupabaseConfigured || !supabase) {
      const newCol: StudyColumn = {
        id: createLocalId(),
        title: cleanTitle,
        position: nextPosition,
      }
      setColumns((prev) => [...prev, newCol])
      return
    }

    const { data, error } = await supabase
      .from('study_columns')
      .insert({ title: cleanTitle, position: nextPosition })
      .select('*')
      .single()

    if (error) {
      setErrorMessage(error.message)
    } else if (data) {
      const saved = data as StudyColumn
      setColumns((prev) => {
        const filtered = prev.filter((c) => c.id !== saved.id)
        return [...filtered, saved].sort((a, b) => a.position - b.position)
      })
    }
  }, [])

  const renameColumn = useCallback(async (columnId: string, newTitle: string) => {
    const cleanTitle = newTitle.trim()
    if (!cleanTitle) return

    setColumns((prev) =>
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
    setColumns((prev) => prev.filter((c) => c.id !== columnId))
    setCells((prev) => prev.filter((cell) => cell.column_id !== columnId))

    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.from('study_columns').delete().eq('id', columnId)
      if (error) setErrorMessage(error.message)
    }
  }, [])

  const deleteRow = useCallback(async (rowId: string) => {
    const remaining = rowsRef.current.filter((r) => r.id !== rowId)
    setRows(remaining)
    setCells((prev) => prev.filter((cell) => cell.row_id !== rowId))

    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.from('study_rows').delete().eq('id', rowId)
      if (error) setErrorMessage(error.message)
    }

    // Minimum 5 satır kuralını koru
    if (remaining.length < DEFAULT_ROW_COUNT) {
      const maxNum = remaining.reduce((m, r) => Math.max(m, r.row_number), 0)
      const needed = DEFAULT_ROW_COUNT - remaining.length
      if (!isSupabaseConfigured || !supabase) {
        const added: StudyRow[] = Array.from({ length: needed }, (_, i) => ({
          id: createLocalId(),
          row_number: maxNum + i + 1,
        }))
        setRows((prev) => [...prev, ...added])
      } else {
        const toInsert = Array.from({ length: needed }, (_, i) => ({
          row_number: maxNum + i + 1,
        }))
        const { data } = await supabase
          .from('study_rows')
          .upsert(toInsert, { onConflict: 'row_number' })
          .select('*')
        if (data) {
          setRows((prev) => {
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
    const maxNum = rowsRef.current.reduce((m, r) => Math.max(m, r.row_number), 0)
    const nextNum = maxNum + 1

    if (!isSupabaseConfigured || !supabase) {
      setRows((prev) => [...prev, { id: createLocalId(), row_number: nextNum }])
      return
    }

    const { data, error } = await supabase
      .from('study_rows')
      .upsert({ row_number: nextNum }, { onConflict: 'row_number' })
      .select('*')
      .single()

    if (!error && data) {
      const saved = data as StudyRow
      setRows((prev) => {
        const filtered = prev.filter((r) => r.id !== saved.id)
        return [...filtered, saved].sort((a, b) => a.row_number - b.row_number)
      })
    }
  }, [])

  const resetAllMeasurements = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) {
      const freshRows: StudyRow[] = Array.from({ length: DEFAULT_ROW_COUNT }, (_, i) => ({
        id: createLocalId(),
        row_number: i + 1,
      }))
      setRows(freshRows)
      setCells([])
      return
    }

    // Tüm satırları (ve cascade ile hücreleri) silip 1..5 yeniden oluştur
    const { error: delError } = await supabase
      .from('study_rows')
      .delete()
      .gte('row_number', 0)

    if (delError) {
      setErrorMessage(delError.message)
      return
    }

    const seedRows = Array.from({ length: DEFAULT_ROW_COUNT }, (_, i) => ({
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

    setCells([])
    setRows(((data ?? []) as StudyRow[]).sort((a, b) => a.row_number - b.row_number))
  }, [])

  return {
    columns,
    rows,
    cells,
    cellMap,
    loading,
    errorMessage,
    syncStatus,
    dismissError: () => setErrorMessage(null),
    stampCellNow,
    setCellValue,
    clearCell,
    addColumn,
    renameColumn,
    deleteColumn,
    deleteRow,
    addManualRow,
    resetAllMeasurements,
  }
}
