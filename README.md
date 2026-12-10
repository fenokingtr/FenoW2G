# FenoW2G v2.0 — Gerçek Zamanlı Birlikte İzle Platformu

FenoW2G, arkadaşlarınızla milisaniye hassasiyetinde senkronize video izlemenizi sağlayan, **Obsidian & Crimson** sinema arayüzüne sahip tam yığın (Full-Stack TypeScript) bir Watch-Together platformudur.

## Öne Çıkan Özellikler

### Senkronizasyon & Çoklu Medya
- **Sunucu-Otoriteli Saat Motoru**: Periyodik RTT gecikme ölçümü, otomatik drift telafisi, oynatma hızı (`0.5x – 2x`) senkronu ve tarayıcı autoplay engeli için tek tıkla **"Sesi Aç ve Senkronize Ol"** katmanı.
- **YouTube Tam Destek**: Normal videolar, Shorts, canlı yayınlar, oEmbed başlık/kapak önizleme ve **oda içi YouTube arama**.
- **HTML5 & Canlı Akış**: Doğrudan `.mp4`/`.webm` videoları, **HLS (`.m3u8`)** desteği ve yerel `.vtt`/`.srt` altyazı yükleme.
- **Çoklu Platform Embed & Standart Çözümleyici**: Vimeo, Dailymotion, Twitch, Kick ve SSRF korumalı genel web sayfası medya çözümleyici.
- **Yerel Dosya Senkronu & WebRTC Ekran/Sekme Paylaşımı**: Aynı yerel video dosyasını senkronize izleme veya herhangi bir tarayıcı sekmesini sesli olarak odadakilere canlı yayınlama.

### Oda Yönetimi, Playlist & Kalıcılık
- **SQLite Kalıcılığı (Sıfır Harici Kurulum)**: Node 22 yerleşik `node:sqlite` motoruyla odalar, ayarlar, playlist, izleme geçmişi ve son sohbet mesajları sunucu yeniden başlasa bile korunur.
- **Akıllı Playlist**: Sürükle-bırak sıralama, otomatik sonraki videoya geçiş, tek/liste döngü, karıştırma ve izleme geçmişinden tekrar oynatma.
- **Host & Moderatör Yetkileri**: "Herkes / Sadece Host & Modlar" kontrol modu, moderatör atama, sahiplik devri, kullanıcı susturma/çıkarma, host ayrılınca 15 sn yenileme toleranslı otomatik devir.
- **Gizlilik**: Davet linkiyle özel odalar, scrypt ile korunan parola (PIN) desteği ve oda kilitleme.

### Sohbet, Sosyal Etkileşim & WebRTC
- **Zengin Sohbet**: Tıklanabilir video zaman damgaları (`12:40` yazınca o saniyeye atlama), mesaj yanıtlama, emoji seçici, "yazıyor..." göstergesi ve opsiyonel bildirim sesi.
- **Canlı Ekran Tepkileri & Anketler**: Video üzerinde süzülen tepkiler (`🔥😂😱❤️👏🍿`) ve oda içi canlı oylamalar.
- **WebRTC Sesli & Görüntülü Sohbet**: Mikrofon/kamera aç-kapa, **Bas-Konuş (`V`)**, konuşan kişi göstergesi ve kişi bazlı ses ayarı.

### Tasarım, Güvenlik & Üretim Hazırlığı
- **Obsidian & Crimson Tasarım Sistemi**: Obsidian, OLED Siyah ve Aydınlık tema seçenekleri, opsiyonel Sinema Işığı (Ambient Glow), Sinema Modu, açılır/kapanır sağ panel ve kullanıcı bazlı tarayıcı rozetleri.
- **Çift Dil (i18n)**: Türkçe ve İngilizce arayüz desteği.
- **Güvenlik**: Helmet + CSP başlıkları, Zod şema doğrulama, API/Socket rate-limiting ve özel ağ IP'lerini engelleyen SSRF koruması.

---

## Hızlı Başlangıç

**Gereksinim:** Node.js `>= 22.5.0`

```bash
git clone https://github.com/fenokingtr/FenoW2G.git
cd FenoW2G
cp .env.example .env
npm install
```

### Geliştirme Modu (Vite HMR + Backend Watch)
```bash
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend API & Socket.IO: `http://localhost:3000`

### Üretim Derlemesi & Çalıştırma
```bash
npm run build
npm start
```

### Test & Tip Kontrolü
```bash
npm run typecheck
npm test
```

### Docker ile Çalıştırma
```bash
docker compose up -d --build
```

---

## Ortam Değişkenleri (`.env`)

| Değişken | Varsayılan | Açıklama |
| --- | --- | --- |
| `PORT` | `3000` | Sunucu portu |
| `DATABASE_PATH` | `./data/fenow2g.db` | SQLite veritabanı yolu (`:memory:` destekler) |
| `CORS_ORIGIN` | `*` | İzinli origin listesi |
| `YOUTUBE_API_KEY` | *(boş)* | Opsiyonel YouTube Data API v3 anahtarı (boşken genel arama adaptörü çalışır) |
| `WEBRTC_ICE_SERVERS` | Google STUN | Opsiyonel özel STUN/TURN sunucuları JSON dizisi |
| `ROOM_RETENTION_DAYS` | `14` | Uzun süre kullanılmayan eski odaların temizlenme süresi (gün) |

## Lisans
MIT
