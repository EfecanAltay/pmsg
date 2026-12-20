import type { ReactNode } from 'react';
import type { IconName } from '../types';

const ICON_PATHS: Record<IconName, ReactNode> = {
  search: (
    <>
      <circle cx="10" cy="10" r="6.8" />
      <path d="m15 15 6 6" />
    </>
  ),
  add: (
    <>
      <circle cx="9" cy="7" r="4" fill="#a6dff8" />
      <path d="M2 20v-2a7 6 0 0 1 14 0v2Z" fill="#59b4e6" />
      <path d="M19 8v7m-3.5-3.5h7" stroke="#5eab30" strokeWidth="3" />
    </>
  ),
  gear: (
    <>
      <path
        d="m9 3 1-2h4l1 2 2 1 3-1 2 4-2 2v5l2 2-2 4-3-1-2 1-1 3h-4l-1-3-2-1-3 1-2-4 2-2V9L2 7l2-4 3 1Z"
        fill="#a7c8d9"
      />
      <circle cx="12" cy="12" r="4" fill="white" />
    </>
  ),
  sort: <path d="M4 6h16M4 12h12M4 18h8" />,
  phone: (
    <path
      d="M4 3h4l2.5 5-3 2c1.5 3.5 3.3 5.4 7 7l2-3 5 2.5v4c-2 2-6.2 1-9.2-.5C7 17.5 2.4 11.6 2 6Z"
      fill="#78c845"
      stroke="#438c29"
    />
  ),
  video: (
    <>
      <rect x="2" y="5" width="14" height="14" rx="3" fill="#4da9d4" />
      <path d="m16 10 6-4v12l-6-4Z" fill="#6ac1e3" />
      <path d="M5 8h8" stroke="white" />
    </>
  ),
  more: (
    <g fill="currentColor">
      <circle cx="4" cy="12" r="1.4" />
      <circle cx="12" cy="12" r="1.4" />
      <circle cx="20" cy="12" r="1.4" />
    </g>
  ),
  bolt: (
    <path
      d="M14 1 4 13h7l-2 10L21 9h-8Z"
      fill="#ffc540"
      stroke="#d88c16"
    />
  ),
  image: (
    <>
      <rect x="2" y="3" width="20" height="18" rx="3" fill="#dbf4ff" />
      <circle cx="8" cy="8" r="2.5" fill="#ffbe38" stroke="none" />
      <path
        d="m3 18 6-6 4 3 4-5 4 6v3H3Z"
        fill="#7cbd59"
        stroke="#559843"
      />
    </>
  ),
  clip: (
    <path d="m21 11-9 9a6 6 0 0 1-8-8L14 2a4 4 0 0 1 6 6L10 18a2 2 0 0 1-3-3l9-9" />
  ),
  send: (
    <>
      <path d="M2 3 22 12 2 21l3-9Z" fill="white" stroke="white" />
      <path d="M5 12h11" stroke="#198fcb" />
    </>
  ),
  chat: (
    <>
      <path d="M3 4h18v13H10l-5 4v-4H3Z" fill="#d4edf9" />
      <path d="M7 9h10M7 12h7" />
    </>
  ),
  down: <path d="m6 9 6 6 6-6" />,
  right: <path d="m9 6 6 6-6 6" />,
  close: <path d="m6 6 12 12M18 6 6 18" strokeWidth="2.6" />,
  minimize: <path d="M5 17h14" strokeWidth="3" />,
  maximize: (
    <>
      <rect x="4" y="5" width="16" height="14" rx="1" />
      <path d="M4 8h16" />
    </>
  ),
  star: (
    <path
      d="m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z"
      fill="#ffca49"
      stroke="#d8992f"
    />
  ),
  face: (
    <>
      <circle cx="12" cy="12" r="11" fill="#ffda38" stroke="#da901b" />
      <g stroke="#723d0d">
        <path d="M8 8v2m8-2v2M6 14q6 10 12 0" />
      </g>
      <path d="M5 7q3-4 8-4" stroke="#fff5ab" />
    </>
  ),
};

export interface IconProps {
  name: IconName;
}

export function Icon({ name }: IconProps) {
  return (
    <p-icon>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {ICON_PATHS[name]}
      </svg>
    </p-icon>
  );
}
