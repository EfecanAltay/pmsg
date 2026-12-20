# Piko Messanger · pmsg

Windows öncelikli, açık kaynak masaüstü sohbet uygulaması ve uçtan uca şifreli (E2EE) sohbet sunucusu. Rust çekirdeği, Tauri 2 masaüstü/kurulum uygulamaları, React + TypeScript tabanlı `@pmsg/piko-ui` bileşen kütüphanesi ve Axum + PostgreSQL modüler monolit sunucusundan oluşur.

![Kişi listesi ve sohbet önizlemesi](docs/preview.png)

## Sunucu Kurulum ve Windows Servis Yöneticisi (`pmsg-server-setup`)

`pmsg-server-setup.exe`, `pmsg-server.exe` ikilisini kendi içinde barındıran tek dosyalı yerel Windows kurulum ve yönetim uygulamasıdır.

| Kurulum & Yapılandırma | Servisi & Veritabanını Kaldırma |
| --- | --- |
| ![Piko Sunucu Kurulum Ekranı](docs/setup-install.png) | ![Piko Sunucu Kaldırma Ekranı](docs/setup-uninstall.png) |

- **Kurulum:** Hedef kurulum dizini (`C:\pmsg-server` veya **Gözat…** ile seçilen klasör), PostgreSQL bağlantısı, eksik veritabanı için otomatik `CREATE DATABASE`, SQL migration'ları, `.env` oluşturma ve `PikoMessangerServer` Windows Servisi kurulumu/başlatması tek pencereden yapılır.
- **Yönetim & Canlı Günlük:** Windows servis durumu (`Çalışıyor / Durduruldu / Kurulu Değil`), **Başlat / Durdur / Yenile** kontrolleri ve adım adım canlı **İşlem Günlüğü** sunar.
- **Kaldırma:** `PikoMessangerServer` Windows servisini durdurup kaldırır; isteğe bağlı olarak Piko tablolarını (`DROP TABLE`), tüm veritabanını (`DROP DATABASE`) ve kurulum dizinindeki dosyaları temizler.

## Windows'ta çalıştırma

Hazır x64 paketlerini [GitHub Releases](../../releases) sayfasından indirebilirsiniz:
- **`pmsg-vX.Y.Z-windows-x64.zip`:** Masaüstü istemcisi (`pmsg.exe`). Giriş ekranından **Piko Ağ Hizmeti** ayarlarını yapılandırarak sunucunuza bağlanabilir veya **Demo olarak gir** ile sunucu olmadan yerel önizleme yapabilirsiniz.
- **`pmsg-server-setup-vX.Y.Z-windows-x64.zip`:** Gömülü sunucuyu içeren yerel Windows kurulum ve servis yöneticisi (`pmsg-server-setup.exe`). Windows servisi kurulumu/kaldırması için **Yönetici olarak çalıştır** ile açın.
- **`pmsg-server-vX.Y.Z-windows-x64.zip`:** Yalnızca sunucu ikilisi (`pmsg-server.exe`), `.env.example` ve `docker-compose.yml`.

Kaynak koddan geliştirmek için Windows x64, Node.js 22+, Rust stable MSVC, Visual Studio Build Tools (C++ ile masaüstü geliştirme ve Windows SDK) ve Microsoft Edge WebView2 Runtime kullanın.

```powershell
# 1. Arayüzü derleyin
npm --prefix ui/app install
npm --prefix ui/app run build

# 2. Masaüstü istemcisini çalıştırın
cargo run --locked -p pmsg
```

### Sunucu ve Kurulum Uygulamasını Kaynaktan Çalıştırma

```powershell
# Sunucuyu derleyin (pmsg-server-setup bu ikiliyi içine gömer)
cargo build -p pmsg-server

# Yerel Windows kurulum & servis yöneticisini açın
cargo run -p pmsg-server-setup
```

Doğrudan konsol modunda sunucu çalıştırmak için:

```powershell
Copy-Item apps/server/.env.example apps/server/.env
docker compose -f apps/server/docker-compose.yml up -d
cargo run -p pmsg-server
```

Ayrıntılı sunucu mimarisi, E2EE akışı, REST ve WebSocket sözleşmeleri için [docs/SERVER.md](docs/SERVER.md) dosyasına bakın.

## Projedeki katmanlar

