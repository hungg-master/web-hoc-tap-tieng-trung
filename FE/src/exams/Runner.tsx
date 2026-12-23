import { useCallback, useEffect, useRef, useState } from 'react';
import { AlarmClock, CheckCheck, Headphones, Send } from 'lucide-react';
import { api } from '../lib';
import {
  Answer,
  Assignment,
  answerText,
  dateTime,
  errorMessage,
  format,
  policies,
  Review,
  Sitting,
} from './model';
import { QuestionView } from './Questions';

export function Preflight({
  a,
  start,
  cancel,
  busy,
  toast,
}: {
  a: Assignment;
  start: () => void;
  cancel: () => void;
  busy: boolean;
  toast: (m: string) => void;
}) {
  async function sample() {
    try {
      const ctx = new AudioContext();
      await ctx.resume();
      const volume = ctx.createGain();
      volume.gain.value = 0.09;
      volume.connect(ctx.destination);
      for (const [i, freq] of [440, 554, 659].entries()) {
        const tone = ctx.createOscillator();
        tone.frequency.value = freq;
        tone.connect(volume);
        tone.start(ctx.currentTime + 0.28 * i);
        tone.stop(ctx.currentTime + 0.28 * i + 0.22);
      }
      window.setTimeout(() => void ctx.close(), 1200);
    } catch {
      toast('Không phát được âm thanh. Hãy kiểm tra trình duyệt và loa.');
    }
  }
  return (
    <div className="panel stack">
      <h3>{a.title}</h3>
      <div className="grid2">
        <div className="ex-passage">
          Thời lượng · <strong>{a.duration} phút</strong>
        </div>
        <div className="ex-passage">
          Đóng đề · <strong>{dateTime(a.closesAt)}</strong>
        </div>
        <div className="ex-passage">
          Còn{' '}
          <strong>
            {a.limit - a.used} / {a.limit} lượt
          </strong>
        </div>
        <div className="ex-passage">
          Điểm · <strong>{policies[a.policy]}</strong>
        </div>
      </div>
      <p>
        Đồng hồ chạy liên tục từ lúc bắt đầu. Máy chủ sẽ thu bài khi hết thời lượng hoặc đến giờ đóng đề,
        tùy thời điểm nào đến trước.
      </p>
      <div className="row">
        <button className="outline" onClick={() => void sample()}>
          <Headphones size={16} />
          Thử âm thanh
        </button>
        <button className="primary" disabled={busy} onClick={start}>
          Bắt đầu làm bài
        </button>
        <button className="ex-link" onClick={cancel}>
          Quay lại
        </button>
      </div>
    </div>
  );
}

type Receipt = Pick<Sitting, 'revision' | 'now' | 'savedAt'> & { state: 'active' | 'submitted' };
const clock = (seconds: number) =>
  String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
const savedTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

