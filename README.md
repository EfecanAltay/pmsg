# Piko Messanger · pmsg

Windows öncelikli, açık kaynak masaüstü sohbet uygulaması. Rust çekirdeği, Tauri 2 pencere yönetimi ve React + TypeScript tabanlı `@pmsg/piko-ui` bileşen kütüphanesinden oluşur. 0.1.0 bir yerel demodur; ağ bağlantısı kurmaz ve gerçek kişilere mesaj göndermez.

![Kişi listesi ve sohbet önizlemesi](docs/preview.png)

## Windows'ta çalıştırma

Hazır x64 paketi kullanıyorsanız ZIP içeriğini bir klasöre çıkarın. `WebView2Loader.dll` dosyasını `pmsg.exe` yanında tutun. Güncel Microsoft Edge WebView2 Runtime yüklü olmalı. `pmsg.exe` dosyasını açın, giriş ekranından oturum açın ve sohbet başlatmak için bir kişi seçin. Ana pencerenin kapatılması tüm oturumu sonlandırır.

Kaynak koddan geliştirmek için Windows x64, Node.js 22+, Rust stable MSVC, Visual Studio Build Tools (C++ ile masaüstü geliştirme ve Windows SDK) ve WebView2 Runtime kullanın. Rust için https://rustup.rs/ adresinden kurulum yapabilirsiniz. İlk derleme bağımlılıkları indirir. Proje kökünde PowerShell açın.

```powershell
npm --prefix ui/app install
npm --prefix ui/app run build
cargo run --locked -p pmsg
```

Arayüz (`ui/app`), React + TypeScript ve `@pmsg/piko-ui` kütüphanesiyle Vite üzerinden `ui/app/dist` klasörüne derlenir ve doğrudan çalıştırılabilir dosyaya gömülür. Arayüz değişikliğinden sonra `npm --prefix ui/app run build` komutunu çalıştırıp uygulamayı yeniden başlatın.

```powershell
npm --prefix ui/app run build
cargo build --release --locked -p pmsg
.\target\release\pmsg.exe
```

## Projedeki katmanlar

| Yol | Sorumluluk |
| --- | --- |
| apps/desktop | Tauri ana işlem, pencere yaşam döngüsü, izinler ve uygulama simgeleri |
| apps/server | Rust (`axum` + `tokio` + `sqlx` + PostgreSQL) 4 servisli modüler monolit sunucu (`sec`, `auth`, `user`, `chat`) ve E2EE şifreli mesaj rölesi |
| crates/pmsg-core | Rust oturumu, veri modelleri, doğrulanmış komutlar ve testler |
| ui/piko-ui | Bağımsız React + TypeScript UI kütüphanesi (`@pmsg/piko-ui`): yalnızca temel UI bileşenleri (`Button`, `Input`, `Checkbox`, `Select`, `Textarea`, `AvatarPicker`, `Icon`, `Avatar`, `PresenceOrb`, `PikoWindow`, `Titlebar`, `Search`, `Overlay`), temel CSS temaları ve SVG varlıkları |
| ui/app | React + TypeScript + Vite uygulama katmanı (`@pmsg/app`): uygulama ekranları (`LoginScreen`, `Roster`, `Conversation`), formlar, Tauri pencere köprüsü ve yerel önizleme adaptörü; Cargo/Tauri doğrudan `ui/app/dist` çıktısını gömer |
| docs/UI.md | Bileşen sözleşmeleri, tema ve kullanım notları |
| docs/SERVER.md | Rust modüler monolit sunucu mimarisi (`sec`, `auth`, `user`, `chat`), E2EE akışı ve API/WS sözleşmeleri |
| tests/ui.cjs | Chromium ile giriş, kişi listesi, sohbet ve pencere boyutu testleri |

## Davranış

- Uygulama, e-posta/kullanıcı adı, şifre, başlangıç durumu ve "Beni hatırla / Şifremi hatırla / Otomatik oturum aç" seçeneklerini içeren giriş ekranıyla açılır. Durum menüsünden oturum kapatılabilir.
- Her kişinin kendi sohbet penceresi vardır. Açık sohbet tekrar seçildiğinde o pencere öne gelir. Profil, durum, ayarlar ve mesajlar Rust oturumunda paylaşılır.
- Kişi arama, sıralama, favoriler, grup açma/kapatma, yerel kişi ekleme, profil ve avatar seçimi çalışır.
- Mesaj alanında Enter gönderir, Shift+Enter satır açar. Tek tek mesajlarda biçim, emoji, titreşim, geçmiş araması ve sohbet bazında temizleme bulunur.
- Oturum verileri uygulama kapanınca sıfırlanır (giriş ekranındaki "Beni hatırla" tercihleri yerel tarayıcı depolamasında saklanır). Taslaklar kendi pencerelerinde tutulur ve pencere kapanınca kaybolur. Sohbet kayıtları geçmişin temizlenmesine veya ana programın kapanmasına kadar bellektedir.
- Görüşme düğmeleri yer tutucudur. Ekler yalnızca yerel önizleme sağlar. Müzik satırı örnek kişisel iletidir. Gerçek sunucu kimlik doğrulaması, kalıcı mesaj kaydı, bildirim altyapısı ve ağ bağlantısı bulunmaz.
- İlk hedef Windows x64'tür. Linux ve macOS için Tauri kabuğunun platform testleri, mobil için ayrı gezinme ve pencere uyarlaması gerekir.

## Arayüz geliştirme

Rust derlemesi olmadan canlı yenileme (HMR) ile geliştirmek için kök dizinde aşağıdaki komutu çalıştırın ve http://127.0.0.1:5173/ adresini açın. Bu mod bağımsız bir TypeScript önizleme adaptörü kullanır; masaüstü sürümünde aynı komutları Rust işler.

```powershell
npm --prefix ui/app run dev
```

## Sunucu geliştirme (`apps/server`)

Sunucu PostgreSQL kullanır. Yerel geliştirme için:

```powershell
Copy-Item apps/server/.env.example apps/server/.env
docker compose -f apps/server/docker-compose.yml up -d
cargo run -p pmsg-server
```

Ayrıntılı mimari, E2EE akışı, REST ve WebSocket sözleşmeleri için [docs/SERVER.md](docs/SERVER.md) dosyasına bakın.

## Kontroller

```powershell
npm --prefix ui/app run typecheck
npm --prefix ui/app run build
cargo fmt --all --check
cargo test --locked -p pmsg-core
cargo clippy --workspace --all-targets --locked -- -D warnings
```

UI testleri için Node.js ile Playwright gerekir. Testler harici bir uygulama sunucusuna ihtiyaç duymadan derlenmiş `ui/app/dist` dosyalarını yükler. Windows pencere API'si testlerde taklit edilir.

```powershell
npm --prefix ui/app run build
npm install --no-save playwright@1.62.1
npx playwright install chromium
node tests/ui.cjs
```

## Katkı ve lisans

Değişikliklerde ilgili davranış testlerini ve UI bileşen belgesini güncelleyin. Kişisel verileri örnek veri olarak eklemeyin. CI dosyası Windows derlemesini ve UI testlerini ayrı çalıştırır. Proje kodu, logo ve avatarlar MIT lisanslıdır. Üçüncü taraf bağımlılıklar kendi lisanslarına tabidir.
