import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../AppContext.jsx';
import { LANGUAGES } from '../i18n.js';
import { Icon } from '../icons.jsx';
import { Banner } from '../components/ui.jsx';

function AuthShell({ title, sub, children, footer }) {
  const { t } = useApp();
  return (
    <div className="auth-page">
      <div className="auth-orb" />
      <div className="auth-card card">
        <span className="auth-mark"><Icon name="shield" size={24} /></span>
        <h1>{title}</h1>
        {sub ? <p className="auth-sub">{sub}</p> : null}
        {children}
        {footer ? <div className="auth-footer">{footer}</div> : null}
      </div>
    </div>
  );
}

export function LoginPage() {
  const { t, user, setUser, notify } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [form, setForm] = useState({ email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const next = params.get('next') || '/';

  useEffect(() => { if (user) navigate(next, { replace: true }); }, [user]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const data = await api('/auth/login', { method: 'POST', body: form });
      setUser(data.user);
      notify(t('general_yes'));
      navigate(next, { replace: true });
    } catch (err) {
      setError(err.message || t('general_error_generic'));
    } finally { setBusy(false); }
  }

  return (
    <AuthShell
      title={t('auth_loginTitle')}
      sub={t('auth_loginSub')}
      footer={<>{t('auth_noAccount')} <Link to="/register">{t('signup')}</Link></>}
    >
      {error ? <div className="form-error"><Icon name="info" size={16} /> {error}</div> : null}
      <form className="stack" onSubmit={submit}>
        <label className="field">
          <span>{t('auth_email')}</span>
          <input className="input" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@example.com" />
        </label>
        <label className="field">
          <span>{t('auth_password')}</span>
          <input className="input" type="password" autoComplete="current-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="••••••••" />
        </label>
        <div className="row between">
          <Link to="/forgot" className="link-more">{t('auth_forgot')}</Link>
          <Link to="/verify" className="link-more">{t('auth_verifyNow')}</Link>
        </div>
        <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy ? t('general_loading') : t('auth_loginBtn')}</button>
      </form>
    </AuthShell>
  );
}

export function RegisterPage() {
  const { t, user, setUser, language, notify } = useApp();
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: '', fullName: '', email: '', password: '', confirmPassword: '', preferredLanguage: language });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [devToken, setDevToken] = useState('');

  useEffect(() => { if (user && user.emailVerified) navigate('/', { replace: true }); }, [user, navigate]);

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (form.password.length < 8) { setError('Password must be at least 8 characters.'); return; }
    if (form.password !== form.confirmPassword) { setError(t('sell_errorRequired')); return; }
    setBusy(true);
    try {
      const data = await api('/auth/register', {
        method: 'POST',
        body: { username: form.username, fullName: form.fullName, email: form.email, password: form.password, preferredLanguage: form.preferredLanguage }
      });
      if (data.user) setUser(data.user);
      notify(t('auth_registerTitle'));
      const verifyUrl = data.verification && data.verification.url;
      if (verifyUrl) {
        try {
          const token = new URL(verifyUrl, window.location.origin).searchParams.get('token');
          if (token) setDevToken(token);
        } catch (err) { /* ignore malformed link */ }
      }
      const token = (() => {
        if (!verifyUrl) return '';
        try { return new URL(verifyUrl, window.location.origin).searchParams.get('token') || ''; } catch (err) { return ''; }
      })();
      navigate(token ? `/verify?token=${encodeURIComponent(token)}` : '/verify', { replace: true });
    } catch (err) {
      setError(err.message || t('general_error_generic'));
    } finally { setBusy(false); }
  }

  return (
    <AuthShell
      title={t('auth_registerTitle')}
      sub={t('auth_registerSub')}
      footer={<>{t('auth_haveAccount')} <Link to="/login">{t('login')}</Link></>}
    >
      {error ? <div className="form-error"><Icon name="info" size={16} /> {error}</div> : null}
      <form className="stack" onSubmit={submit}>
        <div className="field-row">
          <label className="field">
            <span>{t('auth_username')}</span>
            <input className="input" required minLength="3" maxLength="30" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} placeholder="swapstar" />
          </label>
          <label className="field">
            <span>{t('auth_fullName')}</span>
            <input className="input" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Alex Morgan" />
          </label>
        </div>
        <label className="field">
          <span>{t('auth_email')}</span>
          <input className="input" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@example.com" />
        </label>
        <div className="field-row">
          <label className="field">
            <span>{t('auth_password')}</span>
            <input className="input" type="password" autoComplete="new-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Min. 8 characters" />
          </label>
          <label className="field">
            <span>{t('auth_confirmPassword')}</span>
            <input className="input" type="password" autoComplete="new-password" required value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} />
          </label>
        </div>
        <label className="field">
          <span>{t('language')}</span>
          <select className="input" value={form.preferredLanguage} onChange={(e) => setForm({ ...form, preferredLanguage: e.target.value })}>
            {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.native}</option>)}
          </select>
        </label>
        <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy ? t('general_loading') : t('auth_registerBtn')}</button>
      </form>
      {devToken ? <p className="muted small">{t('auth_devLinkNote')}</p> : null}
    </AuthShell>
  );
}

