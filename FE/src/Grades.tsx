'use client';
import { useEffect, useState } from 'react';
import { Download, Printer, Settings2, ArrowLeft } from 'lucide-react';
import { api, FeatureProps, dateText } from './lib';
import { average } from './average';
type Mark = {
  id: string;
  title: string;
  userId: string;
  status: string;
  score: number | null;
  category: string;
  source: string;
  sourceId: string;
  comment: string;
  createdAt: string;
};
type Student = { id: string; name: string; username: string; status: string };
type Report = {
  students: Student[];
  grades: Mark[];
  weights: Record<string, number>;
  records: { userId: string; status: string }[];
};
const status: Record<string, string> = {
  assigned: 'Chưa nộp',
  pending: 'Chờ chấm',
  waiting: 'Chờ chốt điểm',
  graded: 'Chưa công bố',
  published: 'Đã công bố',
  exempt: 'Miễn',
};
const fields = ['Bài tập', 'Kiểm tra', 'Giữa kỳ', 'Cuối kỳ'];
const score = (n: number | null) =>
  n === null ? '—' : n.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
const mean = (a: number[]) => (a.length ? a.reduce((s, n) => s + n, 0) / a.length : null);
function Scores({ data, user }: { data: Report; user: Student }) {
  const marks = data.grades.filter(
    (g) => g.userId === user.id && (user.status === 'active' || g.status !== 'assigned'),
  );
  const result = average(
    marks.filter((m) => m.status !== 'exempt'),
    data.weights,
  );
  const records = data.records.filter((r) => r.userId === user.id);
  return (
    <div className="stack">
      <div className="row between">
        <div>
          <h2>{user.name}</h2>
          <span className="muted">{user.username}</span>
        </div>
        <div className="summary-score">
          {result.score === null
            ? 'Chưa có điểm'
            : (result.final ? 'Tổng điểm' : 'Tạm tính') + ' · ' + score(result.score) + '/10'}
        </div>
      </div>
      <div className="row">
        {fields.map((f) => {
          const list = marks.filter((m) => m.category === f && m.status !== 'exempt');
          const v = mean(list.flatMap((m) => (m.score === null ? [] : [m.score])));
          return (
            <span className="tag" key={f}>
              {f}
              {data.weights[f] !== undefined ? ' (' + data.weights[f] + '%)' : ''} · <b>{score(v)}</b>
            </span>
          );
        })}
      </div>
      <p>
        Chuyên cần · {records.filter((r) => ['present', 'late'].includes(r.status)).length}/
        {records.length} buổi đã điểm danh · {records.filter((r) => r.status === 'excused').length} nghỉ
        phép · {records.filter((r) => r.status === 'late').length} đi muộn
      </p>
      {marks.filter((g) => g.score !== null).length > 1 && (
        <div className="timeline">
          {marks
            .filter((g) => g.score !== null)
            .map((g) => (
              <div key={g.id} title={g.title}>
                <b>{score(g.score)}</b>
                <i style={{ height: (g.score || 0) * 7 + 1 }} />
                <small>{dateText(g.createdAt)}</small>
              </div>
            ))}
        </div>
      )}
      <div className="scroll">
        <table className="grade-table">
          <thead>
            <tr>
              <th>Tên bài</th>
              <th>Điểm</th>
              <th>Trạng thái</th>
              <th>Nhận xét</th>
            </tr>
          </thead>
          <tbody>
            {marks.map((g) => (
              <tr key={g.id}>
                <td data-label="Tên bài">
                  {g.title}
                  <small>
                    {dateText(g.createdAt)} · {g.category}
                  </small>
                </td>
                <td data-label="Điểm">{score(g.score)}</td>
                <td data-label="Trạng thái">{status[g.status]}</td>
                <td data-label="Nhận xét">{g.comment || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!marks.length && <p className="empty">Chưa có bài trong khoảng thời gian này.</p>}
      {!result.final && marks.some((g) => g.score === null && g.status !== 'exempt') && (
        <p className="muted">
          Bài chưa có điểm không tính là 0. Hãy xem trạng thái của từng bài trong bảng.
        </p>
      )}
    </div>
  );
}
function Stats({ data, go, courseId }: { data: Report; go: FeatureProps['go']; courseId: string }) {
  const [threshold, setThreshold] = useState(5);
  const rows = [...new Set(data.grades.map((g) => g.source + g.sourceId))]
    .map((key) =>
      data.grades.filter(
        (g) =>
          g.source + g.sourceId === key &&
          g.status !== 'exempt' &&
          !(
            g.status === 'assigned' && data.students.find((s) => s.id === g.userId)?.status === 'removed'
          ),
      ),
    )
    .filter((v) => v.length);
  const values = rows.flatMap((r) => r.flatMap((m) => (m.score === null ? [] : [m.score])));
  return (
    <div className="stack">
      <div className="panel stack">
        <div className="row between">
          <h2>Thống kê theo bài</h2>
          <label className="row">
            Ngưỡng đạt
            <input
              type="number"
              min={0}
              max={10}
              step={0.5}
              value={threshold}
              onChange={(e) => setThreshold(Math.max(0, Math.min(10, +e.target.value)))}
            />
          </label>
        </div>
        <div className="grid3">
          {[
            ['Đã có điểm', values.length],
            ['Trung bình', score(mean(values))],
            [
              'Tỷ lệ đạt',
              values.length
                ? Math.round((100 * values.filter((n) => n >= threshold).length) / values.length) + '%'
                : '—',
            ],
          ].map(([label, n]) => (
            <div className="tag stack" key={label}>
              <span>{label}</span>
              <h2>{n}</h2>
            </div>
          ))}
        </div>
        <div className="scroll">
          <table className="grade-table">
            <thead>
              <tr>
                <th>Bài</th>
                <th>Đã nộp</th>
                <th>Chưa nộp</th>
                <th>Chờ chấm</th>
                <th>Thấp nhất</th>
                <th>Trung bình</th>
                <th>Cao nhất</th>
                <th>Đạt</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => {
                const g = a[0],
                  nums = a.flatMap((m) => (m.score === null ? [] : [m.score])),
                  missing = a.filter((m) => m.status === 'assigned').length;
                return (
                  <tr key={g.id}>
                    <td data-label="Bài">
                      <button
                        className="link"
                        onClick={() =>
                          go(g.source === 'work' ? 'grade-work' : 'grade-exam', courseId, g.sourceId)
                        }
                      >
                        {g.title}
                      </button>
                      <small>{nums.length} bài đã chấm</small>
                    </td>
                    <td data-label="Đã nộp">{a.length - missing}</td>
                    <td data-label="Chưa nộp">{missing}</td>
                    <td data-label="Chờ chấm">{a.filter((g) => g.status === 'pending').length}</td>
                    <td data-label="Thấp nhất">{nums.length ? score(Math.min(...nums)) : '—'}</td>
                    <td data-label="Trung bình">{score(mean(nums))}</td>
                    <td data-label="Cao nhất">{nums.length ? score(Math.max(...nums)) : '—'}</td>
                    <td data-label="Đạt">
                      {nums.length
                        ? Math.round((100 * nums.filter((n) => n >= threshold).length) / nums.length) +
                          '%'
                        : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!rows.length && <p className="empty">Chưa có dữ liệu để thống kê.</p>}
      </div>
    </div>
  );
}
export default function Grades({ user, courseId, courses, page, toast, go }: FeatureProps) {
  const teacher = user.role === 'teacher',
    course = courses.find((c) => c.id === courseId) || courses[0],
    id = course?.id;
  const [person, choose] = useState(teacher ? '' : user.id),
    [from, since] = useState(''),
    [to, until] = useState(''),
    [data, setData] = useState<Report>(),
    [problem, fail] = useState(''),
    [config, configure] = useState(false);
  const [weight, change] = useState<Record<string, number>>({});
  const query = '?from=' + from + '&to=' + to,
    base = '/grades/' + id;
  useEffect(() => {
    if (!id) return;
    let active = true;
    setData(undefined);
    fail('');
    api<Report>(base + query)
      .then((v) => {
        if (active) {
          setData(v);
          change(v.weights);
        }
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [base, query, id]);
  if (!id)
    return (
      <div className="panel">
        <button onClick={() => go('classes')} className="link">
          Vào lớp học để bắt đầu <ArrowLeft size={16} />
        </button>
      </div>
    );
  const selected = data?.students.find((s) => s.id === person);
  const sum = Object.values(weight).reduce((s, v) => s + v, 0);
  return (
    <div className="stack">
      <div className="panel row between no-print">
        <label className="field">
          Lớp học
          <select value={id} onChange={(e) => go(page, e.target.value)}>
            {courses.map((c) => (
              <option value={c.id} key={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <div className="row">
          <label className="field">
            Từ ngày
            <input type="date" value={from} onChange={(e) => since(e.target.value)} />
          </label>
          <label className="field">
            Đến ngày
            <input type="date" value={to} min={from} onChange={(e) => until(e.target.value)} />
          </label>
        </div>
        {teacher && (
          <div className="row">
            <button className="outline" onClick={() => configure(!config)}>
              <Settings2 size={16} /> Trọng số
            </button>
            <a className="primary" href={'/api' + base + '/export' + query}>
              <Download size={16} /> Excel
            </a>
          </div>
        )}
      </div>
      {problem && <p className="error">{problem}</p>}
      {teacher && config && data && (
        <div className="panel stack no-print">
          <h2>Trọng số của lớp (%)</h2>
          <div className="row">
            {fields.map((k) => (
              <label key={k} className="field">
                {k}
                <input
                  min={0}
                  max={100}
                  type="number"
                  value={weight[k] || 0}
                  onChange={(e) => change({ ...weight, [k]: Number(e.target.value) })}
                />
              </label>
            ))}
          </div>
          <div className="row">
            <button
              disabled={sum !== 100 || fields.some((f) => weight[f] < 0)}
              className="primary"
              onClick={async () => {
                try {
                  await api(base + '/weights', 'POST', { weights: weight });
                  configure(false);
                  setData({ ...data, weights: weight });
                  toast('Đã lưu trọng số.');
                } catch (e) {
                  toast((e as Error).message);
                }
              }}
            >
              Áp dụng
            </button>
            <span className="muted">Tổng {sum}% · Cần đúng 100%.</span>
          </div>
        </div>
      )}
      {data && teacher && page === 'stats' && <Stats data={data} courseId={id} go={go} />}
      {data && (
        <section className="panel stack report">
          <div className="row between">
            <h2>
              {selected ? 'Phiếu kết quả' : 'Bảng điểm'} · {course.name}
            </h2>
            <div className="row no-print">
              {selected && teacher && (
                <button className="link" onClick={() => choose('')}>
                  <ArrowLeft size={16} />
                  Cả lớp
                </button>
              )}
              {selected && (
                <button className="outline" onClick={() => window.print()}>
                  <Printer size={17} /> In / Lưu PDF
                </button>
              )}
            </div>
          </div>
          <p className="muted">
            {from || to
              ? (from ? dateText(from) : 'Đầu khóa') + ' – ' + (to ? dateText(to) : 'Hiện tại')
              : 'Toàn khóa'}{' '}
            · {Object.keys(data.weights).length ? 'Trọng số theo nhóm' : 'Trung bình các bài đã chấm'}
          </p>
          {selected ? (
            <Scores user={selected} data={data} />
          ) : (
            <div className="scroll">
              <table className="grade-table">
                <thead>
                  <tr>
                    <th>Học sinh</th>
                    <th>Đã chấm</th>
                    <th>Chưa nộp</th>
                    <th>Điểm / 10</th>
                    <th>Kết quả</th>
                    <th>Chi tiết</th>
                  </tr>
                </thead>
                <tbody>
                  {data.students.map((s) => {
                    const marks = data.grades.filter(
                      (g) =>
                        g.userId === s.id &&
                        g.status !== 'exempt' &&
                        (s.status === 'active' || g.status !== 'assigned'),
                    );
                    const result = average(marks, data.weights);
                    return (
                      <tr key={s.id}>
                        <td data-label="Học sinh">
                          {s.name}
                          <small>
                            {s.username}
                            {s.status === 'removed' ? ' · Đã rời lớp' : ''}
                          </small>
                        </td>
                        <td data-label="Đã chấm">
                          {marks.filter((g) => g.score !== null).length}/{marks.length}
                        </td>
                        <td data-label="Chưa nộp">
                          {marks.filter((g) => g.status === 'assigned').length}
                        </td>
                        <td data-label="Điểm / 10">
                          <b>{score(result.score)}</b>
                        </td>
                        <td data-label="Kết quả">
                          {result.score === null
                            ? 'Chưa có điểm'
                            : result.final
                              ? 'Đủ điểm'
                              : 'Tạm tính'}
                        </td>
                        <td data-label="Chi tiết">
                          <button className="link" onClick={() => choose(s.id)}>
                            Xem phiếu
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!data.students.length && <p className="empty">Lớp chưa có học sinh.</p>}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
