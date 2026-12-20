import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Button,
  Checkbox,
  Icon,
  Input,
  PresenceOrb,
  Spinner,
  statusLabel,
} from '@pmsg/piko-ui';
import type { Presence } from '@pmsg/piko-ui';
import pikoLogoUrl from '@pmsg/piko-ui/assets/piko.svg';
import './auth.css';

const SIGN_IN_DELAY_MS = 1100;

export interface LoginCredentials {
  identity: string;
  password: string;
  status: Presence;
  rememberMe: boolean;
  rememberPassword: boolean;
  autoSignIn: boolean;
}

export interface LoginScreenProps {
  initialValues?: Partial<LoginCredentials>;
  networkSummary?: string;
  onSignIn: (credentials: LoginCredentials) => void | Promise<void>;
  onGuestSignIn: () => void;
  onStatusMenu: (
    anchor: HTMLButtonElement,
    current: Presence,
    onSelect: (status: Presence) => void,
  ) => void;
  onOpenNetworkSettings: () => void;
  onLinkClick?: (action: 'forgot' | 'status' | 'register') => void;
}

export function LoginScreen({
  initialValues,
  networkSummary,
  onSignIn,
  onGuestSignIn,
  onStatusMenu,
  onOpenNetworkSettings,
  onLinkClick,
}: LoginScreenProps) {
  const [identity, setIdentity] = useState(initialValues?.identity ?? '');
  const [password, setPassword] = useState(initialValues?.password ?? '');
  const [status, setStatus] = useState<Presence>(
    initialValues?.status ?? 'online',
  );
  const [rememberMe, setRememberMe] = useState(
    initialValues?.rememberMe ?? false,
  );
  const [rememberPassword, setRememberPassword] = useState(
    initialValues?.rememberPassword ?? false,
  );
  const [autoSignIn, setAutoSignIn] = useState(
    initialValues?.autoSignIn ?? false,
  );
  const [error, setError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  const timerRef = useRef<number | undefined>(undefined);
  const cancelledRef = useRef(false);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCancelSignIn = () => {
    cancelledRef.current = true;
    window.clearTimeout(timerRef.current);
    setSigningIn(false);
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (signingIn) return;
    const trimmedIdentity = identity.trim();
    if (!trimmedIdentity) {
      setError('Lütfen e-posta adresi veya kullanıcı adı girin.');
      return;
    }
    if (!password) {
      setError('Lütfen şifrenizi girin.');
      return;
    }
    setError('');
    setSigningIn(true);
    cancelledRef.current = false;

    const creds: LoginCredentials = {
      identity: trimmedIdentity,
      password,
      status,
      rememberMe,
      rememberPassword,
      autoSignIn,
    };

    timerRef.current = window.setTimeout(async () => {
      if (cancelledRef.current) return;
      try {
        await onSignIn(creds);
      } catch (err) {
        if (!cancelledRef.current) {
          setError(String(err));
          setSigningIn(false);
        }
      }
    }, SIGN_IN_DELAY_MS);
  };

  return (
    <p-login>
      <div className="login-body">

        <div className={`login-emblem${signingIn ? ' signing' : ''}`}>
          <img src={pikoLogoUrl} alt="Piko Messanger" width={64} height={64} />
        </div>

        {signingIn ? (
          <div className="login-progress" role="status" aria-live="polite">
            <Spinner size={28} label="Oturum açılıyor" />
            <strong>Oturum açılıyor…</strong>
            <span className="cut">{identity.trim()}</span>
            <Button variant="secondary" onClick={handleCancelSignIn}>
              Vazgeç
            </Button>
          </div>
        ) : (
          <form className="login-form" onSubmit={handleSubmit} noValidate>
            <Input
              label="E-posta veya kullanıcı adı:"
              name="identity"
              type="text"
              autoComplete="username"
              placeholder="ornek@piko.im"
              value={identity}
              onChange={(e) => setIdentity(e.target.value)}
            />

            <Input
              label="Şifre:"
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />

            <div className="login-status-row">
              <span>Durum:</span>
              <Button
                className="login-status-btn"
                onClick={(e) => onStatusMenu(e.currentTarget, status, setStatus)}
              >
                <PresenceOrb status={status} />
                <span>{statusLabel[status]}</span>
                <Icon name="down" />
              </Button>
            </div>

            <div className="login-checks">
              <Checkbox
                label="Beni hatırla"
                name="rememberMe"
                checked={rememberMe}
                onChange={(e) => {
                  const next = e.target.checked;
                  setRememberMe(next);
                  if (!next) {
                    setRememberPassword(false);
                    setAutoSignIn(false);
                  }
                }}
              />
              <Checkbox
                label="Şifremi hatırla"
                name="rememberPassword"
                checked={rememberPassword}
                onChange={(e) => {
                  const next = e.target.checked;
                  setRememberPassword(next);
                  if (next) setRememberMe(true);
                  else setAutoSignIn(false);
                }}
              />
              <Checkbox
                label="Otomatik oturum aç"
                name="autoSignIn"
                checked={autoSignIn}
                onChange={(e) => {
                  const next = e.target.checked;
                  setAutoSignIn(next);
                  if (next) {
                    setRememberMe(true);
                    setRememberPassword(true);
                  }
                }}
              />
            </div>

            {error && (
              <div className="error login-error" role="alert">
                {error}
              </div>
            )}

            <div className="login-submit">
              <Button type="submit" variant="primary">
                Oturum Aç
              </Button>
              <Button
                variant="secondary"
                className="login-guest-btn"
                onClick={onGuestSignIn}
              >
                Demo olarak gir
              </Button>
            </div>
          </form>
        )}

        <nav className="login-links" aria-label="Hesap bağlantıları">
          <button
            type="button"
            className="login-link"
            onClick={() => onLinkClick?.('forgot')}
          >
            Şifremi unuttum?
          </button>
          <div className="login-links-row">
            <button
              type="button"
              className="login-link"
              onClick={() => onLinkClick?.('status')}
            >
              Hizmet Durumu
            </button>
            <button
              type="button"
              className="login-link"
              onClick={() => onLinkClick?.('register')}
            >
              Yeni hesap al
            </button>
          </div>
        </nav>
      </div>

      <footer className="login-footer">
        <Button
          className="login-footer-btn"
          title="Piko Ağ Hizmeti ayarları"
          aria-label="Piko Ağ Hizmeti ayarları"
          onClick={onOpenNetworkSettings}
        >
          <img src={pikoLogoUrl} alt="" width={16} height={16} />
          <span>Piko Ağ Hizmeti</span>
          {networkSummary && (
            <span className="network-badge cut">{networkSummary}</span>
          )}
          <Icon name="gear" />
        </Button>
      </footer>
    </p-login>
  );
}
