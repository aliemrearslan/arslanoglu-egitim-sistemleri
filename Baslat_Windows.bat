@echo off
chcp 65001 >nul
title ARSLANOGLU Egitim Sistemleri — Masaustu Surum
cd /d "%~dp0"

echo ============================================================
echo   ARSLANOGLU Egitim Sistemleri — Masaustu Surum (Windows)
echo   ARSLANOGLU YAZILIM ^& BILISIM SISTEMLERI
echo ============================================================

if not exist ".venv\Scripts\python.exe" (
    echo [1/2] Ilk kurulum yapiliyor ^(.venv olusturuluyor^)...
    python -m venv .venv
    .venv\Scripts\python.exe -m pip install --upgrade pip --quiet
    .venv\Scripts\pip.exe install pillow numpy opencv-python-headless pywebview
    .venv\Scripts\pip.exe install rapidocr-onnxruntime 2>nul
)

echo [2/2] Uygulama baslatiliyor ^(Sinirsiz Yerel Turkce OCR Aktif^)...
.venv\Scripts\python.exe app_desktop.py %*
pause
