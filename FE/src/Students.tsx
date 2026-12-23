'use client';
import { useEffect, useState, FormEvent } from 'react';
import { Plus, Sheet, Download, LogOut, ShieldCheck, KeyRound, X, Lock, Unlock } from 'lucide-react';
import { api, FeatureProps, User } from './lib';
import type { Options } from './Auth';
type Student = User & {
  locked: boolean;
  needsActivation: boolean;
  members: { courseId: string; status: string }[];
};
type Row = { username: string; name: string; email?: string | null; existingId?: string };
type Preview = Row & {
  type: 'new' | 'existing' | 'error';
  existing?: string;
  id?: string;
  code?: string;
  message?: string;
  skipped?: boolean;
};
export function Students({ go, courses, courseId, reload, toast }: FeatureProps) {
  const [people, setPeople] = useState<Student[]>([]),
    [filter, setFilter] = useState(courseId),
    [query, search] = useState('');
  const [mode, open] = useState(''),
    [rows, setRows] = useState<Row[]>([]),
    [results, preview] = useState<Preview[]>([]),
    [busy, loading] = useState(false);
  const [error, fail] = useState(''),
    [code, showCode] = useState(''),
    [group, setGroup] = useState(courseId);
  async function refresh() {
    setPeople(await api('/students'));
  }
  useEffect(() => {
    refresh().catch((e) => fail(e.message));
  }, []);
  function begin(form: string) {
    open(form);
    preview([]);
    setRows([]);
    fail('');
    showCode('');
    setGroup(filter);
  }
  async function run(fn: () => Promise<void>) {
    loading(true);
    fail('');
    try {
      await fn();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      loading(false);
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    await run(async () => {
      let sending: Row[] = rows;
      if (!results.length) {
        if (mode === 'xlsx') sending = await api<Row[]>('/students/parse', 'POST', data);
        else
          sending = [
            {
              username: String(data.get('username')),
              name: String(data.get('name')),
              email: String(data.get('email') || '') || null,
            },
          ];
      }
      const confirm = results.length > 0;
      const report = await api('/students/import', 'POST', { rows: sending, courseId: group, confirm });
      setRows(sending);
      preview(report.rows);
      if (confirm) {
        open('result');
        await refresh();
        await reload();
      }
    });
  }
  async function change(student: Student, action: string) {
    if (
      !window.confirm(
        (action === 'lock'
          ? 'Khóa tài khoản '
          : action === 'unlock'
            ? 'Mở khóa tài khoản '
            : 'Cấp mã đặt mật khẩu mới cho ') +
          student.name +
          '?' +
          (action === 'reset'
            ? ' Mật khẩu cũ sẽ ngừng hoạt động và học sinh sẽ đăng xuất khỏi mọi thiết bị.'
            : ''),
      )
    )
      return;
    await run(async () => {
      const result = await api('/students/' + student.id + '/access', 'POST', { action });
      if (result.code) showCode(student.username + ' · ' + result.code);
      else toast('Đã cập nhật tài khoản.');
      await refresh();
      await reload();
    });
  }
  const filtered = people.filter(
    (s) =>
      (!filter || s.members.some((m) => m.courseId === filter && m.status === 'active')) &&
      [s.name, s.username, s.email].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <div className="stack">
      <div className="row between">
        <h2>{filtered.length} học sinh</h2>
        <div className="row">
          <button className="outline" onClick={() => begin('xlsx')}>
            <Sheet size={17} />
            Nhập Excel
          </button>
          <button className="primary" onClick={() => begin('single')}>
            <Plus size={17} />
            Tạo tài khoản
          </button>
        </div>
      </div>
      {error && !mode && <p className="error">{error}</p>}
      {code && (
        <div className="info stack">
          Gửi riêng mã này cho học sinh để đặt mật khẩu trong 48 giờ.<code>{code}</code>
          <button className="link" onClick={() => showCode('')}>
            Đã lưu mã
          </button>
        </div>
      )}
      <div className="panel stack">
        <div className="grid2">
          <input
            placeholder="Tìm họ tên, tài khoản, email"
            aria-label="Tìm học sinh"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select aria-label="Lọc lớp" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">Tất cả các lớp</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Học sinh</th>
                <th>Tài khoản</th>
                <th>Lớp đang học</th>
                <th>Trạng thái</th>
                <th>Quản lý</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s) => (
                <tr key={s.id}>
                  <td>
                    <strong>{s.name}</strong>
                    <small>{s.email}</small>
                  </td>
                  <td>{s.username}</td>
                  <td>
                    {s.members
                      .filter((m) => m.status === 'active')
                      .map((m) => (
                        <button
                          key={m.courseId}
                          className="link"
                          onClick={() => go('classes', m.courseId)}
                        >
                          {courses.find((c) => c.id === m.courseId)?.name}
                        </button>
                      ))}
                  </td>
                  <td>
                    {s.locked ? 'Đã khóa' : s.needsActivation ? 'Chờ kích hoạt' : 'Đang hoạt động'}
                  </td>
                  <td>
                    <div className="row">
                      <button
                        title="Cấp mã đặt lại mật khẩu"
                        disabled={busy}
                        onClick={() => change(s, 'reset')}
                      >
                        <KeyRound size={18} />
                      </button>
                      <button
                        disabled={busy}
                        onClick={() => change(s, s.locked ? 'unlock' : 'lock')}
                        title={s.locked ? 'Mở khóa' : 'Khóa tài khoản'}
                      >
                        {s.locked ? <Unlock size={18} /> : <Lock size={18} />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!filtered.length && <p className="empty">Không có học sinh phù hợp.</p>}
      </div>
      {mode && (
        <div className="modal-backdrop">
          <form className="modal stack" onSubmit={submit}>
            <div className="row between">
              <h2>
                {mode === 'result'
                  ? 'Kết quả tạo tài khoản'
                  : mode === 'single'
                    ? 'Thêm học sinh'
                    : 'Nhập danh sách học sinh'}
              </h2>
              <button type="button" aria-label="Đóng" onClick={() => begin('')}>
                <X />
              </button>
            </div>
            {mode !== 'result' && (
              <label className="field">
                Thêm trực tiếp vào lớp
                <select value={group} onChange={(e) => setGroup(e.target.value)}>
                  <option value="">Chưa xếp lớp</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!results.length && mode === 'single' && (
              <>
                <label className="field">
                  Họ tên
                  <input required name="name" />
                </label>
                <label className="field">
                  Tên đăng nhập
                  <input required name="username" minLength={3} />
                </label>
                <label className="field">
                  Email (tùy chọn)
                  <input type="email" name="email" />
                </label>
              </>
            )}
            {!results.length && mode === 'xlsx' && (
              <>
                <a className="link" href="/api/students/template">
                  <Download size={16} />
                  Tải file mẫu Excel
                </a>
                <label className="field">
                  Tệp Excel (.xlsx), tối đa 500 học sinh
                  <input required name="file" type="file" accept=".xlsx" />
                </label>
              </>
            )}
            {results.length > 0 && (
              <>
                <p className="info">
                  {mode === 'result'
                    ? 'Lưu lại mã trước khi đóng. Hãy gửi riêng cho từng học sinh. Mã dùng một lần trong 48 giờ.'
                    : 'Kiểm tra các dòng dưới đây. Chỉ tích chọn tài khoản có sẵn nếu đúng học sinh cần thêm.'}
                </p>
                {results.map((v, i) => (
                  <div key={i} className="stack import-line">
                    <strong>
                      {i + 1}. {rows[i]?.name} · {rows[i]?.username}
                    </strong>
                    {v.type === 'error' ? (
                      <span className="error">{v.message}</span>
                    ) : v.code ? (
                      <code>{v.code}</code>
                    ) : mode === 'result' ? (
                      v.skipped ? (
                        'Đã bỏ qua'
                      ) : (
                        'Đã dùng tài khoản có sẵn'
                      )
                    ) : v.type === 'new' ? (
                      'Tạo mới'
                    ) : (
                      <label className="row">
                        <input
                          type="checkbox"
                          checked={!!rows[i].existingId}
                          onChange={(e) =>
                            setRows(
                              rows.map((r, j) =>
                                i === j ? { ...r, existingId: e.target.checked ? v.id : undefined } : r,
                              ),
                            )
                          }
                        />
                        Dùng tài khoản {v.existing}
                      </label>
                    )}
                  </div>
                ))}
              </>
            )}
            {error && <span className="error">{error}</span>}
            {mode === 'result' ? (
              <button type="button" className="outline" onClick={() => begin('')}>
                Hoàn tất
              </button>
            ) : (
              <div className="row">
                {!!results.length && (
                  <button type="button" className="outline" onClick={() => begin(mode)}>
                    Chọn lại
                  </button>
                )}
                <button
                  disabled={
                    busy ||
                    (!!results.length &&
                      !results.some((v, i) => v.type === 'new' || !!rows[i].existingId))
                  }
                  className="primary"
                >
                  {results.length ? 'Xác nhận' : 'Xem trước'}
                </button>
              </div>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
export function Account({
  user,
  options,
  changeOptions,
  logout,
  toast,
}: FeatureProps & { options: Options; changeOptions: (v: Options) => void; logout: () => void }) {
  const [code, setCode] = useState(''),
    [step, second] = useState(false),
    [done, verified] = useState((user as User & { verified?: boolean }).verified);
  const [message, info] = useState('');
  async function edit(e: FormEvent<HTMLFormElement>, path: string) {
    e.preventDefault();
    info('');
    const form = e.currentTarget;
    try {
      const result = await api(path, 'POST', Object.fromEntries(new FormData(form)));
      if (path === '/me/email') {
        setCode(result.devCode || '');
        second(true);
        info(result.devCode ? 'Mã thử đã điền sẵn.' : 'Mở email để lấy mã xác nhận.');
      } else {
        if (path === '/auth/redeem') verified(true);
        form.reset();
        toast('Đã cập nhật tài khoản.');
      }
    } catch (e) {
      info((e as Error).message);
    }
  }
  return (
    <div className="grid2">
      <section className="panel stack">
        <h2>{user.name}</h2>
        <span className="muted">
          {user.username} · {user.role === 'teacher' ? 'Giáo viên' : 'Học sinh'}
        </span>
        {!options.demo && !options.email && (
          <p className="muted">
            Chưa cấu hình email. Giáo viên có thể cấp tài khoản và mã kích hoạt trực tiếp.
          </p>
        )}
        {user.role === 'teacher' && (
          <label className="row">
            <input
              type="checkbox"
              disabled={!options.demo && !options.email}
              checked={options.registration && (options.demo || options.email)}
              onChange={(e) =>
                api<Options>('/settings', 'POST', { registration: e.target.checked })
                  .then(changeOptions)
                  .catch((e) => toast(e.message))
              }
            />
            Cho phép học sinh tự đăng ký
          </label>
        )}
        {done ? (
          <span className="row">
            <ShieldCheck size={18} />
            Email đã xác nhận {user.email}
          </span>
        ) : (
          <form
            key={String(step)}
            className="stack"
            onSubmit={(e) => edit(e, step ? '/auth/redeem' : '/me/email')}
          >
            <label className="field">
              {step ? 'Mã xác nhận' : 'Email khôi phục'}
              <input
                type={step ? 'text' : 'email'}
                required
                name={step ? 'code' : 'email'}
                defaultValue={step ? code : user.email || ''}
              />
            </label>
            <button className="outline">{step ? 'Xác nhận' : 'Gửi mã xác nhận'}</button>
          </form>
        )}
        <button className="danger" onClick={logout}>
          <LogOut size={17} />
          Đăng xuất
        </button>
      </section>
      <form className="panel stack" onSubmit={(e) => edit(e, '/me/password')}>
        <h2>Đổi mật khẩu</h2>
        <label className="field">
          Mật khẩu hiện tại
          <input required name="current" type="password" autoComplete="current-password" />
        </label>
        <label className="field">
          Mật khẩu mới
          <input required minLength={8} name="password" type="password" autoComplete="new-password" />
        </label>
        <button className="primary">Lưu mật khẩu</button>
      </form>
      {message && (
        <p role="status" className="info">
          {message}
        </p>
      )}
    </div>
  );
}