export function Runner({ session, onEnd }: { session: Sitting; onEnd: (message: string) => void }) {
  const [answers, setAnswers] = useState(() =>
    session.questions.map((_, i) => session.answers[i] ?? ''),
  );
  const [saved, setSaved] = useState(session.savedAt);
  const [dirty, setDirty] = useState(false);
  const [failure, setFailure] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const end = useRef(performance.now() + (+new Date(session.deadline) - +new Date(session.now)));
  const [left, setLeft] = useState(() =>
    Math.max(0, Math.ceil((end.current - performance.now()) / 1000)),
  );
  const current = useRef(answers);
  const confirmed = useRef(answers);
  const revision = useRef(session.revision);
  const running = useRef(false);
  const finished = useRef(false);
  const submitNext = useRef(false);
  const mounted = useRef(false);
  const unanswered = answers
    .map((value, i) =>
      !answerText(value)?.trim() ||
      (session.questions[i].type === 'order' && value.length !== session.questions[i].options.length)
        ? i + 1
        : 0,
    )
    .filter(Boolean);
  const write = useCallback(
    async function sync() {
      const timedOut = performance.now() >= end.current;
      const submit = submitNext.current || timedOut;
      if (finished.current || running.current || (!submit && current.current === confirmed.current))
        return;
      running.current = true;
      const data = current.current;
      try {
        const payload = timedOut ? {} : { answers: data, revision: revision.current };
        const result = await api<Receipt>(
          '/exams/attempts/' + session.id + (submit ? '/submit' : ''),
          submit ? 'POST' : 'PUT',
          payload,
        );
        if (!mounted.current) return;
        if (result.state === 'submitted') {
          finished.current = true;
          onEnd(
            timedOut
              ? 'Đã hết giờ. Máy chủ đã thu những câu trả lời nhận được.'
              : 'Đã nộp bài. Bạn sẽ nhận thông báo khi có điểm.',
          );
          return;
        }
        revision.current = result.revision;
        confirmed.current = data;
        end.current = performance.now() + (+new Date(session.deadline) - +new Date(result.now));
        setDirty(data !== current.current);
        setSaved(result.savedAt);
        setFailure('');
      } catch (e) {
        if (!mounted.current) return;
        setFailure(errorMessage(e));
        if (submit) {
          setSubmitting(false);
          submitNext.current = false;
        }
      } finally {
        running.current = false;
        if (!submit && submitNext.current && mounted.current) void sync();
      }
    },
    [session, onEnd],
  );
  useEffect(() => {
    mounted.current = true;
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((end.current - performance.now()) / 1000));
      setLeft(remaining);
      if (!remaining && !finished.current && !running.current && !submitNext.current) {
        submitNext.current = true;
        setSubmitting(true);
        void write();
      }
    }, 1000);
    const retry = () => void write();
    const interval = window.setInterval(retry, 4000);
    const offline = () => setFailure('Mất kết nối. Không đóng trang trong khi chờ đồng bộ.');
    const beforeLeave = (event: BeforeUnloadEvent) => {
      if (current.current !== confirmed.current && !finished.current) {
        event.preventDefault();
        event.returnValue = true;
      }
    };
    window.addEventListener('online', retry);
    window.addEventListener('offline', offline);
    window.addEventListener('beforeunload', beforeLeave);
    return () => {
      mounted.current = false;
      window.clearInterval(timer);
      window.clearInterval(interval);
      window.removeEventListener('online', retry);
      window.removeEventListener('offline', offline);
      window.removeEventListener('beforeunload', beforeLeave);
    };
  }, [write]);
  useEffect(() => {
    if (!dirty) return;
    const t = window.setTimeout(() => void write(), 350);
    return () => window.clearTimeout(t);
  }, [answers, dirty, write]);
  function edit(i: number, value: Answer) {
    const next = current.current.slice();
    next[i] = value;
    current.current = next;
    setAnswers(next);
    setDirty(true);
  }
  function submit() {
    if (submitting || !left) return;
    if (
      !window.confirm(
        (unanswered.length ? 'Còn ' + unanswered.length + ' câu chưa hoàn thành. ' : '') +
          'Nộp bài ngay?',
      )
    )
      return;
    submitNext.current = true;
    setSubmitting(true);
    void write();
  }
  return (
    <div className="stack">
      <div className="panel ex-timer">
        <div className="row between">
          <strong className="row">
            <AlarmClock size={19} />
            {clock(left)}
          </strong>
          <span>
            {answers.length - unanswered.length}/{answers.length} câu
          </span>
          <button disabled={submitting || !left} className="primary" onClick={submit}>
            <Send size={15} />
            Nộp bài
          </button>
        </div>
        <div className="ex-sync" role="status">
          <CheckCheck size={15} />
          {saved ? 'Đã lưu lúc ' + savedTime(saved) : 'Chưa có lần lưu'}
          {dirty ? ' · Có thay đổi chưa đồng bộ' : ''}
        </div>
        {failure && (
          <div className="ex-warning" role="alert">
            {failure}{' '}
            <button className="ex-link" onClick={() => void write()}>
              Thử lại
            </button>
          </div>
        )}
      </div>
      <div className="panel stack">
        <h3>
          {session.title} · Lượt {session.number}
        </h3>
        <div className="ex-numbers">
          <span>Chưa xong</span>
          {unanswered.length ? (
            unanswered.map((n) => (
              <button
                key={n}
                onClick={() =>
                  document
                    .getElementById('ex-item-' + n)
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
              >
                {n}
              </button>
            ))
          ) : (
            <span>Đã trả lời hết</span>
          )}
        </div>
      </div>
      <fieldset className="ex-fields stack" disabled={submitting || !left}>
        {session.questions.map((q, i) => (
          <div id={'ex-item-' + (i + 1)} className="panel ex-item" key={i}>
            <QuestionView q={q} index={i} answer={answers[i]} change={(a) => edit(i, a)} />
          </div>
        ))}
        <div>
          <button className="primary" onClick={submit}>
            <Send size={16} />
            Nộp bài kiểm tra
          </button>
        </div>
      </fieldset>
    </div>
  );
}

export function Solutions({ a, review, close }: { a: Assignment; review: Review; close: () => void }) {
  return (
    <div className="stack">
      <div className="panel row between">
        <h3>
          {a.title} · {format(a.score)} / 10
        </h3>
        <button className="outline" onClick={close}>
          Quay lại
        </button>
      </div>
      {review.attempts.map((row) => (
        <div key={row.number} className="stack">
          <div className="panel stack">
            <strong>
              Lượt {row.number} · {format(row.score)} / 10
            </strong>
            {row.comment && <div>{row.comment}</div>}
          </div>
          {review.questions.map((q, i) => (
            <div className="panel stack" key={i}>
              <QuestionView q={q} index={i} answer={row.answers[i]} solution={q} />
              <strong>Điểm câu này · {format(row.marks[i])}</strong>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
