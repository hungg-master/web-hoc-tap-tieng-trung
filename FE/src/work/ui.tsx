import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BookOpen, X } from 'lucide-react';
import { api, dateText, timeText, type FeatureProps } from '../lib';

export type Context = FeatureProps & { refresh: () => void };
export const when = (stamp: string) => timeText(stamp) + ' · ' + dateText(stamp);
export const deadline = (local: string) =>
  new Date(local + (local.length === 16 ? ':00' : '') + '+07:00').toISOString();
export const defaultDue = () =>
  new Date(Date.now() + (7 * 24 + 7) * 3600000).toISOString().slice(0, 10) + 'T23:59';
export const message = (error: unknown) =>
  error instanceof Error ? error.message : 'Có lỗi xảy ra. Vui lòng thử lại.';

export function useData<T>(path: string, version: number) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    setError('');
    api<T>(path)
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((err) => {
        if (!cancelled) setError(message(err));
      });
    return () => {
      cancelled = true;
    };
  }, [path, version]);
  return { data, error };
}

export function useSave() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  async function save(action: () => Promise<void>) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
      saving.current = false;
    }
  }
  return { busy, error, save };
}

export function Dialog({
  title,
  onClose,
  children,
  busy = false,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  busy?: boolean;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={'wk-dialog' + (wide ? ' wk-wide' : '')}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="row between wk-dialog-title">
        <h3>{title}</h3>
        <button type="button" disabled={busy} className="wk-icon" onClick={onClose} aria-label="Đóng">
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="wk-empty">
      <BookOpen size={25} />
      <div>{children}</div>
    </div>
  );
}

export function Feedback({ error, retry }: { error: string; retry?: () => void }) {
  return error ? (
    <div className="wk-error row between" role="alert">
      {error}
      {retry && (
        <button type="button" className="outline" onClick={retry}>
          Thử lại
        </button>
      )}
    </div>
  ) : null;
}

export function Deadline({ value, onChange }: { value: string; onChange: (time: string) => void }) {
  return (
    <label className="field">
      Hạn nộp (giờ Việt Nam)
      <input type="datetime-local" required value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function toggle(items: string[], id: string) {
  return items.includes(id) ? items.filter((item) => item !== id) : [...items, id];
}
