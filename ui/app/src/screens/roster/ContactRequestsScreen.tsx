import { useCallback, useEffect, useState } from 'react';
import { Avatar, Button, Icon, Spinner } from '@pmsg/piko-ui';
import {
  userApi,
  type ServerContactItem,
  type ServerContactRequestList,
} from '../../services/api';
import './requests.css';

export interface ContactRequestsScreenProps {
  refreshSignal: number;
  onBack: () => void;
  onAddContact: () => void;
  onAccepted: (contact: ServerContactItem) => void;
  onCountsChange: (incomingCount: number) => void;
  onNotice: (message: string) => void;
}

type RequestsTab = 'incoming' | 'outgoing';

export function ContactRequestsScreen({
  refreshSignal,
  onBack,
  onAddContact,
  onAccepted,
  onCountsChange,
  onNotice,
}: ContactRequestsScreenProps) {
  const [tab, setTab] = useState<RequestsTab>('incoming');
  const [data, setData] = useState<ServerContactRequestList>({
    incoming: [],
    outgoing: [],
  });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const next = await userApi.listContactRequests();
      setData(next);
      onCountsChange(next.incoming.length);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, [onCountsChange]);

  useEffect(() => {
    void load();
  }, [load, refreshSignal]);

  const handleAccept = async (requestId: number) => {
    setBusyId(requestId);
    setError('');
    try {
      const added = await userApi.acceptContactRequest(requestId);
      onAccepted(added);
      onNotice(`${added.name} kişi listenize eklendi.`);
      await load();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (requestId: number) => {
    setBusyId(requestId);
    setError('');
    try {
      await userApi.rejectContactRequest(requestId);
      onNotice('Arkadaşlık isteği reddedildi.');
      await load();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="requests-screen">
      <header className="requests-header">
        <Button
          className="requests-back"
          title="Kişi listesine dön"
          onClick={onBack}
        >
          ← Kişiler
        </Button>
        <div className="stack">
          <strong>Arkadaşlık İstekleri</strong>
          <small>
            {data.incoming.length} gelen · {data.outgoing.length} gönderilen
          </small>
        </div>
        <Button
          title="Kişi ekle"
          aria-label="Kişi ekle"
          icon="add"
          onClick={onAddContact}
        />
      </header>

      <div className="requests-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'incoming'}
          className={tab === 'incoming' ? 'active' : undefined}
          onClick={() => setTab('incoming')}
        >
          Gelen İstekler
          <span className="req-count">{data.incoming.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'outgoing'}
          className={tab === 'outgoing' ? 'active' : undefined}
          onClick={() => setTab('outgoing')}
        >
          Gönderilenler
          <span className="req-count">{data.outgoing.length}</span>
        </button>
      </div>

      <div className="requests-body">
        {loading ? (
          <div className="requests-loading">
            <Spinner size={22} label="İstekler yükleniyor" />
            <span>İstekler yükleniyor…</span>
          </div>
        ) : error ? (
          <div className="error" role="alert">
            {error}
          </div>
        ) : tab === 'incoming' ? (
          data.incoming.length === 0 ? (
            <p className="empty">Bekleyen gelen arkadaşlık isteği yok.</p>
          ) : (
            <div className="requests-list">
              {data.incoming.map((req) => (
                <div key={req.id} className="request-card">
                  <Avatar
                    pic={req.requester.pic}
                    status={req.requester.status}
                  />
                  <div className="stack">
                    <strong className="cut">{req.requester.name}</strong>
                    <small className="cut">@{req.requester.username}</small>
                    {req.requester.mood && (
                      <small className="cut">{req.requester.mood}</small>
                    )}
                  </div>
                  <div className="request-actions">
                    <Button
                      variant="primary"
                      disabled={busyId === req.id}
                      onClick={() => handleAccept(req.id)}
                    >
                      Onayla
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={busyId === req.id}
                      onClick={() => handleReject(req.id)}
                    >
                      Reddet
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : data.outgoing.length === 0 ? (
          <p className="empty">Bekleyen gönderilen arkadaşlık isteği yok.</p>
        ) : (
          <div className="requests-list">
            {data.outgoing.map((req) => (
              <div key={req.id} className="request-card">
                <Avatar pic={req.target.pic} status={req.target.status} />
                <div className="stack">
                  <strong className="cut">{req.target.name}</strong>
                  <small className="cut">@{req.target.username}</small>
                </div>
                <span className="request-pill">Onay bekleniyor</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <footer className="requests-footer">
        <Button icon="add" onClick={onAddContact}>
          Yeni istek gönder
        </Button>
        <Button onClick={() => void load()} disabled={loading}>
          <Icon name="sort" />
          Yenile
        </Button>
      </footer>
    </div>
  );
}
