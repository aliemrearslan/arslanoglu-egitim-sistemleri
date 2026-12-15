#!/usr/bin/env python3
"""
ARSLANOĞLU Eğitim Sistemleri — Yerel Açık Kaynak & Native OCR + Görüntü Temizleme Motoru
ARSLANOĞLU YAZILIM & BİLİŞİM SİSTEMLERİ

Özellikler:
- Kota sınırı yok, API anahtarı gerektirmez, tamamen çevrimdışı çalışır.
- Çoklu yerel OCR motoru:
  1) macOS: Apple Vision Framework (tr-TR accurate, Neural Engine, ~0.3 sn/sayfa)
  2) Cross-platform (Windows/Mac/Linux): RapidOCR (PaddleOCR PP-OCRv4 ONNX)
  3) Windows: Yerleşik Windows WinRT OCR (tr-TR)
  4) Cross-platform yedek: Tesseract CLI (tur+eng)
- Koordinat (bounding-box) tabanlı 1/2 sütun tespiti, soru sınırlandırma ve şık ayrıştırma.
- CamScanner tarzı gölge/sarı kağıt beyazlatma (OpenCV LAB renk uzayı + Pillow).
- Soru içi şekil, grafik, harita ve tablo bölgelerini otomatik algılayıp temiz kırpma.
"""

import base64
import io
import json
import os
import platform
import re
import shutil
import statistics
import subprocess
import tempfile
import time

try:
    import numpy as np
    import cv2
    HAS_CV2 = True
except Exception:
    np = None
    cv2 = None
    HAS_CV2 = False

try:
    from PIL import Image, ImageEnhance, ImageOps
    HAS_PIL = True
except Exception:
    Image = None
    HAS_PIL = False

try:
    from rapidocr_onnxruntime import RapidOCR
    _RAPID_OCR_INSTANCE = None
    HAS_RAPIDOCR = True
except Exception:
    RapidOCR = None
    _RAPID_OCR_INSTANCE = None
    HAS_RAPIDOCR = False

import sys
ROOT_DIR = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
MACOS_VISION_SWIFT = os.path.join(ROOT_DIR, "native", "macos_vision_ocr.swift")
MACOS_VISION_BIN = os.path.join(ROOT_DIR, "native", "macos_vision_ocr")
WIN_OCR_PS1 = os.path.join(ROOT_DIR, "native", "windows_winrt_ocr.ps1")


def _ensure_macos_vision_bin():
    if platform.system() != "Darwin":
        return None
    if os.path.isfile(MACOS_VISION_BIN) and os.access(MACOS_VISION_BIN, os.X_OK):
        return MACOS_VISION_BIN
    if os.path.isfile(MACOS_VISION_SWIFT) and shutil.which("swiftc"):
        try:
            subprocess.run(
                [
                    "swiftc", "-O", MACOS_VISION_SWIFT, "-o", MACOS_VISION_BIN,
                    "-framework", "Vision", "-framework", "ImageIO", "-framework", "CoreGraphics",
                ],
                check=True,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=45,
            )
            if os.path.isfile(MACOS_VISION_BIN):
                return MACOS_VISION_BIN
        except Exception:
            return None
    return None


def get_ocr_engine_status():
    """Return available local OCR engines and image processing capabilities."""
    engines = []
    if platform.system() == "Darwin":
        bin_path = _ensure_macos_vision_bin()
        if bin_path:
            engines.append({
                "id": "apple-vision-tr",
                "name": "Apple Vision Türkçe OCR (Yerel Neural Engine)",
                "available": True,
                "priority": 1,
            })
    if HAS_RAPIDOCR:
        engines.append({
            "id": "rapidocr-ppocr",
            "name": "RapidOCR / PaddleOCR v4 (Açık Kaynak Yerel)",
            "available": True,
            "priority": 2,
        })
    if platform.system() == "Windows" and os.path.isfile(WIN_OCR_PS1):
        engines.append({
            "id": "windows-winrt-ocr",
            "name": "Windows Yerleşik Türkçe OCR (WinRT)",
            "available": True,
            "priority": 2,
        })
    if shutil.which("tesseract"):
        engines.append({
            "id": "tesseract-tur",
            "name": "Tesseract Türkçe OCR (Açık Kaynak)",
            "available": True,
            "priority": 3,
        })

    return {
        "ok": len(engines) > 0,
        "platform": platform.system(),
        "hasOpenCV": HAS_CV2,
        "hasPillow": HAS_PIL,
        "primaryEngine": engines[0]["name"] if engines else None,
        "primaryEngineId": engines[0]["id"] if engines else None,
        "engines": engines,
    }


def decode_data_url_to_bytes(data_url):
    if not data_url:
        raise ValueError("Görsel verisi boş.")
    m = re.match(r"^data:([^;]+);base64,(.+)$", data_url.strip(), re.S)
    if m:
        mime = m.group(1)
        raw = base64.b64decode(m.group(2))
        return mime, raw
    # Fallback: raw base64
    return "image/jpeg", base64.b64decode(data_url.strip())


