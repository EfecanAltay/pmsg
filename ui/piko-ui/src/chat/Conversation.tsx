import { forwardRef } from 'react';
import { Icon } from '../base/Icon';
import { Search } from '../layout/Window';
import { Button } from '../primitives/Button';
import { Composer } from './Composer';
import { ChatHeader, ChatRail } from './Header';
import { Transcript } from './Messages';
import { statusLabel } from '../types';
import type { Draft, Message, Person, Settings } from '../types';

export interface ConversationProps {
  me: Person;
  person: Person;
  messages: Message[];
  settings: Settings;
  draft: Draft;
  query: string | null;
  searchInputRef?: React.Ref<HTMLInputElement>;
  onQueryChange: (query: string) => void;
  onToggleFind: () => void;
  onTextChange: (text: string) => void;
  onSend: () => void;
  onNudge: () => void;
  onEmoji: (anchor: HTMLButtonElement) => void;
  onFormat: (anchor: HTMLButtonElement) => void;
  onFile: (image: boolean) => void;
  onPreviewFeature: (feature: string) => void;
  onChatMenu: (anchor: HTMLButtonElement) => void;
  onPersonInfo: () => void;
  onEditProfile: () => void;
}

export const Conversation = forwardRef<HTMLTextAreaElement, ConversationProps>(
  function Conversation(
    {
      me,
      person,
      messages,
      settings,
      draft,
      query,
      searchInputRef,
      onQueryChange,
      onToggleFind,
      onTextChange,
      onSend,
      onNudge,
      onEmoji,
      onFormat,
      onFile,
      onPreviewFeature,
      onChatMenu,
      onPersonInfo,
      onEditProfile,
    },
    textareaRef,
  ) {
    return (
      <p-conversation>
        <ChatHeader
          person={person}
          onPreviewFeature={onPreviewFeature}
          onChatMenu={onChatMenu}
        />
        <div className="chat-body">
          <div className="main-chat">
            {query !== null && (
              <div className="find">
                <Search
                  ref={searchInputRef}
                  query={query}
                  placeholder="Sohbette ara…"
                  onChange={onQueryChange}
                />
                <Button
                  title="Aramayı kapat"
                  aria-label="Aramayı kapat"
                  icon="close"
                  onClick={onToggleFind}
                />
              </div>
            )}
            <Transcript
              messages={messages}
              person={person}
              me={me}
              settings={settings}
              query={query ?? ''}
            />
            <Composer
              ref={textareaRef}
              draft={draft}
              settings={settings}
              onTextChange={onTextChange}
              onSend={onSend}
              onNudge={onNudge}
              onEmoji={onEmoji}
              onFormat={onFormat}
              onFile={onFile}
              onFind={onToggleFind}
            />
          </div>
          <ChatRail
            person={person}
            me={me}
            onPersonInfo={onPersonInfo}
            onEditProfile={onEditProfile}
          />
        </div>
        <footer>
          <Icon name="chat" />
          {statusLabel[person.status]}
          <span>
            {settings.enter ? 'Enter ile gönder' : 'Gönder düğmesini kullan'}
          </span>
        </footer>
      </p-conversation>
    );
  },
);
