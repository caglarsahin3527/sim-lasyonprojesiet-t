export interface StudyColumn {
  id: string
  title: string
  position: number
  created_at?: string
}

export interface StudyRow {
  id: string
  row_number: number
  created_at?: string
}

export interface StudyCell {
  id: string
  row_id: string
  column_id: string
  value: string
  updated_at?: string
}

export interface SelectedCell {
  rowId: string
  columnId: string
}

export type SyncStatus = 'connecting' | 'realtime' | 'local' | 'error'
