#!/bin/bash
# ARSLANOĞLU Eğitim Sistemleri — macOS Tek Tık Masaüstü Başlatıcı
# ARSLANOĞLU YAZILIM & BİLİŞİM SİSTEMLERİ

set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$DIR"

echo "============================================================"
echo "  ARSLANOĞLU Eğitim Sistemleri — Masaüstü Sürüm (macOS)"
echo "  ARSLANOĞLU YAZILIM & BİLİŞİM SİSTEMLERİ"
echo "============================================================"

if [ ! -d ".venv" ]; then
  echo "⚙️ İlk kurulum yapılıyor (.venv oluşturuluyor)..."
  python3 -m venv .venv
  .venv/bin/python -m pip install --upgrade pip --quiet
  .venv/bin/pip install --only-binary=:all: pillow numpy opencv-python-headless pywebview
fi

if [ ! -x "native/macos_vision_ocr" ] && command -v swiftc >/dev/null 2>&1; then
  echo "⚙️ Apple Vision yerel Türkçe OCR motoru derleniyor..."
  swiftc -O native/macos_vision_ocr.swift -o native/macos_vision_ocr -framework Vision -framework ImageIO -framework CoreGraphics
fi

echo "🚀 Uygulama başlatılıyor (Sınırsız Yerel Türkçe OCR Aktif)..."
exec .venv/bin/python app_desktop.py "$@"
