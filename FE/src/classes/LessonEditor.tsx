import { useState, type FormEvent } from 'react';
import { CalendarPlus, Repeat } from 'lucide-react';
import { api, dateText, localDay, timeText, type Course } from '../lib';
import { localInput, navigate, shiftEnd, weekday, weekDays } from './dates';
import { CourseSelect, Dialog, ErrorLine, type Lesson, useAction } from './shared';

export type EditorOptions =
  | { mode: 'new'; date: string; courseId: string }
  | { mode: 'edit' | 'cancel' | 'restore' | 'makeup'; lesson: Lesson };
const captions = {
  new: 'Thêm buổi học',
  edit: 'Sửa buổi học',
  cancel: 'Hủy buổi học',
  restore: 'Khôi phục buổi học',
  makeup: 'Tạo buổi học bù',
};
function moveOneDay(input: string) {
  return navigate(input.slice(0, 10), 1, 'day') + input.slice(10);
}

export function LessonEditor({
  options,
  courses,
  close,
  saved,
}: {
  options: EditorOptions;
  courses: Course[];
  close: () => void;
  saved: (rows: Lesson[]) => void;
}) {
  const action = useAction();
  const mode = options.mode;
  const source = options.mode === 'new' ? null : options.lesson;
  const changingState = mode === 'cancel' || mode === 'restore';
  const create = mode === 'new' || mode === 'makeup';
  const defaultId =
    options.mode === 'new' ? options.courseId || courses[0].id : options.lesson.courseId;
  const [courseId, setCourse] = useState(defaultId);
  const course = courses.find((c) => c.id === courseId);
  const date = options.mode === 'new' ? options.date : localDay(options.lesson.startAt);
  const defaultStart = source ? localInput(source.startAt) : date + 'T19:00';
  const defaultEnd = source ? localInput(source.endAt) : date + 'T20:30';
  const [start, setStart] = useState(mode === 'makeup' ? moveOneDay(defaultStart) : defaultStart);
  const [end, setEnd] = useState(mode === 'makeup' ? moveOneDay(defaultEnd) : defaultEnd);
  const [place, setPlace] = useState(source?.place ?? course?.place ?? '');
  const [repeat, setRepeat] = useState(false);
  const [moreDays, setMoreDays] = useState<number[]>([]);
  const [until, setUntil] = useState(
    course?.endAt && localDay(course.endAt) >= date
      ? localDay(course.endAt)
      : navigate(date, 4, 'week'),
  );
  const [scope, setScope] = useState('one');
  const firstDay = start.slice(0, 10);
  const [clash, setClash] = useState('');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const fields = changingState
      ? { cancelled: mode === 'cancel' }
      : {
          title: data.get('title'),
          place,
          startAt: start + ':00+07:00',
          endAt: end + ':00+07:00',
          ...(repeat
            ? { repeatUntil: until, weekdays: [...new Set([weekday(firstDay), ...moreDays])] }
            : {}),
        };
    const body = { ...fields, ...(!create ? { scope } : {}), allowOverlap: !!clash };
    void action.run(async () => {
      try {
        const rows = await api<Lesson[]>(
          create ? '/classes/' + courseId + '/lessons' : '/classes/lessons/' + source?.id,
          create ? 'POST' : 'PATCH',
          body,
        );
        saved(rows);
      } catch (e) {
        if (e instanceof Error && e.message.startsWith('Trùng giờ')) {
          setClash(e.message);
          return;
        }
        throw e;
      }
    });
  }
  return (
    <Dialog title={captions[mode]} close={close} busy={action.busy}>
      <form
        className="stack"
        onSubmit={submit}
        onChange={() => {
          setClash('');
          action.clear();
        }}
      >
        {mode === 'new' ? (
          <label className="field">
            Lớp học
            <CourseSelect
              courses={courses}
              id={courseId}
              onChange={(id) => {
                setCourse(id);
                const next = courses.find((c) => c.id === id);
                setPlace(next?.place ?? '');
                if (next?.endAt && localDay(next.endAt) >= firstDay) setUntil(localDay(next.endAt));
              }}
            />
          </label>
        ) : (
          <div className="ckc-note">
            <strong>{course?.name}</strong> · {source?.title}
            <br />
            {source && dateText(source.startAt)} · {source && timeText(source.startAt)} –{' '}
            {source && timeText(source.endAt)}
          </div>
        )}
        {mode === 'cancel' && (
          <p>
            Buổi nghỉ sẽ được loại khỏi báo cáo chuyên cần. Bạn có thể tạo buổi bù với danh sách điểm
            danh riêng.
          </p>
        )}
        {mode === 'restore' && (
          <p>Buổi học sẽ xuất hiện lại trong danh sách điểm danh, kèm các ghi nhận trước đó.</p>
        )}
        {!changingState && (
          <>
            <label className="field">
              Tên buổi học
              <input
                name="title"
                required
                maxLength={180}
                placeholder="Ví dụ, Bài 1 · 你好"
                defaultValue={
                  mode === 'makeup' ? ('Học bù · ' + source?.title).slice(0, 180) : source?.title
                }
              />
            </label>
            <div className="ckc-fields ckc-datetime">
              <label className="field">
                Bắt đầu
                <input
                  required
                  type="datetime-local"
                  value={start}
                  onChange={(e) => {
                    const next = e.target.value;
                    setEnd(shiftEnd(start, end, next));
                    setStart(next);
                    if (next && next.slice(0, 10) > until)
                      setUntil(navigate(next.slice(0, 10), 4, 'week'));
                  }}
                />
              </label>
              <label className="field">
                Kết thúc
                <input
                  required
                  type="datetime-local"
                  value={end}
                  min={start}
                  onChange={(e) => setEnd(e.target.value)}
                />
              </label>
            </div>
            <div className="muted">Giờ Việt Nam (UTC+7)</div>
            <label className="field">
              Địa điểm hoặc liên kết họp
              <input maxLength={1024} value={place} onChange={(e) => setPlace(e.target.value)} />
            </label>
            {mode === 'new' && (
              <label className="ckc-toggle">
                <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />
                <Repeat size={16} />
                Lặp hằng tuần
              </label>
            )}
            {repeat && (
              <>
                <div className="ckc-repeat" role="group" aria-label="Lặp theo thứ">
                  {weekDays.map(([id, label]) => (
                    <label className="ckc-weekday" key={id}>
                      <input
                        type="checkbox"
                        checked={weekday(firstDay) === id || moreDays.includes(id)}
                        disabled={weekday(firstDay) === id}
                        onChange={(e) =>
                          setMoreDays(
                            e.target.checked ? [...moreDays, id] : moreDays.filter((day) => day !== id),
                          )
                        }
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
                <label className="field">
                  Lặp đến hết ngày
                  <input
                    type="date"
                    min={firstDay}
                    required
                    value={until}
                    onChange={(e) => setUntil(e.target.value)}
                  />
                </label>
              </>
            )}
          </>
        )}
        {!create && source?.seriesId && (
          <label className="field">
            Áp dụng cho
            <select value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="one">Chỉ buổi này</option>
              <option value="future">Buổi này và các buổi sau trong chuỗi</option>
            </select>
          </label>
        )}
        {clash && <ErrorLine error={clash + ' Chọn “Vẫn lưu” nếu muốn giữ cả hai lịch.'} />}
        <ErrorLine error={action.error} />
        <div className="row ckc-right">
          <button className="outline" type="button" disabled={action.busy} onClick={close}>
            Quay lại
          </button>
          <button className={mode === 'cancel' ? 'danger' : 'primary'} disabled={action.busy}>
            {create && <CalendarPlus size={16} />}
            {clash ? 'Vẫn lưu' : mode === 'edit' ? 'Lưu thay đổi' : captions[mode]}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
