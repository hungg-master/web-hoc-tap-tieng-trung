'use client';
import { FormEvent, useState } from 'react';
import { ArrowRight, BookOpen, Eye, EyeOff, GraduationCap } from 'lucide-react';
import { api, User } from './lib';
export type Options = { registration: boolean; demo: boolean; email: boolean };
const titles = {
  login: 'Đăng nhập',
  register: 'Tạo tài khoản học sinh',
  forgot: 'Quên mật khẩu',
  redeem: 'Kích hoạt tài khoản',
  verify: 'Xác nhận email',
  reset: 'Đặt lại mật khẩu',
};
export function Brand() {
  return (
    <div className="brand">
      <span>春</span>ChunKai
    </div>
  );
}
export function Login({ options, login }: { options: Options; login: (u: User) => void }) {
  const [mode, setMode] = useState<keyof typeof titles>('login'),
    [busy, busySet] = useState(false),
    [show, setShow] = useState(false);
  const [message, info] = useState(''),
    [error, fail] = useState(''),
    [username, setName] = useState(''),
    [code, temp] = useState('');
  function change(k: typeof mode) {
    info('');
    fail('');
    setMode(k);
    setShow(false);
    temp('');
  }
  async function run(e?: FormEvent<HTMLFormElement>, role?: string) {
    e?.preventDefault();
    if (busy) return;
    busySet(true);
    fail('');
    info('');
    const data = e ? Object.fromEntries(new FormData(e.currentTarget)) : { role };
    try {
      const path = role ? 'demo' : mode === 'reset' || mode === 'verify' ? 'redeem' : mode;
      const result = await api('/auth/' + path, 'POST', data);
      if (path === 'login' || path === 'demo') return login(result);
      if (path === 'redeem') {
        change('login');
        setName(result.username);
        info('Đã xác nhận. Bạn có thể đăng nhập bằng ' + result.username + '.');
        return;
      }
      change(path === 'register' ? 'verify' : 'reset');
      temp(result.devCode || '');
      info(
        result.devCode
          ? 'Bản thử cục bộ đã điền mã thay cho email.'
          : 'Kiểm tra email để lấy mã. Nếu bạn chưa có email, hãy xin mã từ giáo viên.',
      );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      busySet(false);
    }
  }
  return (
    <main className="authpage">
      <section className="scene">
        <Brand />
        <div>
          <div className="hero-seal">学而时习之</div>
          <h1>
            Học tiếng Trung
            <br />
            cùng ChunKai
          </h1>
          <p>Lớp học, tài liệu và bài kiểm tra của bạn ở cùng một nơi.</p>
        </div>
      </section>
      <section className="authbox">
        <div className="authin stack">
          <Brand />
          <div>
            <span className="kicker">欢迎 · CHUN KAI</span>
            <h1>{titles[mode]}</h1>
          </div>
          {message && (
            <p role="status" className="info">
              {message}
            </p>
          )}
          <form className="stack" key={mode + code} onSubmit={(e) => run(e)}>
            {mode === 'register' && (
              <label className="field">
                Họ và tên
                <input name="name" required autoComplete="name" />
              </label>
            )}
            {mode === 'login' ? (
              <label className="field">
                Tên đăng nhập hoặc email
                <input
                  name="login"
                  required
                  defaultValue={username}
                  placeholder="Nhập tài khoản"
                  autoComplete="username"
                />
              </label>
            ) : mode === 'register' || mode === 'forgot' ? (
              <label className="field">
                Email
                <input name="email" type="email" autoComplete="email" required />
              </label>
            ) : (
              <label className="field">
                Mã dùng một lần
                <input name="code" defaultValue={code} autoComplete="one-time-code" required />
              </label>
            )}
            {mode !== 'forgot' && mode !== 'verify' && (
              <label className="field">
                {mode === 'login' ? 'Mật khẩu' : 'Mật khẩu mới'}
                <div className="pass">
                  <input
                    name="password"
                    type={show ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    required
                    minLength={8}
                    placeholder="Ít nhất 8 ký tự"
                  />
                  <button
                    aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    type="button"
                    onClick={() => setShow(!show)}
                  >
                    {show ? <EyeOff /> : <Eye />}
                  </button>
                </div>
              </label>
            )}
            {mode === 'login' && (
              <div className="row between">
                <button type="button" className="link" onClick={() => change('redeem')}>
                  Tôi có mã kích hoạt
                </button>
                {(options.email || options.demo) && (
                  <button type="button" className="link" onClick={() => change('forgot')}>
                    Quên mật khẩu?
                  </button>
                )}
              </div>
            )}
            {error && (
              <div className="error" role="alert">
                {error}
              </div>
            )}
            <button disabled={busy} className="primary">
              {busy ? 'Đang xử lý…' : mode === 'forgot' ? 'Gửi mã qua email' : titles[mode]}{' '}
              <ArrowRight size={17} />
            </button>
          </form>
          {mode !== 'login' ? (
            <button className="link" onClick={() => change('login')}>
              Trở về đăng nhập
            </button>
          ) : (
            <>
              {options.registration && (options.email || options.demo) ? (
                <button className="link" onClick={() => change('register')}>
                  Đăng ký tài khoản học sinh
                </button>
              ) : (
                <p className="muted">Liên hệ giáo viên để được cấp tài khoản.</p>
              )}
              {options.demo && (
                <div className="demo-auth stack">
                  <span className="muted">Dùng thử trên máy này</span>
                  <div className="grid2">
                    <button
                      disabled={busy}
                      className="outline"
                      onClick={() => run(undefined, 'teacher')}
                    >
                      <BookOpen size={17} /> Giáo viên
                    </button>
                    <button
                      disabled={busy}
                      className="outline"
                      onClick={() => run(undefined, 'student')}
                    >
                      <GraduationCap size={19} /> Học sinh
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </main>
  );
}
