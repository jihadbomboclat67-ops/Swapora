'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./db');

const {
  DATA_DIR,
  UPLOADS_DIR,
  all,
  get,
  run,
  insert,
  tx
} = db;

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const JWT_SECRET = (() => {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 24) return process.env.JWT_SECRET;
  const secretFile = path.join(DATA_DIR, '.jwt-secret');
  try {
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(48).toString('hex');
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
    return generated;
  } catch (err) {
    return crypto.randomBytes(48).toString('hex');
  }
})();

const PLATFORM_FEE_PERCENT = Math.min(30, Math.max(0, Number(process.env.PLATFORM_FEE_PERCENT || 5)));
const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || '';
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || '';
const RESEND_API_KEY = process.env.RESEND_API_KEY || '';
const MAIL_FROM = process.env.MAIL_FROM || '';
const DEEPL_API_KEY = process.env.DEEPL_API_KEY || '';
const DEEPL_API_URL = (process.env.DEEPL_API_URL || 'https://api-free.deepl.com').replace(/\/$/, '');
const COOKIE_NAME = 'swapora_session';
const SESSION_DAYS = 30;

const CATEGORIES = [
  'clothing',
  'shoes',
  'electronics',
  'furniture',
  'home_garden',
  'toys_games',
  'sports',
  'books',
  'accessories',
  'collectibles',
  'beauty',
  'vehicles',
  'other'
];

const CONDITIONS = ['new', 'like_new', 'good', 'fair', 'used'];
const LANGUAGES = ['en', 'nl', 'fr', 'de', 'es', 'it', 'pt', 'pl'];

function nowIso() {
  return new Date().toISOString();
}

function paymentsEnabled() {
  return Boolean(STRIPE_SECRET_KEY);
}

function webhooksEnabled() {
  return Boolean(STRIPE_SECRET_KEY && STRIPE_WEBHOOK_SECRET);
}

function emailEnabled() {
  return Boolean(RESEND_API_KEY && MAIL_FROM);
}

function translationEnabled() {
  return Boolean(DEEPL_API_KEY);
}

function baseUrl(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, '');
  return `${req.protocol}://${req.get('host')}`;
}

// ---------------------------------------------------------------------------
// Errors, rate limiting and auth
// ---------------------------------------------------------------------------

class HttpError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message || code);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

function rateLimiter({ windowMs, max }) {
  const hits = new Map();
  return (req, res, next) => {
    const key = `${req.ip}:${req.baseUrl}${req.path}`;
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
    } else {
      entry.count += 1;
      if (entry.count > max) {
        res.setHeader('Retry-After', Math.ceil((entry.resetAt - now) / 1000));
        return next(new HttpError(429, 'RATE_LIMITED', 'Too many requests. Please try again shortly.'));
      }
    }
    if (hits.size > 5000) {
      for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    }
    next();
  };
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function signSession(user) {
  return jwt.sign(
    { sub: String(user.id), tv: Number(user.token_version) || 0, role: user.role },
    JWT_SECRET,
    { expiresIn: `${SESSION_DAYS}d` }
  );
}

function setSessionCookie(req, res, user) {
  res.cookie(COOKIE_NAME, signSession(user), {
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(req.secure),
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
    path: '/'
  });
}

function clearSessionCookie(req, res) {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(req.secure),
    path: '/'
  });
}

function optionalAuth(req, res, next) {
  req.user = null;
  const token = req.cookies && req.cookies[COOKIE_NAME];
  if (!token) return next();
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const user = get('SELECT * FROM users WHERE id = ?', [Number(payload.sub)]);
    if (user && (Number(user.token_version) || 0) === Number(payload.tv)) {
      req.user = user;
    }
  } catch (err) {
    // Invalid/expired session is treated as anonymous.
  }
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) return next(new HttpError(401, 'AUTH_REQUIRED', 'Please log in to continue.'));
  next();
}

function requireVerified(req, res, next) {
  if (!req.user) return next(new HttpError(401, 'AUTH_REQUIRED', 'Please log in to continue.'));
  if (!req.user.email_verified) {
    return next(new HttpError(403, 'EMAIL_NOT_VERIFIED', 'Please verify your email address first.'));
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user) return next(new HttpError(401, 'AUTH_REQUIRED', 'Please log in to continue.'));
  if (req.user.role !== 'admin') return next(new HttpError(403, 'ADMIN_REQUIRED', 'Administrator access required.'));
  next();
}

