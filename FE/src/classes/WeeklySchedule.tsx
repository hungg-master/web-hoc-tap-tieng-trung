import { useEffect, useState, type ReactNode } from 'react';
import { CalendarDays, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { api, dateText, timeText } from '../lib';
import { type courseTiming, scheduleIssue, weekDays, type WeeklySlot } from './dates';
import { ErrorLine } from './shared';

type Timing = ReturnType<typeof courseTiming>;
type Preview = {
  count: number;
  firstAt: string;
  lastAt: string;
  conflicts: { course: { name: string }; startAt: string; endAt: string }[];
};

function PreviewResult({ data }: { data: Preview }) {
  if (!data.conflicts.length) {
    return (
      <div className="ckc-available">
        <CheckCircle2 size={17} />
        <div>
          <strong>Không trùng lịch</strong> · {data.count} buổi
          <div>
            {dateText(data.firstAt)}
            {dateText(data.firstAt) !== dateText(data.lastAt) && ' – ' + dateText(data.lastAt)}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="ckc-conflicts">
      <strong>Trùng lịch với {data.conflicts.length} buổi học</strong>
      <ul>
        {data.conflicts.map(({ course, startAt, endAt }, i) => (
          <li key={i}>
            <strong>{course.name}</strong> ·{' '}
            {new Date(startAt).toLocaleDateString('vi-VN', {
              weekday: 'long',
              timeZone: 'Asia/Ho_Chi_Minh',
            })}
            , {dateText(startAt)} ·{' '}
            <span className="ckc-hours">
              {timeText(startAt)} – {timeText(endAt)}
            </span>
            {dateText(startAt) !== dateText(endAt) && ' (' + dateText(endAt) + ')'}
          </li>
        ))}
      </ul>
      Hãy đổi thứ hoặc giờ học để tạo lớp.
    </div>
  );
}

export function useSchedulePreview(timing: Timing) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{
    timing: Timing;
    version: number;
    data?: Preview;
    error?: string;
  }>();
  const issue = scheduleIssue(timing);
  const refresh = () => setVersion((value) => value + 1);
  useEffect(() => {
    if (issue || !timing.schedule) return;
    let active = true;
    const timer = setTimeout(() => {
      api<Preview>('/classes/schedule-preview', 'POST', timing)
        .then((data) => {
          if (active) setResult({ timing, version, data });
        })
        .catch((error) => {
          if (active) setResult({ timing, version, error: error.message });
        });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [timing, version, issue]);

  const current = result?.timing === timing && result.version === version ? result : undefined;
  const data = current?.data;
  const feedback = issue ? (
    <span className="muted">{issue}</span>
  ) : current?.error ? (
    <div className="row between">
      <ErrorLine error={current.error} />
      <button type="button" className="ckc-link" onClick={refresh}>
        Kiểm tra lại
      </button>
    </div>
  ) : data ? (
    <PreviewResult data={data} />
  ) : (
    <span className="muted">Đang kiểm tra lịch…</span>
  );
  return {
    feedback,
    refresh,
    count: data?.count,
    blocked: !!timing.schedule && (!data || data.conflicts.length > 0),
  };
}

export function newSlot(): WeeklySlot {
  return { weekdays: [], startTime: '19:00', endTime: '20:30' };
}

export function WeeklySchedule({
  slots,
  change,
  later,
  setLater,
  feedback,
}: {
  slots: WeeklySlot[];
  change: (slots: WeeklySlot[]) => void;
  later: boolean;
  setLater: (later: boolean) => void;
  feedback: ReactNode;
}) {
  return (
    <section className="ckc-weekly" aria-label="Lịch học hằng tuần">
      <div className="row between ckc-tight">
        <strong className="row ckc-tight">
          <CalendarDays size={17} />
          Lịch học hằng tuần
        </strong>
        <label className="ckc-toggle">
          <input type="checkbox" checked={later} onChange={(e) => setLater(e.target.checked)} />
          Xếp lịch sau
        </label>
      </div>
      {!later && (
        <>
          <div className="muted">Chọn các ngày học chung một khung giờ.</div>
          {slots.map((slot, i) => {
            function update(values: Partial<WeeklySlot>) {
              change(slots.map((item, index) => (index === i ? { ...item, ...values } : item)));
            }
            const label = 'Khung ' + (i + 1);
            const period = !slot.startTime
              ? ''
              : slot.startTime < '12:00'
                ? 'Sáng'
                : slot.startTime < '18:00'
                  ? 'Chiều'
                  : 'Tối';
            return (
              <div className="ckc-slot" role="group" aria-label={label} key={i}>
                {slots.length > 1 && (
                  <div className="row between">
                    <strong>{label}</strong>
                    <button
                      type="button"
                      className="ckc-link"
                      aria-label={'Xóa khung ' + (i + 1)}
                      onClick={() => change(slots.filter((_, index) => index !== i))}
                    >
                      <Trash2 size={14} /> Xóa
                    </button>
                  </div>
                )}
                <div className="ckc-repeat">
                  {weekDays.map(([day, text]) => (
                    <label className="ckc-weekday" key={day}>
                      <input
                        type="checkbox"
                        checked={slot.weekdays.includes(day)}
                        onChange={(event) =>
                          update({
                            weekdays: event.target.checked
                              ? [...slot.weekdays, day]
                              : slot.weekdays.filter((value) => value !== day),
                          })
                        }
                      />
                      <span>{text}</span>
                    </label>
                  ))}
                </div>
                <div className="ckc-slot-times">
                  <label className="field">
                    <span>Bắt đầu{period && <span className="ckc-period"> · {period}</span>}</span>
                    <input
                      type="time"
                      required
                      value={slot.startTime}
                      onChange={(e) => update({ startTime: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    Kết thúc
                    <input
                      type="time"
                      required
                      value={slot.endTime}
                      onChange={(e) => update({ endTime: e.target.value })}
                    />
                  </label>
                </div>
              </div>
            );
          })}
          <div className="row between ckc-tight">
            <button
              type="button"
              className="ckc-link"
              disabled={slots.length >= 28}
              onClick={() => change([...slots, newSlot()])}
            >
              <Plus size={16} /> Thêm khung giờ
            </button>
            <small>Giờ Việt Nam</small>
          </div>
          <div role="status" aria-live="polite">
            {feedback}
          </div>
        </>
      )}
    </section>
  );
}
