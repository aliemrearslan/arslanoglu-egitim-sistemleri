#!/usr/bin/env python3
"""
ARSLANOĞLU Eğitim Sistemleri — Masaüstü Uygulaması (macOS & Windows)
ARSLANOĞLU YAZILIM & BİLİŞİM SİSTEMLERİ

Kota sınırı olmadan yerel açık kaynak / native Türkçe OCR motoru,
CamScanner tarzı kağıt beyazlatıcı, iki sütunlu A4 soru bankası,
otomatik kalite kontrol ve PDF / Word (.docx) dışa aktarım.
"""

import os
import sys
import time
import webbrowser

ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

import server  # noqa: E402


def launch_desktop():
    use_browser = "--browser" in sys.argv
    httpd, port = server.start_server_background(host="127.0.0.1", port=8765)
    url = f"http://127.0.0.1:{port}/"
    print(f"✅ ARSLANOĞLU Eğitim Sistemleri yerel sunucusu başlatıldı: {url}", flush=True)

    if not use_browser:
        try:
            import webview  # type: ignore

            try:
                webview.settings["ALLOW_DOWNLOADS"] = True
            except Exception:
                pass

            window = webview.create_window(
                title="ARSLANOĞLU Eğitim Sistemleri — ARSLANOĞLU YAZILIM & BİLİŞİM SİSTEMLERİ",
                url=url,
                width=1280,
                height=860,
                min_size=(420, 680),
                text_select=True,
            )
            webview.start(debug=False)
            httpd.shutdown()
            return
        except Exception as e:
            print(f"ℹ️ Yerel pencere açılamadı ({e}); tarayıcıda başlatılıyor...", flush=True)

    webbrowser.open(url)
    print("Tarayıcı açıldı. Kapatmak için Ctrl+C tuşlarına basın.", flush=True)
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        httpd.shutdown()


if __name__ == "__main__":
    launch_desktop()
