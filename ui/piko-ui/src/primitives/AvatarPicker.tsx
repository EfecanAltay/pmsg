import { Avatar } from '../base/Avatar';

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
