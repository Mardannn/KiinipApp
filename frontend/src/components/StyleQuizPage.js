import { useState } from 'react';
import './StyleQuizPage.css';
import { useLanguage } from '../i18n';
import CityAutocomplete from './CityAutocomplete';

const AGE_RANGES = ['18-24', '25-34', '35-44', '45-54', '55-64', '65+'];

const STYLE_OPTIONS = [
  { key: 'Casual', icon: '👕' },
  { key: 'Streetwear', icon: '🧢' },
  { key: 'Business', icon: '👔' },
  { key: 'Minimalist', icon: '⚪' },
  { key: 'Romantic', icon: '🌸' },
  { key: 'Sporty', icon: '👟' },
  { key: 'Vintage', icon: '📻' },
];

const BUDGET_OPTIONS = ['under500', '500to1000', '1000to2500', '2500to5000', 'over5000'];

const BODY_SHAPES = {
  female: [
    { key: 'hourglass', icon: '⏳' },
    { key: 'pear', icon: '🍐' },
    { key: 'apple', icon: '🍎' },
    { key: 'rectangle', icon: '▭' },
    { key: 'invertedTriangle', icon: '🔻' },
  ],
  male: [
    { key: 'rectangle', icon: '▭' },
    { key: 'triangle', icon: '🔺' },
    { key: 'invertedTriangle', icon: '🔻' },
    { key: 'trapezoid', icon: '⏢' },
    { key: 'oval', icon: '⬭' },
  ],
  other: [
    { key: 'rectangle', icon: '▭' },
    { key: 'triangle', icon: '🔺' },
    { key: 'hourglass', icon: '⏳' },
    { key: 'invertedTriangle', icon: '🔻' },
    { key: 'oval', icon: '⬭' },
  ],
};

