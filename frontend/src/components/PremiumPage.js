import './PremiumPage.css';
import { useState } from 'react';
import { useLanguage } from '../i18n';

const MISSION_META = [
  { id:1, reward:50, goal:1, key:'outfit' },
  { id:2, reward:100, goal:5, key:'wardrobe' },
  { id:3, reward:200, goal:5, key:'outfit' },
  { id:4, reward:500, goal:10, key:'outfit' },
];

function PremiumPage({ user, setUser, wardrobe, history, showToast }) {
  const { t } = useLanguage();
  const [cancelling, setCancelling] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const isPremium = user?.premium || false;
  const bonus = user?.bonus || 0;
  const claimed = user?.claimed || [];
  const missionsText = t('premium.missionsList');
  const MISSIONS = MISSION_META.map((m, i) => ({ ...m, title: missionsText[i].title, desc: missionsText[i].desc }));

  async function upgrade() {
    try {
      const res = await fetch(`/api/premium/${user.id}`, { method:'POST' });
      const data = await res.json();
      setUser(p => ({ ...p, ...data.user }));
      setConfirmCancel(false);
      showToast(t('premium.welcomePremium'));
    } catch { showToast(t('premium.error')); }
  }

  async function cancelSubscription() {
    setCancelling(true);
    try {
      const res = await fetch(`/api/premium/${user.id}/cancel`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setUser(p => ({ ...p, ...data.user }));
      showToast(t('premium.cancelled'));
    } catch {
      showToast(t('premium.cancelError'));
    } finally {
      setCancelling(false);
    }
  }

  async function claimMission(m) {
    const progress = m.key === 'outfit' ? history.length : wardrobe.length;
    if (progress < m.goal) return showToast(t('premium.completeFirst'));
    if (claimed.includes(m.id)) return showToast(t('premium.alreadyClaimed'));
    try {
      const res = await fetch(`/api/claim/${user.id}`, {
        method:'POST', headers:{ 'Content-Type':'application/json' },
        body: JSON.stringify({ missionId: m.id, reward: m.reward })
      });
      const data = await res.json();
      setUser(p => ({ ...p, bonus: data.bonus, claimed: data.claimed }));
      showToast(t('premium.bonusToast')(m.reward));
    } catch { showToast(t('premium.error')); }
  }

  return (
    <>
      <div className="page-title">{t('premium.title')}</div>
      <div className="page-subtitle">{t('premium.subtitle')}</div>

      <div className="stats-row" style={{ gridTemplateColumns:'repeat(2,1fr)' }}>
        <div className="stat-card"><div className="stat-icon-box">💎</div><div className="stat-label">{t('premium.bonusPoints')}</div><div className="stat-value">{bonus}</div></div>
        <div className="stat-card"><div className="stat-icon-box">✦</div><div className="stat-label">{t('premium.status')}</div><div className="stat-value" style={{ fontSize:16, color:isPremium?'var(--premium)':'var(--muted)' }}>{isPremium?t('premium.premiumStatus'):t('premium.freeStatus')}</div></div>
      </div>

      {!isPremium ? (
        <div className="premium-card">
          <div className="premium-title">{t('premium.upgradeTitle')}</div>
          <div className="premium-desc">{t('premium.upgradeDesc')}</div>
          <div className="premium-price">{t('premium.price')}</div>
          <div style={{ display:'flex', gap:10, flexWrap:'wrap', marginBottom:20 }}>
            {t('premium.features').map(f => (
              <div key={f} style={{ background:'rgba(155,109,255,0.08)', border:'1px solid rgba(155,109,255,0.3)', borderRadius:2, padding:'5px 10px', fontSize:12, color:'var(--premium)' }}>✓ {f}</div>
            ))}
          </div>
          <button className="btn-premium" onClick={upgrade}>{t('premium.upgradeBtn')}</button>
        </div>
      ) : (
        <div className="premium-card" style={{ marginBottom:28 }}>
          <div className="premium-title">{t('premium.havePremiumTitle')}</div>
          <div className="premium-desc">{t('premium.havePremiumDesc')}</div>
          {confirmCancel ? (
            <div className="cancel-confirm">
              <span>{t('premium.cancelConfirm')}</span>
              <button className="btn-cancel-premium" onClick={cancelSubscription} disabled={cancelling}>{cancelling ? t('premium.cancelling') : t('premium.cancelConfirmBtn')}</button>
              <button className="btn-keep-premium" onClick={() => setConfirmCancel(false)} disabled={cancelling}>{t('premium.keepPremium')}</button>
            </div>
          ) : <button className="btn-cancel-premium" onClick={() => setConfirmCancel(true)}>{t('premium.cancelBtn')}</button>}
        </div>
      )}

      {isPremium && (
        <>
          <div style={{ fontFamily:"'Playfair Display',serif", fontSize:20, marginBottom:20 }}>{t('premium.missions')}</div>
          <div className="mission-grid">
            {MISSIONS.map(m => {
              const progress = m.key === 'outfit' ? history.length : wardrobe.length;
              const pct = Math.min(100, (progress / m.goal) * 100);
              const done = claimed.includes(m.id);
              return (
                <div key={m.id} className="mission-card">
                  <div className="mission-title">{m.title}</div>
                  <div className="mission-desc">{m.desc}</div>
                  <div className="mission-reward">+{m.reward} {t('premium.points')}</div>
                  <div className="progress-bar"><div className="progress-fill" style={{ width:`${pct}%` }} /></div>
                  <div style={{ fontSize:11, color:'var(--muted)', marginBottom:10 }}>{Math.min(progress, m.goal)}/{m.goal}</div>
                  <button className="btn-claim" onClick={() => claimMission(m)} disabled={pct < 100 || done}>
                    {done ? t('premium.claimed') : pct >= 100 ? t('premium.claimReward') : t('premium.inProgress')}
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}

      {!isPremium && <div className="empty-state"><div className="empty-icon">🔒</div><div className="empty-text">{t('premium.lockedText')}</div></div>}
    </>
  );
}

export default PremiumPage;
