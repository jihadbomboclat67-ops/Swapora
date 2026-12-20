import { Link } from 'react-router-dom';

export function Logo({ compact = false, to = '/' }) {
  return (
    <Link to={to} className={`brand ${compact ? 'brand-compact' : ''}`} aria-label="SWAPORA home">
      <svg className="brand-mark" viewBox="0 0 48 48" role="img" aria-hidden="true">
        <defs>
          <linearGradient id="swapora-grad" x1="4" y1="3" x2="44" y2="45" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#8b5cf6" />
            <stop offset="55%" stopColor="#6d3bff" />
            <stop offset="100%" stopColor="#4b1fd6" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="44" height="44" rx="14" fill="url(#swapora-grad)" />
        <path d="M15.5 19.5c2.1-3.6 6.3-5.2 10.4-4 1.9.6 3.5 1.7 4.7 3.1" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
        <path d="M27.4 13.9l4.2 4.8-5.8 1.6" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M32.5 28.5c-2.1 3.6-6.3 5.2-10.4 4-1.9-.6-3.5-1.7-4.7-3.1" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
        <path d="M20.6 34.1l-4.2-4.8 5.8-1.6" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="24" cy="24" r="2.3" fill="#fff" opacity=".95" />
      </svg>
      {!compact && (
        <span className="brand-word">
          SWAPORA<span className="brand-dot">.</span>
        </span>
      )}
    </Link>
  );
}
