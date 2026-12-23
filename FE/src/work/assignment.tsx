import { useState, type FormEvent } from 'react';
import { ChevronLeft, Send } from 'lucide-react';
import { api } from '../lib';
import { FilePicker, sendFiles, type Attachment } from './files';
import { formats, type Student } from './model';
import { type Context, deadline, Deadline, defaultDue, Feedback, toggle, useSave } from './ui';

export function CreateAssignment({
  ctx,
  students,
  close,
}: {
  ctx: Context;
  students: Student[];
  close: () => void;
}) {
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [kind, setKind] = useState('text');
  const [category, setCategory] = useState('Bài tập');
  const [dueAt, setDueAt] = useState(defaultDue);
  const [late, setLate] = useState(false);
  const [individual, setIndividual] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [files, setFiles] = useState<Attachment[]>([]);
  const { save, busy, error } = useSave();
  const active = students.filter((student) => student.active);
  function create(event: FormEvent) {
    event.preventDefault();
    void save(async () => {
      if (!active.length) throw new Error('Hãy thêm học sinh vào lớp trước khi giao bài.');
      if (individual && !selected.length) throw new Error('Hãy chọn học sinh nhận bài.');
      const due = deadline(dueAt);
      if (new Date(due) <= new Date()) throw new Error('Hãy chọn hạn nộp trong tương lai.');
      const fileIds = await sendFiles(files);
      await api('/work/assignments', 'POST', {
        courseId: ctx.courseId,
        title,
        instructions,
        kind,
        category,
        dueAt: due,
        allowLate: late,
        userIds: individual ? selected : undefined,
        fileIds,
      });
      ctx.toast('Đã giao bài tập.');
      close();
      ctx.refresh();
    });
  }
  return (
    <form className="panel" onSubmit={create}>
      <fieldset disabled={busy} className="wk-fields">
        <div>
          <button type="button" className="wk-link" onClick={close}>
            <ChevronLeft size={16} />
            Danh sách bài tập
          </button>
        </div>
        <label className="field">
          Tên bài tập
          <input
            required
            value={title}
            maxLength={200}
            placeholder="Ví dụ, Bài 6 · Viết chữ Hán"
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label className="field">
          Hướng dẫn
          <textarea
            value={instructions}
            rows={4}
            maxLength={20000}
            placeholder="Nội dung và yêu cầu bài làm"
            onChange={(e) => setInstructions(e.target.value)}
          />
        </label>
        <FilePicker files={files} change={setFiles} />
        <div className="grid2">
          <label className="field">
            Hình thức trả lời
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              {Object.entries(formats).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Nhóm điểm
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              {['Bài tập', 'Kiểm tra', 'Giữa kỳ', 'Cuối kỳ'].map((label) => (
                <option key={label}>{label}</option>
              ))}
            </select>
          </label>
          <Deadline value={dueAt} onChange={setDueAt} />
          <label className="wk-check wk-middle">
            <input type="checkbox" checked={late} onChange={(e) => setLate(e.target.checked)} />
            Cho phép nộp muộn
          </label>
        </div>
        <div className="wk-group">
          <strong>Người nhận</strong>
          <div className="row">
            <label className="wk-check">
              <input
                type="radio"
                name="scope"
                checked={!individual}
                onChange={() => setIndividual(false)}
              />
              Cả lớp ({active.length})
            </label>
            <label className="wk-check">
              <input
                type="radio"
                name="scope"
                checked={individual}
                onChange={() => setIndividual(true)}
              />
              Chọn học sinh ({selected.length})
            </label>
          </div>
          {individual && (
            <div className="wk-choices">
              {active.map((student) => (
                <label className="wk-check" key={student.id}>
                  <input
                    type="checkbox"
                    checked={selected.includes(student.id)}
                    onChange={() => setSelected(toggle(selected, student.id))}
                  />
                  <span>
                    {student.name} <small className="muted">@{student.username}</small>
                  </span>
                </label>
              ))}
            </div>
          )}
          {!active.length && (
            <p className="muted">
              Lớp chưa có học sinh.{' '}
              <button className="wk-link" type="button" onClick={() => ctx.go('classes', ctx.courseId)}>
                Quản lý lớp
              </button>
            </p>
          )}
        </div>
        <Feedback error={error} />
        <div className="row">
          <button type="submit" className="primary" disabled={!active.length}>
            <Send size={16} />
            {busy ? 'Đang giao…' : 'Giao bài'}
          </button>
          <button type="button" className="outline" onClick={close}>
            Hủy
          </button>
        </div>
      </fieldset>
    </form>
  );
}