function StyleQuizPage({ user, setUser, onDone, showToast }) {
  const { t } = useLanguage();
  const [step, setStep] = useState(0);
  const [ageRange, setAgeRange] = useState('');
  const [gender, setGender] = useState('');
  const [styles, setStyles] = useState([]);
  const [yearlySpend, setYearlySpend] = useState('');
  const [bodyShape, setBodyShape] = useState('');
  const [city, setCity] = useState('');
  const [citySelected, setCitySelected] = useState(false);
  const [cityLat, setCityLat] = useState(null);
  const [cityLon, setCityLon] = useState(null);
  const [climate, setClimate] = useState(null);
  const [climateLoading, setClimateLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const TOTAL_STEPS = 6;
  const shapeOptions = BODY_SHAPES[gender] || BODY_SHAPES.other;

  function toggleStyle(key) {
    setStyles(p => p.includes(key) ? p.filter(s => s !== key) : [...p, key]);
  }

  async function fetchClimateFor(place) {
    if (!place || !Number.isFinite(place.latitude) || !Number.isFinite(place.longitude)) return;
    setClimateLoading(true);
    setClimate(null);
    try {
      const res = await fetch(`/api/climate?lat=${place.latitude}&lon=${place.longitude}&city=${encodeURIComponent(place.label)}`);
      const data = await res.json();
      if (res.ok) setClimate(data);
    } catch { /* silently ignore, climate is optional */ }
    setClimateLoading(false);
  }

  async function finish() {
    setSaving(true);
    try {
      const res = await fetch(`/api/quiz/${user.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ageRange, gender, styles, city: citySelected ? city.trim() : '',
          cityLat: citySelected ? cityLat : null, cityLon: citySelected ? cityLon : null,
          climateTemp: climate?.temp, climateHumidity: climate?.humidity, climateUv: climate?.uv,
          yearlySpend, bodyShape,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setUser(p => ({ ...p, ...data.user }));
        showToast(t('quiz.savedOk'));
        onDone();
      } else {
        showToast(t('quiz.error'));
      }
    } catch { showToast(t('quiz.connectionError')); }
    setSaving(false);
  }

  function next() {
    if (step < TOTAL_STEPS - 1) setStep(s => s + 1);
    else finish();
  }

  function skipAll() {
    onDone();
  }

  const canContinue =
    (step === 0 && ageRange) ||
    (step === 1 && gender) ||
    (step === 2 && styles.length > 0) ||
    (step === 3 && yearlySpend) ||
    (step === 4 && bodyShape) ||
    (step === 5);

  return (
    <div className="quiz-screen">
      <div className="quiz-header">
        <button className={`quiz-back ${step > 0 ? 'visible' : ''}`} onClick={() => setStep(s => Math.max(0, s - 1))}>‹</button>
        <div className="quiz-logo">KiinipApp · {t('quiz.title')}</div>
        <button className="quiz-skip" onClick={skipAll}>{t('quiz.skipAll')}</button>
      </div>
      <div className="quiz-progress"><div className="quiz-progress-fill" style={{ width: `${((step + 1) / TOTAL_STEPS) * 100}%` }} /></div>

      <div className="quiz-body">
        {step === 0 && (
          <>
            <div className="quiz-question">{t('quiz.ageQuestion')}</div>
            <div className="quiz-grid-2">
              {AGE_RANGES.map(r => (
                <div key={r} className={`quiz-option ${ageRange === r ? 'selected' : ''}`} onClick={() => setAgeRange(r)}>{r}</div>
              ))}
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <div className="quiz-question">{t('quiz.genderQuestion')}</div>
            <div className="quiz-grid-2">
              {['female', 'male', 'other'].map(g => (
                <div key={g} className={`quiz-option ${gender === g ? 'selected' : ''}`} onClick={() => setGender(g)} style={g === 'other' ? { gridColumn: '1 / -1' } : undefined}>
                  {t(`quiz.gender.${g}`)}
                </div>
              ))}
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div className="quiz-question">{t('quiz.stylesQuestion')}</div>
            <div className="quiz-subtext">{t('quiz.stylesSub')}</div>
            <div className="quiz-grid-2">
              {STYLE_OPTIONS.map(s => (
                <div key={s.key} className={`quiz-style-card ${styles.includes(s.key) ? 'selected' : ''}`} onClick={() => toggleStyle(s.key)}>
                  <div className="quiz-style-icon">{s.icon}</div>
                  <div className="quiz-style-label">
                    <div className="quiz-checkbox">{styles.includes(s.key) ? '✓' : ''}</div>
                    {t(`profile.styleKeys.${s.key}`)}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <div className="quiz-subtext" style={{ marginBottom: 4 }}>{t('quiz.budgetKicker')}</div>
            <div className="quiz-question">{t('quiz.budgetQuestion')}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {BUDGET_OPTIONS.map(b => (
                <div key={b} className={`quiz-option ${yearlySpend === b ? 'selected' : ''}`} onClick={() => setYearlySpend(b)}>
                  {t(`quiz.budget.${b}`)}
                </div>
              ))}
            </div>
          </>
        )}

        {step === 4 && (
          <>
            <div className="quiz-question">{t('quiz.bodyShapeQuestion')}</div>
            <div className="quiz-grid-2">
              {shapeOptions.map(s => (
                <div key={s.key} className={`quiz-style-card ${bodyShape === s.key ? 'selected' : ''}`} onClick={() => setBodyShape(s.key)}>
                  <div className="quiz-style-icon">{s.icon}</div>
                  <div className="quiz-style-label">
                    <div className="quiz-checkbox">{bodyShape === s.key ? '✓' : ''}</div>
                    {t(`quiz.bodyShapes.${s.key}`)}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {step === 5 && (
          <>
            <div className="quiz-question">{t('quiz.locationQuestion')}</div>
            <div className="quiz-subtext">{t('quiz.locationSub')}</div>
            <CityAutocomplete
              value={city}
              onChange={text => { setCity(text); setCitySelected(false); setCityLat(null); setCityLon(null); setClimate(null); }}
              onSelect={place => { setCitySelected(true); setCityLat(place.latitude); setCityLon(place.longitude); fetchClimateFor(place); }}
              placeholder={t('quiz.locationPh')}
              inputClassName="quiz-input"
              inputStyle={{ marginBottom: 8 }}
            />
            {!citySelected && city.trim().length > 0 && (
              <div style={{ color: 'var(--muted)', fontSize: 12, marginBottom: 16 }}>{t('quiz.pickFromList')}</div>
            )}
            {climateLoading && <div style={{ color: 'var(--muted)', fontSize: 12, marginBottom: 16 }}>{t('quiz.climateLoading')}</div>}
            {climate && (
              <div className="quiz-climate-row">
                <div className="quiz-climate-card"><div className="quiz-climate-icon">🌡️</div><div className="quiz-climate-label">{t('quiz.temp')}</div><div className="quiz-climate-value">{climate.temp}°C</div></div>
                <div className="quiz-climate-card"><div className="quiz-climate-icon">💧</div><div className="quiz-climate-label">{t('quiz.humidity')}</div><div className="quiz-climate-value">{climate.humidity}%</div></div>
                <div className="quiz-climate-card"><div className="quiz-climate-icon">☀️</div><div className="quiz-climate-label">{t('quiz.uv')}</div><div className="quiz-climate-value">{climate.uv}</div></div>
              </div>
            )}
          </>
        )}
      </div>

      <div className="quiz-footer">
        <button className="quiz-continue" onClick={next} disabled={!canContinue || saving}>
          {saving ? t('quiz.saving') : step === TOTAL_STEPS - 1 ? t('quiz.finish') : t('quiz.continueBtn')}
        </button>
      </div>
    </div>
  );
}

export default StyleQuizPage;
