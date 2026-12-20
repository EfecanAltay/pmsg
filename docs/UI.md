# Piko UI

Piko UI, tarayıcının Custom Elements API'sini ve ES modüllerini kullanır. Kütüphane dizini ui/piko-ui altında bağımsızdır. Tek bir sayfada bir kez index.css ve index.js yükleyin. CSS, light DOM kullanır. Ortak button, input, footer ve benzeri temel stillerin sayfa genelinde etkili olduğunu göz önünde bulundurun.

## Örnek kullanım

Aşağıdaki dosyayı ui dizininde bir deneme sayfası olarak çalıştırabilirsiniz.

```html
<link rel="stylesheet" href="./piko-ui/index.css">
<div id="example"></div>
<script type="module">
  import { part } from './piko-ui/index.js';
  const root = document.querySelector('#example');
  const person = { id: 24, name: 'Ada', mood: 'Merhaba', status: 'online', pic: 3 };
  root.append(part('contact', {person, active: false}));
  root.addEventListener('piko', ({ detail: { type, data } }) => {
    if (type === 'open') console.log('Seçilen kişi', data.peer);
  });
</script>
```

## 20 bileşenin girişleri

| Öğe | model değeri veya API |
| --- | --- |
| p-icon | Simge adı. Sabit çizimler base/icon.js içinde |
| p-presence | online, busy, away veya offline |
| p-avatar | pic (0–8) ve isteğe bağlı status |
| p-window | title ve body (DOM düğümü) |
| p-titlebar | Pencere başlığı |
| p-search | query, placeholder, type (olay adı) |
| p-overlay | menu(anchor,items,above), form(title,fields,action,label), notice(text) |
| p-profile | Oturum sahibinin Person nesnesi |
| p-contact | person, active |
| p-group | name, rows, folded, selected |
| p-list | people, query, folded (Set), selected, online, sort |
| p-roster | me, filter (p-list modeli) |
| p-chat-header | Seçili Person |
| p-profile-card | person, self |
| p-rail | person, me |
| p-message | message, person, me, settings |
| p-transcript | messages, person, me, settings, query |
| p-toolbar | Boş nesne |
| p-composer | draft (text ve style), settings |
| p-conversation | person, me, settings, messages, draft, query (null ise arama kapalı) |

## Yeni bileşen ekleme

1. İlgili klasörde bir ES modülü açın. Tekil bir p- etiketi tanımlayın.
2. Modülü piko-ui/index.js içinde içe aktarın. Stili ilgili katmanın CSS dosyasına ekleyin.
3. Gerekiyorsa ui/app/main.js içindeki actions tablosunda olayı karşılayın.
4. Paylaşılan veriyi değiştiren işlemler için Rust Action ve Session::apply, önizleme için bridge.js adaptörünü ve testleri birlikte güncelleyin.

```js
// ui/piko-ui/people/greeting.js
import { define, btn } from '../base/component.js';
define('p-greeting', ({person}) =>
  btn('Sohbet aç', 'chat', 'open', {peer: person.id}, person.name)
);
```

## Veri ve olay sözleşmesi

part('contact', model) kayıtlı p-contact öğesini üretir. Sonraki model ataması o bileşenin alt ağacını yeniler. Metinler DOM metin düğümü olarak eklenir. Kullanıcı içeriğini SVG veya HTML şablonuna yerleştirmeyin. piko olayı detail.type, detail.data, detail.source taşır. Bileşenler doğrudan Tauri'ye erişmez.

Masaüstü kabuğu snapshot, dispatch ve open_chat komutlarını sunar. Her başarılı komut oturum revizyonunu artırır. pmsg-changed olayını alan pencereler daha güncel bir revizyon varsa yeni durumu okur. Aynı veya eski revizyonlar tekrar çizilmez. Yerel demo, komut başına tüm oturumu kopyalar. Daha büyük geçmişler için sayfalama ve değişiklik bazlı bildirim gerekir.

## Tema ve boyut

base/theme.css altındaki --ink, --accent, --line, --pale, --hero ve --shell değişkenleri ortak renklerdir. Ocean, lilac ve mint temaları HTML kökünün data-theme niteliğiyle seçilir. Kişi listesi 345 × 695, sohbet 690 × 640 mantıksal piksel ile başlar. 555 piksel altında sohbet sağ paneli gizlenir. Yeni bir renk teması eklerken Rust Theme enumunu ve uygulamanın seçim listesini de genişletin.
