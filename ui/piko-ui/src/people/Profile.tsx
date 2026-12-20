import { Avatar, PresenceOrb } from '../base/Avatar';
import { Icon } from '../base/Icon';
import { Button } from '../primitives/Button';
import { statusLabel } from '../types';
import type { Person } from '../types';

export interface ProfileProps {
  me: Person;
  onEditProfile: () => void;
  onStatusMenu: (anchor: HTMLButtonElement) => void;
}

export function Profile({ me, onEditProfile, onStatusMenu }: ProfileProps) {
  return (
    <p-profile>
      <Button title="Profilimi düzenle" onClick={onEditProfile}>
        <Avatar pic={me.pic} status={me.status} />
      </Button>
      <div className="stack">
        <Button
          title="Profili düzenle"
          aria-label="Profili düzenle"
          className="my-name cut"
          onClick={onEditProfile}
        >
          {me.name}
        </Button>
        <Button
          className="status"
          onClick={(e) => onStatusMenu(e.currentTarget)}
        >
          <PresenceOrb status={me.status} />
          {statusLabel[me.status]}
          <Icon name="down" />
        </Button>
        <Button
          title="Kişisel iletiyi düzenle"
          aria-label="Kişisel iletiyi düzenle"
          className="cut mood"
          onClick={onEditProfile}
        >
          {me.mood || 'Kişisel ileti ekle…'}
        </Button>
      </div>
    </p-profile>
  );
}
