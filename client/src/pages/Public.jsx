import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useApp, useAsync } from '../AppContext.jsx';
import { formatDate, formatRelative } from '../i18n.js';
import { Icon } from '../icons.jsx';
import {
  Avatar, ConditionBadge, EmptyState, ErrorNotice, PageLoader, Pagination, Price,
  ProductGrid, Section, Stars, Modal, Banner
} from '../components/ui.jsx';

const CONDITIONS = ['new', 'like_new', 'good', 'fair', 'used'];
const CATEGORIES = [
  'clothing', 'shoes', 'electronics', 'furniture', 'home_garden', 'toys', 'sports',
  'books', 'accessories', 'collectibles', 'beauty', 'vehicles', 'other'
];

function CategoryTiles({ items }) {
  const { t } = useApp();
  return (
    <div className="category-grid">
      {items.map((entry) => {
        const slug = entry.slug || entry.category || entry;
        const count = typeof entry === 'object' ? entry.count : null;
        return (
          <Link key={slug} to={`/category/${slug}`} className={`category-tile cat-tile-${slug}`}>
            <span className="category-glyph">{t(`cat_${slug}`).slice(0, 1)}</span>
            <span className="category-name">{t(`cat_${slug}`)}</span>
            {count !== null && count !== undefined ? <span className="category-count">{count}</span> : null}
          </Link>
        );
      })}
    </div>
  );
}

