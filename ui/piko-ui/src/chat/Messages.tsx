import { useLayoutEffect, useRef } from 'react';
import { Icon } from '../base/Icon';
import { lower } from '../types';
import type { Message, Person, Settings } from '../types';

export interface MessageItemProps {
  message: Message;
  person: Person;
  me: Person;
  settings: Settings;
}

export function MessageItem({
  message,
  person,
  me,
  settings,
}: MessageItemProps) {
  const stamp = settings.timestamps ? <time>{message.time}</time> : null;

  if (message.nudge) {
    return (
      <p-message>
        <div className="event">
          <Icon name="bolt" />
          {message.mine ? 'Titreşim gönderdin.' : 'Titreşim aldın.'}
          {stamp}
        </div>
      </p-message>
    );
  }

  return (
    <p-message>
      <article className={message.mine ? 'mine' : 'theirs'}>
        <header>
          <b>{(message.mine ? me : person).name.split(' ')[0]}</b>
          {stamp}
        </header>
        <div className={`text ${message.style || 'normal'}`}>
          {message.text}
        </div>
      </article>
    </p-message>
  );
}

export interface TranscriptProps {
  messages: Message[];
  person: Person;
  me: Person;
  settings: Settings;
  query: string;
}

export function Transcript({
  messages,
  person,
  me,
  settings,
  query,
}: TranscriptProps) {
  const ref = useRef<HTMLElement | null>(null);
  const needle = lower(query);
  const rows = messages.filter(
    (m) => m.peer === person.id && lower(m.text).includes(needle),
  );

  useLayoutEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [person.id, rows.length]);

  return (
    <p-transcript ref={ref}>
      <div className="day">
        {query ? `Bulunan mesajlar (${rows.length})` : 'Bugün'}
      </div>
      {rows.map((message, idx) => (
        <MessageItem
          key={`${message.peer}-${message.time}-${idx}`}
          message={message}
          person={person}
          me={me}
          settings={settings}
        />
      ))}
      {rows.length === 0 && (
        <p className="empty">
          {query ? 'Eşleşen mesaj yok.' : 'Sohbet başlat.'}
        </p>
      )}
    </p-transcript>
  );
}
