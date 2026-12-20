import { Avatar, PresenceOrb } from '../base/Avatar';
import { Button } from '../primitives/Button';
import { statusLabel } from '../types';
import type { Person } from '../types';

const pikoLogoUrl = new URL('../../assets/piko.svg', import.meta.url).href;

export interface ChatHeaderProps {
  person: Person;
  onPreviewFeature: (feature: string) => void;
  onChatMenu: (anchor: HTMLButtonElement) => void;
}

export function ChatHeader({
  person,
  onPreviewFeature,
  onChatMenu,
}: ChatHeaderProps) {
  return (
    <p-chat-header>
      <div className="stack">
        <strong className="chat-name">
          <PresenceOrb status={person.status} />
          <span className="cut">{person.name}</span>
        </strong>
        <span className="cut song" title={person.mood}>
          {person.mood}
        </span>
      </div>
      <Button
        title="Sesli görüşme"
        aria-label="Sesli görüşme"
        icon="phone"
        onClick={() => onPreviewFeature('Sesli görüşme')}
      />
      <Button
        title="Görüntülü görüşme"
        aria-label="Görüntülü görüşme"
        icon="video"
        onClick={() => onPreviewFeature('Görüntülü görüşme')}
      />
      <Button
        title="Sohbet seçenekleri"
        aria-label="Sohbet seçenekleri"
        icon="more"
        onClick={(e) => onChatMenu(e.currentTarget)}
      />
    </p-chat-header>
  );
}

export interface ProfileCardProps {
  person: Person;
  self?: boolean;
  onClick: () => void;
}

export function ProfileCard({
  person,
  self = false,
  onClick,
}: ProfileCardProps) {
  return (
    <p-profile-card>
      <Button title={person.name} onClick={onClick}>
        <Avatar pic={person.pic} status={person.status} />
        <small className="cut">
          {self ? person.name : statusLabel[person.status]}
        </small>
      </Button>
    </p-profile-card>
  );
}

export interface ChatRailProps {
  person: Person;
  me: Person;
  onPersonInfo: () => void;
  onEditProfile: () => void;
}

export function ChatRail({
  person,
  me,
  onPersonInfo,
  onEditProfile,
}: ChatRailProps) {
  return (
    <p-rail>
      <ProfileCard person={person} onClick={onPersonInfo} />
      <img width={40} alt="" src={pikoLogoUrl} />
      <ProfileCard person={me} self onClick={onEditProfile} />
    </p-rail>
  );
}
