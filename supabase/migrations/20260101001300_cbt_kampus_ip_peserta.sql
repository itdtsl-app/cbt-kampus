-- =====================================================================
-- CBT Kampus: pemantauan alamat IP peserta saat ujian
-- Jalankan SETELAH cbt_kampus_dashboard.sql. Aman diulang.
--
-- Cara kerja: Nginx mengirim IP asli klien lewat header X-Client-IP;
-- PostgREST meneruskannya ke database (current_setting('request.headers')).
-- IP dicatat saat peserta memulai ujian dan setiap detak jantung (15 detik).
-- =====================================================================

-- ---------- Penyimpanan ----------
alter table exam_participants add column if not exists client_ip text;
alter table exam_participants add column if not exists ip_changes smallint not null default 0;

create table if not exists participant_ips (
  participant_id uuid not null references exam_participants(id) on delete cascade,
  ip text not null,
  first_seen timestamptz not null default now(),
  primary key (participant_id, ip)
);
create index if not exists participant_ips_ip_idx on participant_ips (ip);

alter table participant_ips enable row level security;
drop policy if exists pips_staff on participant_ips;
create policy pips_staff on participant_ips for select using (public.is_staff());

-- ---------- Membaca IP klien dari header permintaan ----------
-- Urutan: X-Client-IP (diisi Nginx, tidak bisa dipalsukan klien) -> X-Forwarded-For -> X-Real-IP.
create or replace function public.client_ip()
returns text language plpgsql stable set search_path = public as $$
declare h json; v text;
begin
  begin
    h := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    return null;
  end;
  if h is null then return null; end if;
  v := coalesce(nullif(btrim(h ->> 'x-client-ip'), ''),
                nullif(btrim(split_part(coalesce(h ->> 'x-forwarded-for', ''), ',', 1)), ''),
                nullif(btrim(h ->> 'x-real-ip'), ''));
  if v is null then return null; end if;
  begin
    return host(v::inet);          -- membuang port/format aneh; menolak teks bukan IP
  exception when others then
    return null;
  end;
end $$;

-- ---------- Catat IP peserta (dipanggil dari fungsi lain; bukan untuk klien) ----------
create or replace function public.note_client_ip(p_participant uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_ip text := public.client_ip(); v_prev text;
begin
  if v_ip is null then return; end if;
  select ep.client_ip into v_prev from exam_participants ep where ep.id = p_participant;
  if v_prev is not distinct from v_ip then return; end if;   -- tidak berubah: tanpa tulis
  insert into participant_ips (participant_id, ip) values (p_participant, v_ip)
    on conflict (participant_id, ip) do nothing;
  update exam_participants ep
     set client_ip = v_ip,
         ip_changes = case when v_prev is null then 0 else least(ep.ip_changes + 1, 32000) end
   where ep.id = p_participant;
end $$;
revoke all on function public.note_client_ip(uuid) from public, anon, authenticated;

-- ---------- RPC untuk klien: catat IP sesaat setelah ujian dimulai ----------
create or replace function public.record_client_ip(p_participant uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from exam_participants where id = p_participant and student_id = auth.uid()) then
    perform public.note_client_ip(p_participant);
  end if;
end $$;
revoke all on function public.record_client_ip(uuid) from public, anon;
grant execute on function public.record_client_ip(uuid) to authenticated;

-- ---------- Diagnostik: IP yang terbaca server untuk permintaan ini ----------
create or replace function public.my_client_ip()
returns text language sql stable security definer set search_path = public as $$
  select public.client_ip()
$$;
revoke all on function public.my_client_ip() from public, anon;
grant execute on function public.my_client_ip() to authenticated;

-- ---------- Detak jantung: sama seperti versi tahap 4 + catat IP ----------
create or replace function public.heartbeat(p_participant uuid, p_session text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v exam_participants;
begin
  select * into v from exam_participants where id = p_participant and student_id = auth.uid();
  if not found then raise exception 'Peserta tidak valid'; end if;
  if v.status = 'BERLANGSUNG' and v.active_session is not distinct from p_session then
    update exam_participants set last_seen = now() where id = v.id;
    perform public.note_client_ip(v.id);
    if now() > v.deadline_at + interval '10 seconds' then
      perform public.grade_participant(v.id, 'WAKTU_HABIS');
      select * into v from exam_participants where id = p_participant;
    end if;
  end if;
  return jsonb_build_object('status', v.status, 'deadline_at', v.deadline_at, 'server_now', now(),
                            'session_ok', v.active_session is not distinct from p_session or v.status <> 'BERLANGSUNG',
                            'violation_count', v.violation_count);
end $$;

-- ---------- Monitor staf: tambah kolom IP ----------
drop function if exists public.exam_monitor(uuid);
create function public.exam_monitor(p_exam uuid)
returns table (participant_id uuid, nim text, full_name text, attempt_no smallint, status part_status,
               violation_count smallint, answered int, total int, started_at timestamptz,
               last_seen timestamptz, deadline_at timestamptz, server_now timestamptz,
               client_ip text, ip_changes smallint, ip_shared int, ip_history text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'Akses ditolak'; end if;
  return query
  select p.id, pr.nim_nip, pr.full_name, p.attempt_no, p.status, p.violation_count,
         (select count(*)::int from answers a where a.participant_id = p.id
            and a.answer is not null and a.answer <> 'null'::jsonb and a.answer <> '""'::jsonb),
         coalesce(jsonb_array_length(p.question_order), 0),
         p.started_at, p.last_seen, p.deadline_at, now(),
         p.client_ip, p.ip_changes,
         case when p.client_ip is null then 0 else
           (select count(*)::int from exam_participants o
             where o.exam_id = p.exam_id and o.id <> p.id and o.client_ip = p.client_ip
               and o.status in ('BERLANGSUNG', 'TERKUNCI')) end,
         (select string_agg(i.ip, ', ' order by i.first_seen) from participant_ips i where i.participant_id = p.id)
  from exam_participants p join profiles pr on pr.id = p.student_id
  where p.exam_id = p_exam order by pr.full_name, p.attempt_no;
end $$;
revoke all on function public.exam_monitor(uuid) from public, anon;
grant execute on function public.exam_monitor(uuid) to authenticated;

notify pgrst, 'reload schema';
