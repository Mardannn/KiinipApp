import { useState } from 'react';
import './StylistPage.css';
import { useLanguage } from '../i18n';

function ShoppingPage({ user, wardrobe, showToast, setPage }) {
  const { t, lang } = useLanguage();
  const [taste, setTaste] = useState('');
  const [result, setResult] = useState(null);
  const [climate, setClimate] = useState(null);
  const [loading, setLoading] = useState(false);

  async function generate() {
    setLoading(true);
    setResult(null);
    setClimate(null);
    try {
      const res = await fetch('/api/shopping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          taste: taste.trim(),
          language: lang,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data?.error
          ? `${data.error}${data.details ? `\n${data.details}` : ''}`
          : t('shopping.aiFailed');
        setResult(msg);
        showToast(t('shopping.aiFailedToast'));
        return;
      }

      const advice = data.advice || t('shopping.couldNotGenerate');
      setResult(advice);
      if (data.climate) setClimate({ ...data.climate, city: data.city });
      showToast(data.fallback ? t('shopping.savedFallback') : t('shopping.savedOk'));
    } catch {
      setResult(t('shopping.connectionError'));
      showToast(t('shopping.connectionErrorToast'));
    } finally {
      setLoading(false);
    }
  }

  const hasBody = Boolean(user?.height || user?.weight);

  if (!user?.premiumActive && !user?.shoppingTrialActive) {
    return (
      <>
        <div className="page-title">{t('shopping.title')}</div>
        <div className="page-subtitle">{t('shopping.subtitle')}</div>
        <div className="premium-card shopping-lock">
          <div className="premium-title">{t('shopping.premiumTitle')}</div>
          <div className="premium-desc">{t('shopping.premiumDesc')}</div>
          <button className="btn-premium" onClick={() => setPage('premium')}>{t('shopping.premiumBtn')}</button>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="page-title">{t('shopping.title')}</div>
      <div className="page-subtitle">
        {t('shopping.subtitle')}
        {!user?.premiumActive && user?.shoppingTrialActive && (
          <span style={{ marginLeft: 8, fontSize: 12, color: 'var(--premium)' }}>· {t('shopping.trialActive')}</span>
        )}
      </div>
      <div className="stylist-layout">
        <div className="panel">
          <div className="panel-title">{t('shopping.panelTitle')}</div>
          <div style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 12 }}>
            {t('shopping.wardrobeCount')(wardrobe.length)}
          </div>
          {hasBody ? (
            <div style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 12 }}>
              {t('shopping.bodyInfo')(user?.height, user?.weight)}
            </div>
          ) : (
            <div style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 12, fontStyle: 'italic' }}>
              {t('shopping.noBodyInfo')}
            </div>
          )}
          <label className="taste-label">{t('shopping.stylePref')}</label>
          <textarea className="taste-input" value={taste} onChange={e => setTaste(e.target.value)} placeholder={t('shopping.stylePh')} />
          <button className="btn-generate" onClick={generate} disabled={loading}>{loading ? t('shopping.generating') : t('shopping.generateBtn')}</button>
        </div>
        <div className="panel">
          <div className="panel-title">{t('shopping.aiRecommendation')}</div>
          <div className="ai-result">
            {loading ? <div className="ai-loading"><div className="spinner" /><div style={{ color: 'var(--muted)', fontSize: 13 }}>{t('shopping.thinking')}</div></div>
              : result ? (
                <div>
                  {climate && (
                    <div style={{ display:'inline-flex', alignItems:'center', gap:6, background:'var(--surface2)', border:'1px solid var(--border)', borderRadius:20, padding:'5px 12px', fontSize:12, color:'var(--muted)', marginBottom:16 }}>
                      🌡️ {climate.city ? `${climate.city} · ` : ''}{climate.temp}°C
                    </div>
                  )}
                  <div className="ai-text">{result}</div>
                </div>
              )
              : <div className="ai-placeholder"><div style={{ fontSize: 36 }}>🛍️</div><div>{t('shopping.placeholder')}</div></div>}
          </div>
        </div>
      </div>
    </>
  );
}

export default ShoppingPage;
