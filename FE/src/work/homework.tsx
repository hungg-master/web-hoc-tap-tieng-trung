import { useState } from 'react';
import {
  BookOpen,
  Camera,
  ChevronLeft,
  ClipboardCheck,
  Clock3,
  FileText,
  Mic,
  Plus,
  Search,
} from 'lucide-react';
import { CreateAssignment } from './assignment';
import { Files } from './files';
import { formats, roster, status, statuses, type Student, type Task, type WorkList } from './model';
import { Review, Queue } from './review';
import { StudentTask } from './submission';
import { type Context, Empty, Feedback, useData, when } from './ui';

const icons = { audio: Mic, photo: Camera, file: FileText, text: BookOpen };

function TaskTitle({ task, ctx }: { task: Task; ctx: Context }) {
  const Icon = icons[task.kind] ?? BookOpen;
  return (
    <div className="wk-title">
      <span className={'wk-mark wk-kind-' + task.kind}>
        <Icon size={19} />
      </span>
      <div>
        <h3>{task.title}</h3>
        <div className="wk-meta">
          {[ctx.courses.find((c) => c.id === task.courseId)?.name, formats[task.kind], task.category]
            .filter(Boolean)
            .join(' · ')}
        </div>
      </div>
    </div>
  );
}

function Summary({
  ctx,
  task,
  students,
  open,
}: {
  ctx: Context;
  task: Task;
  students: Student[];
  open: () => void;
}) {
  const staff = ctx.user.role === 'teacher';
  const rows = staff ? roster(task, students) : [];
  const submitted = rows.filter((r) => r.state !== 'missing' && r.state !== 'redo');
  const pending = submitted.filter((r) => r.state === 'pending').length;
  const draft = submitted.filter((r) => r.state === 'graded').length;
  const latest = task.submissions[0];
  const state = status(latest);
  const due = staff ? task.dueAt : (latest?.redoDueAt ?? task.dueAt);
  const responseNeeded = state === 'missing' || state === 'redo';
  const overdue = !staff && responseNeeded && Date.parse(due) < Date.now();
  const canSubmit = !staff && responseNeeded && (!overdue || task.allowLate);
  return (
    <article className="panel wk-card">
      <div className="row between">
        <TaskTitle task={task} ctx={ctx} />
        {staff ? (
          <div className="row">
            <span className="wk-meta">
              {submitted.length}/{rows.filter((r) => r.student.active || !!r.attempts.length).length} đã
              nộp
            </span>
            {pending > 0 && <span className="badge">{pending} chờ chấm</span>}
            {draft > 0 && <span className="wk-meta">{draft} chờ trả bài</span>}
          </div>
        ) : (
          <span className={'wk-status wk-state-' + state}>
            {state === 'published'
              ? latest.score?.toLocaleString('vi-VN') + '/10'
              : overdue && !canSubmit
                ? 'Đã hết hạn'
                : state === 'pending'
                  ? 'Đã nộp'
                  : statuses[state]}
          </span>
        )}
      </div>
      {task.instructions && <p className="wk-prose wk-clamp">{task.instructions}</p>}
      <div className="row between">
        <span className="wk-time">
          <Clock3 size={15} />
          Hạn {when(due)}
          {overdue && canSubmit ? ' · Nhận bài muộn' : ''}
        </span>
        <button type="button" className={canSubmit || pending ? 'primary' : 'outline'} onClick={open}>
          {staff
            ? pending
              ? 'Chấm bài'
              : 'Xem bài nộp'
            : canSubmit
              ? state === 'redo'
                ? 'Làm lại'
                : 'Làm bài'
              : state === 'published'
                ? 'Xem nhận xét'
                : 'Xem chi tiết'}
        </button>
      </div>
    </article>
  );
}