function serializeMe(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    fullName: user.full_name,
    bio: user.bio,
    avatar: user.avatar,
    location: user.location,
    preferredLanguage: user.preferred_language,
    role: user.role,
    emailVerified: Boolean(user.email_verified),
    createdAt: user.created_at
  };
}

function serializePublicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    fullName: user.full_name,
    bio: user.bio,
    avatar: user.avatar,
    location: user.location,
    preferredLanguage: user.preferred_language,
    createdAt: user.created_at
  };
}

async function hashPassword(password) {
  return bcrypt.hash(password, 10);
}

async function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

// ---------------------------------------------------------------------------
// Email delivery (Resend) and auth tokens
// ---------------------------------------------------------------------------

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
}

async function sendMail(to, subject, html) {
  if (!emailEnabled()) return { sent: false, reason: 'NOT_CONFIGURED' };
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ from: MAIL_FROM, to: [to], subject, html })
    });
    if (!response.ok) {
      console.error(`[mail] provider responded ${response.status}`);
      return { sent: false, reason: 'PROVIDER_ERROR' };
    }
    return { sent: true };
  } catch (err) {
    console.error('[mail] network error while sending email');
    return { sent: false, reason: 'NETWORK_ERROR' };
  }
}

function emailTemplate(heading, bodyHtml, buttonLabel, buttonUrl) {
  return `<!doctype html><html><body style="margin:0;background:#f6f4ff;font-family:Arial,Helvetica,sans-serif;color:#171433">
    <div style="max-width:560px;margin:0 auto;padding:32px 20px">
      <div style="font-size:22px;font-weight:800;letter-spacing:.12em;color:#6d3bff;margin-bottom:24px">SWAPORA</div>
      <div style="background:#ffffff;border-radius:20px;padding:32px">
        <h1 style="font-size:22px;margin:0 0 16px">${escapeHtml(heading)}</h1>
        <div style="font-size:15px;line-height:1.6;color:#4a4763">${bodyHtml}</div>
        ${buttonUrl ? `<a href="${escapeHtml(buttonUrl)}" style="display:inline-block;margin-top:24px;background:#6d3bff;color:#fff;text-decoration:none;padding:14px 22px;border-radius:999px;font-weight:700">${escapeHtml(buttonLabel)}</a>` : ''}
      </div>
      <p style="font-size:12px;color:#8a87a0;margin-top:20px">You are receiving this email because of activity on your SWAPORA account.</p>
    </div>
  </body></html>`;
}

function createEmailToken(userId, type, ttlMs) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();
  run('UPDATE email_tokens SET used_at = ? WHERE user_id = ? AND type = ? AND used_at IS NULL', [nowIso(), userId, type]);
  insert(
    'INSERT INTO email_tokens (user_id, token_hash, type, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
    [userId, hashToken(token), type, expiresAt, nowIso()]
  );
  return token;
}

function findEmailToken(token, type) {
  if (!token) return null;
  const row = get(
    'SELECT * FROM email_tokens WHERE token_hash = ? AND type = ? AND used_at IS NULL',
    [hashToken(String(token)), type]
  );
  if (!row) return null;
  if (row.expires_at <= nowIso()) return null;
  return row;
}

async function sendVerificationEmail(req, user) {
  const token = createEmailToken(user.id, 'verify', 24 * 60 * 60 * 1000);
  const url = `${baseUrl(req)}/verify-email?token=${token}`;
  const result = await sendMail(
    user.email,
    'Verify your SWAPORA email',
    emailTemplate(
      `Welcome to SWAPORA, ${user.username}!`,
      'Confirm your email address to activate selling, checkout and offers on your account.',
      'Verify email',
      url
    )
  );
  const exposeLink = !result.sent && result.reason === 'NOT_CONFIGURED';
  return { sent: result.sent, reason: result.reason, url: exposeLink ? url : undefined };
}

