import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Button } from '../primitives/Button';
import type { MenuItem, ModalConfig } from '../types';

export interface OverlayHandle {
  openMenu(anchor: HTMLElement, items: MenuItem[], above?: boolean): void;
  closeMenu(): void;
  notice(text: string): void;
}

export interface OverlayProps {
  modal: ModalConfig | null;
  onCloseModal: () => void;
}

interface MenuState {
  anchor: HTMLElement;
  items: MenuItem[];
  above: boolean;
  id: number;
}

export const Overlay = forwardRef<OverlayHandle, OverlayProps>(function Overlay(
  { modal, onCloseModal },
  ref,
) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | undefined>(undefined);

  const [menu, setMenu] = useState<MenuState | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string>('');

  const closeMenu = useCallback(() => {
    const p = popRef.current;
    if (p && p.matches(':popover-open')) {
      p.hidePopover();
    }
    setMenu(null);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      openMenu(anchor: HTMLElement, items: MenuItem[], above = false) {
        setMenu({ anchor, items, above, id: Date.now() + Math.random() });
      },
      closeMenu,
      notice(text: string) {
        setToast(text);
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = window.setTimeout(() => {
          setToast(null);
        }, 3200);
      },
    }),
    [closeMenu],
  );

  useEffect(() => {
    return () => {
      window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useLayoutEffect(() => {
    const p = popRef.current;
    if (!menu || !p) return;
    if (p.matches(':popover-open')) p.hidePopover();
    p.showPopover();
    const r = menu.anchor.getBoundingClientRect();
    p.style.left = `${Math.max(4, Math.min(window.innerWidth - p.offsetWidth - 5, r.left))}px`;
    const aboveY = r.top - p.offsetHeight - 4;
    p.style.top = `${Math.max(
      4,
      (menu.above || r.bottom + p.offsetHeight > window.innerHeight) &&
        aboveY > 0
        ? aboveY
        : Math.min(window.innerHeight - p.offsetHeight - 4, r.bottom + 4),
    )}px`;
    p.querySelector<HTMLButtonElement>('button')?.focus();
  }, [menu]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (modal) {
      setError('');
      setSubmitting(false);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [modal]);

  const handleCloseDialog = useCallback(() => {
    modal?.onClose?.();
    onCloseModal();
  }, [modal, onCloseModal]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!modal || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      await modal.onSubmit();
      handleCloseDialog();
    } catch (err) {
      setError(String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <p-overlay>
      <dialog
        ref={dialogRef}
        onCancel={(e) => {
          e.preventDefault();
          handleCloseDialog();
        }}
      >
        {modal && (
          <form onSubmit={handleSubmit}>
            <header>
              <strong>{modal.title}</strong>
              <Button
                icon="close"
                aria-label="Kapat"
                onClick={handleCloseDialog}
              />
            </header>
            {modal.content}
            <div className="error" role="alert">
              {error}
            </div>
            <footer>
              <Button variant="secondary" onClick={handleCloseDialog}>
                Vazgeç
              </Button>
              <Button type="submit" variant="primary" disabled={submitting}>
                {modal.submitLabel ?? 'Kaydet'}
              </Button>
            </footer>
          </form>
        )}
      </dialog>

      <div ref={popRef} className="pop" popover="auto">
        {menu?.items.map((item, idx) => (
          <Button
            key={`${item.label}-${idx}`}
            icon={item.icon}
            onClick={() => {
              closeMenu();
              item.onSelect();
            }}
          >
            {item.label}
          </Button>
        ))}
      </div>

      <output hidden={toast === null} role="status">
        {toast}
      </output>
    </p-overlay>
  );
});
