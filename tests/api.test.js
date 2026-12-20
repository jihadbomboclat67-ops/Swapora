'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swapora-test-'));
process.env.DATA_DIR = tempDir;
process.env.NODE_ENV = 'test';
delete process.env.STRIPE_SECRET_KEY;
delete process.env.STRIPE_WEBHOOK_SECRET;

const db = require('../server/db');
const { createApp } = require('../server/index');

let server;
let baseUrl;

function cookieFrom(response) {
  const raw = response.headers.get('set-cookie');
  return raw ? raw.split(';')[0] : '';
}

async function api(pathname, { method = 'GET', body, cookie = '', form } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  let payload;
  if (form) {
    payload = form;
  } else if (body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const response = await fetch(`${baseUrl}${pathname}`, { method, headers, body: payload });
  let data = null;
  const text = await response.text();
  try {
    data = text ? JSON.parse(text) : null;
  } catch (err) {
    data = text;
  }
  return { status: response.status, data, cookie: cookieFrom(response) };
}

async function registeredUser(username, email, password) {
  const result = await api('/api/auth/register', {
    method: 'POST',
    body: { username, email, password, fullName: username, preferredLanguage: 'en' }
  });
  assert.equal(result.status, 201, JSON.stringify(result.data));
  assert.equal(result.data.verification.sent, false);
  assert.ok(result.data.verification.url, 'dev verification link should be returned when mail is unconfigured');
  const token = new URL(result.data.verification.url).searchParams.get('token');
  const verified = await api('/api/auth/verify-email', {
    method: 'POST',
    cookie: result.cookie,
    body: { token }
  });
  assert.equal(verified.status, 200, JSON.stringify(verified.data));
  assert.equal(verified.data.verified, true);
  assert.equal(verified.data.user.emailVerified, true);
  return { cookie: verified.cookie || result.cookie, user: verified.data.user };
}

function imageForm(fields) {
  const form = new FormData();
  Object.entries(fields).forEach(([key, value]) => {
    if (Array.isArray(value)) value.forEach((item) => form.append(key, item));
    else form.append(key, String(value));
  });
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );
  form.append('images', new Blob([png], { type: 'image/png' }), 'item.png');
  return form;
}

test.before(async () => {
  await db.initDb();
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  baseUrl = `127.0.0.1`.length ? `http://127.0.0.1:${port}` : '';
});

test.after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tempDir, { recursive: true, force: true });
});

test('public marketplace endpoints return real structure', async () => {
  const health = await api('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);

  const config = await api('/api/config');
  assert.equal(config.status, 200);
  assert.equal(config.data.categories.length, 13);

  const home = await api('/api/home');
  assert.equal(home.status, 200);
  for (const key of ['recent', 'trending', 'recommended', 'popularCategories', 'featuredSellers', 'popularShops']) {
    assert.ok(Array.isArray(home.data[key]), `${key} should be an array`);
  }
  assert.equal(typeof home.data.nearYou, 'object');
  assert.ok(Array.isArray(home.data.nearYou.items));

  const listings = await api('/api/listings?minPrice=0&sort=newest');
  assert.equal(listings.status, 200);
  assert.equal(typeof listings.data.total, 'number');
  assert.ok(Array.isArray(listings.data.items));

  const invalid = await api('/api/listings?minPrice=-5');
  assert.equal(invalid.status, 400);
  assert.equal(invalid.data.error, 'INVALID_PRICE');
});

test('registration, verification, login and language preference', async () => {
  const seller = await registeredUser('seller_one', 'seller@example.com', 'password123');
  assert.equal(seller.user.emailVerified, true);

  const login = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'seller@example.com', password: 'password123' }
  });
  assert.equal(login.status, 200);
  assert.equal(login.data.user.username, 'seller_one');

  const badLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'seller@example.com', password: 'wrong-password' }
  });
  assert.equal(badLogin.status, 401);

  const patch = await api('/api/auth/me', {
    method: 'PATCH',
    cookie: seller.cookie,
    body: { preferredLanguage: 'nl', location: 'Amsterdam' }
  });
  assert.equal(patch.status, 200);
  assert.equal(patch.data.user.preferredLanguage, 'nl');
  assert.equal(patch.data.user.location, 'Amsterdam');

  const meAnonymous = await api('/api/auth/me');
  assert.equal(meAnonymous.status, 200);
  assert.equal(meAnonymous.data.user, null);

  const duplicate = await api('/api/auth/register', {
    method: 'POST',
    body: { username: 'seller_two', email: 'seller@example.com', password: 'password123' }
  });
  assert.equal(duplicate.status, 409);
});

