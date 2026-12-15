#!/usr/bin/env python3
"""
ARSLANOĞLU Eğitim Sistemleri — Yerel Uygulama Sunucusu & Çoklu Yapay Zeka Yönlendirici (/api/ai)
ARSLANOĞLU YAZILIM & BİLİŞİM SİSTEMLERİ

Sıralı Otomatik Yedekli Yapay Zeka Zinciri:
  1. Google Gemini (GEMINI_API_KEY)
  2. Anthropic Claude (ANTHROPIC_API_KEY)
  3. OpenRouter Ücretsiz Modeller (OPENROUTER_API_KEY)
  4. Groq Ücretsiz Kota (GROQ_API_KEY)
  5. OpenAI (OPENAI_API_KEY)
  6. Ücretsiz Anahtarsız Genel AI (Pollinations Anonymous Tier — sıfır anahtar gerektirir)
"""

import http.server
import json
import os
import re
import socketserver
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
PORT = int(os.environ.get("PORT", "8765"))
HOST = os.environ.get("HOST", "127.0.0.1")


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


def http_post_json(url, payload, headers=None, timeout=55):
    body = json.dumps(payload).encode("utf-8")
    req_headers = {"Content-Type": "application/json", "User-Agent": "ArslanogluEgitimSistemleri/2.0"}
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


def call_gemini(api_key, prompt, images, expect_json, temperature):
    models = ["gemini-2.5-flash", "gemini-2.0-flash"]
    parts = [{"text": prompt}]
    for img in images:
        mime, b64 = split_data_url(img)
        if mime and b64:
            parts.append({"inlineData": {"mimeType": mime, "data": b64}})

    last_err = "Gemini yanıt vermedi."
    for model in models:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{urllib.parse.quote(model)}:generateContent?key={urllib.parse.quote(api_key)}"
        payload = {
            "contents": [{"role": "user", "parts": parts}],
            "generationConfig": {"temperature": temperature},
        }
        if expect_json:
            payload["generationConfig"]["responseMimeType"] = "application/json"

        status, data = http_post_json(url, payload, timeout=60)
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


