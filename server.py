#!/usr/bin/env python3
"""
ARSLANOĞLU Eğitim Sistemleri — Masaüstü Yerel Sunucu, Sınırsız Yerel OCR & Çoklu AI Yönlendirici
ARSLANOĞLU YAZILIM & BİLİŞİM SİSTEMLERİ

Yerel OCR Uç Noktaları (Kota Sınırı Yok · API Anahtarı Gerektirmez · Çevrimdışı):
  - GET  /api/ocr/status        → Aktif yerel OCR motorları (Apple Vision / RapidOCR / Windows WinRT / Tesseract)
  - POST /api/ocr/extract-page  → Tam sayfa (1 veya 2 sütun) toplu soru + görsel çıkarımı
  - POST /api/ocr/extract-crop  → Seçili tek soru kırpımı okuma (1-4 maddeler + soru kökü eksiksiz)
  - POST /api/ocr/whiten        → CamScanner tarzı gölge/sarı kağıt beyazlatma
  - POST /api/ocr/answer-key    → Cevap anahtarı fotoğrafı yerel okuma

Yapay Zeka Zinciri (/api/ai):
  0. Yerel Ollama (http://127.0.0.1:11434 — kuruluysa sınırsız çevrimdışı!)
  1. Google Gemini (dinamik model keşfi + hızlı thinkingConfig)
  2. Anthropic Claude
  3. OpenRouter Ücretsiz
  4. Groq Ücretsiz
  5. OpenAI
  6. ARSLANOĞLU Cloudflare Worker AI Yedeği
"""

import base64
import http.server
import json
import os
import platform
import re
import socketserver
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT_DIR = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

try:
    import ocr_engine
except Exception as _ocr_imp_err:
    ocr_engine = None
    _OCR_IMPORT_ERROR = str(_ocr_imp_err)
else:
    _OCR_IMPORT_ERROR = None

PORT = int(os.environ.get("PORT", "8765"))
HOST = os.environ.get("HOST", "127.0.0.1")
CLOUDFLARE_WORKER_URL = os.environ.get(
    "CLOUDFLARE_WORKER_URL",
    "https://arslanoglu-egitim-ai.emre46arslan.workers.dev",
).rstrip("/")
OLLAMA_BASE_URL = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")

_GEMINI_MODEL_CACHE = {"models": None, "ts": 0}


def get_books_dir():
    """Return permanent user disk folder for saved textbook & supplementary PDFs."""
    custom = os.environ.get("ARSLANOGLU_BOOKS_DIR", "").strip()
    candidates = []
    if custom:
        candidates.append(custom)
    candidates.append(os.path.join(os.path.expanduser("~"), "Documents", "ARSLANOGLU_Egitim_Kutuphanesi", "kitaplar"))
    candidates.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "kitaplar"))
    for path in candidates:
        try:
            os.makedirs(path, exist_ok=True)
            return path
        except Exception:
            continue
    raise RuntimeError("Kalıcı PDF klasörü oluşturulamadı.")


def _safe_book_id(raw_id):
    return re.sub(r"[^A-Za-z0-9_\-]", "", str(raw_id or ""))


def list_disk_books():
    bdir = get_books_dir()
    books = []
    for fname in os.listdir(bdir):
        if not fname.endswith(".json"):
            continue
        fpath = os.path.join(bdir, fname)
        try:
            with open(fpath, "r", encoding="utf-8") as fh:
                rec = json.load(fh)
            books.append({
                "id": rec.get("id"),
                "title": rec.get("title"),
                "subject": rec.get("subject", ""),
                "level": rec.get("level", ""),
                "fileName": rec.get("fileName", ""),
                "fileSize": rec.get("fileSize", 0),
                "pageCount": rec.get("pageCount", 0),
                "addedAt": rec.get("addedAt", ""),
                "addedAtTs": rec.get("addedAtTs", 0),
                "hasTextLayer": bool(rec.get("hasTextLayer", False)),
                "hasPdfFile": os.path.isfile(os.path.join(bdir, f"{_safe_book_id(rec.get('id'))}.pdf")),
            })
        except Exception:
            continue
    books.sort(key=lambda b: b.get("addedAtTs", 0), reverse=True)
    return books, bdir


