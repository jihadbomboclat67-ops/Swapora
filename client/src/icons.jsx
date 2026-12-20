export function Icon({ name, size = 20, className = '', strokeWidth = 1.8, ...rest }) {
  const paths = ICONS[name] || [];
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {paths}
    </svg>
  );
}

const ICONS = {
  search: [<circle cx="11" cy="11" r="7" key="a" />, <path d="m20 20-3.2-3.2" key="b" />],
  heart: [
    <path
      d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"
      key="a"
    />
  ],
  bag: [
    <path d="M6 7h12l1.2 13H4.8L6 7Z" key="a" />,
    <path d="M9 10V6a3 3 0 0 1 6 0v4" key="b" />
  ],
  bell: [
    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Z" key="a" />,
    <path d="M10 21h4" key="b" />
  ],
  user: [
    <circle cx="12" cy="8" r="4" key="a" />,
    <path d="M4 21a8 8 0 0 1 16 0" key="b" />
  ],
  message: [
    <path d="M21 12a8 8 0 0 1-8 8H5l-3 2V12a8 8 0 0 1 8-8h3a8 8 0 0 1 8 8Z" key="a" />,
    <path d="M8 10h8M8 14h5" key="b" />
  ],
  plus: [<path d="M12 5v14M5 12h14" key="a" />],
  globe: [
    <circle cx="12" cy="12" r="9" key="a" />,
    <path d="M3 12h18M12 3c2.5 2.5 3.8 5.6 3.8 9S14.5 18.5 12 21c-2.5-2.5-3.8-5.6-3.8-9S9.5 5.5 12 3Z" key="b" />
  ],
  chevronDown: [<path d="m6 9 6 6 6-6" key="a" />],
  chevronRight: [<path d="m9 6 6 6-6 6" key="a" />],
  chevronLeft: [<path d="m15 6-6 6 6 6" key="a" />],
  arrowRight: [<path d="M4 12h16M14 6l6 6-6 6" key="a" />],
  arrowLeft: [<path d="M20 12H4M10 6l-6 6 6 6" key="a" />],
  upload: [<path d="M12 16V4M7 9l5-5 5 5M4 20h16" key="a" />],
  camera: [
    <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" key="a" />,
    <circle cx="12" cy="13.5" r="3.5" key="b" />
  ],
  star: [
    <path
      d="m12 3 2.8 5.9 6.4.8-4.7 4.4 1.2 6.3L12 17.3 6.3 20.4l1.2-6.3L2.8 9.7l6.4-.8L12 3Z"
      key="a"
    />
  ],
  check: [<path d="m4 12.5 5 5L20 6.5" key="a" />],
  trash: [
    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" key="a" />
  ],
  edit: [<path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4" key="a" />],
  pause: [<path d="M8 5v14M16 5v14" key="a" />],
  play: [<path d="m7 4 13 8-13 8V4Z" key="a" />],
  eye: [
    <path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7S2 12 2 12Z" key="a" />,
    <circle cx="12" cy="12" r="3" key="b" />
  ],
  wallet: [
    <path d="M3 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1H5" key="a" />,
    <path d="M3 7v11a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-3M21 11h-6a2.5 2.5 0 0 0 0 5h6v-5Z" key="b" />
  ],
  shield: [
    <path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3Z" key="a" />,
    <path d="m8.5 12 2.5 2.5 4.5-5" key="b" />
  ],
  share: [
    <circle cx="18" cy="5" r="2.5" key="a" />,
    <circle cx="6" cy="12" r="2.5" key="b" />,
    <circle cx="18" cy="19" r="2.5" key="c" />,
    <path d="m8.3 10.8 7.4-4.6M8.3 13.2l7.4 4.6" key="d" />
  ],
  pin: [
    <path d="M12 21s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Z" key="a" />,
    <circle cx="12" cy="9" r="2.5" key="b" />
  ],
  tag: [
    <path d="m3 12 9-9h8v8l-9 9-8-8Z" key="a" />,
    <circle cx="16" cy="8" r="1.4" key="b" />
  ],
  filter: [<path d="M4 6h16M7 12h10M10 18h4" key="a" />],
  close: [<path d="M6 6l12 12M18 6 6 18" key="a" />],
  menu: [<path d="M4 7h16M4 12h16M4 17h16" key="a" />],
  send: [<path d="M21 3 3 10l7 3 3 7 8-17ZM10 13l11-10" key="a" />],
  sparkles: [
    <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3Z" key="a" />,
    <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z" key="b" />
  ],
  package: [
    <path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" key="a" />,
    <path d="m3 8 9 5 9-5M12 13v8" key="b" />
  ],
  truck: [
    <path d="M3 6h11v10H3zM14 9h4l3 3v4h-7V9Z" key="a" />,
    <circle cx="7" cy="18" r="1.6" key="b" />,
    <circle cx="17.5" cy="18" r="1.6" key="c" />
  ],
  store: [
    <path d="M4 10v10h16V10M3 10l2-6h14l2 6a3 3 0 0 1-5 1 3 3 0 0 1-5 0 3 3 0 0 1-5 0 3 3 0 0 1-3-1ZM9 20v-5h6v5" key="a" />
  ],
  clock: [
    <circle cx="12" cy="12" r="9" key="a" />,
    <path d="M12 7v5l3.5 2" key="b" />
  ],
  info: [
    <circle cx="12" cy="12" r="9" key="a" />,
    <path d="M12 11v6M12 7.5v.5" key="b" />
  ],
  alert: [
    <path d="M12 3 2.5 20h19L12 3Z" key="a" />,
    <path d="M12 9v5M12 17v.3" key="b" />
  ],
  logout: [<path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9" key="a" />],
  settings: [
    <circle cx="12" cy="12" r="3" key="a" />,
    <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1" key="b" />
  ],
  order: [
    <path d="M6 3h12v18H6zM9 8h6M9 12h6M9 16h4" key="a" />
  ],
  spark: [<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" key="a" />],
  flag: [<path d="M5 21V4M5 4h11l-2 4 2 4H5" key="a" />],
  refresh: [<path d="M20 11a8 8 0 1 0-2.3 6.3M20 4v7h-7" key="a" />],
  grid: [<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" key="a" />],
  translate: [
    <path d="M4 5h9M8.5 3v2M6 5c0 4-2 7-4 8M11 5c0 4 2 7 6 11" key="a" />,
    <path d="M13 20l4-9 4 9M14.3 17h5.4" key="b" />
  ]
};
