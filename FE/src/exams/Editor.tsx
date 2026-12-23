import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Copy,
  Eye,
  FilePenLine,
  Plus,
  Save,
  Send,
  Trash2,
} from 'lucide-react';
import { api, Course } from '../lib';
import {
  Bank,
  blank,
  Draft,
  entries,
  errorMessage,
  format,
  inputTime,
  policies,
  Question,
  toISO,
  types,
} from './model';
import { QuestionEditor, QuestionView } from './Questions';

type Props = { bank: Bank[]; toast: (m: string) => void; reload: () => Promise<void> };
function BankList({
  bank,
  select,
  remove,
}: {
  bank: Bank[];
  select: (item: Bank) => void;
  remove?: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const shown = bank.filter(({ content: q }) =>
    [q.prompt, q.lesson, q.hsk, q.difficulty, q.skill, types[q.type]]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <div className="stack">
      <input
        type="search"
        placeholder="Tìm câu hỏi, HSK, bài học, kỹ năng…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {!shown.length && (
        <div className="panel muted">
          {bank.length
            ? 'Không có câu hỏi phù hợp.'
            : 'Ngân hàng trống. Lưu câu hỏi để sử dụng trong nhiều đề.'}
        </div>
      )}
      {shown.map((item) => (
        <div className="panel row between" key={item.id}>
          <div className="ex-grow">
            <small className="muted">
              {[
                types[item.content.type],
                item.content.hsk,
                item.content.lesson,
                item.content.skill,
                item.content.difficulty,
              ]
                .filter(Boolean)
                .join(' · ')}
            </small>
            <div className="ex-name">{item.content.prompt}</div>
          </div>
          <div className="row">
            <button className="outline" onClick={() => select(item)}>
              {remove ? 'Chỉnh sửa' : 'Thêm vào đề'}
            </button>
            {remove && (
              <button className="ex-link" aria-label="Xóa câu hỏi" onClick={() => remove(item.id)}>
                <Trash2 size={17} />
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
export function QuestionBank({ bank, reload, toast }: Props) {
  const [item, setItem] = useState<Bank | null>(null);
  const [busy, setBusy] = useState(false);
  async function update(id?: string) {
    if (id && !window.confirm('Xóa câu hỏi này khỏi ngân hàng? Đề đã lưu vẫn giữ nguyên.')) return;
    setBusy(true);
    try {
      if (id) await api('/exams/bank/' + id, 'DELETE');
      else if (item)
        await api('/exams/bank', 'POST', { id: item.id || undefined, content: item.content });
      setItem(null);
      toast(id ? 'Đã xóa câu hỏi.' : 'Đã lưu vào ngân hàng.');
      await reload();
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  if (item)
    return (
      <div className="panel stack">
        <h3>{item.id ? 'Chỉnh sửa câu hỏi' : 'Thêm câu hỏi'}</h3>
        <QuestionEditor
          q={item.content}
          change={(content) => setItem({ ...item, content })}
          toast={toast}
        />
        <div className="row">
          <button className="primary" disabled={busy} onClick={() => void update()}>
            <Save size={16} /> Lưu câu hỏi
          </button>
          <button className="outline" onClick={() => setItem(null)}>
            Hủy
          </button>
        </div>
      </div>
    );
  return (
    <div className="stack">
      <div className="row between">
        <h3>{bank.length} câu hỏi</h3>
        <button className="primary" onClick={() => setItem({ id: '', content: blank() })}>
          <Plus size={16} />
          Thêm câu hỏi
        </button>
      </div>
      <BankList bank={bank} select={setItem} remove={(id) => void update(id)} />
    </div>
  );
}

type EditorProps = Props & { initial: Draft; close: () => void; assign: (d: Draft) => void };
export function Editor({ initial, bank, close, assign, reload, toast }: EditorProps) {
  const [draft, setDraft] = useState(initial);
  const [active, setActive] = useState(0);
  const [mode, setMode] = useState<'write' | 'bank' | 'preview'>('write');
  const [busy, setBusy] = useState(false);
  const qs = draft.questions;
  const total = qs.reduce((n, q) => n + q.points, 0);
  function list(questions: Question[], index: number) {
    setDraft({ ...draft, questions });
    setActive(index);
  }
  function add(q: Question) {
    list([...qs, q], qs.length);
    setMode('write');
  }
  function move(i: number, delta: number) {
    const copy = qs.slice();
    copy.splice(i + delta, 0, ...copy.splice(i, 1));
    list(copy, i + delta);
  }
  async function save(action: 'save' | 'assign' | 'bank') {
    setBusy(true);
    try {
      if (action === 'bank') {
        await api('/exams/bank', 'POST', { content: qs[active] });
        toast('Đã thêm câu hỏi vào ngân hàng.');
      } else {
        if (!draft.title.trim()) throw new Error('Nhập tên đề trước khi lưu.');
        const saved = await api<Draft>('/exams/drafts', 'POST', draft);
        setDraft(saved);
        if (action === 'assign') assign(saved);
        else toast('Đã lưu bản nháp.');
      }
      await reload();
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  if (mode === 'bank')
    return (
      <div className="stack">
        <div className="row between">
          <h3>Chọn câu từ ngân hàng</h3>
          <button className="outline" onClick={() => setMode('write')}>
            Quay lại đề
          </button>
        </div>
        <BankList bank={bank} select={(item) => add(item.content)} />
      </div>
    );
  return (
    <div className="stack">
      <div className="panel stack">
        <div className="row between">
          <h3>{mode === 'preview' ? 'Xem trước bài làm' : 'Nội dung đề kiểm tra'}</h3>
          <button className="ex-link" onClick={close}>
            Về danh sách đề
          </button>
        </div>
        <label className="field">
          Tên đề kiểm tra
          <input
            value={draft.title}
            placeholder="Ví dụ · Kiểm tra bài 1 – HSK 1"
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          />
        </label>
        <div className="row between">
          <span className="muted">
            {qs.length} câu · {format(total)} điểm · Quy về thang 10
          </span>
          <button className="outline" onClick={() => setMode(mode === 'preview' ? 'write' : 'preview')}>
            {mode === 'preview' ? (
              <>
                <FilePenLine size={16} />
                Tiếp tục soạn
              </>
            ) : (
              <>
                <Eye size={16} />
                Xem trước
              </>
            )}
          </button>
        </div>
      </div>
      {mode === 'preview' ? (
        <Preview qs={qs} />
      ) : (
        <>
          {qs.map((q, i) => (
            <div key={i} className="panel stack">
              <div className="row between">
                <button className="ex-title ex-grow" onClick={() => setActive(i)}>
                  {i + 1}. {i === active ? types[q.type] : q.prompt || 'Câu hỏi chưa đặt tên'}
                </button>
                <div className="row">
                  <button
                    className="ex-link"
                    aria-label="Chuyển lên"
                    disabled={!i}
                    onClick={() => move(i, -1)}
                  >
                    <ArrowUp size={17} />
                  </button>
                  <button
                    className="ex-link"
                    aria-label="Chuyển xuống"
                    disabled={i === qs.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowDown size={17} />
                  </button>
                  <button className="ex-link" aria-label="Sao chép câu" onClick={() => add(q)}>
                    <Copy size={17} />
                  </button>
                  <button
                    className="ex-link"
                    aria-label="Xóa câu"
                    onClick={() => {
                      if (!q.prompt || window.confirm('Xóa câu hỏi khỏi đề?'))
                        list(
                          qs.filter((_, j) => i !== j),
                          Math.max(0, i - 1),
                        );
                    }}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              </div>
              {i === active && (
                <>
                  <QuestionEditor
                    q={q}
                    previous={qs[i - 1]}
                    change={(next) =>
                      list(
                        qs.map((x, j) => (i === j ? next : x)),
                        i,
                      )
                    }
                    toast={toast}
                  />
                  <button disabled={busy} className="ex-link" onClick={() => void save('bank')}>
                    <BookOpen size={16} /> Lưu riêng vào ngân hàng
                  </button>
                </>
              )}
            </div>
          ))}
          <div className="row">
            <button className="outline" onClick={() => add(blank())}>
              <Plus size={16} />
              Thêm câu hỏi
            </button>
            <button className="outline" onClick={() => setMode('bank')}>
              <BookOpen size={16} />
              Chọn từ ngân hàng
            </button>
          </div>
        </>
      )}
      <div className="panel row ex-actions">
        <button className="outline" disabled={busy} onClick={() => void save('save')}>
          <Save size={16} />
          Lưu nháp
        </button>
        <button className="primary" disabled={busy || !qs.length} onClick={() => void save('assign')}>
          <Send size={16} />
          Giao đề
        </button>
      </div>
    </div>
  );
}
function Preview({ qs }: { qs: Question[] }) {
  const [answers, setAnswers] = useState<(string | string[])[]>([]);
  return (
    <>
      {qs.map((q, i) => (
        <div className="panel" key={i}>
          <QuestionView
            q={q}
            index={i}
            answer={answers[i]}
            change={(value) =>
              setAnswers((old) => {
                const next = old.slice();
                next[i] = value;
                return next;
              })
            }
          />
        </div>
      ))}
    </>
  );
}

export function Assign({
  draft,
  courses,
  courseId,
  cancel,
  done,
  toast,
}: {
  draft: Draft;
  courses: Course[];
  courseId: string;
  cancel: () => void;
  done: () => void;
  toast: (msg: string) => void;
}) {
  const [ids, setIds] = useState<string[]>(courses.some((c) => c.id === courseId) ? [courseId] : []);
  const [open, setOpen] = useState(() => inputTime());
  const [close, setClose] = useState(() => inputTime(new Date(Date.now() + 7 * 86400000)));
  const [reveal, setReveal] = useState('');
  const [busy, setBusy] = useState(false);
  const [category, setCategory] = useState('Kiểm tra');
  const [duration, setDuration] = useState('30');
  const [limit, setLimit] = useState('1');
  const [policy, setPolicy] = useState('best');
  async function send(confirmed = false): Promise<void> {
    setBusy(true);
    try {
      await api('/exams/drafts/' + draft.id + '/assign', 'POST', {
        courseIds: ids,
        opensAt: toISO(open),
        closesAt: toISO(close),
        revealAt: reveal ? toISO(reveal) : null,
        category,
        duration: Number(duration),
        limit: Number(limit),
        policy,
        confirmed,
      });
      toast('Đã giao đề cho ' + ids.length + ' lớp.');
      done();
    } catch (e) {
      const msg = errorMessage(e);
      if (!confirmed && msg.startsWith('Trùng học sinh')) {
        if (window.confirm(msg)) await send(true);
      } else toast(msg);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="panel stack"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <div>
        <h3>Giao đề · {draft.title}</h3>
        <p className="muted">
          Mỗi lớp nhận một bản cố định. Để đặt lịch khác nhau, hãy giao riêng từng lớp.
        </p>
      </div>
      <strong>Chọn lớp nhận đề</strong>
      <div className="grid2">
        {courses.map((c) => (
          <label key={c.id} className={'ex-choice' + (ids.includes(c.id) ? ' chosen' : '')}>
            <input
              type="checkbox"
              checked={ids.includes(c.id)}
              onChange={(e) => setIds(e.target.checked ? [...ids, c.id] : ids.filter((x) => x !== c.id))}
            />
            {c.name}
          </label>
        ))}
      </div>
      {!courses.length && <small>Hãy tạo lớp trước khi giao đề.</small>}
      <div className="grid2">
        <label className="field">
          Mở đề · giờ Việt Nam
          <input type="datetime-local" required value={open} onChange={(e) => setOpen(e.target.value)} />
        </label>
        <label className="field">
          Đóng đề · giờ Việt Nam
          <input
            type="datetime-local"
            required
            value={close}
            onChange={(e) => setClose(e.target.value)}
          />
        </label>
        <label className="field">
          Thời lượng (phút)
          <input
            required
            type="number"
            min="1"
            max="1440"
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
          />
        </label>
        <label className="field">
          Số lượt làm
          <input
            required
            type="number"
            min="1"
            max="50"
            value={limit}
            onChange={(e) => setLimit(e.target.value)}
          />
        </label>
        <label className="field">
          Cách lấy điểm
          <select value={policy} onChange={(e) => setPolicy(e.target.value)}>
            {entries(policies).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Nhóm điểm
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {['Kiểm tra', 'Giữa kỳ', 'Cuối kỳ'].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="field">
        Cho xem bài và lời giải từ (để trống để ẩn)
        <input
          type="datetime-local"
          min={close}
          value={reveal}
          onChange={(e) => setReveal(e.target.value)}
        />
      </label>
      <small className="muted">
        Học sinh chỉ thấy lời giải sau khi giáo viên công bố điểm và tất cả lớp cùng nhận phiên bản này
        đã thi xong.
      </small>
      <div className="row">
        <button className="primary" disabled={busy || !ids.length}>
          <Send size={16} />
          Xác nhận giao đề
        </button>
        <button type="button" className="outline" onClick={cancel}>
          Hủy
        </button>
      </div>
    </form>
  );
}