def encode_cv2_to_data_url(bgr_img, fmt="png", quality=92):
    if fmt == "jpeg" or fmt == "jpg":
        ok, buf = cv2.imencode(".jpg", bgr_img, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
        mime = "image/jpeg"
    else:
        ok, buf = cv2.imencode(".png", bgr_img)
        mime = "image/png"
    if not ok:
        raise RuntimeError("Görsel kodlanamadı.")
    b64 = base64.b64encode(buf.tobytes()).decode("ascii")
    return f"data:{mime};base64,{b64}"


def load_bgr_from_bytes(img_bytes):
    if HAS_PIL:
        pil_img = Image.open(io.BytesIO(img_bytes))
        pil_img = ImageOps.exif_transpose(pil_img)
        if pil_img.mode in ("RGBA", "LA") or (pil_img.mode == "P" and "transparency" in pil_img.info):
            bg = Image.new("RGB", pil_img.size, (255, 255, 255))
            rgba = pil_img.convert("RGBA")
            bg.paste(rgba, mask=rgba.split()[-1])
            pil_img = bg
        else:
            pil_img = pil_img.convert("RGB")
        if HAS_CV2:
            arr = np.array(pil_img)
            return cv2.cvtColor(arr, cv2.COLOR_RGB2BGR)
        return pil_img
    if HAS_CV2:
        arr = np.frombuffer(img_bytes, dtype=np.uint8)
        img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if img is None:
            raise ValueError("Görsel okunamadı.")
        return img
    raise RuntimeError("Pillow veya OpenCV kurulu değil.")


def whiten_document_bgr(bgr_img, mode="color"):
    """
    CamScanner tarzı belge beyazlatma:
    - mode="color": Gölge ve sarı kağıt tonunu temizleyip arka planı #FFFFFF yapar,
      renkli grafik/harita/şekillerin canlılığını korur.
    - mode="bw": Yüksek kontrastlı temiz siyah-beyaz sınav kağıdı görünümü.
    """
    if not HAS_CV2:
        return bgr_img

    h, w = bgr_img.shape[:2]
    # Estimate smooth paper illumination field
    k = max(31, int(min(h, w) * 0.06) | 1)
    if k > 151:
        k = 151

    if mode == "bw":
        gray = cv2.cvtColor(bgr_img, cv2.COLOR_BGR2GRAY)
        bg = cv2.GaussianBlur(gray, (k, k), 0)
        norm = cv2.divide(gray, np.maximum(bg, 1), scale=255)
        # Gentle contrast curve to snap paper > 228 to pure white and darken ink
        norm = np.clip((norm.astype(np.float32) - 20.0) * (255.0 / 212.0), 0, 255).astype(np.uint8)
        return cv2.cvtColor(norm, cv2.COLOR_GRAY2BGR)

    # Color-preserving LAB whitening
    lab = cv2.cvtColor(bgr_img, cv2.COLOR_BGR2LAB)
    l_ch, a_ch, b_ch = cv2.split(lab)

    # Dilate then blur to capture paper background without text ink bleeding in
    small_scale = 0.25 if max(h, w) > 900 else 0.5
    sw, sh = max(16, int(w * small_scale)), max(16, int(h * small_scale))
    l_small = cv2.resize(l_ch, (sw, sh), interpolation=cv2.INTER_AREA)
    se = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))
    bg_small = cv2.morphologyEx(l_small, cv2.MORPH_CLOSE, se)
    bg_small = cv2.GaussianBlur(bg_small, (21, 21), 0)
    bg_l = cv2.resize(bg_small, (w, h), interpolation=cv2.INTER_LINEAR)

    # Normalize lightness against local background
    l_norm = cv2.divide(l_ch, np.maximum(bg_l, 1), scale=252)
    # Stretch slightly so near-white paper becomes pure 255 while dark text stays crisp
    l_clean = np.clip((l_norm.astype(np.float32) - 14.0) * (255.0 / 228.0), 0, 255).astype(np.uint8)

    # Neutralize warm/yellow cast ONLY on low-chroma paper pixels
    a_f = a_ch.astype(np.float32) - 128.0
    b_f = b_ch.astype(np.float32) - 128.0
    chroma = np.sqrt(a_f * a_f + b_f * b_f)
    paper_mask = (l_clean >= 225) & (chroma < 24.0)

    a_out = a_ch.copy()
    b_out = b_ch.copy()
    l_out = l_clean.copy()
    l_out[paper_mask] = 255
    a_out[paper_mask] = 128
    b_out[paper_mask] = 128

    merged = cv2.merge([l_out, a_out, b_out])
    out_bgr = cv2.cvtColor(merged, cv2.COLOR_LAB2BGR)
    # Mild unsharp mask for crisp letters & lines
    blur = cv2.GaussianBlur(out_bgr, (0, 0), 1.0)
    sharp = cv2.addWeighted(out_bgr, 1.18, blur, -0.18, 0)
    return sharp


def whiten_data_url(data_url, mode="color"):
    _, raw = decode_data_url_to_bytes(data_url)
    bgr = load_bgr_from_bytes(raw)
    if not HAS_CV2:
        return data_url
    cleaned = whiten_document_bgr(bgr, mode=mode)
    return encode_cv2_to_data_url(cleaned, fmt="png")


# ---------------------------------------------------------------------------
# Raw OCR Runners (macOS Vision, RapidOCR, Windows WinRT, Tesseract)
# ---------------------------------------------------------------------------

def _run_macos_vision(img_path):
    bin_path = _ensure_macos_vision_bin()
    if not bin_path:
        raise RuntimeError("macOS Apple Vision ikilisi hazır değil.")
    proc = subprocess.run(
        [bin_path, img_path],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        timeout=60,
        text=True,
        encoding="utf-8",
    )
    if proc.returncode != 0:
        raise RuntimeError(f"Apple Vision hatası: {(proc.stderr or proc.stdout)[:300]}")
    data = json.loads(proc.stdout)
    if not data.get("ok"):
        raise RuntimeError(data.get("error") or "Apple Vision okuma hatası")
    return data


def _run_rapidocr(img_path):
    global _RAPID_OCR_INSTANCE
    if not HAS_RAPIDOCR:
        raise RuntimeError("rapidocr-onnxruntime kurulu değil.")
    if _RAPID_OCR_INSTANCE is None:
        _RAPID_OCR_INSTANCE = RapidOCR()
    img = cv2.imread(img_path)
    h, w = img.shape[:2]
    result, _ = _RAPID_OCR_INSTANCE(img)
    lines = []
    for item in (result or []):
        poly, text, conf = item[0], str(item[1]).strip(), float(item[2])
        if not text:
            continue
        xs = [p[0] for p in poly]
        ys = [p[1] for p in poly]
        lines.append({
            "text": text,
            "confidence": round(conf, 3),
            "bbox": [round(min(xs), 1), round(min(ys), 1), round(max(xs), 1), round(max(ys), 1)],
        })
    return {"ok": True, "engine": "rapidocr-ppocr", "width": w, "height": h, "lines": lines}


def _run_windows_winrt(img_path):
    if platform.system() != "Windows" or not os.path.isfile(WIN_OCR_PS1):
        raise RuntimeError("Windows WinRT OCR kullanılamıyor.")
    proc = subprocess.run(
        ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", WIN_OCR_PS1, "-ImagePath", img_path],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        timeout=60,
        text=True,
        encoding="utf-8",
    )
    if proc.returncode != 0:
        raise RuntimeError(f"Windows OCR hatası: {(proc.stderr or proc.stdout)[:300]}")
    data = json.loads(proc.stdout.strip().splitlines()[-1])
    if not data.get("ok"):
        raise RuntimeError(data.get("error") or "Windows OCR okuma hatası")
    return data