def save_disk_book(payload):
    bdir = get_books_dir()
    book_id = _safe_book_id(payload.get("id")) or f"book_{int(time.time() * 1000)}"
    pdf_b64 = payload.get("pdfBase64") or ""
    if pdf_b64:
        pdf_bytes = base64.b64decode(pdf_b64)
        with open(os.path.join(bdir, f"{book_id}.pdf"), "wb") as pf:
            pf.write(pdf_bytes)
        file_size = len(pdf_bytes)
    else:
        file_size = int(payload.get("fileSize", 0))

    meta_record = {
        "id": book_id,
        "title": str(payload.get("title") or "Ders Kitabı").strip(),
        "subject": str(payload.get("subject") or "").strip(),
        "level": str(payload.get("level") or "").strip(),
        "fileName": str(payload.get("fileName") or f"{book_id}.pdf"),
        "fileSize": file_size,
        "pageCount": int(payload.get("pageCount", 0)),
        "hasTextLayer": bool(payload.get("hasTextLayer", False)),
        "addedAt": str(payload.get("addedAt") or time.strftime("%d.%m.%Y")),
        "addedAtTs": int(payload.get("addedAtTs") or int(time.time() * 1000)),
        "pagesText": payload.get("pagesText") or [],
    }
    with open(os.path.join(bdir, f"{book_id}.json"), "w", encoding="utf-8") as jf:
        json.dump(meta_record, jf, ensure_ascii=False)
    return meta_record, bdir


def get_disk_book(book_id):
    bid = _safe_book_id(book_id)
    if not bid:
        return None
    fpath = os.path.join(get_books_dir(), f"{bid}.json")
    if not os.path.isfile(fpath):
        return None
    with open(fpath, "r", encoding="utf-8") as fh:
        return json.load(fh)


def delete_disk_book(book_id):
    bid = _safe_book_id(book_id)
    if not bid:
        return False
    bdir = get_books_dir()
    removed = False
    for ext in (".json", ".pdf"):
        p = os.path.join(bdir, bid + ext)
        if os.path.isfile(p):
            os.unlink(p)
            removed = True
    return removed


