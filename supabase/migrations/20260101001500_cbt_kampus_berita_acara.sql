-- =====================================================================
-- CBT Kampus: Berita Acara Ujian (kop surat & penanda tangan dapat diatur)
-- Jalankan SETELAH cbt_kampus_ip_tampil.sql. Aman diulang.
--
--  report_settings : pengaturan GLOBAL (satu baris): kop surat, kota, penanda tangan bawaan.
--                    Dibaca semua staf, hanya ADMIN yang boleh mengubah.
--  exam_reports    : isi berita acara PER UJIAN (ruang, pengawas, catatan, penanda tangan).
--                    Dibaca & diisi semua staf.
-- =====================================================================

create table if not exists report_settings (
  id          smallint primary key default 1 check (id = 1),
  letterhead  jsonb not null default '{}'::jsonb,   -- logo kiri/kanan (data URL), baris teks, garis
  signers     jsonb not null default '[]'::jsonb,   -- penanda tangan bawaan
  city        text  not null default '',
  updated_at  timestamptz not null default now(),
  updated_by  uuid references profiles(id) on delete set null
);
insert into report_settings (id) values (1) on conflict (id) do nothing;

create table if not exists exam_reports (
  exam_id     uuid primary key references exams(id) on delete cascade,
  data        jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references profiles(id) on delete set null
);

alter table report_settings enable row level security;
alter table exam_reports    enable row level security;

drop policy if exists rs_read  on report_settings;
drop policy if exists rs_admin on report_settings;
create policy rs_read  on report_settings for select using (public.is_staff());
create policy rs_admin on report_settings for all
  using (public.current_role() = 'ADMIN') with check (public.current_role() = 'ADMIN');

drop policy if exists er_staff on exam_reports;
create policy er_staff on exam_reports for all
  using (public.is_staff()) with check (public.is_staff());

-- Isi updated_at / updated_by otomatis
create or replace function public.touch_report() returns trigger
language plpgsql security definer set search_path = public as $$
begin new.updated_at := now(); new.updated_by := auth.uid(); return new; end $$;

drop trigger if exists trg_touch_rs on report_settings;
create trigger trg_touch_rs before insert or update on report_settings for each row execute function public.touch_report();
drop trigger if exists trg_touch_er on exam_reports;
create trigger trg_touch_er before insert or update on exam_reports for each row execute function public.touch_report();

grant select, insert, update, delete on report_settings, exam_reports to authenticated;

notify pgrst, 'reload schema';