async function sendPasswordResetEmail(req, user) {
  const token = createEmailToken(user.id, 'reset', 60 * 60 * 1000);
  const url = `${baseUrl(req)}/reset-password?token=${token}`;
  const result = await sendMail(
    user.email,
    'Reset your SWAPORA password',
    emailTemplate(
      'Reset your password',
      'We received a request to reset your SWAPORA password. This link is valid for one hour. If you did not request it, you can ignore this email.',
      'Reset password',
      url
    )
  );
  const allowDevLink = !result.sent && process.env.DEV_RETURN_RESET_LINKS === '1';
  return { sent: result.sent, reason: result.reason, url: allowDevLink ? url : undefined };
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

function notify(userId, type, title, body, link) {
  if (!userId) return;
  insert(
    'INSERT INTO notifications (user_id, type, title, body, link, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [userId, type, title || '', body || '', link || '', nowIso()]
  );
}

// ---------------------------------------------------------------------------
// Listings
// ---------------------------------------------------------------------------

function parseJsonArray(value) {
  if (Array.isArray(value)) return value;
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    return [];
  }
}

function sanitizeOptions(value) {
  const list = Array.isArray(value) ? value : parseJsonArray(value);
  return [...new Set(list.map((item) => String(item).trim()).filter(Boolean).slice(0, 8))];
}

function serializeListing(row, viewerId = 0) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    priceCents: row.price_cents,
    currency: row.currency,
    category: row.category,
    condition: row.condition,
    location: row.location,
    deliveryOptions: parseJsonArray(row.delivery_options),
    collectionOptions: parseJsonArray(row.collection_options),
    status: row.status,
    views: row.views,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    coverImage: row.cover_image || null,
    imageCount: row.image_count == null ? (row.cover_image ? 1 : 0) : Number(row.image_count),
    likeCount: Number(row.like_count || 0),
    isWishlisted: Boolean(row.is_wishlisted),
    isLiked: Boolean(row.is_liked),
    isFollowing: Boolean(row.is_following),
    isOwner: Boolean(viewerId && Number(row.seller_id) === Number(viewerId)),
    seller: {
      id: row.seller_id,
      username: row.seller_username,
      fullName: row.seller_name,
      avatar: row.seller_avatar,
      location: row.seller_location,
      rating: row.seller_rating == null ? null : Number(row.seller_rating),
      reviewCount: Number(row.seller_review_count || 0)
    }
  };
}

function listingSelectSql() {
  return `SELECT l.*, u.username AS seller_username, u.full_name AS seller_name, u.avatar AS seller_avatar,
    u.location AS seller_location,
    (SELECT ROUND(AVG(r.rating), 2) FROM reviews r WHERE r.seller_id = l.seller_id) AS seller_rating,
    (SELECT COUNT(*) FROM reviews r WHERE r.seller_id = l.seller_id) AS seller_review_count,
    (SELECT url FROM listing_images li WHERE li.listing_id = l.id ORDER BY li.position, li.id LIMIT 1) AS cover_image,
    (SELECT COUNT(*) FROM listing_images li WHERE li.listing_id = l.id) AS image_count,
    (SELECT COUNT(*) FROM likes lk WHERE lk.listing_id = l.id) AS like_count,
    EXISTS (SELECT 1 FROM wishlist w WHERE w.listing_id = l.id AND w.user_id = ?) AS is_wishlisted,
    EXISTS (SELECT 1 FROM likes lk WHERE lk.listing_id = l.id AND lk.user_id = ?) AS is_liked,
    EXISTS (SELECT 1 FROM follows f WHERE f.seller_id = l.seller_id AND f.follower_id = ?) AS is_following
    FROM listings l JOIN users u ON u.id = l.seller_id`;
}

