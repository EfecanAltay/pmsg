import { Avatar } from '../base/Avatar';
import { statusLabel } from '../types';
import type { Person } from '../types';

export interface AvatarPickerProps {
  name?: string;
  count?: number;
  defaultValue: number;
  onChange: (pic: number) => void;
}

export function AvatarPicker({
  name = 'pic',
  count = 9,
  defaultValue,
  onChange,
}: AvatarPickerProps) {
  return (
    <div className="pictures">
      {Array.from({ length: count }, (_, pic) => (
        <label key={pic}>
          <input
            type="radio"
            name={name}
            value={pic}
            defaultChecked={defaultValue === pic}
            aria-label={`Avatar ${pic + 1}`}
            onChange={() => onChange(pic)}
          />
          <Avatar pic={pic} />
        </label>
      ))}
    </div>
  );
}

export interface PersonInfoProps {
  person: Person;
}

export function PersonInfo({ person }: PersonInfoProps) {
  return (
    <div className="person-info">
      <Avatar pic={person.pic} status={person.status} />
      <strong>{person.name}</strong>
      <span>{statusLabel[person.status]}</span>
      <span>{person.mood}</span>
    </div>
  );
}
