export type User = {
  id: string;
  name: string;
  username: string;
  role: 'teacher' | 'student';
  email: string | null;
};
export type Course = {
  id: string;
  name: string;
  level: string;
  place: string;
  mode?: string;
  code?: string;
  approval?: boolean;
  description: string;
  archived: boolean;
  startAt?: string | null;
  endAt?: string | null;
};
export type FeatureProps = {
  user: User;
  page: string;
  courseId: string;
  itemId?: string;
  courses: Course[];
  go: (page: string, courseId?: string, itemId?: string) => void;
  reload: () => Promise<void>;
  toast: (message: string) => void;
};
export type FileInfo = { id: string; name: string; mime: string; size: number };
export async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  let response: Response;
  try {
    response = await fetch('/api' + path, {
      method,
      cache: 'no-store',
      credentials: 'same-origin',
      headers: form
        ? { 'X-ChunKai': 'web' }
        : { 'Content-Type': 'application/json', 'X-ChunKai': 'web' },
      body: form ? body : body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('Mất kết nối. Vui lòng thử lại.');
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && path != '/me' && !path.startsWith('/auth/'))
      window.dispatchEvent(new Event('ck-expired'));
    throw new Error(result?.message || 'Không kết nối được máy chủ (' + response.status + ').');
  }
  return result;
}
export async function upload(file: File) {
  const data = new FormData();
  data.set('file', file);
  return api<FileInfo>('/files', 'POST', data);
}
export const fileUrl = (id: string) => '/api/files/' + encodeURIComponent(id);
export const localDay = (date: Date | string = new Date()) =>
  new Date(+new Date(date) + 7 * 3600000).toISOString().slice(0, 10);
export const dateText = (date: string | Date) =>
  new Date(date).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
export const timeText = (date: string | Date) =>
  new Date(date).toLocaleTimeString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
  });
