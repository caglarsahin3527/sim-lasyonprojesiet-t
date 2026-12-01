-- ============================================================
-- Zaman Etüdü (Simülasyon Veri Toplama) — Supabase SQL Şeması (v2 - Çoklu Sayfa)
-- Bu dosyanın tamamını Supabase SQL Editor'e yapıştırıp çalıştırın.
-- Hem sıfırdan kurulumda hem de v1 şemasından yükseltmede güvenle çalışır.
-- ============================================================

-- 1. Gözlem Sayfaları (Excel sekmeleri gibi: Gözlem 1, Gözlem 2, ...)
create table if not exists public.study_sheets (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  position integer not null,
  created_at timestamptz not null default now()
);

-- 2. Süreç Sütunları (Her sayfanın kendi sütunları vardır)
create table if not exists public.study_columns (
  id uuid primary key default gen_random_uuid(),
  sheet_id uuid references public.study_sheets(id) on delete cascade,
  title text not null,
  position integer not null,
  created_at timestamptz not null default now()
);

-- 3. Müşteri Satırları (Her sayfanın kendi 1..N müşteri satırları vardır)
create table if not exists public.study_rows (
  id uuid primary key default gen_random_uuid(),
  sheet_id uuid references public.study_sheets(id) on delete cascade,
  row_number integer not null,
  created_at timestamptz not null default now()
);

-- 4. Hücre Zaman Damgaları (Satır x Sütun kesişimi)
create table if not exists public.study_cells (
  id uuid primary key default gen_random_uuid(),
  sheet_id uuid references public.study_sheets(id) on delete cascade,
  row_id uuid not null references public.study_rows(id) on delete cascade,
  column_id uuid not null references public.study_columns(id) on delete cascade,
  value text not null,
  updated_at timestamptz not null default now(),
  unique (row_id, column_id)
);

-- ============================================================
-- v1 -> v2 Güvenli Yükseltme (Mevcut tabloları veri kaybı olmadan sheet_id'ye bağlar)
-- ============================================================
do $$
declare
  default_sheet_id uuid;
begin
  -- En az bir varsayılan sayfa olsun
  select id into default_sheet_id
  from public.study_sheets
  order by position asc, created_at asc
  limit 1;

  if default_sheet_id is null then
    insert into public.study_sheets (name, position)
    values ('Gözlem 1', 1)
    returning id into default_sheet_id;
  end if;

  -- study_columns.sheet_id
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'study_columns' and column_name = 'sheet_id'
  ) then
    alter table public.study_columns
      add column sheet_id uuid references public.study_sheets(id) on delete cascade;
  end if;
  update public.study_columns set sheet_id = default_sheet_id where sheet_id is null;
  alter table public.study_columns alter column sheet_id set not null;

  -- study_rows.sheet_id
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'study_rows' and column_name = 'sheet_id'
  ) then
    alter table public.study_rows
      add column sheet_id uuid references public.study_sheets(id) on delete cascade;
  end if;
  update public.study_rows set sheet_id = default_sheet_id where sheet_id is null;
  alter table public.study_rows alter column sheet_id set not null;

  -- Eski tekil unique(row_number) kısıtını kaldırıp unique(sheet_id, row_number) ekle
  if exists (
    select 1 from pg_constraint
    where conname = 'study_rows_row_number_key'
      and conrelid = 'public.study_rows'::regclass
  ) then
    alter table public.study_rows drop constraint study_rows_row_number_key;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'study_rows_sheet_id_row_number_key'
      and conrelid = 'public.study_rows'::regclass
  ) then
    alter table public.study_rows
      add constraint study_rows_sheet_id_row_number_key unique (sheet_id, row_number);
  end if;

  -- study_cells.sheet_id
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'study_cells' and column_name = 'sheet_id'
  ) then
    alter table public.study_cells
      add column sheet_id uuid references public.study_sheets(id) on delete cascade;
  end if;
  update public.study_cells c
    set sheet_id = coalesce(
      (select r.sheet_id from public.study_rows r where r.id = c.row_id),
      default_sheet_id
    )
    where c.sheet_id is null;
  alter table public.study_cells alter column sheet_id set not null;

  -- Varsayılan sayfa için sütun yoksa başlangıç sütunlarını ekle
  if not exists (select 1 from public.study_columns where sheet_id = default_sheet_id) then
    insert into public.study_columns (sheet_id, title, position)
    values
      (default_sheet_id, 'Sisteme Giriş', 1),
      (default_sheet_id, 'Kuyruğa Giriş', 2),
      (default_sheet_id, 'Kasa Giriş', 3),
      (default_sheet_id, 'Ödeme / Sipariş Bitiş', 4),
      (default_sheet_id, 'Sipariş Teslim', 5);
  end if;

  -- Varsayılan sayfa için satır yoksa başlangıç 5 satırı ekle
  if not exists (select 1 from public.study_rows where sheet_id = default_sheet_id) then
    insert into public.study_rows (sheet_id, row_number)
    select default_sheet_id, gs
    from generate_series(1, 5) as gs;
  end if;
end $$;

-- Performans indeksleri
create index if not exists idx_study_columns_sheet_id on public.study_columns(sheet_id);
create index if not exists idx_study_rows_sheet_id on public.study_rows(sheet_id);
create index if not exists idx_study_cells_sheet_id on public.study_cells(sheet_id);

-- Realtime DELETE olaylarında tam kayıt bilgisi için
alter table public.study_sheets replica identity full;
alter table public.study_columns replica identity full;
alter table public.study_rows replica identity full;
alter table public.study_cells replica identity full;

-- Row Level Security (Giriş/şifre olmadan direkt ekip erişimi)
alter table public.study_sheets enable row level security;
alter table public.study_columns enable row level security;
alter table public.study_rows enable row level security;
alter table public.study_cells enable row level security;

drop policy if exists "Public full access on study_sheets" on public.study_sheets;
create policy "Public full access on study_sheets"
  on public.study_sheets for all
  using (true)
  with check (true);

drop policy if exists "Public full access on study_columns" on public.study_columns;
create policy "Public full access on study_columns"
  on public.study_columns for all
  using (true)
  with check (true);

drop policy if exists "Public full access on study_rows" on public.study_rows;
create policy "Public full access on study_rows"
  on public.study_rows for all
  using (true)
  with check (true);

drop policy if exists "Public full access on study_cells" on public.study_cells;
create policy "Public full access on study_cells"
  on public.study_cells for all
  using (true)
  with check (true);

-- Supabase Realtime yayınını aktif et
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'study_sheets'
  ) then
    alter publication supabase_realtime add table public.study_sheets;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'study_columns'
  ) then
    alter publication supabase_realtime add table public.study_columns;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'study_rows'
  ) then
    alter publication supabase_realtime add table public.study_rows;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'study_cells'
  ) then
    alter publication supabase_realtime add table public.study_cells;
  end if;
end $$;
