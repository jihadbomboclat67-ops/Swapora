import { useState, useEffect, useRef } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useApp } from '../AppContext.jsx';
import { LANGUAGES } from '../i18n.js';
import { Icon } from '../icons.jsx';
import { Logo } from '../Logo.jsx';
import { Avatar, ConditionBadge as _unused } from './ui.jsx';

const CATEGORIES = [
  'clothing', 'shoes', 'electronics', 'furniture', 'home_garden', 'toys', 'sports',
  'books', 'accessories', 'collectibles', 'beauty', 'vehicles', 'other'
];

function Toasts() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="toast-stack" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast toast-${toast.tone || 'info'}`}>
          <Icon name={toast.tone === 'error' ? 'info' : 'check'} size={17} />
          <span>{toast.message}</span>
          <button type="button" onClick={() => dismissToast(toast.id)} aria-label="Close">
            <Icon name="plus" size={15} style={{ transform: 'rotate(45deg)' }} />
          </button>
        </div>
      ))}
    </div>
  );
}

function LanguageMenu() {
  const { language, setLanguage, t } = useApp();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const current = LANGUAGES.find((l) => l.code === language) || LANGUAGES[0];
  return (
    <div className="menu-wrap" ref={ref}>
      <button type="button" className="icon-btn lang-trigger" onClick={() => setOpen((v) => !v)} aria-label={t('language')} aria-expanded={open}>
        <Icon name="globe" size={18} />
        <span className="lang-code">{current.code.toUpperCase()}</span>
        <Icon name="chevronDown" size={13} />
      </button>
      {open ? (
        <div className="dropdown lang-dropdown">
          <div className="dropdown-title">{t('language')}</div>
          {LANGUAGES.map((lang) => (
            <button
              key={lang.code}
              type="button"
              className={`dropdown-item ${lang.code === language ? 'active' : ''}`}
              onClick={() => { setLanguage(lang.code); setOpen(false); }}
            >
              <span>{lang.flag || ''} {lang.native || lang.name}</span>
              {lang.code === language ? <Icon name="check" size={14} /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Header() {
  const { t, user, logout, summary, bag, config } = useApp();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [catOpen, setCatOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef(null);

  useEffect(() => {
    const close = (e) => { if (profileRef.current && !profileRef.current.contains(e.target)) setProfileOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  function submitSearch(e) {
    e.preventDefault();
    const value = q.trim();
    navigate(value ? `/search?q=${encodeURIComponent(value)}` : '/browse');
    setMobileOpen(false);
  }

  async function handleLogout() {
    await logout();
    setProfileOpen(false);
    setMobileOpen(false);
    navigate('/');
  }

  return (
    <header className="site-header">
      <div className="header-top">
        <div className="container header-inner">
          <button type="button" className="mobile-menu-btn" onClick={() => setMobileOpen((v) => !v)} aria-label={t('nav_all_categories')}>
            <Icon name={mobileOpen ? 'chevronLeft' : 'search'} size={22} />
          </button>
          <Logo />
          <form className="header-search" onSubmit={submitSearch} role="search">
            <Icon name="search" size={18} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('searchPlaceholder')}
              aria-label={t('search')}
            />
            <button type="submit" className="search-submit">{t('search')}</button>
          </form>
          <div className="header-actions">
            <div className="menu-wrap desktop-only" ref={undefined}>
              <button type="button" className="nav-link-btn" onClick={() => setCatOpen((v) => !v)}>
                {t('categories')} <Icon name="chevronDown" size={13} />
              </button>
              {catOpen ? (
                <div className="dropdown categories-dropdown" onMouseLeave={() => setCatOpen(false)}>
                  {CATEGORIES.map((slug) => (
                    <Link key={slug} to={`/category/${slug}`} className="dropdown-item" onClick={() => setCatOpen(false)}>
                      {t(`cat_${slug}`)}
                    </Link>
                  ))}
                </div>
              ) : null}
            </div>
            <LanguageMenu />
            <Link to="/wishlist" className="icon-btn desktop-only" aria-label={t('wishlist')} title={t('wishlist')}>
              <Icon name="heart" size={20} />
            </Link>
            <Link to="/bag" className="icon-btn" aria-label={t('bag')} title={t('bag')}>
              <Icon name="bag" size={20} />
              {bag.length ? <span className="badge-dot">{bag.length}</span> : null}
            </Link>
            {user ? (
              <>
                <Link to="/messages" className="icon-btn desktop-only" aria-label={t('messages')} title={t('messages')}>
                  <Icon name="message" size={20} />
                  {summary.unreadMessages ? <span className="badge-dot">{summary.unreadMessages}</span> : null}
                </Link>
                <Link to="/notifications" className="icon-btn desktop-only" aria-label={t('notifications')} title={t('notifications')}>
                  <Icon name="bell" size={20} />
                  {summary.unreadNotifications ? <span className="badge-dot">{summary.unreadNotifications}</span> : null}
                </Link>
                <div className="menu-wrap" ref={profileRef}>
                  <button type="button" className="profile-trigger" onClick={() => setProfileOpen((v) => !v)} aria-label={t('profile')}>
                    <Avatar user={user} size={34} />
                    <Icon name="chevronDown" size={13} />
                  </button>
                  {profileOpen ? (
                    <div className="dropdown profile-dropdown">
                      <div className="dropdown-user">
                        <Avatar user={user} size={40} />
                        <div>
                          <strong>{user.username}</strong>
                          <small>{user.email}</small>
                        </div>
                      </div>
                      <Link to="/dashboard" className="dropdown-item" onClick={() => setProfileOpen(false)}><Icon name="eye" size={16} /> {t('dashboard')}</Link>
                      <Link to={`/shop/${user.username}`} className="dropdown-item" onClick={() => setProfileOpen(false)}><Icon name="user" size={16} /> {t('shop')}</Link>
                      <Link to="/offers" className="dropdown-item" onClick={() => setProfileOpen(false)}><Icon name="star" size={16} /> {t('offers')}</Link>
                      <Link to="/orders" className="dropdown-item" onClick={() => setProfileOpen(false)}><Icon name="bag" size={16} /> {t('orders')}</Link>
                      <Link to="/wallet" className="dropdown-item" onClick={() => setProfileOpen(false)}><Icon name="wallet" size={16} /> {t('wallet')}</Link>
                      <Link to="/settings" className="dropdown-item" onClick={() => setProfileOpen(false)}><Icon name="user" size={16} /> {t('settings')}</Link>
                      {user.role === 'admin' ? <Link to="/admin" className="dropdown-item" onClick={() => setProfileOpen(false)}><Icon name="shield" size={16} /> {t('admin')}</Link> : null}
                      <button type="button" className="dropdown-item danger" onClick={handleLogout}><Icon name="arrowRight" size={16} /> {t('logout')}</button>
                    </div>
                  ) : null}
                </div>
              </>
            ) : (
              <>
                <Link to="/login" className="btn btn-ghost btn-sm desktop-only">{t('login')}</Link>
                <Link to="/register" className="btn btn-primary btn-sm">{t('signup')}</Link>
              </>
            )}
            <Link to="/sell" className="btn btn-primary btn-sm sell-btn"><Icon name="plus" size={16} /> {t('sell')}</Link>
          </div>
        </div>
      </div>

      <div className="header-cats desktop-only">
        <div className="container header-cats-inner">
          <Link to="/browse" className="cat-link"><Icon name="search" size={15} /> {t('browse')}</Link>
          {CATEGORIES.map((slug) => (
            <Link key={slug} to={`/category/${slug}`} className="cat-link">{t(`cat_${slug}`)}</Link>
          ))}
          <Link to="/how-it-works" className="cat-link">{t('how_title')}</Link>
        </div>
      </div>

      {mobileOpen ? (
        <div className="mobile-panel">
          <form className="mobile-search" onSubmit={submitSearch}>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('searchPlaceholder')} />
            <button type="submit" className="btn btn-primary btn-sm">{t('search')}</button>
          </form>
          <div className="mobile-cats">
            {CATEGORIES.map((slug) => (
              <Link key={slug} to={`/category/${slug}`} className="chip" onClick={() => setMobileOpen(false)}>{t(`cat_${slug}`)}</Link>
            ))}
          </div>
          {user ? (
            <div className="mobile-links">
              <Link to="/dashboard" onClick={() => setMobileOpen(false)}>{t('dashboard')}</Link>
              <Link to="/messages" onClick={() => setMobileOpen(false)}>{t('messages')}</Link>
              <Link to="/offers" onClick={() => setMobileOpen(false)}>{t('offers')}</Link>
              <Link to="/orders" onClick={() => setMobileOpen(false)}>{t('orders')}</Link>
              <Link to="/wallet" onClick={() => setMobileOpen(false)}>{t('wallet')}</Link>
              <Link to="/settings" onClick={() => setMobileOpen(false)}>{t('settings')}</Link>
              <button type="button" onClick={handleLogout}>{t('logout')}</button>
            </div>
          ) : (
            <div className="mobile-links">
              <Link to="/login" onClick={() => setMobileOpen(false)}>{t('login')}</Link>
              <Link to="/register" onClick={() => setMobileOpen(false)}>{t('signup')}</Link>
            </div>
          )}
        </div>
      ) : null}
      {config && config.payments === false ? null : null}
    </header>
  );
}

function Footer() {
  const { t } = useApp();
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div className="footer-brand">
          <Logo />
          <p>{t('footer_tagline')}</p>
          <p className="footer-real">{t('footer_real')}</p>
        </div>
        <div>
          <h4>{t('footer_explore')}</h4>
          <Link to="/browse">{t('browse')}</Link>
          <Link to="/search?sort=newest">{t('section_recent')}</Link>
          <Link to="/how-it-works">{t('footer_how')}</Link>
        </div>
        <div>
          <h4>{t('footer_sell')}</h4>
          <Link to="/sell">{t('dashboard')}</Link>
          <Link to="/dashboard">{t('dash_title')}</Link>
          <Link to="/wallet">{t('wallet')}</Link>
        </div>
        <div>
          <h4>{t('footer_account')}</h4>
          <Link to="/settings">{t('settings')}</Link>
          <Link to="/offers">{t('offers')}</Link>
          <Link to="/messages">{t('messages')}</Link>
        </div>
        <div>
          <h4>{t('footer_support')}</h4>
          <Link to="/how-it-works">{t('how_safety_title')}</Link>
          <Link to="/terms">{t('footer_terms')}</Link>
          <Link to="/privacy">{t('footer_privacy')}</Link>
        </div>
      </div>
      <div className="container footer-bottom">
        <span>{t('footer_trust1')}</span>
        <span>{t('footer_trust2')}</span>
        <span>{t('footer_trust3')}</span>
        <span>© {new Date().getFullYear()} SWAPORA. {t('footer_rights')}</span>
      </div>
    </footer>
  );
}

export default function Layout({ children }) {
  return (
    <div className="app-shell">
      <Header />
      <main className="app-main">{children}</main>
      <Footer />
      <Toasts />
    </div>
  );
}
