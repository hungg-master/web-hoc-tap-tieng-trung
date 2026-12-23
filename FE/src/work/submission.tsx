import { useState, type FormEvent } from 'react';
import { CheckCircle, Send } from 'lucide-react';
import { api } from '../lib';
import { FilePicker, Files, sendFiles, type Attachment } from './files';
import { type Submission, type Task } from './model';
import { type Context, Feedback, useSave, when } from './ui';

export function Attempt({ row, teacher = false }: { row: Submission; teacher?: boolean }) {
  return (
    <section className="wk-attempt">
      <div className="row">
        <strong>Lần nộp {row.attempt}</strong>
        <span className="wk-meta">{when(row.submittedAt)}</span>
        {row.late && <span className="badge">Nộp muộn</span>}
      </div>
      {row.answer && <p className="wk-prose">{row.answer}</p>}
      <Files files={row.files} />
      {row.score !== null && (teacher || row.published) && (
        <div className="wk-result">
          <strong>{row.score.toLocaleString('vi-VN')}/10</strong>
          <small>{row.published ? 'Đã công bố' : 'Chưa công bố'}</small>
          {row.comment && <p className="wk-prose">{row.comment}</p>}
        </div>
      )}
      {row.redoDueAt && (
        <div className="wk-note">
          <strong>Yêu cầu làm lại · Hạn {when(row.redoDueAt)}</strong>
          {row.redoNote && <p className="wk-prose">{row.redoNote}</p>}
        </div>
      )}
      {teacher && !!row.changes?.length && (
        <details>
          <summary>Lịch sử sửa điểm</summary>
          {row.changes.map((change) => (
            <p key={change.id} className="wk-prose">
              {when(change.createdAt)} · {change.oldScore} → {change.newScore} · {change.reason}
            </p>
          ))}
        </details>
      )}
    </section>
  );
}

function Answer({ ctx, task }: { ctx: Context; task: Task }) {
  const [answer, setAnswer] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [recording, setRecording] = useState(false);
  const [submitted, setSubmitted] = useState<Submission>();
  const { save, busy, error } = useSave();
  const previous = task.submissions[0];
  const overdue = Date.now() > Date.parse(previous?.redoDueAt ?? task.dueAt);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (recording) return;
    void save(async () => {
      if (task.kind === 'text' && !answer.trim()) throw new Error('Hãy nhập câu trả lời.');
      if (task.kind !== 'text' && !files.length) throw new Error('Hãy đính kèm bài làm trước khi nộp.');
      const fileIds = await sendFiles(files);
      const row = await api<Submission>('/work/assignments/' + task.id + '/submit', 'POST', {
        answer,
        fileIds,
      });
      setSubmitted(row);
      ctx.toast('Đã nộp bài lúc ' + when(row.submittedAt) + (row.late ? ' · Nộp muộn' : ''));
      ctx.refresh();
    });
  }
  if (submitted) return <div className="wk-result">Đã nộp lúc {when(submitted.submittedAt)}</div>;
  if (overdue && !task.allowLate)
    return <div className="wk-note">Đã hết hạn nộp. Hãy liên hệ giáo viên nếu bạn cần hỗ trợ.</div>;
  return (
    <form onSubmit={submit} className="wk-answer">
      <fieldset className="wk-fields" disabled={busy}>
        <h3>{previous ? 'Bài làm lại' : 'Bài làm của bạn'}</h3>
        {overdue && (
          <div className="wk-note">
            Đã quá hạn. Giáo viên vẫn nhận bài và hệ thống sẽ đánh dấu nộp muộn.
          </div>
        )}
        {task.kind === 'photo' && (
          <p className="muted">Chụp hoặc chọn ảnh. Dùng mũi tên để xếp đúng thứ tự trang.</p>
        )}
        {task.kind === 'audio' && (
          <p className="muted">Thu âm hoặc chọn một tệp có sẵn. Nghe lại trước khi nộp bài.</p>
        )}
        {task.kind !== 'text' && (
          <FilePicker
            kind={task.kind}
            files={files}
            change={setFiles}
            recording={recording}
            onRecording={setRecording}
          />
        )}
        <label className="field">
          {task.kind === 'text' ? 'Câu trả lời' : 'Ghi chú cho giáo viên (không bắt buộc)'}
          <textarea
            rows={task.kind === 'text' ? 6 : 2}
            maxLength={30000}
            required={task.kind === 'text'}
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
          />
        </label>
        {task.kind === 'text' && <FilePicker files={files} change={setFiles} />}
        <Feedback error={error} />
        <div>
          <button type="submit" className="primary" disabled={recording}>
            <Send size={16} />
            {busy ? 'Đang nộp…' : previous ? 'Nộp lại' : 'Nộp bài'}
          </button>
        </div>
      </fieldset>
    </form>
  );
}

export function StudentTask({ ctx, task }: { ctx: Context; task: Task }) {
  const [latest, ...older] = task.submissions;
  const canSubmit = !latest || !!latest.redoDueAt;
  return (
    <>
      {latest && !canSubmit && (
        <div className="row wk-success">
          <CheckCircle size={16} />
          {latest.published ? 'Giáo viên đã trả bài' : 'Đã nộp · Chờ giáo viên trả bài'}
        </div>
      )}
      {latest && <Attempt row={latest} />}
      {canSubmit && <Answer ctx={ctx} task={task} />}
      {!!older.length && (
        <details className="wk-history">
          <summary>Các lần nộp trước ({older.length})</summary>
          {older.map((row) => (
            <Attempt key={row.id} row={row} />
          ))}
        </details>
      )}
    </>
  );
}
