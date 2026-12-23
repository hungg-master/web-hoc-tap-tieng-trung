import { useCallback, useEffect, useState } from 'react';
import { CheckCheck, History, Save, Send } from 'lucide-react';
import { api } from '../lib';
import {
  Assignment,
  Attempt,
  dateTime,
  Detail,
  errorMessage,
  format,
  inputTime,
  policies,
  Question,
  states,
  Student,
  toISO,
} from './model';
import { QuestionView } from './Questions';

type Props = {
  a: Assignment;
  toast: (m: string) => void;
  close: () => void;
  refresh: () => Promise<void>;
};
type Update = (path: string, body: unknown, message: string, method?: string) => Promise<void>;
export function Grading({ a, toast, close, refresh }: Props) {
  const [info, setInfo] = useState<Detail>();
  const [edit, setEdit] = useState<{ student: Student; attempt: Attempt }>();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState('');
  const [reveal, setReveal] = useState(a.revealAt ? inputTime(new Date(a.revealAt)) : '');
  const path = '/exams/assignments/' + a.id;
  const load = useCallback(async () => {
    try {
      setInfo(await api<Detail>(path));
      setIssue('');
    } catch (e) {
      setIssue(errorMessage(e));
    }
  }, [path]);
  useEffect(() => {
    void load();
  }, [load]);
  async function update(url: string, body: unknown, message: string, method = 'POST') {
    setBusy(true);
    try {
      await api(url, method, body);
      toast(message);
      setEdit(undefined);
      await Promise.all([refresh(), load()]);
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  if (issue)
    return (
      <div className="panel row">
        {issue}
        <button className="outline" onClick={() => void load()}>
          Thử lại
        </button>
        <button className="ex-link" onClick={close}>
          Quay lại
        </button>
      </div>
    );
  if (!info) return <div className="panel muted">Đang tải bài làm…</div>;
  if (edit)
    return (
      <Mark
        {...edit}
        questions={info.questions}
        cancel={() => setEdit(undefined)}
        update={update}
        busy={busy}
      />
    );
  const { roster, stats, questions } = info;
  const ready = roster.filter((s) => s.status === 'graded').length;
  const open = +new Date(a.closesAt) > Date.now();
  const pending = (s: Student) => {
    const submitted = s.attempts.filter((t) => t.state === 'submitted');
    return (a.policy === 'last' ? submitted.slice(-1) : submitted).some((t) => t.score === null);
  };
  const order = roster.slice().sort((x, y) => Number(pending(y)) - Number(pending(x)));
  const ranked = questions
    .map((q, i) => ({ q, i, rate: stats.questions[i] }))
    .sort((x, y) => x.rate - y.rate);
  return (
    <div className="stack">
      <div className="panel stack">
        <div className="row between">
          <h3>{a.title}</h3>
          <button className="ex-link" onClick={close}>
            Về danh sách
          </button>
        </div>
        <span className="muted">
          {policies[a.policy]} · {a.limit} lượt · Đóng lúc {dateTime(a.closesAt)}
        </span>
        <div className="row between">
          <strong>{roster.filter(pending).length} học sinh cần chấm</strong>
          <button
            disabled={!ready || busy}
            className="primary"
            onClick={() => {
              if (window.confirm('Công bố điểm cho ' + ready + ' học sinh đã chấm xong?'))
                void update(path + '/publish', {}, 'Đã công bố điểm.');
            }}
          >
            <Send size={16} /> Công bố {ready} kết quả
          </button>
        </div>
        <small className="muted">
          Chỉ chốt điểm khi đã chấm đủ và học sinh hết lượt hoặc đề đã đóng. Chỉnh điểm sau công bố sẽ
          đưa bài về trạng thái chờ công bố lại.
        </small>
        <details className="ex-details">
          <summary>Quyền xem bài làm và đáp án</summary>
          <div className="row">
            <label className="field">
              Mở lời giải từ (giờ Việt Nam)
              <input
                type="datetime-local"
                value={reveal}
                min={inputTime(new Date(a.closesAt))}
                onChange={(e) => setReveal(e.target.value)}
              />
            </label>
            <button
              className="outline"
              disabled={busy}
              onClick={() =>
                void update(
                  path + '/solutions',
                  { revealAt: reveal ? toISO(reveal) : null },
                  'Đã cập nhật quyền xem bài.',
                  'PUT',
                )
              }
            >
              Lưu
            </button>
          </div>
          <small className="muted">
            Để trống để ẩn. Học sinh đã nhận điểm chỉ xem được khi tất cả lớp cùng nhận phiên bản này đã
            thi xong.
          </small>
        </details>
      </div>
      <details className="panel ex-details">
        <summary>Phân tích từng câu · {stats.count} kết quả đã chốt</summary>
        {stats.count ? (
          <div className="stack">
            <small className="muted">
              Tỷ lệ đạt trọn điểm, xếp từ câu sai nhiều nhất. Mỗi học sinh đóng góp một kết quả theo cách
              lấy điểm đã chọn.
            </small>
            {!!stats.skills.length && (
              <div className="row">
                {stats.skills.map((s) => (
                  <span key={s.skill} className="badge">
                    {s.skill} · {format(s.rate)}%
                  </span>
                ))}
              </div>
            )}
            {ranked.map(({ i, q, rate }) => (
              <div key={i}>
                <div className="row between">
                  <span className="ex-grow">
                    {i + 1}. {q.prompt}
                  </span>
                  <strong>{format(rate)}%</strong>
                </div>
                <progress value={rate} max={100} />
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">Chưa có bài đã chốt điểm.</p>
        )}
      </details>
      {!order.length && <div className="panel muted">Lớp chưa có học sinh.</div>}
      {order.map((s) => (
        <div className="panel stack" key={s.id}>
          <div className="row between">
            <div>
              <strong>{s.name}</strong>{' '}
              <small className="muted">
                @{s.username}
                {!s.active ? ' · Đã rời lớp' : ''}
              </small>
            </div>
            <div className="row">
              <span className="badge">
                {pending(s)
                  ? 'Chờ chấm'
                  : s.attempts.some((t) => t.state === 'active')
                    ? 'Đang làm'
                    : states[s.status]}
              </span>
              {s.score !== null && <strong>{format(s.score)} / 10</strong>}
              {s.status === 'graded' && (
                <button
                  disabled={busy}
                  className="outline"
                  onClick={() =>
                    void update(path + '/publish', { userId: s.id }, 'Đã công bố điểm cá nhân.')
                  }
                >
                  <CheckCheck size={15} />
                  Công bố
                </button>
              )}
              {s.active && open && !s.attempts.length && (
                <button
                  disabled={busy}
                  className="outline"
                  onClick={() =>
                    void update(
                      path + '/roster',
                      { userId: s.id, exempt: s.status === 'assigned' },
                      'Đã cập nhật danh sách.',
                    )
                  }
                >
                  {s.status === 'assigned' ? 'Miễn làm bài' : 'Giao bổ sung'}
                </button>
              )}
            </div>
          </div>
          {s.attempts.map((t) => (
            <div key={t.id} className="row between ex-attempt">
              <span>
                Lượt {t.number} ·{' '}
                {t.state === 'active'
                  ? 'Đang làm'
                  : t.state === 'withdrawn'
                    ? 'Dừng khi rời lớp'
                    : dateTime(t.submittedAt)}
              </span>
              {t.state === 'submitted' && (
                <button className="outline" onClick={() => setEdit({ student: s, attempt: t })}>
                  {t.score === null ? 'Chấm bài' : 'Xem và sửa · ' + format(t.score) + '/10'}
                </button>
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
function Mark({
  student,
  attempt,
  questions,
  cancel,
  update,
  busy,
}: {
  student: Student;
  attempt: Attempt;
  questions: Question[];
  cancel: () => void;
  update: Update;
  busy: boolean;
}) {
  const [values, setValues] = useState(attempt.marks.map((x) => (x === null ? '' : String(x))));
  const [reason, setReason] = useState('');
  const [comment, setComment] = useState(attempt.comment);
  const changed = values.some((x, i) => attempt.marks[i] !== null && Number(x) !== attempt.marks[i]);
  const max = questions.reduce((total, q) => total + q.points, 0);
  const total = values.reduce((sum, n) => sum + Number(n), 0);
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        void update(
          '/exams/attempts/' + attempt.id + '/grade',
          { marks: values.map(Number), reason, comment },
          'Đã lưu điểm và nhận xét.',
        );
      }}
    >
      <div className="panel row between">
        <h3>
          {student.name} · Lượt {attempt.number}
        </h3>
        <button type="button" className="ex-link" onClick={cancel}>
          Quay lại
        </button>
      </div>
      {questions.map((q, i) => (
        <div key={i} className="panel stack">
          <QuestionView q={q} index={i} answer={attempt.answers[i]} solution={q} />
          <label className="row">
            Điểm câu {i + 1}
            <input
              required
              type="number"
              step="any"
              min="0"
              max={q.points}
              value={values[i]}
              onChange={(e) => setValues(values.map((x, j) => (j === i ? e.target.value : x)))}
            />{' '}
            / {format(q.points)}
          </label>
        </div>
      ))}
      <div className="panel stack">
        <strong>
          {values.some((x) => !x)
            ? 'Chưa chấm đủ các câu'
            : 'Tổng điểm · ' + format((total * 10) / max) + ' / 10'}
        </strong>
        <label className="field">
          Nhận xét cá nhân
          <textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />
        </label>
        {changed && (
          <label className="field">
            Lý do chỉnh điểm
            <input required value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
        )}
        <div className="row">
          <button className="primary" disabled={busy}>
            <Save size={16} />
            Lưu điểm
          </button>
          <button type="button" className="outline" onClick={cancel}>
            Hủy
          </button>
        </div>
        {!!attempt.changes.length && (
          <details className="ex-details">
            <summary>
              <History size={16} /> Lịch sử chấm và chỉnh điểm
            </summary>
            {attempt.changes.map((c, i) => (
              <div className="ex-attempt" key={i}>
                <strong>
                  {dateTime(c.createdAt)} · {format(c.before.score)} → {format(c.after.score)}
                </strong>
                <p>{c.reason}</p>
                {c.after.marks.map(
                  (n, j) =>
                    c.before.marks[j] !== n && (
                      <small key={j}>
                        Câu {j + 1} · {format(c.before.marks[j])} → {format(n)}　
                      </small>
                    ),
                )}
              </div>
            ))}
          </details>
        )}
      </div>
    </form>
  );
}