function queryListings(opts = {}) {
  const viewerId = Number(opts.viewerId || 0);
  const where = [];
  const whereParams = [];
  const params = [viewerId, viewerId, viewerId];

  if (opts.status) {
    where.push('l.status = ?');
    whereParams.push(opts.status);
  } else if (!opts.anyStatus) {
    where.push("l.status = 'active'");
  }
  if (opts.q) {
    const like = `%${String(opts.q).toLowerCase()}%`;
    where.push("(lower(l.title) LIKE ? OR lower(l.description) LIKE ? OR lower(l.category) LIKE ? OR lower(u.username) LIKE ?)");
    whereParams.push(like, like, like, like);
  }
  if (opts.category) {
    where.push('l.category = ?');
    whereParams.push(opts.category);
  }
  if (opts.condition) {
    where.push('l.condition = ?');
    whereParams.push(opts.condition);
  }
  if (opts.minCents != null) {
    where.push('l.price_cents >= ?');
    whereParams.push(opts.minCents);
  }
  if (opts.maxCents != null) {
    where.push('l.price_cents <= ?');
    whereParams.push(opts.maxCents);
  }
  if (opts.location) {
    where.push('lower(l.location) LIKE ?');
    whereParams.push(`%${String(opts.location).toLowerCase()}%`);
  }
  if (opts.seller) {
    where.push('lower(u.username) = ?');
    whereParams.push(String(opts.seller).toLowerCase());
  }
  if (opts.sellerId) {
    where.push('l.seller_id = ?');
    whereParams.push(Number(opts.sellerId));
  }
  if (opts.excludeSellerId) {
    where.push('l.seller_id <> ?');
    whereParams.push(Number(opts.excludeSellerId));
  }
  if (opts.categoryIn && opts.categoryIn.length) {
    where.push(`l.category IN (${opts.categoryIn.map(() => '?').join(',')})`);
    whereParams.push(...opts.categoryIn);
  }
  if (opts.ids && opts.ids.length) {
    where.push(`l.id IN (${opts.ids.map(() => '?').join(',')})`);
    whereParams.push(...opts.ids.map(Number));
  }
  if (opts.excludeIds && opts.excludeIds.length) {
    where.push(`l.id NOT IN (${opts.excludeIds.map(() => '?').join(',')})`);
    whereParams.push(...opts.excludeIds.map(Number));
  }

  const whereSql = where.length ? ` WHERE ${where.join(' AND ')}` : '';
  const orderMap = {
    newest: 'l.created_at DESC, l.id DESC',
    price_asc: 'l.price_cents ASC, l.id DESC',
    price_desc: 'l.price_cents DESC, l.id DESC',
    relevance: 'l.views DESC, l.created_at DESC'
  };
  const orderSql = orderMap[opts.sort] || orderMap.newest;
  const limit = Math.min(48, Math.max(1, Number(opts.limit) || 24));
  const offset = Math.max(0, Number(opts.offset) || 0);

  const rows = all(
    `${listingSelectSql()}${whereSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`,
    [...params, ...whereParams, limit, offset]
  );
  const cards = rows.map((row) => serializeListing(row, viewerId));

  if (opts.ids && opts.ids.length) {
    const order = new Map(opts.ids.map((id, idx) => [Number(id), idx]));
    cards.sort((a, b) => (order.get(a.id) ?? 9999) - (order.get(b.id) ?? 9999));
  }
  return cards;
}

function countListings(opts = {}) {
  const where = [];
  const whereParams = [];
  if (opts.status) {
    where.push('l.status = ?');
    whereParams.push(opts.status);
  } else if (!opts.anyStatus) {
    where.push("l.status = 'active'");
  }
  if (opts.q) {
    const like = `%${String(opts.q).toLowerCase()}%`;
    where.push("(lower(l.title) LIKE ? OR lower(l.description) LIKE ? OR lower(l.category) LIKE ? OR lower(u.username) LIKE ?)");
    whereParams.push(like, like, like, like);
  }
  if (opts.category) {
    where.push('l.category = ?');
    whereParams.push(opts.category);
  }
  if (opts.condition) {
    where.push('l.condition = ?');
    whereParams.push(opts.condition);
  }
  if (opts.minCents != null) {
    where.push('l.price_cents >= ?');
    whereParams.push(opts.minCents);
  }
  if (opts.maxCents != null) {
    where.push('l.price_cents <= ?');
    whereParams.push(opts.maxCents);
  }
  if (opts.location) {
    where.push('lower(l.location) LIKE ?');
    whereParams.push(`%${String(opts.location).toLowerCase()}%`);
  }
  if (opts.seller) {
    where.push('lower(u.username) = ?');
    whereParams.push(String(opts.seller).toLowerCase());
  }
  if (opts.sellerId) {
    where.push('l.seller_id = ?');
    whereParams.push(Number(opts.sellerId));
  }
  const whereSql = where.length ? ` WHERE ${where.join(' AND ')}` : '';
  const row = get(
    `SELECT COUNT(*) AS total FROM listings l JOIN users u ON u.id = l.seller_id${whereSql}`,
    whereParams
  );
  return Number(row.total || 0);
}

function getListingCard(id, viewerId = 0) {
  const rows = queryListings({ anyStatus: true, ids: [id], viewerId, limit: 1 });
  return rows[0] || null;
}

