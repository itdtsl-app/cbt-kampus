-- =====================================================================
-- CBT KAMPUS - Data dashboard staf (Admin, Dosen, Proktor)
-- Jalankan SETELAH cbt_kampus_nilai_manual.sql. Aman dijalankan ulang.
-- Cakupan: Admin & Proktor = semua ujian. Dosen = ujian yang ia buat ATAU
-- ujian untuk kelas yang ia ampu.
-- =====================================================================

create or replace function public.scope_exam_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select e.id from exams e
  where public.current_role() in ('ADMIN', 'PROKTOR')
     or (public.current_role() = 'DOSEN' and (
           e.creator_id = auth.uid()
           or exists (select 1 from exam_classes ec
                      join class_lecturers cl on cl.class_id = ec.class_id
                      where ec.exam_id = e.id and cl.lecturer_id = auth.uid())))
$$;

create or replace function public.staff_dashboard() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r user_role := public.current_role(); me uuid := auth.uid(); res jsonb;
begin
  if r is null or r not in ('ADMIN', 'DOSEN', 'PROKTOR') then raise exception 'Akses ditolak'; end if;

  select jsonb_build_object(
    'role', r::text,
    'students', case when r = 'DOSEN'
        then (select count(distinct cs.student_id) from class_students cs
                join class_lecturers cl on cl.class_id = cs.class_id where cl.lecturer_id = me)
        else (select count(*) from profiles where role = 'MAHASISWA') end,
    'lecturers', (select count(*) from profiles where role = 'DOSEN'),
    'classes', case when r = 'DOSEN'
        then (select count(*) from class_lecturers where lecturer_id = me)
        else (select count(*) from classes) end,
    'banks', case when r = 'DOSEN'
        then (select count(*) from question_banks where owner_id = me)
        else (select count(*) from question_banks) end,
    'questions', case when r = 'DOSEN'
        then (select count(*) from questions q join question_banks b on b.id = q.bank_id where b.owner_id = me)
        else (select count(*) from questions) end,
    'active_exams', (select count(*) from exams e
                      where e.id in (select public.scope_exam_ids())
                        and e.status = 'AKTIF' and now() between e.start_at and e.end_at),

    -- ringkasan nilai (hanya peserta yang sudah selesai)
    'results', (select jsonb_build_object('n', count(*), 'avg', round(avg(rs.final_grade), 1),
                       'max', max(rs.final_grade), 'min', min(rs.final_grade),
                       'passed', count(*) filter (where rs.is_passed))
                  from results rs join exam_participants p on p.id = rs.participant_id
                 where rs.exam_id in (select public.scope_exam_ids())
                   and p.status in ('SELESAI', 'WAKTU_HABIS')),

    -- aktivitas
    'online', (select count(*) from exam_participants p
                where p.exam_id in (select public.scope_exam_ids()) and p.status = 'BERLANGSUNG'
                  and p.last_seen >= now() - interval '60 seconds'),
    'in_progress', (select count(*) from exam_participants p
                     where p.exam_id in (select public.scope_exam_ids()) and p.status = 'BERLANGSUNG'),
    'violations_24h', (select count(*) from violations v join exam_participants p on p.id = v.participant_id
                        where p.exam_id in (select public.scope_exam_ids())
                          and v.occurred_at >= now() - interval '24 hours'),

    -- distribusi nilai (7 rentang)
    'distribution', (select coalesce(jsonb_agg(jsonb_build_object('label', b.label, 'n', b.n) order by b.ord), '[]'::jsonb)
        from (select v.ord, v.label, count(x.participant_id) as n
                from (values (1, '<40', 0, 40), (2, '40-49', 40, 50), (3, '50-59', 50, 60), (4, '60-69', 60, 70),
                             (5, '70-79', 70, 80), (6, '80-89', 80, 90), (7, '90-100', 90, 101)) as v(ord, label, lo, hi)
                left join (select rs.participant_id, rs.final_grade
                             from results rs join exam_participants p on p.id = rs.participant_id
                            where rs.exam_id in (select public.scope_exam_ids())
                              and p.status in ('SELESAI', 'WAKTU_HABIS')) x
                  on x.final_grade >= v.lo and x.final_grade < v.hi
               group by v.ord, v.label) b),

    -- rata-rata nilai per kelas (maks. 8 kelas dengan hasil terbanyak)
    'per_class', (select coalesce(jsonb_agg(jsonb_build_object('name', t.nm, 'avg', t.av, 'n', t.n) order by t.n desc, t.nm), '[]'::jsonb)
        from (select co.name || ' ' || c.name as nm, round(avg(rs.final_grade), 1) as av, count(*) as n
                from results rs
                join exam_participants p on p.id = rs.participant_id
                join exam_classes ec on ec.exam_id = p.exam_id
                join class_students cs on cs.class_id = ec.class_id and cs.student_id = p.student_id
                join classes c on c.id = ec.class_id
                join courses co on co.id = c.course_id
               where rs.exam_id in (select public.scope_exam_ids()) and p.status in ('SELESAI', 'WAKTU_HABIS')
               group by co.name, c.name order by count(*) desc limit 8) t),

    -- capaian ujian terbaru (5 ujian non-draft terakhir)
    'recent', (select coalesce(jsonb_agg(jsonb_build_object('title', t.title, 'finished', t.fin, 'invited', t.inv, 'avg', t.av)
                                          order by t.start_at desc), '[]'::jsonb)
        from (select e.title, e.start_at,
                     (select count(distinct p.student_id) from exam_participants p
                       where p.exam_id = e.id and p.status in ('SELESAI', 'WAKTU_HABIS')) as fin,
                     (select count(distinct cs.student_id) from exam_classes ec
                        join class_students cs on cs.class_id = ec.class_id where ec.exam_id = e.id) as inv,
                     (select round(avg(rs.final_grade), 1) from results rs where rs.exam_id = e.id) as av
                from exams e
               where e.id in (select public.scope_exam_ids()) and e.status <> 'DRAFT'
               order by e.start_at desc limit 5) t),

    -- 5 nilai tertinggi
    'top5', (select coalesce(jsonb_agg(jsonb_build_object('name', t.full_name, 'nim', t.nim_nip, 'exam', t.title, 'grade', t.final_grade)
                                        order by t.final_grade desc, t.full_name), '[]'::jsonb)
        from (select pr.full_name, pr.nim_nip, e.title, rs.final_grade
                from results rs
                join exams e on e.id = rs.exam_id
                join profiles pr on pr.id = rs.student_id
                join exam_participants p on p.id = rs.participant_id
               where rs.exam_id in (select public.scope_exam_ids()) and p.status in ('SELESAI', 'WAKTU_HABIS')
               order by rs.final_grade desc, pr.full_name limit 5) t),

    -- daftar ujian terbaru (8)
    'exams', (select coalesce(jsonb_agg(jsonb_build_object(
                        'id', t.id, 'title', t.title, 'course', t.cn, 'start_at', t.start_at, 'end_at', t.end_at,
                        'duration', t.duration_minutes, 'questions', t.qn, 'token', t.access_token, 'status', t.status,
                        'finished', t.fin, 'participants', t.part) order by t.start_at desc), '[]'::jsonb)
        from (select e.id, e.title, co.name as cn, e.start_at, e.end_at, e.duration_minutes, e.access_token, e.status,
                     (select count(*) from exam_questions eq where eq.exam_id = e.id) as qn,
                     (select count(distinct p.student_id) from exam_participants p
                       where p.exam_id = e.id and p.status in ('SELESAI', 'WAKTU_HABIS')) as fin,
                     (select count(distinct p.student_id) from exam_participants p where p.exam_id = e.id) as part
                from exams e join courses co on co.id = e.course_id
               where e.id in (select public.scope_exam_ids())
               order by e.start_at desc limit 8) t)
  ) into res;
  return res;
end $$;
