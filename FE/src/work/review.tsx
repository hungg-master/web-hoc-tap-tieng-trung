import { useState } from 'react';
import { ChevronRight, ClipboardCheck, RotateCcw, Save, Send } from 'lucide-react';
import { api } from '../lib';
import {
  type Context,
  deadline,
  Deadline,
  defaultDue,
  Empty,
  Feedback,
  useData,
  useSave,
  when,
} from './ui';
import { roster, statuses, type Status, type Submission, type Task, type Student } from './model';
import { Attempt } from './submission';

function Mark({ ctx, row, canRedo }: { ctx: Context; row: Submission; canRedo: boolean }) {
  const [score, setScore] = useState(row.score === null ? '' : String(row.score));
  const [feedback, setFeedback] = useState(row.comment);
  const [reason, setReason] = useState('');
  const [redo, setRedo] = useState(false);
  const [note, setNote] = useState('');
  const [due, setDue] = useState(defaultDue);
  const { save, busy, error } = useSave();
  const revised = row.score !== null && Number(score) !== row.score;
  function grade(publish: boolean) {
    void save(async () => {
      if (!score || !Number.isFinite(Number(score)) || Number(score) < 0 || Number(score) > 10)
        throw new Error('Nhập điểm từ 0 đến 10.');
      if (revised && !reason.trim()) throw new Error('Hãy nhập lý do sửa điểm.');
      await api('/work/submissions/' + row.id + '/grade', 'POST', {
        score: Number(score),
        comment: feedback,
        reason,
        publish,
      });
      ctx.toast(publish ? 'Đã công bố điểm và nhận xét.' : 'Đã lưu điểm. Học sinh chưa thấy kết quả.');
      ctx.refresh();
    });
  }
  function request() {
    void save(async () => {
      if (!due || Date.parse(deadline(due)) <= Date.now())
        throw new Error('Hãy chọn hạn nộp mới trong tương lai.');
      await api('/work/submissions/' + row.id + '/redo', 'POST', {
        comment: note,
        dueAt: deadline(due),
      });
      ctx.toast('Đã yêu cầu học sinh làm lại.');
      ctx.refresh();
    });
  }
  return (
    <fieldset disabled={busy} className="wk-fields wk-answer">
      {redo ? (
        <>
          <h3>Yêu cầu làm lại</h3>
          <p className="muted">
            Lần nộp này được giữ để đối chiếu. Bảng điểm sẽ chờ kết quả của lần nộp mới.
          </p>
          <Deadline value={due} onChange={setDue} />
          <label className="field">
            Hướng dẫn làm lại
            <textarea rows={3} maxLength={5000} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <div className="row">
            <button type="button" className="primary" onClick={request}>
              <Send size={16} />
              Gửi yêu cầu
            </button>
            <button type="button" className="outline" onClick={() => setRedo(false)}>
              Quay lại
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="wk-grade">
            <label className="field">
              Điểm / 10
              <input
                type="number"
                min="0"
                max="10"
                step="any"
                inputMode="decimal"
                value={score}
                onChange={(e) => setScore(e.target.value)}
              />
            </label>
            <label className="field">
              Nhận xét
              <textarea
                rows={2}
                maxLength={5000}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
              />
            </label>
          </div>
          {revised && (
            <label className="field">
              Lý do sửa điểm
              <input value={reason} maxLength={5000} onChange={(e) => setReason(e.target.value)} />
            </label>
          )}
          <div className="row">
            <button type="button" className="primary" onClick={() => grade(true)}>
              <Send size={16} />
              {row.published ? 'Công bố thay đổi' : 'Công bố điểm'}
            </button>
            {!row.published && (
              <button type="button" className="outline" onClick={() => grade(false)}>
                <Save size={16} />
                Lưu điểm
              </button>
            )}
            {canRedo && (
              <button type="button" className="wk-link" onClick={() => setRedo(true)}>
                <RotateCcw size={16} />
                Yêu cầu làm lại
              </button>
            )}
          </div>
        </>
      )}
      <Feedback error={error} />
    </fieldset>
  );
}