function getListingDetail(id, req) {
  const viewerId = req && req.user ? req.user.id : 0;
  const listing = getListingCard(id, viewerId);
  if (!listing) return null;
  if (listing.status === 'deleted') return null;
  if (listing.status === 'paused' && !listing.isOwner) return null;
  if (listing.status === 'reserved' && !listing.isOwner) {
    // Reserved items remain publicly viewable but cannot be purchased.
  }
  const images = all(
    'SELECT id, url, position FROM listing_images WHERE listing_id = ? ORDER BY position, id',
    [id]
  );
  listing.images = images;
  listing.sellerStats = sellerStats(listing.seller.id);
  return listing;
}

function recordListingView(listingId, req) {
  const viewerId = req.user ? req.user.id : 0;
  const viewerKey = viewerId
    ? `u:${viewerId}`
    : `a:${crypto.createHash('sha1').update(`${req.ip}|${req.get('user-agent') || ''}`).digest('hex').slice(0, 16)}`;
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const existing = get(
    'SELECT id FROM listing_views WHERE listing_id = ? AND viewer_key = ? AND created_at > ? LIMIT 1',
    [listingId, viewerKey, since]
  );
  if (existing) return;
  run("UPDATE listings SET views = views + 1 WHERE id = ?", [listingId]);
  insert('INSERT INTO listing_views (listing_id, viewer_key, created_at) VALUES (?, ?, ?)', [listingId, viewerKey, nowIso()]);
  if (viewerId) {
    run(
      `INSERT INTO recently_viewed (user_id, listing_id, viewed_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id, listing_id) DO UPDATE SET viewed_at = excluded.viewed_at`,
      [viewerId, listingId, nowIso()]
    );
  }
}

function sellerStats(sellerId) {
  const listingRow = get(
    "SELECT COUNT(*) AS active_count FROM listings WHERE seller_id = ? AND status = 'active'",
    [sellerId]
  );
  const soldRow = get(
    "SELECT COUNT(*) AS sold_count FROM orders WHERE seller_id = ? AND status IN ('paid', 'completed')",
    [sellerId]
  );
  const ratingRow = get(
    'SELECT ROUND(AVG(rating), 2) AS rating, COUNT(*) AS review_count FROM reviews WHERE seller_id = ?',
    [sellerId]
  );
  const followersRow = get('SELECT COUNT(*) AS followers FROM follows WHERE seller_id = ?', [sellerId]);
  const followingRow = get('SELECT COUNT(*) AS following FROM follows WHERE follower_id = ?', [sellerId]);
  return {
    activeListings: Number(listingRow.active_count || 0),
    soldCount: Number(soldRow.sold_count || 0),
    rating: ratingRow.rating == null ? null : Number(ratingRow.rating),
    reviewCount: Number(ratingRow.review_count || 0),
    followers: Number(followersRow.followers || 0),
    following: Number(followingRow.following || 0)
  };
}

function isBlockedBetween(a, b) {
  const row = get(
    'SELECT 1 AS x FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?) LIMIT 1',
    [a, b, b, a]
  );
  return Boolean(row);
}

// ---------------------------------------------------------------------------
// Uploads
// ---------------------------------------------------------------------------

const IMAGE_TYPES = [
  { mime: 'image/jpeg', ext: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/png', ext: 'png', test: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { mime: 'image/webp', ext: 'webp', test: (b) => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' },
  { mime: 'image/gif', ext: 'gif', test: (b) => b.subarray(0, 4).toString() === 'GIF8' }
];

function detectImage(buffer) {
  if (!buffer || buffer.length < 12) return null;
  return IMAGE_TYPES.find((type) => type.test(buffer)) || null;
}

