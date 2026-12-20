import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../AppContext.jsx';
import { formatMoney, formatDate, formatRelative } from '../i18n.js';
import { api } from '../api.js';
import { Icon } from '../icons.jsx';

export function Avatar({ user, size = 40, className = '' }) {
  if (!user) return null;
  const name = user.username || user.fullName || '?';
  const style = { width: size, height: size, minWidth: size, fontSize: Math.max(12, size * 0.38) };
  return (
    <span className={`avatar ${className}`} style={style} aria-hidden="true">
      {user.avatar ? (
        <img src={user.avatar} alt="" loading="lazy" />
      ) : (
        <span className="avatar-fallback">{String(name).slice(0, 1).toUpperCase()}</span>
      )}
    </span>
  );
}

export function Stars({ rating, reviewCount = 0, size = 14, showValue = true }) {
  const { t } = useApp();
  const value = Number(rating || 0);
  return (
    <span className="rating" aria-label={rating ? `${value} / 5` : t('general_noRating')}>
      <span className="stars" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((n) => (
          <Icon key={n} name="star" size={size} className={n <= Math.round(value) ? 'star filled' : 'star'} />
        ))}
      </span>
      {rating && showValue ? <span className="rating-value">{value.toFixed(1)}</span> : null}
      {reviewCount > 0 ? <span className="rating-count">({reviewCount})</span> : null}
    </span>
  );
}

export function Spinner({ label }) {
  return (
    <span className="spinner-wrap" role="status">
      <span className="spinner" aria-hidden="true" />
      {label ? <span>{label}</span> : null}
    </span>
  );
}

export function PageLoader({ label }) {
  const { t } = useApp();
  return (
    <div className="page-loader">
      <Spinner label={label || t('general_loading')} />
    </div>
  );
}

export function EmptyState({ icon = 'package', title, text, action, secondaryAction }) {
  return (
    <div className="empty-state">
      <span className="empty-icon"><Icon name={icon} size={28} /></span>
      <h3>{title}</h3>
      {text ? <p>{text}</p> : null}
      {action ? <div className="empty-actions">{action}{secondaryAction}</div> : null}
    </div>
  );
}

export function ErrorNotice({ error, onRetry }) {
  const { t } = useApp();
  if (!error) return null;
  const message = typeof error === 'string' ? error : (error.message || t('general_error_generic'));
  return (
    <div className="notice notice-error" role="alert">
      <Icon name="alert" size={18} />
      <span>{message}</span>
      {onRetry ? (
        <button type="button" className="btn-link" onClick={onRetry}>
          <Icon name="refresh" size={14} /> {t('general_retry')}
        </button>
      ) : null}
    </div>
  );
}

export function Banner({ tone = 'info', icon = 'info', title, children, action }) {
  return (
    <div className={`notice notice-${tone}`}>
      <Icon name={icon} size={18} />
      <div className="notice-body">
        {title ? <strong>{title}</strong> : null}
        {children ? <div>{children}</div> : null}
      </div>
      {action || null}
    </div>
  );
}

export function Price({ cents, currency = 'USD', className = '' }) {
  const { language } = useApp();
  return <span className={`price ${className}`}>{formatMoney(cents, currency, language)}</span>;
}

export function ConditionBadge({ condition }) {
  const { t } = useApp();
  return <span className={`cond-badge cond-${condition}`}>{t(`cond_${condition}`)}</span>;
}

export function CategoryBadge({ category }) {
  const { t } = useApp();
  return <span className="cat-badge">{t(`cat_${category}`)}</span>;
}

