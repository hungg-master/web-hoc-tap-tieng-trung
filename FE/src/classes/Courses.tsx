import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  BadgeCheck,
  BookOpen,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock3,
  FileText,
  FolderOpen,
  GraduationCap,
  LogIn,
  Pencil,
  Plus,
  Users,
} from 'lucide-react';
import { api, dateText, localDay, timeText, type Course, type FeatureProps } from '../lib';
import { courseTiming } from './dates';
import { Invitation, Members, Requests } from './Members';
import { Dialog, Empty, ErrorLine, Place, Segments, useAction, useLoad } from './shared';
import { newSlot, useSchedulePreview, WeeklySchedule } from './WeeklySchedule';

type ListedCourse = Course & {
  _count: { members?: number; lessons: number };
  lessons: { startAt: string; endAt: string }[];
};

function nextDay(course: ListedCourse) {
  return course.lessons[0] ? localDay(course.lessons[0].startAt) : undefined;
}

const modes: Record<string, string> = { offline: 'Trực tiếp', online: 'Trực tuyến', hybrid: 'Kết hợp' };

function CourseForm({
  course,
  close,
  saved,
}: {
  course?: Course;
  close: () => void;
  saved: (course: Course, lessonCount?: number) => void;
}) {
  const action = useAction();
  const [mode, setMode] = useState(course?.mode ?? 'offline');
  const [from, setFrom] = useState(course?.startAt ? localDay(course.startAt) : '');
  const [to, setTo] = useState(course?.endAt ? localDay(course.endAt) : '');
  const [later, setLater] = useState(!!course);
  const [slots, setSlots] = useState(() => [newSlot()]);
  const timing = useMemo(
    () => courseTiming(from, to, later ? undefined : slots),
    [from, to, later, slots],
  );
  const preview = useSchedulePreview(timing);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (preview.blocked) return;
    const data = new FormData(event.currentTarget);
    void action.run(async () => {
      const result = await api<Course>(
        course ? '/classes/' + course.id : '/classes',
        course ? 'PATCH' : 'POST',
        {
          name: data.get('name'),
          level: data.get('level'),
          mode,
          description: data.get('description'),
          place: data.get('place'),
          approval: data.has('approval'),
          ...timing,
        },
      ).catch((error) => {
        preview.refresh();
        throw error;
      });
      saved(result, preview.count);
    });
  }
  return (
    <Dialog title={course ? 'Chỉnh sửa lớp' : 'Tạo lớp học'} close={close} busy={action.busy}>
      <form className="stack ckc-course-form" onSubmit={submit} onChange={action.clear}>
        <label className="field">
          Tên lớp
          <input
            name="name"
            required
            maxLength={180}
            defaultValue={course?.name}
            placeholder="Ví dụ, HSK 2 · Hoa Mai"
          />
        </label>
        <div className="ckc-fields">
          <label className="field">
            Trình độ
            <input name="level" maxLength={80} defaultValue={course?.level} placeholder="HSK 2" />
          </label>
          <label className="field">
            Hình thức học
            <select value={mode} onChange={(e) => setMode(e.target.value)}>
              {Object.entries(modes).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Ngày bắt đầu
            <input
              type="date"
              required={!later}
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          </label>
          <label className="field">
            Ngày kết thúc
            <input
              name="endAt"
              type="date"
              min={from}
              required={!later}
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
          </label>
        </div>
        {course ? (
          <small>
            Đổi ngày của lớp sẽ giữ nguyên các buổi đã xếp. Để đổi giờ hoặc ngày học, vào Lịch dạy.
          </small>
        ) : (
          <WeeklySchedule
            slots={slots}
            change={setSlots}
            later={later}
            setLater={setLater}
            feedback={preview.feedback}
          />
        )}
        <label className="field">
          Địa điểm hoặc liên kết họp
          <input
            name="place"
            maxLength={1024}
            defaultValue={course?.place}
            placeholder={mode === 'online' ? 'https://…' : 'Phòng học hoặc URL'}
          />
        </label>
        <label className="field">
          Mô tả
          <textarea rows={3} name="description" maxLength={4000} defaultValue={course?.description} />
        </label>
        <label className="ckc-toggle">
          <input name="approval" type="checkbox" defaultChecked={course?.approval ?? true} />
          Duyệt yêu cầu vào lớp qua mã hoặc liên kết
        </label>
        <ErrorLine error={action.error} />
        <div className="row ckc-right ckc-course-footer">
          <button type="button" disabled={action.busy} className="outline" onClick={close}>
            Hủy
          </button>
          <button className="primary" disabled={action.busy || preview.blocked}>
            {course ? 'Lưu thay đổi' : 'Tạo lớp'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function Join({ props, joined }: { props: FeatureProps; joined: () => void }) {
  const [code, setCode] = useState('');
  const action = useAction();
  useEffect(() => setCode(new URLSearchParams(window.location.search).get('join') ?? ''), []);
  function submit(event: FormEvent) {
    event.preventDefault();
    void action.run(async () => {
      const result = await api<{ courseId: string; status: 'pending' | 'active' }>(
        '/classes/join',
        'POST',
        { code },
      );
      const url = new URL(window.location.href);
      url.searchParams.delete('join');
      window.history.replaceState(window.history.state, '', url);
      setCode('');
      joined();
      await props.reload();
      props.toast(
        result.status === 'pending' ? 'Đã gửi yêu cầu, chờ giáo viên duyệt.' : 'Bạn đã tham gia lớp.',
      );
      if (result.status === 'active') props.go('classes', result.courseId);
    });
  }
  return (
    <form className="panel stack" onSubmit={submit}>
      <div className="row between">
        <div>
          <h2>Tham gia lớp</h2>
          <div className="muted">Dùng mã do giáo viên cung cấp.</div>
        </div>
        <div className="row ckc-join">
          <input
            type="text"
            aria-label="Mã lớp"
            value={code}
            placeholder="Mã lớp"
            autoCapitalize="characters"
            maxLength={100}
            required
            onChange={(event) => setCode(event.target.value.toUpperCase())}
          />
          <button className="primary" disabled={action.busy || !code.trim()}>
            <LogIn size={16} />
            Tham gia
          </button>
        </div>
      </div>
      <ErrorLine error={action.error} />
    </form>
  );
}

function CourseBasics({ course }: { course: ListedCourse }) {
  const next = course.lessons[0];
  return (
    <>
      <div className="row ckc-tight">
        {course.level && <span className="badge">{course.level}</span>}
        <span className="muted">{modes[course.mode ?? 'offline']}</span>
        {course._count.members !== undefined && (
          <span className="ckc-place muted">
            <Users size={15} />
            {course._count.members} học sinh
          </span>
        )}
        {course._count.lessons > 0 && <span className="muted">· {course._count.lessons} buổi học</span>}
      </div>
      <h2>{course.name}</h2>
      {(course.startAt || course.endAt) && (
        <div className="muted ckc-place">
          <CalendarDays size={15} />
          {course.startAt ? dateText(course.startAt) : '…'} –{' '}
          {course.endAt ? dateText(course.endAt) : '…'}
        </div>
      )}
      {next && !course.archived && (
        <div className="ckc-place">
          <Clock3 size={15} />
          {Date.parse(next.startAt) <= Date.now() ? 'Đang học' : 'Buổi tới'} · {dateText(next.startAt)}{' '}
          ·{' '}
          <span className="ckc-hours">
            {timeText(next.startAt)} – {timeText(next.endAt)}
            {localDay(next.startAt) !== localDay(next.endAt) && ' +1'}
          </span>
        </div>
      )}
      <Place value={course.place} />
    </>
  );
}

const pages = [
  ['schedule', 'Lịch học', CalendarDays],
  ['attendance', 'Điểm danh', BadgeCheck],
  ['materials', 'Tài liệu', FolderOpen],
  ['homework', 'Bài tập', ClipboardList],
  ['exams', 'Kiểm tra', FileText],
  ['grades', 'Bảng điểm', GraduationCap],
] as const;

function CourseDetail({
  props,
  course,
  changed,
}: {
  props: FeatureProps;
  course: ListedCourse;
  changed: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const teacher = props.user.role === 'teacher';
  const action = useAction();
  function archive() {
    if (
      !window.confirm(
        'Lưu trữ lớp ' +
          course.name +
          '? Học sinh sẽ không thể truy cập lớp cho tới khi bạn khôi phục.',
      )
    )
      return;
    void action.run(async () => {
      await api('/classes/' + course.id, 'PATCH', { archived: true });
      props.toast('Đã lưu trữ lớp.');
      changed();
      props.go('classes', '');
      await props.reload();
    });
  }
  return (
    <>
      <div className="row between">
        <button className="ckc-link" onClick={() => props.go('classes', '')}>
          <ArrowLeft size={16} />
          Tất cả lớp
        </button>
        {teacher && (
          <div className="row ckc-tight">
            <button className="outline" disabled={action.busy} onClick={() => setEditing(true)}>
              <Pencil size={15} />
              Sửa lớp
            </button>
            <button className="outline" disabled={action.busy} onClick={archive}>
              <Archive size={15} />
              Lưu trữ
            </button>
          </div>
        )}
      </div>
      <ErrorLine error={action.error} />
      <section className="panel stack">
        <div className="ckc-basics">
          <CourseBasics course={course} />
        </div>
        {course.description && <div className="ckc-description">{course.description}</div>}
        <div className="ckc-actions">
          {pages.map(([page, label, Icon]) => (
            <button
              key={page}
              onClick={() =>
                props.go(page, course.id, page === 'schedule' ? nextDay(course) : undefined)
              }
            >
              <Icon size={19} />
              {page === 'attendance' && !teacher ? 'Chuyên cần' : label}
            </button>
          ))}
        </div>
      </section>
      {teacher && (
        <>
          <Invitation course={course} props={props} changed={changed} />
          <Members course={course} props={props} changed={changed} />
        </>
      )}
      {editing && (
        <CourseForm
          course={course}
          close={() => setEditing(false)}
          saved={() => {
            setEditing(false);
            changed();
            props.toast('Đã lưu thông tin lớp.');
            void props.reload();
          }}
        />
      )}
    </>
  );
}

export function Courses(props: FeatureProps) {
  const teacher = props.user.role === 'teacher';
  const [creating, setCreating] = useState(false);
  const [tab, setTab] = useState<'current' | 'archived'>('current');
  const { data, feedback, refresh } = useLoad<ListedCourse[]>('/classes');
  const action = useAction();
  const selected = data?.find((course) => course.id === props.courseId && !course.archived);
  const visible = data?.filter((course) => course.archived === (tab === 'archived'));
  const restore = (course: Course) =>
    action.run(async () => {
      await api('/classes/' + course.id, 'PATCH', { archived: false });
      props.toast('Đã khôi phục lớp.');
      refresh();
      setTab('current');
      await props.reload();
    });
  if (!data) return feedback;
  if (selected)
    return <CourseDetail key={selected.id} props={props} course={selected} changed={refresh} />;
  return (
    <>
      {teacher ? (
        <div className="row between">
          <Segments
            label="Trạng thái lớp"
            options={[
              ['current', 'Đang dạy'],
              ['archived', 'Lưu trữ'],
            ]}
            value={tab}
            change={setTab}
          />
          <button className="primary" onClick={() => setCreating(true)}>
            <Plus size={18} />
            Tạo lớp
          </button>
        </div>
      ) : (
        <Join props={props} joined={refresh} />
      )}
      {tab === 'current' && <Requests props={props} changed={refresh} />}
      <ErrorLine error={action.error} />
      {visible?.length ? (
        <div className="ckc-cards">
          {visible.map((course) => (
            <article className="panel ckc-card" key={course.id}>
              <div className="ckc-basics">
                <CourseBasics course={course} />
              </div>
              <div className="row between ckc-card-foot">
                {!course.archived ? (
                  <>
                    <button className="ckc-link" onClick={() => props.go('classes', course.id)}>
                      <BookOpen size={17} />
                      Vào lớp
                      <ChevronRight size={15} />
                    </button>
                    <button
                      className="ckc-icon-btn"
                      aria-label={'Lịch học ' + course.name}
                      title="Lịch học"
                      onClick={() => props.go('schedule', course.id, nextDay(course))}
                    >
                      <CalendarDays size={18} />
                    </button>
                  </>
                ) : (
                  <button className="ckc-link" disabled={action.busy} onClick={() => restore(course)}>
                    <ArchiveRestore size={16} />
                    Khôi phục
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="panel">
          <Empty>
            {tab === 'archived'
              ? 'Chưa có lớp lưu trữ.'
              : teacher
                ? 'Chọn “Tạo lớp” để bắt đầu.'
                : 'Bạn chưa tham gia lớp nào.'}
          </Empty>
        </div>
      )}
      {creating && (
        <CourseForm
          close={() => setCreating(false)}
          saved={(course, lessonCount) => {
            setCreating(false);
            props.toast(
              lessonCount ? 'Đã tạo lớp và xếp lịch ' + lessonCount + ' buổi học.' : 'Đã tạo lớp.',
            );
            refresh();
            props.go('classes', course.id);
            void props.reload();
          }}
        />
      )}
    </>
  );
}