function CourseTasks({
  ctx,
  version,
  initialId,
  back,
}: {
  ctx: Context;
  version: number;
  initialId?: string;
  back?: () => void;
}) {
  const { data, error } = useData<WorkList>('/work/assignments/' + ctx.courseId, version);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState(initialId ?? '');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const staff = ctx.user.role === 'teacher';
  if (!data)
    return error ? (
      <Feedback error={error} retry={ctx.refresh} />
    ) : (
      <div className="muted">Đang tải bài tập…</div>
    );
  if (creating && staff)
    return (
      <CreateAssignment
        ctx={ctx}
        students={data.students}
        close={() => {
          setCreating(false);
          setFilter('all');
          setQuery('');
        }}
      />
    );
  const task = data.assignments.find((item) => item.id === selected);
  if (selected)
    return (
      <article className="panel wk-card">
        <div>
          <button type="button" className="wk-link" onClick={back ?? (() => setSelected(''))}>
            <ChevronLeft size={16} />
            {back ? 'Danh sách chờ chấm' : 'Danh sách bài tập'}
          </button>
        </div>
        <Feedback error={error} retry={ctx.refresh} />
        {!task ? (
          <Empty>Không tìm thấy bài tập.</Empty>
        ) : (
          <>
            <TaskTitle task={task} ctx={ctx} />
            <span className="wk-time">
              <Clock3 size={15} />
              Hạn {when(staff ? task.dueAt : (task.submissions[0]?.redoDueAt ?? task.dueAt))}
              {task.allowLate ? ' · Cho phép nộp muộn' : ''}
            </span>
            {task.instructions && <p className="wk-prose">{task.instructions}</p>}
            <Files files={task.files} />
            {staff ? (
              <Review ctx={ctx} task={task} students={data.students} />
            ) : (
              <StudentTask ctx={ctx} task={task} />
            )}
          </>
        )}
      </article>
    );
  const visible = data.assignments.filter((item) => {
    if (
      ![item.title, item.instructions]
        .join(' ')
        .toLocaleLowerCase('vi')
        .includes(query.trim().toLocaleLowerCase('vi'))
    )
      return false;
    if (filter === 'all') return true;
    const state = status(item.submissions[0]);
    return filter === 'unsubmitted' ? state === 'missing' || state === 'redo' : state === filter;
  });
  return (
    <>
      <div className="panel row">
        <label className="wk-search">
          <Search size={17} />
          <input
            type="search"
            aria-label="Tìm bài tập"
            placeholder="Tìm bài tập"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {staff ? (
          <>
            <button className="outline" type="button" onClick={() => ctx.go('grade-work', ctx.courseId)}>
              <ClipboardCheck size={17} />
              Chấm bài
            </button>
            <button className="primary" type="button" onClick={() => setCreating(true)}>
              <Plus size={17} />
              Giao bài tập
            </button>
          </>
        ) : (
          <select aria-label="Lọc bài tập" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">Tất cả</option>
            <option value="unsubmitted">Cần làm</option>
            <option value="pending">Đã nộp</option>
            <option value="published">Đã trả bài</option>
          </select>
        )}
      </div>
      <Feedback error={error} retry={ctx.refresh} />
      {!visible.length && (
        <Empty>
          {data.assignments.length ? 'Không có bài tập phù hợp.' : 'Chưa có bài tập trong lớp này.'}
        </Empty>
      )}
      {visible.map((item) => (
        <Summary
          ctx={ctx}
          task={item}
          students={data.students}
          key={item.id}
          open={() => {
            setSelected(item.id);
            window.scrollTo(0, 0);
          }}
        />
      ))}
    </>
  );
}

export function Homework({ ctx, version }: { ctx: Context; version: number }) {
  const [review, setReview] = useState<{ sourceId: string; courseId: string } | undefined>(() =>
    ctx.itemId ? { sourceId: ctx.itemId, courseId: ctx.courseId } : undefined,
  );
  if (ctx.page === 'grade-work' && ctx.user.role === 'teacher') {
    return review ? (
      <CourseTasks
        ctx={{ ...ctx, courseId: review.courseId }}
        version={version}
        initialId={review.sourceId}
        back={() => setReview(undefined)}
      />
    ) : (
      <Queue ctx={ctx} version={version} open={setReview} />
    );
  }
  return <CourseTasks ctx={ctx} version={version} initialId={ctx.itemId} />;
}
