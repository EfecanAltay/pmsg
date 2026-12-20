import type { DetailedHTMLProps, HTMLAttributes } from 'react';

type PikoTag = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'p-icon': PikoTag;
      'p-presence': PikoTag;
      'p-avatar': PikoTag;
      'p-window': PikoTag;
      'p-titlebar': PikoTag;
      'p-search': PikoTag;
      'p-overlay': PikoTag;
    }
  }
}
