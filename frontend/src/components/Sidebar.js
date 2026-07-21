import { useState, useEffect } from 'react';
import './Sidebar.css';
import { useLanguage } from '../i18n';
import { resolveAvatarBackground } from '../utils/avatarGradients';

const ICONS = {
  wardrobe: (
    <svg viewBox="0 0 20 20" fill="none"><path d="M10 2.5 6 5.5v1.2c-2.6.7-4.5 3-4.5 5.9v3.4c0 .5.4 1 1 1h15c.6 0 1-.5 1-1v-3.4c0-2.9-1.9-5.2-4.5-5.9V5.5L10 2.5Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round"/><path d="M10 8.5v8.5M6.7 6.2 10 8.5l3.3-2.3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/></svg>
  ),
  stylist: (
    <svg viewBox="0 0 20 20" fill="none"><path d="M10.5 2.5 12 6.8l4.3 1.5-4.3 1.5-1.5 4.3-1.5-4.3-4.3-1.5 4.3-1.5 1.5-4.3Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/><path d="M4.3 13.2 5 15l1.8.7L5 16.4l-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"/></svg>
  ),
  shopping: (
    <svg viewBox="0 0 20 20" fill="none"><path d="M5.5 6.5h9l.8 10a1 1 0 0 1-1 1.1H5.7a1 1 0 0 1-1-1.1l.8-10Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round"/><path d="M7.3 6V5a2.7 2.7 0 0 1 5.4 0v1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>
  ),
  history: (
    <svg viewBox="0 0 20 20" fill="none"><path d="M10 5.5v5l3.3 2M17 10a7 7 0 1 1-2.2-5.1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/><path d="M17 3.5V7h-3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/></svg>
  ),
  premium: (
    <svg viewBox="0 0 20 20" fill="none"><path d="M3 7.2 6.5 9l3.5-5.7L13.5 9 17 7.2l-1.4 8.3a1 1 0 0 1-1 .8H5.4a1 1 0 0 1-1-.8L3 7.2Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/></svg>
  ),
  support: (
    <svg viewBox="0 0 20 20" fill="none"><path d="M4 11v-1a6 6 0 0 1 12 0v1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/><rect x="2.7" y="11" width="3.4" height="4.4" rx="1" stroke="currentColor" strokeWidth="1.4"/><rect x="13.9" y="11" width="3.4" height="4.4" rx="1" stroke="currentColor" strokeWidth="1.4"/><path d="M15.5 15.4v.6a2 2 0 0 1-2 2h-2.3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>
  ),
  profile: (
    <svg viewBox="0 0 20 20" fill="none"><circle cx="10" cy="6.8" r="3.1" stroke="currentColor" strokeWidth="1.4"/><path d="M3.8 17c.6-3.4 3.3-5.3 6.2-5.3s5.6 1.9 6.2 5.3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>
  ),
};

function Sidebar({ page, setPage, user, onLogout, theme, setTheme }) {
  const { t, lang, setLang } = useLanguage();
  const [avatarBroken, setAvatarBroken] = useState(false);
  useEffect(() => { setAvatarBroken(false); }, [user?.avatar]);

  const NAV = [
    { id: 'wardrobe', label: t('sidebar.wardrobe') },
    { id: 'stylist',  label: t('sidebar.stylist') },
    { id: 'shopping', label: t('sidebar.shopping'), premiumOnly: true },
    { id: 'history',  label: t('sidebar.history') },
    { id: 'premium',  label: t('sidebar.premium') },
    { id: 'support',  label: t('sidebar.support') },
    { id: 'profile',  label: t('sidebar.profile') },
  ];

  return (
    <div className="sidebar">
      <div className="sidebar-logo">
        <div className="sidebar-logo-box"><img src="/assets/icon.png" alt="" className="sidebar-logo-icon" /></div>
        <div className="sidebar-logo-text-wrap">
          <span className="sidebar-logo-text">Kiinip<span className="sidebar-logo-accent">App</span></span>
          <span className="sidebar-logo-sub">APP</span>
        </div>
      </div>
      {NAV.map(n => (
        <div key={n.id} className={`nav-item ${page === n.id ? 'active' : ''}`} onClick={() => setPage(n.id)}>
          <span className="nav-icon">{ICONS[n.id]}</span>
          <span>{n.label}</span>
          {n.premiumOnly && !user?.premiumActive && !user?.shoppingTrialActive && <span className="nav-lock" aria-label="Premium">🔒</span>}
        </div>
      ))}

      <div className="lang-switch">
        <button onClick={() => setLang('en')} className={`lang-btn ${lang === 'en' ? 'active' : ''}`}>EN</button>
        <button onClick={() => setLang('ru')} className={`lang-btn ${lang === 'ru' ? 'active' : ''}`}>RU</button>
      </div>
      <button className="theme-toggle" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
        <span>{theme === 'dark' ? '☀️' : '🌙'}</span>
        <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
      </button>

      <div className="sidebar-footer">
        {user?.premiumActive && <div className="premium-badge">{t('sidebar.premiumBadge')}</div>}
        <div className="user-mini">
          {user?.avatar && !avatarBroken
            ? <img src={user.avatar} alt="" className="user-mini-avatar" referrerPolicy="no-referrer" onError={() => setAvatarBroken(true)} />
            : <div className="user-mini-avatar user-mini-avatar-placeholder" style={{ background: resolveAvatarBackground(user?.bg_color, user?.email || user?.name) }}>{(user?.name || user?.email || 'U')[0].toUpperCase()}</div>}
          <div className="user-email">{user?.email}</div>
        </div>
        <button className="btn-logout" onClick={onLogout}>{t('sidebar.logout')}</button>
      </div>
    </div>
  );
}

export default Sidebar;