def load_dotenv():
    env_path = os.path.join(ROOT_DIR, ".env")
    if not os.path.isfile(env_path):
        return
    try:
        with open(env_path, "r", encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                k = k.strip()
                v = v.strip().strip('"').strip("'")
                if k and k not in os.environ:
                    os.environ[k] = v
    except Exception:
        pass


def http_get_json(url, headers=None, timeout=5):
    req_headers = {"User-Agent": "ArslanogluEgitimSistemleri/3.0"}
    if headers:
        req_headers.update(headers)
    req = urllib.request.Request(url, headers=req_headers, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8", errors="replace"))
    except Exception as e:
        return 0, {"error": {"message": str(e)}}


def http_post_json(url, payload, headers=None, timeout=55):
    body = json.dumps(payload).encode("utf-8")
    req_headers = {"Content-Type": "application/json", "User-Agent": "ArslanogluEgitimSistemleri/3.0"}
    if headers:
        req_headers.update(headers)
    req = urllib.request.Request(url, data=body, headers=req_headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8", errors="replace"))
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            data = json.loads(raw)
        except Exception:
            data = {"error": {"message": raw[:400]}}
        return e.code, data
    except Exception as e:
        return 0, {"error": {"message": str(e)}}


def split_data_url(data_url):
    m = re.match(r"^data:([^;]+);base64,(.+)$", data_url or "", re.S)
    if not m:
        return None, None
    return m.group(1), m.group(2)


def detect_ollama_models():
    status, data = http_get_json(f"{OLLAMA_BASE_URL}/api/tags", timeout=1.5)
    if status != 200 or not isinstance(data, dict):
        return []
    models = [m.get("name", "") for m in (data.get("models") or []) if m.get("name")]
    return models


def call_ollama(prompt, images, expect_json, temperature):
    models = detect_ollama_models()
    if not models:
        raise RuntimeError("Yerel Ollama çalışmıyor.")
    # Prefer vision-capable models when images are attached, else strongest Turkish-capable chat models
    preferred_order = (
        ["qwen2.5vl", "llama3.2-vision", "gemma3", "minicpm-v", "llava"]
        if images
        else ["qwen2.5", "gemma3", "gemma2", "llama3.3", "llama3.1", "mistral"]
    )
    chosen = None
    for pref in preferred_order:
        for m in models:
            if pref in m.lower():
                chosen = m
                break
        if chosen:
            break
    if not chosen:
        if images:
            raise RuntimeError("Ollama'da görsel model yüklü değil.")
        chosen = models[0]

    msg = {"role": "user", "content": prompt}
    if images:
        b64_list = []
        for img in images:
            _, b64 = split_data_url(img)
            if b64:
                b64_list.append(b64)
        if b64_list:
            msg["images"] = b64_list

    payload = {
        "model": chosen,
        "messages": [msg],
        "stream": False,
        "options": {"temperature": temperature},
    }
    if expect_json:
        payload["format"] = "json"

    status, data = http_post_json(f"{OLLAMA_BASE_URL}/api/chat", payload, timeout=120)
    if status == 200:
        text = (data.get("message", {}).get("content") or "").strip()
        if text:
            return text, f"Yerel Ollama ({chosen})"
    raise RuntimeError(f"Ollama ({chosen}): HTTP {status}")


def discover_gemini_models(api_key):
    now = time.time()
    if _GEMINI_MODEL_CACHE["models"] and (now - _GEMINI_MODEL_CACHE["ts"]) < 600:
        return _GEMINI_MODEL_CACHE["models"]
    status, data = http_get_json(
        f"https://generativelanguage.googleapis.com/v1beta/models?key={urllib.parse.quote(api_key)}",
        timeout=8,
    )
    if status == 200 and isinstance(data.get("models"), list):
        valid = []
        for m in data["models"]:
            name = (m.get("name") or "").replace("models/", "")
            methods = m.get("supportedGenerationMethods") or []
            if "generateContent" not in methods:
                continue
            low = name.lower()
            if "flash" in low and "tts" not in low and "image" not in low and "audio" not in low and "embedding" not in low:
                valid.append(name)
        if valid:
            # Prefer flash-lite / flash-latest for speed
            valid.sort(key=lambda n: (0 if "flash-lite" in n else (1 if "flash-latest" in n else 2), n))
            _GEMINI_MODEL_CACHE["models"] = valid[:4]
            _GEMINI_MODEL_CACHE["ts"] = now
            return _GEMINI_MODEL_CACHE["models"]
    return ["gemini-flash-lite-latest", "gemini-flash-latest", "gemini-2.5-flash"]


def call_gemini(api_key, prompt, images, expect_json, temperature):
    models = discover_gemini_models(api_key)
    parts = [{"text": prompt}]
    for img in images:
        mime, b64 = split_data_url(img)
        if mime and b64:
            parts.append({"inlineData": {"mimeType": mime, "data": b64}})

    last_err = "Gemini yanıt vermedi."
    for model in models:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{urllib.parse.quote(model)}:generateContent?key={urllib.parse.quote(api_key)}"
        gen_cfg = {"temperature": temperature}
        if expect_json:
            gen_cfg["responseMimeType"] = "application/json"
        if "3" in model or "latest" in model:
            gen_cfg["thinkingConfig"] = {"thinkingLevel": "minimal"}

        payload = {"contents": [{"role": "user", "parts": parts}], "generationConfig": gen_cfg}
        status, data = http_post_json(url, payload, timeout=40)
        if status == 400 and "thinkingConfig" in gen_cfg:
            gen_cfg.pop("thinkingConfig", None)
            status, data = http_post_json(url, payload, timeout=40)

        if status == 200:
            cands = data.get("candidates") or []
            if cands:
                text = "\n".join(p.get("text", "") for p in cands[0].get("content", {}).get("parts", [])).strip()
                if text:
                    return text, f"Google Gemini ({model})"
        msg = data.get("error", {}).get("message", f"HTTP {status}")
        last_err = f"Gemini ({model}): {msg}"
    raise RuntimeError(last_err)


def call_claude(api_key, prompt, images, expect_json, temperature):
    models = ["claude-sonnet-4-5-20250929", "claude-3-5-haiku-20241022"]
    content = []
    for img in images:
        mime, b64 = split_data_url(img)
        if mime and b64:
            content.append({
                "type": "image",
                "source": {"type": "base64", "media_type": mime, "data": b64},
            })
    sys_prompt = "Yalnızca geçerli JSON nesnesi döndür; başka açıklama yazma." if expect_json else ""
    content.append({"type": "text", "text": prompt})

    last_err = "Claude yanıt vermedi."
    for model in models:
        payload = {
            "model": model,
            "max_tokens": 4096,
            "temperature": temperature,
            "messages": [{"role": "user", "content": content}],
        }
        if sys_prompt:
            payload["system"] = sys_prompt

        status, data = http_post_json(
            "https://api.anthropic.com/v1/messages",
            payload,
            headers={"x-api-key": api_key, "anthropic-version": "2023-06-01"},
            timeout=60,
        )
        if status == 200:
            blocks = data.get("content") or []
            text = "\n".join(b.get("text", "") for b in blocks if b.get("type") == "text").strip()
            if text:
                return text, f"Anthropic Claude ({model})"
        msg = data.get("error", {}).get("message", f"HTTP {status}")
        last_err = f"Claude ({model}): {msg}"
    raise RuntimeError(last_err)


def call_openai_compat(base_url, api_key, models, provider_label, prompt, images, expect_json, temperature, extra_headers=None):
    user_content = []
    if images:
        user_content.append({"type": "text", "text": prompt})
        for img in images:
            user_content.append({"type": "image_url", "image_url": {"url": img}})
    else:
        user_content = prompt

    messages = []
    if expect_json:
        messages.append({"role": "system", "content": "Yalnızca geçerli JSON döndür; kod bloğu veya açıklama ekleme."})
    messages.append({"role": "user", "content": user_content})

    headers = {}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    if extra_headers:
        headers.update(extra_headers)

    last_err = f"{provider_label} yanıt vermedi."
    for model in models:
        payload = {
            "model": model,
            "messages": messages,
            "temperature": temperature,
        }
        status, data = http_post_json(base_url, payload, headers=headers, timeout=60)
        if status == 200:
            choices = data.get("choices") or []
            if choices:
                text = (choices[0].get("message", {}).get("content") or "").strip()
                if text:
                    return text, f"{provider_label} ({model})"
        msg = data.get("error", {}).get("message", f"HTTP {status}")
        last_err = f"{provider_label} ({model}): {msg}"
    raise RuntimeError(last_err)


def execute_failover_chain(req_body):
    prompt = str(req_body.get("prompt") or "").strip()
    images = req_body.get("images") or []
    expect_json = bool(req_body.get("expectJson", True))
    temperature = float(req_body.get("temperature", 0.5))
    client_keys = req_body.get("keys") or {}
    has_images = len(images) > 0

    def get_key(env_name, client_name):
        return (os.environ.get(env_name) or client_keys.get(client_name) or "").strip()

    attempts = []

    # 0) Local Ollama (100% offline, zero quota if running!)
    try:
        ollama_models = detect_ollama_models()
        if ollama_models:
            text, label = call_ollama(prompt, images, expect_json, temperature)
            return {"ok": True, "text": text, "provider": label, "attempts": attempts}
    except Exception as e:
        attempts.append({"provider": "Yerel Ollama", "error": str(e)})

    # 1) Google Gemini (1. Öncelik)
    gemini_key = get_key("GEMINI_API_KEY", "gemini")
    if gemini_key:
        try:
            text, label = call_gemini(gemini_key, prompt, images, expect_json, temperature)
            return {"ok": True, "text": text, "provider": label, "attempts": attempts}
        except Exception as e:
            attempts.append({"provider": "Google Gemini", "error": str(e)})

    # 2) Anthropic Claude (2. Öncelik)
    claude_key = get_key("ANTHROPIC_API_KEY", "claude")
    if claude_key:
        try:
            text, label = call_claude(claude_key, prompt, images, expect_json, temperature)
            return {"ok": True, "text": text, "provider": label, "attempts": attempts}
        except Exception as e:
            attempts.append({"provider": "Anthropic Claude", "error": str(e)})

    # 3) OpenRouter Ücretsiz
    openrouter_key = get_key("OPENROUTER_API_KEY", "openrouter")
    if openrouter_key:
        or_models = (
            ["google/gemini-2.0-flash-exp:free", "qwen/qwen2.5-vl-72b-instruct:free"]
            if has_images
            else ["google/gemini-2.0-flash-exp:free", "meta-llama/llama-3.3-70b-instruct:free", "qwen/qwen-2.5-72b-instruct:free"]
        )
        try:
            text, label = call_openai_compat(
                "https://openrouter.ai/api/v1/chat/completions",
                openrouter_key,
                or_models,
                "OpenRouter Ücretsiz",
                prompt,
                images,
                expect_json,
                temperature,
                extra_headers={"HTTP-Referer": "https://arslanoglu-egitim.app", "X-Title": "ARSLANOGLU Egitim Sistemleri"},
            )
            return {"ok": True, "text": text, "provider": label, "attempts": attempts}
        except Exception as e:
            attempts.append({"provider": "OpenRouter Ücretsiz", "error": str(e)})

    # 4) Groq Ücretsiz
    groq_key = get_key("GROQ_API_KEY", "groq")
    if groq_key:
        groq_models = (
            ["meta-llama/llama-4-scout-17b-16e-instruct"]
            if has_images
            else ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"]
        )
        try:
            text, label = call_openai_compat(
                "https://api.groq.com/openai/v1/chat/completions",
                groq_key,
                groq_models,
                "Groq Ücretsiz",
                prompt,
                images,
                expect_json,
                temperature,
            )
            return {"ok": True, "text": text, "provider": label, "attempts": attempts}
        except Exception as e:
            attempts.append({"provider": "Groq Ücretsiz", "error": str(e)})

    # 5) OpenAI
    openai_key = get_key("OPENAI_API_KEY", "openai")
    if openai_key:
        try:
            text, label = call_openai_compat(
                "https://api.openai.com/v1/chat/completions",
                openai_key,
                ["gpt-4o-mini"],
                "OpenAI",
                prompt,
                images,
                expect_json,
                temperature,
            )
            return {"ok": True, "text": text, "provider": label, "attempts": attempts}
        except Exception as e:
            attempts.append({"provider": "OpenAI", "error": str(e)})

    # 6) Cloudflare Worker Fallback (handles server-side Gemini/Claude/Cloudflare AI seamlessly!)
    if CLOUDFLARE_WORKER_URL:
        status, data = http_post_json(CLOUDFLARE_WORKER_URL, req_body, timeout=55)
        if status == 200 and data.get("ok") and data.get("text"):
            return {
                "ok": True,
                "text": data["text"],
                "provider": data.get("provider") or "ARSLANOĞLU Bulut AI",
                "attempts": attempts + (data.get("attempts") or []),
            }
        attempts.append({
            "provider": "ARSLANOĞLU Bulut AI",
            "error": data.get("error") if isinstance(data, dict) else f"HTTP {status}",
        })

    return {
        "ok": False,
        "needsLocalOcrFallback": has_images,
        "error": "Yapay zeka sağlayıcıları şu an yanıt vermedi. Fotoğraf tarama için yerel sınırsız OCR motoru zaten aktiftir; soru/cevap üretimi için Ollama veya internet bağlantısını kontrol edin.",
        "attempts": attempts,
    }


class AppHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT_DIR, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def _send_json(self, code, obj):
        raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _read_json_body(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def do_GET(self):
        path = urllib.parse.urlparse(self.path).path

        if path == "/api/books":
            try:
                books, bdir = list_disk_books()
                return self._send_json(200, {"ok": True, "storage": "disk", "storageDir": bdir, "books": books})
            except Exception as e:
                return self._send_json(500, {"ok": False, "error": str(e)})

        m_book_pdf = re.match(r"^/api/books/([A-Za-z0-9_\-]+)/pdf$", path)
        if m_book_pdf:
            bid = _safe_book_id(m_book_pdf.group(1))
            pdf_path = os.path.join(get_books_dir(), f"{bid}.pdf")
            if not os.path.isfile(pdf_path):
                return self._send_json(404, {"ok": False, "error": "PDF dosyası bulunamadı."})
            with open(pdf_path, "rb") as pf:
                raw = pf.read()
            self.send_response(200)
            self.send_header("Content-Type", "application/pdf")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
            return

        m_book = re.match(r"^/api/books/([A-Za-z0-9_\-]+)$", path)
        if m_book:
            rec = get_disk_book(m_book.group(1))
            if not rec:
                return self._send_json(404, {"ok": False, "error": "Kitap bulunamadı."})
            return self._send_json(200, {"ok": True, "book": rec})

        if path == "/api/ocr/status":
            if ocr_engine is None:
                return self._send_json(200, {
                    "ok": False,
                    "error": f"Yerel OCR modülü yüklenemedi: {_OCR_IMPORT_ERROR}",
                    "engines": [],
                })
            info = ocr_engine.get_ocr_engine_status()
            info["ollamaModels"] = detect_ollama_models()
            info["desktopMode"] = True
            return self._send_json(200, info)

        if path == "/api/ai/status":
            ollama_models = detect_ollama_models()
            ocr_info = ocr_engine.get_ocr_engine_status() if ocr_engine else {"ok": False}
            providers = [
                {
                    "id": "local-ocr",
                    "name": ocr_info.get("primaryEngine") or "Yerel Masaüstü Türkçe OCR",
                    "priority": 0,
                    "serverReady": bool(ocr_info.get("ok")),
                    "vision": True,
                    "unlimited": True,
                },
                {
                    "id": "ollama",
                    "name": f"Yerel Ollama ({ollama_models[0]})" if ollama_models else "Yerel Ollama (Kuruluysa Sınırsız Çevrimdışı)",
                    "priority": 0,
                    "serverReady": bool(ollama_models),
                    "vision": False,
                },
                {"id": "gemini", "name": "Google Gemini", "priority": 1, "serverReady": bool(os.environ.get("GEMINI_API_KEY") or CLOUDFLARE_WORKER_URL), "vision": True},
                {"id": "claude", "name": "Anthropic Claude", "priority": 2, "serverReady": bool(os.environ.get("ANTHROPIC_API_KEY")), "vision": True},
                {"id": "openrouter", "name": "OpenRouter Ücretsiz", "priority": 3, "serverReady": bool(os.environ.get("OPENROUTER_API_KEY")), "vision": True},
                {"id": "groq", "name": "Groq Ücretsiz", "priority": 4, "serverReady": bool(os.environ.get("GROQ_API_KEY")), "vision": True},
                {"id": "cloudflare-ai", "name": "ARSLANOĞLU Bulut AI Yedeği", "priority": 6, "serverReady": bool(CLOUDFLARE_WORKER_URL), "vision": True},
            ]
            return self._send_json(200, {
                "ok": True,
                "mode": "local-desktop",
                "localOcr": ocr_info,
                "providers": providers,
            })

        return super().do_GET()

    def do_DELETE(self):
        path = urllib.parse.urlparse(self.path).path
        m_book = re.match(r"^/api/books/([A-Za-z0-9_\-]+)$", path)
        if m_book:
            ok = delete_disk_book(m_book.group(1))
            return self._send_json(200, {"ok": ok})
        return self._send_json(404, {"ok": False, "error": "Bilinmeyen uç nokta"})

    def do_POST(self):
        path = urllib.parse.urlparse(self.path).path

        if path == "/api/books":
            try:
                body = self._read_json_body()
                rec, bdir = save_disk_book(body)
                return self._send_json(200, {"ok": True, "book": rec, "storageDir": bdir})
            except Exception as e:
                return self._send_json(500, {"ok": False, "error": f"PDF diske kaydedilemedi: {e}"})

        if path == "/api/books/open-folder":
            try:
                bdir = get_books_dir()
                sys_name = platform.system()
                if sys_name == "Darwin":
                    subprocess.Popen(["open", bdir])
                elif sys_name == "Windows":
                    subprocess.Popen(["explorer", bdir])
                else:
                    subprocess.Popen(["xdg-open", bdir])
                return self._send_json(200, {"ok": True, "storageDir": bdir})
            except Exception as e:
                return self._send_json(500, {"ok": False, "error": str(e)})

        if path in ("/api/ocr/extract-page", "/api/ocr/extract-crop"):
            if ocr_engine is None:
                return self._send_json(503, {"ok": False, "error": f"Yerel OCR motoru hazır değil: {_OCR_IMPORT_ERROR}"})
            try:
                body = self._read_json_body()
                img_url = body.get("imageDataUrl") or ""
                opt_count = int(body.get("optionCount", 4))
                detect_figs = bool(body.get("detectFigures", True))
                single_crop = (path == "/api/ocr/extract-crop") or bool(body.get("singleCrop", False))
                result = ocr_engine.extract_questions_from_data_url(
                    img_url,
                    option_count=opt_count,
                    single_crop=single_crop,
                    detect_figures=detect_figs,
                )
                return self._send_json(200 if result.get("ok") else 422, result)
            except Exception as e:
                return self._send_json(500, {"ok": False, "error": f"Yerel OCR hatası: {e}"})

        if path == "/api/ocr/whiten":
            if ocr_engine is None:
                return self._send_json(503, {"ok": False, "error": "Görüntü temizleme motoru hazır değil."})
            try:
                body = self._read_json_body()
                img_url = body.get("imageDataUrl") or ""
                mode = body.get("mode", "color")
                cleaned = ocr_engine.whiten_data_url(img_url, mode=mode)
                return self._send_json(200, {"ok": True, "imageDataUrl": cleaned})
            except Exception as e:
                return self._send_json(500, {"ok": False, "error": f"Kağıt beyazlatma hatası: {e}"})

        if path == "/api/ocr/answer-key":
            if ocr_engine is None:
                return self._send_json(503, {"ok": False, "error": "Yerel OCR motoru hazır değil."})
            try:
                body = self._read_json_body()
                img_url = body.get("imageDataUrl") or ""
                res = ocr_engine.extract_answer_key_from_data_url(img_url)
                return self._send_json(200 if res.get("ok") else 422, res)
            except Exception as e:
                return self._send_json(500, {"ok": False, "error": f"Cevap anahtarı okuma hatası: {e}"})

        if path == "/api/ai":
            try:
                body = self._read_json_body()
            except Exception as e:
                return self._send_json(400, {"ok": False, "error": f"Geçersiz istek: {e}"})
            result = execute_failover_chain(body)
            return self._send_json(200 if result.get("ok") else 503, result)

        return self._send_json(404, {"ok": False, "error": "Bilinmeyen uç nokta"})

    def log_message(self, fmt, *args):
        sys.stdout.write(f"[ARSLANOGLU] {self.address_string()} - {fmt % args}\n")
        sys.stdout.flush()


class ReusableTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


def start_server_background(host=HOST, port=PORT):
    """Start HTTP + Local OCR server in a daemon thread and return (httpd, actual_port)."""
    load_dotenv()
    # Try preferred port, then fall back to OS-assigned free port
    try:
        httpd = ReusableTCPServer((host, port), AppHandler)
    except OSError:
        httpd = ReusableTCPServer((host, 0), AppHandler)
    actual_port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, actual_port


if __name__ == "__main__":
    load_dotenv()
    ocr_stat = ocr_engine.get_ocr_engine_status() if ocr_engine else {"ok": False}
    with ReusableTCPServer((HOST, PORT), AppHandler) as httpd:
        print(f"ARSLANOĞLU Eğitim Sistemleri Masaüstü Sunucusu: http://{HOST}:{PORT}/", flush=True)
        print(f"Yerel OCR Motoru: {ocr_stat.get('primaryEngine') or 'Devre Dışı'}", flush=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass
