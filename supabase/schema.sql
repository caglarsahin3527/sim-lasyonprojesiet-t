-- ============================================================
-- Zaman Etüdü (Simülasyon Veri Toplama) — Supabase SQL Şeması
-- Bu dosyanın tamamını Supabase SQL Editor'e yapıştırıp çalıştırın.
-- ============================================================

-- 1. Süreç Sütunları (Sağa doğru dinamik genişler)
create table if not exists public.study_columns (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  position integer not null,
  created_at timestamptz not null default now()
);

-- 2. Müşteri Satırları (Aşağı doğru dinamik genişler)
create table if not exists public.study_rows (
  id uuid primary key default gen_random_uuid(),
  row_number integer not null unique,
  created_at timestamptz not null default now()
);

-- 3. Hücre Zaman Damgaları (Satır x Sütun kesişimi)
create table if not exists public.study_cells (
  id uuid primary key default gen_random_uuid(),
  row_id uuid not null references public.study_rows(id) on delete cascade,
  column_id uuid not null references public.study_columns(id) on delete cascade,
  value text not null,
  updated_at timestamptz not null default now(),
  unique (row_id, column_id)
);

-- Realtime DELETE olaylarında tam kayıt bilgisi için
alter table public.study_columns replica identity full;
alter table public.study_rows replica identity full;
alter table public.study_cells replica identity full;

-- Row Level Security (Giriş/şifre olmadan direkt ekip erişimi)
alter table public.study_columns enable row level security;
alter table public.study_rows enable row level security;
alter table public.study_cells enable row level security;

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

-- Varsayılan başlangıç sütunları (yalnızca tablo boşsa eklenir)
insert into public.study_columns (title, position)
select v.title, v.position
from (
  values
    ('İşletmeye Giriş', 1),
    ('Kasa Giriş', 2),
    ('Ödeme / Sipariş Bitiş', 3),
    ('Sipariş Teslim', 4)
) as v(title, position)
where not exists (select 1 from public.study_columns);

-- Varsayılan 5 başlangıç satırı (yalnızca tablo boşsa eklenir)
insert into public.study_rows (row_number)
select gs
from generate_series(1, 5) as gs
where not exists (select 1 from public.study_rows);
