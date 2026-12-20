'use strict';

const path = require('path');
const fs = require('fs');
const express = require('express');
const cookieParser = require('cookie-parser');
const multer = require('multer');

const db = require('./db');
const lib = require('./lib');

const {
  HttpError,
  PLATFORM_FEE_PERCENT,
  CATEGORIES,
  CONDITIONS,
  LANGUAGES,
  nowIso,
  baseUrl,
  rateLimiter,
  setSessionCookie,
  clearSessionCookie,
  requireAuth,
  requireVerified,
  requireAdmin,
  serializeMe,
  serializePublicUser,
  hashPassword,
  verifyPassword,
  sendVerificationEmail,
  sendPasswordResetEmail,
  findEmailToken,
  notify,
  sanitizeOptions,
  queryListings,
  countListings,
  getListingDetail,
  getListingCard,
  recordListingView,
  sellerStats,
  isBlockedBetween,
  saveUploadedImage,
  removeUploadedImage,
  walletSummary,
  listOrdersForUser,
  getOrder,
  getOrderFull,
  createStripeCheckoutSession,
  markListingSoldAndCredit,
  expireOrder,
  cancelStripeSession,
  verifyStripeWebhook,
  translateText,
  stripeRequest
} = lib;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[a-zA-Z0-9_]{3,24}$/;
const PORT = Number(process.env.PORT) || 3000;

function str(value, max = 1000) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function intOrNull(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function parsePriceToCents(value) {
  const num = typeof value === 'number' ? value : Number(String(value || '').replace(/,/g, '.'));
  if (!Number.isFinite(num)) return null;
  const cents = Math.round(num * 100);
  return cents;
}

function addDays(days) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024, files: 8 },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype || !file.mimetype.startsWith('image/')) {
      return cb(new HttpError(400, 'INVALID_IMAGE', 'Only image uploads are allowed.'));
    }
    cb(null, true);
  }
});

function getUserByUsername(username) {
  return db.get('SELECT * FROM users WHERE lower(username) = lower(?)', [username]);
}

