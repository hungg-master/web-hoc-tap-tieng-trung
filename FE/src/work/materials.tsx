import { useState, type FormEvent } from 'react';
import {
  BookOpen,
  ChevronLeft,
  CloudUpload,
  ExternalLink,
  Eye,
  EyeOff,
  Folder,
  FolderOpen,
  Pencil,
  Search,
  Trash2,
} from 'lucide-react';
import { api, dateText, type FileInfo } from '../lib';
import { FilePicker, Files, sendFiles, type Attachment } from './files';
import { type Context, Dialog, Empty, Feedback, toggle, useData, useSave } from './ui';

type Material = {
  id: string;
  title: string;
  note: string;
  courseIds: string[];
  folder: string;
  lesson: string;
  files: FileInfo[];
  link: string;
  hidden: boolean;
  createdAt: string;
};

function Editor({
  ctx,
  items,
  current,
  close,
}: {
  ctx: Context;
  items: Material[];
  current?: Material;
  close: (courseId?: string) => void;
}) {
  const [courses, setCourses] = useState(
    current?.courseIds.filter((id) => ctx.courses.some((c) => c.id === id)) ?? [ctx.courseId],
  );
  const [files, setFiles] = useState<Attachment[]>(current?.files ?? []);
  const [title, setTitle] = useState(current?.title ?? '');
  const [link, setLink] = useState(current?.link ?? '');
  const [note, setNote] = useState(current?.note ?? '');
  const [lesson, setLesson] = useState(current?.lesson ?? '');
  const [folder, setFolder] = useState(current?.folder ?? '');
  const [hidden, setHidden] = useState(current?.hidden ?? false);
  const { save, busy, error } = useSave();
  const folders = [...new Set(items.map((item) => item.folder).filter(Boolean))];
  const lessons = [...new Set(items.map((item) => item.lesson).filter(Boolean))];
  function submit(event: FormEvent) {
    event.preventDefault();
    void save(async () => {
      if (!courses.length) throw new Error('Hãy chọn ít nhất một lớp.');
      if (!files.length && !link.trim()) throw new Error('Thêm tệp hoặc liên kết trước khi lưu.');
      if (link && !/^https?:\/\//i.test(link.trim()))
        throw new Error('Liên kết cần bắt đầu bằng http:// hoặc https://.');
      const fileIds = await sendFiles(files);
      await api('/work/materials' + (current ? '/' + current.id : ''), current ? 'PUT' : 'POST', {
        title,
        fileIds,
        link: link.trim(),
        note,
        lesson,
        folder,
        hidden,
        courseIds: courses,
      });
      ctx.toast(
        current
          ? 'Đã cập nhật tài liệu.'
          : hidden
            ? 'Đã lưu tài liệu ở chế độ ẩn.'
            : 'Đã đăng tài liệu.',
      );
      close(courses.includes(ctx.courseId) ? ctx.courseId : courses[0]);
    });
  }
  return (
    <form className="panel" onSubmit={submit}>
      <fieldset className="wk-fields" disabled={busy}>
        <div className="row between">
          <button className="wk-link" type="button" onClick={() => close()}>
            <ChevronLeft size={16} />
            Danh sách tài liệu
          </button>
          {current && <span className="badge">Cập nhật tài liệu</span>}
        </div>
        <label className="field">
          Tên tài liệu
          <input
            required
            maxLength={200}
            placeholder="Ví dụ, Từ vựng chào hỏi · 问候"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <div className="grid2">
          <label className="field">
            Thư mục
            <input
              list="wk-folders"
              maxLength={120}
              placeholder="Chọn hoặc đặt tên thư mục mới"
              value={folder}
              onChange={(e) => setFolder(e.target.value)}
            />
            <datalist id="wk-folders">
              {folders.map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          </label>
          <label className="field">
            Bài học
            <input
              list="wk-lessons"
              maxLength={120}
              placeholder="Tên hoặc số bài học"
              value={lesson}
              onChange={(e) => setLesson(e.target.value)}
            />
            <datalist id="wk-lessons">
              {lessons.map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          </label>
        </div>
        <div className="wk-group">
          <strong>Chia sẻ với {courses.length} lớp</strong>
          <div className="wk-choices">
            {ctx.courses.map((course) => (
              <label key={course.id} className="wk-check">
                <input
                  type="checkbox"
                  checked={courses.includes(course.id)}
                  onChange={() => setCourses(toggle(courses, course.id))}
                />
                {course.name}
              </label>
            ))}
          </div>
        </div>
        <div className="wk-drop">
          <FilePicker
            files={files}
            change={(value) => {
              setFiles(value);
              if (!title && value.length) setTitle(value[0].name.replace(/\.[^.]+$/, '').slice(0, 200));
            }}
          />
          <small className="muted">PDF, Word, Excel, PowerPoint, ảnh hoặc âm thanh</small>
        </div>
        <label className="field">
          Liên kết ngoài
          <input
            type="url"
            maxLength={2048}
            placeholder="https://"
            value={link}
            onChange={(e) => setLink(e.target.value)}
          />
          <small className="muted">
            Với tệp bên ngoài, hãy cấp quyền xem cho học sinh tại nơi lưu tệp.
          </small>
        </label>
        <label className="field">
          Ghi chú
          <textarea
            rows={3}
            maxLength={5000}
            placeholder="Hướng dẫn ôn tập"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <label className="wk-check">
          <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />
          Ẩn với học sinh ở tất cả lớp đã chọn
        </label>
        <Feedback error={error} />
        <div className="row">
          <button className="primary" type="submit">
            <CloudUpload size={17} />
            {busy ? 'Đang lưu…' : current ? 'Lưu thay đổi' : hidden ? 'Lưu tài liệu' : 'Đăng tài liệu'}
          </button>
          <button type="button" className="outline" onClick={() => close()}>
            Hủy
          </button>
        </div>
      </fieldset>
    </form>
  );
}

function MaterialCard({ ctx, item, edit }: { ctx: Context; item: Material; edit: () => void }) {
  const { save, busy, error } = useSave();
  const [remove, setRemove] = useState(false);
  const shared = ctx.courses.filter((c) => item.courseIds.includes(c.id)).map((c) => c.name);
  function update(deleting: boolean) {
    void save(async () => {
      await api(
        '/work/materials/' + item.id,
        deleting ? 'DELETE' : 'PATCH',
        deleting ? undefined : { hidden: !item.hidden },
      );
      ctx.toast(
        deleting
          ? 'Đã gỡ tài liệu.'
          : item.hidden
            ? 'Học sinh đã có thể xem tài liệu.'
            : 'Đã ẩn tài liệu.',
      );
      setRemove(false);
      ctx.refresh();
    });
  }
  return (
    <article className="panel wk-card">
      <div className="row between">
        <div className="wk-title">
          <span className="wk-mark">
            <BookOpen size={19} />
          </span>
          <div>
            <h3>{item.title}</h3>
            <div className="wk-meta">
              {[item.folder, item.lesson, dateText(item.createdAt)].filter(Boolean).join(' · ')}
            </div>
          </div>
        </div>
        {item.hidden && <span className="badge">Đang ẩn</span>}
      </div>
      {item.note && <p className="wk-prose">{item.note}</p>}
      <Files files={item.files} />
      {item.link && (
        <a className="wk-link" href={item.link} target="_blank" rel="noopener noreferrer">
          <ExternalLink size={15} />
          Mở liên kết · {new URL(item.link).hostname}
        </a>
      )}
      {ctx.user.role === 'teacher' && (
        <>
          {shared.length > 1 && <div className="muted">Dùng chung cho {shared.join(', ')}</div>}
          <div className="row wk-actions">
            <button className="wk-link" type="button" disabled={busy} onClick={edit}>
              <Pencil size={15} />
              Sửa
            </button>
            <button className="wk-link" type="button" disabled={busy} onClick={() => update(false)}>
              {item.hidden ? <Eye size={16} /> : <EyeOff size={16} />}
              {item.hidden ? 'Hiện' : 'Ẩn'}
              {item.courseIds.length > 1 ? ' ở mọi lớp' : ''}
            </button>
            <button className="wk-link" type="button" disabled={busy} onClick={() => setRemove(true)}>
              <Trash2 size={15} />
              Gỡ
            </button>
          </div>
          {!remove && <Feedback error={error} />}
          {remove && (
            <Dialog title="Gỡ tài liệu?" onClose={() => setRemove(false)} busy={busy}>
              <div className="stack">
                <p>
                  Tài liệu “{item.title}” sẽ bị gỡ khỏi {item.courseIds.length} lớp đã chia sẻ. Học sinh
                  sẽ không thể mở lại qua mục Tài liệu.
                </p>
                <Feedback error={error} />
                <div className="row">
                  <button className="danger" disabled={busy} onClick={() => update(true)}>
                    Gỡ tài liệu
                  </button>
                  <button className="outline" disabled={busy} onClick={() => setRemove(false)}>
                    Hủy
                  </button>
                </div>
              </div>
            </Dialog>
          )}
        </>
      )}
    </article>
  );
}

export function Materials({ ctx, version }: { ctx: Context; version: number }) {
  const { data, error } = useData<Material[]>('/work/materials/' + ctx.courseId, version);
  const [edit, setEdit] = useState<Material>();
  const [folder, setFolder] = useState<string | null>(null);
  const [lesson, setLesson] = useState('');
  const [query, setQuery] = useState('');
  const teacher = ctx.user.role === 'teacher';
  if (teacher && (ctx.page === 'upload' || edit))
    return (
      <Editor
        ctx={ctx}
        items={data ?? []}
        current={edit}
        close={(courseId) => {
          setEdit(undefined);
          if (ctx.page === 'upload' || (courseId && courseId !== ctx.courseId))
            ctx.go('materials', courseId || ctx.courseId);
          else if (courseId) {
            setFolder(null);
            setLesson('');
            setQuery('');
            ctx.refresh();
          }
        }}
      />
    );
  const items = ctx.itemId
    ? [...(data ?? [])].sort((a, b) => Number(b.id === ctx.itemId) - Number(a.id === ctx.itemId))
    : (data ?? []);
  const folders = [...new Set(items.map((item) => item.folder))].sort((a, b) =>
    a.localeCompare(b, 'vi'),
  );
  const lessons = [...new Set(items.map((item) => item.lesson).filter(Boolean))];
  const visible = items.filter(
    (item) =>
      (folder === null || folder === item.folder) &&
      (!lesson || lesson === item.lesson) &&
      [item.title, item.note, item.lesson, item.folder, ...item.files.map((file) => file.name)]
        .join(' ')
        .toLocaleLowerCase('vi')
        .includes(query.trim().toLocaleLowerCase('vi')),
  );
  return (
    <>
      <div className="panel wk-card">
        <div className="row">
          <label className="wk-search">
            <Search size={17} />
            <input
              aria-label="Tìm tài liệu"
              placeholder="Tìm tên bài, tệp hoặc ghi chú"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          {lessons.length > 0 && (
            <select
              aria-label="Lọc theo bài học"
              value={lesson}
              onChange={(e) => setLesson(e.target.value)}
            >
              <option value="">Tất cả bài học</option>
              {lessons.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          )}
          {teacher && (
            <button type="button" className="primary" onClick={() => ctx.go('upload', ctx.courseId)}>
              <CloudUpload size={17} />
              Đăng tài liệu
            </button>
          )}
        </div>
        {folders.some(Boolean) && (
          <div className="row wk-tabs">
            <button type="button" aria-pressed={folder === null} onClick={() => setFolder(null)}>
              Tất cả ({items.length})
            </button>
            {folders.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={folder === name}
                onClick={() => setFolder(name)}
              >
                {folder === name ? <FolderOpen size={16} /> : <Folder size={16} />}
                {name || 'Chưa phân loại'} ({items.filter((item) => item.folder === name).length})
              </button>
            ))}
          </div>
        )}
      </div>
      <Feedback error={error} retry={ctx.refresh} />
      {!data && !error && <div className="muted">Đang tải tài liệu…</div>}
      {data && !visible.length && (
        <Empty>{items.length ? 'Không có tài liệu phù hợp.' : 'Lớp chưa có tài liệu.'}</Empty>
      )}
      {visible.map((item) => (
        <MaterialCard
          key={item.id}
          ctx={ctx}
          item={item}
          edit={() => {
            setEdit(item);
            window.scrollTo(0, 0);
          }}
        />
      ))}
    </>
  );
}
