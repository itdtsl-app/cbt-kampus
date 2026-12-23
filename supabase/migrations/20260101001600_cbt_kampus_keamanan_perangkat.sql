-- =====================================================================
-- CBT Kampus: keamanan perangkat & IP
-- Jalankan SETELAH cbt_kampus_berita_acara.sql. Aman diulang.
--
--  1. Satu akun mahasiswa = satu perangkat aktif (kunci login, dengan denyut 30 dtk)
--  2. Sesi ujian terikat ke IP pertama; IP berubah -> ditolak sampai di-reset pengawas
--  3. IP yang sama tidak boleh dipakai dua peserta yang sedang mengerjakan ujian yang sama
--  4. Pengawas/dosen/admin dapat mereset perangkat & IP (dicatat di riwayat)
--  Mode per ujian (exams.ip_policy): BLOCK (tegas) | WARN (hanya catat) | OFF
-- =====================================================================

-- ---------- Kolom & tabel ----------
alter table exams             add column if not exists ip_policy text not null default 'BLOCK';
alter table exams             drop constraint if exists exams_ip_policy_chk;
alter table exams             add constraint exams_ip_policy_chk check (ip_policy in ('BLOCK', 'WARN', 'OFF'));
alter table exam_participants add column if not exists bound_ip text;
alter table profiles          add column if not exists active_device text;
alter table profiles          add column if not exists device_seen timestamptz;
alter table profiles          add column if not exists device_ip text;

create table if not exists device_settings (
  id            smallint primary key default 1 check (id = 1),
  login_lock    boolean not null default true,      -- satu perangkat aktif per akun mahasiswa
  stale_seconds int     not null default 120        -- perangkat dianggap sudah tidak aktif setelah ini
);
insert into device_settings (id) values (1) on conflict (id) do nothing;
alter table device_settings enable row level security;
drop policy if exists ds_read  on device_settings;
drop policy if exists ds_admin on device_settings;
create policy ds_read  on device_settings for select using (public.is_staff());
create policy ds_admin on device_settings for all using (public.current_role() = 'ADMIN') with check (public.current_role() = 'ADMIN');

create table if not exists device_events (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  exam_id     uuid references exams(id) on delete cascade,
  student_id  uuid references profiles(id) on delete cascade,
  kind        text not null,            -- IP_DUP | IP_CHANGED | LOGIN_BLOCKED | RESET
  ip          text,
  detail      text,
  actor       uuid references profiles(id) on delete set null
);
create index if not exists device_events_time_idx on device_events (created_at desc);
alter table device_events enable row level security;
drop policy if exists de_staff on device_events;
create policy de_staff on device_events for select using (public.is_staff());

create or replace function public.log_device_event(p_exam uuid, p_student uuid, p_kind text, p_ip text, p_detail text, p_actor uuid default null)
returns void language sql security definer set search_path = public as $$
  insert into device_events (exam_id, student_id, kind, ip, detail, actor) values (p_exam, p_student, p_kind, p_ip, p_detail, p_actor)
$$;
revoke all on function public.log_device_event(uuid, uuid, text, text, text, uuid) from public, anon, authenticated;

-- ---------- Pemeriksaan IP ----------
-- Hasil: NULL = lolos; 'IP_CHANGED' = IP beda dari IP terikat; 'IP_DUP' = IP dipakai peserta lain yang sedang aktif.
-- IP tidak terbaca (header kosong) -> tidak menolak (agar tidak mengunci semua peserta bila Nginx salah atur).
create or replace function public.ip_check(p_exam uuid, p_student uuid, p_bound text)
returns text language plpgsql stable security definer set search_path = public as $$
declare pol text; cur text := public.client_ip();
begin
  select ip_policy into pol from exams where id = p_exam;
  if coalesce(pol, 'BLOCK') <> 'BLOCK' or cur is null then return null; end if;
  if p_bound is not null and p_bound <> cur then return 'IP_CHANGED'; end if;
  if exists (select 1 from exam_participants o
              where o.exam_id = p_exam and o.student_id <> p_student and o.status = 'BERLANGSUNG'
                and o.client_ip = cur and o.last_seen > now() - interval '90 seconds')
  then return 'IP_DUP'; end if;
  return null;
end $$;
revoke all on function public.ip_check(uuid, uuid, text) from public, anon, authenticated;

create or replace function public.ip_gate(p_participant uuid)
returns text language sql stable security definer set search_path = public as $$
  select public.ip_check(p.exam_id, p.student_id, p.bound_ip) from exam_participants p where p.id = p_participant