function saveUploadedImage(file) {
  const detected = detectImage(file.buffer);
  if (!detected) throw new HttpError(400, 'INVALID_IMAGE', 'Only JPEG, PNG, WebP or GIF images are allowed.');
  const filename = `${crypto.randomUUID()}.${detected.ext}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, filename), file.buffer);
  return `/uploads/${filename}`;
}

function removeUploadedImage(url) {
  if (!url || !url.startsWith('/uploads/')) return;
  const filename = path.basename(url);
  const filePath = path.join(UPLOADS_DIR, filename);
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch (err) {
    // Non-fatal cleanup failure.
  }
}

// ---------------------------------------------------------------------------
// Wallet, orders, Stripe
// ---------------------------------------------------------------------------

function walletSummary(userId) {
  const balanceRow = get('SELECT COALESCE(SUM(amount_cents), 0) AS balance FROM wallet_entries WHERE user_id = ?', [userId]);
  const earnedRow = get("SELECT COALESCE(SUM(amount_cents), 0) AS earned FROM wallet_entries WHERE user_id = ? AND type = 'sale'", [userId]);
  const entries = all('SELECT * FROM wallet_entries WHERE user_id = ? ORDER BY id DESC LIMIT 100', [userId]);
  const payouts = all('SELECT * FROM payout_requests WHERE user_id = ? ORDER BY id DESC LIMIT 50', [userId]);
  return {
    balanceCents: Number(balanceRow.balance || 0),
    earnedCents: Number(earnedRow.earned || 0),
    entries: entries.map((entry) => ({
      id: entry.id,
      type: entry.type,
      amountCents: entry.amount_cents,
      description: entry.description,
      orderId: entry.order_id,
      payoutId: entry.payout_id,
      createdAt: entry.created_at
    })),
    payoutRequests: payouts.map((payout) => ({
      id: payout.id,
      amountCents: payout.amount_cents,
      status: payout.status,
      reference: payout.payout_reference,
      createdAt: payout.created_at,
      processedAt: payout.processed_at
    }))
  };
}

function serializeOrder(order) {
  if (!order) return null;
  return {
    id: order.id,
    listingId: order.listing_id,
    listingTitle: order.listing_title || '',
    listingCover: order.listing_cover || null,
    buyerId: order.buyer_id,
    buyerUsername: order.buyer_username || '',
    sellerId: order.seller_id,
    sellerUsername: order.seller_username || '',
    offerId: order.offer_id,
    amountCents: order.amount_cents,
    currency: order.currency,
    platformFeeCents: order.platform_fee_cents,
    status: order.status,
    stripeSessionId: order.stripe_session_id,
    createdAt: order.created_at,
    paidAt: order.paid_at,
    completedAt: order.completed_at,
    hasReview: Boolean(order.has_review)
  };
}

function listOrdersForUser(userId) {
  const base = `SELECT o.*, l.title AS listing_title,
    (SELECT url FROM listing_images li WHERE li.listing_id = l.id ORDER BY li.position, li.id LIMIT 1) AS listing_cover,
    b.username AS buyer_username, s.username AS seller_username,
    EXISTS (SELECT 1 FROM reviews r WHERE r.order_id = o.id) AS has_review
    FROM orders o
    JOIN listings l ON l.id = o.listing_id
    JOIN users b ON b.id = o.buyer_id
    JOIN users s ON s.id = o.seller_id`;
  const purchases = all(`${base} WHERE o.buyer_id = ? ORDER BY o.id DESC`, [userId]).map(serializeOrder);
  const sales = all(`${base} WHERE o.seller_id = ? ORDER BY o.id DESC`, [userId]).map(serializeOrder);
  return { purchases, sales };
}

function getOrder(orderId) {
  return get('SELECT * FROM orders WHERE id = ?', [orderId]);
}

function getOrderFull(orderId) {
  const row = get(
    `SELECT o.*, l.title AS listing_title,
      (SELECT url FROM listing_images li WHERE li.listing_id = l.id ORDER BY li.position, li.id LIMIT 1) AS listing_cover,
      b.username AS buyer_username, s.username AS seller_username,
      EXISTS (SELECT 1 FROM reviews r WHERE r.order_id = o.id) AS has_review
     FROM orders o
     JOIN listings l ON l.id = o.listing_id
     JOIN users b ON b.id = o.buyer_id
     JOIN users s ON s.id = o.seller_id
     WHERE o.id = ?`,
    [orderId]
  );
  return serializeOrder(row);
}

async function stripeRequest(endpoint, options = {}) {
  const { method = 'GET', params } = options;
  const headers = {
    Authorization: `Bearer ${STRIPE_SECRET_KEY}`
  };
  let body;
  if (params) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = params.toString();
  }
  const response = await fetch(`https://api.stripe.com/v1/${endpoint}`, { method, headers, body });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = (data.error && data.error.message) || `Stripe request failed (${response.status})`;
    const err = new Error(message);
    err.code = data.error && data.error.code;
    err.status = response.status;
    throw err;
  }
  return data;
}

