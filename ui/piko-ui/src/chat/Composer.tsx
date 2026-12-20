import { forwardRef } from 'react';
import { Button } from '../primitives/Button';
import { Textarea } from '../primitives/Textarea';
import type { Draft, Settings } from '../types';

export interface ToolbarProps {
  onEmoji: (anchor: HTMLButtonElement) => void;
  onNudge: () => void;
  onFormat: (anchor: HTMLButtonElement) => void;
  onFile: (image: boolean) => void;
  onFind: () => void;
}

export function Toolbar({
  onEmoji,
  onNudge,
  onFormat,
  onFile,
  onFind,
}: ToolbarProps) {
  return (
    <p-toolbar>
      <Button
        title="İfadeler"
        aria-label="İfadeler"
        icon="face"
        onClick={(e) => onEmoji(e.currentTarget)}
      />
      <Button
        title="Titreşim gönder"
        aria-label="Titreşim gönder"
        icon="bolt"
        onClick={onNudge}
      />
      <i />
      <Button
        title="Yazı biçimi"
        aria-label="Yazı biçimi"
        className="type"
        onClick={(e) => onFormat(e.currentTarget)}
      >
        Aa
      </Button>
      <Button
        title="Resim önizle"
        aria-label="Resim önizle"
        icon="image"
        onClick={() => onFile(true)}
      />
      <Button
        title="Dosya bilgisi"
        aria-label="Dosya bilgisi"
        icon="clip"
        onClick={() => onFile(false)}
      />
      <Button
        title="Mesajlarda ara"
        aria-label="Mesajlarda ara"
        icon="search"
        onClick={onFind}
      />
    </p-toolbar>
  );
}

export interface ComposerProps extends ToolbarProps {
  draft: Draft;
  settings: Settings;
  onTextChange: (text: string) => void;
  onSend: () => void;
}

export const Composer = forwardRef<HTMLTextAreaElement, ComposerProps>(
  function Composer(
    {
      draft,
      settings,
      onTextChange,
      onSend,
      onEmoji,
      onNudge,
      onFormat,
      onFile,
      onFind,
    },
    ref,
  ) {
    return (
      <p-composer>
        <Toolbar
          onEmoji={onEmoji}
          onNudge={onNudge}
          onFormat={onFormat}
          onFile={onFile}
          onFind={onFind}
        />
        <div className="entry">
          <Textarea
            ref={ref}
            textStyle={draft.style}
            placeholder="Bir mesaj yaz…"
            aria-label="Mesaj"
            maxLength={4000}
            value={draft.text}
            onChange={(e) => onTextChange(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === 'Enter' &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing &&
                settings.enter
              ) {
                e.preventDefault();
                onSend();
              }
            }}
          />
          <Button
            variant="primary"
            icon="send"
            title="Gönder"
            aria-label="Gönder"
            onClick={onSend}
          >
            Gönder
          </Button>
        </div>
      </p-composer>
    );
  },
);