$$;
revoke all on function public.ip_gate(uuid) from public, anon, authenticated;

-- ---------- Mulai / lanjutkan ujian (tahap4 + pemeriksaan IP) ----------
create or replace function public.start_exam(p_exam uuid, p_token text, p_session text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  e exams; p exam_participants; n int; qids uuid[]; q record; opt jsonb := '{}'::jsonb; labels jsonb;
  g text; cur text := public.client_ip();
begin
  if public.current_role() is distinct from 'MAHASISWA' then raise exception 'Hanya mahasiswa yang dapat mengerjakan ujian'; end if;
  select * into e from exams where id = p_exam;
  if not found or e.status <> 'AKTIF' then raise exception 'Ujian tidak tersedia'; end if;
  if not public.student_in_exam(p_exam) then raise exception 'Anda tidak terdaftar pada ujian ini'; end if;

  select * into p from exam_participants
   where exam_id = p_exam and student_id = auth.uid() and status = 'BERLANGSUNG'
   order by attempt_no desc limit 1;

  if found then
    if now() > p.deadline_at then
      perform public.grade_participant(p.id, 'WAKTU_HABIS');
      return jsonb_build_object('expired', true, 'participant_id', p.id);
    end if;
    g := public.ip_check(p_exam, auth.uid(), p.bound_ip);
    if g is not null then
      perform public.log_device_event(p_exam, auth.uid(), g, cur, 'saat melanjutkan ujian');
      return jsonb_build_object('blocked', g);
    end if;
    if p.active_session is not null and p.active_session <> p_session
       and p.last_seen > now() - interval '45 seconds' then
      raise exception 'Ujian sedang terbuka di perangkat/tab lain. Tutup dulu, lalu coba lagi 1 menit kemudian.';
    end if;
    update exam_participants set active_session = p_session, last_seen = now(), bound_ip = coalesce(bound_ip, cur) where id = p.id;
    return public.build_exam_payload(p.id);
  end if;

  if now() < e.start_at then raise exception 'Ujian belum dimulai'; end if;
  if now() > e.end_at then raise exception 'Waktu ujian sudah ditutup'; end if;
  if coalesce(e.access_token, '') <> '' and upper(trim(coalesce(p_token, ''))) <> upper(e.access_token) then
    raise exception 'Token ujian salah';
  end if;
  select count(*) into n from exam_participants where exam_id = p_exam and student_id = auth.uid();
  if n >= e.max_attempts then raise exception 'Kesempatan mengerjakan sudah habis'; end if;

  g := public.ip_check(p_exam, auth.uid(), null);
  if g is not null then
    perform public.log_device_event(p_exam, auth.uid(), g, cur, 'saat memulai ujian');
    return jsonb_build_object('blocked', g);
  end if;

  if e.randomize_questions then
    select array_agg(question_id order by random()) into qids from exam_questions where exam_id = p_exam;
  else
    select array_agg(question_id order by order_no) into qids from exam_questions where exam_id = p_exam;
  end if;
  if qids is null then raise exception 'Ujian ini belum memiliki soal'; end if;

  for q in
    select qu.id, qu.qtype from questions qu where qu.id = any(qids) and qu.qtype in ('PG', 'PGK', 'MENJODOHKAN')
  loop
    select jsonb_agg(o.label order by case when e.randomize_options then random() else o.sort_order::float8 end)
      into labels from question_options o where o.question_id = q.id;
    opt := opt || jsonb_build_object(q.id::text, coalesce(labels, '[]'::jsonb));
  end loop;

  insert into exam_participants (exam_id, student_id, attempt_no, started_at, deadline_at,
                                 active_session, last_seen, question_order, option_order, bound_ip)
  values (p_exam, auth.uid(), n + 1, now(),
          least(now() + make_interval(mins => e.duration_minutes), e.end_at),
          p_session, now(), to_jsonb(qids), opt, cur)
  returning * into p;

  return public.build_exam_payload(p.id);
end $$;
revoke all on function public.start_exam(uuid, text, text) from public, anon;
grant execute on function public.start_exam(uuid, text, text) to authenticated;

-- ---------- Simpan jawaban (tahap4 + pemeriksaan IP) ----------
create or replace function public.save_answer(
  p_participant uuid, p_question uuid, p_answer jsonb, p_doubt boolean, p_session text)
returns void language plpgsql security definer set search_path = public as $$
declare v exam_participants;
begin
  select * into v from exam_participants where id = p_participant and student_id = auth.uid();
  if not found then raise exception 'Peserta tidak valid'; end if;
  if v.status <> 'BERLANGSUNG' then raise exception 'Ujian sudah berakhir'; end if;
  if v.active_session is distinct from p_session then raise exception 'Sesi tidak valid (ujian dibuka di tempat lain)'; end if;
  if public.ip_gate(v.id) is not null then raise exception 'Alamat IP berubah atau dipakai peserta lain. Hubungi pengawas untuk reset perangkat/IP.'; end if;
  if now() > v.deadline_at + interval '5 seconds' then raise exception 'Waktu habis'; end if;
  if not (v.question_order ? p_question::text) then raise exception 'Soal bukan bagian dari ujian ini'; end if;
  insert into answers (participant_id, question_id, answer, is_doubtful, updated_at)
  values (p_participant, p_question, p_answer, coalesce(p_doubt, false), now())
  on conflict (participant_id, question_id)
  do update set answer = excluded.answer, is_doubtful = excluded.is_doubtful, updated_at = now();
end $$;
revoke all on function public.save_answer(uuid, uuid, jsonb, boolean, text) from public, anon;
grant execute on function public.save_answer(uuid, uuid, jsonb, boolean, text) to authenticated;

-- ---------- Detak jantung (ip_tampil + pemeriksaan IP) ----------
create or replace function public.heartbeat(p_participant uuid, p_session text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v exam_participants; g text;
begin
  select * into v from exam_participants where id = p_participant and student_id = auth.uid();
  if not found then raise exception 'Peserta tidak valid'; end if;
  if v.status = 'BERLANGSUNG' and v.active_session is not distinct from p_session then
    g := public.ip_gate(v.id);
    if g is null then update exam_participants set last_seen = now() where id = v.id; end if;
    perform public.note_client_ip(v.id);
    if g is not null then
      perform public.log_device_event(v.exam_id, v.student_id, g, public.client_ip(), 'saat ujian berlangsung');
    end if;
    if now() > v.deadline_at + interval '10 seconds' then
      perform public.grade_participant(v.id, 'WAKTU_HABIS');
      select * into v from exam_participants where id = p_participant;
    end if;
  end if;
  return jsonb_build_object('status', v.status, 'deadline_at', v.deadline_at, 'server_now', now(),
                            'session_ok', v.active_session is not distinct from p_session or v.status <> 'BERLANGSUNG',
                            'violation_count', v.violation_count,
                            'client_ip', public.client_ip(), 'ip_block', g);
end $$;
revoke all on function public.heartbeat(uuid, text) from public, anon;
grant execute on function public.heartbeat(uuid, text) to authenticated;

-- ---------- Kunci login: satu perangkat aktif per akun mahasiswa ----------
create or replace function public.claim_device(p_device text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare pr profiles; ds device_settings; cur text := public.client_ip();
begin
  select * into pr from profiles where id = auth.uid();
  select * into ds from device_settings where id = 1;
  if not found or pr.id is null or pr.role <> 'MAHASISWA' or not ds.login_lock or coalesce(p_device, '') = '' then
    return jsonb_build_object('ok', true);
  end if;
  if pr.active_device is not null and pr.active_device <> p_device
     and pr.device_seen > now() - make_interval(secs => ds.stale_seconds) then
    perform public.log_device_event(null, pr.id, 'LOGIN_BLOCKED', cur, 'perangkat lain aktif dari IP ' || coalesce(pr.device_ip, '?'));
    return jsonb_build_object('ok', false, 'other_ip', pr.device_ip);
  end if;
  update profiles set active_device = p_device, device_seen = now(), device_ip = coalesce(cur, device_ip) where id = pr.id;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.claim_device(text) from public, anon;
grant execute on function public.claim_device(text) to authenticated;

-- Denyut: benar bila perangkat ini masih pemegang kunci
create or replace function public.ping_device(p_device text)
returns boolean language plpgsql security definer set search_path = public as $$
declare pr profiles; ds device_settings;
begin
  select * into pr from profiles where id = auth.uid();
  select * into ds from device_settings where id = 1;
  if not found or pr.id is null or pr.role <> 'MAHASISWA' or not ds.login_lock then return true; end if;
  if pr.active_device is distinct from p_device then return false; end if;
  update profiles set device_seen = now(), device_ip = coalesce(public.client_ip(), device_ip) where id = pr.id;
  return true;
end $$;
revoke all on function public.ping_device(text) from public, anon;
grant execute on function public.ping_device(text) to authenticated;

-- Dipanggil saat keluar agar akun langsung bebas dipakai di perangkat lain
create or replace function public.release_device(p_device text)
returns void language sql security definer set search_path = public as $$
  update profiles set active_device = null, device_seen = null where id = auth.uid() and active_device = p_device
$$;
revoke all on function public.release_device(text) from public, anon;
grant execute on function public.release_device(text) to authenticated;

-- ---------- Reset oleh staf ----------
create or replace function public.staff_reset_device(p_student uuid)
returns int language plpgsql security definer set search_path = public as $$
declare n int; actor_name text; ex uuid;
begin
  if not public.is_staff() then raise exception 'Akses ditolak'; end if;
  select full_name into actor_name from profiles where id = auth.uid();
  update profiles set active_device = null, device_seen = null where id = p_student and role = 'MAHASISWA';
  select exam_id into ex from exam_participants where student_id = p_student and status in ('BERLANGSUNG', 'TERKUNCI') order by started_at desc limit 1;
  update exam_participants set active_session = null, bound_ip = null
   where student_id = p_student and status in ('BERLANGSUNG', 'TERKUNCI');
  get diagnostics n = row_count;
  perform public.log_device_event(ex, p_student, 'RESET', null, 'reset perangkat & IP oleh ' || coalesce(actor_name, '?'), auth.uid());
  return n;
end $$;
revoke all on function public.staff_reset_device(uuid) from public, anon;
grant execute on function public.staff_reset_device(uuid) to authenticated;

create or replace function public.staff_reset_participant_device(p_participant uuid)
returns int language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  if not public.is_staff() then raise exception 'Akses ditolak'; end if;
  select student_id into sid from exam_participants where id = p_participant;
  if sid is null then raise exception 'Peserta tidak ditemukan'; end if;
  return public.staff_reset_device(sid);
end $$;
revoke all on function public.staff_reset_participant_device(uuid) from public, anon;
grant execute on function public.staff_reset_participant_device(uuid) to authenticated;

-- ---------- Tampilan staf ----------
create or replace function public.device_overview(p_search text default '')
returns table (student_id uuid, nim text, full_name text, login_active boolean, login_ip text, login_seen timestamptz,
               exam_title text, attempt_status part_status, bound_ip text, last_ip text, last_seen timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare s text := btrim(coalesce(p_search, '')); stale int;
begin
  if not public.is_staff() then raise exception 'Akses ditolak'; end if;
  select coalesce(stale_seconds, 120) into stale from device_settings where id = 1;
  return query
  select pr.id, pr.nim_nip, pr.full_name,
         (pr.active_device is not null and pr.device_seen > now() - make_interval(secs => coalesce(stale, 120))),
         pr.device_ip, pr.device_seen, ep.title, ep.status, ep.bound_ip, ep.client_ip, ep.last_seen
  from profiles pr
  left join lateral (
    select e.title, p.status, p.bound_ip, p.client_ip, p.last_seen
      from exam_participants p join exams e on e.id = p.exam_id
     where p.student_id = pr.id and p.status in ('BERLANGSUNG', 'TERKUNCI')
     order by p.started_at desc limit 1) ep on true
  where pr.role = 'MAHASISWA'
    and ((s = '' and (pr.active_device is not null or ep.title is not null))
      or (s <> '' and (coalesce(pr.nim_nip, '') ilike '%' || s || '%' or pr.full_name ilike '%' || s || '%')))
  order by pr.full_name limit 200;
end $$;
revoke all on function public.device_overview(text) from public, anon;
grant execute on function public.device_overview(text) to authenticated;

create or replace function public.device_events_recent(p_limit int default 50)
returns table (created_at timestamptz, kind text, nim text, full_name text, exam_title text, ip text, detail text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'Akses ditolak'; end if;
  return query
  select d.created_at, d.kind, pr.nim_nip, pr.full_name, e.title, d.ip, d.detail
    from device_events d left join profiles pr on pr.id = d.student_id left join exams e on e.id = d.exam_id
   order by d.created_at desc limit greatest(1, least(p_limit, 200));
end $$;
revoke all on function public.device_events_recent(int) from public, anon;
grant execute on function public.device_events_recent(int) to authenticated;

notify pgrst, 'reload schema';
