'use client';

import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { FeatureProps } from '../lib';
import { Homework } from './homework';
import { Materials } from './materials';
import { Empty, message } from './ui';
import './work.css';

export default function Work(props: FeatureProps) {
  const { user, courses, page, courseId, go, reload, toast } = props;
  const [version, setVersion] = useState(0);
  const queue = page === 'grade-work' && user.role === 'teacher';
  const current = courses.some((course) => course.id === courseId)
    ? courseId
    : queue
      ? ''
      : (courses[0]?.id ?? '');
  const materials = page === 'materials' || page === 'upload';
  function refresh() {
    setVersion((value) => value + 1);
    void reload().catch((err) => toast(message(err)));
  }
  const ctx = { ...props, courseId: current, refresh };
  if (!courses.length)
    return (
      <div className="wk-root panel">
        <Empty>
          <p>
            {user.role === 'teacher'
              ? 'Hãy tạo lớp để bắt đầu đăng tài liệu và giao bài.'
              : 'Bạn chưa có lớp đang học.'}
          </p>
          <button className="primary" type="button" onClick={() => go('classes')}>
            {user.role === 'teacher' ? 'Quản lý lớp' : 'Tham gia lớp'}
          </button>
        </Empty>
      </div>
    );
  return (
    <section className="wk-root stack" key={page + '-' + current}>
      {page !== 'upload' && (
        <div className="row between">
          <label className="wk-course">
            Lớp học
            <select value={current} onChange={(event) => go(page, event.target.value)}>
              {queue && <option value="">Tất cả lớp</option>}
              {courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={refresh}
            title="Làm mới"
            aria-label="Làm mới"
            className="wk-icon"
          >
            <RefreshCw size={16} />
          </button>
        </div>
      )}
      {materials ? <Materials ctx={ctx} version={version} /> : <Homework ctx={ctx} version={version} />}
    </section>
  );
}
