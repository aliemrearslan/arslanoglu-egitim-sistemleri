#!/usr/bin/env python3
"""
ARSLANOĞLU Eğitim Sistemleri — Masaüstü Paketleyici (macOS .app / Windows .exe)
ARSLANOĞLU YAZILIM & BİLİŞİM SİSTEMLERİ

Kullanım:
    .venv/bin/python -m pip install pyinstaller
    .venv/bin/python build_desktop.py
"""
import os
import platform
import shutil
import subprocess
import sys


def main():
    root = os.path.dirname(os.path.abspath(__file__))
    sep = ";" if platform.system() == "Windows" else ":"

    # Ensure macOS Apple Vision helper binary is compiled before packaging
    if platform.system() == "Darwin":
        swift_src = os.path.join(root, "native", "macos_vision_ocr.swift")
        vision_bin = os.path.join(root, "native", "macos_vision_ocr")
        if os.path.isfile(swift_src) and not os.path.isfile(vision_bin) and shutil.which("swiftc"):
            print("⚙️ Apple Vision Türkçe OCR derleniyor...")
            subprocess.run(
                [
                    "swiftc", "-O", swift_src, "-o", vision_bin,
                    "-framework", "Vision", "-framework", "ImageIO", "-framework", "CoreGraphics",
                ],
                check=True,
            )

    data_items = [
        ("index.html", "."),
        ("manifest.json", "."),
        ("sw.js", "."),
        ("assets", "assets"),
        ("css", "css"),
        ("js", "js"),
        ("vendor", "vendor"),
        ("native", "native"),
    ]

    cmd = [
        sys.executable, "-m", "PyInstaller",
        "--noconfirm",
        "--windowed",
        "--name", "ArslanogluEgitimSistemleri",
    ]
    for src, dst in data_items:
        full_src = os.path.join(root, src)
        if os.path.exists(full_src):
            cmd.extend(["--add-data", f"{full_src}{sep}{dst}"])

    cmd.append(os.path.join(root, "app_desktop.py"))

    print("📦 Paketleme başlatılıyor:", " ".join(cmd))
    subprocess.run(cmd, check=True)
    print("\n✅ Paketleme tamamlandı! Çıktı: dist/ArslanogluEgitimSistemleri")


if __name__ == "__main__":
    main()
