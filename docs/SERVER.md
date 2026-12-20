# Piko Messanger · Sunucu Mimarisi (`apps/server`)

Bu belge, Piko Messanger sunucu katmanının (`apps/server`) çalışma yapısını, servis ayrımını, Uçtan Uca Şifreleme (E2EE) protokolünü, REST/WebSocket sözleşmelerini ve PostgreSQL veri modelini açıklar.

## 1. Genel Bakış

Sunucu, mevcut Cargo workspace içine (`apps/server`) entegre edilen **Rust (`axum` + `tokio` + `sqlx`)** tabanlı bir **modüler monolit** olarak tasarlanmıştır:

- Tek bir derlenebilir süreç (`pmsg-server`) içinde **4 bağımsız servis modülü** çalışır: `sec`, `auth`, `user`, `chat`.
- Ortak alan tipleri (`Presence`, `Style`, `Theme`) doğrudan [crates/pmsg-core](../crates/pmsg-core/src/lib.rs) üzerinden masaüstü uygulamasıyla paylaşılır.
- Mesaj içerikleri **uçtan uca şifrelidir (E2EE)**; sunucu mesajları asla düz metin olarak görmez veya çözmez (**zero-knowledge**).

```mermaid
flowchart LR
  UI["ui/app (React + Web Crypto E2EE)"] -->|REST / HTTPS| AXUM["Axum HTTP Router"]
  UI -->|WebSocket (Şifreli Zarf)| WS["Axum WS + ConnectionHub"]

  subgraph Workspace["Cargo Workspace (pmsg)"]
    CORE["crates/pmsg-core (Ortak Tipler)"]
    subgraph Server["apps/server (Modüler Monolit)"]
      AXUM --> SEC["sec (Security & E2EE)"]
      WS --> SEC
      AXUM --> AUTH["auth (Kimlik Doğrulama)"]
      AXUM --> USER["user (Profil, Kişiler & Anahtarlar)"]
      AXUM --> CHAT["chat (Şifreli Röle & Geçmiş)"]
      WS --> CHAT
      AUTH --> SEC
      AUTH --> DB["SQLx PgPool"]
      USER --> DB
      CHAT --> DB
      SEC --> DB
    end
    Server --> CORE
  end

  DB --> PG[("PostgreSQL (Yalnızca Ciphertext)")]
```

## 2. Servis Modülleri

### 2.1 `sec` (Security Servisi)
Tüm HTTP ve WebSocket trafiğinin güvenlik katmanıdır:
- **Şifre güvenliği:** `argon2` (Argon2id) ile tuzlanmış şifre hash üretimi ve doğrulaması.
- **Token yönetimi:**
  - Kısa ömürlü **JWT Access Token** (`Authorization: Bearer <token>`).
  - Uzun ömürlü **Refresh Token** — veritabanında yalnızca `SHA-256` özeti (`token_hash`) saklanır; yenilemede rotasyon uygulanır, çıkışta iptal edilir (`revoked_at`).
- **Erişim kontrolü:** Korumalı rotalar için `AuthUser` Axum extractor'ı ve `/ws` bağlantısı için JWT handshake doğrulaması.
- **E2EE doğrulama:** İstemciden gelen açık anahtar (public key) format kontrolü, `SHA-256` parmak izi (`fingerprint`) üretimi ve şifreli mesaj zarfı (`ciphertext`, `iv`, `algorithm`) bütünlük doğrulaması.

### 2.2 `auth` (Kimlik Doğrulama Servisi)
Yalnızca hesap oluşturma ve oturum yaşam döngüsünü yönetir:
- Kayıt (`register`), e-posta veya kullanıcı adı ile giriş (`login`), token yenileme (`refresh`) ve oturum kapatma (`logout`).
- Giriş sırasında seçilen başlangıç durumunu (`online | busy | away | offline`) kullanıcı kaydına uygular.

### 2.3 `user` (Kullanıcı, Kişi Listesi & E2EE Anahtar Servisi)
Kullanıcı profili CRUD, kişi arama, arkadaşlık yönetimi ve E2EE açık anahtar dağıtımından sorumludur:
- Oturum sahibinin profilini okuma, güncelleme (ad, kişisel ileti, avatar, durum) ve hesap silme.
- Kullanıcı adı, e-posta veya görünen ada göre kişi arama.
- Arkadaş listesi CRUD: kişi ekleme, favori işaretleme, özel takma ad (`nickname`) atama ve listeden çıkarma.
- Kullanıcının E2EE açık anahtar paketini (`public_key`, `key_version`) ve isteğe bağlı istemci-şifreli özel anahtar yedeğini yönetme.