async function createStripeCheckoutSession(order, listing) {
  const params = new URLSearchParams();
  params.append('mode', 'payment');
  params.append('success_url', `${listing.baseUrl}/orders?success=1&order=${order.id}&session_id={CHECKOUT_SESSION_ID}`);
  params.append('cancel_url', `${listing.baseUrl}/orders?cancelled=1&order=${order.id}`);
  params.append('client_reference_id', String(order.id));
  params.append('metadata[order_id]', String(order.id));
  params.append('payment_intent_data[metadata][order_id]', String(order.id));
  params.append('line_items[0][quantity]', '1');
  params.append('line_items[0][price_data][currency]', order.currency.toLowerCase());
  params.append('line_items[0][price_data][unit_amount]', String(order.amount_cents));
  params.append('line_items[0][price_data][product_data][name]', listing.title.slice(0, 120));
  return stripeRequest('checkout/sessions', { method: 'POST', params });
}

function markListingSoldAndCredit(orderId, paymentIntentId) {
  return tx(() => {
    const order = get('SELECT * FROM orders WHERE id = ?', [orderId]);
    if (!order) return null;
    if (order.status === 'paid' || order.status === 'completed') {
      if (paymentIntentId && !order.stripe_payment_intent) {
        run('UPDATE orders SET stripe_payment_intent = ? WHERE id = ?', [paymentIntentId, order.id]);
      }
      return get('SELECT * FROM orders WHERE id = ?', [orderId]);
    }
    if (order.status !== 'pending') return order;
    const now = nowIso();
    const fee = Math.round((order.amount_cents * PLATFORM_FEE_PERCENT) / 100);
    const net = order.amount_cents - fee;
    run(
      "UPDATE orders SET status = 'paid', paid_at = ?, platform_fee_cents = ?, stripe_payment_intent = ? WHERE id = ?",
      [now, fee, paymentIntentId || null, order.id]
    );
    run("UPDATE listings SET status = 'sold', updated_at = ? WHERE id = ?", [now, order.listing_id]);
    if (order.offer_id) {
      run("UPDATE offers SET status = 'completed', updated_at = ? WHERE id = ?", [now, order.offer_id]);
    }
    run(
      "UPDATE offers SET status = 'rejected', updated_at = ? WHERE listing_id = ? AND status IN ('pending', 'countered') AND id <> COALESCE(?, -1)",
      [now, order.listing_id, order.offer_id]
    );
    const soldListing = order.listing_id ? get('SELECT title FROM listings WHERE id = ?', [order.listing_id]) : null;
    const saleTitle = (soldListing && soldListing.title) || 'item';
    const description = `Sale of "${saleTitle}" (platform fee ${PLATFORM_FEE_PERCENT}%)`;
    insert(
      'INSERT INTO wallet_entries (user_id, order_id, type, amount_cents, description, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [order.seller_id, order.id, 'sale', net, description, now]
    );
    notify(order.buyer_id, 'order_paid', 'Payment confirmed', `Your payment for order #${order.id} is confirmed.`, `/orders`);
    notify(order.seller_id, 'sale_completed', 'You made a sale', `Order #${order.id} was paid. Your wallet has been credited.`, `/wallet`);
    return get('SELECT * FROM orders WHERE id = ?', [orderId]);
  });
}

function expireOrder(orderId, targetStatus) {
  return tx(() => {
    const order = get('SELECT * FROM orders WHERE id = ?', [orderId]);
    if (!order || order.status !== 'pending') return order;
    const now = nowIso();
    run('UPDATE orders SET status = ? WHERE id = ?', [targetStatus || 'expired', order.id]);
    const listing = get('SELECT * FROM listings WHERE id = ?', [order.listing_id]);
    if (listing && listing.status === 'reserved') {
      // Only release if no other pending order is still holding the item.
      const other = get("SELECT id FROM orders WHERE listing_id = ? AND status = 'pending' AND id <> ? LIMIT 1", [listing.id, order.id]);
      if (!other) run("UPDATE listings SET status = 'active', updated_at = ? WHERE id = ?", [now, listing.id]);
    }
    return get('SELECT * FROM orders WHERE id = ?', [orderId]);
  });
}

async function cancelStripeSession(sessionId) {
  if (!sessionId || !paymentsEnabled()) return null;
  try {
    return await stripeRequest(`checkout/sessions/${sessionId}/expire`, { method: 'POST' });
  } catch (err) {
    return null;
  }
}

