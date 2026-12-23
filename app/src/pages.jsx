import CrudPage from './CrudPage.jsx'
import QuestionBanks from './QuestionBanks.jsx'
import StudentImport from './StudentImport.jsx'
import ResetPerangkat from './ResetPerangkat.jsx'
import ExamsStaff from './ExamsStaff.jsx'
import ClassRoster from './ClassRoster.jsx'
import Dashboard from './Dashboard.jsx'
import UserList from './UserList.jsx'

const SEMESTER = ['Ganjil', 'Genap', 'Pendek']
const ROLES = ['ADMIN', 'DOSEN', 'MAHASISWA', 'PROKTOR']

// roles: peran yang boleh melihat menu. el menerima profile.
export const GROUPS = ['MENU UTAMA', 'DATA MASTER', 'MANAJEMEN SOAL', 'PELAKSANAAN & EVALUASI']

export const MENU = [
  { id: 'dashboard', group: 'MENU UTAMA', order: 1, icon: 'home', label: 'Dashboard Utama', roles: ['ADMIN', 'DOSEN', 'PROKTOR'], el: (profile, go) => <Dashboard profile={profile} go={go} /> },
  { id: 'exams', group: 'PELAKSANAAN & EVALUASI', order: 1, icon: 'file', label: 'Manajemen Ujian', roles: ['ADMIN', 'DOSEN'], el: profile => <ExamsStaff profile={profile} /> },
  { id: 'roster', group: 'DATA MASTER', order: 6, icon: 'users', label: 'Kelas & Mahasiswa', roles: ['ADMIN'], el: profile => <ClassRoster profile={profile} /> },
  { id: 'lecturers', group: 'DATA MASTER', order: 7, icon: 'usercheck', label: 'Daftar Dosen', roles: ['ADMIN'], el: () => <UserList key="dosen" role="DOSEN" /> },
  { id: 'students', group: 'DATA MASTER', order: 8, icon: 'users', label: 'Daftar Mahasiswa', roles: ['ADMIN'], el: () => <UserList key="mhs" role="MAHASISWA" /> },
  { id: 'myclasses', group: 'DATA MASTER', order: 6, icon: 'users', label: 'Kelas Saya', roles: ['DOSEN'], el: profile => <ClassRoster profile={profile} /> },
  { id: 'banks', group: 'MANAJEMEN SOAL', order: 1, icon: 'book', label: 'Bank Soal', roles: ['ADMIN', 'DOSEN'], el: profile => <QuestionBanks profile={profile} /> },
  { id: 'import', group: 'DATA MASTER', order: 9, icon: 'upload', label: 'Impor Mahasiswa', roles: ['ADMIN', 'DOSEN'], el: profile => <StudentImport profile={profile} /> },
  { id: 'faculties', group: 'DATA MASTER', order: 1, icon: 'building', label: 'Fakultas', roles: ['ADMIN'], el: () => <CrudPage table="faculties" title="Fakultas" columns={[
      { key: 'code', label: 'Kode' }, { key: 'name', label: 'Nama' }]} /> },
  { id: 'programs', group: 'DATA MASTER', order: 2, icon: 'layers', label: 'Program Studi', roles: ['ADMIN'], el: () => <CrudPage table="study_programs" title="Program Studi" columns={[
      { key: 'code', label: 'Kode' }, { key: 'name', label: 'Nama' },
      { key: 'faculty_id', label: 'Fakultas', ref: { table: 'faculties', label: 'name' } }]} /> },
  { id: 'terms', group: 'DATA MASTER', order: 3, icon: 'calendar', label: 'Tahun Akademik', roles: ['ADMIN'], el: () => <CrudPage table="academic_terms" title="Tahun Akademik" columns={[
      { key: 'year_label', label: 'Tahun (mis. 2026/2027)' },
      { key: 'semester', label: 'Semester', type: 'select', options: SEMESTER },
      { key: 'is_active', label: 'Aktif', type: 'bool' }]} /> },
  { id: 'courses', group: 'DATA MASTER', order: 4, icon: 'book', label: 'Mata Kuliah', roles: ['ADMIN'], el: () => <CrudPage table="courses" title="Mata Kuliah" columns={[
      { key: 'code', label: 'Kode' }, { key: 'name', label: 'Nama' },
      { key: 'credits', label: 'SKS', type: 'number' },
      { key: 'program_id', label: 'Program Studi', ref: { table: 'study_programs', label: 'name' } }]} /> },
  { id: 'classes', group: 'DATA MASTER', order: 5, icon: 'building', label: 'Kelas', roles: ['ADMIN'], el: () => <CrudPage table="classes" title="Kelas" columns={[
      { key: 'name', label: 'Nama Kelas' },
      { key: 'course_id', label: 'Mata Kuliah', ref: { table: 'courses', label: 'name' } },
      { key: 'term_id', label: 'Tahun Akademik', ref: { table: 'academic_terms', label: 'year_label' } }]} /> },
  { id: 'users', group: 'DATA MASTER', order: 10, icon: 'usercheck', label: 'Pengguna & Peran', roles: ['ADMIN'], el: () => <CrudPage table="profiles" title="Pengguna" canAdd={false} canDelete={false} columns={[
      { key: 'full_name', label: 'Nama' }, { key: 'nim_nip', label: 'NIM/NIP' },
      { key: 'role', label: 'Peran', type: 'select', options: ROLES },
      { key: 'is_active', label: 'Aktif', type: 'bool' }]} /> },
  { id: 'monitoring', group: 'PELAKSANAAN & EVALUASI', order: 2, icon: 'monitor', label: 'Monitoring Ujian', roles: ['ADMIN', 'DOSEN', 'PROKTOR'], el: profile => <ExamsStaff key="m-monitor" profile={profile} mode="monitor" /> },
  { id: 'reports', group: 'PELAKSANAAN & EVALUASI', order: 3, icon: 'award', label: 'Laporan Hasil Ujian', roles: ['ADMIN', 'DOSEN', 'PROKTOR'], el: profile => <ExamsStaff key="m-results" profile={profile} mode="results" /> },
  { id: 'grading', group: 'PELAKSANAAN & EVALUASI', order: 4, icon: 'edit', label: 'Nilai Jawaban', roles: ['ADMIN', 'DOSEN'], el: profile => <ExamsStaff key="m-essay" profile={profile} mode="essay" /> },
  { id: 'analysis', group: 'PELAKSANAAN & EVALUASI', order: 5, icon: 'chart', label: 'Analisis Butir Soal', roles: ['ADMIN', 'DOSEN'], el: profile => <ExamsStaff key="m-analysis" profile={profile} mode="analysis" /> },
  { id: 'beritaacara', group: 'PELAKSANAAN & EVALUASI', order: 7, icon: 'printer', label: 'Berita Acara Ujian', roles: ['ADMIN', 'DOSEN', 'PROKTOR'], el: profile => <ExamsStaff key="m-ba" profile={profile} mode="beritaacara" /> },
  { id: 'hasilacara', group: 'PELAKSANAAN & EVALUASI', order: 8, icon: 'award', label: 'Berita Acara Hasil Ujian', roles: ['ADMIN', 'DOSEN', 'PROKTOR'], el: profile => <ExamsStaff key="m-bah" profile={profile} mode="hasilacara" /> },
  { id: 'resetperangkat', group: 'PELAKSANAAN & EVALUASI', order: 9, icon: 'lock', label: 'Reset Perangkat & IP', roles: ['ADMIN', 'DOSEN', 'PROKTOR'], el: profile => <ResetPerangkat key="m-rp" profile={profile} /> },
  { id: 'cardshub', group: 'PELAKSANAAN & EVALUASI', order: 6, icon: 'printer', label: 'Cetak Kartu Peserta', roles: ['ADMIN', 'DOSEN'], el: profile => <ClassRoster key="cards" profile={profile} title="Cetak Kartu Peserta" hint="Pilih kelas, centang mahasiswa, lalu klik tombol Kartu peserta untuk mencetak kartu atau mengunduh Excel." /> },
]
