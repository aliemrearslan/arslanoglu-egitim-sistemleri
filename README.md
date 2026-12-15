# ARSLANOĞLU Eğitim Sistemleri
**Geliştirici Kuruluş:** ARSLANOĞLU YAZILIM & BİLİŞİM SİSTEMLERİ

Öğrenciler için iki sütunlu soru bankası formatında çalışma kağıdı hazırlayan, ders kitabı PDF'lerinden ve çoklu soru sayfalarından yapay zeka ile soru çıkarabilen, otomatik kalite kontrol ve sayfa dengeleme yapan, arka sayfaya cevap anahtarı ekleyen ve **PDF (.pdf)** ile **Word (.docx)** çıktı üreten mobil web uygulaması (**PWA**).

## Öne Çıkan Özellikler
- **✨ Yapay Zeka ile Soru Üretimi:** Konu, sınıf/sınav seviyesi (İlkokul, Ortaokul, LGS, Lise, TYT/AYT, KPSS, YÖKDİL), 4/5 şık ve zorluk seçimiyle özgün sorular ve cevap anahtarı.
- **📚 Ders Kitabı PDF Kütüphanesi:** Ders kitapları uygulama hafızasına (**IndexedDB**) kaydedilir; kitap içi konu araması veya sayfa aralığı seçimiyle doğrudan kitaptan soru ve cevap anahtarı üretilir.
- **📷 Çoklu Soru Sayfası Toplu Tarama & Yeniden Dizayn:** Tek fotoğraftaki veya test PDF'indeki tüm sorular toplu çıkarılıp **ARSLANOĞLU Eğitim Sistemleri** iki sütunlu taslağında yeniden dizilir.
- **✅ Otomatik Kalite Kontrol & Düzeltme Döngüsü:** Eksik/tekrar eden şık, sayfa/sütun taşması ve yetim sayfa denetimi yapar; hatalı soruları otomatik düzeltir ve sütunları dengeler.
- **🤖 Sıralı Çoklu Yapay Zeka Geçişi:** `1. Google Gemini → 2. Anthropic Claude → 3. OpenRouter Ücretsiz → 4. Groq Ücretsiz → 5. OpenAI → 6. Ücretsiz Bulut AI + Yerel Türkçe OCR`.
- **📕 PDF & 📘 Word (.docx) Çıktısı:** Her sayfanın **sütun ortasında** `ARSLANOĞLU Eğitim Sistemleri` dikey vurgusu, **sayfa altında** `ARSLANOĞLU YAZILIM & BİLİŞİM SİSTEMLERİ` altbilgisi, Word'de bölünemez `<w:cantSplit/>` soru blokları ve arka sayfada **CEVAP ANAHTARI**.

## GitHub Pages Üzerinden Canlı Yayın (Telefon Uygulaması)
1. Bu depo GitHub'a (`main` dalına) gönderildiğinde `.github/workflows/pages.yml` iş akışı uygulamayı otomatik olarak **GitHub Pages** üzerinde yayınlar.
2. GitHub depo ayarlarından **Settings → Pages → Source: GitHub Actions** seçildiğinde uygulamanız şu adreste canlı olur:
   `https://aliemrearslan.github.io/arslanoglu-egitim-sistemleri/`
3. **Telefona Uygulama Olarak Kurma:**
   - **iPhone (Safari):** Paylaş simgesi → **Ana Ekrana Ekle**
   - **Android (Chrome):** Menü (⋮) → **Uygulamayı Yükle / Ana Ekrana Ekle**

## İsteğe Bağlı: Tüm Öğretmenler İçin Ortak Sıfır-Anahtar AI Proxy
GitHub Pages statik barındırma sunduğu için, tüm okul öğretmenlerinin anahtar girmeden ortak Gemini/Claude kullanmasını isterseniz:
- [worker/ai-proxy.js](worker/ai-proxy.js) dosyasını ücretsiz Cloudflare Workers'a yapıştırıp `GEMINI_API_KEY` / `ANTHROPIC_API_KEY` ekleyin ve Worker adresini uygulama ayarlarındaki **Kurumsal AI Proxy** alanına yazın; veya
- Yerel ağda `python3 server.py` ile çalıştırıp `.env` dosyasını kullanın.
