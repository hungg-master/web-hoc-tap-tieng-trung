import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, CalendarDays, MapPin, Video, X } from 'lucide-react';
import { api, type Course } from '../lib';

export type Student = { id: string; name: string; username: string };
export type Lesson = {
  id: string;
  courseId: string;
  title: string;
  place: string;
  startAt: string;
  endAt: string;
  cancelled: boolean;
  seriesId: string | null;
};

export function useLoad<T>(url: string) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ url: string; version: number; data?: T; error?: string }>();
  useEffect(() => {
    if (!url) return;
    let current = true;
    api<T>(url)
      .then((data) => {
        if (current) setResult({ url, version, data });
      })
      .catch((error) => {
        if (current) setResult({ url, version, error: error.message });
      });
    return () => {
      current = false;
    };
  }, [url, version]);
  const refresh = () => setVersion((n) => n + 1);
  const valid = result?.url === url && result.version === version;
  const error = valid ? result.error : undefined;
  const data = valid ? result.data : undefined;
  const feedback = error ? (
    <div className="panel row between">
      <ErrorLine error={error} />
      <button className="outline" onClick={refresh}>
        Thử lại
      </button>
    </div>
  ) : data === undefined && url ? (
    <div className="panel muted" role="status">
      Đang tải…
    </div>
  ) : null;
  return { data, refresh, feedback };
}

export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const running = useRef(false);
  async function run(operation: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      await operation();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể thực hiện thao tác. Vui lòng thử lại.');
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { run, busy, error, clear: () => setError('') };
}

export function ErrorLine({ error }: { error?: string }) {
  return error ? (
    <div role="alert" className="ckc-alert">
      <AlertCircle size={17} />
      {error}
    </div>
  ) : null;
}

export function Dialog({
  title,
  close,
  children,
  busy = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const label = useId();
  useEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      className="ckc-dialog"
      ref={ref}
      aria-labelledby={label}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="row between ckc-dialog-head">
        <h2 id={label}>{title}</h2>
        <button className="ckc-icon-btn" type="button" disabled={busy} aria-label="Đóng" onClick={close}>
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="ckc-empty">
      <CalendarDays size={26} />
      <div>{children}</div>
    </div>
  );
}

export function CourseSelect({
  courses,
  id,
  onChange,
  all = false,
}: {
  courses: Course[];
  id: string;
  onChange: (id: string) => void;
  all?: boolean;
}) {
  return (
    <select
      className="ckc-course-select"
      aria-label="Chọn lớp"
      value={id}
      onChange={(e) => onChange(e.target.value)}
      required={!all}
    >
      {all && <option value="">Tất cả lớp</option>}
      {courses.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  );
}

export function Place({ value }: { value: string }) {
  if (!value) return null;
  return /^https?:\/\//i.test(value) ? (
    <a className="ckc-place ckc-link" href={value} target="_blank" rel="noopener noreferrer">
      <Video size={16} />
      Vào phòng học
    </a>
  ) : (
    <span className="ckc-place muted">
      <MapPin size={15} />
      {value}
    </span>
  );
}

export function Segments<T extends string>({
  label,
  options,
  value,
  change,
}: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  change: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="ckc-segments">
      {options.map(([key, caption]) => (
        <button type="button" aria-pressed={key === value} key={key} onClick={() => change(key)}>
          {caption}
        </button>
      ))}
    </div>
  );
}
