import type { ReactNode } from 'react';

const GEAR =
  'M6.2 3.23 L6.92 1.49 L9.08 1.49 L9.8 3.23 L10.11 3.36 L11.84 2.63 L13.37 4.16 L12.64 5.89 L12.77 6.2 L14.51 6.92 L14.51 9.08 L12.77 9.8 L12.64 10.11 L13.37 11.84 L11.84 13.37 L10.11 12.64 L9.8 12.77 L9.08 14.51 L6.92 14.51 L6.2 12.77 L5.89 12.64 L4.16 13.37 L2.63 11.84 L3.36 10.11 L3.23 9.8 L1.49 9.08 L1.49 6.92 L3.23 6.2 L3.36 5.89 L2.63 4.16 L4.16 2.63 L5.89 3.36Z';

const SHAPES = {
  alert: (
    <>
      <path d="M8 2.25 14.25 13H1.75z" />
      <path d="M8 6.5v3" />
      <circle cx="8" cy="11.4" r=".35" fill="currentColor" />
    </>
  ),
  archive: (
    <>
      <rect x="2.25" y="2.75" width="11.5" height="3.25" rx="1" />
      <path d="M3.5 6v6.5c0 .69.56 1.25 1.25 1.25h6.5c.69 0 1.25-.56 1.25-1.25V6" />
      <path d="M6.5 8.75h3" />
    </>
  ),
  arrangeDown: (
    <>
      <rect x="5.25" y="1.75" width="5.5" height="4.5" rx="1" />
      <rect x="5.25" y="9.75" width="5.5" height="4.5" rx="1" />
      <path d="M8 6.25v3.5" />
    </>
  ),
  arrangeRight: (
    <>
      <rect x="1.75" y="5.25" width="4.5" height="5.5" rx="1" />
      <rect x="9.75" y="5.25" width="4.5" height="5.5" rx="1" />
      <path d="M6.25 8h3.5" />
    </>
  ),
  back: <path d="M10 3.5 5.5 8l4.5 4.5" />,
  blocks: (
    <>
      <rect x="2.25" y="2.25" width="4.75" height="4.75" rx="1.1" />
      <rect x="9" y="2.25" width="4.75" height="4.75" rx="1.1" />
      <rect x="2.25" y="9" width="4.75" height="4.75" rx="1.1" />
      <rect x="9" y="9" width="4.75" height="4.75" rx="1.1" />
    </>
  ),
  chat: (
    <path d="M4 2.75h8c.69 0 1.25.56 1.25 1.25v5.5c0 .69-.56 1.25-1.25 1.25H7.25L4 13.25v-2.5c-.69 0-1.25-.56-1.25-1.25V4c0-.69.56-1.25 1.25-1.25z" />
  ),
  chevron: <path d="M4 6.25 8 10.25l4-4" />,
  close: <path d="M4.25 4.25l7.5 7.5M11.75 4.25l-7.5 7.5" />,
  copy: (
    <>
      <rect x="5.25" y="5.25" width="8" height="8" rx="1.5" />
      <path d="M10.75 5.25V4.25c0-.83-.67-1.5-1.5-1.5h-4.5c-.83 0-1.5.67-1.5 1.5v4.5c0 .83.67 1.5 1.5 1.5h.5" />
    </>
  ),
  expand: <path d="M9.5 2.75h3.75V6.5M6.5 13.25H2.75V9.5M13.25 2.75 9 7M2.75 13.25 7 9" />,
  flow: (
    <>
      <circle cx="3.75" cy="4" r="1.75" />
      <circle cx="12.25" cy="8" r="1.75" />
      <circle cx="3.75" cy="12" r="1.75" />
      <path d="M5.4 4.75 10.6 7.25M5.4 11.25l5.2-2.5" />
    </>
  ),
  grip: (
    <>
      <circle cx="6" cy="3.5" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="10" cy="3.5" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="6" cy="8" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="10" cy="8" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="6" cy="12.5" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="10" cy="12.5" r="1.1" fill="currentColor" stroke="none" />
    </>
  ),
  gear: (
    <>
      <path d={GEAR} strokeWidth="1.3" />
      <circle cx="8" cy="8" r="2.1" strokeWidth="1.3" />
    </>
  ),
  decision: (
    <>
      <path d="M8 4.25v4.5" />
      <circle cx="8" cy="11.5" r=".4" fill="currentColor" />
    </>
  ),
  inspector: (
    <>
      <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="1.75" />
      <path d="M9.75 2.75v10.5" />
    </>
  ),
  log: (
    <>
      <path d="M6 4h7.5M6 8h7.5M6 12h7.5" />
      <circle cx="2.9" cy="4" r=".9" fill="currentColor" stroke="none" />
      <circle cx="2.9" cy="8" r=".9" fill="currentColor" stroke="none" />
      <circle cx="2.9" cy="12" r=".9" fill="currentColor" stroke="none" />
    </>
  ),
  pencil: (
    <>
      <path d="M10.75 2.75l2.5 2.5L5.5 13H3v-2.5z" />
      <path d="M9.5 4l2.5 2.5" />
    </>
  ),
  pin: (
    <>
      <path d="M5.75 2.25h4.5" />
      <path d="M6.75 2.25v3.75L4.5 9h7L9.25 6V2.25" />
      <path d="M8 9v4.75" />
    </>
  ),
  plus: <path d="M8 3v10M3 8h10" />,
  pulse: <path d="M1.75 8.5h2.5l1.75-4.75 3 8.5 1.75-3.75h3.5" />,
  search: (
    <>
      <circle cx="7" cy="7" r="4.25" />
      <path d="m10.25 10.25 3 3" />
    </>
  ),
  send: <path d="M8 13V3.5M4 7.25 8 3.25l4 4" />,
  shield: (
    <>
      <path d="M8 1.75 13.25 3.6v3.9c0 3.05-2.15 5.35-5.25 6.75-3.1-1.4-5.25-3.7-5.25-6.75V3.6z" />
      <path d="M5.75 8l1.6 1.6 2.9-3.1" />
    </>
  ),
  stop: <rect x="4.25" y="4.25" width="7.5" height="7.5" rx="1.25" fill="currentColor" />,
  webhook: (
    <>
      <path d="M2.75 8h4.5M10.5 4.75 13.25 8 10.5 11.25" />
      <circle cx="8.75" cy="8" r="1.5" />
    </>
  ),
} satisfies Record<string, ReactNode>;

/** A name from the system icon set; every surface and menu entry draws from it. */
export type IconName = keyof typeof SHAPES;

export const ICON_NAMES = Object.keys(SHAPES) as readonly IconName[];

export function Icon({ name, size = 16 }: { name: IconName; size?: number | undefined }) {
  return (
    <svg
      className="anvil-icon"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-icon={name}
    >
      {SHAPES[name]}
    </svg>
  );
}
