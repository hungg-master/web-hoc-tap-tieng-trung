import { useState } from 'react';
import { Check, Copy, Link2, RefreshCw, Search, UserPlus, UserMinus, X } from 'lucide-react';
import { api, type Course, type FeatureProps } from '../lib';
import { Dialog, Empty, ErrorLine, type Student, useAction, useLoad } from './shared';

type MemberRow = { id: string; status: 'pending' | 'active' | 'denied'; user: Student };
type RequestRow = MemberRow & { courseId: string; course: { name: string } };
type Decision = 'active' | 'removed' | 'denied';
type Changed = () => void;

function matches(student: Student, term: string) {
  return (student.name + ' ' + student.username)
    .toLocaleLowerCase('vi')
    .includes(term.trim().toLocaleLowerCase('vi'));
}

function StudentName({ student, detail }: { student: Student; detail?: string }) {
  return (
    <div className="ckc-grow">
      <strong>{student.name}</strong>
      <div className="muted">
        @{student.username}
        {detail && ' · ' + detail}
      </div>
    </div>
  );
}

function DecisionButtons({ busy, decide }: { busy: boolean; decide: (value: Decision) => void }) {
  return (
    <div className="row ckc-tight">
      <button disabled={busy} className="outline" onClick={() => decide('denied')}>
        <X size={16} /> Từ chối
      </button>
      <button disabled={busy} className="primary" onClick={() => decide('active')}>
        <Check size={16} /> Duyệt
      </button>
    </div>
  );
}

function useMembership(props: FeatureProps, changed: Changed) {
  const action = useAction();
  function decide(student: Student, courseId: string, status: Decision) {
    if (
      status === 'removed' &&
      !window.confirm(
        'Xóa ' +
          student.name +
          ' khỏi lớp? Học sinh sẽ mất quyền truy cập và phải được duyệt lại. Điểm cũ được giữ nguyên.',
      )
    )
      return;
    if (status === 'denied' && !window.confirm('Từ chối yêu cầu của ' + student.name + '?')) return;
    void action.run(async () => {
      await api('/classes/' + courseId + '/members', 'POST', { userId: student.id, status });
      props.toast(
        {
          active: 'Đã thêm học sinh vào lớp.',
          denied: 'Đã từ chối yêu cầu.',
          removed: 'Đã xóa học sinh khỏi lớp.',
        }[status],
      );
      changed();
      await props.reload();
    });
  }
  return { ...action, decide };
}

export function Requests({ props, changed }: { props: FeatureProps; changed: Changed }) {
  const teacher = props.user.role === 'teacher';
  const { data, feedback, refresh } = useLoad<RequestRow[]>('/classes/requests');
  const action = useMembership(props, () => {
    refresh();
    changed();
  });
  if (!data?.length) return feedback;
  return (
    <section className="panel">
      <h2>
        {teacher ? 'Yêu cầu vào lớp' : 'Yêu cầu đã gửi'} <span className="badge">{data.length}</span>
      </h2>
      <ErrorLine error={action.error} />
      {data.map((row) => (
        <div className="row between ckc-entry" key={row.id}>
          {teacher ? (
            <>
              <StudentName student={row.user} detail={row.course.name} />
              <DecisionButtons
                busy={action.busy}
                decide={(status) => action.decide(row.user, row.courseId, status)}
              />
            </>
          ) : (
            <>
              <strong>{row.course.name}</strong>
              <span className="badge">{row.status === 'pending' ? 'Chờ duyệt' : 'Đã từ chối'}</span>
            </>
          )}
        </div>
      ))}
    </section>
  );
}

function AddStudent({
  props,
  courseId,
  roster,
  close,
  changed,
}: {
  props: FeatureProps;
  courseId: string;
  roster: MemberRow[];
  close: () => void;
  changed: Changed;
}) {
  const [search, setSearch] = useState('');
  const { data, feedback } = useLoad<Student[]>('/students');
  const action = useMembership(props, () => {
    close();
    changed();
  });
  const existing = new Set(roster.filter((row) => row.status === 'active').map((row) => row.user.id));
  const found = data?.filter((student) => !existing.has(student.id) && matches(student, search));
  return (
    <Dialog title="Thêm học sinh" close={close} busy={action.busy}>
      <div className="stack">
        <label className="field">
          Tìm theo tên hoặc tên đăng nhập
          <input
            type="search"
            value={search}
            placeholder="Nhập từ khóa…"
            onChange={(event) => setSearch(event.currentTarget.value)}
          />
        </label>
        <ErrorLine error={action.error} />
        {feedback}
        <div className="ckc-results">
          {found?.map((student) => (
            <div key={student.id} className="row between ckc-entry">
              <StudentName student={student} />
              <button
                disabled={action.busy}
                className="outline"
                onClick={() => action.decide(student, courseId, 'active')}
              >
                Thêm vào lớp
              </button>
            </div>
          ))}
          {found?.length === 0 && <Empty>Không có tài khoản phù hợp để thêm.</Empty>}
        </div>
        <button className="ckc-link" onClick={() => props.go('students', courseId)}>
          Tạo tài khoản hoặc nhập Excel
        </button>
      </div>
    </Dialog>
  );
}