export function VerifyPage() {
  const { t, user, setUser, notify, config } = useApp();
  const [params] = useSearchParams();
  const token = params.get('token');
  const [state, setState] = useState(token ? 'working' : 'idle');
  const [message, setMessage] = useState('');
  const [devLink, setDevLink] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) return;
    let active = true;
    setState('working');
    api('/auth/verify-email', { method: 'POST', body: { token } })
      .then((data) => {
        if (!active) return;
        setState('done');
        if (data.user) setUser(data.user);
        notify(t('auth_verifySuccess'));
      })
      .catch((err) => { if (active) { setState('error'); setMessage(err.message || t('auth_verifyInvalid')); } });
    return () => { active = false; };
  }, [token]);

  async function resend() {
    if (!user) return;
    setBusy(true);
    try {
      const data = await api('/auth/resend-verification', { method: 'POST' });
      notify(t('auth_verifySent'));
      const verifyUrl = data.verification && data.verification.url;
      if (verifyUrl) {
        try {
          const token = new URL(verifyUrl, window.location.origin).searchParams.get('token');
          setDevLink(token ? `/verify?token=${encodeURIComponent(token)}` : verifyUrl);
        } catch (err) { setDevLink(verifyUrl); }
      }
    } catch (err) { setMessage(err.message || t('general_error_generic')); } finally { setBusy(false); }
  }

  if (!user && !token) {
    return <AuthShell title={t('auth_verifyTitle')} footer={<Link to="/login">{t('login')}</Link>}><p className="muted">{t('auth_mustLogin')}</p></AuthShell>;
  }

  return (
    <AuthShell
      title={t('auth_verifyTitle')}
      sub={user ? user.email : ''}
      footer={<Link to="/">{t('browse')}</Link>}
    >
      {state === 'working' ? <p className="muted">{t('general_loading')}</p> : null}
      {state === 'done' || (user && user.emailVerified) ? (
        <Banner tone="success" icon="check" title={t('auth_verifySuccess')}>
          {t('general_verifiedSeller')}
        </Banner>
      ) : (
        <>
          <Banner tone={state === 'error' ? 'danger' : 'info'} icon="shield" title={state === 'error' ? t('auth_verifyInvalid') : t('auth_verifyTitle')}>
            {message || t('auth_verifySent')}
          </Banner>
          {user ? (
            <button type="button" className="btn btn-primary btn-block" onClick={resend} disabled={busy}>
              <Icon name="message" size={16} /> {busy ? t('general_loading') : t('auth_resend')}
            </button>
          ) : null}
          {devLink ? (
            <p className="dev-note">{t('auth_verifyDevNotice')} <Link to={devLink}>{t('auth_verifyNow')}</Link></p>
          ) : null}
          {config && config.emailMode === 'dev' ? <p className="muted small">{t('auth_verifyDevNotice')}</p> : null}
        </>
      )}
    </AuthShell>
  );
}

export function ForgotPage() {
  const { t } = useApp();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [devUrl, setDevUrl] = useState('');
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const data = await api('/auth/forgot-password', { method: 'POST', body: { email } });
      setDone(true);
      if (data.resetUrl) setDevUrl(data.resetUrl);
      else if (data.resetToken) setDevUrl(`/reset?token=${encodeURIComponent(data.resetToken)}`);
    } catch (err) { setError(err.message || t('general_error_generic')); } finally { setBusy(false); }
  }

  return (
    <AuthShell title={t('auth_forgotTitle')} sub={t('auth_forgotSub')} footer={<Link to="/login">{t('login')}</Link>}>
      {error ? <div className="form-error">{error}</div> : null}
      {done ? (
        <Banner tone="success" icon="check" title={t('auth_forgotTitle')}>
          {t('auth_resetDevNotice')}
          {devUrl ? <div><Link to={devUrl} className="btn btn-primary btn-sm">{t('auth_resetTitle')}</Link></div> : null}
        </Banner>
      ) : (
        <form className="stack" onSubmit={submit}>
          <label className="field">
            <span>{t('auth_email')}</span>
            <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
          </label>
          <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy ? t('general_loading') : t('auth_sendReset')}</button>
        </form>
      )}
    </AuthShell>
  );
}

export function ResetPage() {
  const { t, notify } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (password.length < 8) { setError('Password must be at least 8 characters.'); return; }
    if (password !== confirm) { setError(t('sell_errorRequired')); return; }
    setBusy(true);
    try {
      await api('/auth/reset-password', { method: 'POST', body: { token, password } });
      setDone(true);
      notify(t('auth_resetSuccess'));
      window.setTimeout(() => navigate('/login', { replace: true }), 900);
    } catch (err) { setError(err.message || t('general_error_generic')); } finally { setBusy(false); }
  }

  return (
    <AuthShell title={t('auth_resetTitle')} footer={<Link to="/login">{t('login')}</Link>}>
      {error ? <div className="form-error">{error}</div> : null}
      {done ? (
        <Banner tone="success" icon="check" title={t('auth_resetSuccess')}>{t('auth_resetSuccess')}</Banner>
      ) : (
        <form className="stack" onSubmit={submit}>
          {!token ? <div className="form-error">{t('auth_verifyInvalid')}</div> : null}
          <label className="field">
            <span>{t('auth_newPassword')}</span>
            <input className="input" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} minLength="8" />
          </label>
          <label className="field">
            <span>{t('auth_confirmPassword')}</span>
            <input className="input" type="password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} minLength="8" />
          </label>
          <button className="btn btn-primary btn-block btn-lg" disabled={busy || !token}>{busy ? t('general_loading') : t('auth_resetBtn')}</button>
        </form>
      )}
    </AuthShell>
  );
}
