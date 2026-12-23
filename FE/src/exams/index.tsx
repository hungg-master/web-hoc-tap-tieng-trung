'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  Copy,
  FilePenLine,
  FileText,
  Plus,
  Send,
} from 'lucide-react';
import { api, FeatureProps } from '../lib';
import { Assign, Editor, QuestionBank } from './Editor';
import { Grading } from './Grading';
import {
  Assignment,
  blank,
  dateTime,
  Draft,
  errorMessage,
  format,
  Library,
  Review,
  Sitting,
} from './model';
import { Preflight, Runner, Solutions } from './Runner';
import './exams.css';

const emptyDraft = (): Draft => ({ title: '', questions: [blank()] });
export default function Exams(props: FeatureProps) {
  return (
    <section className="ex-module">
      <Screen key={props.page + '-' + props.courseId} {...props} />
    </section>
  );
}
function Screen({ user, page, courseId, itemId, courses, go, toast, reload }: FeatureProps) {
  const teacher = user.role === 'teacher';
  const initialNew = page === 'new-exam' && teacher;
  const grading = teacher && page === 'grade-exam';
  const [course, setCourse] = useState(courseId || '');
  const [data, setData] = useState<Library>();
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | undefined>(() => (initialNew ? emptyDraft() : undefined));
  const [assignment, setAssignment] = useState<Draft>();
  const [selected, setSelected] = useState<string>(itemId || '');
  const [session, setSession] = useState<Sitting>();
  const [review, setReview] = useState<Review>();
  const [now, setNow] = useState(() => Date.now());
  const skew = useRef(0);
  const first = useRef(true);
  const load = useCallback(async () => {
    try {
      const lib = await api<Library>('/exams');
      skew.current = +new Date(lib.now) - Date.now();
      setNow(Date.now() + skew.current);
      setData(lib);
      setProblem('');
    } catch (e) {
      setProblem(errorMessage(e));
    }
  }, []);
  useEffect(() => {
    void load();
    const t = window.setInterval(() => setNow(Date.now() + skew.current), 10000);
    return () => window.clearInterval(t);
  }, [load]);
  const start = useCallback(
    async (a: Assignment) => {
      setBusy(true);
      try {
        const attempt = await api<Sitting>('/exams/assignments/' + a.id + '/start', 'POST', {
          number: a.active ? a.used : a.used + 1,
        });
        setSession(attempt);
        setSelected(a.id);
      } catch (e) {
        toast(errorMessage(e));
        setSelected('');
        await load();
      } finally {
        setBusy(false);
      }
    },
    [load, toast],
  );
  useEffect(() => {
    if (teacher || !data || !first.current) return;
    first.current = false;
    const active = data.assignments.filter(
      (a) => a.active && (!course || course === a.courseId) && (!itemId || itemId === a.id),
    );
    if (active.length === 1) void start(active[0]);
  }, [teacher, data, start, course, itemId]);
  const ended = useCallback(
    (message: string) => {
      setSession(undefined);
      setSelected('');
      toast(message);
      void load();
      void reload();
    },
    [load, toast, reload],
  );
  async function openReview(a: Assignment) {
    setBusy(true);
    try {
      setReview(await api<Review>('/exams/assignments/' + a.id));
      setSelected(a.id);
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  function list() {
    setSelected('');
    setReview(undefined);
    setDraft(undefined);
    setAssignment(undefined);
    if (initialNew) go('exams', course);
  }
  if (session) return <Runner session={session} onEnd={ended} />;
  if (!data)
    return (
      <div className="panel row">
        {problem ? (
          <>
            {problem}
            <button className="outline" onClick={() => void load()}>
              Thử lại
            </button>
          </>
        ) : (
          'Đang tải đề kiểm tra…'
        )}
      </div>
    );
  if (teacher && page === 'bank') return <QuestionBank bank={data.bank} toast={toast} reload={load} />;
  if (teacher && assignment)
    return (
      <Assign
        draft={assignment}
        courses={courses}
        courseId={course}
        toast={toast}
        cancel={() => setAssignment(undefined)}
        done={() => {
          list();
          void load();
          void reload();
        }}
      />
    );
  if (teacher && draft)
    return (
      <Editor
        bank={data.bank}
        initial={draft}
        toast={toast}
        reload={load}
        close={list}
        assign={(d) => {
          setDraft(d);
          setAssignment(d);
        }}
      />
    );
  const focus = data.assignments.find((a) => a.id === selected);
  if (focus) {
    if (teacher)
      return (
        <Grading
          a={focus}
          close={list}
          toast={toast}
          refresh={async () => {
            await load();
            await reload();
          }}
        />
      );
    if (
      !focus.active &&
      (focus.status === 'published' ||
        focus.status === 'exempt' ||
        focus.used >= focus.limit ||
        now < +new Date(focus.opensAt) ||
        now >= +new Date(focus.closesAt)) &&
      !review
    )
      return (
        <div className="panel stack">
          <h3>{focus.title}</h3>
          <p>
            {focus.status === 'published'
              ? 'Đã công bố điểm · ' + format(focus.score) + '/10'
              : focus.status === 'exempt'
                ? 'Bạn được miễn bài này.'
                : now < +new Date(focus.opensAt)
                  ? 'Mở đề lúc ' + dateTime(focus.opensAt)
                  : now >= +new Date(focus.closesAt)
                    ? 'Đã đóng đề.'
                    : 'Đã hết lượt làm bài.'}
          </p>
          <button className="outline" onClick={list}>
            Danh sách bài kiểm tra
          </button>
        </div>
      );
    if (review) return <Solutions a={focus} review={review} close={list} />;
    return (
      <Preflight a={focus} toast={toast} cancel={list} start={() => void start(focus)} busy={busy} />
    );
  }
  const rows = data.assignments.filter((a) => !course || a.courseId === course);
  if (grading) rows.sort((a, b) => b.pending - a.pending || b.ready - a.ready);
  return (
    <div className="stack">
      <div className="row between">
        <select aria-label="Lọc theo lớp" value={course} onChange={(e) => setCourse(e.target.value)}>
          <option value="">Tất cả lớp</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {teacher && !grading && (
          <div className="row">
            <button className="outline" onClick={() => go('bank', course)}>
              <BookOpen size={16} />
              Ngân hàng
            </button>
            <button className="primary" onClick={() => go('new-exam', course)}>
              <Plus size={16} />
              Tạo đề kiểm tra
            </button>
          </div>
        )}
      </div>
      {problem && (
        <div className="ex-warning row">
          {problem}
          <button className="outline" onClick={() => void load()}>
            Thử lại
          </button>
        </div>
      )}
      {teacher && !grading && (
        <div className="panel stack">
          <div className="row between">
            <h3>Đề đã soạn</h3>
            <span className="badge">{data.drafts.length} đề</span>
          </div>
          {!data.drafts.length && (
            <p className="muted">
              Tạo đề từ câu hỏi mới hoặc chọn từ ngân hàng. Mỗi lần giao sẽ giữ nguyên nội dung đã chọn.
            </p>
          )}
          {data.drafts.map((d) => (
            <div className="row between ex-draft" key={d.id}>
              <div className="row ex-grow">
                <span className="ex-symbol">
                  <FileText size={20} />
                </span>
                <div className="ex-grow">
                  <strong>{d.title}</strong>
                  <div className="muted">{d.questions.length} câu hỏi</div>
                </div>
              </div>
              <div className="row">
                <button className="ex-link" onClick={() => setDraft(d)}>
                  <FilePenLine size={16} />
                  Sửa
                </button>
                <button
                  className="ex-link"
                  onClick={() => setDraft({ questions: d.questions, title: d.title + ' (bản sao)' })}
                >
                  <Copy size={16} />
                  Sao chép
                </button>
                <button
                  className="outline"
                  disabled={!d.questions.length}
                  onClick={() => setAssignment(d)}
                >
                  <Send size={15} />
                  Giao đề
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="row between">
        <h3>{grading ? 'Bài kiểm tra cần chấm' : teacher ? 'Các lần giao' : 'Bài kiểm tra của tôi'}</h3>
        <button className="ex-link" onClick={() => void load()}>
          Làm mới
        </button>
      </div>
      {!rows.length && <div className="panel muted">Chưa có bài kiểm tra được giao.</div>}
      {rows.map((a) => {
        const early = now < +new Date(a.opensAt);
        const closed = now >= +new Date(a.closesAt);
        const exempt = a.status === 'exempt';
        const released = a.status === 'published';
        const canStart = !exempt && !closed && !early && !released && (a.active || a.used < a.limit);
        return (
          <article key={a.id} className="panel stack">
            <div className="row between">
              <div className="ex-grow">
                <span className="muted">
                  {courses.find((c) => c.id === a.courseId)?.name} · {a.category}
                </span>
                <div className="ex-name">{a.title}</div>
              </div>
              <span className="badge">
                {exempt ? 'Được miễn' : closed ? 'Đã đóng' : early ? 'Sắp mở' : 'Đang mở'}
              </span>
            </div>
            <div className="ex-period">
              <CalendarClock size={18} />
              <span>
                {dateTime(a.opensAt)}　→　{dateTime(a.closesAt)}
              </span>
              <span>
                {a.duration} phút · {a.limit} lượt
              </span>
            </div>
            {teacher ? (
              <div className="row between">
                <span>
                  {a.submitted}/{a.assigned} đã nộp · {a.pending} lượt chờ chấm · {a.ready} chờ công bố
                </span>
                <button className={a.pending ? 'primary' : 'outline'} onClick={() => setSelected(a.id)}>
                  Chấm và thống kê <ArrowRight size={15} />
                </button>
              </div>
            ) : (
              !exempt && (
                <div className="row between">
                  <div className="ex-grow">
                    {released ? (
                      <>
                        <strong className="ex-accent">{format(a.score)} / 10</strong>
                        {a.comment && <p className="ex-response">{a.comment}</p>}
                      </>
                    ) : a.active ? (
                      'Đang làm bài'
                    ) : a.used ? (
                      'Đã nộp ' + a.used + ' lượt · Chưa công bố điểm'
                    ) : (
                      'Chưa làm bài'
                    )}
                  </div>
                  {canStart && (
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() => (a.active ? void start(a) : setSelected(a.id))}
                    >
                      {a.active ? 'Tiếp tục làm bài' : a.used ? 'Làm lượt tiếp' : 'Vào làm bài'}
                      <ArrowRight size={15} />
                    </button>
                  )}
                  {released && a.revealAt && now >= +new Date(a.revealAt) && (
                    <button disabled={busy} className="outline" onClick={() => void openReview(a)}>
                      Xem lời giải
                    </button>
                  )}
                </div>
              )
            )}
          </article>
        );
      })}
    </div>
  );
}
