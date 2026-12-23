interface Student {
  id: string;
  courseIds: string[];
}

export function materialAccess(student: Student, material: { hidden: boolean; courseIds: string[] }) {
  return !material.hidden && material.courseIds.some((id) => student.courseIds.includes(id));
}

export function taskAccess(
  student: Student,
  task: { courseId: string; userIds: string[] },
  submissionOwner?: string,
) {
  return (
    student.courseIds.includes(task.courseId) &&
    task.userIds.includes(student.id) &&
    (submissionOwner === undefined || submissionOwner === student.id)
  );
}

export function submissionWindow(
  task: { dueAt: Date; allowLate: boolean },
  latest: { attempt: number; redoDueAt: Date | null } | null,
  now: Date,
) {
  if (latest && !latest.redoDueAt)
    throw new Error('Bạn đã nộp bài này. Chỉ có thể nộp lại khi giáo viên yêu cầu.');
  const late = now > (latest?.redoDueAt ?? task.dueAt);
  if (late && !task.allowLate) throw new Error('Đã quá hạn nộp bài.');
  return { attempt: (latest?.attempt ?? 0) + 1, late };
}

export function checkAnswer(kind: string, answer: string, types: string[]) {
  switch (kind) {
    case 'text':
      if (!answer.trim()) throw new Error('Hãy nhập câu trả lời.');
      break;
    case 'file':
      if (!types.length) throw new Error('Hãy đính kèm tệp bài làm.');
      break;
    case 'photo':
      if (!types.length || types.some((type) => !type.startsWith('image/')))
        throw new Error('Bài viết cần ít nhất một ảnh và chỉ nhận tệp ảnh.');
      break;
    case 'audio':
      if (types.length !== 1 || !types[0].startsWith('audio/'))
        throw new Error('Bài nói cần một tệp âm thanh.');
      break;
    default:
      throw new Error('Hình thức trả lời không hợp lệ.');
  }
}

export function studentView<T extends { score: number | null; comment: string; published: boolean }>(
  submission: T,
) {
  return submission.published ? submission : { ...submission, score: null, comment: '' };
}

export function checkRevision(previous: number | null, score: number, reason: string) {
  if (previous !== null && previous !== score && !reason.trim())
    throw new Error('Hãy nhập lý do sửa điểm.');
}

export function gradeEntry(
  task: { id: string; courseId: string; title: string; category: string; dueAt: Date },
  userId: string,
  status: 'assigned' | 'pending' | 'graded' | 'published',
  dueAt: Date = task.dueAt,
  score: number | null = null,
  comment = '',
) {
  return {
    source: 'work' as const,
    sourceId: task.id,
    courseId: task.courseId,
    userId,
    title: task.title,
    category: task.category,
    status,
    score,
    comment,
    dueAt,
  };
}

type ReviewItem = { sourceId: string; courseId: string; title: string };
export function reviewQueue(entries: (ReviewItem & { status: string })[]) {
  const queue = new Map<string, ReviewItem & { pending: number; graded: number }>();
  for (const { status, sourceId, courseId, title } of entries) {
    if (status !== 'pending' && status !== 'graded') continue;
    const item = queue.get(sourceId) ?? { sourceId, courseId, title, pending: 0, graded: 0 };
    item[status]++;
    queue.set(sourceId, item);
  }
  return [...queue.values()];
}