function verifyStripeWebhook(rawBody, signatureHeader) {
  if (!STRIPE_WEBHOOK_SECRET) return { ok: false, reason: 'WEBHOOK_NOT_CONFIGURED' };
  if (!signatureHeader) return { ok: false, reason: 'MISSING_SIGNATURE' };
  const parts = String(signatureHeader).split(',').reduce((acc, part) => {
    const idx = part.indexOf('=');
    if (idx === -1) return acc;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key === 't') acc.timestamp = value;
    if (key === 'v1') acc.signatures.push(value);
    return acc;
  }, { timestamp: null, signatures: [] });
  if (!parts.timestamp || !parts.signatures.length) return { ok: false, reason: 'MALFORMED_SIGNATURE' };
  const timestamp = Number(parts.timestamp);
  if (!Number.isFinite(timestamp) || Math.abs(Math.floor(Date.now() / 1000) - timestamp) > 300) {
    return { ok: false, reason: 'TIMESTAMP_TOLERANCE' };
  }
  const expected = crypto
    .createHmac('sha256', STRIPE_WEBHOOK_SECRET)
    .update(`${parts.timestamp}.${rawBody}`, 'utf8')
    .digest('hex');
  const matched = parts.signatures.some((candidate) => {
    try {
      const a = Buffer.from(candidate, 'hex');
      const b = Buffer.from(expected, 'hex');
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    } catch (err) {
      return false;
    }
  });
  return matched ? { ok: true } : { ok: false, reason: 'INVALID_SIGNATURE' };
}

// ---------------------------------------------------------------------------
// Translation (optional DeepL integration)
// ---------------------------------------------------------------------------

async function translateText(text, targetLang) {
  if (!DEEPL_API_KEY) {
    throw new HttpError(503, 'TRANSLATION_NOT_CONFIGURED', 'Description translation is not configured.');
  }
  const targetCodes = { en: 'EN-US', nl: 'NL', fr: 'FR', de: 'DE', es: 'ES', it: 'IT', pt: 'PT-PT', pl: 'PL' };
  const target = targetCodes[targetLang];
  if (!target) throw new HttpError(400, 'UNSUPPORTED_LANGUAGE', 'Unsupported target language.');
  const params = new URLSearchParams();
  params.append('text', String(text).slice(0, 5000));
  params.append('target_lang', target);
  const response = await fetch(`${DEEPL_API_URL}/v2/translate`, {
    method: 'POST',
    headers: {
      Authorization: `DeepL-Auth-Key ${DEEPL_API_KEY}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: params.toString()
  });
  if (!response.ok) {
    throw new HttpError(502, 'TRANSLATION_FAILED', `Translation provider responded with ${response.status}.`);
  }
  const data = await response.json();
  const translatedText = data.translations && data.translations[0] && data.translations[0].text;
  if (!translatedText) throw new HttpError(502, 'TRANSLATION_FAILED', 'Translation provider returned no text.');
  return { translatedText, detectedSourceLanguage: data.translations[0].detected_source_language || null, provider: 'deepl' };
}

module.exports = {
  PLATFORM_FEE_PERCENT,
  COOKIE_NAME,
  CATEGORIES,
  CONDITIONS,
  LANGUAGES,
  JWT_SECRET,
  HttpError,
  nowIso,
  paymentsEnabled,
  webhooksEnabled,
  emailEnabled,
  translationEnabled,
  baseUrl,
  rateLimiter,
  hashToken,
  signSession,
  setSessionCookie,
  clearSessionCookie,
  optionalAuth,
  requireAuth,
  requireVerified,
  requireAdmin,
  serializeMe,
  serializePublicUser,
  hashPassword,
  verifyPassword,
  sendVerificationEmail,
  sendPasswordResetEmail,
  createEmailToken,
  findEmailToken,
  notify,
  parseJsonArray,
  sanitizeOptions,
  serializeListing,
  queryListings,
  countListings,
  getListingCard,
  getListingDetail,
  recordListingView,
  sellerStats,
  isBlockedBetween,
  detectImage,
  saveUploadedImage,
  removeUploadedImage,
  walletSummary,
  serializeOrder,
  listOrdersForUser,
  getOrder,
  getOrderFull,
  stripeRequest,
  createStripeCheckoutSession,
  markListingSoldAndCredit,
  expireOrder,
  cancelStripeSession,
  verifyStripeWebhook,
  translateText
};