def http_post_raw(url, payload, headers=None, timeout=55):
    body = json.dumps(payload).encode("utf-8")
    req_headers = {"Content-Type": "application/json", "User-Agent": "ArslanogluEgitimSistemleri/2.0"}
    if headers:
        req_headers.update(headers)
    req = urllib.request.Request(url, data=body, headers=req_headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", errors="replace")
    except Exception as e:
        return 0, str(e)


def call_pollinations_free(prompt, expect_json, temperature):
    """Zero-key public free AI tier (text-only) using minimal payload + rate-limit detection."""
    full_prompt = (
        "Yalnızca geçerli Türkçe JSON döndür. Markdown veya ekstra metin yazma.\n\n" + prompt
        if expect_json
        else prompt
    )
    payload = {
        "model": "openai",
        "messages": [{"role": "user", "content": full_prompt}],
    }

    for attempt in range(2):
        status, raw = http_post_raw("https://text.pollinations.ai/", payload, timeout=55)
        text = (raw or "").strip()
        if "Free limit reached" in text or status in (402, 429):
            m = re.search(r"wait (\d+) seconds|Retry after (\d+)s", text, re.I)
            wait_s = int(m.group(1) or m.group(2)) if m else 0
            if attempt == 0 and 0 < wait_s <= 20:
                time.sleep(wait_s + 1)
                continue
            raise RuntimeError(
                f"Ücretsiz genel AI bekleme süresinde ({wait_s or 45} sn). Biraz bekleyip tekrar deneyin veya Netlify AI Gateway / sunucu anahtarı ile sınırsız Gemini-Claude modunu kullanın."
            )
        if status == 200 and text:
            try:
                parsed = json.loads(text)
                if isinstance(parsed, dict) and "choices" in parsed:
                    text = (parsed["choices"][0].get("message", {}).get("content") or "").strip()
            except Exception:
                pass
            if text:
                return text, "Ücretsiz Bulut AI (Otomatik)"

        raise RuntimeError(f"Ücretsiz Bulut AI (HTTP {status}): {text[:220]}")
    raise RuntimeError("Ücretsiz Bulut AI yanıt vermedi.")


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

    # 1) Google Gemini (1. Öncelik)
    gemini_key = get_key("GEMINI_API_KEY", "gemini")
    if gemini_key:
        try:
            text, label = call_gemini(gemini_key, prompt, images, expect_json, temperature)
            return {"ok": True, "text": text, "provider": label, "attempts": attempts}
        except Exception as e:
            attempts.append({"provider": "Google Gemini", "error": str(e)})
    else:
        attempts.append({"provider": "Google Gemini", "skipped": True, "reason": "Sunucu anahtarı tanımlı değil"})

    # 2) Anthropic Claude (2. Öncelik)
    claude_key = get_key("ANTHROPIC_API_KEY", "claude")
    if claude_key:
        try:
            text, label = call_claude(claude_key, prompt, images, expect_json, temperature)
            return {"ok": True, "text": text, "provider": label, "attempts": attempts}
        except Exception as e:
            attempts.append({"provider": "Anthropic Claude", "error": str(e)})
    else:
        attempts.append({"provider": "Anthropic Claude", "skipped": True, "reason": "Sunucu anahtarı tanımlı değil"})

    # 3) OpenRouter Ücretsiz Modeller (3. Öncelik)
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

    # 4) Groq Ücretsiz Kota (4. Öncelik)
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

    # 5) OpenAI (5. Öncelik)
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

    # 6) Ücretsiz Anahtarsız Genel Bulut AI (Metin istekleri için sıfır anahtar!)
    if not has_images:
        try:
            text, label = call_pollinations_free(prompt, expect_json, temperature)
            return {"ok": True, "text": text, "provider": label, "attempts": attempts}
        except Exception as e:
            attempts.append({"provider": "Ücretsiz Bulut AI", "error": str(e)})
    else:
        attempts.append({
            "provider": "Ücretsiz Bulut AI",
            "skipped": True,
            "reason": "Görsel okuma için istemci içi Türkçe OCR yedeğine geçiliyor",
        })

    return {
        "ok": False,
        "needsLocalOcrFallback": has_images,
        "error": "Tüm sunucu yapay zeka sağlayıcıları şu an meşgul veya görsel modu için yerel OCR yedeği gerekiyor.",
        "attempts": attempts,
    }


class AppHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT_DIR, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def _send_json(self, code, obj):
        raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if self.path == "/api/ai/status":
            providers = [
                {"id": "gemini", "name": "Google Gemini", "priority": 1, "serverReady": bool(os.environ.get("GEMINI_API_KEY")), "vision": True},
                {"id": "claude", "name": "Anthropic Claude", "priority": 2, "serverReady": bool(os.environ.get("ANTHROPIC_API_KEY")), "vision": True},
                {"id": "openrouter", "name": "OpenRouter Ücretsiz", "priority": 3, "serverReady": bool(os.environ.get("OPENROUTER_API_KEY")), "vision": True},
                {"id": "groq", "name": "Groq Ücretsiz", "priority": 4, "serverReady": bool(os.environ.get("GROQ_API_KEY")), "vision": True},
                {"id": "openai", "name": "OpenAI", "priority": 5, "serverReady": bool(os.environ.get("OPENAI_API_KEY")), "vision": True},
                {"id": "free-cloud", "name": "Ücretsiz Anahtarsız AI + Yerel Türkçe OCR", "priority": 6, "serverReady": True, "vision": False},
            ]
            return self._send_json(200, {"ok": True, "mode": "local-proxy", "providers": providers})
        return super().do_GET()

    def do_POST(self):
        if self.path == "/api/ai":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                body = json.loads(self.rfile.read(length).decode("utf-8"))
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


if __name__ == "__main__":
    load_dotenv()
    with ReusableTCPServer((HOST, PORT), AppHandler) as httpd:
        print(f"ARSLANOĞLU Eğitim Sistemleri sunucusu çalışıyor: http://{HOST}:{PORT}/", flush=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass
