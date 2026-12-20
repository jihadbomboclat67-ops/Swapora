import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../AppContext.jsx';
import { formatMoney, formatDate, formatRelative, formatDateTime } from '../i18n.js';
import { Icon } from '../icons.jsx';
import { Avatar, Banner, EmptyState, ErrorNotice, PageLoader, Stars } from '../components/ui.jsx';

function useLoader(loader, deps = []) {
  const [state, setState] = useState({ loading: true, error: null, data: null });
  const reload = useCallback(() => {
    let active = true;
    setState((prev) => ({ ...prev, loading: true, error: null }));
    loader()
      .then((data) => { if (active) setState({ loading: false, error: null, data }); })
      .catch((error) => { if (active) setState({ loading: false, error, data: null }); });
    return () => { active = false; };
  }, deps);
  useEffect(() => reload(), [reload]);
  return { ...state, reload, setData: (data) => setState((prev) => ({ ...prev, data })) };
}

/* ------------------------------------------------------------------ */
/* Messages                                                           */
/* ------------------------------------------------------------------ */

export function MessagesPage() {
  const { t, user, refreshSummary, notify } = useApp();
  const { id } = useParams();
  const navigate = useNavigate();
  const activeId = id ? Number(id) : null;
  const list = useLoader(() => api('/conversations').then((d) => d.conversations || []), []);
  const thread = useLoader(
    () => (activeId ? api(`/conversations/${activeId}`).then((d) => d.conversation) : Promise.resolve(null)),
    [activeId]
  );
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [threadError, setThreadError] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Rude or abusive behaviour');
  const [reportDetails, setReportDetails] = useState('');
  const bottomRef = useRef(null);

  useEffect(() => {
    if (!activeId || !thread.data) return undefined;
    const timer = window.setInterval(() => {
      api(`/conversations/${activeId}`).then((d) => thread.setData(d.conversation)).catch(() => {});
    }, 6000);
    return () => window.clearInterval(timer);
  }, [activeId, thread.data?.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [thread.data?.messages?.length, activeId]);

  useEffect(() => {
    refreshSummary();
    if (thread.setData) thread.setData(null);
  }, [activeId]);

  async function send(event) {
    event.preventDefault();
    if (!text.trim() || !activeId) return;
    setSending(true); setThreadError('');
    try {
      const data = await api(`/conversations/${activeId}/messages`, { method: 'POST', body: { body: text.trim() } });
      const message = data.message;
      thread.setData((prev) => prev ? { ...prev, messages: [...prev.messages, message] } : prev);
      setText('');
      list.reload();
    } catch (err) { setThreadError(err.message || t('general_error_generic')); } finally { setSending(false); }
  }

  async function toggleBlock() {
    const other = thread.data?.otherUser;
    if (!other) return;
    try {
      const data = await api(`/users/${other.id}/block`, { method: 'POST' });
      notify(data.blocked ? t('msg_blockedOk') : t('msg_unblockedOk'));
      thread.reload();
      list.reload();
    } catch (err) { notify(err.message || t('general_error_generic'), 'danger'); }
  }

  async function submitReport(event) {
    event.preventDefault();
    const other = thread.data?.otherUser;
    if (!other) return;
    try {
      await api('/reports', { method: 'POST', body: { targetType: 'user', targetId: other.id, reason: reportReason, details: reportDetails } });
      notify(t('msg_reportSent'));
      setReportOpen(false); setReportDetails('');
    } catch (err) { notify(err.message || t('general_error_generic'), 'danger'); }
  }

  const conversations = list.data || [];
  const detail = thread.data;

  return (
    <div className="page messages-page">
      <div className="page-head">
        <div>
          <span className="eyebrow"><span className="eyebrow-dot" /> {t('nav_messages')}</span>
          <h1>{t('msg_title')}</h1>
          <p className="muted">{t('msg_sub')}</p>
        </div>
      </div>

      <div className="messenger card">
        <aside className={`inbox ${activeId ? 'has-active' : ''}`}>
          <div className="inbox-head">
            <strong>{t('messages')}</strong>
            <span className="badge badge-soft">{conversations.length}</span>
          </div>
          {list.loading ? <div className="inbox-loading"><span className="spinner" /></div> : null}
          {list.error ? <ErrorNotice error={list.error} onRetry={list.reload} /> : null}
          {!list.loading && !list.error && conversations.length === 0 ? (
            <div className="inbox-empty">
              <Icon name="message" size={28} />
              <p className="muted">{t('msg_empty')}</p>
              <Link to="/browse" className="btn btn-soft btn-sm">{t('browse')}</Link>
            </div>
          ) : null}
          <div className="inbox-list">
            {conversations.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`inbox-item ${Number(c.id) === activeId ? 'active' : ''}`}
                onClick={() => navigate(`/messages/${c.id}`)}
              >
                <Avatar user={c.otherUser} size={42} />
                <span className="inbox-item-main">
                  <span className="inbox-item-top">
                    <strong>{c.otherUser?.username || t('general_you')}</strong>
                    {c.unread > 0 ? <span className="badge badge-dot">{c.unread}</span> : null}
                  </span>
                  <span className="inbox-item-listing">{c.listingTitle}</span>
                  <span className="inbox-item-preview">{c.lastMessage || '—'}</span>
                </span>
                {c.listingCover ? <img className="inbox-thumb" src={c.listingCover} alt="" /> : null}
              </button>
            ))}
          </div>
        </aside>

        <section className="thread">
          {!activeId ? (
            <div className="thread-empty">
              <EmptyState icon="message" title={t('msg_empty')} text={t('msg_sub')} action={<Link to="/browse" className="btn btn-primary">{t('browse')}</Link>} />
            </div>
          ) : thread.loading && !detail ? (
            <PageLoader />
          ) : thread.error ? (
            <div className="thread-pad"><ErrorNotice error={thread.error} onRetry={thread.reload} /></div>
          ) : detail ? (
            <>
              <header className="thread-head">
                <div className="thread-listing">
                  {detail.listing?.coverImage ? <img src={detail.listing.coverImage} alt="" /> : null}
                  <div>
                    <strong>{detail.listing?.title}</strong>
                    <span className="price-inline">{formatMoney(detail.listing?.priceCents, detail.listing?.currency)}</span>
                  </div>
                  <Link to={`/listing/${detail.listingId}`} className="btn btn-soft btn-xs">{t('sell_view')}</Link>
                </div>
                <div className="thread-user">
                  <Link to={`/shop/${detail.otherUser?.username}`} className="thread-user-link">
                    <Avatar user={detail.otherUser} size={34} />
                    <span>{detail.otherUser?.username}</span>
                  </Link>
                  <button type="button" className="icon-btn" onClick={toggleBlock} title={t('msg_block')} aria-label={t('msg_block')}>
                    <Icon name="shield" size={18} />
                  </button>
                  <button type="button" className="icon-btn" onClick={() => setReportOpen(true)} title={t('msg_report')} aria-label={t('msg_report')}>
                    <Icon name="flag" size={18} />
                  </button>
                </div>
              </header>

              <div className="thread-messages">
                {(detail.messages || []).map((m) => {
                  const mine = Number(m.senderId) === Number(user.id);
                  return (
                    <div key={m.id} className={`bubble-row ${mine ? 'mine' : ''}`}>
                      {!mine ? <Avatar user={{ username: m.senderUsername, avatar: m.senderAvatar }} size={30} /> : null}
                      <div className={`bubble ${mine ? 'mine' : ''}`}>
                        <p>{m.body}</p>
                        <span className="bubble-time">{formatRelative(m.createdAt)}</span>
                      </div>
                    </div>
                  );
                })}
                {(!detail.messages || detail.messages.length === 0) ? <p className="muted center thread-no-msg">{t('msg_emptyThread')}</p> : null}
                <div ref={bottomRef} />
              </div>

              <div className="thread-compose-wrap">
                {!detail.canSend ? <div className="form-error"><Icon name="shield" size={15} /> {t('msg_blocked')}</div> : null}
                {threadError ? <div className="form-error">{threadError}</div> : null}
                <form className="thread-compose" onSubmit={send}>
                  <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('msg_placeholder')} maxLength="4000" disabled={!detail.canSend || sending} />
                  <button type="submit" className="btn btn-primary" disabled={!detail.canSend || sending || !text.trim()}>
                    <Icon name="send" size={17} /> {t('msg_send')}
                  </button>
                </form>
              </div>

              {reportOpen ? (
                <div className="modal-backdrop" onClick={() => setReportOpen(false)}>
                  <form className="modal card" onClick={(e) => e.stopPropagation()} onSubmit={submitReport}>
                    <div className="modal-header">
                      <h3>{t('msg_reportTitle')}</h3>
                      <button type="button" className="icon-btn" onClick={() => setReportOpen(false)}><Icon name="x" size={18} /></button>
                    </div>
                    <div className="modal-body stack">
                      <label className="field">
                        <span>{t('msg_reportReason')}</span>
                        <select className="input" value={reportReason} onChange={(e) => setReportReason(e.target.value)}>
                          <option>Rude or abusive behaviour</option>
                          <option>Fraudulent listing or scam</option>
                          <option>Counterfeit or prohibited item</option>
                          <option>Harassment or spam</option>
                          <option>Other</option>
                        </select>
                      </label>
                      <label className="field">
                        <span>{t('msg_reportDetails')}</span>
                        <textarea className="input textarea" rows="3" maxLength="1000" value={reportDetails} onChange={(e) => setReportDetails(e.target.value)} />
                      </label>
                    </div>
                    <div className="modal-footer">
                      <button type="button" className="btn btn-ghost" onClick={() => setReportOpen(false)}>{t('general_cancel')}</button>
                      <button type="submit" className="btn btn-danger"><Icon name="flag" size={15} /> {t('msg_reportSubmit')}</button>
                    </div>
                  </form>
                </div>
              ) : null}
            </>
          ) : null}
        </section>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Offers                                                             */
/* ------------------------------------------------------------------ */

const OFFER_STATUS = {
  pending: 'offers_status_pending',
  countered: 'offers_status_countered',
  accepted: 'offers_status_accepted',
  rejected: 'offers_status_rejected',
  withdrawn: 'offers_status_withdrawn'
};

export function OffersPage() {
  const { t, user, notify } = useApp();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'sent' ? 'sent' : 'received';
  const { loading, error, data, reload } = useLoader(() => api('/me/offers'), []);
  const [counterFor, setCounterFor] = useState(null);
  const [counterValue, setCounterValue] = useState('');
  const [busyId, setBusyId] = useState(null);

  const items = tab === 'received' ? (data?.seller || []) : (data?.buyer || []);

  async function respond(offer, action, extra = {}) {
    setBusyId(offer.id);
    try {
      await api(`/offers/${offer.id}/respond`, { method: 'POST', body: { action, ...extra } });
      if (action === 'accept') notify(offer.buyerId === user.id ? t('offers_acceptedOk') : t('offers_acceptedSeller'));
      else if (action === 'reject') notify(t('offers_declinedOk'));
      else if (action === 'withdraw') notify(t('offers_withdrawnOk'));
      else if (action === 'counter') notify(t('offers_counteredOk'));
      setCounterFor(null); setCounterValue('');
      reload();
    } catch (err) { notify(err.message || t('general_error_generic'), 'danger'); } finally { setBusyId(null); }
  }

  function submitCounter(event) {
    event.preventDefault();
    if (!counterFor) return;
    const cents = Math.round(Number(counterValue) * 100);
    if (!Number.isFinite(cents) || cents <= 0) return;
    respond(counterFor, 'counter', { amountCents: cents, amount: Number(counterValue) });
  }

  function OfferCard({ offer }) {
    const isIncoming = tab === 'received';
    const canSellerAct = isIncoming && offer.status === 'pending';
    const canBuyerCountered = !isIncoming && offer.status === 'countered';
    const canWithdraw = !isIncoming && ['pending', 'countered'].includes(offer.status);
    const canCheckout = !isIncoming && offer.status === 'accepted' && offer.listingStatus === 'active';
    return (
      <article className="card offer-card">
        <div className="offer-cover">
          {offer.listingCover ? <img src={offer.listingCover} alt="" /> : <span className="product-placeholder"><Icon name="image" size={24} /></span>}
        </div>
        <div className="offer-body">
          <div className="offer-topline">
            <Link to={`/listing/${offer.listingId}`} className="offer-title">{offer.listingTitle}</Link>
            <span className={`badge badge-status status-${offer.status}`}>{t(OFFER_STATUS[offer.status] || 'offers_status_pending')}</span>
          </div>
          <div className="offer-meta">
            <span className="offer-amount">{formatMoney(offer.amountCents)}</span>
            <span className="muted">·</span>
            <span className="muted">{t('offers_onListing')} {formatMoney(offer.listingPriceCents)}</span>
          </div>
          <div className="offer-who">
            {isIncoming
              ? <><Avatar user={{ username: offer.buyerUsername }} size={24} /> <span>{t('offers_from')} {offer.buyerUsername}</span></>
              : <><Avatar user={{ username: offer.sellerUsername }} size={24} /> <span>{t('offers_for')} {offer.sellerUsername}</span></>}
            <span className="muted small">{formatRelative(offer.updatedAt || offer.createdAt)}</span>
          </div>
          {offer.status === 'accepted' && !isIncoming ? (
            <p className="offer-note"><Icon name="check" size={15} /> {t('offers_acceptedSeller')}</p>
          ) : null}
          {offer.status === 'countered' && !isIncoming ? null : null}

          <div className="offer-actions">
            {canSellerAct ? (
              <>
                <button type="button" className="btn btn-primary btn-sm" disabled={busyId === offer.id} onClick={() => respond(offer, 'accept')}><Icon name="check" size={15} /> {t('offers_accept')}</button>
                <button type="button" className="btn btn-outline btn-sm" disabled={busyId === offer.id} onClick={() => { setCounterFor(offer); setCounterValue((offer.amountCents / 100).toFixed(2)); }}><Icon name="tag" size={15} /> {t('offers_counter')}</button>
                <button type="button" className="btn btn-ghost btn-sm text-danger" disabled={busyId === offer.id} onClick={() => respond(offer, 'reject')}>{t('offers_reject')}</button>
              </>
            ) : null}
            {canBuyerCountered ? (
              <>
                <button type="button" className="btn btn-primary btn-sm" disabled={busyId === offer.id} onClick={() => respond(offer, 'accept')}><Icon name="check" size={15} /> {t('offers_acceptCounter')}</button>
                <button type="button" className="btn btn-ghost btn-sm text-danger" disabled={busyId === offer.id} onClick={() => respond(offer, 'reject')}>{t('offers_reject')}</button>
                <button type="button" className="btn btn-outline btn-sm" disabled={busyId === offer.id} onClick={() => { setCounterFor(offer); setCounterValue((offer.amountCents / 100).toFixed(2)); }}>{t('offers_counter')}</button>
              </>
            ) : null}
            {canWithdraw ? (
              <button type="button" className="btn btn-ghost btn-sm" disabled={busyId === offer.id} onClick={() => respond(offer, 'withdraw')}>{t('offers_withdraw')}</button>
            ) : null}
            {canCheckout ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate(`/checkout?listing=${offer.listingId}&offer=${offer.id}`)}><Icon name="lock" size={15} /> {t('offers_checkout')}</button>
            ) : null}
            {offer.status === 'accepted' && !isIncoming && offer.listingStatus !== 'active' ? (
              <span className="muted small">{t('product_sold')}</span>
            ) : null}
          </div>
        </div>
      </article>
    );
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <span className="eyebrow"><span className="eyebrow-dot" /> {t('offers')}</span>
          <h1>{t('offers_title')}</h1>
          <p className="muted">{t('offers_sub')}</p>
        </div>
      </div>

      <div className="tabs">
        <button type="button" className={`tab ${tab === 'received' ? 'active' : ''}`} onClick={() => setParams({ tab: 'received' })}>
          {t('offers_incoming')} <span className="tab-count">{(data?.seller || []).length}</span>
        </button>
        <button type="button" className={`tab ${tab === 'sent' ? 'active' : ''}`} onClick={() => setParams({ tab: 'sent' })}>
          {t('offers_outgoing')} <span className="tab-count">{(data?.buyer || []).length}</span>
        </button>
      </div>

      {loading ? <PageLoader /> : null}
      {error ? <ErrorNotice error={error} onRetry={reload} /> : null}
      {!loading && !error && items.length === 0 ? (
        <EmptyState icon="tag" title={t('offers_empty')} text={t('offers_sub')} action={<Link to="/browse" className="btn btn-primary">{t('browse')}</Link>} />
      ) : null}
      <div className="offer-list">
        {items.map((offer) => <OfferCard key={offer.id} offer={offer} />)}
      </div>

      {counterFor ? (
        <div className="modal-backdrop" onClick={() => setCounterFor(null)}>
          <form className="modal card" onClick={(e) => e.stopPropagation()} onSubmit={submitCounter}>
            <div className="modal-header">
              <h3>{t('offers_counterTitle')}</h3>
              <button type="button" className="icon-btn" onClick={() => setCounterFor(null)}><Icon name="x" size={18} /></button>
            </div>
            <div className="modal-body stack">
              <p className="muted small">{counterFor.listingTitle} · {t('offers_from')} {formatMoney(counterFor.amountCents)}</p>
              <label className="field">
                <span>{t('offers_counterAmount')}</span>
                <div className="price-input"><span>$</span><input className="input" type="number" min="0.01" step="0.01" required autoFocus value={counterValue} onChange={(e) => setCounterValue(e.target.value)} /></div>
              </label>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={() => setCounterFor(null)}>{t('general_cancel')}</button>
              <button type="submit" className="btn btn-primary" disabled={busyId === counterFor.id}><Icon name="tag" size={15} /> {t('offers_counterSubmit')}</button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Orders                                                             */
/* ------------------------------------------------------------------ */

const ORDER_STATUS = {
  pending: 'orders_status_pending',
  paid: 'orders_status_paid',
  completed: 'orders_status_completed',
  expired: 'orders_status_expired',
  cancelled: 'orders_status_cancelled'
};

function ReviewForm({ order, onDone }) {
  const { t, notify } = useApp();
  const [rating, setRating] = useState(5);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      await api(`/orders/${order.id}/review`, { method: 'POST', body: { rating, body: body.trim() } });
      notify(t('orders_reviewThanks'));
      onDone();
    } catch (err) { setError(err.message || t('general_error_generic')); } finally { setBusy(false); }
  }

  return (
    <form className="review-form" onSubmit={submit}>
      {error ? <div className="form-error">{error}</div> : null}
      <label className="field">
        <span>{t('orders_reviewRating')}</span>
        <div className="rating-picker">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" className={`star-btn ${n <= rating ? 'active' : ''}`} onClick={() => setRating(n)} aria-label={`${n}`}>
              <Icon name="star" size={22} />
            </button>
          ))}
        </div>
      </label>
      <label className="field">
        <span>{t('orders_reviewBody')}</span>
        <textarea className="input textarea" rows="2" maxLength="500" value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{t('orders_reviewSubmit')}</button>
    </form>
  );
}

export function OrdersPage() {
  const { t, notify, refreshSummary } = useApp();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'sales' ? 'sales' : 'purchases';
  const { loading, error, data, reload } = useLoader(() => api('/orders'), []);
  const [busyId, setBusyId] = useState(null);
  const [reviewId, setReviewId] = useState(null);

  const items = tab === 'sales' ? (data?.sales || []) : (data?.purchases || []);

  useEffect(() => {
    const newOrder = params.get('new');
    if (newOrder && tab === 'purchases' && data) {
      const found = (data.purchases || []).find((o) => Number(o.id) === Number(newOrder));
      if (found && found.status === 'pending') {
        api(`/orders/${found.id}/sync`, { method: 'POST' }).then(() => { reload(); refreshSummary(); }).catch(() => {});
      }
    }
  }, [data?.purchases?.length]);

  async function payNow(order) {
    setBusyId(order.id);
    try {
      const res = await api('/orders/checkout', { method: 'POST', body: { listingId: order.listingId, offerId: order.offerId || undefined } });
      if (res.url) window.location.href = res.url;
      else { notify(t('orders_paymentsOffText'), 'info'); reload(); }
    } catch (err) {
      notify(err.message || t('offers_paymentsOffText') || t('orders_paymentsOffText'), 'danger');
      if (err.code === 'PAYMENTS_NOT_CONFIGURED') navigate(`/checkout?listing=${order.listingId}${order.offerId ? `&offer=${order.offerId}` : ''}`);
    } finally { setBusyId(null); }
  }

  async function syncOrder(order) {
    setBusyId(order.id);
    try {
      await api(`/orders/${order.id}/sync`, { method: 'POST' });
      notify(t('orders_sync'));
      reload(); refreshSummary();
    } catch (err) { notify(err.message || t('general_error_generic'), 'danger'); } finally { setBusyId(null); }
  }

  async function cancelOrder(order) {
    setBusyId(order.id);
    try {
      await api(`/orders/${order.id}/cancel`, { method: 'POST' });
      notify(t('orders_cancelledOk'));
      reload(); refreshSummary();
    } catch (err) { notify(err.message || t('general_error_generic'), 'danger'); } finally { setBusyId(null); }
  }

  async function completeOrder(order) {
    setBusyId(order.id);
    try {
      await api(`/orders/${order.id}/complete`, { method: 'POST' });
      notify(t('orders_completedOk'));
      reload(); refreshSummary();
    } catch (err) { notify(err.message || t('general_error_generic'), 'danger'); } finally { setBusyId(null); }
  }

  function OrderCard({ order }) {
    const isPurchase = tab === 'purchases';
    return (
      <article className="card order-card">
        <div className="order-cover">
          {order.listingCover ? <img src={order.listingCover} alt="" /> : <span className="product-placeholder"><Icon name="image" size={24} /></span>}
        </div>
        <div className="order-main">
          <div className="order-head">
            <div>
              <span className="order-number">{t('orders_number')} #{order.id}</span>
              <Link to={`/listing/${order.listingId}`} className="order-title">{order.listingTitle}</Link>
            </div>
            <span className={`badge badge-status order-status-${order.status}`}>{t(ORDER_STATUS[order.status] || 'orders_status_pending')}</span>
          </div>
          <div className="order-meta">
            <span><Icon name="calendar" size={14} /> {formatDateTime(order.createdAt)}</span>
            <span><Icon name="user" size={14} /> {isPurchase ? `${order.sellerUsername}` : `${order.buyerUsername}`}</span>
            {order.offerId ? <span className="badge badge-soft">{t('orders_offerUsed')}</span> : null}
          </div>
          <div className="order-amounts">
            <div><span className="muted small">{t('orders_price')}</span><strong>{formatMoney(order.amountCents, order.currency)}</strong></div>
            {order.platformFeeCents ? <div><span className="muted small">{t('orders_feeLine')}</span><span>-{formatMoney(order.platformFeeCents, order.currency)}</span></div> : null}
          </div>

          {order.status === 'pending' && isPurchase ? (
            <p className="order-note"><Icon name="info" size={15} /> {t('orders_pendingSub')}</p>
          ) : null}
          {order.status === 'paid' ? (
            <p className="order-note"><Icon name="check" size={15} /> {isPurchase ? t('orders_paidSub') : t('orders_payoutAfter')}</p>
          ) : null}
          {order.status === 'completed' ? (
            <p className="order-note"><Icon name="check" size={15} /> {t('orders_saleCompleteNote')}</p>
          ) : null}

          <div className="order-actions">
            {isPurchase && order.status === 'pending' ? (
              <>
                <button type="button" className="btn btn-primary btn-sm" disabled={busyId === order.id} onClick={() => payNow(order)}><Icon name="lock" size={15} /> {t('orders_payNow')}</button>
                <button type="button" className="btn btn-outline btn-sm" disabled={busyId === order.id} onClick={() => syncOrder(order)}><Icon name="refresh" size={15} /> {t('orders_sync')}</button>
                <button type="button" className="btn btn-ghost btn-sm text-danger" disabled={busyId === order.id} onClick={() => cancelOrder(order)}>{t('orders_cancel')}</button>
              </>
            ) : null}
            {isPurchase && order.status === 'paid' ? (
              <button type="button" className="btn btn-primary btn-sm" disabled={busyId === order.id} onClick={() => completeOrder(order)}><Icon name="check" size={15} /> {t('orders_complete')}</button>
            ) : null}
            {isPurchase && order.status === 'completed' && !order.hasReview ? (
              reviewId === order.id
                ? <ReviewForm order={order} onDone={() => { setReviewId(null); reload(); }} />
                : <button type="button" className="btn btn-outline btn-sm" onClick={() => setReviewId(order.id)}><Icon name="star" size={15} /> {t('orders_review')}</button>
            ) : null}
            {isPurchase && order.status === 'completed' && order.hasReview ? <span className="badge badge-soft"><Icon name="star" size={13} /> {t('orders_reviewThanks')}</span> : null}
            {!isPurchase && order.status === 'paid' ? <span className="muted small">{t('orders_waitingBuyer')}</span> : null}
          </div>
        </div>
      </article>
    );
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <span className="eyebrow"><span className="eyebrow-dot" /> {t('orders')}</span>
          <h1>{t('orders_title')}</h1>
          <p className="muted">{t('orders_sub')}</p>
        </div>
      </div>

      <div className="tabs">
        <button type="button" className={`tab ${tab === 'purchases' ? 'active' : ''}`} onClick={() => setParams({ tab: 'purchases' })}>
          {t('orders_purchases')} <span className="tab-count">{(data?.purchases || []).length}</span>
        </button>
        <button type="button" className={`tab ${tab === 'sales' ? 'active' : ''}`} onClick={() => setParams({ tab: 'sales' })}>
          {t('orders_sales')} <span className="tab-count">{(data?.sales || []).length}</span>
        </button>
      </div>

      {loading ? <PageLoader /> : null}
      {error ? <ErrorNotice error={error} onRetry={reload} /> : null}
      {!loading && !error && items.length === 0 ? (
        <EmptyState icon="shopping-bag" title={t('orders_empty')} text={t('orders_sub')} action={<Link to="/browse" className="btn btn-primary">{t('browse')}</Link>} />
      ) : null}
      <div className="order-list">
        {items.map((order) => <OrderCard key={order.id} order={order} />)}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Checkout                                                           */
/* ------------------------------------------------------------------ */

export function CheckoutPage() {
  const { t, user, notify } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const listingId = params.get('listing');
  const offerId = params.get('offer');
  const { loading, error, data, reload } = useLoader(
    () => (listingId ? api(`/listings/${listingId}`) : Promise.resolve(null)),
    [listingId]
  );
  const offerLoader = useLoader(
    () => (offerId ? api('/me/offers').then((d) => [...(d.buyer || []), ...(d.seller || [])].find((o) => Number(o.id) === Number(offerId)) || null) : Promise.resolve(null)),
    [offerId]
  );
  const [busy, setBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [paymentsOff, setPaymentsOff] = useState(false);
  const listing = data?.listing;
  const offer = offerLoader.data;
  const priceCents = offer && offer.status === 'accepted' ? offer.amountCents : listing?.priceCents;
  const currency = listing?.currency || 'USD';
  const feePercent = 10;
  const total = priceCents || 0;

  async function pay() {
    setBusy(true); setCheckoutError(''); setPaymentsOff(false);
    try {
      const body = { listingId: Number(listingId) };
      if (offerId) body.offerId = Number(offerId);
      const res = await api('/orders/checkout', { method: 'POST', body });
      if (res.url) window.location.href = res.url;
      else { navigate(`/orders?new=${res.orderId}`); }
    } catch (err) {
      if (err.code === 'PAYMENTS_NOT_CONFIGURED') setPaymentsOff(true);
      else setCheckoutError(err.message || t('general_error_generic'));
    } finally { setBusy(false); }
  }

  if (!listingId) return <div className="page narrow-page"><EmptyState icon="shopping-bag" title={t('orders_checkoutTitle')} text={t('orders_empty')} action={<Link to="/browse" className="btn btn-primary">{t('browse')}</Link>} /></div>;
  if (loading) return <PageLoader />;
  if (error) return <div className="page narrow-page"><ErrorNotice error={error} onRetry={reload} /></div>;
  if (!listing) return <div className="page narrow-page"><EmptyState icon="package" title={t('search_noResults')} /></div>;

  return (
    <div className="page checkout-page">
      <div className="page-head">
        <div>
          <span className="eyebrow"><span className="eyebrow-dot" /> {t('bag')}</span>
          <h1>{t('orders_checkoutTitle')}</h1>
          <p className="muted">{t('orders_checkoutSub')}</p>
        </div>
      </div>

      <div className="checkout-grid">
        <div className="card checkout-summary">
          <h2>{t('orders_item')}</h2>
          <div className="checkout-item">
            {listing.coverImage ? <img src={listing.coverImage} alt="" /> : <span className="product-placeholder"><Icon name="image" size={26} /></span>}
            <div>
              <strong>{listing.title}</strong>
              <span className="muted small">{t(`cond_${listing.condition}`)} · {listing.location}</span>
              <Link to={`/listing/${listing.id}`} className="link-more">{t('sell_view')}</Link>
            </div>
          </div>

          <div className="checkout-lines">
            <div><span>{offer ? t('orders_offerUsed') : t('orders_listingPrice')}</span><span>{formatMoney(offer ? offer.amountCents : listing.priceCents, currency)}</span></div>
            {offer ? (
              <>
                <div className="muted"><span>{t('orders_listingPrice')}</span><span className="line-through">{formatMoney(listing.priceCents, currency)}</span></div>
              </>
            ) : null}
            <div><span>{t('orders_feeLine')} ({feePercent}%)</span><span>{t('wallet_feeNote')}</span></div>
            <div className="checkout-total"><span>{t('orders_total')}</span><strong>{formatMoney(total, currency)}</strong></div>
          </div>

          <div className="protection-box">
            <Icon name="shield" size={20} />
            <div>
              <strong>{t('orders_protection')}</strong>
              <p className="muted small">{t('heroSecureText')}</p>
            </div>
          </div>
        </div>

        <aside className="card checkout-pay">
          <h2>{t('orders_paySecure')}</h2>
          {!user?.emailVerified ? (
            <Banner tone="warning" icon="shield" title={t('general_verifyNeeded')}>
              {t('product_verifiedPrompt')} <Link to="/verify" className="link-more">{t('general_verifyGo')}</Link>
            </Banner>
          ) : null}
          {paymentsOff ? (
            <Banner tone="warning" icon="lock" title={t('orders_paymentsOff')}>
              {t('orders_paymentsOffText')} {t('orders_paymentsOffHint')}
            </Banner>
          ) : null}
          {checkoutError ? <div className="form-error"><Icon name="info" size={16} /> {checkoutError}</div> : null}
          {!offer && offerLoader.loading && offerId ? <p className="muted small">{t('general_loading')}</p> : null}
          <div className="pay-methods">
            <span className="pay-method"><Icon name="card" size={18} /> Stripe</span>
            <span className="pay-method"><Icon name="lock" size={18} /> {t('orders_paymentMethods')}</span>
          </div>
          <button type="button" className="btn btn-primary btn-lg btn-block" disabled={busy || !user?.emailVerified} onClick={pay}>
            <Icon name="lock" size={17} /> {busy ? t('orders_creating') : `${t('orders_payBtn')} · ${formatMoney(total, currency)}`}
          </button>
          <Link to={`/listing/${listing.id}`} className="btn btn-ghost btn-block">{t('general_back')}</Link>
        </aside>
      </div>
    </div>
  );
}
