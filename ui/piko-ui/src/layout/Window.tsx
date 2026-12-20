import { forwardRef, type ReactNode } from 'react';
import { Icon } from '../base/Icon';
import { Button } from '../primitives/Button';
import { Input } from '../primitives/Input';
import type { WindowControlKey } from '../types';

const pikoLogoUrl = new URL('../../assets/piko.svg', import.meta.url).href;

export interface TitlebarProps {
  title: string;
  onControl: (key: WindowControlKey) => void;
}

const WINDOW_CONTROLS: readonly [WindowControlKey, string][] = [
  ['minimize', 'Küçült'],
  ['maximize', 'Büyüt veya geri yükle'],
  ['close', 'Kapat'],
];

export function Titlebar({ title, onControl }: TitlebarProps) {
  return (
    <p-titlebar>
      <img src={pikoLogoUrl} alt="" width={21} height={21} />
      <span className="cut">{title}</span>
      <div className="controls">
        {WINDOW_CONTROLS.map(([key, label]) => (
          <Button
            key={key}
            title={label}
            aria-label={label}
            className={key}
            icon={key === 'drag' ? 'maximize' : key}
            onClick={() => onControl(key)}
          />
        ))}
      </div>
    </p-titlebar>
  );
}

export interface PikoWindowProps {
  id?: string;
  title: string;
  maximized?: boolean;
  hidden?: boolean;
  onControl: (key: WindowControlKey) => void;
  surfaceRef?: React.Ref<HTMLElement>;
  children: ReactNode;
}

export function PikoWindow({
  id,
  title,
  maximized = false,
  hidden = false,
  onControl,
  surfaceRef,
  children,
}: PikoWindowProps) {
  return (
    <p-window
      id={id}
      className={maximized ? 'max' : undefined}
      hidden={hidden}
    >
      <Titlebar title={title} onControl={onControl} />
      <section className="surface" ref={surfaceRef}>
        {children}
      </section>
    </p-window>
  );
}

export interface SearchProps {
  query: string;
  placeholder: string;
  onChange: (query: string) => void;
}

export const Search = forwardRef<HTMLInputElement, SearchProps>(function Search(
  { query, placeholder, onChange },
  ref,
) {
  return (
    <p-search>
      <label className="search">
        <Icon name="search" />
        <Input
          ref={ref}
          type="search"
          aria-label={placeholder}
          placeholder={placeholder}
          value={query}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    </p-search>
  );
});
