import type { FileInfo } from '../lib';

export const formats = {
  text: 'Trả lời bằng chữ',
  photo: 'Ảnh bài viết',
  audio: 'Bài nói',
  file: 'Nộp tệp',
};
export const statuses = {
  pending: 'Chờ chấm',
  graded: 'Chờ trả bài',
  redo: 'Cần làm lại',
  missing: 'Chưa nộp',
  published: 'Đã trả bài',
};
export type Status = keyof typeof statuses;
export type Student = { id: string; name: string; username: string; active: boolean };
export type Submission = {
  id: string;
  userId: string;
  attempt: number;
  submittedAt: string;
  answer: string;
  files: FileInfo[];
  late: boolean;
  score: number | null;
  comment: string;
  published: boolean;
  redoDueAt: string | null;
  redoNote: string;
  updatedAt: string;
  changes?: { id: string; oldScore: number; newScore: number; reason: string; createdAt: string }[];
};
export type Task = {
  id: string;
  courseId: string;
  userIds: string[];
  title: string;
  instructions: string;
  kind: keyof typeof formats;
  dueAt: string;
  allowLate: boolean;
  category: string;
  files: FileInfo[];
  submissions: Submission[];
};
export type WorkList = { assignments: Task[]; students: Student[] };

export function status(submission: Submission | undefined): Status {
  if (!submission) return 'missing';
  if (submission.redoDueAt) return 'redo';
  if (submission.published) return 'published';
  return submission.score === null ? 'pending' : 'graded';
}

export function roster(task: Task, students: Student[]) {
  return students
    .filter((student) => task.userIds.includes(student.id))
    .map((student) => {
      const attempts = task.submissions.filter((s) => s.userId === student.id);
      return { student, attempts, state: status(attempts[0]) };
    });
}
