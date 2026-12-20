import { useRef } from 'react';
import {
  Avatar,
  AvatarPicker,
  Checkbox,
  Input,
  Select,
  statusLabel,
} from '@pmsg/piko-ui';
import type { ModalConfig, SelectOption, Theme } from '@pmsg/piko-ui';
import type { Action, Person, Settings } from './types';

type ChangeFn = (action: Action) => Promise<void>;

const THEME_OPTIONS: readonly SelectOption<Theme>[] = [
  { value: 'ocean', label: 'Okyanus mavisi' },
  { value: 'lilac', label: 'Lavanta' },
  { value: 'mint', label: 'Nane' },
];

export function createProfileModal(me: Person, change: ChangeFn): ModalConfig {
  let pic = me.pic;
  let name = me.name;
  let mood = me.mood;

  function ProfileFields() {
    return (
      <>
        <AvatarPicker
          defaultValue={me.pic}
          onChange={(nextPic) => {
            pic = nextPic;
          }}
        />
        <Input
          label="Görünen ad"
          name="name"
          defaultValue={me.name}
          maxLength={40}
          required
          pattern=".*\S.*"
          onChange={(e) => {
            name = e.target.value;
          }}
        />
        <Input
          label="Kişisel ileti"
          name="mood"
          defaultValue={me.mood}
          maxLength={100}
          onChange={(e) => {
            mood = e.target.value;
          }}
        />
      </>
    );
  }

  return {
    title: 'Profilimi düzenle',
    content: <ProfileFields />,
    onSubmit: () =>
      change({
        type: 'profile',
        name: name.trim(),
        mood: mood.trim(),
        pic,
      }),
  };
}

export function createAddContactModal(
  change: ChangeFn,
  serverMode = false,
): ModalConfig {
  let name = '';
  let favorite = false;

  function AddContactFields() {
    return (
      <>
        <Input
          label={serverMode ? 'E-posta veya kullanıcı adı' : 'Görünen ad'}
          name="name"
          placeholder={serverMode ? 'kullanici@piko.im' : ''}
          defaultValue=""
          maxLength={serverMode ? 120 : 40}
          required
          pattern=".*\S.*"
          onChange={(e) => {
            name = e.target.value;
          }}
        />
        <Checkbox
          label="Favorilere ekle"
          name="favorite"
          defaultChecked={false}
          onChange={(e) => {
            favorite = e.target.checked;
          }}
        />
      </>
    );
  }

  return {
    title: 'Kişi ekle',
    submitLabel: 'Ekle',
    content: <AddContactFields />,
    onSubmit: () =>
      change({
        type: 'add',
        name: name.trim(),
        favorite,
      }),
  };
}

export function createSettingsModal(
  settings: Settings,
  change: ChangeFn,
): ModalConfig {
  let theme: Theme = settings.theme;
  let timestamps = settings.timestamps;
  let motion = settings.motion;
  let enter = settings.enter;

  function SettingsFields() {
    return (
      <>
        <Select
          label="Renk teması"
          name="theme"
          defaultValue={settings.theme}
          options={THEME_OPTIONS}
          onChange={(e) => {
            theme = e.target.value as Theme;
          }}
        />
        <Checkbox
          label="Mesaj saatlerini göster"
          name="time"
          defaultChecked={settings.timestamps}
          onChange={(e) => {
            timestamps = e.target.checked;
          }}
        />
        <Checkbox
          label="Titreşim efektini etkinleştir"
          name="motion"
          defaultChecked={settings.motion}
          onChange={(e) => {
            motion = e.target.checked;
          }}
        />
        <Checkbox
          label="Enter ile gönder"
          name="enter"
          defaultChecked={settings.enter}
          onChange={(e) => {
            enter = e.target.checked;
          }}
        />
      </>
    );
  }

  return {
    title: 'Piko ayarları',
    content: <SettingsFields />,
    onSubmit: () =>
      change({
        type: 'settings',
        settings: { theme, timestamps, motion, enter },
      }),
  };
}

export function createPersonInfoModal(person: Person): ModalConfig {
  return {
    title: 'Kişi bilgileri',
    submitLabel: 'Tamam',
    content: (
      <div className="person-info">
        <Avatar pic={person.pic} status={person.status} />
        <strong>{person.name}</strong>
        <span>{statusLabel[person.status]}</span>
        <span>{person.mood}</span>
      </div>
    ),
    onSubmit: () => {},
  };
}

export function createClearHistoryModal(
  person: Person,
  change: ChangeFn,
): ModalConfig {
  return {
    title: 'Geçmişi temizle',
    submitLabel: 'Temizle',
    content: <p>{person.name} ile yerel sohbet silinsin mi?</p>,
    onSubmit: () => change({ type: 'clear', peer: person.id }),
  };
}

export function useFilePicker(onSelectModal: (modal: ModalConfig) => void) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  return (image: boolean) => {
    const input = inputRef.current ?? document.createElement('input');
    inputRef.current = input;
    input.type = 'file';
    input.value = '';
    input.accept = image ? 'image/png,image/jpeg,image/webp' : '';
    input.onchange = () => {
      const f = input.files?.[0];
      if (!f) return;
      const isPreviewableImage =
        image && ['image/png', 'image/jpeg', 'image/webp'].includes(f.type);
      const url = isPreviewableImage ? URL.createObjectURL(f) : null;

      onSelectModal({
        title: 'Dosya önizleme',
        submitLabel: 'Tamam',
        content: (
          <>
            <strong>{f.name}</strong>
            <span>
              {Math.ceil(f.size / 1024)} KB · Yerel önizleme. Dosya gönderilmez.
            </span>
            {url && <img src={url} alt={f.name} />}
          </>
        ),
        onSubmit: () => {},
        onClose: () => {
          if (url) URL.revokeObjectURL(url);
        },
      });
    };
    input.click();
  };
}