def _run_tesseract_tsv(img_path):
    if not shutil.which("tesseract"):
        raise RuntimeError("Tesseract kurulu değil.")
    h, w = 0, 0
    if HAS_CV2:
        im = cv2.imread(img_path)
        if im is not None:
            h, w = im.shape[:2]
    proc = subprocess.run(
        ["tesseract", img_path, "stdout", "--oem", "1", "--psm", "3", "-l", "tur+eng", "tsv"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        timeout=60,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if proc.returncode != 0:
        raise RuntimeError(f"Tesseract hatası: {proc.stderr[:300]}")
    grouped = {}
    for row in proc.stdout.splitlines()[1:]:
        cols = row.split("\t")
        if len(cols) < 12:
            continue
        txt = cols[11].strip()
        if not txt:
            continue
        key = (cols[2], cols[3], cols[4])  # block, par, line
        x, y, bw, bh = float(cols[6]), float(cols[7]), float(cols[8]), float(cols[9])
        conf = max(0.0, float(cols[10]) / 100.0) if cols[10] not in ("", "-1") else 0.7
        if key not in grouped:
            grouped[key] = {"words": [], "x0": x, "y0": y, "x1": x + bw, "y1": y + bh, "confs": []}
        g = grouped[key]
        g["words"].append(txt)
        g["x0"] = min(g["x0"], x)
        g["y0"] = min(g["y0"], y)
        g["x1"] = max(g["x1"], x + bw)
        g["y1"] = max(g["y1"], y + bh)
        g["confs"].append(conf)
    lines = []
    for g in grouped.values():
        lines.append({
            "text": " ".join(g["words"]),
            "confidence": round(sum(g["confs"]) / len(g["confs"]), 3),
            "bbox": [round(g["x0"], 1), round(g["y0"], 1), round(g["x1"], 1), round(g["y1"], 1)],
        })
    return {"ok": True, "engine": "tesseract-tur", "width": w, "height": h, "lines": lines}


def run_raw_ocr_on_path(img_path):
    errors = []
    runners = []
    if platform.system() == "Darwin":
        runners.append(("Apple Vision", _run_macos_vision))
    if HAS_RAPIDOCR:
        runners.append(("RapidOCR", _run_rapidocr))
    if platform.system() == "Windows":
        runners.append(("Windows WinRT OCR", _run_windows_winrt))
    if shutil.which("tesseract"):
        runners.append(("Tesseract", _run_tesseract_tsv))

    if not runners:
        raise RuntimeError(
            "Yerel OCR motoru bulunamadı. Windows için rapidocr-onnxruntime veya Tesseract kurun; macOS için Apple Vision otomatik kullanılır."
        )

    for label, fn in runners:
        try:
            res = fn(img_path)
            if res.get("ok"):
                return res
        except Exception as e:
            errors.append(f"{label}: {e}")

    raise RuntimeError("Yerel OCR başarısız: " + " | ".join(errors))


# ---------------------------------------------------------------------------
# Coordinate-Aware Turkish Exam Question Parser
# ---------------------------------------------------------------------------

HEADER_FOOTER_PATTERNS = [
    re.compile(r"^\s*ARSLANO[ĞG]LU\s+(E[ĞG][İI]T[İI]M|YAZILIM)", re.I),
    re.compile(r"^\s*Sayfa\s+\d+\s*/\s*\d+\s*$", re.I),
    re.compile(r"^\s*Ad[ıi]\s+Soyad[ıi]\s*:?\s*$", re.I),
    re.compile(r"^\s*S[ıi]n[ıi]f\s*/\s*No\s*:?\s*$", re.I),
    re.compile(r"^\s*D\s*/\s*Y\s*:?\s*$", re.I),
    re.compile(r"^\s*Tarih\s*:\s*[\d\.\-/]+\s*$", re.I),
    re.compile(r"^\s*Soru\s+Say[ıi]s[ıi]\s*:\s*\d+\s*$", re.I),
    re.compile(r"^\s*Kazan[ıi]m\s+De[ğg]erlendirme\s+[ÇC]al[ıi][şs]ma", re.I),
    re.compile(r"^\s*(TEST|DENEME|[ÜU]N[İI]TE|B[ÖO]L[ÜU]M)\s*[-–:]?\s*\d*\s*$", re.I),
    re.compile(r"^\s*\d+\s*\.?\s*S[ıi]n[ıi]f\s*[•\-|].*$", re.I),
    re.compile(r"^[A-ZÇĞİÖŞÜa-zçğıöşü\s]+•\s*\d+\.?\s*S[ıi]n[ıi]f", re.I),
]

OPTION_START_RE = re.compile(r"^\s*([A-E])\s*[\)\.]\s*(.*)$")
OPTION_PAREN_RE = re.compile(r"^\s*\(([A-E])\)\s+(.+)$")
INLINE_OPT_SPLIT_RE = re.compile(r"(?:^|\s{2,}|\s(?=[B-E]\s*[\)\.]\s))([A-E])\s*[\)\.]\s*")
QNUM_PREFIX_RE = re.compile(r"^\s*(\d{1,2})\s*[\.\)]\s+(.+)$")
STANDALONE_QNUM_RE = re.compile(r"^\s*(\d{1,2})\s*[\.\)]?\s*$")
PREMISE_PREFIX_RE = re.compile(r"^\s*(?:[1-9]\.|[IVX]{1,4}\.|[•●▪■►★\-–—])\s+")


def _is_page_chrome(line, img_w, img_h):
    txt = line["text"].strip()
    x0, y0, x1, y1 = line["bbox"]
    cx = (x0 + x1) / 2.0
    bw = x1 - x0

    # Vertical watermark strip down the exact center gutter
    if img_w > 0 and (0.44 * img_w < cx < 0.56 * img_w) and bw < 0.055 * img_w and (y1 - y0) > 2.2 * bw:
        return True

    # Running footer or header chrome
    for pat in HEADER_FOOTER_PATTERNS:
        if pat.search(txt):
            if y0 < 0.16 * img_h or y1 > 0.88 * img_h:
                return True

    # Standalone page number in very top/bottom margin
    if (y1 < 0.055 * img_h or y0 > 0.94 * img_h) and re.match(r"^\s*-?\s*\d{1,3}\s*-?\s*$", txt):
        return True

    return False


def _detect_two_columns(lines, img_w, img_h):
    """Detect whether the page has a 2-column layout and return the optimal X split."""
    if not lines or img_w <= 0:
        return False, None

    # Ignore very top header / very bottom footer when measuring body columns
    body = [ln for ln in lines if 0.12 * img_h <= ln["bbox"][1] <= 0.92 * img_h]
    if len(body) < 8:
        body = lines

    best_x = img_w * 0.5
    best_cross = 10**9
    for pct in range(42, 59):
        sx = img_w * (pct / 100.0)
        # Count lines that meaningfully cross sx (at least 18px on both sides)
        cross = sum(1 for ln in body if ln["bbox"][0] < sx - 18 and ln["bbox"][2] > sx + 18)
        if cross < best_cross or (cross == best_cross and abs(pct - 50) < abs((best_x / img_w) * 100 - 50)):
            best_cross = cross
            best_x = sx

    left_lines = [ln for ln in body if (ln["bbox"][0] + ln["bbox"][2]) / 2.0 < best_x]
    right_lines = [ln for ln in body if (ln["bbox"][0] + ln["bbox"][2]) / 2.0 >= best_x]

    cross_ratio = best_cross / max(1, len(body))
    if cross_ratio > 0.12:
        return False, None
    if len(left_lines) < 4 or len(right_lines) < 4:
        return False, None

    # Ensure both sides actually span meaningful vertical height (not just a 2x2 option row!)
    left_y_span = max(ln["bbox"][3] for ln in left_lines) - min(ln["bbox"][1] for ln in left_lines)
    right_y_span = max(ln["bbox"][3] for ln in right_lines) - min(ln["bbox"][1] for ln in right_lines)
    if left_y_span < 0.25 * img_h or right_y_span < 0.25 * img_h:
        return False, None

    # Ensure right side isn't ONLY options B) and D) of a 1-column 2x2 option grid!
    right_non_opt = [ln for ln in right_lines if not OPTION_START_RE.match(ln["text"])]
    if len(right_non_opt) < 2:
        return False, None

    return True, best_x


def _split_inline_options(text):
    """
    If a single OCR line contains multiple options like 'A) 10   B) 20   C) 30   D) 40',
    split them into [('A', '10'), ('B', '20'), ...]. Otherwise return None.
    """
    m0 = OPTION_START_RE.match(text)
    if not m0:
        return None
    # Look for subsequent B) / C) / D) / E) inside the same line
    matches = list(re.finditer(r"(?:^|\s)([A-E])\s*[\)\.]\s+", text))
    if len(matches) < 2:
        return [(m0.group(1), m0.group(2).strip())]
    # Verify letters are strictly increasing (A < B < C...) so we don't split random initials
    letters = [m.group(1) for m in matches]
    valid = [matches[0]]
    for m in matches[1:]:
        if ord(m.group(1)) > ord(valid[-1].group(1)):
            valid.append(m)
    if len(valid) < 2:
        return [(m0.group(1), m0.group(2).strip())]
    out = []
    for idx, m in enumerate(valid):
        start = m.end()
        end = valid[idx + 1].start() if idx + 1 < len(valid) else len(text)
        out.append((m.group(1), text[start:end].strip()))
    return out


def _group_column_into_visual_rows(col_lines, med_h):
    """Sort column lines top-to-bottom, grouping fragments on the exact same baseline."""
    if not col_lines:
        return []
    ordered = sorted(col_lines, key=lambda ln: ((ln["bbox"][1] + ln["bbox"][3]) / 2.0, ln["bbox"][0]))
    rows = []
    for ln in ordered:
        cy = (ln["bbox"][1] + ln["bbox"][3]) / 2.0
        placed = False
        if rows:
            prev_row = rows[-1]
            prev_cy = sum((x["bbox"][1] + x["bbox"][3]) / 2.0 for x in prev_row) / len(prev_row)
            if abs(cy - prev_cy) <= max(6.0, 0.48 * med_h):
                prev_row.append(ln)
                placed = True
        if not placed:
            rows.append([ln])

    # Expand each visual row into normalized atomic line items
    normalized = []
    for row in rows:
        row.sort(key=lambda x: x["bbox"][0])
        if len(row) == 1:
            normalized.append(row[0])
            continue

        # Case 1: Multiple option items side-by-side (e.g. A) 15   B) 25)
        opt_count = sum(1 for item in row if OPTION_START_RE.match(item["text"]) or OPTION_PAREN_RE.match(item["text"]))
        if opt_count >= 2 or (opt_count == 1 and len(row) == 2 and OPTION_START_RE.match(row[1]["text"])):
            for item in row:
                normalized.append(item)
            continue

        # Case 2: Standalone question number badge on left + first stem line right next to it
        if len(row) >= 2 and STANDALONE_QNUM_RE.match(row[0]["text"]):
            qnum = STANDALONE_QNUM_RE.match(row[0]["text"]).group(1)
            rest_text = " ".join(x["text"].strip() for x in row[1:])
            x0 = min(x["bbox"][0] for x in row)
            y0 = min(x["bbox"][1] for x in row)
            x1 = max(x["bbox"][2] for x in row)
            y1 = max(x["bbox"][3] for x in row)
            normalized.append({
                "text": f"{qnum}. {rest_text}",
                "confidence": min(x.get("confidence", 0.9) for x in row),
                "bbox": [x0, y0, x1, y1],
                "_has_qnum_badge": True,
                "_qnum": int(qnum),
            })
            continue

        # Case 3: Normal same-line text fragments → merge left-to-right
        merged_text = " ".join(x["text"].strip() for x in row if x["text"].strip())
        normalized.append({
            "text": merged_text,
            "confidence": sum(x.get("confidence", 0.9) for x in row) / len(row),
            "bbox": [
                min(x["bbox"][0] for x in row),
                min(x["bbox"][1] for x in row),
                max(x["bbox"][2] for x in row),
                max(x["bbox"][3] for x in row),
            ],
        })

    return normalized


def _match_option(text):
    """Return list of (letter, body) if line is an option line, else None."""
    m = OPTION_START_RE.match(text)
    if m:
        return _split_inline_options(text)
    m2 = OPTION_PAREN_RE.match(text)
    if m2:
        return [(m2.group(1), m2.group(2).strip())]
    return None


def _polish_turkish_ocr(text):
    """Minimal, deterministic OCR artifact cleanup without ever altering real words."""
    if not text:
        return ""
    s = text.replace("\u00a0", " ")
    # Fix Roman numeral 'I.' misread as lowercase 'l.' before Turkish question nouns
    s = re.sub(r"(?<=^)\s*l\.\s+(cümle|öncül|madde|yargı|ifade|numara)", r"I. \1", s, flags=re.I)
    s = re.sub(r"([A-E]\)\s*)l\.\s+(cümle|öncül|madde|yargı|ifade|numara)", r"\1I. \2", s, flags=re.I)
    s = re.sub(r"(\s)l\.\s+(ve\s+II\b|cümle|öncül)", r"\1I. \2", s, flags=re.I)
    # Fix stray spaces before punctuation
    s = re.sub(r"\s+([,;:!?])", r"\1", s)
    s = re.sub(r"[ \t]{2,}", " ", s)
    return s.strip()


def _assemble_stem_lines(stem_items, med_h):
    """Join wrapped lines while preserving intentional paragraph/item/question breaks."""
    if not stem_items:
        return ""
    paragraphs = []
    cur_buf = []
    prev_item = None

    for idx, item in enumerate(stem_items):
        txt = item["text"].strip()
        if not txt:
            continue
        # Strip leading question index ONLY on the very first line of the question,
        # and NOT if it's clearly the first of an inner '1. ... 2. ...' list without intro!
        if idx == 0:
            m_q = QNUM_PREFIX_RE.match(txt)
            if m_q:
                # Keep "1. ..." if the second line starts with "2. " (rare case where intro was above crop)
                next_txt = stem_items[1]["text"].strip() if len(stem_items) > 1 else ""
                if not (m_q.group(1) == "1" and re.match(r"^2\.\s+", next_txt)):
                    txt = m_q.group(2).strip()
            elif STANDALONE_QNUM_RE.match(txt):
                continue

        starts_new_block = False
        if prev_item is not None:
            gap_y = item["bbox"][1] - prev_item["bbox"][3]
            if PREMISE_PREFIX_RE.match(txt):
                starts_new_block = True
            elif gap_y > max(9.0, 0.72 * med_h):
                starts_new_block = True
            elif prev_item["text"].rstrip().endswith(":"):
                starts_new_block = True

        if starts_new_block and cur_buf:
            paragraphs.append(_join_wrapped_lines(cur_buf))
            cur_buf = [txt]
        else:
            cur_buf.append(txt)
        prev_item = item

    if cur_buf:
        paragraphs.append(_join_wrapped_lines(cur_buf))

    return "\n".join(p for p in paragraphs if p)


def _join_wrapped_lines(lines):
    out = ""
    for line in lines:
        line = line.strip()
        if not line:
            continue
        if not out:
            out = line
        elif out.endswith("-") and not out.endswith(" -") and len(out) > 2 and out[-2].isalpha():
            # Dehyphenate word split across line break (keep 'neden-sonuç' intact if space follows)
            out = out[:-1] + line
        else:
            out = out + " " + line
    return _polish_turkish_ocr(out)


def _parse_column_questions(col_rows, med_h, option_count=4, single_crop=False):
    questions = []
    cur = None

    def new_question():
        return {
            "stem_items": [],
            "options": {},
            "opt_items": {},
            "last_opt": None,
            "last_opt_x0": None,
            "last_line_y1": None,
            "all_bboxes": [],
        }

    def flush_cur():
        nonlocal cur
        if cur is None:
            return
        stem = _assemble_stem_lines(cur["stem_items"], med_h)
        # Skip empty or stray tiny noise blocks
        if len(stem) >= 6 or len(cur["options"]) >= 2:
            questions.append(cur)
        cur = None

    for item in col_rows:
        txt = item["text"].strip()
        if not txt:
            continue

        # Standalone tiny number line (like "7") right before a question starts
        if STANDALONE_QNUM_RE.match(txt) and not single_crop:
            if cur is not None and len(cur["options"]) >= 3:
                flush_cur()
            if cur is None:
                cur = new_question()
            cur["all_bboxes"].append(item["bbox"])
            continue

        opt_matches = _match_option(txt)

        if opt_matches:
            first_letter = opt_matches[0][0]
            if cur is None:
                cur = new_question()
            elif not single_crop and first_letter == "A" and len(cur["options"]) >= 3:
                # New question starting directly with A)
                flush_cur()
                cur = new_question()

            for letter, body in opt_matches:
                if letter in cur["options"] and cur["options"][letter]:
                    cur["options"][letter] = (cur["options"][letter] + " " + body).strip()
                else:
                    cur["options"][letter] = body
                cur["opt_items"].setdefault(letter, []).append(item)
                cur["last_opt"] = letter
                cur["last_opt_x0"] = item["bbox"][0]
                cur["last_line_y1"] = item["bbox"][3]
                cur["all_bboxes"].append(item["bbox"])
            continue

        # Non-option line!
        if cur is None:
            cur = new_question()
            cur["stem_items"].append(item)
            cur["last_line_y1"] = item["bbox"][3]
            cur["all_bboxes"].append(item["bbox"])
            continue

        # If we haven't seen ANY options yet → ALWAYS part of current question's stem/premises!
        if not cur["options"]:
            cur["stem_items"].append(item)
            cur["last_line_y1"] = item["bbox"][3]
            cur["all_bboxes"].append(item["bbox"])
            continue

        # We HAVE seen options in `cur`. Is this non-option line:
        # (a) A wrapped continuation of `cur["last_opt"]`? OR
        # (b) The start of the NEXT question?
        last_opt = cur["last_opt"]
        last_opt_text = cur["options"].get(last_opt, "")
        has_complete_opts = (
            (len(cur["options"]) >= 4 and "D" in cur["options"])
            or ("E" in cur["options"] and len(cur["options"]) >= 4)
        )
        gap_y = (item["bbox"][1] - cur["last_line_y1"]) if cur["last_line_y1"] is not None else 0.0
        indented_under_opt = (
            cur["last_opt_x0"] is not None
            and (item["bbox"][0] >= cur["last_opt_x0"] + max(8.0, 0.4 * med_h))
        )
        starts_lowercase = bool(re.match(r"^[a-zçğıöşü]", txt))
        looks_like_new_qnum = bool(QNUM_PREFIX_RE.match(txt) or item.get("_has_qnum_badge"))
        looks_like_premise = bool(PREMISE_PREFIX_RE.match(txt))
        prev_opt_ended = bool(re.search(r"[\.\?!]\s*$", last_opt_text))

        is_continuation = False
        if single_crop:
            is_continuation = True
        elif not has_complete_opts:
            # Between A)/B)/C) and D), a wrapped line almost always belongs to the current option
            is_continuation = not looks_like_new_qnum
        else:
            # After D) or E), require positive evidence that it's a wrapped line of the last option
            if looks_like_new_qnum or looks_like_premise:
                is_continuation = False
            elif gap_y > max(12.0, 0.95 * med_h):
                is_continuation = False
            elif indented_under_opt and (starts_lowercase or not prev_opt_ended):
                is_continuation = True
            elif starts_lowercase and gap_y <= max(10.0, 0.85 * med_h):
                is_continuation = True
            elif not prev_opt_ended and gap_y <= max(8.0, 0.7 * med_h) and len(txt) < 42:
                is_continuation = True
            else:
                is_continuation = False

        if is_continuation and last_opt:
            cur["options"][last_opt] = _join_wrapped_lines([cur["options"][last_opt], txt])
            cur["opt_items"].setdefault(last_opt, []).append(item)
            cur["last_line_y1"] = item["bbox"][3]
            cur["all_bboxes"].append(item["bbox"])
        else:
            flush_cur()
            cur = new_question()
            cur["stem_items"].append(item)
            cur["last_line_y1"] = item["bbox"][3]
            cur["all_bboxes"].append(item["bbox"])

    flush_cur()
    return questions


# ---------------------------------------------------------------------------
# Automatic Embedded Figure / Diagram / Graph / Table Extraction
# ---------------------------------------------------------------------------

def _detect_and_crop_figure(whitened_bgr, q_bbox, text_bboxes, stem_bottom_y):
    """
    Detect non-text graphics (diagrams, illustrations, charts, bordered tables)
    inside a question's bounding region and crop them cleanly from the whitened image.
    Returns PNG data URL or None.
    """
    if not HAS_CV2 or whitened_bgr is None or q_bbox is None:
        return None

    img_h, img_w = whitened_bgr.shape[:2]
    qx0, qy0, qx1, qy1 = [int(round(v)) for v in q_bbox]
    # Expand slightly around the question region to catch figures sitting directly above stem text
    pad_x = 14
    pad_y = 14
    rx0 = max(0, qx0 - pad_x)
    ry0 = max(0, qy0 - pad_y)
    rx1 = min(img_w, qx1 + pad_x)
    ry1 = min(img_h, int(round(stem_bottom_y)) + 8 if stem_bottom_y else qy1 + pad_y)

    rw, rh = rx1 - rx0, ry1 - ry0
    if rw < 80 or rh < 65:
        return None

    roi = whitened_bgr[ry0:ry1, rx0:rx1]
    gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
    hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)

    # Ink / color foreground mask
    fg = ((gray < 218) | (hsv[:, :, 1] > 38)).astype(np.uint8) * 255

    # Erase regular OCR prose lines (keep small single-word labels that might be inside diagrams!)
    for tb in text_bboxes:
        tx0, ty0, tx1, ty1 = tb["bbox"]
        txt = tb.get("text", "").strip()
        # Only mask out regular multi-word / sentence lines, NOT 1-3 char diagram vertex labels (A, B, 40°, x)
        if len(txt) < 5 and not OPTION_START_RE.match(txt):
            continue
        lx0 = max(0, int(tx0 - rx0) - 3)
        ly0 = max(0, int(ty0 - ry0) - 3)
        lx1 = min(rw, int(tx1 - rx0) + 3)
        ly1 = min(rh, int(ty1 - ry0) + 3)
        if lx1 > lx0 and ly1 > ly0:
            fg[ly0:ly1, lx0:lx1] = 0

    # Clean tiny dust pixels, then dilate to merge diagram strokes/shapes/borders
    fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    kernel_close = cv2.getStructuringElement(cv2.MORPH_RECT, (19, 15))
    merged = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, kernel_close)

    num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(merged, connectivity=8)
    best_box = None
    best_score = 0.0

    for idx in range(1, num_labels):
        bx = int(stats[idx, cv2.CC_STAT_LEFT])
        by = int(stats[idx, cv2.CC_STAT_TOP])
        bw = int(stats[idx, cv2.CC_STAT_WIDTH])
        bh = int(stats[idx, cv2.CC_STAT_HEIGHT])
        area = bw * bh

        # Filter out small noise, circular question number badges, and thin separator rules
        if bw < max(72, int(rw * 0.18)) or bh < 56:
            continue
        aspect = bw / max(1.0, float(bh))
        if aspect > 8.5 or aspect < 0.15:
            continue
        # Ignore small top-left question number badges
        if bx < 45 and by < 45 and bw < 65 and bh < 65:
            continue

        # Check actual ink density in un-dilated foreground mask
        ink_pixels = int(np.count_nonzero(fg[by:by + bh, bx:bx + bw]))
        density = ink_pixels / max(1.0, float(area))
        if density < 0.025 or density > 0.96:
            continue

        # Reject hollow decorative frames around pure prose (only outer border pixels have ink)
        margin_x = min(10, max(4, bw // 12))
        margin_y = min(10, max(4, bh // 12))
        interior = fg[by + margin_y:by + bh - margin_y, bx + margin_x:bx + bw - margin_x]
        if interior.size > 0:
            interior_density = int(np.count_nonzero(interior)) / float(interior.size)
            if interior_density < 0.022:
                continue

        # Ignore pure rectangular frames whose content is mostly erased OCR prose lines
        covered_by_prose = 0.0
        for tb in text_bboxes:
            if len(tb.get("text", "").strip()) < 5:
                continue
            tx0, ty0, tx1, ty1 = tb["bbox"]
            ix0 = max(bx, tx0 - rx0)
            iy0 = max(by, ty0 - ry0)
            ix1 = min(bx + bw, tx1 - rx0)
            iy1 = min(by + bh, ty1 - ry0)
            if ix1 > ix0 and iy1 > iy0:
                covered_by_prose += (ix1 - ix0) * (iy1 - iy0)
        prose_ratio = covered_by_prose / max(1.0, float(area))
        # If > 48% of the region is erased prose text (just a decorative text border box), skip!
        if prose_ratio > 0.48:
            continue

        score = area * (1.0 - prose_ratio) * min(1.0, density * 8.0)
        if score > best_score:
            best_score = score
            best_box = (bx, by, bx + bw, by + bh)

    if not best_box:
        return None

    fx0, fy0, fx1, fy1 = best_box
    pad = 8
    cx0 = max(0, rx0 + fx0 - pad)
    cy0 = max(0, ry0 + fy0 - pad)
    cx1 = min(img_w, rx0 + fx1 + pad)
    cy1 = min(img_h, ry0 + fy1 + pad)

    crop = whitened_bgr[cy0:cy1, cx0:cx1]
    if crop.size == 0:
        return None

    # Resize down gently if huge
    ch, cw = crop.shape[:2]
    if cw > 760:
        scale = 760.0 / cw
        crop = cv2.resize(crop, (760, max(20, int(ch * scale))), interpolation=cv2.INTER_AREA)

    return encode_cv2_to_data_url(crop, fmt="png")


# ---------------------------------------------------------------------------
# Main Public Entrypoints
# ---------------------------------------------------------------------------

QUESTION_STEM_CUE_RE = re.compile(
    r"(?:buna\s+g[öo]re|bu\s+(?:par[çc]a|metin|bilgi|grafik|tablo|g[öo]rsel|etkinlik|[şs]ekil|d[üu]zenek|açıklama)|"
    r"numaralanm[ıi][şs]|yukar[ıi]da(?:ki)?|a[şs]a[ğg][ıi]dakilerden|a[şs]a[ğg][ıi]daki|"
    r"hangisi(?:dir|ne|ni|nde|nden)?|s[öo]ylenemez|ula[şs][ıi]lamaz|[çc][ıi]kar[ıi]lamaz|yanl[ıi][şs]t[ıi]r|do[ğg]rudur|"
    r"ka[çc]\s+(?:olur|olacakt[ıi]r|tane|puan|birim|cm|kg|m|tl)|nedir|\?)\s*$",
    re.I,
)


def _split_passage_and_stem(full_text):
    """
    Split a complete question body into (passage, stem):
    - If there are multiple paragraphs/lines (e.g. reading passage, 1-4 / I-IV items, scoring rule + final question),
      put all upper context in `passage` and the final bold question sentence in `stem`.
    - If it's a single-sentence question, keep `passage=""` and put the whole sentence in `stem`.
    """
    text = (full_text or "").strip()
    if not text:
        return "", ""

    lines = [ln.strip() for ln in text.split("\n") if ln.strip()]
    if len(lines) == 1:
        # Check if a single paragraph ends with a distinct final question sentence (e.g., "... +10 puan, ... -5 puan alacaktır. Buna göre ... kaç olacaktır?")
        sentences = re.split(r"(?<=[\.\!])\s+(?=[A-ZÇĞİÖŞÜ\"'“])", lines[0])
        if len(sentences) >= 2 and (
            sentences[-1].endswith("?")
            or QUESTION_STEM_CUE_RE.search(sentences[-1])
        ):
            return " ".join(sentences[:-1]).strip(), sentences[-1].strip()
        return "", lines[0]

    # Multi-line/paragraph block: inspect last paragraph
    last_para = lines[-1]
    upper_paras = lines[:-1]

    # If the last paragraph itself contains a scoring/rule sentence BEFORE the final question sentence
    # (e.g. "Öğrenci her doğru ... -5 puan alacaktır. Buna göre ... kaç olacaktır?"), split cleanly!
    sentences = re.split(r"(?<=[\.\!])\s+(?=[A-ZÇĞİÖŞÜ\"'“])", last_para)
    if len(sentences) >= 2 and (
        sentences[-1].endswith("?")
        or QUESTION_STEM_CUE_RE.search(sentences[-1])
    ):
        upper_paras.append(" ".join(sentences[:-1]).strip())
        return "\n".join(upper_paras).strip(), sentences[-1].strip()

    # Standard case: upper lines are passage/premises, last paragraph is the question stem
    return "\n".join(upper_paras).strip(), last_para


def extract_answer_key_from_data_url(data_url):
    """Run local zero-quota OCR on an Answer Key photo and return [{number, answer}]."""
    t0 = time.time()
    _, raw = decode_data_url_to_bytes(data_url)
    bgr = load_bgr_from_bytes(raw)
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tf:
        tmp_path = tf.name
    try:
        if HAS_CV2:
            cv2.imwrite(tmp_path, bgr)
        else:
            with open(tmp_path, "wb") as out_f:
                out_f.write(raw)
        raw_ocr = run_raw_ocr_on_path(tmp_path)
    finally:
        try:
            os.unlink(tmp_path)
        except Exception:
            pass

    lines = raw_ocr.get("lines") or []
    full_txt = "\n".join(ln["text"] for ln in lines)
    seen = {}
    for m in re.finditer(r"(?:^|[\s,;\|])(\d{1,3})\s*[-.):\s]\s*([A-E])(?=$|[\s,;\|])", full_txt.upper()):
        num = int(m.group(1))
        ans = m.group(2)
        if 1 <= num <= 200 and num not in seen:
            seen[num] = ans
    answers = [{"number": k, "answer": seen[k]} for k in sorted(seen.keys())]
    return {
        "ok": len(answers) > 0,
        "engine": raw_ocr.get("engine"),
        "answers": answers,
        "elapsedMs": int((time.time() - t0) * 1000),
        "error": None if answers else "Fotoğrafta '1-A 2-B' biçiminde cevap anahtarı bulunamadı.",
    }


def extract_questions_from_image_bytes(
    img_bytes,
    option_count=4,
    single_crop=False,
    detect_figures=True,
    whiten_figures=True,
):
    """
    Run local zero-quota OCR + layout parsing + figure extraction on an image.
    Returns structured dict ready for ARSLANOĞLU Eğitim Sistemleri frontend.
    """
    t0 = time.time()
    bgr = load_bgr_from_bytes(img_bytes)
    whitened = whiten_document_bgr(bgr, mode="color") if (HAS_CV2 and whiten_figures) else bgr

    # Save cleaned image to temp file for native OCR binary
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tf:
        tmp_path = tf.name
    try:
        if HAS_CV2:
            # Upscale slightly if image is low-res for maximum OCR precision
            oh, ow = bgr.shape[:2]
            ocr_img = bgr
            scale_back = 1.0
            if max(oh, ow) < 900:
                scale_back = 1200.0 / max(oh, ow)
                ocr_img = cv2.resize(
                    bgr,
                    (int(ow * scale_back), int(oh * scale_back)),
                    interpolation=cv2.INTER_CUBIC,
                )
            cv2.imwrite(tmp_path, ocr_img)
        else:
            scale_back = 1.0
            with open(tmp_path, "wb") as out_f:
                out_f.write(img_bytes)

        raw_ocr = run_raw_ocr_on_path(tmp_path)
    finally:
        try:
            os.unlink(tmp_path)
        except Exception:
            pass

    lines = raw_ocr.get("lines") or []
    img_w = raw_ocr.get("width") or (bgr.shape[1] if HAS_CV2 else 1000)
    img_h = raw_ocr.get("height") or (bgr.shape[0] if HAS_CV2 else 1400)

    # Scale bboxes back to original `bgr` pixel coordinates if we upscaled for OCR
    if scale_back != 1.0:
        inv = 1.0 / scale_back
        for ln in lines:
            ln["bbox"] = [round(v * inv, 1) for v in ln["bbox"]]
        img_w = int(round(img_w * inv))
        img_h = int(round(img_h * inv))

    if not lines:
        return {
            "ok": False,
            "engine": raw_ocr.get("engine"),
            "error": "Fotoğrafta okunabilir Türkçe metin bulunamadı. Daha net veya aydınlık bir fotoğraf yükleyin.",
            "questions": [],
            "elapsedMs": int((time.time() - t0) * 1000),
        }

    # Filter out running page headers/footers/watermarks (only in full-page mode)
    if not single_crop:
        filtered = [ln for ln in lines if not _is_page_chrome(ln, img_w, img_h)]
        if filtered:
            lines = filtered

    heights = [max(4.0, ln["bbox"][3] - ln["bbox"][1]) for ln in lines]
    med_h = statistics.median(heights) if heights else 20.0

    # Detect 1 vs 2 columns
    is_two_col = False
    split_x = None
    if not single_crop:
        is_two_col, split_x = _detect_two_columns(lines, img_w, img_h)

    if is_two_col and split_x is not None:
        left_raw = [ln for ln in lines if (ln["bbox"][0] + ln["bbox"][2]) / 2.0 < split_x]
        right_raw = [ln for ln in lines if (ln["bbox"][0] + ln["bbox"][2]) / 2.0 >= split_x]
        columns = [
            (0.0, split_x, _group_column_into_visual_rows(left_raw, med_h)),
            (split_x, float(img_w), _group_column_into_visual_rows(right_raw, med_h)),
        ]
    else:
        columns = [(0.0, float(img_w), _group_column_into_visual_rows(lines, med_h))]

    parsed_all = []
    for col_x0, col_x1, col_rows in columns:
        col_qs = _parse_column_questions(col_rows, med_h, option_count=option_count, single_crop=single_crop)
        for q_idx, q in enumerate(col_qs):
            # Compute column-aware bounding box for figure detection
            if q["all_bboxes"]:
                qx0 = min(col_x0 + 6, min(b[0] for b in q["all_bboxes"]))
                qx1 = max(col_x1 - 6, max(b[2] for b in q["all_bboxes"]))
                qy0 = min(b[1] for b in q["all_bboxes"])
                qy1 = max(b[3] for b in q["all_bboxes"])
                # Extend top up toward previous question's bottom to capture figures placed ABOVE the text!
                if q_idx > 0 and col_qs[q_idx - 1]["all_bboxes"]:
                    prev_bottom = max(b[3] for b in col_qs[q_idx - 1]["all_bboxes"])
                    qy0 = max(prev_bottom + 6, min(qy0, prev_bottom + 6))
                elif single_crop:
                    qy0 = 0
                    qy1 = img_h
                    qx0 = 0
                    qx1 = img_w

                opt_a_items = q["opt_items"].get("A") or []
                stem_bottom_y = opt_a_items[0]["bbox"][1] if opt_a_items else qy1
                q_text_items = list(q["stem_items"])
                for items in q["opt_items"].values():
                    q_text_items.extend(items)
            else:
                qx0, qy0, qx1, qy1, stem_bottom_y, q_text_items = 0, 0, img_w, img_h, img_h, []

            figure_url = None
            if detect_figures and HAS_CV2:
                figure_url = _detect_and_crop_figure(
                    whitened,
                    (qx0, qy0, qx1, qy1),
                    q_text_items,
                    stem_bottom_y,
                )

            full_stem = _assemble_stem_lines(q["stem_items"], med_h)
            passage_text, stem_text = _split_passage_and_stem(full_stem)
            opt_keys = ["A", "B", "C", "D", "E"] if (option_count == 5 or "E" in q["options"]) else ["A", "B", "C", "D"]
            options_obj = {k: _polish_turkish_ocr(q["options"].get(k, "")) for k in opt_keys}

            parsed_all.append({
                "passage": passage_text,
                "stem": stem_text,
                "options": options_obj,
                "answer": "",
                "topicTag": "",
                "conceptNote": "",
                "solution": "",
                "imageDataUrl": figure_url or "",
                "hasVisual": bool(figure_url),
                "bbox": [round(qx0, 1), round(qy0, 1), round(qx1, 1), round(qy1, 1)],
            })

    # If single_crop mode and parser found nothing or empty stem, return all text cleanly
    if single_crop and not parsed_all:
        all_text = "\n".join(_polish_turkish_ocr(ln["text"]) for ln in lines)
        passage_text, stem_text = _split_passage_and_stem(all_text)
        opt_keys = ["A", "B", "C", "D", "E"] if option_count == 5 else ["A", "B", "C", "D"]
        parsed_all.append({
            "passage": passage_text,
            "stem": stem_text,
            "options": {k: "" for k in opt_keys},
            "answer": "",
            "topicTag": "",
            "conceptNote": "",
            "solution": "",
            "imageDataUrl": encode_cv2_to_data_url(whitened, fmt="png") if HAS_CV2 else "",
            "hasVisual": HAS_CV2,
        })

    return {
        "ok": True,
        "engine": raw_ocr.get("engine"),
        "layout": "2-column" if is_two_col else "1-column",
        "lineCount": len(lines),
        "questionCount": len(parsed_all),
        "questions": parsed_all,
        "elapsedMs": int((time.time() - t0) * 1000),
    }


def extract_questions_from_data_url(data_url, option_count=4, single_crop=False, detect_figures=True):
    _, raw = decode_data_url_to_bytes(data_url)
    return extract_questions_from_image_bytes(
        raw,
        option_count=option_count,
        single_crop=single_crop,
        detect_figures=detect_figures,
    )


if __name__ == "__main__":
    import sys
    if len(sys.argv) < 2:
        print(json.dumps(get_ocr_engine_status(), ensure_ascii=False, indent=2))
        sys.exit(0)
    path = sys.argv[1]
    single = "--single" in sys.argv
    with open(path, "rb") as fh:
        res = extract_questions_from_image_bytes(fh.read(), single_crop=single)
    # Truncate imageDataUrl for readable CLI print
    for q in res.get("questions", []):
        if q.get("imageDataUrl"):
            q["imageDataUrl"] = f"<png:{len(q['imageDataUrl'])} chars>"
    print(json.dumps(res, ensure_ascii=False, indent=2))
