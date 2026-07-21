import { useState, useRef, useEffect, useCallback } from 'react';
import './WardrobePage.css';
import { useLanguage } from '../i18n';

const CATEGORIES = ['Tops','Bottoms','Shoes','Outerwear','Accessories','Dresses'];
const EMOJI = { Tops:'👕',Bottoms:'👖',Shoes:'👟',Outerwear:'🧥',Accessories:'👜',Dresses:'👗' };
const CURRENCY = '₸';

function formatMoney(value) {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${Math.round(value).toLocaleString('en-US')} ${CURRENCY}`;
}

function toPriceNumber(item) {
  return item.price !== null && item.price !== undefined && item.price !== ''
    ? Number(item.price) : null;
}

function WardrobePage({ user, wardrobe, setWardrobe, showToast, setPage }) {
  const { t } = useLanguage();
  const [showModal, setShowModal] = useState(false);
  const [newItem, setNewItem] = useState({ name:'', category:'Tops', image:null, price:'' });
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [analytics, setAnalytics] = useState(null);
  const fileRef = useRef();
  const videoRef = useRef();
  const streamRef = useRef();

  const loadAnalytics = useCallback(async () => {
    if (!user?.id) return;
    try {
      const res = await fetch(`/api/wardrobe/${user.id}/analytics`);
      if (!res.ok) return;
      setAnalytics(await res.json());
    } catch {
      // Analytics are a nice-to-have — a failed fetch just means the insight cards show placeholders.
    }
  }, [user?.id]);

  useEffect(() => { loadAnalytics(); }, [loadAnalytics]);
  useEffect(() => () => stopCamera(), []);

  function stopCamera() {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
  }

  async function openCamera() {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(t('wardrobe.cameraUnsupported'));
      setCameraOpen(true);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => { if (videoRef.current) videoRef.current.srcObject = stream; });
    } catch {
      setCameraError(t('wardrobe.cameraError'));
      setCameraOpen(true);
    }
  }

  function closeCamera() {
    stopCamera();
    setCameraOpen(false);
  }

  function capturePhoto() {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    setNewItem(p => ({ ...p, image: canvas.toDataURL('image/jpeg', 0.9) }));
    closeCamera();
    setShowModal(true);
  }

  function handleFile(e) {
    const file = e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => { setNewItem(p => ({ ...p, image: ev.target.result })); setShowModal(true); };
    reader.readAsDataURL(file); e.target.value = '';
  }

  async function addItem() {
    if (!newItem.name.trim()) return showToast(t('wardrobe.enterName'));
    const priceTrim = String(newItem.price ?? '').trim();
    if (priceTrim !== '' && (!Number.isFinite(Number(priceTrim)) || Number(priceTrim) < 0)) {
      return showToast(t('wardrobe.priceInvalid'));
    }
    try {
      const res = await fetch('/api/wardrobe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id, name: newItem.name, category: newItem.category, image: newItem.image,
          price: priceTrim === '' ? null : Number(priceTrim),
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data?.error ? t('wardrobe.dbError')(data.error) : t('wardrobe.errorAdding'));
        return;
      }
      const item = data;
      if (!item || !item.id) {
        showToast(t('wardrobe.errorAddingNoId'));
        return;
      }
      setWardrobe(p => [item, ...p]);
      setNewItem({ name:'', category:'Tops', image:null, price:'' });
      setShowModal(false);
      showToast(t('wardrobe.addedOk'));
      loadAnalytics();
    } catch {
      showToast(t('wardrobe.errorAdding'));
    }
  }

  async function deleteItem(id) {
    try {
      const res = await fetch(`/api/wardrobe/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        showToast(data?.error ? t('wardrobe.dbError')(data.error) : t('wardrobe.error'));
        return;
      }
      setWardrobe(p => p.filter(i => i.id !== id));
      showToast(t('wardrobe.removed'));
      loadAnalytics();
    } catch { showToast(t('wardrobe.error')); }
  }

  async function handlePriceBlur(item, rawValue) {
    const trimmed = rawValue.trim();
    const nextPrice = trimmed === '' ? null : Number(trimmed);
    if (trimmed !== '' && (!Number.isFinite(nextPrice) || nextPrice < 0)) {
      showToast(t('wardrobe.priceInvalid'));
      return;
    }
    const currentPrice = toPriceNumber(item);
    if (nextPrice === currentPrice) return;
    try {
      const res = await fetch(`/api/wardrobe/${item.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ price: nextPrice }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data?.error ? t('wardrobe.dbError')(data.error) : t('wardrobe.error'));
        return;
      }
      setWardrobe(p => p.map(i => (i.id === item.id ? data : i)));
      loadAnalytics();
    } catch {
      showToast(t('wardrobe.error'));
    }
  }

  const hasInsights = Boolean(analytics && (analytics.bestValue || analytics.worstValue));

  return (
    <>
      <div className="page-title">{t('wardrobe.title')}</div>
      <div className="page-subtitle">{t('wardrobe.subtitle')(wardrobe.length)}</div>

      {wardrobe.length > 0 && (
        <div className="cpw-insights">
          <div className="cpw-insight-card">
            <div className="cpw-insight-label">{t('wardrobe.totalValue')}</div>
            <div className="cpw-insight-value">{analytics ? formatMoney(analytics.totalValue) : '—'}</div>
          </div>
          <div className="cpw-insight-card">
            <div className="cpw-insight-label">{t('wardrobe.avgCostPerWear')}</div>
            <div className="cpw-insight-value">{analytics?.avgCostPerWear != null ? formatMoney(analytics.avgCostPerWear) : '—'}</div>
          </div>
          <div className="cpw-insight-card">
            <div className="cpw-insight-label">{t('wardrobe.neverWorn')}</div>
            <div className="cpw-insight-value">{analytics ? analytics.neverWornCount : '—'}</div>
          </div>

          {user?.premiumActive ? (
            hasInsights ? (
              <>
                {analytics.bestValue && (
                  <div className="cpw-insight-card cpw-best">
                    <div className="cpw-insight-label">🏆 {t('wardrobe.bestValue')}</div>
                    <div className="cpw-insight-value cpw-insight-name">{analytics.bestValue.name}</div>
                    <div className="cpw-insight-sub">{t('wardrobe.costPerWear')(formatMoney(analytics.bestValue.costPerWear))}</div>
                  </div>
                )}
                {analytics.worstValue && (
                  <div className="cpw-insight-card cpw-worst">
                    <div className="cpw-insight-label">⚠️ {t('wardrobe.worstValue')}</div>
                    <div className="cpw-insight-value cpw-insight-name">{analytics.worstValue.name}</div>
                    <div className="cpw-insight-sub">{t('wardrobe.costPerWear')(formatMoney(analytics.worstValue.costPerWear))}</div>
                  </div>
                )}
              </>
            ) : (
              <div className="cpw-insight-card cpw-note">{t('wardrobe.noDataYet')}</div>
            )
          ) : (
            <div className="cpw-teaser" onClick={() => setPage?.('premium')}>
              <div className="cpw-teaser-title">✦ {t('wardrobe.insightsLockedTitle')}</div>
              <div className="cpw-teaser-text">{t('wardrobe.insightsLockedText')}</div>
              <button className="cpw-teaser-btn" onClick={e => { e.stopPropagation(); setPage?.('premium'); }}>{t('wardrobe.insightsLockedBtn')}</button>
            </div>
          )}
        </div>
      )}

      <div className="upload-zone">
        <div className="upload-icon">📸</div>
        <div className="upload-text">{t('wardrobe.uploadText')}<span>{t('wardrobe.browse')}</span>{t('wardrobe.uploadTail')}</div>
        <div className="upload-actions">
          <button className="upload-action" onClick={() => fileRef.current.click()}>{t('wardrobe.browse')}</button>
          <button className="upload-action" onClick={openCamera}>{t('wardrobe.takePhoto')}</button>
        </div>
      </div>
      <input ref={fileRef} type="file" accept="image/*" style={{ display:'none' }} onChange={handleFile} />
      {cameraOpen && (
        <div className="camera-modal-overlay" onClick={e => e.target === e.currentTarget && closeCamera()}>
          <div className="camera-modal">
            <div className="modal-title">{t('wardrobe.cameraTitle')}</div>
            {cameraError ? <div className="camera-error">{cameraError}</div> : <video ref={videoRef} autoPlay playsInline className="camera-preview" />}
            <div className="modal-actions">
              <button className="btn-secondary" onClick={closeCamera}>{t('wardrobe.cancel')}</button>
              {!cameraError && <button className="btn-primary-modal" onClick={capturePhoto}>{t('wardrobe.takePhoto')}</button>}
            </div>
          </div>
        </div>
      )}
      {wardrobe.length === 0
        ? <div className="empty-state"><div className="empty-icon">👗</div><div className="empty-text">{t('wardrobe.emptyText')}</div></div>
        : <div className="wardrobe-grid">
            {wardrobe.map(item => {
              const wears = analytics?.wearCounts?.[item.id] || 0;
              const priceNum = toPriceNumber(item);
              const cpw = priceNum !== null && wears > 0 ? priceNum / wears : null;
              return (
                <div key={item.id} className="cloth-card">
                  {item.image ? <img src={item.image} className="cloth-img" alt={item.name} /> : <div className="cloth-img-placeholder">{EMOJI[item.category]}</div>}
                  <div className="cloth-info">
                    <div className="cloth-name">{item.name}</div>
                    <div className="cloth-category">{t(`categories.${item.category}`)}</div>
                    <div className="cloth-price-row">
                      <input
                        type="number"
                        min="0"
                        className="cloth-price-input"
                        defaultValue={priceNum !== null ? priceNum : ''}
                        placeholder={t('wardrobe.pricePh')}
                        onClick={e => e.stopPropagation()}
                        onBlur={e => handlePriceBlur(item, e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && e.target.blur()}
                      />
                      {cpw !== null && <span className="cloth-cpw">{t('wardrobe.costPerWear')(formatMoney(cpw))}</span>}
                    </div>
                    {wears > 0 && <div className="cloth-wears">{t('wardrobe.wornOnce')(wears)}</div>}
                  </div>
                  <button className="cloth-delete" onClick={() => deleteItem(item.id)}>✕</button>
                </div>
              );
            })}
          </div>
      }
      {showModal && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setShowModal(false)}>
          <div className="modal">
            <div className="modal-title">{t('wardrobe.modalTitle')}</div>
            {newItem.image && <img src={newItem.image} style={{ width:'100%', maxHeight:200, objectFit:'cover', borderRadius:2, marginBottom:20 }} alt="preview" />}
            <div className="field"><label>{t('wardrobe.name')}</label><input value={newItem.name} onChange={e => setNewItem(p => ({ ...p, name:e.target.value }))} placeholder={t('wardrobe.namePh')} onKeyDown={e => e.key === 'Enter' && addItem()} /></div>
            <div className="field"><label>{t('wardrobe.category')}</label>
              <div className="category-grid">{CATEGORIES.map(c => <button key={c} className={`cat-btn ${newItem.category === c ? 'selected' : ''}`} onClick={() => setNewItem(p => ({ ...p, category:c }))}>{EMOJI[c]} {t(`categories.${c}`)}</button>)}</div>
            </div>
            <div className="field"><label>{t('wardrobe.price')}</label><input type="number" min="0" value={newItem.price} onChange={e => setNewItem(p => ({ ...p, price:e.target.value }))} placeholder={t('wardrobe.pricePh')} onKeyDown={e => e.key === 'Enter' && addItem()} /></div>
            <div className="modal-actions">
              <button className="btn-secondary" onClick={() => setShowModal(false)}>{t('wardrobe.cancel')}</button>
              <button className="btn-primary-modal" onClick={addItem}>{t('wardrobe.addBtn')}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default WardrobePage;
