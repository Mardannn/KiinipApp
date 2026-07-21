import './PremiumPage.css';
import { useState, useEffect, useCallback } from 'react';
import { useLanguage } from '../i18n';

function timeLeft(untilIso, t) {
  const ms = new Date(untilIso).getTime() - Date.now();
  if (ms <= 0) return null;
  const days = Math.floor(ms / 86400000);
  const hours = Math.floor((ms % 86400000) / 3600000);
  if (days > 0) return t('premium.daysLeft')(days);
  const mins = Math.floor((ms % 3600000) / 60000);
  if (hours > 0) return t('premium.hoursLeft')(hours);
  return t('premium.minsLeft')(Math.max(1, mins));
}

function PremiumPage({ user, setUser, showToast }) {
  const { t } = useLanguage();
  const [cancelling, setCancelling] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [missions, setMissions] = useState([]);
  const [claimed, setClaimed] = useState([]);
  const [shopItems, setShopItems] = useState([]);
  const [redeeming, setRedeeming] = useState(null);
  const [loadingMissions, setLoadingMissions] = useState(true);

  const isSubscribed = user?.premium || false;
  const bonusPremium = user?.bonusPremiumActive || false;
  const isPremium = user?.premiumActive || false;
  const bonus = user?.bonus || 0;
  const aiCredits = user?.aiCredits || 0;
  const shoppingTrial = user?.shoppingTrialActive || false;
  const unlockedPerks = user?.unlockedPerks || [];
  const missionsText = t('premium.missionsList');
  const shopText = t('premium.shopItems');

  const refreshMissions = useCallback(async () => {
    if (!user?.id) return;
    setLoadingMissions(true);
    try {
      const res = await fetch(`/api/missions/${user.id}`);
      const data = await res.json();
      setMissions(data.missions || []);
      setClaimed(data.claimed || []);
    } catch { /* keep last known state */ }
    setLoadingMissions(false);
  }, [user?.id]);

  useEffect(() => { refreshMissions(); }, [refreshMissions]);

  useEffect(() => {
    fetch('/api/bonus-shop').then(res => res.json()).then(data => setShopItems(data.items || [])).catch(() => {});
  }, []);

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
    if (claimed.includes(m.id)) return showToast(t('premium.alreadyClaimed'));
    if ((m.progress || 0) < m.goal) return showToast(t('premium.completeFirst'));
    try {
      const res = await fetch(`/api/claim/${user.id}`, {
        method:'POST', headers:{ 'Content-Type':'application/json' },
        body: JSON.stringify({ missionId: m.id })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setUser(p => ({ ...p, ...data.user }));
      setClaimed(data.claimed || []);
      showToast(t('premium.bonusToast')(data.reward));
    } catch { showToast(t('premium.error')); }
  }

  async function redeem(item) {
    if (bonus < item.cost) return showToast(t('premium.notEnoughPoints'));
    if (item.type === 'perk' && unlockedPerks.includes(item.id)) return showToast(t('premium.alreadyUnlocked'));
    setRedeeming(item.id);
    try {
      const res = await fetch(`/api/redeem/${user.id}`, {
        method:'POST', headers:{ 'Content-Type':'application/json' },
        body: JSON.stringify({ itemId: item.id })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setUser(p => ({ ...p, ...data.user }));
      showToast(t('premium.redeemed'));
    } catch {
      showToast(t('premium.error'));
    } finally {
      setRedeeming(null);
    }
  }

  return (
    <>
      <div className="page-title">{t('premium.title')}</div>
      <div className="page-subtitle">{t('premium.subtitle')}</div>

      <div className="stats-row" style={{ gridTemplateColumns:'repeat(3,1fr)' }}>
        <div className="stat-card"><div className="stat-icon-box">💎</div><div className="stat-label">{t('premium.bonusPoints')}</div><div className="stat-value">{bonus}</div></div>
        <div className="stat-card"><div className="stat-icon-box">✦</div><div className="stat-label">{t('premium.status')}</div><div className="stat-value" style={{ fontSize:16, color:isPremium?'var(--premium)':'var(--muted)' }}>{isPremium?t('premium.premiumStatus'):t('premium.freeStatus')}</div></div>
        <div className="stat-card"><div className="stat-icon-box">⚡</div><div className="stat-label">{t('premium.aiCredits')}</div><div className="stat-value">{aiCredits}</div></div>
      </div>

      {(bonusPremium || shoppingTrial || unlockedPerks.length > 0) && (
        <div className="active-perks-row">
          {bonusPremium && <div className="active-perk-chip">✦ {t('premium.bonusPremiumChip')}{timeLeft(user.premium_bonus_until, t) ? ` · ${timeLeft(user.premium_bonus_until, t)}` : ''}</div>}
          {shoppingTrial && <div className="active-perk-chip">🛍️ {t('premium.trialChip')}{timeLeft(user.shopping_trial_until, t) ? ` · ${timeLeft(user.shopping_trial_until, t)}` : ''}</div>}
          {unlockedPerks.length > 0 && <div className="active-perk-chip">🎨 {t('premium.perksChip')(unlockedPerks.length)}</div>}
        </div>
      )}

      {!isSubscribed ? (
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

      <div className="section-title">{t('premium.missions')}</div>
      <div className="premium-desc" style={{ marginTop:-10, marginBottom:20 }}>{t('premium.missionsDesc')}</div>
      {loadingMissions ? (
        <div style={{ color:'var(--muted)', fontSize:13 }}>{t('premium.loading')}</div>
      ) : (
        <div className="mission-grid" style={{ marginBottom: 8 }}>
          {missions.map((m, i) => {
            const meta = missionsText[i] || {};
            const progress = m.progress || 0;
            const pct = Math.min(100, (progress / m.goal) * 100);
            const done = claimed.includes(m.id);
            return (
              <div key={m.id} className="mission-card">
                <div className="mission-title">{meta.title}</div>
                <div className="mission-desc">{meta.desc}</div>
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
      )}

      <div className="section-title">{t('premium.shopTitle')}</div>
      <div className="premium-desc" style={{ marginTop:-10, marginBottom:20 }}>{t('premium.shopDesc')}</div>
      <div className="shop-grid">
        {shopItems.map((item) => {
          const meta = shopText[item.id] || {};
          const unlocked = item.type === 'perk' && unlockedPerks.includes(item.id);
          const canAfford = bonus >= item.cost;
          return (
            <div key={item.id} className="shop-card">
              <div className="shop-card-icon">{meta.icon || '💎'}</div>
              <div className="shop-card-title">{meta.title}</div>
              <div className="shop-card-desc">{meta.desc}</div>
              <div className="shop-card-cost">{item.cost} {t('premium.points')}</div>
              <button
                className="btn-redeem"
                onClick={() => redeem(item)}
                disabled={unlocked || !canAfford || redeeming === item.id}
              >
                {unlocked ? t('premium.unlocked') : redeeming === item.id ? t('premium.redeeming') : canAfford ? t('premium.redeemBtn') : t('premium.notEnoughShort')}
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}

export default PremiumPage;