### 2.4 `chat` (Şifreli Mesajlaşma & WebSocket Servisi)
Canlı bağlantıları, presence yayınlarını ve şifreli mesaj geçmişini yönetir:
- **`ConnectionHub`:** Eşzamanlı bellek içi bağlantı tablosudur (`user_id -> Vec<mpsc::Sender>`). Aynı kullanıcının birden fazla pencere/cihazdan bağlı olmasını destekler.
- **Presence yayını:** Kullanıcı bağlandığında veya son bağlantısı kapandığında ya da durum değiştirdiğinde ilgili kişilerine `presence:update` olayı gönderilir.
- **Şifreli röle:** Gelen `chat:send` zarfı PostgreSQL'e şifreli olarak kaydedilir; alıcının açık soketlerine ve gönderenin diğer açık oturumlarına anlık iletilir.

## 3. Uçtan Uca Şifreleme (E2EE) Çalışma Yapısı

1. **Anahtar üretimi (İstemci — Web Crypto API):**
   - Her kullanıcı ilk giriş/kayıtta cihazında **ECDH (P-256)** anahtar çifti üretir.
   - Açık anahtar (`public_key`) sunucuya gönderilir; özel anahtar (`private_key`) cihazda kalır.
   - İsteğe bağlı çoklu cihaz desteği için özel anahtar, kullanıcının parolasından **PBKDF2-SHA256** ile türetilen anahtarla istemcide şifrelenip (`encrypted_private_key`, `key_salt`, `key_iv`) sunucuda yedeklenebilir. Sunucu parolayı bilmediği için yedeği çözemez.
2. **Mesaj şifreleme ve iletim:**
   - Gönderen, alıcının açık anahtarını `GET /api/users/:id/keys` ile alır.
   - **ECDH + HKDF-SHA256** ile iki kullanıcıya özgü paylaşılan **AES-256-GCM** anahtarı türetilir.
   - Her mesaj için benzersiz 96-bit rastgele `iv` ile şifreleme yapılır ve sunucuya yalnızca `{ ciphertext, iv, algorithm, sender_key_version, receiver_key_version }` gönderilir.
3. **Kimlik doğrulama ve arama:**
   - Kullanıcılar kişi kartındaki `SHA-256` anahtar parmak izini (`fingerprint`) karşılaştırarak aracı saldırı (MITM) kontrolü yapabilir.
   - Sohbet içi arama, istemcide çözülmüş mesajlar üzerinde yerel olarak çalışır.

```mermaid
sequenceDiagram
  participant A as İstemci A
  participant S as apps/server (Zero-Knowledge)
  participant B as İstemci B

  A->>S: GET /api/users/B/keys
  S-->>A: { public_key, fingerprint, key_version }
  Note over A: ECDH(A.priv, B.pub) -> HKDF -> AES-256-GCM(text, iv)
  A->>S: WS chat:send { receiver_id: B, ciphertext, iv, key_versions }
  Note over S: Yalnızca ciphertext + iv PostgreSQL'e yazılır
  S-->>B: WS chat:message { id, sender_id: A, ciphertext, iv, key_versions, created_at }
  Note over B: ECDH(B.priv, A.pub) -> HKDF -> AES-256-GCM decrypt
```

## 4. REST API Sözleşmesi

| Servis | Metot & Yol | Yetki | Açıklama |
| --- | --- | --- | --- |
| `auth` | `POST /api/auth/register` | Açık | Yeni kullanıcı kaydı (+ opsiyonel ilk E2EE açık anahtarı) |
| `auth` | `POST /api/auth/login` | Açık | E-posta veya kullanıcı adı + şifre + başlangıç durumu ile giriş |
| `auth` | `POST /api/auth/refresh` | Refresh | Yeni `access_token` + döndürülmüş `refresh_token` |
| `auth` | `POST /api/auth/logout` | Bearer | Refresh token iptali ve `offline` durumu |
| `user` | `GET /api/users/me` | Bearer | Oturum sahibinin profil bilgileri |
| `user` | `PATCH /api/users/me` | Bearer | Görünen ad, kişisel ileti, avatar, durum güncelleme |
| `user` | `DELETE /api/users/me` | Bearer | Hesabı ve ilişkili kayıtları silme |
| `user` | `GET /api/users/search?q=` | Bearer | Kullanıcı adı, e-posta veya ada göre kişi arama |
| `user` | `GET /api/users/:id` | Bearer | Belirli kullanıcının herkese açık profil kartı |
| `user` | `PUT /api/users/me/keys` | Bearer | E2EE açık anahtar (+ opsiyonel şifreli özel anahtar yedeği) kaydetme |
| `user` | `GET /api/users/me/key-backup` | Bearer | Şifreli özel anahtar yedeğini indirme |
| `user` | `GET /api/users/:id/keys` | Bearer | Hedef kullanıcının açık anahtarını ve parmak izini alma |
| `user` | `GET /api/users/contacts` | Bearer | Arkadaş / kişi listesini getirme |
| `user` | `POST /api/users/contacts` | Bearer | E-posta, kullanıcı adı veya `peer_id` ile arkadaş ekleme |
| `user` | `PATCH /api/users/contacts/:peer_id` | Bearer | Favori durumu veya takma ad güncelleme |
| `user` | `DELETE /api/users/contacts/:peer_id` | Bearer | Kişiyi arkadaş listesinden çıkarma |
| `chat` | `GET /api/chat/messages/:peer_id` | Bearer | Sayfalamalı şifreli mesaj geçmişi (`before_id`, `limit`) |
| `chat` | `DELETE /api/chat/messages/:peer_id` | Bearer | İki kullanıcı arasındaki yerel/sunucu sohbet geçmişini temizleme |

