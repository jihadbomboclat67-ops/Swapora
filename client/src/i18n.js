import en from './i18n/en.js';
import nl from './i18n/nl.js';
import fr from './i18n/fr.js';
import de from './i18n/de.js';
import es from './i18n/es.js';
import it from './i18n/it.js';
import pt from './i18n/pt.js';
import pl from './i18n/pl.js';

export const LANGUAGES = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'nl', label: 'Dutch', native: 'Nederlands' },
  { code: 'fr', label: 'French', native: 'Français' },
  { code: 'de', label: 'German', native: 'Deutsch' },
  { code: 'es', label: 'Spanish', native: 'Español' },
  { code: 'it', label: 'Italian', native: 'Italiano' },
  { code: 'pt', label: 'Portuguese', native: 'Português' },
  { code: 'pl', label: 'Polish', native: 'Polski' }
];

const DICTS = { en };
for (const [code, dict] of Object.entries({ nl, fr, de, es, it, pt, pl })) {
  DICTS[code] = { ...en, ...dict };
}

export function detectLanguage() {
  try {
    const stored = localStorage.getItem('swapora_lang');
    if (stored && DICTS[stored]) return stored;
  } catch (err) {
    // localStorage unavailable
  }
  const prefs = (typeof navigator !== 'undefined' && (navigator.languages || [navigator.language])) || [];
  for (const pref of prefs) {
    const code = String(pref || '').toLowerCase().split('-')[0];
    if (DICTS[code]) return code;
  }
  return 'en';
}

export function createTranslator(language) {
  const dict = DICTS[language] || DICTS.en;
  const t = (key, vars) => {
    let value = dict[key];
    if (value === undefined) value = en[key];
    if (value === undefined) return key;
    if (vars && typeof vars === 'object') {
      return String(value).replace(/\{\{(\w+)\}\}/g, (_, name) => (vars[name] !== undefined ? String(vars[name]) : ''));
    }
    return value;
  };
  t.language = language;
  t.dict = dict;
  return t;
}

export function formatMoney(cents, currency = 'USD', language = 'en') {
  const amount = Number(cents || 0) / 100;
  try {
    return new Intl.NumberFormat(language || 'en', { style: 'currency', currency: currency || 'USD' }).format(amount);
  } catch (err) {
    return `${(currency || 'USD')} ${amount.toFixed(2)}`;
  }
}

export function formatDate(iso, language = 'en') {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(language || 'en', { year: 'numeric', month: 'short', day: 'numeric' }).format(date);
  } catch (err) {
    return date.toLocaleDateString();
  }
}

export function formatRelative(iso, language = 'en') {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffSec = Math.round((Date.now() - date.getTime()) / 1000);
  const rtf = typeof Intl !== 'undefined' && Intl.RelativeTimeFormat
    ? new Intl.RelativeTimeFormat(language || 'en', { numeric: 'auto' })
    : null;
  const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
  for (const [unit, sec] of units) {
    if (Math.abs(diffSec) >= sec) {
      const value = Math.round(diffSec / sec);
      return rtf ? rtf.format(-value, unit) : formatDate(iso, language);
    }
  }
  return rtf ? rtf.format(0, 'minute') : formatDate(iso, language);
}

export function formatDateTime(iso, language = 'en') {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(language || 'en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date);
  } catch (err) {
    return date.toLocaleString();
  }
}
