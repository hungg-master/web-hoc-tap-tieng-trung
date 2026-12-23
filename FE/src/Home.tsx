'use client';
import {
  ArrowRight,
  BookOpen,
  CalendarCheck2,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronRight,
  ClipboardPenLine,
  CloudUpload,
  FileText,
  MapPin,
  NotebookPen,
  Plus,
  UsersRound,
  Video,
  Brush,
  BookMarked,
} from 'lucide-react';
import { FeatureProps, Course, localDay, timeText, dateText } from './lib';
type Lesson = {
  id: string;
  title: string;
  courseId: string;
  startAt: string;
  endAt: string;
  place: string;
};
type Grade = {
  source: 'exam' | 'work';
  sourceId: string;
  courseId: string;
  title: string;
  score: number | null;
  status: string;
  dueAt: string;
};
export type Data = {
  studentCount: number;
  courses: (Course & { _count: { members: number } })[];
  lessons: Lesson[];
  grades: Grade[];
  requests: number;
  notices: {
    id: string;
    text: string;
    seen: boolean;
    page: string;
    courseId: string | null;
    createdAt: string;
  }[];
  materials: { title: string; id: string; createdAt: string; courseIds: string[] }[];
};
const sparks = [
  'M0 27 10 22 18 23 29 12 40 16 49 8 58 11 69 3',
  'M0 27 9 19 17 23 26 16 35 19 46 9 55 15 69 4',
  'M0 27 9 20 17 22 27 13 34 17 42 10 51 17 59 16 69 6',
  'M0 26 9 24 20 15 30 18 39 9 49 14 57 6 63 9 69 2',
];
export function groups(rows: Grade[]) {
  const grouped = new Map<string, Grade & { count: number }>();
  for (const g of rows.filter((g) => g.status === 'pending')) {
    const key = g.source + g.sourceId;
    grouped.set(key, { ...g, count: (grouped.get(key)?.count || 0) + 1 });
  }
  return [...grouped.values()].sort((a, b) => b.count - a.count);
}
export function Home({
  data,
  props: p,
  queue = false,
  demo = false,
}: {
  data: Data;
  props: FeatureProps;
  queue?: boolean;
  demo?: boolean;
}) {
  const { user, go } = p,
    teacher = user.role === 'teacher',
    today = localDay();
  const lessons = data.lessons.filter((l) => localDay(l.startAt) === today),
    pending = data.grades.filter((g) => g.status === 'pending').length;
  const list = groups(data.grades);
  const tasks = data.grades
    .filter((g) => g.status === 'assigned')
    .sort((a, b) => +new Date(a.dueAt) - +new Date(b.dueAt));
  const published = data.grades.flatMap((g) =>
    typeof g.score === 'number' && g.status === 'published' ? [g.score] : [],
  );
  const mean = published.length
    ? (published.reduce((a, b) => a + b, 0) / published.length).toLocaleString('vi-VN', {
        maximumFractionDigits: 1,
      })
    : '—';
  const course = (id: string) => data.courses.find((c) => c.id === id);
  const metrics: [typeof BookOpen, string, number | string, string][] = [
    [BookOpen, teacher ? 'Lớp đang dạy' : 'Lớp đang học', data.courses.length, 'classes'],
    teacher
      ? [UsersRound, 'Học sinh', data.studentCount, 'students']
      : [CalendarDays, 'Buổi hôm nay', lessons.length, 'schedule'],
    teacher
      ? [ClipboardPenLine, 'Bài chờ chấm', pending, 'grading']
      : [NotebookPen, 'Bài cần làm', tasks.length, 'todo'],
    [ChartNoAxesCombined, 'Điểm trung bình', mean, 'grades'],
  ];
  const display = teacher
    ? user.name.replace(/^(Cô|Thầy) /, (x) => x.toLowerCase())
    : user.name.trim().split(/\s+/).slice(-2).join(' ');
  const date = new Date().toLocaleDateString('vi-VN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Ho_Chi_Minh',
  });
  const content = teacher ? list : tasks;
  const waiting = (
    <section className="panel agenda">
      <div className="row between">
        <h2>
          {teacher ? 'Bài chờ chấm' : 'Bài cần hoàn thành'}{' '}
          <span className="badge">{teacher ? pending : tasks.length}</span>
        </h2>
        {!queue && (
          <button className="link" onClick={() => go(teacher ? 'grading' : 'todo')}>
            Xem tất cả <ArrowRight size={16} />
          </button>
        )}
      </div>
      {content.slice(0, queue ? undefined : 3).map((g, k) => {
        const Icon = g.source === 'exam' ? FileText : [Brush, NotebookPen, FileText][k % 3];
        return (
          <button
            key={g.source + g.sourceId}
            className={'agenda-item task color' + (k % 3)}
            onClick={() =>
              go(
                teacher
                  ? g.source === 'exam'
                    ? 'grade-exam'
                    : 'grade-work'
                  : g.source === 'exam'
                    ? 'exams'
                    : 'homework',
                g.courseId,
                g.sourceId,
              )
            }
          >
            <span className="sym">
              <Icon size={19} />
            </span>
            <span className="item-info">
              <strong>{g.title}</strong>
              <small>{course(g.courseId)?.name}</small>
            </span>
            <small>{teacher ? list[k].count + ' bài' : dateText(g.dueAt)}</small>
            <ChevronRight size={16} />
          </button>
        );
      })}
      {!content.length && (
        <p className="empty">{teacher ? 'Đã chấm hết bài đã nộp.' : 'Không còn bài cần làm.'}</p>
      )}
    </section>
  );
  if (queue)
    return (
      <div className="stack">
        {teacher && (
          <div className="row">
            <button className="primary" onClick={() => go('grade-exam')}>
              Chấm kiểm tra
            </button>
            <button className="outline" onClick={() => go('grade-work')}>
              Chấm bài tập
            </button>
          </div>
        )}
        {waiting}
      </div>
    );
  return (
    <div className="home">
      <section className="hero">
        <div className="hero-text">
          <div className="date">
            <CalendarDays size={15} />
            {date.charAt(0).toUpperCase() + date.slice(1)}
          </div>
          <h1>
            Chào {display}!<span>你好</span>
          </h1>
          <p>
            Hôm nay{' '}
            {teacher && display.startsWith('cô ')
              ? 'cô'
              : teacher && display.startsWith('thầy ')
                ? 'thầy'
                : 'bạn'}{' '}
            có{' '}
            <strong>
              {lessons.length} buổi {teacher ? 'dạy' : 'học'}
            </strong>{' '}
            và <strong>{teacher ? pending + ' bài cần chấm' : tasks.length + ' bài cần làm'}</strong>.
          </p>
        </div>
        <div className="row">
          <button className="primary" onClick={() => go(teacher ? 'new-exam' : 'classes')}>
            <Plus size={18} />
            {teacher ? 'Tạo đề kiểm tra' : 'Tham gia lớp'}
          </button>
          <button className="outline" onClick={() => go(teacher ? 'upload' : 'materials')}>
            {teacher ? <CloudUpload size={18} /> : <BookMarked size={18} />}
            {teacher ? 'Đăng tài liệu' : 'Tài liệu ôn tập'}
          </button>
        </div>
      </section>
      <div className="metrics">
        {metrics.map(([Icon, label, value, page], k) => (
          <button className={'panel metric color' + k} key={label} onClick={() => go(page)}>
            <span className="sym">
              <Icon size={23} />
            </span>
            <div>
              <small>{label}</small>
              <div className="num">
                {value}
                {k === 3 && <small>/10</small>}
              </div>
            </div>
            {demo && (
              <svg className="spark" aria-hidden="true" viewBox="0 0 70 34">
                <defs>
                  <linearGradient id={'sp' + k} x1="0" y1="0" x2="0" y2="1">
                    <stop stopColor="currentColor" stopOpacity=".24" />
                    <stop offset="1" stopColor="currentColor" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path d={sparks[k] + 'V34H0Z'} fill={'url(#sp' + k + ')'} />
                <path
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  d={sparks[k]}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
          </button>
        ))}
      </div>
      {teacher && !!data.requests && (
        <button className="info row between" onClick={() => go('classes')}>
          {data.requests} yêu cầu tham gia lớp đang chờ duyệt <ArrowRight size={16} />
        </button>
      )}
      <div className="overview">
        <section className="panel agenda">
          <div className="row between">
            <h2>Lịch {teacher ? 'dạy' : 'học'} hôm nay</h2>
            <button className="link" onClick={() => go('schedule')}>
              Xem lịch <ArrowRight size={16} />
            </button>
          </div>
          {lessons.map((l, k) => {
            const c = course(l.courseId);
            return (
              <button
                key={l.id}
                className={'agenda-item color' + (k % 3)}
                onClick={() => {
                  if (teacher) sessionStorage.setItem('ck-attendance', l.id);
                  go(teacher ? 'attendance' : 'schedule', l.courseId);
                }}
              >
                <span className="times">
                  {timeText(l.startAt)}
                  <small>{timeText(l.endAt)}</small>
                </span>
                <span className="item-info">
                  <strong>{c?.name}</strong>
                  <small className="row">
                    {c?.mode === 'online' ? <Video size={14} /> : <MapPin size={14} />}
                    {l.place?.startsWith('http') ? 'Trực tuyến' : l.place || c?.place || l.title} ·{' '}
                    {teacher ? c?._count.members + ' học sinh' : l.title}
                  </small>
                </span>
                {k === 0 && teacher ? (
                  <span className="att">
                    <CalendarCheck2 size={16} />
                    Điểm danh
                  </span>
                ) : (
                  <ChevronRight size={17} />
                )}
              </button>
            );
          })}
          {!lessons.length && (
            <p className="empty">
              Hôm nay chưa có lịch.
              {data.lessons[0] ? ' Buổi tiếp theo vào ' + dateText(data.lessons[0].startAt) + '.' : ''}
            </p>
          )}
        </section>
        {waiting}
      </div>
      {!teacher && (
        <section className="panel agenda">
          <div className="row between">
            <h2>Điểm mới</h2>
            <button className="link" onClick={() => go('grades')}>
              Điểm của tôi <ArrowRight size={16} />
            </button>
          </div>
          {data.grades
            .filter((g) => g.status === 'published')
            .slice(0, 3)
            .map((g) => (
              <button
                key={g.source + g.sourceId}
                className="agenda-item"
                onClick={() => go('grades', g.courseId)}
              >
                <ChartNoAxesCombined size={19} />
                <span className="item-info">
                  <strong>{g.title}</strong>
                  <small>{course(g.courseId)?.name}</small>
                </span>
                <strong className="badge">{g.score?.toLocaleString('vi-VN')} / 10</strong>
                <ChevronRight />
              </button>
            ))}
          {!published.length && <p className="empty">Chưa có điểm được công bố.</p>}
        </section>
      )}
      {!teacher && (
        <section className="panel agenda">
          <div className="row between">
            <h2>Tài liệu mới</h2>
            <button className="link" onClick={() => go('materials')}>
              Xem tất cả <ArrowRight size={16} />
            </button>
          </div>
          {data.materials.map((m) => (
            <button
              className="agenda-item"
              key={m.id}
              onClick={() => go('materials', m.courseIds[0], m.id)}
            >
              <FileText size={19} />
              <span className="item-info">
                <strong>{m.title}</strong>
                <small>{dateText(m.createdAt)}</small>
              </span>
              <ChevronRight />
            </button>
          ))}
          {!data.materials.length && <p className="empty">Chưa có tài liệu mới.</p>}
        </section>
      )}
    </div>
  );
}