| Yol | Sorumluluk |
| --- | --- |
| apps/desktop | Tauri 2 masaüstü istemcisi (`pmsg.exe`), çoklu Windows sohbet penceresi yönetimi ve uygulama simgeleri |
| apps/server | Rust (`axum` + `tokio` + `sqlx` + PostgreSQL) 5 servisli modüler monolit sunucu (`sec`, `auth`, `user`, `chat`, `notification`), E2EE şifreli mesaj rölesi ve Windows Servisi (`--service`) desteği |
| apps/server-setup | Gömülü `pmsg-server.exe` barındıran yerel Windows kurulum, PostgreSQL migration ve `PikoMessangerServer` servis yöneticisi (`pmsg-server-setup.exe`) |
| crates/pmsg-core | Ortak Rust veri modelleri (`Presence`, `Style`, `Theme`), yerel demo oturumu ve birim testleri |
| ui/piko-ui | Bağımsız React + TypeScript UI kütüphanesi (`@pmsg/piko-ui`): temel bileşenler (`Button`, `Input`, `Checkbox`, `Select`, `Textarea`, `AvatarPicker`, `Spinner`, `Icon`, `Avatar`, `PresenceOrb`, `PikoWindow`, `Overlay`), temalar ve SVG varlıkları |
| ui/app | React + TypeScript + Vite istemci uygulaması (`@pmsg/app`): giriş/kayıt, Piko Ağ Hizmeti ayarları, kişi listesi, arkadaşlık istekleri ekranı, E2EE sohbet ve bildirim soketi (`/ws/notifications`) |
| scripts/ | Sürüm artırma (`bump-version.mjs`) ve yerel Windows release paketleme (`build-release.ps1`) betikleri |
| docs/UI.md | Bileşen sözleşmeleri, tema ve kullanım notları |
| docs/SERVER.md | Rust modüler monolit sunucu mimarisi, E2EE akışı ve API/WS sözleşmeleri |
| tests/ui.cjs | Chromium (Playwright) ile giriş, kişi listesi, sohbet ve pencere boyutu testleri |

## Davranış

- **Giriş & Ağ Ayarları:** Uygulama MSN tarzı giriş ekranıyla açılır. Alt çubuktaki **Piko Ağ Hizmeti** ayarlarından sunucu/WebSocket adresi, zaman aşımı ve E2EE seçenekleri kaydedilip `/health` ile test edilebilir. Sunucu olmadan denemek için **Demo olarak gir** kullanılabilir.
- **Arkadaşlık İstekleri & Bildirimler:** Sunucu modunda kişi ekleme işlemi karşı tarafa onay isteği gönderir; istekler ayrı **Arkadaşlık İstekleri** ekranından onaylanıp reddedilebilir. Onay olmadan mesajlaşma gerçekleşmez. Anlık bildirimler ayrı `/ws/notifications` soketinden gelir.
- **Çoklu Sohbet Penceresi & E2EE:** Her kişinin kendi bağımsız Windows sohbet penceresi vardır. Mesajlar istemcide Web Crypto API (**ECDH P-256 + HKDF-SHA256 + AES-256-GCM**) ile şifrelenir; sunucu düz metin görmez.
- **Mesajlaşma Özellikleri:** Enter gönderir, Shift+Enter satır açar. Biçim, emoji, titreşim, geçmiş araması, favoriler, profil/avatar seçimi ve tema (Okyanus, Lavanta, Nane) desteklenir.

## Arayüz geliştirme

Rust derlemesi olmadan canlı yenileme (HMR) ile geliştirmek için:

```powershell
npm --prefix ui/app run dev
```

Tarayıcıda http://127.0.0.1:5173/ adresini açabilirsiniz.

## Sürümleme, Kontroller ve Release

```powershell
# Sürüm artırma (Cargo.toml, Cargo.lock, tauri.conf.json, package.json, version.ts)
node scripts/bump-version.mjs patch   # veya minor | major | X.Y.Z

# Yerel Windows x64 release paketleme (dist/*.zip)
.\scripts\build-release.ps1

# Kod kontrolleri
npm --prefix ui/app run typecheck
npm --prefix ui/app run build
cargo fmt --all --check
cargo test --workspace --locked
cargo clippy --workspace --all-targets --locked -- -D warnings
```

UI testleri için:

```powershell
npm --prefix ui/app run build
npm install --no-save playwright@1.62.1
npx playwright install chromium
node tests/ui.cjs
```

GitHub Actions iş akışı ([.github/workflows/ci.yml](.github/workflows/ci.yml)) bağımlılık sırasıyla çalışır: `ci-ui` ve `build-pmsg-server` paralel çalışır → `build-pmsg` (`ci-ui` sonrası) → `build-pmsg-server-setup` (`ci-ui` ve `build-pmsg-server` sonrası) → `release` (`main` push, `v*` tag veya manuel tetiklemede sürüm artırıp ayrı ZIP paketlerini yayınlar).

## Katkı ve lisans

Değişikliklerde ilgili davranış testlerini ve belgeleri güncelleyin. Kişisel verileri veya `.env` dosyalarını repoya eklemeyin. Proje kodu, logo ve avatarlar MIT lisanslıdır. Üçüncü taraf bağımlılıklar kendi lisanslarına tabidir.
