import { useState } from 'react';
import { ImagePlus, Music2, Plus, X, Undo2 } from 'lucide-react';
import { fileUrl, upload } from '../lib';
import {
  Answer,
  Question,
  Prompt,
  types,
  entries,
  Kind,
  choices,
  manual,
  blank,
  errorMessage,
  format,
  answerText,
} from './model';

type EditorProps = {
  q: Question;
  previous?: Question;
  change: (next: Question) => void;
  toast: (message: string) => void;
};
export function QuestionEditor({ q, previous, change, toast }: EditorProps) {
  const [busy, setBusy] = useState(false);
  const update = (patch: Partial<Question>) => change({ ...q, ...patch });
  const multi = q.type === 'multi';
  function select(value: string) {
    update({
      correct: multi
        ? q.correct.includes(value)
          ? q.correct.filter((x) => x !== value)
          : [...q.correct, value]
        : [value],
    });
  }
  function replace(i: number, value?: string) {
    const options = q.options.slice();
    if (value === undefined) options.splice(i, 1);
    else options[i] = value;
    const correct = q.correct
      .map((x) => (x === q.options[i] ? value : x))
      .filter((x): x is string => !!x);
    update({ options, correct });
  }
  async function attach(field: 'audioId' | 'imageId', file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const result = await upload(file);
      update({ [field]: result.id });
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset disabled={busy} className="ex-fields stack">
      <div className="row">
        <label className="field ex-grow">
          Dạng câu hỏi
          <select
            value={q.type}
            onChange={(e) => {
              const type = e.target.value as Kind;
              const next = blank(type);
              change({ ...q, type, options: next.options, correct: [], tones: true });
            }}
          >
            {entries(types).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Điểm
          <input
            type="number"
            min="0.01"
            max={1000}
            step="0.01"
            value={q.points || ''}
            onChange={(e) => update({ points: Number(e.target.value) })}
          />
        </label>
      </div>
      <label className="field">
        Nội dung câu hỏi
        <textarea
          rows={2}
          lang="zh"
          placeholder="Nhập chữ Hán, Pinyin hoặc nghĩa tiếng Việt…"
          value={q.prompt}
          onChange={(e) => update({ prompt: e.target.value })}
        />
      </label>
      <div className="row">
        {(['imageId', 'audioId'] as const).map((k) => (
          <span key={k} className="row">
            <label className="ex-file outline">
              {k === 'audioId' ? <Music2 size={16} /> : <ImagePlus size={16} />}
              {k === 'audioId' ? 'Âm thanh' : 'Hình ảnh'}
              <input
                type="file"
                accept={k === 'imageId' ? 'image/png,image/jpeg,image/webp' : 'audio/mpeg,audio/mp3'}
                disabled={busy}
                onChange={(e) => {
                  void attach(k, e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
            {q[k] && (
              <button className="ex-link" onClick={() => update({ [k]: '' })}>
                <X size={15} /> Gỡ
              </button>
            )}
          </span>
        ))}
        {busy && <small>Đang tải tệp…</small>}
        {previous && (previous.passage || previous.audioId || previous.imageId) && (
          <button
            className="ex-link"
            onClick={() =>
              update({ passage: previous.passage, audioId: previous.audioId, imageId: previous.imageId })
            }
          >
            Dùng chung học liệu câu trước
          </button>
        )}
      </div>
      <Media q={q} />
      <details open={q.type === 'read' || !!q.passage} className="ex-details">
        <summary>Đoạn văn dùng chung</summary>
        <textarea
          rows={4}
          value={q.passage}
          placeholder="Nhập bài đọc…"
          onChange={(e) => update({ passage: e.target.value })}
        />
      </details>
      {choices(q.type) ? (
        <div className="ex-options">
          <strong>Đánh dấu {multi ? 'các ' : ''}đáp án đúng</strong>
          {q.options.map((value, i) => (
            <div className="ex-option" key={i}>
              <input
                aria-label={'Đáp án đúng ' + (i + 1)}
                type={multi ? 'checkbox' : 'radio'}
                disabled={!value.trim()}
                checked={!!value && q.correct.includes(value)}
                onChange={() => select(value)}
              />
              <input
                aria-label={'Lựa chọn ' + (i + 1)}
                value={value}
                readOnly={q.type === 'boolean'}
                placeholder={'Lựa chọn ' + (i + 1)}
                onChange={(e) => replace(i, e.target.value)}
              />
              {q.options.length > 2 && (
                <button className="ex-link" aria-label="Xóa lựa chọn" onClick={() => replace(i)}>
                  <X size={16} />
                </button>
              )}
            </div>
          ))}
          {q.type !== 'boolean' && (
            <button className="ex-link" onClick={() => update({ options: [...q.options, ''] })}>
              <Plus size={15} /> Thêm lựa chọn
            </button>
          )}
        </div>
      ) : (
        <>
          {q.type === 'order' && (
            <label className="field">
              Các từ hiển thị theo thứ tự đã trộn, mỗi từ một dòng
              <textarea
                rows={4}
                value={q.options.join('\n')}
                onChange={(e) => update({ options: e.target.value.split('\n') })}
                placeholder={'去\n我\n今天'}
              />
            </label>
          )}
          <label className="field">
            {manual(q.type)
              ? 'Gợi ý đáp án (không bắt buộc)'
              : q.type === 'order'
                ? 'Các thứ tự đúng, mỗi dòng một cách, cách từ bằng dấu cách'
                : 'Đáp án tương đương, mỗi dòng một cách viết'}
            <textarea
              rows={3}
              value={q.correct.join('\n')}
              placeholder={
                q.type === 'order' ? '我 今天 去\n今天 我 去' : q.type === 'fill' ? 'nǐ hǎo\nnǐhǎo' : ''
              }
              onChange={(e) => update({ correct: e.target.value ? e.target.value.split('\n') : [] })}
            />
          </label>
          {q.type === 'fill' && (
            <label className="row">
              <input
                type="checkbox"
                checked={q.tones}
                onChange={(e) => update({ tones: e.target.checked })}
              />
              Yêu cầu đúng thanh điệu
            </label>
          )}
        </>
      )}
      <details className="ex-details">
        <summary>Phân loại và lời giải</summary>
        <div className="grid2">
          {(
            [
              ['hsk', 'Trình độ', 'HSK 1'],
              ['lesson', 'Bài học', 'Bài 1'],
              ['skill', 'Kỹ năng', 'Đọc'],
              ['difficulty', 'Độ khó', 'Trung bình'],
            ] as const
          ).map(([key, label, hint]) => (
            <label className="field" key={key}>
              {label}
              <input
                value={q[key]}
                placeholder={hint}
                onChange={(e) => update({ [key]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <label className="field">
          Lời giải
          <textarea
            rows={3}
            value={q.explanation}
            onChange={(e) => update({ explanation: e.target.value })}
          />
        </label>
      </details>
    </fieldset>
  );
}

function Media({ q }: { q: Prompt }) {
  return (
    <>
      {q.imageId && <img className="ex-image" src={fileUrl(q.imageId)} alt="Minh họa câu hỏi" />}
      {q.audioId && <audio controls preload="none" src={fileUrl(q.audioId)} />}
    </>
  );
}
export function QuestionView({
  q,
  index,
  answer,
  change,
  solution,
}: {
  q: Prompt;
  index: number;
  answer?: Answer;
  change?: (a: Answer) => void;
  solution?: Question;
}) {
  const answers = Array.isArray(answer) ? answer : [];
  const multi = q.type === 'multi';
  const toggle = (option: string) =>
    change?.(
      multi
        ? answers.includes(option)
          ? answers.filter((x) => x !== option)
          : [...answers, option]
        : option,
    );
  return (
    <div className="ex-question stack">
      <div className="row between">
        <strong>
          Câu {index + 1} · {types[q.type]}
        </strong>
        <span className="badge">{format(q.points)} điểm</span>
      </div>
      {q.passage && <div className="ex-passage">{q.passage}</div>}
      <Media q={q} />
      <div className="ex-prompt">{q.prompt}</div>
      {change ? (
        choices(q.type) ? (
          <div className="ex-options">
            {q.options.map((value, i) => {
              const checked = multi ? answers.includes(value) : answer === value;
              return (
                <label key={i} className={'ex-choice' + (checked ? ' chosen' : '')}>
                  <input
                    type={multi ? 'checkbox' : 'radio'}
                    name={'q' + index}
                    checked={checked}
                    onChange={() => toggle(value)}
                  />
                  <span>{value}</span>
                </label>
              );
            })}
          </div>
        ) : q.type === 'order' ? (
          <>
            <div className="row">
              {q.options.map((word, i) => (
                <button
                  key={i}
                  className="outline"
                  disabled={
                    answers.filter((x) => x === word).length >
                    q.options.slice(0, i).filter((x) => x === word).length
                  }
                  onClick={() => change([...answers, word])}
                >
                  {word}
                </button>
              ))}
            </div>
            <div className="ex-passage row between">
              <span>{answers.join(' ') || 'Chọn từng từ để ghép câu'}</span>
              <button
                className="ex-link"
                disabled={!answers.length}
                onClick={() => change(answers.slice(0, -1))}
              >
                <Undo2 size={15} /> Bỏ từ cuối
              </button>
            </div>
          </>
        ) : (
          <label className="field">
            {q.type === 'fill' && q.tones ? 'Nhập đáp án có dấu thanh' : 'Câu trả lời'}
            <textarea
              rows={q.type === 'fill' ? 2 : 5}
              value={typeof answer === 'string' ? answer : ''}
              maxLength={20000}
              onChange={(e) => change(e.target.value)}
            />
          </label>
        )
      ) : (
        <div className="ex-response">
          <small>Bài làm</small>
          <div>{answerText(answer) || 'Chưa trả lời'}</div>
        </div>
      )}
      {solution && (
        <div className="ex-solution">
          <strong>{manual(q.type) ? 'Gợi ý' : 'Đáp án'} · </strong>
          {solution.correct.join(q.type === 'multi' ? ' · ' : ' / ') || 'Giáo viên chấm trực tiếp'}
          {solution.explanation && <div>{solution.explanation}</div>}
        </div>
      )}
    </div>
  );
}
