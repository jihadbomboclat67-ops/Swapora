import { Routes, Route, Link, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import Layout from './components/Layout.jsx';
import { RequireAuth } from './components/ui.jsx';
import { HomePage, BrowsePage, ListingPage, ShopPage, HowItWorksPage, TermsPage, PrivacyPage, NotFoundPage } from './pages/Public.jsx';
import { LoginPage, RegisterPage, VerifyPage, ForgotPage, ResetPage } from './pages/Auth.jsx';
import { SellPage } from './pages/Sell.jsx';
import { DashboardPage, BagPage, WishlistPage, SettingsPage, NotificationsPage, WalletPage, AdminPage, ProfileRedirect } from './pages/Account.jsx';
import { MessagesPage, OffersPage, OrdersPage, CheckoutPage } from './pages/Market.jsx';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); }, [pathname]);
  return null;
}

function Protected({ children, admin = false }) {
  return <RequireAuth admin={admin}>{children}</RequireAuth>;
}

export default function App() {
  return (
    <Layout>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/browse" element={<BrowsePage />} />
        <Route path="/category/:slug" element={<BrowsePage />} />
        <Route path="/search" element={<BrowsePage />} />
        <Route path="/listing/:id" element={<ListingPage />} />
        <Route path="/shop/:username" element={<ShopPage />} />
        <Route path="/sell" element={<Protected><SellPage /></Protected>} />
        <Route path="/edit/:id" element={<Protected><SellPage edit /></Protected>} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/verify" element={<VerifyPage />} />
      <Route path="/verify-email" element={<VerifyPage />} />
        <Route path="/forgot" element={<ForgotPage />} />
        <Route path="/reset" element={<ResetPage />} />
        <Route path="/dashboard" element={<Protected><DashboardPage /></Protected>} />
        <Route path="/bag" element={<BagPage />} />
        <Route path="/checkout" element={<Protected><CheckoutPage /></Protected>} />
        <Route path="/orders" element={<Protected><OrdersPage /></Protected>} />
        <Route path="/wishlist" element={<Protected><WishlistPage /></Protected>} />
        <Route path="/messages" element={<Protected><MessagesPage /></Protected>} />
        <Route path="/messages/:id" element={<Protected><MessagesPage /></Protected>} />
        <Route path="/offers" element={<Protected><OffersPage /></Protected>} />
        <Route path="/notifications" element={<Protected><NotificationsPage /></Protected>} />
        <Route path="/wallet" element={<Protected><WalletPage /></Protected>} />
        <Route path="/settings" element={<Protected><SettingsPage /></Protected>} />
        <Route path="/profile" element={<Protected><ProfileRedirect /></Protected>} />
        <Route path="/admin" element={<Protected admin><AdminPage /></Protected>} />
        <Route path="/how-it-works" element={<HowItWorksPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Layout>
  );
}
