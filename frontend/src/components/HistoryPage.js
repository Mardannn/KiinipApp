import './HistoryPage.css';
import { useLanguage } from '../i18n';

function HistoryPage({ user, history, setHistory, showToast }) {
  const { t } = useLanguage();

  async function deleteOutfit(id) {
    if (!window.confirm(t('history.deleteConfirm'))) return;
    try {
      const res = await fetch(`/api/outfits/item/${id}?userId=${user.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error();
      setHistory(items => items.filter(item => item.id !== id));
      showToast(t('history.deleted'));
    } catch { showToast(t('history.deleteError')); }
  }

  async function clearHistory() {
    if (!window.confirm(t('history.clearConfirm'))) return;
    try {
      const res = await fetch(`/api/outfits/${user.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error();
      setHistory([]);
      showToast(t('history.cleared'));
    } catch { showToast(t('history.deleteError')); }
  }

  return (
    <>
      <div className="page-title">{t('history.title')}</div>
      <div className="page-subtitle">{t('history.subtitle')(history.length)}</div>
      {history.length > 0 && <button className="history-clear" onClick={clearHistory}>{t('history.clearAll')}</button>}
      {history.length === 0
        ? <div className="empty-state"><div className="empty-icon">📖</div><div className="empty-text">{t('history.emptyText')}</div></div>
        : <div className="history-list">
            {history.map(e => (
              <div key={e.id} className="history-card">
                <div className="history-header">
                  <div style={{ fontFamily:"'Playfair Display',serif", fontSize:16 }}>{t('history.outfit')}</div>
                  <div className="history-header-actions">
                    <div className="history-date">{new Date(e.created_at).toLocaleDateString(t('history.locale'), { year:'numeric', month:'long', day:'numeric' })}</div>
                    <button className="history-delete" onClick={() => deleteOutfit(e.id)} aria-label={t('history.deleteOne')}>×</button>
                  </div>
                </div>
                <div className="history-clothes">{(e.clothes || []).map((c, i) => <span key={i} className="history-cloth-tag">{c}</span>)}</div>
                {e.taste && <div style={{ fontSize:12, color:'var(--muted)', marginBottom:12, fontStyle:'italic' }}>{t('history.style')}: {e.taste}</div>}
                <div className="history-advice">{e.advice}</div>
              </div>
            ))}
          </div>
      }
    </>
  );
}

export default HistoryPage;