export function Pagination({ page = 1, pages = 1, onChange }) {
  const { t } = useApp();
  if (pages <= 1) return null;
  const current = Math.min(Math.max(1, page), pages);
  const nums = [];
  const start = Math.max(1, current - 2);
  const end = Math.min(pages, current + 2);
  for (let i = start; i <= end; i += 1) nums.push(i);
  return (
    <nav className="pagination" aria-label="Pagination">
      <button type="button" className="icon-btn" disabled={current <= 1} onClick={() => onChange(current - 1)} aria-label={t('general_prev')}>
        <Icon name="chevronLeft" size={18} />
      </button>
      {start > 1 ? <button type="button" className="page-btn" onClick={() => onChange(1)}>1</button> : null}
      {start > 2 ? <span className="page-ellipsis">…</span> : null}
      {nums.map((n) => (
        <button key={n} type="button" className={`page-btn ${n === current ? 'active' : ''}`} onClick={() => onChange(n)} aria-current={n === current ? 'page' : undefined}>
          {n}
        </button>
      ))}
      {end < pages - 1 ? <span className="page-ellipsis">…</span> : null}
      {end < pages ? <button type="button" className="page-btn" onClick={() => onChange(pages)}>{pages}</button> : null}
      <button type="button" className="icon-btn" disabled={current >= pages} onClick={() => onChange(current + 1)} aria-label={t('general_next')}>
        <Icon name="chevronRight" size={18} />
      </button>
    </nav>
  );
}

export function Modal({ title, onClose, children, wide = false, footer = null }) {
  const { t } = useApp();
  const ref = useRef(null);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (ref.current) ref.current.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <div className="modal-header">
          <h3>{title}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('general_close')}>
            <Icon name="close" size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-footer">{footer}</div> : null}
      </div>
    </div>
  );
}

export function ProductCard({ listing, onWishChange, onRemoved, showStatus = false }) {
  const { t, language, user, refreshSummary, notify, addToBag, bag } = useApp();
  const navigate = useNavigate();
  const [wish, setWish] = useState(Boolean(listing.isWishlisted));
  const [busy, setBusy] = useState(false);
  const [following, setFollowing] = useState(Boolean(listing.isFollowing));
  const [followBusy, setFollowBusy] = useState(false);

  useEffect(() => { setWish(Boolean(listing.isWishlisted)); }, [listing.isWishlisted]);
  useEffect(() => { setFollowing(Boolean(listing.isFollowing)); }, [listing.isFollowing]);

  const inBag = bag.some((item) => Number(item.id) === Number(listing.id));

  async function toggleWish(e) {
    e.preventDefault();
    e.stopPropagation();
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(`/listing/${listing.id}`)}`);
      return;
    }
    setBusy(true);
    try {
      const data = await api(`/listings/${listing.id}/wishlist`, { method: 'POST' });
      setWish(Boolean(data.wishlisted));
      refreshSummary();
      if (onWishChange) onWishChange(listing.id, data.wishlisted);
      if (!data.wishlisted && onRemoved) onRemoved(listing.id);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function toggleFollow(e) {
    e.preventDefault();
    e.stopPropagation();
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(`/shop/${listing.seller.username}`)}`);
      return;
    }
    setFollowBusy(true);
    try {
      const data = await api(`/sellers/${encodeURIComponent(listing.seller.username)}/follow`, { method: 'POST' });
      setFollowing(Boolean(data.following));
      notify(data.following ? t('general_followed') : t('general_unfollowed'));
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setFollowBusy(false);
    }
  }

  function addBag(e) {
    e.preventDefault();
    e.stopPropagation();
    if (inBag) return;
    addToBag(listing);
    notify(t('product_inBag'));
  }

  const statusKey = listing.status && listing.status !== 'active' ? `product_${listing.status}` : null;

  return (
    <Link to={`/listing/${listing.id}`} className="product-card">
      <div className="product-media">
        {listing.coverImage ? (
          <img src={listing.coverImage} alt={listing.title} loading="lazy" />
        ) : (
          <span className="product-placeholder"><Icon name="camera" size={26} /></span>
        )}
        <span className="product-cond"><ConditionBadge condition={listing.condition} /></span>
        {showStatus && statusKey ? <span className={`status-ribbon status-${listing.status}`}>{t(statusKey)}</span> : null}
        <button
          type="button"
          className={`wish-btn ${wish ? 'active' : ''}`}
          onClick={toggleWish}
          disabled={busy}
          aria-label={wish ? t('product_inWishlist') : t('product_addWishlist')}
          aria-pressed={wish}
        >
          <Icon name="heart" size={18} />
        </button>
        {listing.status === 'active' ? (
          <button
            type="button"
            className={`bag-quick ${inBag ? 'in' : ''}`}
            onClick={addBag}
            aria-label={inBag ? t('product_inBag') : t('product_addBag')}
            title={inBag ? t('product_inBag') : t('product_addBag')}
          >
            <Icon name={inBag ? 'check' : 'bag'} size={16} />
          </button>
        ) : null}
      </div>
      <div className="product-body">
        <div className="product-price-row">
          <Price cents={listing.priceCents} currency={listing.currency} />
          {listing.likeCount > 0 ? (
            <span className="likes-count"><Icon name="heart" size={12} /> {listing.likeCount}</span>
          ) : null}
        </div>
        <h3 className="product-title">{listing.title}</h3>
        <div className="product-meta">
          <span className="meta-item"><Icon name="pin" size={13} /> {listing.location}</span>
        </div>
        <div className="product-seller">
          <span className="seller-line" onClick={(e) => { e.preventDefault(); e.stopPropagation(); navigate(`/shop/${listing.seller.username}`); }}>
            <Avatar user={{ ...listing.seller, username: listing.seller.username, avatar: listing.seller.avatar }} size={22} />
            <span className="seller-name">{listing.seller.username}</span>
          </span>
          {listing.seller.reviewCount > 0 ? (
            <span className="mini-rating"><Icon name="star" size={12} /> {Number(listing.seller.rating || 0).toFixed(1)}</span>
          ) : (
            <button type="button" className="follow-mini" onClick={toggleFollow} disabled={followBusy || listing.isOwner || (user && Number(user.id) === Number(listing.seller.id))}>
              {following ? t('general_following') : t('general_follow')}
            </button>
          )}
        </div>
        {listing.createdAt ? <span className="product-age">{formatRelative(listing.createdAt, language)}</span> : null}
      </div>
    </Link>
  );
}

