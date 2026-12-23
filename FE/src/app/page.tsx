'use client';
import { useCallback, useState, useEffect, useRef } from 'react';
import {
  ArrowRight,
  LayoutDashboard,
  BookOpen,
  UsersRound,
  CalendarDays,
  CalendarCheck2,
  FolderOpen,
  NotebookPen,
  FilePenLine,
  LibraryBig,
  ClipboardCheck,
  ChartColumn,
  ChartSpline,
  Settings,
  PanelLeft,
  Bell,
  Search,
  ChevronDown,
  Menu,
  X,
  LogOut,
} from 'lucide-react';
import { api, User, FeatureProps, dateText, timeText } from '../lib';
import { Login, Brand, Options } from '../Auth';
import { Home, Data } from '../Home';
import Classes from '../classes';
import Exams from '../exams';
import Work from '../work';
import Grades from '../Grades';
import { Students, Account } from '../Students';

type Nav = [string, string, typeof BookOpen];
const items: Nav[] = [
  ['home', 'Tổng quan', LayoutDashboard],
  ['classes', 'Lớp học', BookOpen],
  ['students', 'Học sinh', UsersRound],
  ['schedule', 'Lịch dạy', CalendarDays],
  ['attendance', 'Điểm danh', CalendarCheck2],
  ['materials', 'Tài liệu', FolderOpen],
  ['homework', 'Bài tập', NotebookPen],
  ['exams', 'Đề kiểm tra', FilePenLine],
  ['bank', 'Ngân hàng câu hỏi', LibraryBig],
  ['grading', 'Chấm bài', ClipboardCheck],
  ['grades', 'Bảng điểm', ChartColumn],
  ['stats', 'Thống kê', ChartSpline],
  ['settings', 'Cài đặt', Settings],
];
const labels: Record<string, string> = {
  notifications: 'Thông báo',
  'grade-work': 'Chấm bài tập',
  'grade-exam': 'Chấm bài kiểm tra',
  'new-exam': 'Tạo đề kiểm tra',
  upload: 'Đăng tài liệu',
  todo: 'Bài cần làm',
};
const readRoute = () => {
  const [page, courseId, itemId] = location.hash.slice(1).split('/');
  return { page: page || 'home', courseId: courseId || '', itemId: itemId || '' };
};
export default function Page() {
  const [user, setUser] = useState<User | null>(),
    [data, setData] = useState<Data>(),
    [options, setOptions] = useState<Options>();
  const [route, setRoute] = useState({ page: 'home', courseId: '', itemId: '' }),
    { page, courseId, itemId } = route;
  const requestVersion = useRef(0);
  const [error, setError] = useState(''),
    [message, notify] = useState(''),
    [drawer, toggle] = useState(false),
    [compact, shrink] = useState(false),
    [search, showSearch] = useState(false),
    [query, setQuery] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toast = useCallback((m: string) => {
    notify(m);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => notify(''), 3600);
  }, []);
  const reload = useCallback(async () => {
    const version = ++requestVersion.current;
    try {
      const next = await api<Data>('/home');
      if (version === requestVersion.current) {
        setError('');
        setData(next);
      }
    } catch (e) {
      if (version === requestVersion.current) setError((e as Error).message);
    }
  }, []);
  function go(page: string, courseId = '', itemId = '') {
    toggle(false);
    showSearch(false);
    setQuery('');
    const previous = location.hash;
    location.hash = page + (courseId ? '/' + courseId : '') + (itemId ? '/' + itemId : '');
    if (location.hash === previous) void reload();
  }
  const login = (u: User) => {
    setUser(u);
    setData(undefined);
    if (new URLSearchParams(location.search).has('join')) go('classes');
    else go('home');
  };
  useEffect(() => {
    const sync = () => {
      setRoute(readRoute());
      window.scrollTo(0, 0);
    };
    const expired = () => {
      requestVersion.current++;
      setUser(null);
      setData(undefined);
      setError('');
      void api<Options>('/auth/options').then(setOptions);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        showSearch(false);
        toggle(false);
      }
      if (e.ctrlKey && e.key === 'k') {
        e.preventDefault();
        showSearch(true);
      }
    };
    sync();
    api<Options>('/auth/options')
      .then(setOptions)
      .catch((e) => setError(e.message));
    api<User>('/me')
      .then((u) => {
        setUser(u);
        if (new URLSearchParams(location.search).has('join')) location.hash = 'classes';
      })
      .catch(() => setUser(null));
    window.addEventListener('hashchange', sync);
    window.addEventListener('ck-expired', expired);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('ck-expired', expired);
      window.removeEventListener('keydown', key);
    };
  }, []);
  useEffect(() => {
    if (!user) return;
    void reload();
    const tid = setInterval(() => {
      if (!document.hidden) void reload();
    }, 60000);
    return () => clearInterval(tid);
  }, [user, route, reload]);
  async function logout() {
    try {
      await api('/auth/logout', 'POST');
      history.replaceState(null, '', '/');
      requestVersion.current++;
      setUser(null);
      setData(undefined);
      syncOptions();
      setError('');
      toggle(false);
      showSearch(false);
      setRoute({ page: 'home', courseId: '', itemId: '' });
    } catch (e) {
      toast((e as Error).message);
    }
  }
  async function syncOptions() {
    setOptions(await api('/auth/options'));
  }
  if (error && !data)
    return (
      <div className="splash stack">
        <Brand />
        <p>{error}</p>
        <button className="primary" onClick={() => location.reload()}>
          Thử lại
        </button>
      </div>
    );
  if (user === null && options) return <Login login={login} options={options} />;
  if (!user || !data || !options)
    return (
      <div className="splash stack">
        <Brand />
        Đang tải lớp học…
      </div>
    );
  const teach = user.role === 'teacher';
  const nav = items
    .filter(([id]) => teach || !['students', 'bank', 'grading', 'stats'].includes(id))
    .map(([id, title, Icon]): Nav => [
      id,
      !teach
        ? (
            {
              schedule: 'Lịch học',
              attendance: 'Chuyên cần',
              grades: 'Điểm của tôi',
              exams: 'Bài kiểm tra',
              settings: 'Tài khoản',
            } as Record<string, string>
          )[id] || title
        : title,
      Icon,
    ]);
  const current = nav.find(([id]) => id === page)?.[1] || labels[page] || 'Tổng quan';
  const props: FeatureProps = { user, courses: data.courses, page, courseId, itemId, go, reload, toast };
  const pending = data.grades.filter((g) => g.status === 'pending').length;
  const match = (q: string) =>
    q
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replaceAll('đ', 'd');
  const links = [
    ...data.courses.map((c) => ({ page: 'classes', name: c.name, id: c.id })),
    ...nav.map((n) => ({ name: n[1], page: n[0], id: '' })),
  ].filter((c) => match(c.name).includes(match(query)));
  const feature = () => {
    if (['classes', 'schedule', 'attendance'].includes(page)) return <Classes {...props} />;
    if (['exams', 'bank', 'new-exam', 'grade-exam'].includes(page)) return <Exams {...props} />;
    if (['homework', 'materials', 'upload', 'grade-work'].includes(page)) return <Work {...props} />;
    if (teach && page === 'students') return <Students {...props} />;
    if (page === 'settings')
      return <Account {...props} options={options} changeOptions={setOptions} logout={logout} />;
    if (page === 'grades' || page === 'stats') return <Grades {...props} />;
    if (page === 'notifications')
      return (
        <section className="panel stack">
          <div className="row between">
            <h2>Thông báo gần đây</h2>
            <button
              className="link"
              onClick={() =>
                api('/notifications/read', 'POST')
                  .then(reload)
                  .catch((e) => toast(e.message))
              }
            >
              Đánh dấu đã đọc
            </button>
          </div>
          {!data.notices.length && <p className="empty">Chưa có thông báo.</p>}
          {data.notices.map((n) => (
            <button className="notice" key={n.id} onClick={() => go(n.page, n.courseId || '')}>
              <Bell size={17} color={n.seen ? '#84776e' : '#b53527'} />
              <span>
                {n.text}
                <small>
                  {timeText(n.createdAt)} · {dateText(n.createdAt)}
                </small>
              </span>
              <ArrowRight size={16} />
            </button>
          ))}
        </section>
      );
    return (
      <Home
        data={data}
        demo={options.demo}
        props={props}
        queue={page === 'grading' || page === 'todo'}
      />
    );
  };
  return (
    <div className={'frame' + (drawer ? ' drawer' : '') + (compact ? ' compact' : '')}>
      {drawer && <button aria-label="Đóng menu" className="shade" onClick={() => toggle(false)} />}
      <aside className="side">
        <button aria-label="Trang chủ" onClick={() => go('home')}>
          <Brand />
        </button>
        <nav>
          {nav.map(([id, title, Icon]) => (
            <div key={id}>
              {id === 'materials' && <div className="group">{teach ? 'Giảng dạy' : 'Học tập'}</div>}
              {id === (teach ? 'grading' : 'grades') && <div className="group">Đánh giá</div>}
              <button
                className={'navbtn ' + (page === id ? 'current' : '')}
                title={title}
                onClick={() => go(id)}
              >
                <Icon size={19} />
                <span>{title}</span>
                {id === 'grading' && pending > 0 && <small className="badge">{pending}</small>}
              </button>
            </div>
          ))}
        </nav>
        <button className="navbtn signout" title="Đăng xuất" onClick={logout}>
          <LogOut size={18} />
          <span>Đăng xuất</span>
        </button>
      </aside>
      <main className="workspace">
        <header className="top">
          <button aria-label="Menu" className="mobile" onClick={() => toggle(!drawer)}>
            <Menu />
          </button>
          <button className="mobile" onClick={() => go('home')}>
            <Brand />
          </button>
          <div className="head">
            <button aria-label="Thu gọn thanh bên" onClick={() => shrink(!compact)}>
              <PanelLeft size={20} />
            </button>
            {current}
          </div>
          <div className="tools">
            <button aria-label="Tìm kiếm" className="search" onClick={() => showSearch(true)}>
              <Search size={18} />
              <span>Tìm kiếm...</span>
              <kbd>Ctrl K</kbd>
            </button>
            <button aria-label="Thông báo" className="bell" onClick={() => go('notifications')}>
              <Bell size={20} />
              {data.notices.some((n) => !n.seen) && <i />}
            </button>
            <button className="avatar" title="Tài khoản" onClick={() => go('settings')}>
              <img src="/portrait.svg" alt="" width={39} height={39} />
              <span>
                {user.name}
                <small>{teach ? 'Giáo viên' : 'Học sinh'}</small>
              </span>
              <ChevronDown size={16} />
            </button>
          </div>
        </header>
        <div className="mid" key={page + courseId + itemId}>
          {page !== 'home' && <h2 className="mobile">{current}</h2>}
          {feature()}
        </div>
      </main>
      {search && (
        <div className="modal-backdrop" onClick={() => showSearch(false)}>
          <section
            className="modal stack"
            role="dialog"
            aria-label="Tìm kiếm"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="row between">
              <h2>Tìm lớp hoặc chức năng</h2>
              <button aria-label="Đóng" onClick={() => showSearch(false)}>
                <X />
              </button>
            </div>
            <input
              value={query}
              autoFocus
              placeholder="Nhập tên lớp hoặc chức năng"
              onChange={(e) => setQuery(e.target.value)}
            />
            {!links.length && <p className="empty">Không có kết quả.</p>}
            {links.map((x) => (
              <button className="row between" key={x.page + x.id} onClick={() => go(x.page, x.id)}>
                {x.name}
                <ArrowRight size={16} />
              </button>
            ))}
          </section>
        </div>
      )}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </div>
  );
}
