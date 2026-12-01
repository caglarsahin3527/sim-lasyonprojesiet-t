export interface StudySheet {
  id: string
  name: string
  position: number
  created_at?: string
}

export interface StudyColumn {
  id: string
  sheet_id: string
  title: string
  position: number
  created_at?: string
}

export interface StudyRow {
  id: string
  sheet_id: string
  row_number: number
  created_at?: string
}

export interface StudyCell {
  id: string
  sheet_id: string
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