export function HomePage() {
  const { t, language, user, notify } = useApp();
  const [location, setLocation] = useState(() => {
    try { return localStorage.getItem('swapora_location') || ''; } catch (err) { return ''; }
  });
  const [locOpen, setLocOpen] = useState(false);
  const [locDraft, setLocDraft] = useState(location);

  const { data, loading, error, reload } = useAsync(
    () => api(`/home${location ? `?location=${encodeURIComponent(location)}` : ''}`),
    [user?.id, location]
  );

  function saveLocation(e) {
    e.preventDefault();
    const next = locDraft.trim();
    setLocation(next);
    try { localStorage.setItem('swapora_location', next); } catch (err) { /* ignore */ }
    setLocOpen(false);
    if (next) notify(t('saveLocation'));
  }

  if (loading && !data) return <PageLoader label={t('general_loading')} />;
  if (error) return <div className="page"><ErrorNotice error={error} onRetry={reload} /></div>;

  const trending = data?.trending || data?.trendingProducts || [];
  const recent = data?.recent || data?.recentlyListed || [];
  const recommended = data?.recommended || data?.recommendedProducts || [];
  const categories = data?.popularCategories || data?.categories || [];
  const nearYou = data?.nearYou || { needsLocation: !location, location, items: [] };
  const featured = data?.featuredSellers || [];
  const shops = data?.popularShops || [];

  return (
    <div className="home">
      <section className="hero">
        <div className="hero-orb hero-orb-a" />
        <div className="hero-orb hero-orb-b" />
        <div className="container hero-inner">
          <span className="eyebrow"><span className="eyebrow-dot" /> {t('brandTag')}</span>
          <h1 className="hero-title">
            <span>{t('heroTitle1')}</span>{' '}
            <span className="hero-accent">{t('heroTitle2')}</span>{' '}
            <span>{t('heroTitle3')}</span>{' '}
            <span className="hero-accent">{t('heroTitle4')}</span>
          </h1>
          <p className="hero-sub">{t('heroSub')}</p>
          <p className="hero-tagline">{t('heroTagline')}</p>
          <div className="hero-actions">
            <Link to="/browse" className="btn btn-primary btn-lg">{t('heroExplore')} <Icon name="arrowRight" size={18} /></Link>
            <Link to="/sell" className="btn btn-outline btn-lg">{t('heroStartSelling')} <Icon name="plus" size={18} /></Link>
          </div>
          <div className="hero-trust">
            <div><span className="trust-icon"><Icon name="shield" size={19} /></span><div><strong>{t('heroSecureTitle')}</strong><small>{t('heroSecureText')}</small></div></div>
            <div><span className="trust-icon"><Icon name="check" size={19} /></span><div><strong>{t('heroVerifiedTitle')}</strong><small>{t('heroVerifiedText')}</small></div></div>
            <div><span className="trust-icon"><Icon name="globe" size={19} /></span><div><strong>{t('heroGlobalTitle')}</strong><small>{t('heroGlobalText')}</small></div></div>
            <div><span className="trust-icon"><Icon name="wallet" size={19} /></span><div><strong>{t('heroWalletTitle')}</strong><small>{t('heroWalletText')}</small></div></div>
          </div>
        </div>
      </section>

      <section className="section container">
        <Section title={t('section_categories')} subtitle={t('section_categories_sub')} action={<Link className="link-more" to="/browse">{t('viewAll')} <Icon name="arrowRight" size={15} /></Link>}>
          <CategoryTiles items={categories.length ? categories : CATEGORIES} />
        </Section>
      </section>

      <section className="section container">
        <Section title={t('section_trending')} subtitle={t('section_trending_sub')} action={<Link className="link-more" to="/browse">{t('viewAll')} <Icon name="arrowRight" size={15} /></Link>}>
          {trending.length ? <ProductGrid items={trending} /> : <EmptyState icon="star" title={t('empty_trending')} text={t('section_trending_sub')} action={<Link to="/browse" className="btn btn-primary">{t('heroExplore')}</Link>} />}
        </Section>
      </section>

      <section className="section container">
        <Section title={t('section_recent')} subtitle={t('section_recent_sub')} action={<Link className="link-more" to="/search?sort=newest">{t('viewAll')} <Icon name="arrowRight" size={15} /></Link>}>
          {recent.length ? <ProductGrid items={recent} /> : <EmptyState icon="package" title={t('empty_trending')} />}
        </Section>
      </section>

      <section className="section section-tinted">
        <div className="container">
          <Section title={t('section_recommended')} subtitle={t('section_recommended_sub')}>
            {recommended.length ? <ProductGrid items={recommended} /> : <EmptyState icon="heart" title={t('empty_recommended')} />}
          </Section>
        </div>
      </section>

      <section className="section container">
        <Section title={t('section_nearby')} subtitle={nearYou.location || t('section_nearby_sub')} action={<button type="button" className="btn btn-outline btn-sm" onClick={() => setLocOpen(true)}><Icon name="pin" size={15} /> {t('setLocation')}</button>}>
          {nearYou.needsLocation ? (
            <Banner tone="info" icon="pin" title={t('nearYouNeedsLocation')} action={<button type="button" className="btn btn-primary btn-sm" onClick={() => setLocOpen(true)}>{t('setLocation')}</button>}>
              {t('nearYouNeedsLocation')}
            </Banner>
          ) : nearYou.items?.length ? <ProductGrid items={nearYou.items} /> : <EmptyState icon="pin" title={t('empty_nearby')} />}
        </Section>
      </section>

      {featured.length ? (
        <section className="section container">
          <Section title={t('section_featured')} subtitle={t('section_featured_sub')}>
            <div className="seller-grid">
              {featured.map((seller) => (
                <Link key={seller.id} to={`/shop/${seller.username}`} className="seller-card">
                  <Avatar user={seller} size={64} />
                  <div className="seller-card-info">
                    <strong>{seller.username}</strong>
                    {seller.fullName ? <span>{seller.fullName}</span> : null}
                    <Stars rating={seller.stats?.rating || 0} reviewCount={seller.stats?.reviewCount || 0} size={13} />
                    {seller.location ? <small><Icon name="pin" size={12} /> {seller.location}</small> : null}
                  </div>
                  <span className="seller-card-arrow"><Icon name="arrowRight" size={17} /></span>
                </Link>
              ))}
            </div>
          </Section>
        </section>
      ) : null}

      {shops.length ? (
        <section className="section section-tinted">
          <div className="container">
            <Section title={t('section_shops')} subtitle={t('section_shops_sub')}>
              <div className="shop-grid">
                {shops.map((shop) => (
                  <Link key={shop.id} to={`/shop/${shop.username}`} className="shop-card">
                    <Avatar user={shop} size={52} />
                    <div>
                      <strong>{shop.username}</strong>
                      <span>{t('general_activeListings')}: {shop.activeListings || 0}</span>
                      {shop.followers ? <span>{t('general_followers')}: {shop.followers}</span> : null}
                    </div>
                    <Icon name="arrowRight" size={17} />
                  </Link>
                ))}
              </div>
            </Section>
          </div>
        </section>
      ) : null}

      <section className="cta-band">
        <div className="container cta-inner">
          <div>
            <h2>{t('sell_title')}</h2>
            <p>{t('sell_sub')}</p>
          </div>
          <Link to="/sell" className="btn btn-light btn-lg">{t('sell_start')} <Icon name="arrowRight" size={18} /></Link>
        </div>
      </section>

      {locOpen ? (
        <Modal title={t('setLocation')} onClose={() => setLocOpen(false)}>
          <form onSubmit={saveLocation} className="stack">
            <p className="muted">{t('nearYouNeedsLocation')}</p>
            <input className="input" value={locDraft} onChange={(e) => setLocDraft(e.target.value)} placeholder={t('locationPlaceholder')} />
            <div className="row gap end">
              <button type="button" className="btn btn-ghost" onClick={() => setLocOpen(false)}>{t('general_cancel')}</button>
              <button type="submit" className="btn btn-primary">{t('saveLocation')}</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

export function BrowsePage() {
  const { t, language } = useApp();
  const { slug: routeSlug } = useParams();
  const [params, setParams] = useSearchParams();
  const [draft, setDraft] = useState({
    q: params.get('q') || '',
    min: params.get('min') || '',
    max: params.get('max') || '',
    condition: params.get('condition') || '',
    category: routeSlug || params.get('category') || '',
    location: params.get('location') || '',
    sort: params.get('sort') || 'newest'
  });
  const page = Number(params.get('page') || 1);

  useEffect(() => {
    setDraft((prev) => ({ ...prev, category: routeSlug || params.get('category') || '' }));
  }, [routeSlug]);

  const queryKey = params.toString();
  const { data, loading, error, reload } = useAsync(() => {
    const query = new URLSearchParams(queryKey);
    if (routeSlug) query.set('category', routeSlug);
    if (!query.get('sort')) query.set('sort', 'newest');
    return api(`/listings?${query.toString()}`);
  }, [queryKey, routeSlug]);

  function apply(e) {
    if (e) e.preventDefault();
    const next = new URLSearchParams();
    if (draft.q.trim()) next.set('q', draft.q.trim());
    if (draft.min) next.set('min', draft.min);
    if (draft.max) next.set('max', draft.max);
    if (draft.condition) next.set('condition', draft.condition);
    if (draft.category && !routeSlug) next.set('category', draft.category);
    if (draft.location.trim()) next.set('location', draft.location.trim());
    next.set('sort', draft.sort || 'newest');
    setParams(next);
  }

  function clear() {
    setDraft({ q: '', min: '', max: '', condition: '', category: routeSlug || '', location: '', sort: 'newest' });
    const next = new URLSearchParams();
    if (routeSlug) next.set('category', routeSlug);
    setParams(next);
  }

  function setPage(nextPage) {
    const next = new URLSearchParams(params);
    next.set('page', String(nextPage));
    setParams(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const activeCategory = routeSlug || draft.category;
  const title = activeCategory ? t(`cat_${activeCategory}`) : t('browse');

  return (
    <div className="page browse-page">
      <div className="container">
        <div className="page-head">
          <div>
            <h1>{title}</h1>
            <p>{loading ? t('general_loading') : t('search_results').replace('{count}', data?.total ?? 0)}</p>
          </div>
        </div>

        <div className="category-pills">
          <button type="button" className={`chip ${activeCategory === '' && !routeSlug ? 'active' : ''}`} onClick={() => { if (routeSlug) window.location.assign('/browse'); else { setDraft((d) => ({ ...d, category: '' })); const n = new URLSearchParams(params); n.delete('category'); setParams(n); } }}>{t('nav_all_categories')}</button>
          {CATEGORIES.map((slug) => (
            <Link key={slug} to={`/category/${slug}`} className={`chip ${(activeCategory === slug) ? 'active' : ''}`}>{t(`cat_${slug}`)}</Link>
          ))}
        </div>

        <form className="search-layout" onSubmit={apply}>
          <aside className="filters card">
            <div className="filters-head">
              <h3><Icon name="search" size={17} /> {t('search_filters')}</h3>
              <button type="button" className="btn btn-ghost btn-xs" onClick={clear}>{t('search_clear')}</button>
            </div>
            <label className="field">
              <span>{t('search')}</span>
              <input className="input" value={draft.q} onChange={(e) => setDraft((d) => ({ ...d, q: e.target.value }))} placeholder={t('searchPlaceholder')} />
            </label>
            <div className="field-row">
              <label className="field">
                <span>{t('search_minPrice')}</span>
                <input className="input" type="number" min="0" step="0.01" value={draft.min} onChange={(e) => setDraft((d) => ({ ...d, min: e.target.value }))} placeholder="0" />
              </label>
              <label className="field">
                <span>{t('search_maxPrice')}</span>
                <input className="input" type="number" min="0" step="0.01" value={draft.max} onChange={(e) => setDraft((d) => ({ ...d, max: e.target.value }))} placeholder="∞" />
              </label>
            </div>
            {!routeSlug ? (
              <label className="field">
                <span>{t('sell_category')}</span>
                <select className="input" value={draft.category} onChange={(e) => setDraft((d) => ({ ...d, category: e.target.value }))}>
                  <option value="">{t('search_anyCategory')}</option>
                  {CATEGORIES.map((slug) => <option key={slug} value={slug}>{t(`cat_${slug}`)}</option>)}
                </select>
              </label>
            ) : null}
            <label className="field">
              <span>{t('sell_condition')}</span>
              <select className="input" value={draft.condition} onChange={(e) => setDraft((d) => ({ ...d, condition: e.target.value }))}>
                <option value="">{t('search_anyCondition')}</option>
                {CONDITIONS.map((c) => <option key={c} value={c}>{t(`cond_${c}`)}</option>)}
              </select>
            </label>
            <label className="field">
              <span>{t('search_locationLabel')}</span>
              <input className="input" value={draft.location} onChange={(e) => setDraft((d) => ({ ...d, location: e.target.value }))} placeholder={t('locationPlaceholder')} />
            </label>
            <label className="field">
              <span>{t('search_sortLabel')}</span>
              <select className="input" value={draft.sort} onChange={(e) => setDraft((d) => ({ ...d, sort: e.target.value }))}>
                <option value="newest">{t('search_sortNewest')}</option>
                <option value="price_asc">{t('search_sortPriceAsc')}</option>
                <option value="price_desc">{t('search_sortPriceDesc')}</option>
              </select>
            </label>
            <button type="submit" className="btn btn-primary btn-block">{t('search_apply')}</button>
          </aside>

          <div className="results">
            <div className="results-bar">
              <span><strong>{data?.total ?? 0}</strong> {t('search_results').replace('{count}', '').replace(/^:\s*/, '')}</span>
              <select className="input input-compact" value={draft.sort} onChange={(e) => { const sort = e.target.value; setDraft((d) => ({ ...d, sort })); const n = new URLSearchParams(params); n.set('sort', sort); n.delete('page'); setParams(n); }} aria-label={t('search_sortLabel')}>
                <option value="newest">{t('search_sortNewest')}</option>
                <option value="price_asc">{t('search_sortPriceAsc')}</option>
                <option value="price_desc">{t('search_sortPriceDesc')}</option>
              </select>
            </div>
            {error ? <ErrorNotice error={error} onRetry={reload} /> : null}
            {loading && !data ? <PageLoader label={t('general_loading')} /> : null}
            {data && data.items.length === 0 ? (
              <EmptyState icon="search" title={t('search_noResults')} text={t('search_noResults')} action={<button type="button" className="btn btn-outline" onClick={clear}>{t('search_clear')}</button>} />
            ) : null}
            {data && data.items.length > 0 ? <ProductGrid items={data.items} /> : null}
            {data && data.pages > 1 ? <Pagination page={data.page || page} pages={data.pages} onChange={setPage} /> : null}
          </div>
        </form>
      </div>
    </div>
  );
}

function Gallery({ listing }) {
  const images = (listing.images || []).map((img) => (typeof img === 'string' ? img : img.url)).filter(Boolean);
  if (!images.length && listing.coverImage) images.push(listing.coverImage);
  const [active, setActive] = useState(0);
  useEffect(() => { setActive(0); }, [listing.id]);
  if (!images.length) {
    return <div className="gallery-main placeholder"><Icon name="camera" size={48} /></div>;
  }
  return (
    <div className="gallery">
      <div className="gallery-main">
        <img src={images[Math.min(active, images.length - 1)]} alt={listing.title} />
        {listing.status !== 'active' ? <span className="status-ribbon status-sold">{listing.status === 'sold' ? '' : tStatus(listing.status)}</span> : null}
      </div>
      {images.length > 1 ? (
        <div className="gallery-thumbs">
          {images.map((url, i) => (
            <button type="button" key={`${url}-${i}`} className={`gallery-thumb ${i === active ? 'active' : ''}`} onClick={() => setActive(i)}>
              <img src={url} alt={`${listing.title} ${i + 1}`} />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function tStatus(status) {
  const labels = { sold: 'Sold', paused: 'Paused', reserved: 'Reserved' };
  return labels[status] || status;
}

export function ListingPage() {
  const { id } = useParams();
  const { t, language, user, notify, refreshSummary } = useApp();
  const navigate = useNavigate();
  const [galleryKey, setGalleryKey] = useState(0);
  const { data, loading, error, reload, setData } = useAsync(() => api(`/listings/${id}`), [id, user?.id]);
  const [offerOpen, setOfferOpen] = useState(false);
  const [offerAmount, setOfferAmount] = useState('');
  const [contactOpen, setContactOpen] = useState(false);
  const [contactMsg, setContactMsg] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportDetails, setReportDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [translation, setTranslation] = useState(null);
  const [translating, setTranslating] = useState(false);

  const listing = data?.listing;
  const related = data?.related || [];

  async function requireLogin() {
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(`/listing/${id}`)}`);
      return false;
    }
    return true;
  }

  async function action(path, body, successMsg) {
    if (!(await requireLogin())) return null;
    if (busy) return null;
    setBusy(true);
    try {
      const result = await api(path, { method: 'POST', body });
      if (successMsg) notify(successMsg);
      refreshSummary();
      return result;
    } catch (err) {
      notify(err.message || t('general_error_generic'), 'error');
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function buyNow() {
    if (!(await requireLogin())) return;
    if (busy) return;
    setBusy(true);
    try {
      const result = await api('/orders/checkout', { method: 'POST', body: { listingId: Number(id) } });
      if (result.url) {
        window.location.assign(result.url);
      } else {
        notify(t('orders_orderPlaced'));
        navigate(`/orders?new=${result.orderId}`);
      }
    } catch (err) {
      notify(err.message || t('general_error_generic'), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function submitOffer(e) {
    e.preventDefault();
    if (!(await requireLogin())) return;
    setBusy(true);
    try {
      await api(`/listings/${id}/offers`, { method: 'POST', body: { amount: offerAmount } });
      notify(t('product_offerSent'));
      refreshSummary();
      setOfferOpen(false);
      setOfferAmount('');
    } catch (err) {
      notify(err.message || t('general_error_generic'), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function startConversation(e) {
    e.preventDefault();
    if (!contactMsg.trim()) return;
    setBusy(true);
    try {
      const result = await api('/conversations', { method: 'POST', body: { listingId: Number(id), message: contactMsg.trim() } });
      setContactOpen(false);
      setContactMsg('');
      navigate(`/messages/${result.conversation.id}`);
    } catch (err) {
      notify(err.message || t('general_error_generic'), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function toggleWishlist() {
    const result = await action(`/listings/${id}/wishlist`, {}, null);
    if (result && data) {
      const wishlisted = Boolean(result.wishlisted);
      setData((prev) => ({ ...prev, listing: { ...prev.listing, isWishlisted: wishlisted } }));
      notify(wishlisted ? t('product_addWishlist') : t('product_inWishlist'));
    }
  }

  async function toggleLike() {
    const result = await action(`/listings/${id}/like`, {}, null);
    if (result && data) setData((prev) => ({ ...prev, listing: { ...prev.listing, isLiked: Boolean(result.liked) } }));
  }

  async function followSeller() {
    const result = await action(`/sellers/${encodeURIComponent(listing.seller.username)}/follow`, {}, null);
    if (result && data) {
      setData((prev) => ({ ...prev, listing: { ...prev.listing, isFollowing: Boolean(result.following) } }));
      notify(result.following ? t('general_followed') : t('general_unfollowed'));
    }
  }

  async function blockSeller() {
    const result = await action(`/users/${listing.seller.id}/block`, {}, t('msg_blockedOk'));
    if (result) { setData((prev) => ({ ...prev, listing: { ...prev.listing, isBlocked: Boolean(result.blocked ?? true) } })); }
  }

  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: listing.title, url });
      else { await navigator.clipboard.writeText(url); notify(t('product_shareCopied')); }
    } catch (err) { /* user cancelled */ }
  }

  async function translate() {
    if (!(await requireLogin())) return;
    setTranslating(true);
    try {
      const result = await api('/translate', { method: 'POST', body: { text: listing.description, targetLanguage: language } });
      setTranslation(result.translatedText || result.translation || result.text || '');
    } catch (err) {
      notify(err.message || t('general_error_generic'), 'error');
    } finally {
      setTranslating(false);
    }
  }

  async function submitReport(e) {
    e.preventDefault();
    const result = await action('/reports', { targetType: 'listing', targetId: Number(id), reason: reportReason, details: reportDetails }, t('msg_reportSent'));
    if (result) { setReportOpen(false); setReportReason(''); setReportDetails(''); }
  }

  useEffect(() => {
    setTranslation(null);
  }, [listing?.id, language]);

  if (loading && !data) return <PageLoader label={t('general_loading')} />;
  if (error) return <div className="page container"><ErrorNotice error={error} onRetry={reload} /></div>;
  if (!listing) return <div className="page container"><EmptyState icon="package" title={t('search_noResults')} /></div>;

  const delivery = (listing.deliveryOptions || []).map((x) => (typeof x === 'string' ? x : x.key || x.value));
  const collection = (listing.collectionOptions || []).map((x) => (typeof x === 'string' ? x : x.key || x.value));
  const seller = listing.seller;
  const statusKey = listing.status === 'sold' ? 'product_sold' : listing.status === 'paused' ? 'product_paused' : listing.status === 'reserved' ? 'product_reserved' : null;

  return (
    <div className="page listing-page">
      <div className="container">
        <nav className="crumbs">
          <Link to="/">{t('browse')}</Link><Icon name="chevronRight" size={13} />
          <Link to={`/category/${listing.category}`}>{t(`cat_${listing.category}`)}</Link><Icon name="chevronRight" size={13} />
          <span>{listing.title}</span>
        </nav>

        <div className="listing-layout">
          <div className="listing-media" key={galleryKey}>
            <Gallery listing={listing} />
          </div>

          <div className="listing-info card">
            <div className="listing-badges">
              <ConditionBadge condition={listing.condition} />
              <span className="badge badge-soft">{t(`cat_${listing.category}`)}</span>
              {statusKey ? <span className="badge badge-danger">{t(statusKey)}</span> : null}
            </div>
            <h1>{listing.title}</h1>
            <div className="listing-price-row">
              <Price cents={listing.priceCents} currency={listing.currency} className="listing-price" />
              {listing.likeCount ? <span className="likes-count"><Icon name="heart" size={14} /> {listing.likeCount}</span> : null}
            </div>
            <div className="listing-facts">
              <span><Icon name="pin" size={15} /> {listing.location}</span>
              <span><Icon name="eye" size={15} /> {listing.views || 0} {t('product_views')}</span>
              <span><Icon name="clock" size={15} /> {formatRelative(listing.createdAt, language)}</span>
            </div>

            {listing.isOwner ? (
              <Banner tone="info" icon="info" title={t('product_ownListing')}>
                <Link to={`/edit/${listing.id}`} className="btn btn-outline btn-sm">{t('sell_edit')}</Link>
              </Banner>
            ) : (
              <div className="buy-actions">
                <button type="button" className="btn btn-primary btn-lg btn-block" disabled={busy || listing.status !== 'active' || listing.isBlocked} onClick={buyNow}>
                  <Icon name="bag" size={18} /> {t('product_buyNow')}
                </button>
                <div className="row gap">
                  <button type="button" className="btn btn-outline" disabled={busy || listing.status !== 'active' || listing.isBlocked} onClick={() => { setOfferOpen(true); setOfferAmount(String((listing.priceCents / 100).toFixed(2))); }}>
                    <Icon name="star" size={17} /> {t('product_makeOffer')}
                  </button>
                  <button type="button" className="btn btn-outline" disabled={busy || listing.isBlocked} onClick={() => setContactOpen(true)}>
                    <Icon name="message" size={17} /> {t('product_contactSeller')}
                  </button>
                </div>
              </div>
            )}

            <div className="action-row">
              <button type="button" className={`btn btn-soft btn-sm ${listing.isWishlisted ? 'active' : ''}`} onClick={toggleWishlist} disabled={busy || listing.isOwner}>
                <Icon name="heart" size={16} /> {listing.isWishlisted ? t('product_inWishlist') : t('product_addWishlist')}
              </button>
              <button type="button" className={`btn btn-soft btn-sm ${listing.isLiked ? 'active' : ''}`} onClick={toggleLike} disabled={busy || listing.isOwner}>
                <Icon name="star" size={16} /> {listing.isLiked ? t('general_yes') : t('product_addWishlist')}
              </button>
              <button type="button" className="btn btn-soft btn-sm" onClick={share}><Icon name="arrowRight" size={16} /> {t('product_share')}</button>
              {!listing.isOwner ? (
                <button type="button" className="btn btn-soft btn-sm" onClick={() => setReportOpen(true)}><Icon name="shield" size={16} /> {t('msg_report')}</button>
              ) : null}
            </div>

            {!!seller && (
              <div className="seller-panel">
                <div className="seller-panel-main">
                  <Avatar user={seller} size={46} />
                  <div>
                    <Link to={`/shop/${seller.username}`} className="seller-panel-name">{seller.username}</Link>
                    <div className="seller-panel-meta">
                      {seller.reviewCount > 0 ? <Stars rating={seller.rating || 0} reviewCount={seller.reviewCount} size={13} /> : <span>{t('general_noRating')}</span>}
                      {seller.emailVerified ? <span className="verified-chip"><Icon name="check" size={12} /> {t('general_verifiedSeller')}</span> : null}
                    </div>
                  </div>
                </div>
                {!listing.isOwner ? (
                  <div className="row gap">
                    <button type="button" className={`btn btn-sm ${listing.isFollowing ? 'btn-outline' : 'btn-soft'}`} onClick={followSeller} disabled={busy}>
                      {listing.isFollowing ? t('general_following') : t('general_follow')}
                    </button>
                    <Link to={`/shop/${seller.username}`} className="btn btn-ghost btn-sm">{t('product_viewSeller')} <Icon name="arrowRight" size={14} /></Link>
                    {user ? <button type="button" className="btn btn-ghost btn-sm" onClick={blockSeller} disabled={busy}>{t('msg_block')}</button> : null}
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>

        <div className="listing-detail-grid">
          <div className="card detail-card">
            <h2>{t('product_description')}</h2>
            {translation !== null ? (
              <>
                <p className="description-text">{translation}</p>
                <p className="muted small">{t('product_translationNote')}</p>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTranslation(null)}>{t('product_original')}</button>
              </>
            ) : (
              <p className="description-text">{listing.description}</p>
            )}
            {user && translation === null ? (
              <button type="button" className="btn btn-soft btn-sm" onClick={translate} disabled={translating}>
                <Icon name="globe" size={15} /> {translating ? t('product_translating') : t('product_translate')}
              </button>
            ) : null}
          </div>

          <div className="card detail-card">
            <h2>{t('product_details')}</h2>
            <dl className="detail-list">
              <div><dt>{t('product_condition')}</dt><dd>{t(`cond_${listing.condition}`)}</dd></div>
              <div><dt>{t('product_category')}</dt><dd><Link to={`/category/${listing.category}`}>{t(`cat_${listing.category}`)}</Link></dd></div>
              <div><dt>{t('product_location')}</dt><dd>{listing.location}</dd></div>
              <div><dt>{t('product_listed')}</dt><dd>{formatDate(listing.createdAt, language)}</dd></div>
              <div><dt>{t('product_delivery')}</dt><dd>{delivery.length ? delivery.map((d) => d === 'shipping' ? t('product_shipping') : d).join(', ') : t('general_no')}</dd></div>
              <div><dt>{t('product_collection')}</dt><dd>{collection.length ? collection.map((d) => d === 'pickup' ? t('product_pickup') : d).join(', ') : t('general_no')}</dd></div>
            </dl>
          </div>
        </div>

        <Section title={t('product_other')} subtitle={seller ? seller.username : ''}>
          {data?.sellerListings?.length ? <ProductGrid items={data.sellerListings} /> : related.length ? <ProductGrid items={related} /> : <EmptyState icon="package" title={t('seller_noListings')} />}
        </Section>
        {related.length && data?.sellerListings?.length ? (
          <Section title={t('product_related')}>
            <ProductGrid items={related} />
          </Section>
        ) : null}
      </div>

      {offerOpen ? (
        <Modal title={t('product_offerTitle')} onClose={() => setOfferOpen(false)}>
          <form className="stack" onSubmit={submitOffer}>
            <p className="muted">{t('product_offerNote')}</p>
            <div className="offer-listing-line">
              <strong>{listing.title}</strong>
              <Price cents={listing.priceCents} currency={listing.currency} />
            </div>
            <label className="field">
              <span>{t('product_offerAmount')} ({listing.currency})</span>
              <input className="input" type="number" min="0.01" step="0.01" required value={offerAmount} onChange={(e) => setOfferAmount(e.target.value)} autoFocus />
            </label>
            <div className="row gap end">
              <button type="button" className="btn btn-ghost" onClick={() => setOfferOpen(false)}>{t('general_cancel')}</button>
              <button type="submit" className="btn btn-primary" disabled={busy}>{t('product_offerSubmit')}</button>
            </div>
          </form>
        </Modal>
      ) : null}

      {contactOpen ? (
        <Modal title={t('msg_contactTitle')} onClose={() => setContactOpen(false)}>
          <form className="stack" onSubmit={startConversation}>
            <p className="muted">{t('msg_contactPlaceholder')}</p>
            <textarea className="input" rows="4" required value={contactMsg} onChange={(e) => setContactMsg(e.target.value)} placeholder={t('msg_placeholder')} autoFocus />
            <div className="row gap end">
              <button type="button" className="btn btn-ghost" onClick={() => setContactOpen(false)}>{t('general_cancel')}</button>
              <button type="submit" className="btn btn-primary" disabled={busy}>{t('msg_contactSend')}</button>
            </div>
          </form>
        </Modal>
      ) : null}

      {reportOpen ? (
        <Modal title={t('msg_reportTitle')} onClose={() => setReportOpen(false)}>
          <form className="stack" onSubmit={submitReport}>
            <label className="field">
              <span>{t('msg_reportReason')}</span>
              <input className="input" required value={reportReason} onChange={(e) => setReportReason(e.target.value)} />
            </label>
            <label className="field">
              <span>{t('msg_reportDetails')}</span>
              <textarea className="input" rows="3" value={reportDetails} onChange={(e) => setReportDetails(e.target.value)} />
            </label>
            <div className="row gap end">
              <button type="button" className="btn btn-ghost" onClick={() => setReportOpen(false)}>{t('general_cancel')}</button>
              <button type="submit" className="btn btn-primary">{t('msg_reportSubmit')}</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

export function ShopPage() {
  const { username } = useParams();
  const { t, language, user, notify } = useApp();
  const { data, loading, error, reload, setData } = useAsync(() => api(`/sellers/${encodeURIComponent(username)}`), [username, user?.id]);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('listings');
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportDetails, setReportDetails] = useState('');

  if (loading && !data) return <PageLoader label={t('general_loading')} />;
  if (error) return <div className="page container"><ErrorNotice error={error} onRetry={reload} /></div>;
  if (!data?.seller) return <div className="page container"><EmptyState icon="user" title={t('search_noResults')} /></div>;

  const seller = data.seller;
  const stats = data.stats || {};

  async function follow() {
    if (!user) { notify(t('general_loginNeeded'), 'error'); return; }
    setBusy(true);
    try {
      const result = await api(`/sellers/${encodeURIComponent(username)}/follow`, { method: 'POST' });
      setData((prev) => ({ ...prev, isFollowing: result.following, stats: { ...prev.stats, followers: Math.max(0, (prev.stats.followers || 0) + (result.following ? 1 : -1)) } }));
      notify(result.following ? t('general_followed') : t('general_unfollowed'));
    } catch (err) { notify(err.message, 'error'); } finally { setBusy(false); }
  }

  async function block() {
    if (!user) return;
    setBusy(true);
    try {
      const result = await api(`/users/${seller.id}/block`, { method: 'POST' });
      setData((prev) => ({ ...prev, isBlocked: result.blocked ?? true }));
      notify(result.blocked === false ? t('msg_unblockedOk') : t('msg_blockedOk'));
    } catch (err) { notify(err.message, 'error'); } finally { setBusy(false); }
  }

  async function report(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/reports', { method: 'POST', body: { targetType: 'user', targetId: seller.id, reason: reportReason, details: reportDetails } });
      notify(t('msg_reportSent'));
      setReportOpen(false);
    } catch (err) { notify(err.message, 'error'); } finally { setBusy(false); }
  }

  const listings = data.listings || [];
  const reviews = data.reviews || [];

  return (
    <div className="page">
      <div className="container">
        <div className="shop-banner card">
          <div className="shop-banner-avatar"><Avatar user={seller} size={96} /></div>
          <div className="shop-banner-info">
            <div className="shop-name-row">
              <h1>{seller.username}</h1>
              {seller.emailVerified ? <span className="verified-chip"><Icon name="check" size={12} /> {t('general_verifiedSeller')}</span> : null}
            </div>
            {seller.fullName ? <p className="shop-fullname">{seller.fullName}</p> : null}
            {seller.bio ? <p className="shop-bio">{seller.bio}</p> : null}
            <div className="shop-meta">
              <Stars rating={stats.rating || 0} reviewCount={stats.reviewCount || 0} />
              {seller.location ? <span><Icon name="pin" size={14} /> {seller.location}</span> : null}
              <span>{t('seller_joined')} {formatDate(seller.createdAt, language)}</span>
            </div>
          </div>
          <div className="shop-banner-actions">
            {data.isSelf ? (
              <Link to="/dashboard" className="btn btn-primary">{t('dashboard')}</Link>
            ) : (
              <>
                <button type="button" className={`btn ${data.isFollowing ? 'btn-outline' : 'btn-primary'}`} onClick={follow} disabled={busy}>
                  {data.isFollowing ? t('general_following') : t('general_follow')}
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={block} disabled={busy}>{data.isBlocked ? t('msg_unblock') : t('msg_block')}</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReportOpen(true)}>{t('msg_reportUser')}</button>
              </>
            )}
          </div>
        </div>

        <div className="shop-stats">
          <div><strong>{stats.activeListings || 0}</strong><span>{t('stats_active')}</span></div>
          <div><strong>{stats.soldCount || 0}</strong><span>{t('stats_sold')}</span></div>
          <div><strong>{stats.reviewCount || 0}</strong><span>{t('stats_reviews')}</span></div>
          <div><strong>{stats.followers || 0}</strong><span>{t('stats_followers')}</span></div>
        </div>

        <div className="tabs">
          <button type="button" className={`tab ${tab === 'listings' ? 'active' : ''}`} onClick={() => setTab('listings')}>{t('general_activeListings')} <span className="tab-count">{listings.length}</span></button>
          <button type="button" className={`tab ${tab === 'reviews' ? 'active' : ''}`} onClick={() => setTab('reviews')}>{t('seller_reviews')} <span className="tab-count">{reviews.length}</span></button>
        </div>

        {tab === 'listings' ? (
          listings.length ? <ProductGrid items={listings} /> : <EmptyState icon="package" title={t('seller_noListings')} action={data.isSelf ? <Link to="/sell" className="btn btn-primary">{t('sell_start')}</Link> : null} />
        ) : (
          <div className="reviews-list">
            {reviews.length === 0 ? <EmptyState icon="star" title={t('seller_noReviews')} /> : reviews.map((review) => (
              <div key={review.id} className="card review-card">
                <div className="review-head">
                  <strong>{review.raterUsername || review.rater?.username || t('general_buyer')}</strong>
                  <Stars rating={review.rating} showValue={false} size={14} />
                  <span className="muted small">{formatDate(review.createdAt, language)}</span>
                </div>
                {review.body ? <p>{review.body}</p> : null}
              </div>
            ))}
          </div>
        )}
      </div>

      {reportOpen ? (
        <Modal title={t('msg_reportTitle')} onClose={() => setReportOpen(false)}>
          <form className="stack" onSubmit={report}>
            <label className="field"><span>{t('msg_reportReason')}</span><input className="input" required value={reportReason} onChange={(e) => setReportReason(e.target.value)} /></label>
            <label className="field"><span>{t('msg_reportDetails')}</span><textarea className="input" rows="3" value={reportDetails} onChange={(e) => setReportDetails(e.target.value)} /></label>
            <div className="row gap end">
              <button type="button" className="btn btn-ghost" onClick={() => setReportOpen(false)}>{t('general_cancel')}</button>
              <button type="submit" className="btn btn-primary" disabled={busy}>{t('msg_reportSubmit')}</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

export function HowItWorksPage() {
  const { t } = useApp();
  return (
    <div className="page container narrow-page">
      <div className="page-head"><h1>{t('how_title')}</h1></div>
      <div className="info-grid">
        <div className="card info-card">
          <span className="info-icon"><Icon name="bag" size={24} /></span>
          <h2>{t('how_buyer_title')}</h2>
          <p>{t('how_buyer_text')}</p>
        </div>
        <div className="card info-card">
          <span className="info-icon"><Icon name="plus" size={24} /></span>
          <h2>{t('how_seller_title')}</h2>
          <p>{t('how_seller_text')}</p>
        </div>
        <div className="card info-card">
          <span className="info-icon"><Icon name="shield" size={24} /></span>
          <h2>{t('how_safety_title')}</h2>
          <p>{t('how_safety_text')}</p>
        </div>
      </div>
      <div className="card trust-card">
        <div><Icon name="shield" size={20} /><strong>{t('heroSecureTitle')}</strong><p>{t('heroSecureText')}</p></div>
        <div><Icon name="check" size={20} /><strong>{t('heroVerifiedTitle')}</strong><p>{t('heroVerifiedText')}</p></div>
        <div><Icon name="globe" size={20} /><strong>{t('heroGlobalTitle')}</strong><p>{t('heroGlobalText')}</p></div>
        <div><Icon name="wallet" size={20} /><strong>{t('heroWalletTitle')}</strong><p>{t('heroWalletText')}</p></div>
      </div>
      <div className="row gap center"><Link to="/browse" className="btn btn-primary btn-lg">{t('startExploring')}</Link><Link to="/sell" className="btn btn-outline btn-lg">{t('heroStartSelling')}</Link></div>
    </div>
  );
}

export function TermsPage() {
  const { t } = useApp();
  return (
    <div className="page container narrow-page prose-page">
      <div className="page-head"><h1>{t('footer_terms')}</h1><p>SWAPORA Marketplace Terms · Last updated {new Date().getFullYear()}</p></div>
      <div className="card prose-card">
        <h2>1. Using SWAPORA</h2>
        <p>SWAPORA is a peer-to-peer marketplace that connects buyers and sellers worldwide. You must provide accurate account information and keep your login credentials secure. You are responsible for all listings, messages, offers and purchases made through your account.</p>
        <h2>2. Listings and sales</h2>
        <p>Sellers may only list items they legally own and are permitted to sell. Prohibited items include stolen goods, weapons, illegal drugs, counterfeit products, unsafe recalled goods and anything that violates applicable law. Listings, prices and availability are set by sellers.</p>
        <h2>3. Payments and fees</h2>
        <p>Buyer payments are processed securely by the payment provider enabled on the platform. A platform fee is deducted from each completed sale as displayed at checkout and in the seller wallet. Seller balances become available after a paid sale and can be withdrawn through payout requests subject to review.</p>
        <h2>4. Offers and disputes</h2>
        <p>Offers are binding commercial proposals. When a seller accepts an offer, the buyer may purchase at the agreed price while the offer remains valid. Report suspicious activity, fraud or prohibited listings through the report tool. Accounts that repeatedly violate these terms may be restricted.</p>
        <h2>5. Liability</h2>
        <p>SWAPORA provides the marketplace infrastructure, messaging and payment tools but is not a party to the underlying sale between buyer and seller. Items are sold by sellers in the condition described in their listing.</p>
      </div>
    </div>
  );
}

export function PrivacyPage() {
  const { t } = useApp();
  return (
    <div className="page container narrow-page prose-page">
      <div className="page-head"><h1>{t('footer_privacy')}</h1><p>SWAPORA Privacy Notice · Last updated {new Date().getFullYear()}</p></div>
      <div className="card prose-card">
        <h2>1. Data we store</h2>
        <p>We store the account details you provide, including username, email address, profile information, preferred language, listings, messages, offers, orders, reviews, wallet entries and payout requests needed to operate the marketplace.</p>
        <h2>2. How data is used</h2>
        <p>Your data is used to authenticate you, display your public shop and listings, deliver notifications, process payments through our payment provider, provide seller payouts and protect the community through reports and moderation.</p>
        <h2>3. Access and visibility</h2>
        <p>Public shop pages show your username, profile photo, bio, location, active listings and verified transaction reviews. Conversations are visible only to their participants. Private account settings and wallet details are visible only to you and authorized administrators for payout processing.</p>
        <h2>4. Storage and security</h2>
        <p>Passwords are stored as secure salted hashes. Sessions use signed, HTTP-only cookies. Uploaded images are served from the platform. Do not send payment credentials or passwords in messages.</p>
        <h2>5. Your choices</h2>
        <p>You can edit your profile, change your language and password, pause or delete listings and block users. Account deletion requests can be raised through support.</p>
      </div>
    </div>
  );
}

export function NotFoundPage() {
  const { t } = useApp();
  return (
    <div className="page narrow-page">
      <EmptyState icon="search" title="404" text={t('search_noResults')} action={<Link to="/" className="btn btn-primary">{t('heroExplore')}</Link>} />
    </div>
  );
}