export function Members({
  course,
  props,
  changed,
}: {
  course: Course;
  props: FeatureProps;
  changed: Changed;
}) {
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const { data, feedback, refresh } = useLoad<MemberRow[]>('/classes/' + course.id + '/members');
  const update = () => {
    refresh();
    changed();
  };
  const action = useMembership(props, update);
  const active = data?.filter((row) => row.status === 'active') ?? [];
  const pending = data?.filter((row) => row.status === 'pending') ?? [];
  const visible = active.filter((row) => matches(row.user, search));
  if (!data) return feedback;
  return (
    <>
      {pending.length > 0 && (
        <section className="panel">
          <h2>
            Chờ duyệt <span className="badge">{pending.length}</span>
          </h2>
          {pending.map((row) => (
            <div className="row between ckc-entry" key={row.id}>
              <StudentName student={row.user} />
              <DecisionButtons
                busy={action.busy}
                decide={(status) => action.decide(row.user, course.id, status)}
              />
            </div>
          ))}
        </section>
      )}
      <ErrorLine error={action.error} />
      <section className="panel">
        <div className="row between ckc-roster-title">
          <h2>
            Học sinh <span className="badge">{active.length}</span>
          </h2>
          <div className="row ckc-tight">
            <div className="ckc-search">
              <Search size={16} />
              <input
                type="search"
                aria-label="Tìm học sinh trong lớp"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm học sinh…"
              />
            </div>
            <button className="primary" onClick={() => setAdding(true)}>
              <UserPlus size={16} />
              Thêm học sinh
            </button>
          </div>
        </div>
        {visible.map((row) => (
          <div className="row between ckc-entry" key={row.id}>
            <StudentName student={row.user} />
            <button
              className="ckc-link"
              disabled={action.busy}
              onClick={() => action.decide(row.user, course.id, 'removed')}
            >
              <UserMinus size={16} /> Xóa khỏi lớp
            </button>
          </div>
        ))}
        {!visible.length && (
          <Empty>
            {active.length
              ? 'Không có học sinh phù hợp.'
              : 'Chưa có học sinh. Thêm tài khoản có sẵn hoặc gửi liên kết mời.'}
          </Empty>
        )}
      </section>
      {adding && (
        <AddStudent
          props={props}
          courseId={course.id}
          roster={data}
          changed={update}
          close={() => setAdding(false)}
        />
      )}
    </>
  );
}

export function Invitation({
  course,
  props,
  changed,
}: {
  course: Course;
  props: FeatureProps;
  changed: Changed;
}) {
  const [manual, setManual] = useState('');
  const action = useAction();
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      props.toast('Đã sao chép.');
    } catch {
      setManual(value);
    }
  }
  function rotate() {
    if (
      !window.confirm('Đổi mã lớp và thu hồi liên kết mời cũ? Thành viên hiện tại vẫn học bình thường.')
    )
      return;
    void action.run(async () => {
      await api('/classes/' + course.id + '/code', 'POST');
      changed();
      props.toast('Đã thay mã lớp và liên kết mời.');
      await props.reload();
    });
  }
  const code = course.code ?? '';
  const link = () => window.location.origin + '/?join=' + encodeURIComponent(code);
  return (
    <section className="panel stack">
      <div className="row between">
        <div>
          <h2>Mời học sinh</h2>
          <div className="muted">
            {course.approval ? 'Cần giáo viên duyệt yêu cầu' : 'Tự động duyệt học sinh mới'}
          </div>
        </div>
        <div className="row ckc-tight">
          <button className="ckc-code" title="Sao chép mã lớp" onClick={() => copy(code)}>
            {code}
            <Copy size={16} />
          </button>
          <button className="outline" onClick={() => copy(link())}>
            <Link2 size={16} />
            Sao chép liên kết
          </button>
          <button disabled={action.busy} className="ckc-link" onClick={rotate}>
            <RefreshCw size={15} />
            Đổi mã
          </button>
        </div>
      </div>
      {manual && (
        <label className="field">
          Chọn và sao chép thủ công
          <input readOnly onFocus={(e) => e.target.select()} value={manual} />
        </label>
      )}
      <ErrorLine error={action.error} />
    </section>
  );
}
