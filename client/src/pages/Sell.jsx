import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../AppContext.jsx';
import { Icon } from '../icons.jsx';
import { Banner, ErrorNotice, PageLoader } from '../components/ui.jsx';

const CONDITIONS = ['new', 'like_new', 'good', 'fair', 'used'];
const CATEGORIES = [
  'clothing', 'shoes', 'electronics', 'furniture', 'home_garden', 'toys', 'sports',
  'books', 'accessories', 'collectibles', 'beauty', 'vehicles', 'other'
];

export function SellPage({ edit = false }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { t, user, notify } = useApp();
  const [loading, setLoading] = useState(edit);
  const [loadError, setLoadError] = useState(null);
  const [form, setForm] = useState({
    title: '', description: '', price: '', category: 'clothing', condition: 'good',
    location: '', deliveryOptions: ['shipping'], collectionOptions: []
  });
  const [existingImages, setExistingImages] = useState([]);
  const [files, setFiles] = useState([]);
  const [previews, setPreviews] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!edit) return undefined;
    let active = true;
    setLoading(true);
    api(`/listings/${id}`)
      .then((data) => {
        if (!active) return;
        const listing = data.listing;
        if (!listing.isOwner) throw new Error('Only the listing owner can edit it.');
        setForm({
          title: listing.title || '',
          description: listing.description || '',
          price: (Number(listing.priceCents || 0) / 100).toFixed(2),
          category: listing.category || 'other',
          condition: listing.condition || 'good',
          location: listing.location || '',
          deliveryOptions: Array.isArray(listing.deliveryOptions) ? listing.deliveryOptions : [],
          collectionOptions: Array.isArray(listing.collectionOptions) ? listing.collectionOptions : []
        });
        setExistingImages(listing.images || []);
      })
      .catch((err) => { if (active) setLoadError(err); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [edit, id]);

  useEffect(() => {
    const urls = files.map((file) => URL.createObjectURL(file));
    setPreviews(urls);
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [files]);

  function set(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function toggleOption(key, value) {
    setForm((prev) => {
      const list = prev[key];
      return { ...prev, [key]: list.includes(value) ? list.filter((item) => item !== value) : [...list, value] };
    });
  }

  function pickFiles(event) {
    const picked = Array.from(event.target.files || []);
    const room = 6 - existingImages.length - files.length;
    if (picked.length > room) notify(t('sell_imagesHint'), 'warning');
    setFiles((prev) => [...prev, ...picked].slice(0, Math.max(0, 6 - existingImages.length)));
    event.target.value = '';
  }

  function removeNew(index) {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  }

  const categories = useMemo(() => (Array.isArray(user?.config) ? user.config : CATEGORIES), [user]);

  async function submit(event) {
    event.preventDefault();
    setError('');
    if (!form.title.trim() || !form.description.trim() || !form.price || !form.location.trim()) {
      setError(t('sell_errorRequired'));
      return;
    }
    if (!edit && files.length === 0) {
      setError(t('sell_imagesHint'));
      return;
    }
    if (form.deliveryOptions.length === 0 && form.collectionOptions.length === 0) {
      setError(t('sell_errorRequired'));
      return;
    }
    setBusy(true);
    try {
      const data = new FormData();
      data.append('title', form.title.trim());
      data.append('description', form.description.trim());
      data.append('price', form.price);
      data.append('category', form.category);
      data.append('condition', form.condition);
      data.append('location', form.location.trim());
      data.append('deliveryOptions', JSON.stringify(form.deliveryOptions));
      data.append('collectionOptions', JSON.stringify(form.collectionOptions));
      files.forEach((file) => data.append('images', file));
      const response = edit
        ? await api(`/listings/${id}`, { method: 'PATCH', body: data })
        : await api('/listings', { method: 'POST', body: data });
      const listing = response.listing;
      notify(edit ? t('sell_savedOk') : t('sell_publishedOk'));
      navigate(`/listing/${listing.id}`);
    } catch (err) {
      setError(err.message || t('general_error_generic'));
    } finally { setBusy(false); }
  }

  if (!user) return null;
  if (loading) return <PageLoader />;
  if (loadError) return <div className="page narrow-page"><ErrorNotice error={loadError} /></div>;

  const verified = Boolean(user.emailVerified);

  return (
    <div className="page sell-page">
      <div className="page-head sell-head">
        <div>
          <span className="eyebrow"><span className="eyebrow-dot" /> {t('sell')}</span>
          <h1>{edit ? t('sell_editTitle') : t('sell_title')}</h1>
          <p className="muted">{edit ? t('sell_editSub') : t('sell_sub')}</p>
        </div>
        <Link to="/dashboard" className="btn btn-outline"><Icon name="package" size={17} /> {t('sell_manage')}</Link>
      </div>

      {!verified ? (
        <Banner tone="warning" icon="shield" title={t('general_verifyNeeded')}>
          {t('product_verifiedPrompt')} <Link to="/verify" className="link-more">{t('general_verifyGo')}</Link>
        </Banner>
      ) : null}

      <form className="sell-layout" onSubmit={submit}>
        <div className="card sell-form-card">
          <h2 className="card-title">{t('sell_fieldTitle')}</h2>
          {error ? <div className="form-error"><Icon name="info" size={16} /> {error}</div> : null}

          <label className="field">
            <span>{t('sell_fieldTitle')}</span>
            <input className="input" type="text" required minLength="3" maxLength="120" value={form.title} onChange={(e) => set('title', e.target.value)} placeholder={t('sell_titlePlaceholder')} />
          </label>

          <label className="field">
            <span>{t('sell_description')}</span>
            <textarea className="input textarea" rows="5" required minLength="10" maxLength="5000" value={form.description} onChange={(e) => set('description', e.target.value)} placeholder={t('sell_descPlaceholder')} />
          </label>

          <div className="field-row">
            <label className="field">
              <span>{t('sell_category')}</span>
              <select className="input" value={form.category} onChange={(e) => set('category', e.target.value)}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{t(`cat_${c}`)}</option>)}
              </select>
            </label>
            <label className="field">
              <span>{t('sell_condition')}</span>
              <select className="input" value={form.condition} onChange={(e) => set('condition', e.target.value)}>
                {CONDITIONS.map((c) => <option key={c} value={c}>{t(`cond_${c}`)}</option>)}
              </select>
            </label>
          </div>

          <div className="field-row">
            <label className="field">
              <span>{t('sell_price')} (USD)</span>
              <div className="price-input">
                <span>$</span>
                <input className="input" type="number" min="0.01" step="0.01" required value={form.price} onChange={(e) => set('price', e.target.value)} placeholder="0.00" />
              </div>
            </label>
            <label className="field">
              <span>{t('sell_location')}</span>
              <input className="input" required value={form.location} onChange={(e) => set('location', e.target.value)} placeholder={t('sell_locationPlaceholder')} />
            </label>
          </div>

          <div className="field">
            <span>{t('sell_images')}</span>
            <label className="upload-zone" htmlFor="listing-images">
              <Icon name="camera" size={24} />
              <strong>{t('sell_images')}</strong>
              <span className="muted small">{t('sell_imagesHint')}</span>
              <input id="listing-images" type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple onChange={pickFiles} hidden />
            </label>
            {(existingImages.length > 0 || previews.length > 0) ? (
              <div className="upload-previews">
                {existingImages.map((img) => (
                  <div className="upload-preview" key={img.id || img.url}>
                    <img src={img.url} alt="" />
                    <span className="upload-existing-tag">{t('product_original')}</span>
                  </div>
                ))}
                {previews.map((url, i) => (
                  <div className="upload-preview" key={url}>
                    <img src={url} alt="" />
                    <button type="button" className="icon-btn preview-remove" onClick={() => removeNew(i)} aria-label={t('general_cancel')}><Icon name="x" size={14} /></button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div className="sell-options-grid">
            <div className="field">
              <span>{t('sell_deliveryOptions')}</span>
              <label className="check-card">
                <input type="checkbox" checked={form.deliveryOptions.includes('shipping')} onChange={() => toggleOption('deliveryOptions', 'shipping')} />
                <span><strong>{t('sell_deliveryShipping')}</strong><small className="muted">{t('product_shipping')}</small></span>
              </label>
            </div>
            <div className="field">
              <span>{t('sell_collectionPickup')}</span>
              <label className="check-card">
                <input type="checkbox" checked={form.collectionOptions.includes('pickup')} onChange={() => toggleOption('collectionOptions', 'pickup')} />
                <span><strong>{t('sell_collectionPickup')}</strong><small className="muted">{t('product_pickup')}</small></span>
              </label>
            </div>
          </div>
          <p className="muted small">{t('sell_deliveryHint')}</p>

          <div className="form-actions">
            <button type="button" className="btn btn-ghost" onClick={() => navigate(-1)}>{t('general_cancel')}</button>
            <button type="submit" className="btn btn-primary btn-lg" disabled={busy || !verified}>
              <Icon name="tag" size={17} /> {busy ? t('general_loading') : edit ? t('sell_save') : t('sell_publish')}
            </button>
          </div>
        </div>

        <aside className="sell-aside">
          <div className="card tip-card">
            <span className="tip-icon"><Icon name="sparkles" size={22} /></span>
            <h3>{t('heroSecureTitle')}</h3>
            <p className="muted">{t('heroSecureText')}</p>
            <ul className="tip-list">
              <li><Icon name="check" size={16} /> {t('footer_trust1')}</li>
              <li><Icon name="check" size={16} /> {t('footer_trust2')}</li>
              <li><Icon name="check" size={16} /> {t('footer_trust3')}</li>
            </ul>
          </div>
          <div className="card preview-card">
            <img src={previews[0] || (existingImages[0] && (existingImages[0].url || existingImages[0])) || '/favicon.svg'} alt="" className="preview-card-img" />
            <div className="preview-card-body">
              <span className="badge-soft">{t(`cond_${form.condition}`)}</span>
              <strong>{form.title || t('sell_titlePlaceholder')}</strong>
              <span className="price">{form.price ? `$${form.price}` : '$0.00'}</span>
              <small className="muted"><Icon name="location" size={13} /> {form.location || t('sell_locationPlaceholder')}</small>
            </div>
          </div>
        </aside>
      </form>
    </div>
  );
}
