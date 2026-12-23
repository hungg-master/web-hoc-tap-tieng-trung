import { dateText, timeText } from '../lib';

export const types = {
  single: 'Một đáp án',
  multi: 'Nhiều đáp án',
  boolean: 'Đúng / Sai',
  fill: 'Điền từ',
  order: 'Sắp xếp từ',
  listen: 'Nghe và chọn',
  read: 'Đọc hiểu',
  translate: 'Dịch',
  essay: 'Tự luận',
};
export type Kind = keyof typeof types;
export type Prompt = {
  type: Kind;
  prompt: string;
  points: number;
  options: string[];
  passage: string;
  tones: boolean;
  audioId: string;
  imageId: string;
};
export type Question = Prompt & {
  correct: string[];
  explanation: string;
  hsk: string;
  skill: string;
  lesson: string;
  difficulty: string;
};
export type Answer = string | string[];
export type Bank = { id: string; content: Question };
export type Draft = { id?: string; title: string; questions: Question[] };
export const policies = { best: 'Điểm cao nhất', last: 'Lượt cuối', average: 'Trung bình các lượt' };
export const states = {
  assigned: 'Chưa nộp',
  pending: 'Chờ chấm',
  waiting: 'Chờ chốt điểm',
  graded: 'Đã chấm',
  published: 'Đã công bố',
  exempt: 'Miễn làm bài',
  missing: 'Chưa giao',
};
export type Status = keyof typeof states;
export type Assignment = {
  id: string;
  courseId: string;
  title: string;
  category: string;
  opensAt: string;
  closesAt: string;
  revealAt: string | null;
  duration: number;
  limit: number;
  policy: keyof typeof policies;
  assigned: number;
  submitted: number;
  pending: number;
  ready: number;
  active: string | null;
  status: Status;
  score: number | null;
  used: number;
  comment: string;
};
export type Library = { assignments: Assignment[]; drafts: Draft[]; bank: Bank[]; now: string };
export type Sitting = {
  id: string;
  title: string;
  number: number;
  revision: number;
  now: string;
  deadline: string;
  savedAt: string | null;
  answers: Answer[];
  questions: Prompt[];
};
export type Result = {
  number: number;
  score: number | null;
  comment: string;
  submittedAt: string;
  answers: Answer[];
  marks: (number | null)[];
};
export type Change = {
  before: Pick<Result, 'marks' | 'comment' | 'score'>;
  after: Pick<Result, 'marks' | 'comment' | 'score'>;
  createdAt: string;
  reason: string;
};
export type Attempt = Result & { id: string; state: string; changes: Change[] };
export type Student = {
  id: string;
  name: string;
  username: string;
  active: boolean;
  status: Status;
  score: number | null;
  attempts: Attempt[];
};
export type Detail = {
  roster: Student[];
  questions: Question[];
  stats: { count: number; questions: number[]; skills: { skill: string; rate: number }[] };
};
export type Review = { attempts: Result[]; questions: Question[] };

export const manual = (type: Kind) => type === 'essay' || type === 'translate';
export const choices = (type: Kind) => !manual(type) && type !== 'fill' && type !== 'order';
export const blank = (type: Kind = 'single'): Question => ({
  type,
  prompt: '',
  points: 1,
  options: type === 'boolean' ? ['Đúng', 'Sai'] : choices(type) ? ['', '', '', ''] : [],
  correct: [],
  explanation: '',
  passage: '',
  tones: true,
  audioId: '',
  imageId: '',
  hsk: '',
  skill: '',
  lesson: '',
  difficulty: '',
});
export const dateTime = (iso: string) => timeText(iso) + ' · ' + dateText(iso);
export const inputTime = (date = new Date()) => new Date(+date + 7 * 3600000).toISOString().slice(0, 16);
export const toISO = (value: string) => new Date(value + '+07:00').toISOString();
export const answerText = (x: Answer | undefined) => (Array.isArray(x) ? x.join(' ') : x);
export const format = (x: number | null) =>
  x === null ? '—' : x.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
export const entries = <T extends object>(obj: T) => Object.entries(obj) as [keyof T, string][];
export const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : 'Có lỗi khi xử lý yêu cầu.';
