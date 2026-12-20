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
      'p-profile': PikoTag;
      'p-contact': PikoTag;
      'p-group': PikoTag;
      'p-list': PikoTag;
      'p-roster': PikoTag;
      'p-chat-header': PikoTag;
      'p-profile-card': PikoTag;
      'p-rail': PikoTag;
      'p-message': PikoTag;
      'p-transcript': PikoTag;
      'p-toolbar': PikoTag;
      'p-composer': PikoTag;
      'p-conversation': PikoTag;
    }
  }
}
