# ARSLANOĞLU Eğitim Sistemleri — Masaüstü & Web Soru Bankası Uygulaması

**Geliştirici Kuruluş:** ARSLANOĞLU YAZILIM & BİLİŞİM SİSTEMLERİ

Öğretmenler için fotoğraftan, ders kitabı PDF'sinden veya konu/seviye belirterek **iki sütunlu A4 soru bankası** ve **öğrenciye konu anlatımlı arka sayfa cevap anahtarı** hazırlayan, otomatik kalite kontrol yapan ve baskıya hazır **PDF (.pdf)** ile düzenlenebilir **Microsoft Word (.docx)** çıktısı veren uygulama.

---

## 🖥️ Masaüstü Sürüm (Mac & Windows) — Sınırsız Yerel OCR

Bulut fotoğraf kota sınırlarına takılmadan, yüksek doğrulukla ve çevrimdışı Türkçe okuma yapar:

- **macOS:** Yerleşik **Apple Vision Neural Engine (`tr-TR`)** (~0.3 sn/sayfa, sıfır model indirme)
- **Windows:** Açık kaynak **RapidOCR (PaddleOCR v4 ONNX)** + yerleşik **Windows WinRT Türkçe OCR**
- **CamScanner Tarzı Kağıt Beyazlatıcı (OpenCV):** Fotoğraflardaki sarı kağıt tonu ve gölgeleri temizleyip `#FFFFFF` baskı beyazına çevirir.
- **Otomatik Şekil / Grafik / Harita Kırpma:** Soru içindeki görselleri otomatik algılayıp temizleyerek soruya ekler.
- **Koordinat Tabanlı 1/2 Sütun Ayrıştırıcı:** Sol-sağ sütunları asla karıştırmaz; soru içi `1-4` / `I-IV` maddelerini, `+10 / -5` puanlama kurallarını ve en alttaki soru kökünü kelimesi kelimesine korur.
- **İsteğe Bağlı Yerel Ollama Desteği:** Bilgisayarınızda [Ollama](https://ollama.com) kuruluysa (`qwen2.5` / `gemma3` vb.), cevap anahtarı ve sıfırdan soru üretimi de %100 çevrimdışı ve sınırsız çalışır.

### macOS'ta Başlatma (Tek Tık)
1. Klasördeki **`Baslat_Mac.command`** dosyasına çift tıklayın (ilk açılışta ortamı otomatik kurar ve yerel uygulamayı pencerede açar).
2. İsterseniz terminalden de çalıştırabilirsiniz:
   ```bash
   ./Baslat_Mac.command
   ```

### Windows'ta Başlatma (Tek Tık)
1. [Python 3.11–3.13](https://www.python.org/downloads/) kurulu olduğundan emin olun (*"Add Python to PATH"* işaretli).
2. Klasördeki **`Baslat_Windows.bat`** dosyasına çift tıklayın.

### Tek Dosya Uygulama Paketleme (.app / .exe)
```bash
.venv/bin/python -m pip install pyinstaller
.venv/bin/python build_desktop.py
```
Çıktı `dist/ArslanogluEgitimSistemleri` klasöründe oluşur.

---

## 🌐 Mobil / Web (PWA) Sürümü
Canlı adres: https://aliemrearslan.github.io/arslanoglu-egitim-sistemleri/

---

**ARSLANOĞLU YAZILIM & BİLİŞİM SİSTEMLERİ** © ARSLANOĞLU Eğitim Sistemleri
