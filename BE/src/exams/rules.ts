import { z } from 'zod';

export const questionSchema = z.object({
  type: z.enum(['single', 'multi', 'boolean', 'fill', 'order', 'listen', 'read', 'translate', 'essay']),
  prompt: z.string().trim().max(8000),
  points: z.number().positive().max(1000),
  options: z.array(z.string().trim().max(1000)).max(50).default([]),
  correct: z.array(z.string().trim().max(3000)).max(100).default([]),
  tones: z.boolean().default(true),
  explanation: z.string().trim().max(8000).default(''),
  passage: z.string().trim().max(16000).default(''),
  audioId: z.string().max(80).default(''),
  imageId: z.string().max(80).default(''),
  hsk: z.string().trim().max(50).default(''),
  lesson: z.string().trim().max(160).default(''),
  skill: z.string().trim().max(80).default(''),
  difficulty: z.string().trim().max(50).default(''),
});
export type Question = z.infer<typeof questionSchema>;
export type Answer = string | string[];
export const isManual = (q: Question) => q.type === 'translate' || q.type === 'essay';
const sortKey = (xs: string[]) => JSON.stringify(xs.slice().sort());

export function parseQuestions(values: unknown) {
  const questions = z.array(questionSchema).min(1).max(200).parse(values);
  questions.forEach((q, i) => {
    const invalid = (message: string) => {
      throw new Error('Câu ' + (i + 1) + ' · ' + message);
    };
    if (!q.prompt) invalid('Hãy nhập nội dung câu hỏi.');
    if (isManual(q)) return;
    if (!q.correct.length || q.correct.some((s) => !s)) invalid('Thiếu đáp án.');
    if (q.type === 'fill') return;
    if (q.options.length < 2 || q.options.some((s) => !s)) invalid('Cần ít nhất hai lựa chọn đầy đủ.');
    if (q.type === 'order') {
      if (q.correct.some((s) => sortKey(s.split(/\s+/u)) !== sortKey(q.options)))
        invalid('Mỗi đáp án phải dùng đủ các từ, cách nhau bằng dấu cách.');
      return;
    }
    if (q.type === 'listen' && !q.audioId) invalid('Thiếu âm thanh.');
    if (q.type === 'read' && !q.passage) invalid('Thiếu bài đọc.');
    if (q.type === 'boolean' && q.options.length !== 2) invalid('Cần hai phương án đúng và sai.');
    if (new Set(q.options).size !== q.options.length || new Set(q.correct).size !== q.correct.length)
      invalid('Các lựa chọn phải khác nhau.');
    if (q.correct.some((s) => !q.options.includes(s)) || (q.type !== 'multi' && q.correct.length !== 1))
      invalid('Vui lòng chọn đáp án đúng.');
  });
  return questions;
}
export function candidateQuestion(q: Question) {
  const { type, prompt, points, options, tones, passage, audioId, imageId } = q;
  return { type, prompt, points, options, tones, passage, audioId, imageId };
}
function normalized(s: string, tones: boolean) {
  const text = s.trim().toLowerCase().replace(/\s+/gu, ' ').normalize('NFD');
  // Tone marks and the diaeresis in ü carry different information.
  return tones ? text : text.replace(/[\u0300\u0301\u0304\u030c]/gu, '');
}
export function autoMark(q: Question, answer: Answer | undefined) {
  if (isManual(q)) return null;
  if (q.type === 'multi')
    return Array.isArray(answer) && sortKey(answer) === sortKey(q.correct) ? q.points : 0;
  if (q.type === 'order')
    return Array.isArray(answer) &&
      q.correct.some((s) => JSON.stringify(s.split(/\s+/u)) === JSON.stringify(answer))
      ? q.points
      : 0;
  if (typeof answer !== 'string') return 0;
  if (q.type === 'fill')
    return q.correct.some((s) => normalized(answer, q.tones) === normalized(s, q.tones)) ? q.points : 0;
  return q.correct[0] === answer ? q.points : 0;
}

const round = (x: number) => Math.round(x * 100) / 100;
export function scale(questions: Question[], marks: (number | null)[]) {
  if (marks.some((m) => m === null)) return null;
  return round(
    ((marks as number[]).reduce((a, b) => a + b, 0) * 10) / questions.reduce((a, b) => a + b.points, 0),
  );
}
/** A multi-attempt exam can still be open after all submitted work has been marked. */
export function gradeStatus(policy: string, scores: (number | null)[], final: number | null) {
  if (final !== null) return 'graded';
  const needsMarking = policy === 'last' ? scores.at(-1) === null : scores.includes(null);
  return needsMarking ? 'pending' : 'waiting';
}
export function finalScore(policy: string, scores: (number | null)[], limit: number, closed: boolean) {
  if (!scores.length || (!closed && scores.length < limit)) return null;
  if (policy === 'last') return scores.at(-1)!;
  if (scores.includes(null)) return null;
  const values = scores as number[];
  return policy === 'best'
    ? Math.max(...values)
    : round(values.reduce((a, b) => a + b, 0) / values.length);
}
export function deadline(start: Date, duration: number, close: Date) {
  return new Date(Math.min(+start + duration * 60000, +close));
}
export function nextAttempt(
  rule: { opensAt: Date; closesAt: Date; limit: number },
  attempts: { state: string; id: string; deadline: Date }[],
  now: Date,
) {
  if (now < rule.opensAt || now >= rule.closesAt) return null;
  const active = attempts.find((a) => a.state === 'active' && a.deadline > now);
  if (active) return active.id;
  return attempts.length < rule.limit ? attempts.length + 1 : null;
}
export function canReveal(published: boolean, revealAt: Date | null, latestClose: Date, now: Date) {
  return published && !!revealAt && now >= revealAt && now >= latestClose;
}
export function markedQuestions(
  questions: Question[],
  before: (number | null)[],
  marks: number[],
  reason: string,
) {
  if (questions.length !== marks.length || marks.some((m, i) => m < 0 || m > questions[i].points))
    throw new Error('Hãy chấm đủ từng câu trong giới hạn điểm.');
  if (marks.some((m, i) => before[i] !== null && before[i] !== m) && !reason.trim())
    throw new Error('Cần nêu lý do khi thay đổi điểm đã chấm.');
}
type Marked = { userId: string; score: number | null; marks: unknown };
export function gradeStats(questions: Question[], attempts: Marked[], policy: string) {
  const grouped = new Map<string, Marked[]>();
  for (const row of attempts) {
    const rows = grouped.get(row.userId) || [];
    rows.push(row);
    grouped.set(row.userId, rows);
  }
  const totals = questions.map(() => 0);
  let count = 0;
  for (const attempts of grouped.values()) {
    const rows = policy === 'last' ? attempts.slice(-1) : attempts;
    if (rows.some((r) => r.score === null)) continue;
    const selected = policy === 'best' ? rows.sort((a, b) => b.score! - a.score!).slice(0, 1) : rows;
    count++;
    questions.forEach((q, i) => {
      totals[i] +=
        selected.filter((r) => (r.marks as number[])[i] === q.points).length / selected.length;
    });
  }
  const rates = totals.map((x) => (count ? (100 * x) / count : 0));
  const tags = [...new Set(questions.map((q) => q.skill).filter(Boolean))];
  const skills = tags.map((skill) => {
    const values = rates.filter((_, i) => questions[i].skill === skill);
    return { skill, rate: round(values.reduce((x, y) => x + y, 0) / values.length) };
  });
  return { count, questions: rates.map(round), skills };
}
