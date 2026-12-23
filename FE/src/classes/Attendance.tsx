import { useEffect, useState } from 'react';
import { CalendarDays, CheckCheck, Download, Save } from 'lucide-react';
import { api, dateText, timeText, type FeatureProps } from '../lib';
import { defaultLesson } from './dates';
import {
  CourseSelect,
  Dialog,
  Empty,
  ErrorLine,
  Segments,
  useAction,
  useLoad,
  type Lesson,
  type Student,
} from './shared';

const labels = {
  present: 'Có mặt',
  late: 'Đi muộn',
  excused: 'Nghỉ có phép',
  absent: 'Vắng không phép',
  unmarked: 'Chưa điểm danh',
} as const;
type Key = keyof typeof labels;
type Status = Exclude<Key, 'unmarked'>;
const keys = Object.keys(labels) as Key[];
type Totals = Record<Key, number>;
type Mark = { status: Status | null; note: string };
type Changes = Record<string, Mark>;
type Report = {
  students: Student[];
  lessons: Lesson[];
  records: (Mark & { lessonId: string; userId: string })[];
  summary: (Totals & { userId: string })[];
};
function lessonLabel(row: Lesson) {
  return dateText(row.startAt) + ' · ' + timeText(row.startAt) + ' · ' + row.title;
}
function Stats({ counts }: { counts: Totals }) {
  return (
    <div className="ckc-stats">
      {keys.map((key) => (
        <div key={key} className={'ckc-count ckc-' + key}>
          <strong>{counts[key]}</strong>
          <span>{labels[key]}</span>
        </div>
      ))}
    </div>
  );
}
function History({ data, student }: { data: Report; student: Student }) {
  const records = new Map(
    data.records.filter((row) => row.userId === student.id).map((row) => [row.lessonId, row]),
  );
  const totals = data.summary.find((row) => row.userId === student.id);
  return (
    <div className="stack">
      {totals && <Stats counts={totals} />}
      <div>
        {data.lessons.map((row) => {
          const mark = records.get(row.id);
          const status = mark?.status ?? 'unmarked';
          return (
            <div key={row.id} className="ckc-entry">
              <div className="row between">
                <div className="ckc-grow">
                  <strong>{row.title}</strong>
                  <div className="muted">
                    {dateText(row.startAt)} · {timeText(row.startAt)} – {timeText(row.endAt)}
                  </div>
                </div>
                <span className={'ckc-chip ckc-' + status}>{labels[status]}</span>
              </div>
              {mark?.note && <div className="ckc-description ckc-feedback">{mark.note}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Summary({ data }: { data: Report }) {
  const [detail, setDetail] = useState<Student>();
  const totals: Totals = { present: 0, late: 0, excused: 0, absent: 0, unmarked: 0 };
  const perStudent = new Map(data.summary.map((item) => [item.userId, item]));
  for (const row of data.summary) for (const status of keys) totals[status] += row[status];
  return (
    <section className="panel stack">
      <h2>Chuyên cần cả lớp</h2>
      <p className="muted">
        {data.lessons.length} buổi · {data.students.length} học sinh · Tổng lượt theo từng trạng thái
      </p>
      <Stats counts={totals} />
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Học sinh</th>
              {keys.map((key) => (
                <th key={key}>{labels[key]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.students.map((student) => {
              const summary = perStudent.get(student.id);
              return (
                <tr key={student.id}>
                  <td>
                    <button className="ckc-link" onClick={() => setDetail(student)}>
                      {student.name}
                    </button>
                    <div className="muted">@{student.username}</div>
                  </td>
                  {keys.map((key) => (
                    <td key={key}>{summary?.[key] ?? 0}</td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted">Chọn tên học sinh để xem từng buổi và ghi chú.</p>
      {detail && (
        <Dialog title={detail.name + ' · @' + detail.username} close={() => setDetail(undefined)}>
          <History data={data} student={detail} />
        </Dialog>
      )}
    </section>
  );
}

function Sheet({
  data,
  selected,
  change,
  changes,
  setChanges,
  save,
  busy,
  error,
}: {
  data: Report;
  selected: string;
  change: (id: string) => void;
  changes: Changes;
  setChanges: (value: Changes) => void;
  save: () => void;
  busy: boolean;
  error: string;
}) {
  const recorded = new Map(
    data.records.filter((row) => row.lessonId === selected).map((row) => [row.userId, row]),
  );
  const current = (id: string): Mark => changes[id] ?? recorded.get(id) ?? { status: null, note: '' };
  const remaining = data.students.filter((student) => !current(student.id).status);
  const dirty = Object.keys(changes).length > 0;
  function edit(userId: string, value: Mark) {
    const old = recorded.get(userId);
    const next = { ...changes };
    if ((old?.status ?? null) === value.status && (old?.note ?? '') === value.note) delete next[userId];
    else next[userId] = { status: value.status, note: value.note };
    setChanges(next);
  }
  function present() {
    const next = { ...changes };
    for (const student of remaining) next[student.id] = { status: 'present', note: '' };
    setChanges(next);
  }
  return (
    <section className="panel stack">
      <label className="field">
        Buổi học
        <select value={selected} disabled={busy} onChange={(event) => change(event.target.value)}>
          {data.lessons.map((row) => (
            <option key={row.id} value={row.id}>
              {lessonLabel(row)}
            </option>
          ))}
        </select>
      </label>
      <div className="row between">
        <h2>
          Đã điểm danh {data.students.length - remaining.length}/{data.students.length}
        </h2>
        <button className="outline" disabled={busy || !remaining.length} onClick={present}>
          <CheckCheck size={17} />
          Có mặt cho {remaining.length} em còn lại
        </button>
      </div>
      <div>
        {data.students.map((student) => {
          const value = current(student.id);
          return (
            <div key={student.id} className="ckc-mark-row">
              <div>
                <strong>{student.name}</strong>
                <div className="muted">@{student.username}</div>
              </div>
              <select
                aria-label={'Điểm danh ' + student.name + ' @' + student.username}
                value={value.status ?? 'unmarked'}
                className={'ckc-status ckc-' + (value.status ?? 'unmarked')}
                disabled={busy}
                onChange={(event) => {
                  const status = event.target.value as Key;
                  edit(
                    student.id,
                    status === 'unmarked' ? { status: null, note: '' } : { status, note: value.note },
                  );
                }}
              >
                {keys.map((key) => (
                  <option key={key} value={key}>
                    {labels[key]}
                  </option>
                ))}
              </select>
              <input
                placeholder="Ghi chú"
                aria-label={'Ghi chú cho ' + student.name + ' @' + student.username}
                value={value.note}
                maxLength={1000}
                disabled={busy || !value.status}
                onChange={(event) => edit(student.id, { ...value, note: event.target.value })}
              />
            </div>
          );
        })}
      </div>
      <div className="ckc-save stack">
        <ErrorLine error={error} />
        <div className="row between">
          <span className="muted" role="status">
            {dirty ? 'Có thay đổi chưa lưu' : 'Chỉ buổi học chưa hủy được tính vào báo cáo.'}
          </span>
          <button className="primary" disabled={!dirty || busy} onClick={save}>
            <Save size={16} />
            {busy ? 'Đang lưu…' : 'Lưu điểm danh'}
          </button>
        </div>
      </div>
    </section>
  );
}

export function Attendance(props: FeatureProps) {
  const teacher = props.user.role === 'teacher';
  const [course, setCourse] = useState(
    () => props.courses.find((c) => c.id === props.courseId)?.id ?? props.courses[0]?.id ?? '',
  );
  const [requested, setRequested] = useState(() =>
    typeof window === 'undefined' ? '' : (sessionStorage.getItem('ck-attendance') ?? ''),
  );
  const [mode, setMode] = useState<'sheet' | 'summary'>('sheet');
  const [changes, setChanges] = useState<Changes>({});
  const [dates, setDates] = useState({ from: '', to: '' });
  const query = new URLSearchParams();
  if (dates.from) query.set('from', dates.from);
  if (dates.to) query.set('to', dates.to);
  const { data, feedback, refresh } = useLoad<Report>(
    course ? '/classes/' + course + '/attendance?' + query : '',
  );
  const action = useAction();
  const selected = data ? defaultLesson(data.lessons, requested, Date.now()) : '';
  const dirty = Object.keys(changes).length > 0;
  useEffect(() => {
    sessionStorage.removeItem('ck-attendance');
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  function change(operation: () => void) {
    if (action.busy) return;
    if (dirty && !window.confirm('Bỏ các thay đổi điểm danh chưa lưu?')) return;
    setChanges({});
    action.clear();
    operation();
  }
  function save() {
    void action.run(async () => {
      const records = Object.entries(changes).map(([userId, mark]) => ({
        userId,
        status: mark.status,
        note: mark.note,
      }));
      await api('/classes/lessons/' + selected + '/attendance', 'POST', { records });
      setRequested(selected);
      setChanges({});
      props.toast('Đã lưu điểm danh.');
      refresh();
    });
  }
  if (!course)
    return (
      <section className="panel">
        <Empty>Chưa có lớp để xem chuyên cần.</Empty>
        <button className="ckc-link" onClick={() => props.go('classes', '')}>
          Đến lớp học
        </button>
      </section>
    );
  return (
    <>
      <div className="row between">
        <CourseSelect
          courses={props.courses}
          id={course}
          onChange={(id) =>
            change(() => {
              setRequested('');
              setCourse(id);
            })
          }
        />
        {teacher && (
          <Segments
            label="Chế độ điểm danh"
            value={mode}
            change={(tab) => {
              if (mode !== tab) change(() => setMode(tab));
            }}
            options={[
              ['sheet', 'Theo buổi'],
              ['summary', 'Tổng hợp'],
            ]}
          />
        )}
      </div>
      <div className="panel row between">
        <div className="row ckc-tight ckc-filter">
          <label className="field">
            Từ ngày
            <input
              type="date"
              max={dates.to}
              value={dates.from}
              onChange={(event) => {
                const from = event.target.value;
                change(() => setDates({ ...dates, from }));
              }}
            />
          </label>
          <label className="field">
            Đến ngày
            <input
              type="date"
              min={dates.from}
              value={dates.to}
              onChange={(event) => {
                const to = event.target.value;
                change(() => setDates({ ...dates, to }));
              }}
            />
          </label>
          {(dates.from || dates.to) && (
            <button className="ckc-link" onClick={() => change(() => setDates({ from: '', to: '' }))}>
              Xóa lọc
            </button>
          )}
        </div>
        {teacher && (
          <a className="outline" href={'/api/grades/' + course + '/export?' + query}>
            <Download size={16} /> Xuất Excel
          </a>
        )}
      </div>
      {feedback}
      {data &&
        (!data.lessons.length ? (
          <section className="panel">
            <Empty>Chưa có buổi học trong khoảng đã chọn.</Empty>
            <button className="ckc-link" onClick={() => props.go('schedule', course)}>
              <CalendarDays size={16} /> Xem lịch
            </button>
          </section>
        ) : !data.students.length ? (
          <section className="panel">
            <Empty>Lớp chưa có học sinh.</Empty>
            <button className="ckc-link" onClick={() => props.go('classes', course)}>
              Thêm học sinh vào lớp
            </button>
          </section>
        ) : !teacher ? (
          <section className="panel stack">
            <h2>Lịch sử chuyên cần</h2>
            <History student={data.students[0]} data={data} />
          </section>
        ) : mode === 'summary' ? (
          <Summary data={data} />
        ) : (
          <Sheet
            data={data}
            selected={selected}
            change={(id) => change(() => setRequested(id))}
            changes={changes}
            setChanges={(updated) => {
              setRequested(selected);
              setChanges(updated);
            }}
            save={save}
            busy={action.busy}
            error={action.error}
          />
        ))}
    </>
  );
}