## 5. WebSocket Protokolü (`/ws`)

Bağlantı `Authorization: Bearer <access_token>` başlığı (veya tarayıcı istemcileri için `?token=<access_token>`) ile açılır. Tüm çerçeveler `type` alanlı JSON nesneleridir.

### İstemci → Sunucu Olayları
- `chat:send`: `{ "type": "chat:send", "receiver_id": 2, "ciphertext": "...", "iv": "...", "algorithm": "ECDH-P256-AES256-GCM", "sender_key_version": 1, "receiver_key_version": 1, "style": "normal" }`
- `chat:nudge`: `{ "type": "chat:nudge", "receiver_id": 2 }`
- `chat:typing`: `{ "type": "chat:typing", "receiver_id": 2, "typing": true }`
- `presence:set`: `{ "type": "presence:set", "status": "busy" }`

### Sunucu → İstemci Olayları
- `chat:message`: Kaydedilen şifreli mesaj veya titreşim olayı (`id`, `sender_id`, `receiver_id`, `ciphertext`, `iv`, `nudge`, `style`, `created_at`).
- `chat:typing`: Karşı tarafın yazıyor bilgisi (`sender_id`, `typing`).
- `presence:update`: Kişinin güncellenen çevrimiçi durumu (`user_id`, `status`).
- `error`: Doğrulama veya izin hatası (`code`, `message`).

## 6. PostgreSQL Veri Modeli

```mermaid
erDiagram
  users ||--o{ refresh_tokens : has
  users ||--o| user_key_bundles : owns
  users ||--o{ contacts : owns
  users ||--o{ messages : sends
  users ||--o{ messages : receives

  users {
    bigserial id PK
    text email UK
    text username UK
    text name
    text password_hash
    text mood
    text status
    smallint pic
    timestamptz created_at
    timestamptz updated_at
  }
  user_key_bundles {
    bigserial id PK
    bigint user_id UK_FK
    text public_key
    text fingerprint
    int key_version
    text encrypted_private_key
    text key_salt
    text key_iv
    timestamptz updated_at
  }
  refresh_tokens {
    bigserial id PK
    bigint user_id FK
    text token_hash UK
    timestamptz expires_at
    timestamptz revoked_at
  }
  contacts {
    bigserial id PK
    bigint owner_id FK
    bigint peer_id FK
    boolean favorite
    text nickname
    timestamptz created_at
  }
  messages {
    bigserial id PK
    bigint sender_id FK
    bigint receiver_id FK
    text ciphertext
    text iv
    text algorithm
    int sender_key_version
    int receiver_key_version
    boolean nudge
    text style
    timestamptz created_at
  }
```

## 7. Dizin Yapısı ve Yapılandırma

```text
apps/server/
├── Cargo.toml
├── .env.example
├── docker-compose.yml
├── migrations/
│   └── 0001_init.sql
└── src/
    ├── main.rs
    ├── config.rs
    ├── error.rs
    ├── state.rs
    └── modules/
        ├── mod.rs
        ├── sec/        # password, token, e2ee, extractor
        ├── auth/       # dto, service, routes
        ├── user/       # dto, service, routes
        └── chat/       # dto, hub, service, ws, routes
```

### Ortam Değişkenleri (`.env`)

| Değişken | Örnek Değer | Açıklama |
| --- | --- | --- |
| `DATABASE_URL` | `postgres://pmsg:pmsg@127.0.0.1:5432/pmsg` | PostgreSQL bağlantı adresi |
| `JWT_SECRET` | `...` (en az 32 bayt rastgele anahtar) | Access token imzalama anahtarı |
| `ACCESS_TOKEN_TTL_SECS` | `900` | Access token geçerlilik süresi (15 dk) |
| `REFRESH_TOKEN_TTL_DAYS` | `30` | Refresh token geçerlilik süresi |
| `SERVER_ADDR` | `127.0.0.1:8080` | Dinlenecek host ve port |
| `CORS_ORIGIN` | `http://127.0.0.1:5173` | İzin verilen istemci kaynağı |
