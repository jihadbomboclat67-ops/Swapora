import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../AppContext.jsx';
import { LANGUAGES, formatMoney, formatDate, formatRelative } from '../i18n.js';
import { Icon } from '../icons.jsx';
import {
  Avatar, Banner, ConditionBadge, EmptyState, ErrorNotice, PageLoader, ProductCard, Stars
} from '../components/ui.jsx';

function useData(loader, deps = []) {
  const [state, setState] = useState({ loading: true, error: null, data: null });
  const load = useCallback(() => {
    setState((prev) => ({ ...prev, loading: true, error: null }));
    let alive = true;
    loader().then((data) => alive && setState({ loading: false, error: null, data }))
      .catch((error) => alive && setState({ loading: false, error, data: null }));
    return () => { alive = false; };
  }, deps);
  useEffect(() => load(), [load]);
  return { ...state, reload: load };
}

/* ------------------------------------------------------------------ */
/* Dashboard                                                          */
/* ------------------------------------------------------------------ */

const STATUS_TABS = [
  { id: 'all', labelKey: 'general_all' },
  { id: 'active', labelKey: 'product_active' },
  { id: 'paused', labelKey: 'product_paused' },
  { id: 'sold', labelKey: 'product_sold' },
  { id: 'reserved', labelKey: 'product_reserved' }
];

export function DashboardPage() {
  const { t, notify, refreshSummary } = useApp();
  const { loading, error, data, reload } = useData(() => api('/me/dashboard'), []);
  const [tab, setTab] = useState('all');
  const [busyId, setBusyId] = useState(null);

  useEffect(() => { refreshSummary(); }, []);

  async function changeStatus(listing, status) {
    setBusyId(listing.id);
    try {
      await api(`/listings/${listing.id}/status`, { method: 'POST', body: { status } });
      notify(status === 'sold' ? t('sell_markSold') : status === 'paused' ? t('sell_pause') : t('sell_resume'));
      reload(); refreshSummary();
    } catch (err) { notify(err.message || t('general_error_generic'), 'danger'); } finally { setBusyId(null); }
  }

  async function removeListing(listing) {
    if (!window.confirm(t('sell_deleteConfirm'))) return;
    setBusyId(listing.id);
    try {
      await api(`/listings/${listing.id}`, { method: 'DELETE' });
      notify(t('sell_delete'));
      reload(); refreshSummary();
    } catch (err) { notify(err.message || t('general_error_generic'), 'danger'); } finally { setBusyId(null); }
  }

  if (loading && !data) return <PageLoader />;
  if (error) return <div className="page"><ErrorNotice error={error} onRetry={reload} /></div>;

  const counts = data?.counts || {};
  const recent = data?.recent || [];
  const wallet = data?.wallet || {};
  const stats = data?.stats || {};
  const filtered = tab === 'all' ? recent : recent.filter((l) => l.status === tab);
  const statsCards = [
    { icon: 'package', label: t('dash_total'), value: Object.values(counts).reduce((a, b) => a + b, 0), accent: 'purple' },
    { icon: 'tag', label: t('dash_active'), value: counts.active || 0, accent: 'green' },
    { icon: 'eye', label: t('dash_views'), value: data?.totalViews || 0, accent: 'blue' },
    { icon: 'shopping-bag', label: t('dash_paidSales'), value: stats.paidSalesCount || 0, accent: 'amber' }
  ];

  return (
    <div className="page dashboard-page">
      <div className="page-head">
        <div>
          <span className="eyebrow"><span className="eyebrow-dot" /> {t('dashboard')}</span>
          <h1>{t('dash_title')}</h1>
          <p className="muted">{t('dash_sub')}</p>
        </div>
        <Link to="/sell" className="btn btn-primary"><Icon name="plus" size={17} /> {t('sell')}</Link>
      </div>

      <div className="stat-grid">
        {statsCards.map((s) => (
          <div className={`card stat-card accent-${s.accent}`} key={s.label}>
            <span className="stat-icon"><Icon name={s.icon} size={21} /></span>
            <span className="muted small">{s.label}</span>
            <strong className="stat-value">{s.value}</strong>
          </div>
        ))}
        <div className="card stat-card accent-amber">
          <span className="stat-icon"><Icon name="dollar" size={21} /></span>
          <span className="muted small">{t('dash_revenue')}</span>
          <strong className="stat-value">{formatMoney(stats.revenueCents || 0)}</strong>
        </div>
        <div className="card stat-card accent-purple">
          <span className="stat-icon"><Icon name="wallet" size={21} /></span>
          <span className="muted small">{t('dash_balance')}</span>
          <strong className="stat-value">{formatMoney(wallet.balanceCents || 0)}</strong>
          <Link to="/wallet" className="link-more">{t('dash_wallet')} <Icon name="arrow-right" size={13} /></Link>
        </div>
      </div>

      <div className="panel-head">
        <h2>{t('sell_myListings')}</h2>
        <div className="chips">
          {STATUS_TABS.map((item) => (
            <button key={item.id} type="button" className={`chip ${tab === item.id ? 'active' : ''}`} onClick={() => setTab(item.id)}>
              {t(item.labelKey)}{item.id !== 'all' ? ` · ${counts[item.id] || 0}` : ` · ${recent.length}`}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon="package" title={t('sell_empty')} text={t('sell_sub')} action={<Link to="/sell" className="btn btn-primary">{t('sell_start')}</Link>} />
      ) : (
        <div className="card listing-table">
          {filtered.map((listing) => (
            <div className="listing-row" key={listing.id}>
              <div className="listing-row-thumb">
                {listing.coverImage ? <img src={listing.coverImage} alt="" /> : <span className="product-placeholder"><Icon name="image" size={22} /></span>}
              </div>
              <div className="listing-row-main">
                <Link to={`/listing/${listing.id}`} className="listing-row-title">{listing.title}</Link>
                <div className="listing-row-meta">
                  <span className="price">{formatMoney(listing.priceCents, listing.currency)}</span>
                  <span className={`badge badge-status status-${listing.status}`}>
                    {t(listing.status === 'active' ? 'product_active' : listing.status === 'paused' ? 'product_paused' : listing.status === 'sold' ? 'product_sold' : 'product_reserved')}
                  </span>
                  <span className="muted small"><Icon name="eye" size={13} /> {listing.views || 0}</span>
                </div>
              </div>
              <div className="listing-row-actions">
                {listing.status === 'active' ? (
                  <>
                    <button type="button" className="btn btn-soft btn-sm" disabled={busyId === listing.id} onClick={() => changeStatus(listing, 'paused')}><Icon name="pause" size={14} /> {t('sell_pause')}</button>
                    <button type="button" className="btn btn-soft btn-sm" disabled={busyId === listing.id} onClick={() => changeStatus(listing, 'sold')}><Icon name="check" size={14} /> {t('sell_markSold')}</button>
                  </>
                ) : null}
                {listing.status === 'paused' || listing.status === 'reserved' ? (
                  <button type="button" className="btn btn-soft btn-sm" disabled={busyId === listing.id} onClick={() => changeStatus(listing, 'active')}><Icon name="play" size={14} /> {t('sell_resume')}</button>
                ) : null}
                {listing.status !== 'sold' ? <Link to={`/edit/${listing.id}`} className="btn btn-outline btn-sm"><Icon name="edit" size={14} /> {t('sell_edit')}</Link> : null}
                <button type="button" className="btn btn-ghost btn-sm text-danger" disabled={busyId === listing.id} onClick={() => removeListing(listing)} aria-label={t('sell_delete')}><Icon name="trash" size={15} /></button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Bag                                                                */
/* ------------------------------------------------------------------ */

export function BagPage() {
  const { t, bag, removeFromBag, clearBag } = useApp();
  const subtotal = bag.reduce((sum, item) => sum + Number(item.priceCents || 0), 0);
  const currency = bag[0]?.currency || 'USD';

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <span className="eyebrow"><span className="eyebrow-dot" /> {t('bag')}</span>
          <h1>{t('bag')}</h1>
          <p className="muted">{bag.length === 1 ? `1 ${t('orders_item')}` : `${bag.length}`}</p>
        </div>
        {bag.length > 0 ? <button type="button" className="btn btn-ghost btn-sm" onClick={clearBag}>{t('general_cancel')} · {t('bag')}</button> : null}
      </div>
      {bag.length === 0 ? (
        <EmptyState icon="shopping-bag" title={`${t('bag')} · ${t('empty_trending')}`} text={t('heroTagline')} action={<Link to="/browse" className="btn btn-primary">{t('browse')}</Link>} />
      ) : (
        <div className="bag-layout">
          <div className="bag-list">
            {bag.map((item) => (
              <article className="card bag-item" key={item.id}>
                <Link to={`/listing/${item.id}`} className="bag-thumb">
                  {item.coverImage ? <img src={item.coverImage} alt={item.title} /> : <span className="product-placeholder"><Icon name="image" size={24} /></span>}
                </Link>
                <div className="bag-info">
                  <Link to={`/listing/${item.id}`} className="bag-title">{item.title}</Link>
                  <span className="muted small">{item.seller?.username ? `@${item.seller.username}` : ''}</span>
                  {item.condition ? <ConditionBadge condition={item.condition} /> : null}
                </div>
                <span className="price bag-price">{formatMoney(item.priceCents, item.currency)}</span>
                <button type="button" className="icon-btn" onClick={() => removeFromBag(item.id)} aria-label={t('general_cancel')}><Icon name="x" size={17} /></button>
              </article>
            ))}
          </div>
          <aside className="card bag-summary">
            <h2>{t('orders_title')}</h2>
            <div className="summary-row"><span>{t('orders_item')}</span><span>{bag.length}</span></div>
            <div className="summary-row summary-total"><span>{t('orders_total')}</span><strong>{formatMoney(subtotal, currency)}</strong></div>
            <Link to={`/checkout?listing=${bag[0].id}`} className="btn btn-primary btn-lg btn-block"><Icon name="lock" size={17} /> {t('orders_checkoutTitle')}</Link>
            <p className="muted small center">{t('heroSecureText')}</p>
            <Link to="/browse" className="btn btn-ghost btn-block">{t('startExploring')}</Link>
          </aside>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Wishlist                                                           */
/* ------------------------------------------------------------------ */

export function WishlistPage() {
  const { t } = useApp();
  const { loading, error, data, reload } = useData(() => api('/me/wishlist'), []);
  const items = data?.items || data?.listings || [];
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <span className="eyebrow"><span className="eyebrow-dot" /> {t('wishlist')}</span>
          <h1>{t('wishlist')}</h1>
          <p className="muted">{t('heroTagline')}</p>
        </div>
      </div>
      {loading ? <PageLoader /> : error ? <ErrorNotice error={error} onRetry={reload} /> : items.length === 0 ? (
        <EmptyState icon="heart" title={t('wishlist')} text={t('heroTagline')} action={<Link to="/browse" className="btn btn-primary">{t('browse')}</Link>} />
      ) : (
        <div className="product-grid">
          {items.map((item) => <ProductCard key={item.id} listing={item} showStatus />)}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Notifications                                                      */
/* ------------------------------------------------------------------ */

const NOTIF_KEYS = {
  new_follower: 'notif_new_follower', follower: 'notif_new_follower',
  offer_received: 'notif_offer_received', offer_accepted: 'notif_offer_accepted',
  offer_rejected: 'notif_offer_rejected', counter_offer: 'notif_counter_offer',
  order_completed: 'notif_order_completed', review_received: 'notif_review_received',
  payout_requested: 'notif_payout_requested', payout_paid: 'notif_payout_paid',
  payout_rejected: 'notif_payout_rejected', message: 'notif_message'
};

export function NotificationsPage() {
  const { t, navigate: _n, notify, refreshSummary } = useApp();
  const navigate = useNavigate();
  const { loading, error, data, reload } = useData(() => api('/notifications'), []);
  const items = data?.notifications || data?.items || [];
  const unread = items.filter((n) => !n.readAt).length;

  useEffect(() => { refreshSummary(); }, []);

  async function open(item) {
    if (!item.readAt) {
      try { await api('/notifications/read', { method: 'POST', body: { id: item.id } }); } catch { /* keep navigation working */ }
      reload(); refreshSummary();
    }
    if (item.link) navigate(item.link);
  }

  async function markAll() {
    try {
      await api('/notifications/read', { method: 'POST', body: {} });
      notify(t('notif_markAll'));
      reload(); refreshSummary();
    } catch (err) { notify(err.message || t('general_error_generic'), 'danger'); }
  }

  return (
    <div className="page narrow-page">
      <div className="page-head">
        <div>
          <span className="eyebrow"><span className="eyebrow-dot" /> {t('notifications')}</span>
          <h1>{t('notif_title')}</h1>
          <p className="muted">{unread > 0 ? `${unread} · ${t('notif_unread')}` : t('notif_title')}</p>
        </div>
        {unread > 0 ? <button type="button" className="btn btn-outline btn-sm" onClick={markAll}><Icon name="check" size={15} /> {t('notif_markAll')}</button> : null}
      </div>
      {loading ? <PageLoader /> : error ? <ErrorNotice error={error} onRetry={reload} /> : items.length === 0 ? (
        <EmptyState icon="bell" title={t('notif_empty')} text={t('notif_title')} />
      ) : (
        <div className="card notif-list">
          {items.map((item) => {
            const key = NOTIF_KEYS[item.type];
            const title = key && item.type !== 'message' ? t(key) : item.title;
            return (
              <button type="button" key={item.id} className={`notif-item ${item.readAt ? '' : 'unread'}`} onClick={() => open(item)}>
                <span className="notif-icon"><Icon name={item.type === 'message' ? 'message' : item.type?.includes('offer') ? 'tag' : item.type?.includes('payout') || item.type?.includes('order') ? 'wallet' : 'bell'} size={18} /></span>
                <span className="notif-body">
                  <strong>{title}</strong>
                  <span className="muted small">{item.body}</span>
                  <small className="muted">{formatRelative(item.createdAt)}</small>
                </span>
                {!item.readAt ? <span className="notif-dot" /> : null}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Seller wallet                                                      */
/* ------------------------------------------------------------------ */

export function WalletPage() {
  const { t, user, notify, refreshSummary } = useApp();
  const { loading, error, data, reload } = useData(() => api('/wallet'), []);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const paidOut = (data?.payoutRequests || []).filter((p) => p.status === 'paid').reduce((s, p) => s + p.amountCents, 0);
  const pending = (data?.payoutRequests || []).filter((p) => p.status === 'pending').reduce((s, p) => s + p.amountCents, 0);

  async function requestPayout(event) {
    event.preventDefault();
    setFormError('');
    const cents = Math.round(Number(amount) * 100);
    if (!Number.isFinite(cents) || cents < 500) { setFormError(t('wallet_min')); return; }
    if (cents > (data?.balanceCents || 0)) { setFormError(t('wallet_min')); return; }
    setBusy(true);
    try {
      await api('/wallet/payouts', { method: 'POST', body: { amountCents: cents } });
      notify(t('wallet_payoutRequested'));
      setAmount('');
      reload(); refreshSummary();
    } catch (err) { setFormError(err.message || t('general_error_generic')); } finally { setBusy(false); }
  }

  if (loading && !data) return <PageLoader />;
  if (error) return <div className="page"><ErrorNotice error={error} onRetry={reload} /></div>;

  const fee = data?.platformFeePercent ?? 10;

  return (
    <div className="page wallet-page">
      <div className="page-head">
        <div>
          <span className="eyebrow"><span className="eyebrow-dot" /> {t('wallet')}</span>
          <h1>{t('wallet_title')}</h1>
          <p className="muted">{t('wallet_sub')}</p>
        </div>
        <Link to="/orders?tab=sales" className="btn btn-outline"><Icon name="shopping-bag" size={17} /> {t('orders_sales')}</Link>
      </div>

      <div className="stat-grid wallet-stats">
        <div className="card stat-card accent-purple wallet-balance-card">
          <span className="stat-icon"><Icon name="wallet" size={21} /></span>
          <span className="muted small">{t('wallet_available')}</span>
          <strong className="stat-value">{formatMoney(data?.balanceCents || 0)}</strong>
          <span className="muted small">{t('wallet_feeNote')} · {fee}% {t('wallet_fee')}</span>
        </div>
        <div className="card stat-card accent-green">
          <span className="stat-icon"><Icon name="dollar" size={21} /></span>
          <span className="muted small">{t('wallet_earned')}</span>
          <strong className="stat-value">{formatMoney(data?.earnedCents || 0)}</strong>
        </div>
        <div className="card stat-card accent-amber">
          <span className="stat-icon"><Icon name="clock" size={21} /></span>
          <span className="muted small">{t('wallet_pending')}</span>
          <strong className="stat-value">{formatMoney(pending)}</strong>
        </div>
        <div className="card stat-card accent-blue">
          <span className="stat-icon"><Icon name="check" size={21} /></span>
          <span className="muted small">{t('wallet_paidOut')}</span>
          <strong className="stat-value">{formatMoney(paidOut)}</strong>
        </div>
      </div>

      <div className="wallet-grid">
        <form className="card payout-card" onSubmit={requestPayout}>
          <h2>{t('wallet_request')}</h2>
          <p className="muted small">{t('wallet_requestNote')} {t('wallet_min')}</p>
          {!user?.emailVerified ? <Banner tone="warning" icon="shield" title={t('general_verifyNeeded')}>{t('product_verifiedPrompt')} <Link to="/verify" className="link-more">{t('general_verifyGo')}</Link></Banner> : null}
          {formError ? <div className="form-error">{formError}</div> : null}
          <label className="field">
            <span>{t('wallet_amount')}</span>
            <div className="price-input"><span>$</span><input className="input" type="number" min="5" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="5.00" /></div>
          </label>
          <button type="submit" className="btn btn-primary btn-block" disabled={busy || !user?.emailVerified || (data?.balanceCents || 0) < 500}>
            <Icon name="wallet" size={16} /> {t('wallet_requestBtn')}
          </button>
          <p className="muted small"><Icon name="info" size={13} /> {t('wallet_note')}</p>
        </form>

        <div className="card wallet-history">
          <h2>{t('wallet_history')}</h2>
          {(data?.entries || []).length === 0 ? (
            <EmptyState icon="wallet" title={t('wallet_noTx')} text={t('orders_sales')} />
          ) : (
            <div className="tx-list">
              {data.entries.map((entry) => (
                <div className={`tx-row ${entry.amountCents < 0 ? 'negative' : 'positive'}`} key={entry.id}>
                  <span className="tx-icon"><Icon name={entry.type === 'sale' ? 'dollar' : entry.type === 'fee' ? 'percent' : 'wallet'} size={16} /></span>
                  <span className="tx-main">
                    <strong>{entry.description || entry.type}</strong>
                    <small className="muted">{formatDate(entry.createdAt)} · {entry.type}</small>
                  </span>
                  <strong className={entry.amountCents < 0 ? 'tx-negative' : 'tx-positive'}>
                    {entry.amountCents < 0 ? '' : '+'}{formatMoney(entry.amountCents)}
                  </strong>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card wallet-payouts">
        <h2>{t('wallet_payoutsTitle')}</h2>
        {(data?.payoutRequests || []).length === 0 ? <p className="muted">{t('wallet_noPayouts')}</p> : (
          <div className="tx-list">
            {data.payoutRequests.map((p) => (
              <div className="tx-row" key={p.id}>
                <span className="tx-icon"><Icon name="calendar" size={16} /></span>
                <span className="tx-main">
                  <strong>#{p.id} · {formatMoney(p.amountCents)}</strong>
                  <small className="muted">{formatDate(p.createdAt)}{p.reference ? ` · ${t('admin_reference')}: ${p.reference}` : ''}</small>
                </span>
                <span className={`badge badge-status status-${p.status}`}>{p.status}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Settings                                                           */
/* ------------------------------------------------------------------ */

export function SettingsPage() {
  const { t, user, setUser, language, setLanguage, notify } = useApp();
  const avatarInput = useRef(null);
  const [form, setForm] = useState({ username: user?.username || '', fullName: user?.fullName || '', bio: user?.bio || '', location: user?.location || '', preferredLanguage: user?.preferredLanguage || language });
  const [saving, setSaving] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [pwd, setPwd] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdError, setPwdError] = useState('');
  const blocks = useData(() => api('/me/blocks'), []);

  useEffect(() => {
    if (user && !form.username) {
      setForm({ username: user.username || '', fullName: user.fullName || '', bio: user.bio || '', location: user.location || '', preferredLanguage: user.preferredLanguage || language });
    }
  }, [user?.id]);

  function set(key, value) { setForm((prev) => ({ ...prev, [key]: value })); }

  async function saveProfile(event) {
    event.preventDefault();
    setSaving(true);
    try {
      const res = await api('/auth/me', { method: 'PATCH', body: form });
      if (res.user) setUser(res.user);
      if (form.preferredLanguage && form.preferredLanguage !== language) setLanguage(form.preferredLanguage);
      notify(t('settings_profileSaved'));
    } catch (err) { notify(err.message || t('general_error_generic'), 'danger'); } finally { setSaving(false); }
  }

  async function uploadAvatar(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setAvatarBusy(true);
    try {
      const fd = new FormData();
      fd.append('avatar', file);
      const res = await api('/auth/avatar', { method: 'POST', body: fd });
      if (res.user) setUser(res.user);
      notify(t('settings_avatarSaved'));
    } catch (err) { notify(err.message || t('general_error_generic'), 'danger'); } finally { setAvatarBusy(false); event.target.value = ''; }
  }

  async function changePassword(event) {
    event.preventDefault();
    setPwdError('');
    if (pwd.newPassword !== pwd.confirm) { setPwdError(t('auth_confirmPassword')); return; }
    setPwdBusy(true);
    try {
      await api('/auth/change-password', { method: 'POST', body: { currentPassword: pwd.currentPassword, newPassword: pwd.newPassword } });
      notify(t('auth_passwordUpdated'));
      setPwd({ currentPassword: '', newPassword: '', confirm: '' });
    } catch (err) { setPwdError(err.message || t('general_error_generic')); } finally { setPwdBusy(false); }
  }

  async function unblock(target) {
    try {
      await api(`/users/${target.id}/block`, { method: 'DELETE' });
      notify(t('msg_unblockedOk'));
      blocks.reload();
    } catch (err) { notify(err.message || t('general_error_generic'), 'danger'); }
  }

  if (!user) return null;
  const blockedUsers = blocks.data?.blocks || blocks.data?.users || blocks.data || [];

  return (
    <div className="page account-page">
      <div className="page-head">
        <div>
          <span className="eyebrow"><span className="eyebrow-dot" /> {t('settings')}</span>
          <h1>{t('settings_title')}</h1>
          <p className="muted">{t('settings_sub')}</p>
        </div>
      </div>

      {!user.emailVerified ? (
        <Banner tone="warning" icon="shield" title={t('settings_verifyBanner')}>
          <Link to="/verify" className="btn btn-sm btn-primary">{t('settings_verifyNow')}</Link>
        </Banner>
      ) : null}

      <div className="account-grid">
        <section className="card profile-card">
          <h2>{t('settings_profile')}</h2>
          <div className="avatar-editor">
            <Avatar user={user} size={84} />
            <div>
              <button type="button" className="btn btn-outline btn-sm" disabled={avatarBusy} onClick={() => avatarInput.current?.click()}>
                <Icon name="camera" size={15} /> {avatarBusy ? t('general_loading') : t('settings_uploadAvatar')}
              </button>
              <input ref={avatarInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={uploadAvatar} />
              <p className="muted small">{t('settings_avatar')}</p>
            </div>
          </div>
          <form className="stack" onSubmit={saveProfile}>
            <div className="field-row">
              <label className="field"><span>{t('general_username')}</span><input className="input" value={form.username} onChange={(e) => set('username', e.target.value)} minLength="3" maxLength="30" required /></label>
              <label className="field"><span>{t('general_fullName')}</span><input className="input" value={form.fullName} onChange={(e) => set('fullName', e.target.value)} maxLength="80" /></label>
            </div>
            <label className="field"><span>{t('settings_language')}</span>
              <select className="select input" value={form.preferredLanguage} onChange={(e) => set('preferredLanguage', e.target.value)}>
                {LANGUAGES.map((lang) => <option key={lang.code} value={lang.code}>{lang.native || lang.label || lang.code}</option>)}
              </select>
            </label>
            <div className="field-row">
              <label className="field"><span>{t('general_location')}</span><input className="input" value={form.location} onChange={(e) => set('location', e.target.value)} maxLength="80" /></label>
              <label className="field"><span>{t('settings_memberSince')}</span><input className="input" value={formatDate(user.createdAt)} readOnly disabled /></label>
            </div>
            <label className="field"><span>{t('settings_bio')}</span><textarea className="input textarea" rows="3" maxLength="500" value={form.bio} onChange={(e) => set('bio', e.target.value)} /></label>
            <div className="form-actions"><button type="submit" className="btn btn-primary" disabled={saving}><Icon name="check" size={16} /> {saving ? t('general_loading') : t('settings_saved')}</button></div>
          </form>
        </section>

        <div className="stack">
          <section className="card">
            <h2>{t('settings_account')}</h2>
            <p className="muted small">{t('general_email')}: <strong>{user.email}</strong> <span className={`badge ${user.emailVerified ? 'badge-soft' : 'badge-warn'}`}>{user.emailVerified ? t('general_verifiedSeller') : t('general_notVerified')}</span></p>
            <p className="muted small">{t('settings_memberSince')}: <strong>{formatDate(user.createdAt)}</strong></p>
          </section>

          <section className="card">
            <h2>{t('settings_password')}</h2>
            {pwdError ? <div className="form-error">{pwdError}</div> : null}
            <form className="stack" onSubmit={changePassword}>
              <label className="field"><span>{t('auth_currentPassword')}</span><input className="input" type="password" value={pwd.currentPassword} onChange={(e) => setPwd((p) => ({ ...p, currentPassword: e.target.value }))} required /></label>
              <label className="field"><span>{t('auth_newPassword')}</span><input className="input" type="password" value={pwd.newPassword} onChange={(e) => setPwd((p) => ({ ...p, newPassword: e.target.value }))} minLength="8" required /></label>
              <label className="field"><span>{t('auth_confirmPassword')}</span><input className="input" type="password" value={pwd.confirm} onChange={(e) => setPwd((p) => ({ ...p, confirm: e.target.value }))} minLength="8" required /></label>
              <button type="submit" className="btn btn-outline" disabled={pwdBusy}>{t('auth_changePassword')}</button>
            </form>
          </section>

          <section className="card">
            <h2>{t('settings_blocks')}</h2>
            {blocks.loading ? <PageLoader /> : blockedUsers.length === 0 ? <p className="muted small">{t('settings_noBlocks')}</p> : (
              <div className="block-list">
                {blockedUsers.map((u) => (
                  <div className="block-row" key={u.id}>
                    <Avatar user={u} size={34} />
                    <span>{u.username}</span>
                    <button type="button" className="btn btn-soft btn-xs" onClick={() => unblock(u)}>{t('settings_unblock')}</button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Admin moderation                                                   */
/* ------------------------------------------------------------------ */

export function AdminPage() {
  const { t, notify } = useApp();
  const { loading, error, data, reload } = useData(
    () => Promise.all([
      api('/admin/overview'),
      api('/admin/reports').then((r) => r.reports || r.items || []),
      api('/admin/payouts').then((r) => r.payouts || r.items || [])
    ]).then(([overview, reports, payouts]) => ({ overview, reports, payouts })),
    []
  );
  const [tab, setTab] = useState('reports');
  const [busyId, setBusyId] = useState(null);
  const [references, setReferences] = useState({});

  if (loading && !data) return <PageLoader />;
  if (error) return <div className="page"><ErrorNotice error={error} onRetry={reload} /></div>;
  const { overview, reports, payouts } = data;

  async function decideReport(report, action) {
    setBusyId(`r${report.id}`);
    try {
      await api(`/admin/reports/${report.id}/decide`, { method: 'POST', body: { action } });
      notify(action === 'resolved' ? t('admin_reportResolved') : t('admin_reportDismissed'));
      reload();
    } catch (err) { notify(err.message || t('general_error_generic'), 'danger'); } finally { setBusyId(null); }
  }

  async function decidePayout(payout, action) {
    setBusyId(`p${payout.id}`);
    try {
      await api(`/admin/payouts/${payout.id}/decide`, { method: 'POST', body: { action, reference: references[payout.id] || '' } });
      notify(action === 'paid' ? t('admin_markPaid') : t('admin_reject'));
      reload();
    } catch (err) { notify(err.message || t('general_error_generic'), 'danger'); } finally { setBusyId(null); }
  }

  const cards = [
    { icon: 'user', label: t('admin_users'), value: overview.users, accent: 'purple' },
    { icon: 'package', label: t('admin_listedItems'), value: overview.activeListings, accent: 'blue' },
    { icon: 'shopping-bag', label: t('admin_paidOrders'), value: overview.paidOrders, accent: 'green' },
    { icon: 'dollar', label: t('admin_volume'), value: formatMoney(overview.grossVolumeCents), accent: 'amber' },
    { icon: 'percent', label: t('admin_fees'), value: formatMoney(overview.feeRevenueCents), accent: 'purple' },
    { icon: 'flag', label: t('admin_openReports'), value: overview.openReports, accent: 'amber' },
    { icon: 'wallet', label: t('admin_pendingPayouts'), value: formatMoney(overview.pendingPayoutTotalCents), accent: 'blue' }
  ];

  return (
    <div className="page admin-page">
      <div className="page-head">
        <div>
          <span className="eyebrow"><span className="eyebrow-dot" /> {t('admin')}</span>
          <h1>{t('admin_title')}</h1>
          <p className="muted">{t('admin_sub')}</p>
        </div>
      </div>
      {!overview.paymentsEnabled ? <Banner tone="warning" icon="lock" title={t('admin_paymentsOff')}>{t('orders_paymentsOffText')}</Banner> : null}
      <div className="stat-grid">
        {cards.map((c) => (
          <div className={`card stat-card accent-${c.accent}`} key={c.label}>
            <span className="stat-icon"><Icon name={c.icon} size={20} /></span>
            <span className="muted small">{c.label}</span>
            <strong className="stat-value">{c.value}</strong>
          </div>
        ))}
      </div>
      <div className="tabs">
        <button type="button" className={`tab ${tab === 'reports' ? 'active' : ''}`} onClick={() => setTab('reports')}>{t('admin_reports')} <span className="tab-count">{reports.length}</span></button>
        <button type="button" className={`tab ${tab === 'payouts' ? 'active' : ''}`} onClick={() => setTab('payouts')}>{t('admin_payouts')} <span className="tab-count">{payouts.length}</span></button>
      </div>

      {tab === 'reports' ? (
        reports.length === 0 ? <EmptyState icon="flag" title={t('admin_noReports')} /> : (
          <div className="stack">
            {reports.map((r) => (
              <article className="card report-card" key={r.id}>
                <div className="report-head">
                  <div>
                    <strong>{r.reason}</strong>
                    <div className="muted small"><Icon name="flag" size={13} /> {t('admin_reportTarget')}: {r.targetType} #{r.targetId} · {t('admin_reportedBy')}: @{r.reporterUsername}</div>
                  </div>
                  <span className={`badge badge-status status-${r.status}`}>{r.status}</span>
                </div>
                {r.details ? <p className="report-details">{r.details}</p> : null}
                {r.status === 'open' ? (
                  <div className="offer-actions">
                    <button type="button" className="btn btn-primary btn-sm" disabled={busyId === `r${r.id}`} onClick={() => decideReport(r, 'resolved')}><Icon name="check" size={14} /> {t('admin_resolve')}</button>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={busyId === `r${r.id}`} onClick={() => decideReport(r, 'dismissed')}>{t('admin_dismiss')}</button>
                  </div>
                ) : <span className="muted small">{t('admin_decided')}</span>}
              </article>
            ))}
          </div>
        )
      ) : payouts.length === 0 ? <EmptyState icon="wallet" title={t('admin_noPayouts')} /> : (
        <div className="stack">
          {payouts.map((p) => (
            <article className="card report-card" key={p.id}>
              <div className="report-head">
                <div>
                  <strong>{p.username || p.userUsername || `#${p.id}`} · {formatMoney(p.amountCents)}</strong>
                  <div className="muted small">#{p.id} · {formatDate(p.createdAt)}{p.reference ? ` · ${t('admin_reference')}: ${p.reference}` : ''}</div>
                </div>
                <span className={`badge badge-status status-${p.status}`}>{p.status}</span>
              </div>
              {p.status === 'pending' ? (
                <div className="payout-decide">
                  <input className="input input-sm" placeholder={t('admin_reference')} value={references[p.id] || ''} onChange={(e) => setReferences((prev) => ({ ...prev, [p.id]: e.target.value }))} />
                  <button type="button" className="btn btn-primary btn-sm" disabled={busyId === `p${p.id}`} onClick={() => decidePayout(p, 'paid')}><Icon name="check" size={14} /> {t('admin_markPaid')}</button>
                  <button type="button" className="btn btn-ghost btn-sm text-danger" disabled={busyId === `p${p.id}`} onClick={() => decidePayout(p, 'rejected')}>{t('admin_reject')}</button>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export function ProfileRedirect() {
  const { user } = useApp();
  if (!user) return null;
  return <Navigate to={`/shop/${user.username}`} replace />;
}
