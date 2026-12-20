# Piko Messanger · pmsg

Windows öncelikli, açık kaynak masaüstü sohbet uygulaması. Rust çekirdeği, Tauri 2 pencere yönetimi ve Piko UI bileşenlerinden oluşur. 0.1.0 bir yerel demodur. Ağ bağlantısı kurmaz ve gerçek kişilere mesaj göndermez.

![Kişi listesi ve sohbet önizlemesi](docs/preview.png)

## Windows'ta çalıştırma

Hazır x64 paketi kullanıyorsanız ZIP içeriğini bir klasöre çıkarın. WebView2Loader.dll dosyasını pmsg.exe yanında tutun. Güncel Microsoft Edge WebView2 Runtime yüklü olmalı. pmsg.exe dosyasını açın ve sohbet başlatmak için bir kişi seçin. Ana pencerenin kapatılması tüm oturumu sonlandırır.

Kaynak koddan geliştirmek için Windows x64, Rust stable MSVC, Visual Studio Build Tools (C++ ile masaüstü geliştirme ve Windows SDK) ve WebView2 Runtime kullanın. Rust için https://rustup.rs/ adresinden kurulum yapabilirsiniz. İlk derleme bağımlılıkları indirir. Proje kökünde PowerShell açın.

```powershell
npm --prefix ui/app install
npm --prefix ui/app run build
cargo run --locked -p pmsg
```

Arayüz (`ui/app`) React + TypeScript ile Vite üzerinden `ui/app/dist` klasörüne derlenir ve doğrudan çalıştırılabilir dosyaya gömülür. Arayüz değişikliğinden sonra `npm --prefix ui/app run build` komutunu çalıştırıp uygulamayı yeniden başlatın.

```powershell
cargo build --release --locked -p pmsg
.\target\release\pmsg.exe
```

## Projedeki katmanlar

| Yol | Sorumluluk |
| --- | --- |
| apps/desktop | Tauri ana işlem, pencere yaşam döngüsü, izinler ve uygulama simgeleri |
| crates/pmsg-core | Rust oturumu, veri modelleri, doğrulanmış komutlar ve testler |
| ui/piko-ui | Bağımsız React + TypeScript UI kütüphanesi (`@pmsg/piko-ui`), CSS temaları ve özgün SVG çizimleri |
| ui/app | React + TypeScript + Vite uygulama katmanı, formlar, pencere köprüsü ve yerel önizleme adaptörü |
| docs/UI.md | Bileşen sözleşmeleri, tema ve yeni bileşen örneği |
| tests/ui.cjs | Chromium ile kullanıcı akışları ve pencere boyutu testleri |

## Davranış

- Her kişinin kendi sohbet penceresi vardır. Açık sohbet tekrar seçildiğinde o pencere öne gelir. Profil, durum, ayarlar ve mesajlar Rust oturumunda paylaşılır.
- Kişi arama, sıralama, favoriler, grup açma/kapatma, yerel kişi ekleme, profil ve avatar seçimi çalışır.
- Mesaj alanında Enter gönderir, Shift+Enter satır açar. Tek tek mesajlarda biçim, emoji, titreşim, geçmiş araması ve sohbet bazında temizleme bulunur.
- Veriler uygulama kapanınca sıfırlanır. Taslaklar kendi pencerelerinde tutulur ve pencere kapanınca kaybolur. Sohbet kayıtları geçmişin temizlenmesine veya ana programın kapanmasına kadar bellektedir.
- Görüşme düğmeleri yer tutucudur. Ekler yalnızca yerel önizleme sağlar. Müzik satırı örnek kişisel iletidir. Kimlik doğrulama, kalıcı kayıt, bildirim altyapısı ve sunucu bağlantısı bulunmaz.
- İlk hedef Windows x64'tür. Linux ve macOS için Tauri kabuğunun platform testleri, mobil için ayrı gezinme ve pencere uyarlaması gerekir.

## Arayüz geliştirme

Rust derlemesi olmadan iki pencereyi birlikte görmek ve canlı yenileme (HMR) ile geliştirmek için kök dizinde aşağıdaki komutu çalıştırın. http://127.0.0.1:5173/ adresini açın. Bu mod bağımsız bir TS adaptörü kullanır. Masaüstü sürümünde aynı komutları Rust işler.

```powershell
npm --prefix ui/app run dev
```

## Kontroller

```powershell
cargo fmt --all --check
cargo test --locked -p pmsg-core
cargo clippy --workspace --all-targets --locked -- -D warnings
```

UI testleri için Node.js ile Playwright gerekir. Testler harici bir uygulama sunucusuna ihtiyaç duymadan UI dosyalarını yükler. Windows pencere API'si testlerde taklit edilir.

```powershell
npm install --no-save playwright@1.62.1
npx playwright install chromium
node tests/ui.cjs
```

## Katkı ve lisans

Değişikliklerde ilgili davranış testlerini ve UI bileşen belgesini güncelleyin. Kişisel verileri örnek veri olarak eklemeyin. CI dosyası Windows derlemesini ve UI testlerini ayrı çalıştırır. Proje kodu, logo ve avatarlar MIT lisanslıdır. Üçüncü taraf bağımlılıklar kendi lisanslarına tabidir.
