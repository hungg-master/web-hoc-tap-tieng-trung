import { useState } from 'react';
import {
  CalendarCheck,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Repeat,
  RotateCcw,
  X,
} from 'lucide-react';
import { dateText, localDay, timeText, type FeatureProps } from '../lib';
import { calendarPeriod, navigate, scheduleDay, weekday, type View } from './dates';
import { LessonEditor, type EditorOptions } from './LessonEditor';
import { CourseSelect, Empty, Place, Segments, useLoad, type Lesson } from './shared';

const headings = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
const dayLabel = (date: string) => headings[weekday(date)] + ', ' + dateText(date);

function Month({
  days,
  selected,
  choose,
  byDate,
}: {
  days: string[];
  selected: string;
  choose: (date: string) => void;
  byDate: Map<string, Lesson[]>;
}) {
  return (
    <div className="ckc-month">
      {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((day) => (
        <div className="ckc-dow" key={day}>
          {day}
        </div>
      ))}
      {days.map((day, i) => {
        const lessons = byDate.get(day) ?? [];
        const count = lessons.filter((l) => !l.cancelled).length;
        return (
          <button
            key={day}
            aria-pressed={selected === day}
            aria-label={dayLabel(day) + ' · ' + count + ' buổi'}
            style={i === 0 ? { gridColumnStart: ((weekday(day) + 6) % 7) + 1 } : undefined}
            onClick={() => choose(day)}
            className={'ckc-cell' + (day === localDay() ? ' ckc-today' : '')}
          >
            <strong>{Number(day.slice(-2))}</strong>
            {lessons.length > 0 && (
              <span className="ckc-mobile-dot" aria-hidden>
                {count || '–'}
              </span>
            )}
            {lessons.slice(0, 2).map((row) => (
              <span key={row.id} className={'ckc-mini' + (row.cancelled ? ' ckc-strike' : '')}>
                {timeText(row.startAt)} {row.title}
              </span>
            ))}
            {lessons.length > 2 && <span className="ckc-mini">+{lessons.length - 2} buổi</span>}
          </button>
        );
      })}
    </div>
  );
}

function Occurrence({
  props,
  row,
  edit,
}: {
  props: FeatureProps;
  row: Lesson;
  edit: (config: EditorOptions) => void;
}) {
  const course = props.courses.find((c) => c.id === row.courseId);
  function attendance() {
    sessionStorage.setItem('ck-attendance', row.id);
    props.go('attendance', row.courseId);
  }
  return (
    <div className={'ckc-occurrence' + (row.cancelled ? ' ckc-off' : '')}>
      <div className="ckc-clock">
        <strong>{timeText(row.startAt)}</strong>
        <span className="muted">
          {timeText(row.endAt)}
          {localDay(row.endAt) !== localDay(row.startAt) ? ' +1' : ''}
        </span>
      </div>
      <div className="ckc-lesson-copy">
        <div className="row ckc-tight">
          <strong className={row.cancelled ? 'ckc-strike' : ''}>{course?.name}</strong>
          {row.seriesId && (
            <span className="muted" title="Lặp hằng tuần">
              <Repeat size={14} />
            </span>
          )}
          {row.cancelled && <span className="badge">Đã hủy</span>}
        </div>
        <div>{row.title}</div>
        {!row.cancelled && <Place value={row.place} />}
      </div>
      {props.user.role === 'teacher' && (
        <div className="row ckc-tight ckc-lesson-controls">
          {row.cancelled ? (
            <>
              <button className="outline" onClick={() => edit({ mode: 'makeup', lesson: row })}>
                <CalendarPlus size={16} /> Học bù
              </button>
              <button className="ckc-link" onClick={() => edit({ mode: 'restore', lesson: row })}>
                <RotateCcw size={15} /> Khôi phục
              </button>
            </>
          ) : (
            <>
              <button className="ckc-soft" onClick={attendance}>
                <CalendarCheck size={16} /> Điểm danh
              </button>
              <button
                className="ckc-icon-btn"
                aria-label={'Sửa buổi ' + row.title}
                title="Sửa buổi học"
                onClick={() => edit({ mode: 'edit', lesson: row })}
              >
                <Pencil size={16} />
              </button>
              <button
                className="ckc-icon-btn"
                aria-label={'Hủy buổi ' + row.title}
                title="Hủy buổi học"
                onClick={() => edit({ mode: 'cancel', lesson: row })}
              >
                <X size={18} />
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function Schedule(props: FeatureProps) {
  const [view, setView] = useState<View>('week');
  const [selected, setSelected] = useState(() => scheduleDay(props.itemId, localDay()));
  const [course, setCourse] = useState(
    props.courses.some((c) => c.id === props.courseId) ? props.courseId : '',
  );
  const [editor, setEditor] = useState<EditorOptions>();
  const { from, to } = calendarPeriod(selected, view);
  const query = new URLSearchParams({ from, to });
  if (course) query.set('courseId', course);
  const { data, feedback, refresh } = useLoad<Lesson[]>('/classes/lessons?' + query);
  const teacher = props.user.role === 'teacher';
  const days: string[] = [];
  for (let day = from; day <= to; day = navigate(day, 1, 'day')) days.push(day);
  const byDate = new Map<string, Lesson[]>();
  for (const row of data ?? []) {
    const date = localDay(row.startAt);
    const rows = byDate.get(date) ?? [];
    rows.push(row);
    byDate.set(date, rows);
  }
  const title =
    view === 'month'
      ? 'Tháng ' + Number(selected.slice(5, 7)) + '/' + selected.slice(0, 4)
      : view === 'day'
        ? dayLabel(selected)
        : dateText(from) + ' – ' + dateText(to);
  const create = (date: string) => setEditor({ mode: 'new', date, courseId: course });
  if (!props.courses.length)
    return (
      <div className="panel">
        <Empty>Chưa có lớp để xem lịch.</Empty>
        <button className="ckc-link" onClick={() => props.go('classes', '')}>
          {teacher ? 'Tạo lớp học' : 'Tham gia lớp'}
        </button>
      </div>
    );
  return (
    <>
      <div className="row between">
        <CourseSelect courses={props.courses} id={course} onChange={setCourse} all />
        {teacher && (
          <button className="primary" onClick={() => create(selected)}>
            <CalendarPlus size={17} />
            Thêm buổi học
          </button>
        )}
      </div>
      <section className="panel stack">
        <div className="row between">
          <div className="row ckc-tight">
            <button
              className="ckc-icon-btn"
              aria-label="Kỳ trước"
              onClick={() => setSelected(navigate(selected, -1, view))}
            >
              <ChevronLeft size={19} />
            </button>
            <h2 className="ckc-range">{title}</h2>
            <button
              className="ckc-icon-btn"
              aria-label="Kỳ sau"
              onClick={() => setSelected(navigate(selected, 1, view))}
            >
              <ChevronRight size={19} />
            </button>
          </div>
          <Segments
            label="Chế độ xem lịch"
            options={[
              ['day', 'Ngày'],
              ['week', 'Tuần'],
              ['month', 'Tháng'],
            ]}
            value={view}
            change={setView}
          />
        </div>
        <div className="row between">
          <div className="row ckc-tight">
            <button className="outline" onClick={() => setSelected(localDay())}>
              Hôm nay
            </button>
            <input
              type="date"
              min="1900-01-01"
              max="9999-11-30"
              value={selected}
              aria-label="Chuyển tới ngày"
              onChange={(event) => {
                if (event.target.validity.valid && event.target.value) setSelected(event.target.value);
              }}
            />
          </div>
          <div className="muted">Giờ Việt Nam (UTC+7)</div>
        </div>
        {feedback}
        {data && view === 'month' && (
          <Month days={days} selected={selected} choose={setSelected} byDate={byDate} />
        )}
        {data &&
          (view === 'month' ? [selected] : days).map((day) => {
            const rows = byDate.get(day) ?? [];
            return (
              <section key={day}>
                <div className={'row between ckc-day' + (day === localDay() ? ' ckc-day-current' : '')}>
                  <strong>
                    {dayLabel(day)}
                    {day === localDay() ? ' · Hôm nay' : ''}
                  </strong>
                  {teacher && (
                    <button
                      className="ckc-icon-btn"
                      aria-label={'Thêm buổi học ' + dayLabel(day)}
                      title="Thêm buổi học"
                      onClick={() => create(day)}
                    >
                      <CalendarPlus size={16} />
                    </button>
                  )}
                </div>
                {rows.length ? (
                  rows.map((row) => (
                    <Occurrence key={row.id} row={row} props={props} edit={setEditor} />
                  ))
                ) : (
                  <div className="ckc-free muted">Không có lịch học.</div>
                )}
              </section>
            );
          })}
      </section>
      {editor && (
        <LessonEditor
          options={editor}
          courses={props.courses}
          close={() => setEditor(undefined)}
          saved={(rows) => {
            setSelected(localDay(rows[0].startAt));
            if (course && course !== rows[0].courseId) setCourse(rows[0].courseId);
            setEditor(undefined);
            refresh();
            void props.reload();
            props.toast('Đã cập nhật ' + rows.length + ' buổi và thông báo cho lớp.');
          }}
        />
      )}
    </>
  );
}
