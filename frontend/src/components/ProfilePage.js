import { useState, useEffect } from 'react';
import './ProfilePage.css';
import { useLanguage } from '../i18n';
import CityAutocomplete from './CityAutocomplete';
import { AVATAR_GRADIENTS, PERK_GRADIENTS, resolveAvatarBackground } from '../utils/avatarGradients';

function ProfilePage({ user, setUser, wardrobe, history, showToast, onLogout }) {
  const { t } = useLanguage();
  const STYLES_LIST = t('profile.stylesList');
  const [name, setName] = useState(user?.name || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [style, setStyle] = useState(user?.style || '');
  const [avatar, setAvatar] = useState(user?.avatar || null);
  const [bgColor, setBgColor] = useState(resolveAvatarBackground(user?.bg_color, user?.email || user?.name));
  const [height, setHeight] = useState(user?.height || '');
  const [weight, setWeight] = useState(user?.weight || '');
  const [city, setCity] = useState(user?.city || '');
  const [cityLat, setCityLat] = useState(user?.city_lat ?? null);
  const [cityLon, setCityLon] = useState(user?.city_lon ?? null);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [climate, setClimate] = useState(null);
  const [climateLoading, setClimateLoading] = useState(false);
  const [avatarBroken, setAvatarBroken] = useState(false);
  useEffect(() => { setAvatarBroken(false); }, [avatar]);

  useEffect(() => {
    if (!user?.city) { setClimate(null); return; }
    let cancelled = false;
    setClimateLoading(true);
    // Prefer stored coordinates — the saved city is often a composite
    // "City, Region, Country" label that the geocoder can't re-match by name.
    const hasCoords = Number.isFinite(user.city_lat) && Number.isFinite(user.city_lon);
    const url = hasCoords
      ? `/api/climate?lat=${user.city_lat}&lon=${user.city_lon}&city=${encodeURIComponent(user.city)}`
      : `/api/climate?city=${encodeURIComponent(user.city)}`;
    fetch(url)
      .then(res => res.ok ? res.json() : null)
      .then(data => { if (!cancelled) setClimate(data); })
      .catch(() => { if (!cancelled) setClimate(null); })
      .finally(() => { if (!cancelled) setClimateLoading(false); });
    return () => { cancelled = true; };
  }, [user?.city, user?.city_lat, user?.city_lon]);

  function handleAvatar(e) {
    const f = e.target.files[0]; if (!f) return;
    const r = new FileReader(); r.onload = ev => setAvatar(ev.target.result); r.readAsDataURL(f);
  }

  async function saveProfile() {
    setLoading(true);
    try {
      const res = await fetch(`/api/profile/${user.id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, bio, style, avatar, bgColor, height, weight, city, cityLat, cityLon })
      });
      const data = await res.json();
      setUser(p => ({ ...p, ...data.user }));
      setEditing(false);
      showToast(t('profile.savedOk'));
    } catch { showToast(t('profile.errorSaving')); }
    setLoading(false);
  }

  return (
    <>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8 }}>
        <div className="page-title" style={{ marginBottom:0 }}>{t('profile.title')}</div>
        {!confirm
          ? <button onClick={() => setConfirm(true)} className="btn-logout-top">{t('profile.logoutTop')}</button>
          : <div style={{ display:'flex', gap:8, alignItems:'center' }}>
              <span style={{ color:'var(--muted)', fontSize:12 }}>{t('profile.areYouSure')}</span>
              <button onClick={() => setConfirm(false)} className="btn-no">{t('profile.no')}</button>
              <button onClick={onLogout} className="btn-yes">{t('profile.yes')}</button>
            </div>
        }
      </div>
      <div className="page-subtitle">{t('profile.subtitle')}</div>

      <div className="stats-row">
        <div className="stat-card"><div className="stat-icon-box">🗂️</div><div className="stat-label">{t('profile.wardrobe')}</div><div className="stat-value">{wardrobe.length}</div></div>
        <div className="stat-card"><div className="stat-icon-box">✨</div><div className="stat-label">{t('profile.outfits')}</div><div className="stat-value">{history.length}</div></div>
        <div className="stat-card"><div className="stat-icon-box">💎</div><div className="stat-label">{t('profile.bonus')}</div><div className="stat-value">{user?.bonus || 0}</div></div>
      </div>

      <div className="profile-layout">
        <div className="profile-card avatar-card" style={{ background: bgColor }}>
          <div className="avatar-wrap">
            {avatar && !avatarBroken
              ? <img src={avatar} className="avatar-img" alt="av" referrerPolicy="no-referrer" onError={() => setAvatarBroken(true)} />
              : <div className="avatar-placeholder">{(name || user?.email || 'U')[0].toUpperCase()}</div>}
            {editing && <label className="avatar-edit-btn">📷<input type="file" accept="image/*" style={{ display:'none' }} onChange={handleAvatar} /></label>}
          </div>
          <div style={{ fontSize:11, letterSpacing:'0.5px', color:'rgba(255,255,255,0.8)', marginBottom:6 }}>{user?.email}</div>
          <div style={{ fontFamily:"'Playfair Display',serif", fontWeight:700, fontSize:20, marginBottom:12, color:'#fff' }}>{name || t('profile.noName')}</div>
          {user?.premiumActive && <div className="premium-badge">✦ {t('sidebar.premiumBadge').replace('✦ ', '')}</div>}
          {editing && (
            <div style={{ marginTop:16, width:'100%' }}>
              <label style={{ fontSize:11, letterSpacing:'1.5px', textTransform:'uppercase', color:'rgba(255,255,255,0.75)', display:'block', marginBottom:8 }}>{t('profile.backgroundColor')}</label>
              <div className="gradient-swatches">
                {AVATAR_GRADIENTS.map((g, i) => (
                  <button
                    key={i}
                    type="button"
                    className={`gradient-swatch ${bgColor === g ? 'selected' : ''}`}
                    style={{ background: g }}
                    onClick={() => setBgColor(g)}
                    aria-label={`gradient-${i}`}
                  />
                ))}
              </div>
              <label style={{ fontSize:11, letterSpacing:'1.5px', textTransform:'uppercase', color:'rgba(255,255,255,0.75)', display:'block', margin:'16px 0 8px' }}>{t('profile.exclusiveBackgrounds')}</label>
              <div className="gradient-swatches">
                {PERK_GRADIENTS.map(p => {
                  const unlocked = (user?.unlockedPerks || []).includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`gradient-swatch ${bgColor === p.gradient ? 'selected' : ''}`}
                      style={{ background: p.gradient, opacity: unlocked ? 1 : 0.35, cursor: unlocked ? 'pointer' : 'not-allowed', position: 'relative' }}
                      onClick={() => unlocked && setBgColor(p.gradient)}
                      disabled={!unlocked}
                      aria-label={p.id}
                      title={unlocked ? undefined : t('profile.lockedPerkHint')}
                    >
                      {!unlocked && <span style={{ position:'absolute', inset:0, display:'flex', alignItems:'center', justifyContent:'center', fontSize:12 }}>🔒</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="profile-card">
          <div className="profile-card-title"><span className="profile-card-title-icon">👤</span>{t('profile.personalInfo')}</div>
          <div className="profile-field">
            <label>{t('profile.name')}</label>
            {editing ? <input value={name} onChange={e => setName(e.target.value)} placeholder={t('profile.namePh')} /> : <div className="profile-value">{name || t('profile.dash')}</div>}
          </div>
          <div className="profile-field">
            <label>{t('profile.aboutMe')}</label>
            {editing ? <textarea value={bio} onChange={e => setBio(e.target.value)} placeholder={t('profile.aboutMePh')} /> : <div className="profile-value">{bio || t('profile.dash')}</div>}
          </div>
          <div className="profile-field">
            <label>{t('profile.myStyle')}</label>
            {editing
              ? <div className="style-grid">{STYLES_LIST.map(s => <button key={s} className={`style-btn ${style === s ? 'selected' : ''}`} onClick={() => setStyle(s)}>{s}</button>)}</div>
              : <div className="style-badge">{style || t('profile.notSet')}</div>
            }
          </div>
          <div className="profile-field">
            <label>{t('profile.heightWeight')}</label>
            {editing ? (
              <div style={{ display: 'flex', gap: 12 }}>
                <input type="number" min="100" max="250" style={{ flex: 1 }} value={height} onChange={e => setHeight(e.target.value)} placeholder={t('profile.heightPh')} />
                <input type="number" min="20" max="300" style={{ flex: 1 }} value={weight} onChange={e => setWeight(e.target.value)} placeholder={t('profile.weightPh')} />
              </div>
            ) : (
              <div className="profile-value">
                {height || weight ? `${height ? `${height} ${t('profile.cm')}` : t('profile.dash')} · ${weight ? `${weight} ${t('profile.kg')}` : t('profile.dash')}` : t('profile.dash')}
              </div>
            )}
          </div>
          <div className="profile-field">
            <label>{t('profile.city')}</label>
            {editing ? (
              <CityAutocomplete
                value={city}
                onChange={text => { setCity(text); setCityLat(null); setCityLon(null); }}
                onSelect={place => { setCity(place.label); setCityLat(place.latitude); setCityLon(place.longitude); }}
                placeholder={t('profile.cityPh')}
              />
            ) : <div className="profile-value">{city || t('profile.dash')}</div>}
          </div>
          {!editing && user?.city && (
            <div className="profile-field">
              <label>{t('profile.currentWeather')}</label>
              {climateLoading && <div className="profile-value" style={{ color:'var(--muted)' }}>{t('quiz.climateLoading')}</div>}
              {!climateLoading && climate && (
                <div style={{ display:'flex', gap:10 }}>
                  <div style={{ flex:1, background:'var(--surface2)', border:'1px solid var(--border)', borderRadius:4, padding:'10px 12px', textAlign:'center' }}>
                    <div style={{ fontSize:18 }}>🌡️</div>
                    <div style={{ fontSize:11, color:'var(--muted)', margin:'2px 0' }}>{t('quiz.temp')}</div>
                    <div style={{ fontSize:16, fontWeight:600 }}>{climate.temp}°C</div>
                  </div>
                  <div style={{ flex:1, background:'var(--surface2)', border:'1px solid var(--border)', borderRadius:4, padding:'10px 12px', textAlign:'center' }}>
                    <div style={{ fontSize:18 }}>💧</div>
                    <div style={{ fontSize:11, color:'var(--muted)', margin:'2px 0' }}>{t('quiz.humidity')}</div>
                    <div style={{ fontSize:16, fontWeight:600 }}>{climate.humidity}%</div>
                  </div>
                  <div style={{ flex:1, background:'var(--surface2)', border:'1px solid var(--border)', borderRadius:4, padding:'10px 12px', textAlign:'center' }}>
                    <div style={{ fontSize:18 }}>☀️</div>
                    <div style={{ fontSize:11, color:'var(--muted)', margin:'2px 0' }}>{t('quiz.uv')}</div>
                    <div style={{ fontSize:16, fontWeight:600 }}>{climate.uv}</div>
                  </div>
                </div>
              )}
              {!climateLoading && !climate && <div className="profile-value" style={{ color:'var(--muted)' }}>{t('profile.weatherUnavailable')}</div>}
            </div>
          )}
          <div className="profile-actions">
            {editing
              ? <><button className="btn-cancel" onClick={() => setEditing(false)}>{t('profile.cancel')}</button><button className="btn-save" onClick={saveProfile} disabled={loading}>{loading ? t('profile.saving') : t('profile.saveChanges')}</button></>
              : <button className="btn-save" onClick={() => setEditing(true)}>{t('profile.editProfile')}</button>
            }
          </div>
        </div>
      </div>
    </>
  );
}

export default ProfilePage;