export function Review({ ctx, task, students }: { ctx: Context; task: Task; students: Student[] }) {
  const rows = roster(task, students);
  const [filter, setFilter] = useState<Status | 'all'>(
    ctx.page === 'grade-work' ? (rows.some((r) => r.state === 'pending') ? 'pending' : 'graded') : 'all',
  );
  const [selected, setSelected] = useState('');
  const filtered = rows.filter((r) => filter === 'all' || r.state === filter);
  const current = filtered.find((r) => r.student.id === selected) ?? filtered[0];
  const latest = current?.attempts[0];
  return (
    <div className="wk-review">
      <div className="row wk-tabs">
        <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
          Tất cả ({rows.length})
        </button>
        {(Object.keys(statuses) as Status[]).map((key) => {
          const count = rows.filter((r) => r.state === key).length;
          return count || filter === key ? (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {statuses[key]} ({count})
            </button>
          ) : null;
        })}
      </div>
      {current ? (
        <div className="wk-review-layout">
          <div className="wk-roster">
            {filtered.map(({ student, state, attempts }) => (
              <button
                key={student.id}
                type="button"
                aria-pressed={current.student.id === student.id}
                onClick={() => setSelected(student.id)}
              >
                <span>
                  <strong>{student.name}</strong>
                  <small>@{student.username}</small>
                </span>
                <small>
                  {state === 'missing' && !student.active ? 'Đã rời lớp' : statuses[state]}
                  {attempts[0]?.late ? ' · Muộn' : ''}
                </small>
              </button>
            ))}
          </div>
          <div className="wk-review-main" key={current.student.id}>
            <div>
              <h3>{current.student.name}</h3>
              <span className="muted">
                @{current.student.username}
                {current.student.active ? '' : ' · Đã rời lớp'}
              </span>
            </div>
            {latest ? (
              <>
                <Attempt row={latest} teacher />
                {current.attempts.length > 1 && (
                  <details className="wk-history">
                    <summary>Các lần nộp trước ({current.attempts.length - 1})</summary>
                    {current.attempts.slice(1).map((row) => (
                      <Attempt key={row.id} row={row} teacher />
                    ))}
                  </details>
                )}
                {!latest.redoDueAt && (
                  <Mark
                    ctx={ctx}
                    row={latest}
                    key={latest.id + '-' + latest.updatedAt}
                    canRedo={current.student.active}
                  />
                )}
              </>
            ) : (
              <div className="wk-note">
                {current.student.active
                  ? 'Chưa nộp · Hạn ' + when(task.dueAt)
                  : 'Học sinh đã rời lớp trước khi nộp bài.'}
              </div>
            )}
          </div>
        </div>
      ) : (
        <Empty>Không còn bài nào trong nhóm này.</Empty>
      )}
    </div>
  );
}

type QueueItem = { sourceId: string; courseId: string; title: string; pending: number; graded: number };
export function Queue({
  ctx,
  version,
  open,
}: {
  ctx: Context;
  version: number;
  open: (item: QueueItem) => void;
}) {
  const { data, error } = useData<QueueItem[]>('/work/reviews', version);
  const items = data?.filter((item) => !ctx.courseId || item.courseId === ctx.courseId);
  return (
    <div className="panel wk-card">
      <div className="row between">
        <h3>Bài cần chấm và trả điểm</h3>
        <button className="wk-link" type="button" onClick={() => ctx.go('homework', ctx.courseId)}>
          Tất cả bài tập
          <ChevronRight size={16} />
        </button>
      </div>
      <Feedback error={error} retry={ctx.refresh} />
      {!items && !error && <div className="muted">Đang tải danh sách…</div>}
      {items?.length === 0 && <Empty>Đã chấm và trả hết bài đã nộp.</Empty>}
      {items?.map((item) => (
        <button type="button" key={item.sourceId} className="wk-queue-item" onClick={() => open(item)}>
          <span className="wk-title">
            <span className="wk-mark">
              <ClipboardCheck size={19} />
            </span>
            <span>
              <strong>{item.title}</strong>
              <span className="wk-meta">
                {ctx.courses.find((course) => course.id === item.courseId)?.name}
              </span>
            </span>
          </span>
          <span className="row">
            {item.pending > 0 && <span className="badge">{item.pending} chờ chấm</span>}
            {item.graded > 0 && <span className="wk-meta">{item.graded} chờ trả bài</span>}
            <ChevronRight size={16} />
          </span>
        </button>
      ))}
    </div>
  );
}
