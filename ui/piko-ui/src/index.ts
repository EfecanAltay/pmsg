import './jsx.d.ts';

export * from './types';

// Primitives
export {
  Button,
  type ButtonProps,
  type ButtonVariant,
} from './primitives/Button';
export { Input, type InputProps } from './primitives/Input';
export { Checkbox, type CheckboxProps } from './primitives/Checkbox';
export {
  Select,
  type SelectOption,
  type SelectProps,
} from './primitives/Select';
export { Textarea, type TextareaProps } from './primitives/Textarea';
export {
  AvatarPicker,
  PersonInfo,
  type AvatarPickerProps,
  type PersonInfoProps,
} from './primitives/Fields';

// Base
export { Icon, type IconProps } from './base/Icon';
export {
  Avatar,
  PresenceOrb,
  type AvatarProps,
  type PresenceOrbProps,
} from './base/Avatar';

// Layout
export {
  PikoWindow,
  Titlebar,
  Search,
  type PikoWindowProps,
  type TitlebarProps,
  type SearchProps,
} from './layout/Window';
export {
  Overlay,
  type OverlayHandle,
  type OverlayProps,
} from './layout/Overlay';

// People
export { Profile, type ProfileProps } from './people/Profile';
export {
  Contact,
  ContactGroup,
  ContactList,
  Roster,
  type ContactProps,
  type ContactGroupProps,
  type ContactListProps,
  type RosterProps,
} from './people/Contacts';

// Chat
export {
  ChatHeader,
  ProfileCard,
  ChatRail,
  type ChatHeaderProps,
  type ProfileCardProps,
  type ChatRailProps,
} from './chat/Header';
export {
  MessageItem,
  Transcript,
  type MessageItemProps,
  type TranscriptProps,
} from './chat/Messages';
export {
  Toolbar,
  Composer,
  type ToolbarProps,
  type ComposerProps,
} from './chat/Composer';
export {
  Conversation,
  type ConversationProps,
} from './chat/Conversation';