test('listing creation, search, ownership protection, status changes and wishlist', async () => {
  const sellerLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'seller@example.com', password: 'password123' }
  });
  const seller = sellerLogin.cookie;
  const buyer = await registeredUser('buyer_one', 'buyer@example.com', 'password123');

  const created = await api('/api/listings', {
    method: 'POST',
    cookie: seller,
    form: imageForm({
      title: 'Vintage denim jacket',
      description: 'A well kept denim jacket with a beautiful fade and strong stitching.',
      price: '80.00',
      category: 'clothing',
      condition: 'good',
      location: 'Amsterdam',
      deliveryOptions: ['shipping'],
      collectionOptions: ['pickup']
    })
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const listing = created.data.listing;
  assert.equal(listing.title, 'Vintage denim jacket');
  assert.equal(listing.priceCents, 8000);
  assert.equal(listing.status, 'active');
  assert.equal(listing.coverImage, listing.images[0].url || listing.images[0]);
  assert.equal(listing.seller.username, 'seller_one');

  const search = await api('/api/listings?q=denim&category=clothing&maxPrice=100&condition=good&location=Amsterdam');
  assert.equal(search.status, 200);
  assert.equal(search.data.total, 1);
  assert.equal(search.data.items[0].id, listing.id);

  const none = await api('/api/listings?q=nonexistent-xyz');
  assert.equal(none.status, 200);
  assert.equal(none.data.total, 0);

  const detail = await api(`/api/listings/${listing.id}`, { cookie: buyer.cookie });
  assert.equal(detail.status, 200);
  assert.equal(detail.data.listing.isWishlisted, false);
  assert.equal(detail.data.viewer.isOwner, false);

  const wish = await api(`/api/listings/${listing.id}/wishlist`, {
    method: 'POST',
    cookie: buyer.cookie
  });
  assert.equal(wish.status, 200, JSON.stringify(wish.data));
  const wishlist = await api('/api/me/wishlist', { cookie: buyer.cookie });
  assert.equal(wishlist.status, 200);
  assert.ok(wishlist.data.items.some((item) => item.id === listing.id));

  const forbiddenEdit = await api(`/api/listings/${listing.id}`, {
    method: 'PATCH',
    cookie: buyer.cookie,
    body: { title: 'Stolen listing title' }
  });
  assert.equal(forbiddenEdit.status, 403);

  const pause = await api(`/api/listings/${listing.id}/status`, {
    method: 'POST',
    cookie: seller,
    body: { status: 'paused' }
  });
  assert.equal(pause.status, 200);
  assert.equal(pause.data.listing.status, 'paused');

  const reactivate = await api(`/api/listings/${listing.id}/status`, {
    method: 'POST',
    cookie: seller,
    body: { status: 'active' }
  });
  assert.equal(reactivate.status, 200);
  assert.equal(reactivate.data.listing.status, 'active');

  const anonymousCreate = await api('/api/listings', { method: 'POST', form: imageForm({}) });
  assert.equal(anonymousCreate.status, 401);
});

test('offers negotiate and accepted offer is visible to both parties', async () => {
  const sellerLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'seller@example.com', password: 'password123' }
  });
  const buyerLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'buyer@example.com', password: 'password123' }
  });
  const listingList = await api('/api/listings?q=denim');
  const listingId = listingList.data.items[0].id;

  const offer = await api(`/api/listings/${listingId}/offers`, {
    method: 'POST',
    cookie: buyerLogin.cookie,
    body: { amount: '55.00' }
  });
  assert.equal(offer.status, 201, JSON.stringify(offer.data));
  assert.equal(offer.data.offer.status, 'pending');
  assert.equal(offer.data.offer.amountCents, 5500);

  const ownOffer = await api(`/api/listings/${listingId}/offers`, {
    method: 'POST',
    cookie: sellerLogin.cookie,
    body: { amount: '55.00' }
  });
  assert.equal(ownOffer.status, 400);

  const counter = await api(`/api/offers/${offer.data.offer.id}/respond`, {
    method: 'POST',
    cookie: sellerLogin.cookie,
    body: { action: 'counter', amount: '70.00' }
  });
  assert.equal(counter.status, 200, JSON.stringify(counter.data));
  assert.equal(counter.data.offer.status, 'countered');
  assert.equal(counter.data.offer.amountCents, 7000);

  const buyerWrongRespond = await api(`/api/offers/${offer.data.offer.id}/respond`, {
    method: 'POST',
    cookie: buyerLogin.cookie,
    body: { action: 'counter', amount: '60.00' }
  });
  assert.equal(buyerWrongRespond.status, 400);

  const accept = await api(`/api/offers/${offer.data.offer.id}/respond`, {
    method: 'POST',
    cookie: buyerLogin.cookie,
    body: { action: 'accept' }
  });
  assert.equal(accept.status, 200, JSON.stringify(accept.data));
  assert.equal(accept.data.offer.status, 'accepted');

  const mine = await api('/api/me/offers', { cookie: buyerLogin.cookie });
  assert.equal(mine.status, 200);
  assert.ok(mine.data.buyer.some((item) => item.id === offer.data.offer.id && item.status === 'accepted'));

  const notifications = await api('/api/notifications', { cookie: sellerLogin.cookie });
  assert.equal(notifications.status, 200);
  assert.ok(notifications.data.items.some((item) => item.type === 'offer_accepted'));
});

