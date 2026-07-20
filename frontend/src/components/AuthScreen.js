import { useState, useEffect, useRef } from 'react';
import './AuthScreen.css';
import { useLanguage } from '../i18n';

const GOOGLE_CLIENT_ID = process.env.REACT_APP_GOOGLE_CLIENT_ID;

function getPasswordChecks(password) {
  return {
    length: password.length >= 8,
    upper: /[A-Z]/.test(password),
    digit: /[0-9]/.test(password),
  };
}

function AuthScreen({ onLogin }) {
  const { t } = useLanguage();
  const [tab, setTab] = useState('login');
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [name, setName] = useState('');
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const googleBtnRef = useRef(null);

  const passChecks = getPasswordChecks(pass);
  const passValid = passChecks.length && passChecks.upper && passChecks.digit;

  async function handleGoogleCredential(response) {
    setError(''); setGoogleLoading(true);
    try {
      const res = await fetch('/api/auth/google', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential: response.credential }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || t('auth.error')); setGoogleLoading(false); return; }
      onLogin(data.user, !data.user.quiz_completed);
    } catch { setError(t('auth.connectionError')); }
    setGoogleLoading(false);
  }

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || !window.google?.accounts?.id || !googleBtnRef.current) return;
    window.google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: handleGoogleCredential });
    window.google.accounts.id.renderButton(googleBtnRef.current, {
      type: 'standard', theme: 'outline', size: 'large', shape: 'rectangular',
      width: 320, text: tab === 'register' ? 'signup_with' : 'signin_with',
    });
  }, [tab]);

  async function handle() {
    setError(''); setLoading(true);
    if (!email || !pass) { setError(t('auth.fillFields')); setLoading(false); return; }
    if (tab === 'register' && !passValid) { setError(t('auth.weakPassword')); setLoading(false); return; }
    try {
      const url = tab === 'register' ? '/api/register' : '/api/login';
      const body = tab === 'register' ? { email, password: pass, name, height, weight } : { email, password: pass };
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) { setError(data.error || t('auth.error')); setLoading(false); return; }
      onLogin(data.user, tab === 'register');
    } catch { setError(t('auth.connectionError')); }
    setLoading(false);
  }

  return (
    <div className="auth-screen">
      <div className="auth-visual">
        <div
          className="auth-visual-photo"
          style={{
            backgroundImage:
              `linear-gradient(180deg, rgba(36,28,21,0.08) 0%, rgba(28,20,14,0.42) 68%, rgba(20,14,9,0.88) 100%), url(${process.env.PUBLIC_URL}/assets/auth-hero.png)`,
          }}
        />
        <div className="auth-visual-scrim" />
        <div className="auth-visual-content">
          <span className="auth-visual-kicker">{t('auth.heroKicker')}</span>
          <h1 className="auth-visual-title">{t('auth.heroTitle')}</h1>
          <p className="auth-visual-sub">{t('auth.heroSub')}</p>
        </div>
        <div className="auth-visual-grain" />
      </div>

      <div className="auth-form-panel">
        <div className="auth-box">
          <div className="auth-logo">
            <img src="/assets/icon.png" alt="" className="auth-logo-icon" />
            <span>Kiinip<span className="auth-logo-accent">App</span></span>
          </div>
          <div className="auth-tagline">{t('auth.tagline')}</div>
          <div className="auth-tabs">
            <button className={`auth-tab ${tab === 'login' ? 'active' : ''}`} onClick={() => { setTab('login'); setError(''); }}>{t('auth.signIn')}</button>
            <button className={`auth-tab ${tab === 'register' ? 'active' : ''}`} onClick={() => { setTab('register'); setError(''); }}>{t('auth.register')}</button>
          </div>
          {GOOGLE_CLIENT_ID && (
            <>
              <div className="google-btn-wrap">
                <div ref={googleBtnRef} className={googleLoading ? 'is-loading' : ''} />
              </div>
              <div className="auth-divider"><span>{t('auth.or')}</span></div>
            </>
          )}
          {tab === 'register' && <div className="field"><label>{t('auth.name')}</label><input value={name} onChange={e => setName(e.target.value)} placeholder={t('auth.namePh')} /></div>}
          <div className="field"><label>{t('auth.email')}</label><input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" onKeyDown={e => e.key === 'Enter' && handle()} /></div>
          <div className="field"><label>{t('auth.password')}</label><input type="password" value={pass} onChange={e => setPass(e.target.value)} placeholder="••••••••" onKeyDown={e => e.key === 'Enter' && handle()} /></div>
          {tab === 'register' && pass.length > 0 && (
            <ul className="pass-rules">
              <li className={passChecks.length ? 'ok' : ''}>{t('auth.ruleLength')}</li>
              <li className={passChecks.upper ? 'ok' : ''}>{t('auth.ruleUpper')}</li>
              <li className={passChecks.digit ? 'ok' : ''}>{t('auth.ruleDigit')}</li>
            </ul>
          )}
          {tab === 'register' && (
            <div style={{ display: 'flex', gap: 12 }}>
              <div className="field" style={{ flex: 1 }}>
                <label>{t('auth.height')}</label>
                <input type="number" min="100" max="250" value={height} onChange={e => setHeight(e.target.value)} placeholder={t('auth.heightPh')} onKeyDown={e => e.key === 'Enter' && handle()} />
              </div>
              <div className="field" style={{ flex: 1 }}>
                <label>{t('auth.weight')}</label>
                <input type="number" min="20" max="300" value={weight} onChange={e => setWeight(e.target.value)} placeholder={t('auth.weightPh')} onKeyDown={e => e.key === 'Enter' && handle()} />
              </div>
            </div>
          )}
          {error && <div className="error-msg">{error}</div>}
          <button className="btn-primary" onClick={handle} disabled={loading}>{loading ? t('auth.loading') : tab === 'login' ? t('auth.signIn') : t('auth.createAccount')}</button>
        </div>
      </div>
    </div>
  );
}

export default AuthScreen;
