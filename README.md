# Zaman Etüdü — Simülasyon Veri Toplama Aracı

İşletme içi süreçlerin (giriş, kasa, ödeme, sipariş teslim vb.) zaman etüdünü hızlı ve hatasız yapmak için tasarlanmış, Excel görünümünde, **Supabase Realtime** destekli ve **Vercel**'e tek tıkla deploy edilebilen web uygulaması.

## Özellikler

- **Tek Tıkla Anlık Saat Damgalama:** Boş bir hücreye tıkladığınızda (veya mobilde dokunduğunuzda) cihazın anlık yerel saati (`SS:DD:sn`) anında hücreye yazılır.
- **Yanlışlıkla Üstüne Yazma Koruması:** Dolu bir hücreye tek tıklama saati bozmaz; hücreyi seçer. Üstteki `fx` çubuğundan veya hücreye çift tıklayarak saati manuel düzenleyebilir, `Şimdi Yaz` ile güncelleyebilir veya `Hücreyi Sil` / `Satırı Sil` ile temizleyebilirsiniz.
- **Otomatik Satır Genişletme:** Varsayılan 5 satırla başlar; veri girişi ilerledikçe (örn. 2. satıra veri girildiğinde 6. satır) aşağı doğru otomatik genişler.
- **Dinamik Sütun Yönetimi:** Sağdaki `+ Sütun Ekle` ile istediğiniz kadar süreç adımı ekleyebilir, sütun başlıklarını çift tıklayarak yeniden adlandırabilir veya silebilirsiniz.
- **Çoklu Cihaz Canlı Senkronizasyon (Supabase Realtime):** Ekip arkadaşlarınız aynı anda farklı telefon/bilgisayarlardan farklı sütunlara (ör. biri kapı girişine, biri kasaya) veri girdiğinde tüm ekranlarda anında senkronize olur.
- **Excel (`.xlsx`) ve CSV Dışa Aktarma:** Toplanan tüm saat verilerini tek tıkla Excel veya UTF-8 uyumlu CSV dosyası olarak indirebilirsiniz.

---

## 1. Yerelde Çalıştırma

```bash
npm install
npm run dev
```

> `.env` dosyası tanımlı değilse uygulama otomatik olarak **Yerel Mod** (`localStorage`) ile açılır ve hemen test edebilirsiniz.

---

## 2. Supabase Kurulumu (Canlı Senkronizasyon)

1. [Supabase](https://supabase.com) üzerinden ücretsiz bir proje oluşturun.
2. Sol menüden **SQL Editor** ekranını açın, [`supabase/schema.sql`](./supabase/schema.sql) dosyasının tamamını yapıştırıp **Run** butonuna basın.
3. **Project Settings → API** bölümünden **Project URL** ve **anon public** anahtarını kopyalayın.
4. Proje kök dizininde `.env.example` dosyasını `.env` olarak kopyalayıp değerleri yapıştırın:

```env
VITE_SUPABASE_URL=https://PROJE_ID.supabase.co
VITE_SUPABASE_ANON_KEY=SUPA_ANON_KEY
```

5. Geliştirme sunucusunu yeniden başlatın (`npm run dev`). Üst çubukta yeşil **Canlı Senkron** rozeti görünecektir.

---

## 3. Vercel'e Deploy Alma

1. Projeyi GitHub'a yükleyin.
2. [Vercel](https://vercel.com) panelinde **Add New → Project** diyerek reponuzu seçin (Framework Preset otomatik **Vite** olarak algılanır).
3. **Environment Variables** bölümüne şu iki değişkeni ekleyin:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. **Deploy** butonuna tıklayın.
