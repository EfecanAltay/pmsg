import { useState } from 'react';
import { Button, Checkbox, Input, Select, Spinner } from '@pmsg/piko-ui';
import type { ModalConfig, SelectOption } from '@pmsg/piko-ui';
import {
  deriveWsUrl,
  normalizeServerUrl,
  testServerHealth,
  type ConnectionMode,
  type NetworkSettings,
} from '../../network';

const MODE_OPTIONS: readonly SelectOption<ConnectionMode>[] = [
  { value: 'server', label: 'Piko Sunucusu (API + WebSocket)' },
  { value: 'demo', label: 'Yerel Demo (Çevrimdışı)' },
];

export function createNetworkSettingsModal(
  initial: NetworkSettings,
  onSave: (next: NetworkSettings) => void,
): ModalConfig {
  let draft: NetworkSettings = { ...initial };

  function NetworkFields() {
    const [mode, setMode] = useState<ConnectionMode>(initial.mode);
    const [serverUrl, setServerUrl] = useState(initial.serverUrl);
    const [wsUrl, setWsUrl] = useState(initial.wsUrl);
    const [e2ee, setE2ee] = useState(initial.e2ee);
    const [autoReconnect, setAutoReconnect] = useState(initial.autoReconnect);
    const [timeoutMs, setTimeoutMs] = useState(String(initial.timeoutMs));
    const [testing, setTesting] = useState(false);
    const [testResult, setTestResult] = useState<{
      ok: boolean;
      message: string;
    } | null>(null);

    const syncDraft = (patch: Partial<NetworkSettings>) => {
      draft = { ...draft, ...patch };
    };

    const handleTest = async () => {
      setTesting(true);
      setTestResult(null);
      const parsedTimeout = Number(timeoutMs) || 5000;
      const res = await testServerHealth(serverUrl, parsedTimeout);
      setTestResult(res);
      setTesting(false);
    };

    const effectiveWs = wsUrl.trim() || deriveWsUrl(serverUrl);

    return (
      <div className="network-form">
        <Select
          label="Bağlantı modu"
          name="mode"
          value={mode}
          options={MODE_OPTIONS}
          onChange={(e) => {
            const next = e.target.value as ConnectionMode;
            setMode(next);
            syncDraft({ mode: next });
          }}
        />

        <Input
          label="Sunucu adresi (HTTP/HTTPS)"
          name="serverUrl"
          type="url"
          placeholder="http://127.0.0.1:8080"
          value={serverUrl}
          required={mode === 'server'}
          onChange={(e) => {
            const next = e.target.value;
            setServerUrl(next);
            setTestResult(null);
            syncDraft({ serverUrl: next });
          }}
        />

        <Input
          label="WebSocket adresi (boşsa otomatik)"
          name="wsUrl"
          type="text"
          placeholder={deriveWsUrl(serverUrl) || 'ws://127.0.0.1:8080/ws'}
          value={wsUrl}
          onChange={(e) => {
            const next = e.target.value;
            setWsUrl(next);
            syncDraft({ wsUrl: next });
          }}
        />

        <small className="network-hint">
          Etkin soket: <code>{effectiveWs || '—'}</code>
        </small>

        <Input
          label="Bağlantı zaman aşımı (ms)"
          name="timeoutMs"
          type="number"
          min={1000}
          max={60000}
          step={500}
          value={timeoutMs}
          onChange={(e) => {
            const next = e.target.value;
            setTimeoutMs(next);
            syncDraft({ timeoutMs: Number(next) || 5000 });
          }}
        />

        <Checkbox
          label="Uçtan uca şifreleme (E2EE · AES-256-GCM)"
          name="e2ee"
          checked={e2ee}
          onChange={(e) => {
            const next = e.target.checked;
            setE2ee(next);
            syncDraft({ e2ee: next });
          }}
        />

        <Checkbox
          label="Bağlantı koptuğunda otomatik yeniden bağlan"
          name="autoReconnect"
          checked={autoReconnect}
          onChange={(e) => {
            const next = e.target.checked;
            setAutoReconnect(next);
            syncDraft({ autoReconnect: next });
          }}
        />

        <div className="network-test-row">
          <Button
            variant="secondary"
            disabled={testing}
            onClick={handleTest}
          >
            {testing ? <Spinner size={14} label="Test ediliyor" /> : null}
            {testing ? 'Test ediliyor…' : 'Bağlantıyı Test Et'}
          </Button>
        </div>

        {testResult && (
          <div
            className={`network-status ${testResult.ok ? 'ok' : 'err'}`}
            role="status"
          >
            {testResult.message}
          </div>
        )}
      </div>
    );
  }

  return {
    title: 'Piko Ağ Hizmeti Ayarları',
    submitLabel: 'Kaydet',
    content: <NetworkFields />,
    onSubmit: () => {
      const cleaned = normalizeServerUrl(draft.serverUrl);
      if (draft.mode === 'server' && !/^https?:\/\/.+/.test(cleaned)) {
        throw new Error(
          'Sunucu modu için geçerli bir http:// veya https:// adresi girin.',
        );
      }
      onSave({
        ...draft,
        serverUrl: cleaned || initial.serverUrl,
      });
    },
  };
}
