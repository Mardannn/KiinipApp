import { useState } from 'react';
import './StylistPage.css';
import { useLanguage } from '../i18n';

const EMOJI = { Tops:'👕',Bottoms:'👖',Shoes:'👟',Outerwear:'🧥',Accessories:'👛',Dresses:'👗' };

function StylistPage({ user, setUser, wardrobe, history, setHistory, showToast }) {
  const { t, lang } = useLanguage();
  const [selected, setSelected] = useState([]);
  const [taste, setTaste] = useState('');
  const [result, setResult] = useState(null);
  const [chosenItems, setChosenItems] = useState([]);
  const [climate, setClimate] = useState(null);
  const [loading, setLoading] = useState(false);

  function toggle(id) {
    setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  }

  async function generate() {
    if (selected.length === 0) return showToast(t('stylist.selectAtLeastOne'));

    const items = wardrobe.filter(item => selected.includes(item.id));
    if (items.length === 0) return showToast(t('stylist.itemsGone'));

    setLoading(true);
    setResult(null);
    setChosenItems([]);
    setClimate(null);

    try {
      const res = await fetch('/api/stylist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          items: items.map(({ id, name, category }) => ({ id, name, category })),
          taste: taste.trim(),
          premium: Boolean(user?.premiumActive),
          language: lang,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data?.code === 'DAILY_LIMIT') {
          showToast(t('stylist.dailyLimit'));
          return;
        }
        const msg = data?.error
          ? `${data.error}${data.details ? `\n${data.details}` : ''}`
          : t('stylist.aiFailed');
        setResult(msg);
        showToast(t('stylist.aiFailedToast'));
        return;
      }

      const advice = data.advice || t('stylist.couldNotGenerate');
      const selectedIds = Array.isArray(data.selectedIds) ? data.selectedIds : [];
      const picked = items.filter(item => selectedIds.includes(item.id));
      setResult(advice);
      setChosenItems(picked);
      if (data.climate) setClimate({ ...data.climate, city: data.city });
      if (data.outfit?.id) setHistory(prev => [data.outfit, ...prev]);
      if (data.user) setUser?.(p => ({ ...p, ...data.user }));
      const savedMsg = data.fallback ? t('stylist.savedFallback') : t('stylist.savedOk');
      showToast(data.bonusEarned ? `${savedMsg} · +${data.bonusEarned} ${t('premium.points')}` : savedMsg);
      if (data.usedCredit) showToast(t('stylist.usedCredit'));
    } catch {
      setResult(t('stylist.connectionError'));
      showToast(t('stylist.connectionErrorToast'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <div className="page-title">{t('stylist.title')}</div>
      <div className="page-subtitle">{t('stylist.subtitle')}{user?.premiumActive ? ' ✦' : ''}</div>
      <div className="stylist-layout">
        <div className="panel">
          <div className="panel-title">{t('stylist.selectItems')}</div>
          {wardrobe.length === 0 ? <div style={{ color:'var(--muted)', fontSize:13 }}>{t('stylist.addFirst')}</div> : (
            <>
              <div style={{ color:'var(--muted)', fontSize:13, marginBottom:12 }}>{t('stylist.selected')(selected.length)}</div>
              <div className="mini-grid">
                {wardrobe.map(item => (
                  <div key={item.id} className={`mini-card ${selected.includes(item.id) ? 'selected' : ''}`} onClick={() => toggle(item.id)}>
                    {item.image ? <img src={item.image} className="mini-img" alt={item.name} /> : <div className="mini-placeholder">{EMOJI[item.category]}</div>}
                    {selected.includes(item.id) && <div className="mini-check">✓</div>}
                  </div>
                ))}
              </div>
            </>
          )}
          <label className="taste-label">{t('stylist.stylePref')}</label>
          <textarea className="taste-input" value={taste} onChange={e => setTaste(e.target.value)} placeholder={t('stylist.stylePh')} />
          <button className="btn-generate" onClick={generate} disabled={loading || selected.length === 0}>{loading ? t('stylist.generating') : t('stylist.createOutfit')}</button>
        </div>
        <div className="panel">
          <div className="panel-title">{t('stylist.aiRecommendation')}</div>
          <div className="ai-result">
            {loading ? <div className="ai-loading"><div className="spinner" /><div style={{ color:'var(--muted)', fontSize:13 }}>{t('stylist.styling')}</div></div>
              : result ? (
                <div>
                  {climate && (
                    <div style={{ display:'inline-flex', alignItems:'center', gap:6, background:'var(--surface2)', border:'1px solid var(--border)', borderRadius:20, padding:'5px 12px', fontSize:12, color:'var(--muted)', marginBottom:16 }}>
                      🌡️ {climate.city ? `${climate.city} · ` : ''}{climate.temp}°C
                    </div>
                  )}
                  {chosenItems.length > 0 && (
                    <>
                      <div style={{ fontSize:11, letterSpacing:'1px', textTransform:'uppercase', color:'var(--muted)', marginBottom:10 }}>{t('stylist.finalLook')}</div>
                      <div className="mini-grid" style={{ marginBottom:20 }}>
                        {chosenItems.map(item => (
                          <div key={item.id} className="mini-card selected" style={{ cursor:'default' }}>
                            {item.image ? <img src={item.image} className="mini-img" alt={item.name} /> : <div className="mini-placeholder">{EMOJI[item.category]}</div>}
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                  <div className="ai-text">{result}</div>
                </div>
              )
              : <div className="ai-placeholder"><div style={{ fontSize:36 }}>✨</div><div>{t('stylist.placeholder')}</div></div>}
          </div>
        </div>
      </div>
    </>
  );
}

export default StylistPage;