test('private messaging enforces participant access and unread summaries', async () => {
  const sellerLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'seller@example.com', password: 'password123' }
  });
  const buyerLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'buyer@example.com', password: 'password123' }
  });
  const listingList = await api('/api/listings?q=denim');
  const listingId = listingList.data.items[0].id;

  const started = await api('/api/conversations', {
    method: 'POST',
    cookie: buyerLogin.cookie,
    body: { listingId, message: 'Hello, is this still available?' }
  });
  assert.equal(started.status, 201, JSON.stringify(started.data));
  const conversationId = started.data.conversationId;
  assert.ok(conversationId);

  const anonymous = await api(`/api/conversations/${conversationId}`);
  assert.equal(anonymous.status, 401);

  const sellerView = await api(`/api/conversations/${conversationId}`, { cookie: sellerLogin.cookie });
  assert.equal(sellerView.status, 200);
  assert.ok(sellerView.data.conversation.messages.some((m) => m.body === 'Hello, is this still available?'));

  const reply = await api(`/api/conversations/${conversationId}/messages`, {
    method: 'POST',
    cookie: sellerLogin.cookie,
    body: { body: 'Yes it is, happy to ship it.' }
  });
  assert.equal(reply.status, 201, JSON.stringify(reply.data));

  const sellerSummary = await api('/api/me/summary', { cookie: sellerLogin.cookie });
  assert.equal(sellerSummary.status, 200);
  assert.equal(typeof sellerSummary.data.unreadMessages, 'number');

  const buyerConversations = await api('/api/conversations', { cookie: buyerLogin.cookie });
  assert.equal(buyerConversations.status, 200);
  const conversation = buyerConversations.data.conversations.find((c) => c.id === conversationId);
  assert.ok(conversation);
  assert.equal(conversation.listingTitle, 'Vintage denim jacket');
});

test('checkout refuses unconfigured payments and wallet never invents balances', async () => {
  const sellerLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'seller@example.com', password: 'password123' }
  });
  const buyerLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'buyer@example.com', password: 'password123' }
  });
  const listingList = await api('/api/listings?q=denim');
  const listingId = listingList.data.items[0].id;

  const checkout = await api('/api/orders/checkout', {
    method: 'POST',
    cookie: buyerLogin.cookie,
    body: { listingId }
  });
  assert.equal(checkout.status, 503);
  assert.equal(checkout.data.error, 'PAYMENTS_NOT_CONFIGURED');

  const orders = await api('/api/orders', { cookie: buyerLogin.cookie });
  assert.equal(orders.status, 200);
  assert.ok(Array.isArray(orders.data.purchases));
  assert.ok(Array.isArray(orders.data.sales));
  assert.equal(orders.data.purchases.length, 0);
  assert.equal(orders.data.sales.length, 0);

  const wallet = await api('/api/wallet', { cookie: sellerLogin.cookie });
  assert.equal(wallet.status, 200);
  assert.equal(wallet.data.balanceCents, 0);
  assert.equal(wallet.data.paymentsEnabled, false);

  const payout = await api('/api/wallet/payouts', {
    method: 'POST',
    cookie: sellerLogin.cookie,
    body: { amountCents: 500 }
  });
  assert.equal(payout.status, 400);
  assert.equal(payout.data.error, 'INSUFFICIENT_BALANCE');

  const admin = await api('/api/admin/overview', { cookie: buyerLogin.cookie });
  assert.equal(admin.status, 403);

  const dashboard = await api('/api/me/dashboard', { cookie: sellerLogin.cookie });
  assert.equal(dashboard.status, 200);
  assert.ok(dashboard.data.counts);
});
