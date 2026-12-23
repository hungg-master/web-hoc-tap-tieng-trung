'use client';

import type { FeatureProps } from '../lib';
import { Attendance } from './Attendance';
import { Courses } from './Courses';
import { Schedule } from './Schedule';
import './classes.css';

export default function Classes(props: FeatureProps) {
  const Page = props.page === 'attendance' ? Attendance : props.page === 'schedule' ? Schedule : Courses;
  return (
    <div className="ckc stack">
      <Page key={props.courseId} {...props} />
    </div>
  );
}