export function ProductGrid({ items, ...rest }) {
  return (
    <div className="product-grid">
      {items.map((item) => <ProductCard key={item.id} listing={item} {...rest} />)}
    </div>
  );
}

export function Section({ title, subtitle, action, children, className = '' }) {
  return (
    <section className={`home-section ${className}`}>
      <div className="section-heading">
        <div>
          <h2>{title}</h2>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>
        {action || null}
      </div>
      {children}
    </section>
  );
}

export function Tabs({ tabs, active, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={active === tab.id}
          className={`tab ${active === tab.id ? 'active' : ''}`}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
          {tab.count !== undefined ? <span className="tab-count">{tab.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function RequireAuth({ children, admin = false }) {
  const { user, authLoading, t } = useApp();
  const location = window.location.pathname + window.location.search;
  if (authLoading) return <PageLoader />;
  if (!user) {
    window.location.replace(`/login?next=${encodeURIComponent(location)}`);
    return <PageLoader />;
  }
  if (admin && user.role !== 'admin') {
    return (
      <div className="page narrow-page">
        <EmptyState icon="shield" title={t('admin_only')} action={<Link className="btn btn-primary" to="/">{t('how_browse') || t('browse')}</Link>} />
      </div>
    );
  }
  return children;
}

export function VerifiedGate({ children, actionLabel }) {
  const { user, t } = useApp();
  if (!user || user.emailVerified) return children;
  return (
    <div className="page narrow-page">
      <div className="card gate-card">
        <span className="empty-icon"><Icon name="shield" size={28} /></span>
        <h2>{t('general_verifyNeeded')}</h2>
        <p>{t('auth_verifySent')}</p>
        <Link className="btn btn-primary" to="/verify">{actionLabel || t('general_verifyGo')}</Link>
      </div>
    </div>
  );
}

export { Link, formatDate, formatRelative, formatMoney };
