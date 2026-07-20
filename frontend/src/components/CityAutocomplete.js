import { useState, useRef, useEffect } from 'react';
import './CityAutocomplete.css';
import { useLanguage } from '../i18n';

// Reusable city autocomplete: lets the user type, shows real-world city matches
// (via /api/city-search, backed by Open-Meteo geocoding), and only commits a value
// when the user picks a suggestion from the dropdown.
function CityAutocomplete({ value, onChange, onSelect, placeholder, inputClassName, inputStyle }) {
  const { t } = useLanguage();
  const [query, setQuery] = useState(value || '');
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const debounceRef = useRef(null);
  const wrapRef = useRef(null);

  useEffect(() => { setQuery(value || ''); }, [value]);

  useEffect(() => {
    function handleClickOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  function handleInput(e) {
    const text = e.target.value;
    setQuery(text);
    onChange?.(text);
    setOpen(true);

    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (text.trim().length < 2) { setResults([]); return; }

    setLoading(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/city-search?query=${encodeURIComponent(text.trim())}`);
        const data = await res.json();
        setResults(Array.isArray(data.results) ? data.results : []);
      } catch { setResults([]); }
      setLoading(false);
    }, 300);
  }

  function pick(place) {
    setQuery(place.label);
    onChange?.(place.label);
    onSelect?.(place);
    setOpen(false);
    setResults([]);
  }

  return (
    <div className="city-ac-wrap" ref={wrapRef}>
      <input
        className={inputClassName}
        style={inputStyle}
        value={query}
        onChange={handleInput}
        onFocus={() => query.trim().length >= 2 && setOpen(true)}
        placeholder={placeholder}
        autoComplete="off"
      />
      {open && query.trim().length >= 2 && (
        <div className="city-ac-dropdown">
          {loading && <div className="city-ac-empty">{t('cityAc.loading')}</div>}
          {!loading && results.length === 0 && <div className="city-ac-empty">{t('cityAc.noResults')}</div>}
          {!loading && results.map((r, i) => (
            <div key={i} className="city-ac-item" onClick={() => pick(r)}>
              <div className="city-ac-name">{r.name}</div>
              <div className="city-ac-sub">{[r.admin1, r.country].filter(Boolean).join(', ')}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default CityAutocomplete;
