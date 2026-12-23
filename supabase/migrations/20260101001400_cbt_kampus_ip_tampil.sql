-- =====================================================================
-- CBT Kampus: tampilkan IP perangkat kepada peserta di halaman ujian
-- Jalankan SETELAH cbt_kampus_ip_peserta.sql. Aman diulang.
--   - record_client_ip kini mengembalikan IP yang terbaca server
--   - heartbeat menyertakan client_ip agar tampilan ikut terbarui
-- =====================================================================

-- Tipe kembalian berubah (void -> text), jadi fungsi lama dihapus dulu.
drop function if exists public.record_client_ip(uuid);
create function public.record_client_ip(p_participant uuid)
returns text language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from exam_participants where id = p_participant and student_id = auth.uid()) then
    perform public.note_client_ip(p_participant);
    return public.client_ip();
  end if;
  return null;
end $$;
revoke all on function public.record_client_ip(uuid) from public, anon;
grant execute on function public.record_client_ip(uuid) to authenticated;

-- Detak jantung: sama seperti versi di cbt_kampus_ip_peserta.sql + client_ip pada hasil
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
                            'violation_count', v.violation_count,
                            'client_ip', public.client_ip());
end $$;

notify pgrst, 'reload schema';
