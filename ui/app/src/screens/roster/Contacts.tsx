import { Avatar, Button, Icon, Search, lower } from '@pmsg/piko-ui';
import { Profile } from './Profile';
import type { ListFilter, Person } from '../../types';
import './people.css';

export interface ContactProps {
  person: Person;
  active: boolean;
  onOpen: (peerId: number) => void;
}

export function Contact({ person, active, onOpen }: ContactProps) {
  return (
    <p-contact>
      <Button
        className={`contact${active ? ' active' : ''}`}
        title={person.name}
        aria-pressed={active}
        onClick={() => onOpen(person.id)}
      >
        <Avatar pic={person.pic} status={person.status} />
        <span className="stack">
          <span className="cut">{person.name}</span>
          <small className={`cut ${person.mood.startsWith('♫') ? 'song' : ''}`}>
            {person.mood}
          </small>
        </span>
      </Button>
    </p-contact>
  );
}

export interface ContactGroupProps {
  name: string;
  rows: Person[];
  folded: boolean;
  selected: number | null;
  onFold: (name: string) => void;
  onOpen: (peerId: number) => void;
}

export function ContactGroup({
  name,
  rows,
  folded,
  selected,
  onFold,
  onOpen,
}: ContactGroupProps) {
  return (
    <p-group>
      <Button
        className="group"
        icon={folded ? 'right' : 'down'}
        aria-expanded={!folded}
        onClick={() => onFold(name)}
      >
        {name === 'Favoriler' ? <Icon name="star" /> : null}
        {name}
        <small>({rows.length})</small>
      </Button>
      {!folded &&
        rows.map((person) => (
          <Contact
            key={person.id}
            person={person}
            active={selected === person.id}
            onOpen={onOpen}
          />
        ))}
    </p-group>
  );
}

export interface ContactListProps {
  people: Person[];
  filter: ListFilter;
  onFold: (name: string) => void;
  onOpen: (peerId: number) => void;
}

export function ContactList({
  people,
  filter,
  onFold,
  onOpen,
}: ContactListProps) {
  const { query, folded, selected, online, sort } = filter;
  const groups = new Map<string, Person[]>([
    ['Favoriler', []],
    ['Arkadaşlar', []],
    ['Çevrimdışı', []],
  ]);

  const needle = lower(query);
  for (const p of people) {
    if (
      (online && p.status === 'offline') ||
      !lower(`${p.name} ${p.mood}`).includes(needle)
    ) {
      continue;
    }
    const key = p.favorite
      ? 'Favoriler'
      : p.status === 'offline'
        ? 'Çevrimdışı'
        : 'Arkadaşlar';
    groups.get(key)?.push(p);
  }

  const sections: { name: string; rows: Person[] }[] = [];
  for (const [name, rows] of groups) {
    if (sort) rows.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    if (rows.length) sections.push({ name, rows });
  }

  return (
    <p-list>
      {sections.length > 0 ? (
        sections.map(({ name, rows }) => (
          <ContactGroup
            key={name}
            name={name}
            rows={rows}
            selected={selected}
            folded={!query && folded.has(name)}
            onFold={onFold}
            onOpen={onOpen}
          />
        ))
      ) : (
        <p className="empty">Kişi bulunamadı.</p>
      )}
    </p-list>
  );
}

export interface RosterProps {
  me: Person;
  people: Person[];
  filter: ListFilter;
  pendingRequestCount?: number;
  onQueryChange: (query: string) => void;
  onFold: (name: string) => void;
  onOpen: (peerId: number) => void;
  onEditProfile: () => void;
  onStatusMenu: (anchor: HTMLButtonElement) => void;
  onAddContact: () => void;
  onOpenRequests?: () => void;
  onListMenu: (anchor: HTMLButtonElement) => void;
  onSettings: () => void;
}

export function Roster({
  me,
  people,
  filter,
  pendingRequestCount = 0,
  onQueryChange,
  onFold,
  onOpen,
  onEditProfile,
  onStatusMenu,
  onAddContact,
  onOpenRequests,
  onListMenu,
  onSettings,
}: RosterProps) {
  return (
    <p-roster>
      <Profile
        me={me}
        onEditProfile={onEditProfile}
        onStatusMenu={onStatusMenu}
      />
      <div className="tools">
        <Search
          query={filter.query}
          placeholder="Kişilerde ara…"
          onChange={onQueryChange}
        />
        <Button
          title="Kişi ekle"
          aria-label="Kişi ekle"
          icon="add"
          onClick={onAddContact}
        />
        <Button
          title="Liste seçenekleri"
          aria-label="Liste seçenekleri"
          icon="sort"
          onClick={(e) => onListMenu(e.currentTarget)}
        />
      </div>
      <ContactList
        people={people}
        filter={filter}
        onFold={onFold}
        onOpen={onOpen}
      />
      <footer>
        <Button
          title="Kişi ekle"
          aria-label="Kişi ekle"
          icon="add"
          onClick={onAddContact}
        >
          Kişi ekle
        </Button>
        {onOpenRequests && (
          <Button
            title="Arkadaşlık istekleri"
            aria-label="Arkadaşlık istekleri"
            onClick={onOpenRequests}
          >
            İstekler
            {pendingRequestCount > 0 && (
              <span className="roster-req-badge">{pendingRequestCount}</span>
            )}
          </Button>
        )}
        <Button
          title="Ayarlar"
          aria-label="Ayarlar"
          icon="gear"
          onClick={onSettings}
        >
          Ayarlar
        </Button>
      </footer>
    </p-roster>
  );
}
