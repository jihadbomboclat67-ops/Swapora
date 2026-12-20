import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from './api.js';
import { createTranslator, detectLanguage } from './i18n.js';

const FALLBACK_CATEGORIES = [
  'clothing', 'shoes', 'electronics', 'furniture', 'home_garden', 'toys', 'sports',
  'books', 'accessories', 'collectibles', 'beauty', 'vehicles', 'other'
];
const FALLBACK_CONDITIONS = ['new', 'like_new', 'good', 'fair', 'used'];

const AppContext = createContext(null);

function readBag() {
  try {
    const raw = localStorage.getItem('swapora_bag');
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((item) => item && item.id) : [];
  } catch (err) {
    return [];
  }
}

export function AppProvider({ children }) {
  const [config, setConfig] = useState({
    paymentsEnabled: false,
    webhooksEnabled: false,
    emailEnabled: false,
    translationEnabled: false,
    platformFeePercent: 10,
    currency: 'USD',
    categories: FALLBACK_CATEGORIES,
    conditions: FALLBACK_CONDITIONS,
    languages: ['en', 'nl', 'fr', 'de', 'es', 'it', 'pt', 'pl']
  });
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [summary, setSummary] = useState({ unreadMessages: 0, unreadNotifications: 0, wishlistCount: 0 });
  const [language, setLanguageState] = useState(() => detectLanguage());
  const [bag, setBag] = useState(readBag);
  const [toasts, setToasts] = useState([]);
  const toastId = useRef(0);

  const t = useMemo(() => createTranslator(language), [language]);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback((message, tone = 'success') => {
    if (!message) return;
    toastId.current += 1;
    const id = toastId.current;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => dismissToast(id), 4200);
  }, [dismissToast]);

  const refreshSummary = useCallback(async () => {
    try {
      const data = await api('/me/summary');
      setSummary(data);
    } catch (err) {
      // Unauthenticated or transient failure: keep previous counters.
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    api('/config')
      .then((data) => {
        if (!cancelled && data) {
          setConfig((prev) => ({
            ...prev,
            ...data,
            categories: Array.isArray(data.categories) ? data.categories : prev.categories,
            conditions: Array.isArray(data.conditions) ? data.conditions : prev.conditions
          }));
        }
      })
      .catch(() => {})
      .finally(() => {});
    api('/auth/me')
      .then((data) => {
        if (cancelled) return;
        const nextUser = data && data.user ? data.user : null;
        setUser(nextUser);
        if (nextUser && nextUser.preferredLanguage) {
          let stored = null;
          try { stored = localStorage.getItem('swapora_lang'); } catch (err) { stored = null; }
          if (!stored) {
            setLanguageState(nextUser.preferredLanguage);
            try { localStorage.setItem('swapora_lang', nextUser.preferredLanguage); } catch (err) { /* ignore */ }
          }
        }
      })
      .catch(() => { if (!cancelled) setUser(null); })
      .finally(() => { if (!cancelled) setAuthLoading(false); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!user) {
      setSummary({ unreadMessages: 0, unreadNotifications: 0, wishlistCount: 0 });
      return undefined;
    }
    refreshSummary();
    const timer = window.setInterval(refreshSummary, 60000);
    const onFocus = () => refreshSummary();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [user, refreshSummary]);

  useEffect(() => {
    try { localStorage.setItem('swapora_bag', JSON.stringify(bag)); } catch (err) { /* ignore */ }
  }, [bag]);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = useCallback((next) => {
    setLanguageState(next);
    try { localStorage.setItem('swapora_lang', next); } catch (err) { /* ignore */ }
    if (user) {
      api('/auth/me', { method: 'PATCH', body: { preferredLanguage: next } })
        .then((data) => { if (data && data.user) setUser(data.user); })
        .catch(() => {});
    }
  }, [user]);

  const logout = useCallback(async () => {
    try { await api('/auth/logout', { method: 'POST' }); } catch (err) { /* ignore */ }
    setUser(null);
    setSummary({ unreadMessages: 0, unreadNotifications: 0, wishlistCount: 0 });
  }, []);

  const addToBag = useCallback((listing) => {
    if (!listing) return;
    setBag((prev) => {
      if (prev.some((item) => item.id === listing.id)) return prev;
      return [
        ...prev,
        {
          id: listing.id,
          title: listing.title,
          priceCents: listing.priceCents,
          currency: listing.currency || 'USD',
          coverImage: listing.coverImage || null,
          condition: listing.condition,
          location: listing.location,
          sellerUsername: listing.seller ? listing.seller.username : listing.sellerUsername || ''
        }
      ];
    });
  }, []);

  const removeFromBag = useCallback((id) => {
    setBag((prev) => prev.filter((item) => Number(item.id) !== Number(id)));
  }, []);

  const clearBag = useCallback(() => setBag([]), []);

  const value = useMemo(() => ({
    config,
    user,
    setUser,
    authLoading,
    summary,
    refreshSummary,
    language,
    setLanguage,
    t,
    notify,
    toasts,
    dismissToast,
    bag,
    addToBag,
    removeFromBag,
    clearBag
  }), [
    config, user, authLoading, summary, refreshSummary, language, setLanguage, t,
    notify, toasts, dismissToast, bag, addToBag, removeFromBag, clearBag
  ]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

export function useAsync(loader, deps = []) {
  const [state, setState] = useState({ loading: true, error: null, data: null });
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const load = useCallback(async () => {
    setState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const data = await loaderRef.current();
      setState({ loading: false, error: null, data });
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      setState({ loading: false, error: err, data: null });
    }
  }, []);
  useEffect(() => {
    let active = true;
    setState((prev) => ({ ...prev, loading: true, error: null }));
    Promise.resolve()
      .then(() => loaderRef.current())
      .then((data) => { if (active) setState({ loading: false, error: null, data }); })
      .catch((err) => {
        if (!active || (err && err.name === 'AbortError')) return;
        setState({ loading: false, error: err, data: null });
      });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { ...state, reload: load, setData: (data) => setState((prev) => ({ ...prev, data })) };
}

export { ApiError };
