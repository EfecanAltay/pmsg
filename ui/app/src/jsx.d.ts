import type { DetailedHTMLProps, HTMLAttributes } from 'react';

type ScreenTag = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'p-login': ScreenTag;
      'p-profile': ScreenTag;
      'p-contact': ScreenTag;
      'p-group': ScreenTag;
      'p-list': ScreenTag;
      'p-roster': ScreenTag;
      'p-chat-header': ScreenTag;
      'p-profile-card': ScreenTag;
      'p-rail': ScreenTag;
      'p-message': ScreenTag;
      'p-transcript': ScreenTag;
      'p-toolbar': ScreenTag;
      'p-composer': ScreenTag;
      'p-conversation': ScreenTag;
    }
  }
}