function serializeOffer(row) {
  if (!row) return null;
  return {
    id: row.id,
    listingId: row.listing_id,
    listingTitle: row.listing_title || '',
    listingCover: row.listing_cover || null,
    listingStatus: row.listing_status || null,
    listingPriceCents: row.listing_price_cents == null ? null : row.listing_price_cents,
    buyerId: row.buyer_id,
    buyerUsername: row.buyer_username || '',
    sellerId: row.seller_id,
    sellerUsername: row.seller_username || '',
    amountCents: row.amount_cents,
    status: row.status,
    lastActor: row.last_actor,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

const offerSelect = `SELECT o.*, l.title AS listing_title, l.status AS listing_status, l.price_cents AS listing_price_cents,
  (SELECT url FROM listing_images li WHERE li.listing_id = l.id ORDER BY li.position, li.id LIMIT 1) AS listing_cover,
  b.username AS buyer_username, s.username AS seller_username
  FROM offers o
  JOIN listings l ON l.id = o.listing_id
  JOIN users b ON b.id = o.buyer_id
  JOIN users s ON s.id = o.seller_id`;

function getOfferRow(offerId) {
  return db.get(`${offerSelect} WHERE o.id = ?`, [offerId]);
}

function serializeMessage(row) {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    senderUsername: row.sender_username || '',
    senderAvatar: row.sender_avatar || null,
    body: row.body,
    createdAt: row.created_at,
    readAt: row.read_at
  };
}

function getConversationRow(conversationId) {
  return db.get(
    `SELECT c.*, l.title AS listing_title, l.price_cents AS listing_price_cents, l.currency AS listing_currency,
     l.status AS listing_status, l.seller_id AS listing_seller_id,
     (SELECT url FROM listing_images li WHERE li.listing_id = l.id ORDER BY li.position, li.id LIMIT 1) AS listing_cover,
     b.username AS buyer_username, b.avatar AS buyer_avatar,
     s.username AS seller_username, s.avatar AS seller_avatar
     FROM conversations c
     JOIN listings l ON l.id = c.listing_id
     JOIN users b ON b.id = c.buyer_id
     JOIN users s ON s.id = c.seller_id
     WHERE c.id = ?`,
    [conversationId]
  );
}

function conversationParticipant(row, userId) {
  return row && (Number(row.buyer_id) === Number(userId) || Number(row.seller_id) === Number(userId));
}

function getConversationDetail(row, userId) {
  const otherId = Number(row.buyer_id) === Number(userId) ? row.seller_id : row.buyer_id;
  const messages = db.all(
    `SELECT m.*, u.username AS sender_username, u.avatar AS sender_avatar
     FROM messages m JOIN users u ON u.id = m.sender_id
     WHERE m.conversation_id = ? ORDER BY m.created_at ASC, m.id ASC`,
    [row.id]
  );
  db.run(
    'UPDATE messages SET read_at = ? WHERE conversation_id = ? AND sender_id <> ? AND read_at IS NULL',
    [nowIso(), row.id, userId]
  );
  const other = db.get('SELECT * FROM users WHERE id = ?', [otherId]);
  return {
    id: row.id,
    listingId: row.listing_id,
    listing: {
      id: row.listing_id,
      title: row.listing_title,
      coverImage: row.listing_cover,
      priceCents: row.listing_price_cents,
      currency: row.listing_currency,
      status: row.listing_status
    },
    buyerId: row.buyer_id,
    sellerId: row.seller_id,
    otherUser: serializePublicUser(other),
    messages: messages.map(serializeMessage),
    canSend: !isBlockedBetween(row.buyer_id, row.seller_id),
    isBlockedBetween: isBlockedBetween(row.buyer_id, row.seller_id),
    createdAt: row.created_at
  };
}

function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
    );
    next();
  });

  app.use(
    express.json({
      limit: '1mb',
      verify: (req, res, buf) => {
        if (req.originalUrl && req.originalUrl.startsWith('/api/stripe/webhook')) {
          req.rawBody = buf.toString('utf8');
        }
      }
    })
  );
  app.use(cookieParser());
  app.use(lib.optionalAuth);

  app.use(
    '/uploads',
    express.static(db.UPLOADS_DIR, {
      index: false,
      fallthrough: true,
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=86400');
      }
    })
  );

  const authLimiter = rateLimiter({ windowMs: 15 * 60 * 1000, max: 30 });
  const writeLimiter = rateLimiter({ windowMs: 60 * 1000, max: 120 });

  const api = express.Router();

  // -------------------------------------------------------------------------
  // Config & health
  // -------------------------------------------------------------------------

  api.get('/health', (req, res) => {
    res.json({ ok: true, service: 'swapora' });
  });

  api.get('/config', (req, res) => {
    res.json({
      paymentsEnabled: lib.paymentsEnabled(),
      webhooksEnabled: lib.webhooksEnabled(),
      emailEnabled: lib.emailEnabled(),
      translationEnabled: lib.translationEnabled(),
      platformFeePercent: PLATFORM_FEE_PERCENT,
      currency: 'USD',
      categories: CATEGORIES,
      conditions: CONDITIONS,
      languages: LANGUAGES
    });
  });

  // -------------------------------------------------------------------------
  // Auth
  // -------------------------------------------------------------------------

  api.post('/auth/register', authLimiter, async (req, res) => {
    const email = str(req.body.email, 254).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const username = str(req.body.username, 24);
    const fullName = str(req.body.fullName, 80);
    const language = LANGUAGES.includes(req.body.language) ? req.body.language : 'en';

    if (!EMAIL_RE.test(email)) throw new HttpError(400, 'INVALID_EMAIL', 'Please enter a valid email address.');
    if (password.length < 8 || password.length > 128) {
      throw new HttpError(400, 'INVALID_PASSWORD', 'Password must be between 8 and 128 characters.');
    }
    if (!USERNAME_RE.test(username)) {
      throw new HttpError(400, 'INVALID_USERNAME', 'Username must be 3–24 characters using letters, numbers or underscores.');
    }
    if (db.get('SELECT id FROM users WHERE email = ?', [email])) {
      throw new HttpError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
    }
    if (db.get('SELECT id FROM users WHERE lower(username) = lower(?)', [username])) {
      throw new HttpError(409, 'USERNAME_TAKEN', 'This username is already taken.');
    }

    const passwordHash = await hashPassword(password);
    const timestamp = nowIso();
    const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const role = adminEmail && adminEmail === email ? 'admin' : 'user';

    const userId = db.insert(
      `INSERT INTO users (email, password_hash, username, full_name, preferred_language, role, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [email, passwordHash, username, fullName, language, role, timestamp, timestamp]
    );
    const user = db.get('SELECT * FROM users WHERE id = ?', [userId]);
    const verification = await sendVerificationEmail(req, user);
    setSessionCookie(req, res, user);
    res.status(201).json({ user: serializeMe(user), verification });
  });

  api.post('/auth/login', authLimiter, async (req, res) => {
    const email = str(req.body.email, 254).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const user = db.get('SELECT * FROM users WHERE email = ?', [email]);
    const valid = user ? await verifyPassword(password, user.password_hash) : false;
    if (!user || !valid) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
    }
    setSessionCookie(req, res, user);
    res.json({ user: serializeMe(user) });
  });

  api.post('/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  api.get('/auth/me', (req, res) => {
    res.json({ user: serializeMe(req.user) });
  });

  api.patch('/auth/me', requireAuth, (req, res) => {
    const updates = [];
    const params = [];
    if (req.body.username !== undefined) {
      const username = str(req.body.username, 24);
      if (!USERNAME_RE.test(username)) {
        throw new HttpError(400, 'INVALID_USERNAME', 'Username must be 3–24 characters using letters, numbers or underscores.');
      }
      const existing = db.get('SELECT id FROM users WHERE lower(username) = lower(?) AND id <> ?', [username, req.user.id]);
      if (existing) throw new HttpError(409, 'USERNAME_TAKEN', 'This username is already taken.');
      updates.push('username = ?');
      params.push(username);
    }
    if (req.body.fullName !== undefined) {
      updates.push('full_name = ?');
      params.push(str(req.body.fullName, 80));
    }
    if (req.body.bio !== undefined) {
      updates.push('bio = ?');
      params.push(str(req.body.bio, 500));
    }
    if (req.body.location !== undefined) {
      updates.push('location = ?');
      params.push(str(req.body.location, 120));
    }
    if (req.body.preferredLanguage !== undefined) {
      if (!LANGUAGES.includes(req.body.preferredLanguage)) {
        throw new HttpError(400, 'INVALID_LANGUAGE', 'Unsupported language.');
      }
      updates.push('preferred_language = ?');
      params.push(req.body.preferredLanguage);
    }
    if (!updates.length) return res.json({ user: serializeMe(req.user) });
    updates.push('updated_at = ?');
    params.push(nowIso(), req.user.id);
    db.run(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);
    res.json({ user: serializeMe(db.get('SELECT * FROM users WHERE id = ?', [req.user.id])) });
  });

  api.post('/auth/avatar', requireAuth, upload.single('avatar'), (req, res) => {
    if (!req.file) throw new HttpError(400, 'FILE_REQUIRED', 'Please choose an image file.');
    const url = saveUploadedImage(req.file);
    if (req.user.avatar) removeUploadedImage(req.user.avatar);
    db.run('UPDATE users SET avatar = ?, updated_at = ? WHERE id = ?', [url, nowIso(), req.user.id]);
    res.json({ user: serializeMe(db.get('SELECT * FROM users WHERE id = ?', [req.user.id])) });
  });

  api.post('/auth/verify-email', authLimiter, (req, res) => {
    const tokenRow = findEmailToken(req.body.token, 'verify');
    if (!tokenRow) throw new HttpError(400, 'INVALID_TOKEN', 'This verification link is invalid or has expired.');
    const timestamp = nowIso();
    db.run('UPDATE email_tokens SET used_at = ? WHERE id = ?', [timestamp, tokenRow.id]);
    db.run('UPDATE users SET email_verified = 1, updated_at = ? WHERE id = ?', [timestamp, tokenRow.user_id]);
    const user = db.get('SELECT * FROM users WHERE id = ?', [tokenRow.user_id]);
    if (user && req.user && req.user.id === user.id) setSessionCookie(req, res, user);
    res.json({ user: serializeMe(user), verified: true });
  });

  api.post('/auth/resend-verification', requireAuth, authLimiter, async (req, res) => {
    if (req.user.email_verified) throw new HttpError(400, 'ALREADY_VERIFIED', 'Your email is already verified.');
    const verification = await sendVerificationEmail(req, req.user);
    res.json({ verification });
  });

  api.post('/auth/forgot-password', authLimiter, async (req, res) => {
    const email = str(req.body.email, 254).toLowerCase();
    const user = db.get('SELECT * FROM users WHERE email = ?', [email]);
    if (!user) {
      return res.json({ ok: true, delivery: 'unknown' });
    }
    const result = await sendPasswordResetEmail(req, user);
    res.json({
      ok: true,
      delivery: result.sent ? 'email' : result.url ? 'dev_link' : 'unavailable',
      resetUrl: result.url
    });
  });

  api.post('/auth/reset-password', authLimiter, async (req, res) => {
    const password = typeof req.body.newPassword === 'string' ? req.body.newPassword : '';
    if (password.length < 8 || password.length > 128) {
      throw new HttpError(400, 'INVALID_PASSWORD', 'Password must be between 8 and 128 characters.');
    }
    const tokenRow = findEmailToken(req.body.token, 'reset');
    if (!tokenRow) throw new HttpError(400, 'INVALID_TOKEN', 'This reset link is invalid or has expired.');
    const timestamp = nowIso();
    const passwordHash = await hashPassword(password);
    db.tx(() => {
      db.run(
        'UPDATE users SET password_hash = ?, token_version = token_version + 1, email_verified = 1, updated_at = ? WHERE id = ?',
        [passwordHash, timestamp, tokenRow.user_id]
      );
      db.run('UPDATE email_tokens SET used_at = ? WHERE id = ?', [timestamp, tokenRow.id]);
      db.run('UPDATE email_tokens SET used_at = ? WHERE user_id = ? AND type = ? AND used_at IS NULL', [timestamp, tokenRow.user_id, 'reset']);
    });
    res.json({ ok: true });
  });

  api.post('/auth/change-password', requireAuth, authLimiter, async (req, res) => {
    const current = typeof req.body.currentPassword === 'string' ? req.body.currentPassword : '';
    const next = typeof req.body.newPassword === 'string' ? req.body.newPassword : '';
    if (!(await verifyPassword(current, req.user.password_hash))) {
      throw new HttpError(400, 'INVALID_PASSWORD', 'Current password is incorrect.');
    }
    if (next.length < 8 || next.length > 128) {
      throw new HttpError(400, 'INVALID_PASSWORD', 'Password must be between 8 and 128 characters.');
    }
    const hash = await hashPassword(next);
    db.run('UPDATE users SET password_hash = ?, token_version = token_version + 1, updated_at = ? WHERE id = ?', [hash, nowIso(), req.user.id]);
    const fresh = db.get('SELECT * FROM users WHERE id = ?', [req.user.id]);
    setSessionCookie(req, res, fresh);
    res.json({ ok: true });
  });

  api.get('/me/summary', requireAuth, (req, res) => {
    const uid = req.user.id;
    const unreadMessages = db.get(
      `SELECT COUNT(*) AS c FROM messages m JOIN conversations c ON c.id = m.conversation_id
       WHERE (c.buyer_id = ? OR c.seller_id = ?) AND m.sender_id <> ? AND m.read_at IS NULL`,
      [uid, uid, uid]
    );
    const unreadNotifications = db.get('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read_at IS NULL', [uid]);
    const wishlistCount = db.get('SELECT COUNT(*) AS c FROM wishlist WHERE user_id = ?', [uid]);
    res.json({
      unreadMessages: Number(unreadMessages.c || 0),
      unreadNotifications: Number(unreadNotifications.c || 0),
      wishlistCount: Number(wishlistCount.c || 0)
    });
  });

  // -------------------------------------------------------------------------
  // Categories, search, home, listings
  // -------------------------------------------------------------------------

  api.get('/categories', (req, res) => {
    const rows = db.all("SELECT category, COUNT(*) AS count FROM listings WHERE status = 'active' GROUP BY category");
    const counts = new Map(rows.map((row) => [row.category, Number(row.count)]));
    res.json({
      categories: CATEGORIES.map((slug, index) => ({ slug, count: counts.get(slug) || 0, order: index }))
    });
  });

  api.get('/listings', (req, res) => {
    const viewerId = req.user ? req.user.id : 0;
    const page = Math.max(1, intOrNull(req.query.page) || 1);
    const limit = Math.min(48, Math.max(1, intOrNull(req.query.limit) || 24));
    const minPrice = req.query.minPrice !== undefined && req.query.minPrice !== '' ? parsePriceToCents(req.query.minPrice) : null;
    const maxPrice = req.query.maxPrice !== undefined && req.query.maxPrice !== '' ? parsePriceToCents(req.query.maxPrice) : null;
    if ((minPrice !== null && minPrice < 0) || (maxPrice !== null && maxPrice < 0)) {
      throw new HttpError(400, 'INVALID_PRICE', 'Price filters cannot be negative.');
    }
    const category = CATEGORIES.includes(req.query.category) ? req.query.category : null;
    const condition = CONDITIONS.includes(req.query.condition) ? req.query.condition : null;
    const sort = ['newest', 'price_asc', 'price_desc', 'relevance'].includes(req.query.sort) ? req.query.sort : 'newest';
    const opts = {
      viewerId,
      q: str(req.query.q, 100) || undefined,
      category: category || undefined,
      condition: condition || undefined,
      minCents: minPrice,
      maxCents: maxPrice,
      location: str(req.query.location, 100) || undefined,
      seller: str(req.query.seller, 24) || undefined,
      sort,
      limit,
      offset: (page - 1) * limit
    };
    const items = queryListings(opts);
    const total = countListings(opts);
    res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)), limit });
  });

  api.get('/listings/:id', (req, res) => {
    const id = intOrNull(req.params.id);
    if (!id) throw new HttpError(404, 'NOT_FOUND', 'Listing not found.');
    const listing = getListingDetail(id, req);
    if (!listing) throw new HttpError(404, 'NOT_FOUND', 'Listing not found.');
    if (req.user && req.user.id !== listing.seller.id && listing.status !== 'deleted') {
      recordListingView(listing.id, req);
    }
    const related = queryListings({
      sellerId: listing.seller.id,
      excludeIds: [listing.id],
      status: 'active',
      viewerId: req.user ? req.user.id : 0,
      limit: 4
    });
    res.json({
      listing,
      related,
      viewer: {
        isLoggedIn: Boolean(req.user),
        isOwner: Boolean(req.user && req.user.id === listing.seller.id)
      }
    });
  });

  api.post('/listings', requireVerified, writeLimiter, upload.array('images', 6), (req, res) => {
    const title = str(req.body.title, 120);
    const description = str(req.body.description, 5000);
    const location = str(req.body.location, 120);
    const category = req.body.category;
    const condition = req.body.condition;
    const priceCents = parsePriceToCents(req.body.price);
    const files = req.files || [];

    if (title.length < 3) throw new HttpError(400, 'INVALID_TITLE', 'Title must be at least 3 characters.');
    if (description.length < 10) throw new HttpError(400, 'INVALID_DESCRIPTION', 'Description must be at least 10 characters.');
    if (priceCents === null || priceCents <= 0 || priceCents > 100000000) {
      throw new HttpError(400, 'INVALID_PRICE', 'Enter a valid price greater than zero.');
    }
    if (!CATEGORIES.includes(category)) throw new HttpError(400, 'INVALID_CATEGORY', 'Choose a valid category.');
    if (!CONDITIONS.includes(condition)) throw new HttpError(400, 'INVALID_CONDITION', 'Choose a valid condition.');
    if (!location) throw new HttpError(400, 'INVALID_LOCATION', 'Please add a location.');
    if (!files.length) throw new HttpError(400, 'IMAGE_REQUIRED', 'Add at least one product image.');
    if (files.length > 6) throw new HttpError(400, 'TOO_MANY_IMAGES', 'A listing can have up to 6 images.');

    const deliveryOptions = sanitizeOptions(req.body.deliveryOptions);
    const collectionOptions = sanitizeOptions(req.body.collectionOptions);
    const imageUrls = files.map(saveUploadedImage);
    const timestamp = nowIso();

    let listingId;
    try {
      listingId = db.tx(() => {
        const newId = db.insert(
          `INSERT INTO listings (seller_id, title, description, price_cents, category, condition, location, delivery_options, collection_options, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
          [
            req.user.id,
            title,
            description,
            priceCents,
            category,
            condition,
            location,
            JSON.stringify(deliveryOptions),
            JSON.stringify(collectionOptions),
            timestamp,
            timestamp
          ]
        );
        imageUrls.forEach((url, index) => {
          db.insert('INSERT INTO listing_images (listing_id, url, position) VALUES (?, ?, ?)', [newId, url, index]);
        });
        return newId;
      });
    } catch (err) {
      imageUrls.forEach(removeUploadedImage);
      throw err;
    }
    res.status(201).json({ listing: getListingDetail(listingId, req) });
  });

  api.patch('/listings/:id', requireVerified, writeLimiter, upload.array('images', 6), (req, res) => {
    const id = intOrNull(req.params.id);
    const listing = id ? db.get('SELECT * FROM listings WHERE id = ?', [id]) : null;
    if (!listing || listing.status === 'deleted') throw new HttpError(404, 'NOT_FOUND', 'Listing not found.');
    if (Number(listing.seller_id) !== Number(req.user.id)) throw new HttpError(403, 'FORBIDDEN', 'Only the listing owner can edit it.');
    if (listing.status === 'reserved') throw new HttpError(409, 'LISTING_RESERVED', 'This listing is reserved for a pending checkout.');

    const updates = [];
    const params = [];
    if (req.body.title !== undefined) {
      const title = str(req.body.title, 120);
      if (title.length < 3) throw new HttpError(400, 'INVALID_TITLE', 'Title must be at least 3 characters.');
      updates.push('title = ?');
      params.push(title);
    }
    if (req.body.description !== undefined) {
      const description = str(req.body.description, 5000);
      if (description.length < 10) throw new HttpError(400, 'INVALID_DESCRIPTION', 'Description must be at least 10 characters.');
      updates.push('description = ?');
      params.push(description);
    }
    if (req.body.price !== undefined) {
      const priceCents = parsePriceToCents(req.body.price);
      if (priceCents === null || priceCents <= 0 || priceCents > 100000000) {
        throw new HttpError(400, 'INVALID_PRICE', 'Enter a valid price greater than zero.');
      }
      updates.push('price_cents = ?');
      params.push(priceCents);
    }
    if (req.body.category !== undefined) {
      if (!CATEGORIES.includes(req.body.category)) throw new HttpError(400, 'INVALID_CATEGORY', 'Choose a valid category.');
      updates.push('category = ?');
      params.push(req.body.category);
    }
    if (req.body.condition !== undefined) {
      if (!CONDITIONS.includes(req.body.condition)) throw new HttpError(400, 'INVALID_CONDITION', 'Choose a valid condition.');
      updates.push('condition = ?');
      params.push(req.body.condition);
    }
    if (req.body.location !== undefined) {
      const location = str(req.body.location, 120);
      if (!location) throw new HttpError(400, 'INVALID_LOCATION', 'Please add a location.');
      updates.push('location = ?');
      params.push(location);
    }
    if (req.body.deliveryOptions !== undefined) {
      updates.push('delivery_options = ?');
      params.push(JSON.stringify(sanitizeOptions(req.body.deliveryOptions)));
    }
    if (req.body.collectionOptions !== undefined) {
      updates.push('collection_options = ?');
      params.push(JSON.stringify(sanitizeOptions(req.body.collectionOptions)));
    }
    if (req.body.status !== undefined) {
      const nextStatus = String(req.body.status);
      if (!['active', 'paused', 'sold'].includes(nextStatus)) throw new HttpError(400, 'INVALID_STATUS', 'Invalid listing status.');
      if (listing.status === 'sold' && nextStatus === 'active') {
        throw new HttpError(409, 'INVALID_STATUS', 'A sold listing cannot be reopened.');
      }
      updates.push('status = ?');
      params.push(nextStatus);
    }

    let removeIds = [];
    if (req.body.removeImageIds !== undefined) {
      try {
        const parsed = typeof req.body.removeImageIds === 'string' ? JSON.parse(req.body.removeImageIds) : req.body.removeImageIds;
        if (Array.isArray(parsed)) removeIds = parsed.map(Number).filter(Number.isFinite);
      } catch (err) {
        removeIds = [];
      }
    }
    const existingImages = db.all('SELECT * FROM listing_images WHERE listing_id = ? ORDER BY position, id', [listing.id]);
    const removing = existingImages.filter((img) => removeIds.includes(Number(img.id)));
    const keeping = existingImages.filter((img) => !removeIds.includes(Number(img.id)));
    const newFiles = req.files || [];
    if (keeping.length + newFiles.length > 8) {
      throw new HttpError(400, 'TOO_MANY_IMAGES', 'A listing can have up to 8 images.');
    }
    if (keeping.length + newFiles.length < 1) {
      throw new HttpError(400, 'IMAGE_REQUIRED', 'A listing must keep at least one image.');
    }
    const newUrls = newFiles.map(saveUploadedImage);
    updates.push('updated_at = ?');
    params.push(nowIso(), listing.id);

    try {
      db.tx(() => {
        db.run(`UPDATE listings SET ${updates.join(', ')} WHERE id = ?`, params);
        if (removing.length) {
          db.run(`DELETE FROM listing_images WHERE id IN (${removing.map(() => '?').join(',')})`, removing.map((img) => img.id));
        }
        let position = keeping.length;
        for (const url of newUrls) {
          db.insert('INSERT INTO listing_images (listing_id, url, position) VALUES (?, ?, ?)', [listing.id, url, position]);
          position += 1;
        }
      });
    } catch (err) {
      newUrls.forEach(removeUploadedImage);
      throw err;
    }
    removing.forEach((img) => removeUploadedImage(img.url));
    res.json({ listing: getListingDetail(listing.id, req) });
  });

  api.post('/listings/:id/status', requireVerified, (req, res) => {
    const id = intOrNull(req.params.id);
    const listing = id ? db.get('SELECT * FROM listings WHERE id = ?', [id]) : null;
    if (!listing || listing.status === 'deleted') throw new HttpError(404, 'NOT_FOUND', 'Listing not found.');
    if (Number(listing.seller_id) !== Number(req.user.id)) throw new HttpError(403, 'FORBIDDEN', 'Only the listing owner can change its status.');
    if (listing.status === 'reserved') throw new HttpError(409, 'LISTING_RESERVED', 'This listing is reserved for a pending checkout.');
    const status = String(req.body.status || '');
    if (!['active', 'paused', 'sold'].includes(status)) throw new HttpError(400, 'INVALID_STATUS', 'Invalid listing status.');
    if (listing.status === 'sold' && status === 'active') throw new HttpError(409, 'INVALID_STATUS', 'A sold listing cannot be reopened.');
    db.run('UPDATE listings SET status = ?, updated_at = ? WHERE id = ?', [status, nowIso(), listing.id]);
    res.json({ listing: getListingDetail(listing.id, req) });
  });

  api.delete('/listings/:id', requireVerified, (req, res) => {
    const id = intOrNull(req.params.id);
    const listing = id ? db.get('SELECT * FROM listings WHERE id = ?', [id]) : null;
    if (!listing || listing.status === 'deleted') throw new HttpError(404, 'NOT_FOUND', 'Listing not found.');
    if (Number(listing.seller_id) !== Number(req.user.id)) throw new HttpError(403, 'FORBIDDEN', 'Only the listing owner can delete it.');
    const pending = db.get("SELECT id FROM orders WHERE listing_id = ? AND status = 'pending' LIMIT 1", [listing.id]);
    if (pending) throw new HttpError(409, 'LISTING_RESERVED', 'This listing has a pending checkout and cannot be deleted.');
    const live = db.get("SELECT id FROM orders WHERE listing_id = ? AND status IN ('paid', 'completed') LIMIT 1", [listing.id]);
    if (live) {
      db.run("UPDATE listings SET status = 'paused', updated_at = ? WHERE id = ?", [nowIso(), listing.id]);
      throw new HttpError(409, 'HAS_ORDERS', 'Listings with paid orders cannot be deleted; they were paused instead.');
    }
    db.run("UPDATE listings SET status = 'deleted', updated_at = ? WHERE id = ?", [nowIso(), listing.id]);
    res.json({ ok: true });
  });

  api.get('/me/listings', requireAuth, (req, res) => {
    const items = queryListings({ anyStatus: true, sellerId: req.user.id, viewerId: req.user.id, limit: 48 });
    res.json({ items: items.filter((item) => item.status !== 'deleted') });
  });

  api.get('/me/dashboard', requireAuth, (req, res) => {
    const uid = req.user.id;
    const rows = db.all(
      `SELECT status, COUNT(*) AS count FROM listings WHERE seller_id = ? AND status <> 'deleted' GROUP BY status`,
      [uid]
    );
    const counts = { active: 0, paused: 0, sold: 0, reserved: 0 };
    rows.forEach((row) => {
      counts[row.status] = Number(row.count);
    });
    const viewsRow = db.get("SELECT COALESCE(SUM(views), 0) AS views FROM listings WHERE seller_id = ? AND status <> 'deleted'", [uid]);
    const orders = listOrdersForUser(uid);
    const wallet = walletSummary(uid);
    const recent = queryListings({ anyStatus: true, sellerId: uid, viewerId: uid, limit: 5 }).filter((item) => item.status !== 'deleted');
    const sales = orders.sales;
    const paidSales = sales.filter((o) => o.status === 'paid' || o.status === 'completed');
    res.json({
      counts,
      totalViews: Number(viewsRow.views || 0),
      orders,
      wallet: { balanceCents: wallet.balanceCents, earnedCents: wallet.earnedCents },
      recent,
      stats: {
        paidSalesCount: paidSales.length,
        revenueCents: paidSales.reduce((sum, o) => sum + o.amountCents, 0)
      }
    });
  });

  // -------------------------------------------------------------------------
  // Wishlist, likes, follows, sellers, home
  // -------------------------------------------------------------------------

  function toggleRelation(table, userId, listingId) {
    const existing = db.get(`SELECT 1 AS x FROM ${table} WHERE user_id = ? AND listing_id = ?`, [userId, listingId]);
    if (existing) {
      db.run(`DELETE FROM ${table} WHERE user_id = ? AND listing_id = ?`, [userId, listingId]);
      return false;
    }
    db.run(`INSERT INTO ${table} (user_id, listing_id, created_at) VALUES (?, ?, ?)`, [userId, listingId, nowIso()]);
    return true;
  }

  api.post('/listings/:id/wishlist', requireAuth, (req, res) => {
    const id = intOrNull(req.params.id);
    const listing = id ? db.get("SELECT * FROM listings WHERE id = ? AND status <> 'deleted'", [id]) : null;
    if (!listing) throw new HttpError(404, 'NOT_FOUND', 'Listing not found.');
    const wishlisted = toggleRelation('wishlist', req.user.id, listing.id);
    res.json({ wishlisted });
  });

  api.post('/listings/:id/like', requireAuth, (req, res) => {
    const id = intOrNull(req.params.id);
    const listing = id ? db.get("SELECT * FROM listings WHERE id = ? AND status <> 'deleted'", [id]) : null;
    if (!listing) throw new HttpError(404, 'NOT_FOUND', 'Listing not found.');
    const liked = toggleRelation('likes', req.user.id, listing.id);
    res.json({ liked });
  });

  api.get('/me/wishlist', requireAuth, (req, res) => {
    const ids = db
      .all('SELECT listing_id FROM wishlist WHERE user_id = ? ORDER BY created_at DESC', [req.user.id])
      .map((row) => row.listing_id);
    if (!ids.length) return res.json({ items: [] });
    const items = queryListings({ anyStatus: true, ids, viewerId: req.user.id, limit: 48 }).filter((item) => item.status !== 'deleted');
    res.json({ items });
  });

  api.get('/me/recently-viewed', requireAuth, (req, res) => {
    const ids = db
      .all('SELECT listing_id FROM recently_viewed WHERE user_id = ? ORDER BY viewed_at DESC LIMIT 12', [req.user.id])
      .map((row) => row.listing_id);
    if (!ids.length) return res.json({ items: [] });
    const items = queryListings({ ids, status: 'active', viewerId: req.user.id, limit: 12 });
    res.json({ items });
  });

  api.post('/sellers/:username/follow', requireAuth, (req, res) => {
    const target = getUserByUsername(req.params.username);
    if (!target) throw new HttpError(404, 'NOT_FOUND', 'Seller not found.');
    if (Number(target.id) === Number(req.user.id)) throw new HttpError(400, 'CANNOT_FOLLOW_SELF', 'You cannot follow yourself.');
    const existing = db.get('SELECT 1 AS x FROM follows WHERE follower_id = ? AND seller_id = ?', [req.user.id, target.id]);
    if (existing) {
      db.run('DELETE FROM follows WHERE follower_id = ? AND seller_id = ?', [req.user.id, target.id]);
      return res.json({ following: false });
    }
    db.run('INSERT INTO follows (follower_id, seller_id, created_at) VALUES (?, ?, ?)', [req.user.id, target.id, nowIso()]);
    notify(target.id, 'new_follower', 'New follower', `${req.user.username} started following your shop.`, `/shop/${req.user.username}`);
    res.json({ following: true });
  });

  api.get('/me/following', requireAuth, (req, res) => {
    const rows = db.all(
      `SELECT u.* FROM follows f JOIN users u ON u.id = f.seller_id
       WHERE f.follower_id = ? ORDER BY f.created_at DESC`,
      [req.user.id]
    );
    res.json({
      sellers: rows.map((user) => ({
        ...serializePublicUser(user),
        stats: sellerStats(user.id),
        isFollowing: true
      }))
    });
  });

  api.get('/sellers/:username', (req, res) => {
    const seller = getUserByUsername(req.params.username);
    if (!seller) throw new HttpError(404, 'NOT_FOUND', 'Seller not found.');
    const viewerId = req.user ? req.user.id : 0;
    const listings = queryListings({ sellerId: seller.id, status: 'active', viewerId, limit: 24 });
    const reviews = db.all(
      `SELECT r.*, u.username AS rater_username, u.avatar AS rater_avatar, o.listing_id AS order_listing_id,
       l.title AS listing_title
       FROM reviews r JOIN users u ON u.id = r.rater_id
       JOIN orders o ON o.id = r.order_id JOIN listings l ON l.id = o.listing_id
       WHERE r.seller_id = ? ORDER BY r.created_at DESC LIMIT 20`,
      [seller.id]
    );
    res.json({
      seller: serializePublicUser(seller),
      stats: sellerStats(seller.id),
      listings,
      reviews: reviews.map((review) => ({
        id: review.id,
        rating: review.rating,
        body: review.body,
        createdAt: review.created_at,
        rater: { username: review.rater_username, avatar: review.rater_avatar },
        listingTitle: review.listing_title,
        listingId: review.order_listing_id
      })),
      isFollowing: Boolean(viewerId && db.get('SELECT 1 AS x FROM follows WHERE follower_id = ? AND seller_id = ?', [viewerId, seller.id])),
      isSelf: Boolean(viewerId && Number(viewerId) === Number(seller.id))
    });
  });

  api.get('/home', (req, res) => {
    const viewerId = req.user ? req.user.id : 0;
    const recent = queryListings({ status: 'active', sort: 'newest', limit: 8, viewerId });

    const categoryCounts = db.all("SELECT category, COUNT(*) AS count FROM listings WHERE status = 'active' GROUP BY category");
    const countMap = new Map(categoryCounts.map((row) => [row.category, Number(row.count)]));
    const popularCategories = CATEGORIES
      .map((slug) => ({ slug, count: countMap.get(slug) || 0 }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    const cutoff = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
    const trendingRows = db.all(
      `SELECT * FROM (
        SELECT l.id,
          COALESCE(v.c, 0) * 1 + COALESCE(lk.c, 0) * 3 + COALESCE(w.c, 0) * 5 + COALESCE(o.c, 0) * 10 AS score
        FROM listings l
        LEFT JOIN (SELECT listing_id, COUNT(*) AS c FROM listing_views WHERE created_at > ? GROUP BY listing_id) v ON v.listing_id = l.id
        LEFT JOIN (SELECT listing_id, COUNT(*) AS c FROM likes WHERE created_at > ? GROUP BY listing_id) lk ON lk.listing_id = l.id
        LEFT JOIN (SELECT listing_id, COUNT(*) AS c FROM wishlist WHERE created_at > ? GROUP BY listing_id) w ON w.listing_id = l.id
        LEFT JOIN (SELECT listing_id, COUNT(*) AS c FROM orders WHERE status IN ('paid', 'completed') AND COALESCE(paid_at, created_at) > ? GROUP BY listing_id) o ON o.listing_id = l.id
        WHERE l.status = 'active'
      ) WHERE score > 0 ORDER BY score DESC, id DESC LIMIT 8`,
      [cutoff, cutoff, cutoff, cutoff]
    );
    const trendingIds = trendingRows.map((row) => Number(row.id));
    const trending = trendingIds.length
      ? queryListings({ ids: trendingIds, status: 'active', viewerId, limit: 8 })
      : [];

    let affinityCategories = [];
    if (viewerId) {
      affinityCategories = db
        .all(
          `SELECT category, COUNT(*) AS c FROM (
             SELECT l.category FROM wishlist w JOIN listings l ON l.id = w.listing_id WHERE w.user_id = ?
             UNION ALL
             SELECT l.category FROM likes lk JOIN listings l ON l.id = lk.listing_id WHERE lk.user_id = ?
             UNION ALL
             SELECT l.category FROM recently_viewed rv JOIN listings l ON l.id = rv.listing_id WHERE rv.user_id = ?
             UNION ALL
             SELECT l.category FROM follows f JOIN listings l ON l.seller_id = f.seller_id WHERE f.follower_id = ? AND l.status = 'active'
           ) GROUP BY category ORDER BY c DESC LIMIT 3`,
          [viewerId, viewerId, viewerId, viewerId]
        )
        .map((row) => row.category);
    }
    if (!affinityCategories.length) {
      affinityCategories = categoryCounts
        .sort((a, b) => Number(b.count) - Number(a.count))
        .slice(0, 2)
        .map((row) => row.category);
    }
    const recommended = affinityCategories.length
      ? queryListings({
          categoryIn: affinityCategories,
          excludeSellerId: viewerId || undefined,
          status: 'active',
          sort: 'newest',
          viewerId,
          limit: 8
        })
      : [];

    const nearLocation = (req.user && req.user.location) || str(req.query.location, 100);
    let nearYou = { needsLocation: !nearLocation, location: nearLocation || '', items: [] };
    if (nearLocation) {
      const city = nearLocation.split(',')[0].trim();
      nearYou.items = queryListings({
        location: city,
        status: 'active',
        sort: 'newest',
        viewerId,
        limit: 8
      });
    }

    const sellerCandidateRows = db.all(
      `SELECT u.id FROM users u
       WHERE EXISTS (SELECT 1 FROM listings l WHERE l.seller_id = u.id AND l.status = 'active')
         AND EXISTS (SELECT 1 FROM reviews r WHERE r.seller_id = u.id)
       UNION
       SELECT u.id FROM users u
       WHERE EXISTS (SELECT 1 FROM listings l WHERE l.seller_id = u.id AND l.status = 'active')
         AND EXISTS (SELECT 1 FROM orders o WHERE o.seller_id = u.id AND o.status IN ('paid', 'completed'))
       LIMIT 30`
    );
    const featuredSellers = sellerCandidateRows
      .map((row) => {
        const user = db.get('SELECT * FROM users WHERE id = ?', [row.id]);
        const stats = sellerStats(user.id);
        return {
          ...serializePublicUser(user),
          stats,
          isFollowing: Boolean(viewerId && db.get('SELECT 1 AS x FROM follows WHERE follower_id = ? AND seller_id = ?', [viewerId, user.id])),
          score: (stats.rating || 0) * (stats.reviewCount || 0) + stats.soldCount * 2 + stats.followers * 0.5
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map(({ score, ...rest }) => rest);

    const shopCandidateRows = db.all(
      `SELECT * FROM (
        SELECT u.id, u.username, u.full_name, u.avatar, u.location, u.created_at,
          (SELECT COUNT(*) FROM listings l WHERE l.seller_id = u.id AND l.status = 'active') AS active_count,
          (SELECT COUNT(*) FROM orders o WHERE o.seller_id = u.id AND o.status IN ('paid', 'completed')) AS sold_count,
          (SELECT COUNT(*) FROM follows f WHERE f.seller_id = u.id) AS followers
        FROM users u
      ) WHERE active_count > 0 ORDER BY active_count DESC, sold_count DESC, followers DESC LIMIT 6`
    );
    const popularShops = shopCandidateRows.map((row) => ({
      id: row.id,
      username: row.username,
      fullName: row.full_name,
      avatar: row.avatar,
      location: row.location,
      activeListings: Number(row.active_count),
      soldCount: Number(row.sold_count),
      followers: Number(row.followers),
      isFollowing: Boolean(viewerId && db.get('SELECT 1 AS x FROM follows WHERE follower_id = ? AND seller_id = ?', [viewerId, row.id]))
    }));

    res.json({
      recent,
      trending,
      recommended,
      popularCategories,
      nearYou,
      featuredSellers,
      popularShops,
      allCategories: CATEGORIES
    });
  });

  // -------------------------------------------------------------------------
  // Offers
  // -------------------------------------------------------------------------

  api.post('/listings/:id/offers', requireVerified, (req, res) => {
    const listingId = intOrNull(req.params.id);
    const listing = listingId ? db.get('SELECT * FROM listings WHERE id = ?', [listingId]) : null;
    if (!listing || listing.status === 'deleted') throw new HttpError(404, 'NOT_FOUND', 'Listing not found.');
    if (Number(listing.seller_id) === Number(req.user.id)) throw new HttpError(400, 'OWN_LISTING', 'You cannot make an offer on your own listing.');
    if (listing.status !== 'active') throw new HttpError(409, 'LISTING_UNAVAILABLE', 'This listing is not available for offers.');
    if (isBlockedBetween(listing.seller_id, req.user.id)) throw new HttpError(403, 'BLOCKED', 'You cannot make an offer on this listing.');
    const amountCents = parsePriceToCents(req.body.amount);
    if (amountCents === null || amountCents <= 0 || amountCents > 100000000) {
      throw new HttpError(400, 'INVALID_AMOUNT', 'Enter a valid offer amount.');
    }
    if (amountCents > listing.price_cents * 2) {
      throw new HttpError(400, 'INVALID_AMOUNT', 'Offer amount is too high.');
    }
    const timestamp = nowIso();
    const existing = db.get(
      "SELECT * FROM offers WHERE listing_id = ? AND buyer_id = ? AND status IN ('pending', 'countered') ORDER BY id DESC LIMIT 1",
      [listing.id, req.user.id]
    );
    let offerId;
    if (existing) {
      db.run('UPDATE offers SET amount_cents = ?, status = ?, last_actor = ?, updated_at = ? WHERE id = ?', [amountCents, 'pending', 'buyer', timestamp, existing.id]);
      offerId = existing.id;
    } else {
      offerId = db.insert(
        "INSERT INTO offers (listing_id, buyer_id, seller_id, amount_cents, status, last_actor, created_at, updated_at) VALUES (?, ?, ?, ?, 'pending', 'buyer', ?, ?)",
        [listing.id, req.user.id, listing.seller_id, amountCents, timestamp, timestamp]
      );
    }
    notify(
      listing.seller_id,
      'offer_received',
      'New offer',
      `${req.user.username} offered ${(amountCents / 100).toFixed(2)} ${listing.currency} for "${listing.title}".`,
      `/listing/${listing.id}`
    );
    res.status(201).json({ offer: serializeOffer(getOfferRow(offerId)) });
  });

  api.get('/listings/:id/offers', requireAuth, (req, res) => {
    const listingId = intOrNull(req.params.id);
    const listing = listingId ? db.get('SELECT * FROM listings WHERE id = ?', [listingId]) : null;
    if (!listing || listing.status === 'deleted') throw new HttpError(404, 'NOT_FOUND', 'Listing not found.');
    const isOwner = Number(listing.seller_id) === Number(req.user.id);
    const rows = isOwner
      ? db.all(`${offerSelect} WHERE o.listing_id = ? ORDER BY o.id DESC`, [listing.id])
      : db.all(`${offerSelect} WHERE o.listing_id = ? AND o.buyer_id = ? ORDER BY o.id DESC`, [listing.id, req.user.id]);
    res.json({
      offers: rows.map(serializeOffer),
      isOwner,
      listingStatus: listing.status,
      listingPriceCents: listing.price_cents
    });
  });

  api.get('/me/offers', requireAuth, (req, res) => {
    const buyer = db.all(`${offerSelect} WHERE o.buyer_id = ? ORDER BY o.id DESC`, [req.user.id]).map(serializeOffer);
    const seller = db.all(`${offerSelect} WHERE o.seller_id = ? ORDER BY o.id DESC`, [req.user.id]).map(serializeOffer);
    res.json({ buyer, seller });
  });

  api.post('/offers/:id/respond', requireVerified, (req, res) => {
    const offerId = intOrNull(req.params.id);
    const offer = offerId ? getOfferRow(offerId) : null;
    if (!offer) throw new HttpError(404, 'NOT_FOUND', 'Offer not found.');
    const action = String(req.body.action || '');
    const uid = Number(req.user.id);
    const isSeller = uid === Number(offer.seller_id);
    const isBuyer = uid === Number(offer.buyer_id);
    if (!isSeller && !isBuyer) throw new HttpError(403, 'FORBIDDEN', 'You cannot respond to this offer.');

    const listing = db.get('SELECT * FROM listings WHERE id = ?', [offer.listing_id]);
    if (!listing || listing.status === 'deleted') throw new HttpError(404, 'NOT_FOUND', 'Listing not found.');
    const timestamp = nowIso();

    if (action === 'withdraw') {
      if (!isBuyer || !['pending', 'countered'].includes(offer.status)) {
        throw new HttpError(409, 'INVALID_STATE', 'This offer can no longer be withdrawn.');
      }
      db.run("UPDATE offers SET status = 'withdrawn', updated_at = ? WHERE id = ?", [timestamp, offer.id]);
      return res.json({ offer: serializeOffer(getOfferRow(offer.id)) });
    }

    if (offer.status === 'pending') {
      if (!isSeller) throw new HttpError(403, 'FORBIDDEN', 'Only the seller can respond to this offer.');
      if (action === 'accept') {
        if (listing.status !== 'active') throw new HttpError(409, 'LISTING_UNAVAILABLE', 'This listing is not available.');
        db.tx(() => {
          db.run("UPDATE offers SET status = 'accepted', last_actor = 'seller', updated_at = ? WHERE id = ?", [timestamp, offer.id]);
          db.run(
            "UPDATE offers SET status = 'rejected', updated_at = ? WHERE listing_id = ? AND id <> ? AND status IN ('pending', 'countered')",
            [timestamp, offer.listing_id, offer.id]
          );
        });
        notify(offer.buyer_id, 'offer_accepted', 'Offer accepted', `Your offer for "${offer.listing_title}" was accepted. You can now check out at the agreed price.`, `/listing/${offer.listing_id}`);
        return res.json({ offer: serializeOffer(getOfferRow(offer.id)) });
      }
      if (action === 'reject') {
        db.run("UPDATE offers SET status = 'rejected', updated_at = ? WHERE id = ?", [timestamp, offer.id]);
        notify(offer.buyer_id, 'offer_rejected', 'Offer declined', `Your offer for "${offer.listing_title}" was declined.`, `/listing/${offer.listing_id}`);
        return res.json({ offer: serializeOffer(getOfferRow(offer.id)) });
      }
      if (action === 'counter') {
        const amountCents = parsePriceToCents(req.body.amount);
        if (amountCents === null || amountCents <= 0 || amountCents > 100000000) {
          throw new HttpError(400, 'INVALID_AMOUNT', 'Enter a valid counteroffer amount.');
        }
        db.run(
          "UPDATE offers SET amount_cents = ?, status = 'countered', last_actor = 'seller', updated_at = ? WHERE id = ?",
          [amountCents, timestamp, offer.id]
        );
        notify(offer.buyer_id, 'counter_offer', 'Counteroffer received', `The seller proposed ${(amountCents / 100).toFixed(2)} ${listing.currency} for "${offer.listing_title}".`, `/listing/${offer.listing_id}`);
        return res.json({ offer: serializeOffer(getOfferRow(offer.id)) });
      }
      throw new HttpError(400, 'INVALID_ACTION', 'Unsupported offer action.');
    }

    if (offer.status === 'countered') {
      if (!isBuyer) throw new HttpError(403, 'FORBIDDEN', 'Only the buyer can respond to a counteroffer.');
      if (action === 'accept') {
        if (listing.status !== 'active') throw new HttpError(409, 'LISTING_UNAVAILABLE', 'This listing is not available.');
        db.run("UPDATE offers SET status = 'accepted', last_actor = 'buyer', updated_at = ? WHERE id = ?", [timestamp, offer.id]);
        notify(offer.seller_id, 'offer_accepted', 'Counteroffer accepted', `The buyer accepted your counteroffer for "${offer.listing_title}".`, `/offers`);
        return res.json({ offer: serializeOffer(getOfferRow(offer.id)) });
      }
      if (action === 'reject') {
        db.run("UPDATE offers SET status = 'rejected', updated_at = ? WHERE id = ?", [timestamp, offer.id]);
        notify(offer.seller_id, 'offer_rejected', 'Counteroffer declined', `The buyer declined your counteroffer for "${offer.listing_title}".`, `/offers`);
        return res.json({ offer: serializeOffer(getOfferRow(offer.id)) });
      }
      throw new HttpError(400, 'INVALID_ACTION', 'Unsupported offer action.');
    }

    throw new HttpError(409, 'INVALID_STATE', 'This offer has already been finalized.');
  });

  // -------------------------------------------------------------------------
  // Messaging, notifications, reports, blocks
  // -------------------------------------------------------------------------

  api.get('/conversations', requireAuth, (req, res) => {
    const uid = req.user.id;
    const rows = db.all(
      `SELECT c.*,
        l.title AS listing_title,
        (SELECT url FROM listing_images li WHERE li.listing_id = l.id ORDER BY li.position, li.id LIMIT 1) AS listing_cover,
        CASE WHEN c.buyer_id = ? THEN c.seller_id ELSE c.buyer_id END AS other_id,
        (SELECT body FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_body,
        (SELECT created_at FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_at,
        (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_id <> ? AND m.read_at IS NULL) AS unread
       FROM conversations c JOIN listings l ON l.id = c.listing_id
       WHERE c.buyer_id = ? OR c.seller_id = ?
       ORDER BY c.updated_at DESC LIMIT 100`,
      [uid, uid, uid, uid]
    );
    const conversations = rows.map((row) => {
      const other = db.get('SELECT id, username, avatar FROM users WHERE id = ?', [row.other_id]);
      return {
        id: row.id,
        listingId: row.listing_id,
        listingTitle: row.listing_title,
        listingCover: row.listing_cover,
        otherUser: other ? { id: other.id, username: other.username, avatar: other.avatar } : null,
        lastMessage: row.last_body || '',
        lastAt: row.last_at || row.created_at,
        unread: Number(row.unread || 0)
      };
    });
    res.json({ conversations });
  });

  api.post('/conversations', requireAuth, (req, res) => {
    const listingId = intOrNull(req.body.listingId);
    const listing = listingId ? db.get("SELECT * FROM listings WHERE id = ? AND status <> 'deleted'", [listingId]) : null;
    if (!listing) throw new HttpError(404, 'NOT_FOUND', 'Listing not found.');
    if (Number(listing.seller_id) === Number(req.user.id)) throw new HttpError(400, 'OWN_LISTING', 'You cannot message yourself about your own listing.');
    if (isBlockedBetween(listing.seller_id, req.user.id)) throw new HttpError(403, 'BLOCKED', 'Messaging is unavailable with this user.');
    const timestamp = nowIso();
    let conversation = db.get('SELECT * FROM conversations WHERE listing_id = ? AND buyer_id = ? AND seller_id = ?', [listing.id, req.user.id, listing.seller_id]);
    if (!conversation) {
      const id = db.insert(
        'INSERT INTO conversations (listing_id, buyer_id, seller_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [listing.id, req.user.id, listing.seller_id, timestamp, timestamp]
      );
      conversation = db.get('SELECT * FROM conversations WHERE id = ?', [id]);
    }
    const body = str(req.body.message, 4000);
    if (body) {
      db.insert('INSERT INTO messages (conversation_id, sender_id, body, created_at) VALUES (?, ?, ?, ?)', [conversation.id, req.user.id, body, timestamp]);
      db.run('UPDATE conversations SET updated_at = ? WHERE id = ?', [timestamp, conversation.id]);
      notify(listing.seller_id, 'message', 'New message', `${req.user.username} sent you a message about "${listing.title}".`, `/messages/${conversation.id}`);
    }
    res.status(201).json({ conversationId: conversation.id });
  });

  api.get('/conversations/:id', requireAuth, (req, res) => {
    const cid = intOrNull(req.params.id);
    const row = cid ? getConversationRow(cid) : null;
    if (!row || !conversationParticipant(row, req.user.id)) throw new HttpError(404, 'NOT_FOUND', 'Conversation not found.');
    res.json({ conversation: getConversationDetail(row, req.user.id) });
  });

  api.post('/conversations/:id/messages', requireAuth, writeLimiter, (req, res) => {
    const cid = intOrNull(req.params.id);
    const row = cid ? getConversationRow(cid) : null;
    if (!row || !conversationParticipant(row, req.user.id)) throw new HttpError(404, 'NOT_FOUND', 'Conversation not found.');
    if (isBlockedBetween(row.buyer_id, row.seller_id)) throw new HttpError(403, 'BLOCKED', 'Messaging is unavailable in this conversation.');
    const body = str(req.body.body, 4000);
    if (!body) throw new HttpError(400, 'EMPTY_MESSAGE', 'Message cannot be empty.');
    const timestamp = nowIso();
    const messageId = db.tx(() => {
      const id = db.insert('INSERT INTO messages (conversation_id, sender_id, body, created_at) VALUES (?, ?, ?, ?)', [row.id, req.user.id, body, timestamp]);
      db.run('UPDATE conversations SET updated_at = ? WHERE id = ?', [timestamp, row.id]);
      return id;
    });
    const otherId = Number(row.buyer_id) === Number(req.user.id) ? row.seller_id : row.buyer_id;
    notify(otherId, 'message', 'New message', `${req.user.username} sent you a message about "${row.listing_title}".`, `/messages/${row.id}`);
    const message = db.get(
      'SELECT m.*, u.username AS sender_username, u.avatar AS sender_avatar FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ?',
      [messageId]
    );
    res.status(201).json({ message: serializeMessage(message) });
  });

  api.get('/notifications', requireAuth, (req, res) => {
    const items = db.all('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50', [req.user.id]);
    const unread = db.get('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read_at IS NULL', [req.user.id]);
    res.json({
      items: items.map((item) => ({
        id: item.id,
        type: item.type,
        title: item.title,
        body: item.body,
        link: item.link,
        readAt: item.read_at,
        createdAt: item.created_at
      })),
      unreadCount: Number(unread.c || 0)
    });
  });

  api.post('/notifications/read', requireAuth, (req, res) => {
    const id = intOrNull(req.body.id);
    if (id) {
      db.run('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL', [nowIso(), id, req.user.id]);
    } else {
      db.run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', [nowIso(), req.user.id]);
    }
    res.json({ ok: true });
  });

  api.post('/reports', requireAuth, (req, res) => {
    const targetType = String(req.body.targetType || '');
    const targetId = intOrNull(req.body.targetId);
    const reason = str(req.body.reason, 120);
    const details = str(req.body.details, 1000);
    if (!['listing', 'user', 'message'].includes(targetType) || !targetId) {
      throw new HttpError(400, 'INVALID_REPORT', 'Invalid report target.');
    }
    if (!reason) throw new HttpError(400, 'INVALID_REPORT', 'Please choose a reason.');
    if (targetType === 'listing') {
      if (!db.get('SELECT id FROM listings WHERE id = ?', [targetId])) throw new HttpError(404, 'NOT_FOUND', 'Listing not found.');
    } else if (targetType === 'user') {
      if (targetId === req.user.id) throw new HttpError(400, 'INVALID_REPORT', 'You cannot report yourself.');
      if (!db.get('SELECT id FROM users WHERE id = ?', [targetId])) throw new HttpError(404, 'NOT_FOUND', 'User not found.');
    } else if (targetType === 'message') {
      const message = db.get('SELECT m.*, c.buyer_id, c.seller_id FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE m.id = ?', [targetId]);
      if (!message || conversationParticipant(message, req.user.id) === false) {
        throw new HttpError(404, 'NOT_FOUND', 'Message not found.');
      }
    }
    db.insert(
      'INSERT INTO reports (reporter_id, target_type, target_id, reason, details, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [req.user.id, targetType, targetId, reason, details, nowIso()]
    );
    res.status(201).json({ ok: true });
  });

  api.post('/users/:id/block', requireAuth, (req, res) => {
    const targetId = intOrNull(req.params.id);
    if (!targetId) throw new HttpError(400, 'INVALID_USER', 'Invalid user.');
    if (targetId === req.user.id) throw new HttpError(400, 'CANNOT_BLOCK_SELF', 'You cannot block yourself.');
    if (!db.get('SELECT id FROM users WHERE id = ?', [targetId])) throw new HttpError(404, 'NOT_FOUND', 'User not found.');
    const existing = db.get('SELECT 1 AS x FROM blocks WHERE blocker_id = ? AND blocked_id = ?', [req.user.id, targetId]);
    if (existing) {
      db.run('DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?', [req.user.id, targetId]);
      return res.json({ blocked: false });
    }
    db.run('INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)', [req.user.id, targetId, nowIso()]);
    res.json({ blocked: true });
  });

  api.get('/me/blocks', requireAuth, (req, res) => {
    const rows = db.all(
      `SELECT u.id, u.username, u.avatar, u.full_name FROM blocks b JOIN users u ON u.id = b.blocked_id
       WHERE b.blocker_id = ? ORDER BY b.created_at DESC`,
      [req.user.id]
    );
    res.json({ users: rows.map((row) => ({ id: row.id, username: row.username, avatar: row.avatar, fullName: row.full_name })) });
  });

  // -------------------------------------------------------------------------
  // Checkout, orders, Stripe
  // -------------------------------------------------------------------------

  api.post('/orders/checkout', requireVerified, writeLimiter, async (req, res) => {
    if (!lib.paymentsEnabled()) {
      throw new HttpError(503, 'PAYMENTS_NOT_CONFIGURED', 'Online payments are not configured yet. Add STRIPE_SECRET_KEY in Settings → Environment variables to enable checkout.');
    }
    const listingId = intOrNull(req.body.listingId);
    const offerId = intOrNull(req.body.offerId);
    let listing = listingId ? db.get('SELECT * FROM listings WHERE id = ?', [listingId]) : null;
    if (!listing || listing.status === 'deleted') throw new HttpError(404, 'NOT_FOUND', 'Listing not found.');
    if (Number(listing.seller_id) === Number(req.user.id)) throw new HttpError(400, 'OWN_LISTING', 'You cannot buy your own listing.');
    if (isBlockedBetween(listing.seller_id, req.user.id)) throw new HttpError(403, 'BLOCKED', 'Checkout is unavailable for this seller.');

    if (listing.status === 'reserved') {
      const pending = db.get("SELECT * FROM orders WHERE listing_id = ? AND status = 'pending' ORDER BY id DESC LIMIT 1", [listing.id]);
      const stale = pending && Date.now() - new Date(pending.created_at).getTime() > 20 * 60 * 1000;
      if (stale && pending.stripe_session_id) {
        await cancelStripeSession(pending.stripe_session_id);
        expireOrder(pending.id, 'expired');
        listing = db.get('SELECT * FROM listings WHERE id = ?', [listingId]);
      }
    }
    if (listing.status !== 'active') throw new HttpError(409, 'LISTING_UNAVAILABLE', 'This listing is no longer available.');

    let amountCents = listing.price_cents;
    let useOfferId = null;
    if (offerId) {
      const offer = db.get('SELECT * FROM offers WHERE id = ?', [offerId]);
      if (!offer || Number(offer.listing_id) !== Number(listing.id) || Number(offer.buyer_id) !== Number(req.user.id)) {
        throw new HttpError(404, 'NOT_FOUND', 'Offer not found.');
      }
      if (offer.status !== 'accepted') throw new HttpError(409, 'OFFER_NOT_ACCEPTED', 'This offer is not ready for checkout.');
      amountCents = offer.amount_cents;
      useOfferId = offer.id;
    }
    if (!amountCents || amountCents <= 0) throw new HttpError(400, 'INVALID_AMOUNT', 'Invalid order amount.');

    const timestamp = nowIso();
    let orderId;
    try {
      orderId = db.tx(() => {
        const id = db.insert(
          `INSERT INTO orders (listing_id, buyer_id, seller_id, offer_id, amount_cents, currency, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`,
          [listing.id, req.user.id, listing.seller_id, useOfferId, amountCents, listing.currency, timestamp]
        );
        db.run("UPDATE listings SET status = 'reserved', updated_at = ? WHERE id = ?", [timestamp, listing.id]);
        return id;
      });
    } catch (err) {
      throw new HttpError(409, 'LISTING_UNAVAILABLE', 'This listing is currently being purchased.');
    }

    let session;
    try {
      session = await createStripeCheckoutSession(
        { id: orderId, amount_cents: amountCents, currency: listing.currency },
        { title: listing.title, baseUrl: baseUrl(req) }
      );
    } catch (err) {
      expireOrder(orderId, 'cancelled');
      throw new HttpError(502, 'PAYMENT_PROVIDER_ERROR', err.message || 'Could not start checkout with the payment provider.');
    }
    if (!session || !session.url) {
      expireOrder(orderId, 'cancelled');
      throw new HttpError(502, 'PAYMENT_PROVIDER_ERROR', 'Payment provider did not return a checkout URL.');
    }
    db.run('UPDATE orders SET stripe_session_id = ? WHERE id = ?', [session.id, orderId]);
    res.status(201).json({ orderId, url: session.url });
  });

  api.post('/stripe/webhook', (req, res) => {
    if (!lib.webhooksEnabled()) {
      return res.status(503).json({ error: 'WEBHOOK_NOT_CONFIGURED', message: 'Stripe webhook secret is not configured.' });
    }
    const verification = verifyStripeWebhook(req.rawBody || '', req.headers['stripe-signature']);
    if (!verification.ok) {
      return res.status(400).json({ error: verification.reason || 'INVALID_SIGNATURE' });
    }
    let event;
    try {
      event = JSON.parse(req.rawBody);
    } catch (err) {
      return res.status(400).json({ error: 'INVALID_PAYLOAD' });
    }
    const object = event && event.data && event.data.object ? event.data.object : {};
    const orderId = Number(object.metadata && object.metadata.order_id) || 0;
    if (orderId) {
      const order = getOrder(orderId);
      if (order && order.stripe_session_id && object.id && order.stripe_session_id !== object.id) {
        return res.status(409).json({ error: 'SESSION_MISMATCH' });
      }
      if (['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type)) {
        if (order && object.payment_status === 'paid') {
          markListingSoldAndCredit(order.id, object.payment_intent || null);
        }
      } else if (['checkout.session.expired', 'checkout.session.async_payment_failed'].includes(event.type)) {
        if (order) expireOrder(order.id, 'expired');
      }
    }
    res.json({ received: true });
  });

  api.get('/orders', requireAuth, (req, res) => {
    res.json(listOrdersForUser(req.user.id));
  });

  api.post('/orders/:id/sync', requireAuth, async (req, res) => {
    const orderId = intOrNull(req.params.id);
    const order = orderId ? getOrder(orderId) : null;
    if (!order || Number(order.buyer_id) !== Number(req.user.id)) throw new HttpError(404, 'NOT_FOUND', 'Order not found.');
    if (order.status === 'pending' && order.stripe_session_id && lib.paymentsEnabled()) {
      try {
        const session = await stripeRequest(`checkout/sessions/${order.stripe_session_id}`);
        if (session.payment_status === 'paid') {
          markListingSoldAndCredit(order.id, session.payment_intent || null);
        } else if (session.status === 'expired') {
          expireOrder(order.id, 'expired');
        }
      } catch (err) {
        throw new HttpError(502, 'PAYMENT_PROVIDER_ERROR', 'Could not confirm the payment with the payment provider.');
      }
    }
    res.json({ order: getOrderFull(order.id) });
  });

  api.post('/orders/:id/cancel', requireAuth, async (req, res) => {
    const orderId = intOrNull(req.params.id);
    const order = orderId ? getOrder(orderId) : null;
    if (!order || Number(order.buyer_id) !== Number(req.user.id)) throw new HttpError(404, 'NOT_FOUND', 'Order not found.');
    if (order.status !== 'pending') return res.json({ order: getOrderFull(order.id) });
    if (order.stripe_session_id && lib.paymentsEnabled()) {
      try {
        const session = await stripeRequest(`checkout/sessions/${order.stripe_session_id}`);
        if (session.payment_status === 'paid') {
          markListingSoldAndCredit(order.id, session.payment_intent || null);
          return res.json({ order: getOrderFull(order.id) });
        }
        if (session.status === 'open') await cancelStripeSession(order.stripe_session_id);
      } catch (err) {
        throw new HttpError(502, 'PAYMENT_PROVIDER_ERROR', 'Could not cancel the checkout with the payment provider.');
      }
    }
    expireOrder(order.id, 'cancelled');
    res.json({ order: getOrderFull(order.id) });
  });

  api.post('/orders/:id/complete', requireAuth, (req, res) => {
    const orderId = intOrNull(req.params.id);
    const order = orderId ? getOrder(orderId) : null;
    if (!order || Number(order.buyer_id) !== Number(req.user.id)) throw new HttpError(404, 'NOT_FOUND', 'Order not found.');
    if (order.status === 'completed') return res.json({ order: getOrderFull(order.id) });
    if (order.status !== 'paid') throw new HttpError(409, 'INVALID_STATE', 'Only paid orders can be marked as received.');
    db.run("UPDATE orders SET status = 'completed', completed_at = ? WHERE id = ?", [nowIso(), order.id]);
    notify(order.seller_id, 'order_completed', 'Order completed', `The buyer confirmed receipt for order #${order.id}.`, `/orders`);
    res.json({ order: getOrderFull(order.id) });
  });

  api.post('/orders/:id/review', requireAuth, (req, res) => {
    const orderId = intOrNull(req.params.id);
    const order = orderId ? getOrder(orderId) : null;
    if (!order || Number(order.buyer_id) !== Number(req.user.id)) throw new HttpError(404, 'NOT_FOUND', 'Order not found.');
    if (order.status !== 'completed') throw new HttpError(409, 'INVALID_STATE', 'You can review a seller after confirming receipt.');
    if (db.get('SELECT id FROM reviews WHERE order_id = ?', [order.id])) throw new HttpError(409, 'ALREADY_REVIEWED', 'You already reviewed this order.');
    const rating = Number(req.body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new HttpError(400, 'INVALID_RATING', 'Rating must be between 1 and 5.');
    const body = str(req.body.body, 500);
    db.insert(
      'INSERT INTO reviews (order_id, rater_id, seller_id, rating, body, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [order.id, req.user.id, order.seller_id, rating, body, nowIso()]
    );
    notify(order.seller_id, 'review_received', 'New review', `You received a ${rating}-star review from ${req.user.username}.`, `/shop/${req.user.username}`);
    res.status(201).json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // Wallet & payouts
  // -------------------------------------------------------------------------

  api.get('/wallet', requireAuth, (req, res) => {
    res.json({
      ...walletSummary(req.user.id),
      paymentsEnabled: lib.paymentsEnabled(),
      platformFeePercent: PLATFORM_FEE_PERCENT,
      currency: 'USD'
    });
  });

  api.post('/wallet/payouts', requireVerified, (req, res) => {
    const amountCents = intOrNull(req.body.amountCents);
    if (!amountCents || amountCents < 500) throw new HttpError(400, 'INVALID_PAYOUT', 'Minimum payout request is 5.00 USD.');
    const summary = walletSummary(req.user.id);
    if (amountCents > summary.balanceCents) {
      throw new HttpError(400, 'INSUFFICIENT_BALANCE', 'Payout amount exceeds your available balance.');
    }
    const timestamp = nowIso();
    const payoutId = db.tx(() => {
      const id = db.insert(
        "INSERT INTO payout_requests (user_id, amount_cents, status, created_at) VALUES (?, ?, 'pending', ?)",
        [req.user.id, amountCents, timestamp]
      );
      db.insert(
        'INSERT INTO wallet_entries (user_id, payout_id, type, amount_cents, description, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [req.user.id, id, 'payout_hold', -amountCents, `Payout request #${id}`, timestamp]
      );
      return id;
    });
    const admins = db.all("SELECT id FROM users WHERE role = 'admin'");
    for (const admin of admins) {
      notify(admin.id, 'payout_requested', 'New payout request', `${req.user.username} requested a payout of ${(amountCents / 100).toFixed(2)} USD.`, '/admin');
    }
    res.status(201).json({ payoutId, wallet: walletSummary(req.user.id) });
  });

  // -------------------------------------------------------------------------
  // Admin & moderation
  // -------------------------------------------------------------------------

  api.get('/admin/overview', requireAdmin, (req, res) => {
    const users = db.get('SELECT COUNT(*) AS c FROM users');
    const activeListings = db.get("SELECT COUNT(*) AS c FROM listings WHERE status = 'active'");
    const paidOrders = db.get("SELECT COUNT(*) AS c, COALESCE(SUM(amount_cents), 0) AS gross, COALESCE(SUM(platform_fee_cents), 0) AS fees FROM orders WHERE status IN ('paid', 'completed')");
    const openReports = db.get("SELECT COUNT(*) AS c FROM reports WHERE status = 'open'");
    const pendingPayouts = db.get("SELECT COUNT(*) AS c, COALESCE(SUM(amount_cents), 0) AS total FROM payout_requests WHERE status = 'pending'");
    res.json({
      users: Number(users.c || 0),
      activeListings: Number(activeListings.c || 0),
      paidOrders: Number(paidOrders.c || 0),
      grossVolumeCents: Number(paidOrders.gross || 0),
      feeRevenueCents: Number(paidOrders.fees || 0),
      openReports: Number(openReports.c || 0),
      pendingPayouts: Number(pendingPayouts.c || 0),
      pendingPayoutTotalCents: Number(pendingPayouts.total || 0),
      paymentsEnabled: lib.paymentsEnabled()
    });
  });

  api.get('/admin/payouts', requireAdmin, (req, res) => {
    const rows = db.all(
      `SELECT p.*, u.username, u.email FROM payout_requests p JOIN users u ON u.id = p.user_id
       ORDER BY CASE WHEN p.status = 'pending' THEN 0 ELSE 1 END, p.id DESC LIMIT 200`
    );
    res.json({
      payouts: rows.map((row) => ({
        id: row.id,
        userId: row.user_id,
        username: row.username,
        email: row.email,
        amountCents: row.amount_cents,
        status: row.status,
        reference: row.payout_reference,
        createdAt: row.created_at,
        processedAt: row.processed_at
      }))
    });
  });

  api.post('/admin/payouts/:id/decide', requireAdmin, (req, res) => {
    const payoutId = intOrNull(req.params.id);
    const payout = payoutId ? db.get('SELECT * FROM payout_requests WHERE id = ?', [payoutId]) : null;
    if (!payout) throw new HttpError(404, 'NOT_FOUND', 'Payout request not found.');
    if (payout.status !== 'pending') throw new HttpError(409, 'INVALID_STATE', 'This payout has already been processed.');
    const action = String(req.body.action || '');
    const timestamp = nowIso();
    const reference = str(req.body.reference, 200);
    if (action === 'paid') {
      db.run("UPDATE payout_requests SET status = 'paid', payout_reference = ?, processed_at = ? WHERE id = ?", [reference || null, timestamp, payout.id]);
      notify(payout.user_id, 'payout_paid', 'Payout processed', `Your payout of ${(payout.amount_cents / 100).toFixed(2)} USD was marked as paid.`, '/wallet');
    } else if (action === 'rejected') {
      db.tx(() => {
        db.run("UPDATE payout_requests SET status = 'rejected', processed_at = ? WHERE id = ?", [timestamp, payout.id]);
        db.insert(
          'INSERT INTO wallet_entries (user_id, payout_id, type, amount_cents, description, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          [payout.user_id, payout.id, 'payout_reversal', payout.amount_cents, `Payout request #${payout.id} returned to balance`, timestamp]
        );
      });
      notify(payout.user_id, 'payout_rejected', 'Payout returned', `Your payout request #${payout.id} was declined and the amount was returned to your balance.`, '/wallet');
    } else {
      throw new HttpError(400, 'INVALID_ACTION', 'Action must be paid or rejected.');
    }
    res.json({ ok: true });
  });

  api.get('/admin/reports', requireAdmin, (req, res) => {
    const rows = db.all(
      `SELECT r.*, u.username AS reporter_username FROM reports r JOIN users u ON u.id = r.reporter_id
       ORDER BY CASE WHEN r.status = 'open' THEN 0 ELSE 1 END, r.id DESC LIMIT 200`
    );
    res.json({
      reports: rows.map((row) => ({
        id: row.id,
        reporterId: row.reporter_id,
        reporterUsername: row.reporter_username,
        targetType: row.target_type,
        targetId: row.target_id,
        reason: row.reason,
        details: row.details,
        status: row.status,
        createdAt: row.created_at,
        resolvedAt: row.resolved_at
      }))
    });
  });

  api.post('/admin/reports/:id/decide', requireAdmin, (req, res) => {
    const reportId = intOrNull(req.params.id);
    const report = reportId ? db.get('SELECT * FROM reports WHERE id = ?', [reportId]) : null;
    if (!report) throw new HttpError(404, 'NOT_FOUND', 'Report not found.');
    if (report.status !== 'open') throw new HttpError(409, 'INVALID_STATE', 'This report has already been handled.');
    const action = String(req.body.action || '');
    if (!['resolved', 'dismissed'].includes(action)) throw new HttpError(400, 'INVALID_ACTION', 'Action must be resolved or dismissed.');
    db.run('UPDATE reports SET status = ?, resolved_at = ? WHERE id = ?', [action, nowIso(), report.id]);
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // Translation
  // -------------------------------------------------------------------------

  api.post('/translate', requireAuth, authLimiter, async (req, res) => {
    const text = str(req.body.text, 5000);
    if (!text) throw new HttpError(400, 'EMPTY_TEXT', 'No text to translate.');
    const targetLanguage = String(req.body.targetLanguage || '');
    const result = await translateText(text, targetLanguage);
    res.json(result);
  });

  app.use('/api', api);

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'NOT_FOUND', message: 'Endpoint not found.' });
  });

  const distDir = path.join(__dirname, '..', 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET') return next();
      if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    app.use((req, res, next) => {
      if (req.method !== 'GET') return next();
      if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
      res.status(200).send('SWAPORA API is running. Build the client with `npm run build` to serve the storefront.');
    });
  }

  app.use((req, res) => {
    res.status(404).json({ error: 'NOT_FOUND', message: 'Not found.' });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError) {
      const message = err.code === 'LIMIT_FILE_SIZE' ? 'Each image must be 4 MB or smaller.' : 'Image upload failed.';
      return res.status(400).json({ error: 'UPLOAD_ERROR', message });
    }
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.code, message: err.message, ...err.extra });
    }
    if (err && err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'PAYLOAD_TOO_LARGE', message: 'Request is too large.' });
    }
    if (err && err.status === 400 && err.body !== undefined) {
      return res.status(400).json({ error: 'INVALID_REQUEST', message: 'Invalid request body.' });
    }
    console.error('[server] Unhandled error:', err && err.message ? err.message : err);
    res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' });
  });

  return app;
}

async function main() {
  await db.initDb();
  const app = createApp();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SWAPORA server listening on http://0.0.0.0:${PORT}`);
  });
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Failed to start SWAPORA:', err);
    process.exit(1);
  });
}

module.exports = { createApp, main };
