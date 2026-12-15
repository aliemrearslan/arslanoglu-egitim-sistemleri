// ARSLANOĞLU Eğitim Sistemleri — Çoklu Yapay Zeka Yönlendirici & Otomatik Geçiş Motoru (GitHub Pages + Yerel + Proxy Uyumlu)
// Öncelik Sırası: 1. Google Gemini → 2. Anthropic Claude → 3. OpenRouter Ücretsiz → 4. Groq Ücretsiz → 5. OpenAI → 6. Ücretsiz Bulut AI / Yerel Türkçe OCR
// ARSLANOĞLU YAZILIM & BİLİŞİM SİSTEMLERİ

window.ArslanogluAI = (() => {
  const DEFAULT_PROXY_URL = 'https://arslanoglu-egitim-ai.emre46arslan.workers.dev';
  let lastProviderUsed = 'Cloudflare AI + Çoklu Ağ';
  let serverStatusCache = null;

  function isStaticGithubPages() {
    const h = window.location.hostname || '';
    return h.endsWith('github.io') || window.location.protocol === 'file:';
  }

  function parseJsonResponse(rawText) {
    let text = String(rawText || '').trim();
    text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    try {
      return JSON.parse(text);
    } catch (_) {
      const firstObj = text.indexOf('{');
      const firstArr = text.indexOf('[');
      let start = -1;
      let end = -1;
      if (firstArr !== -1 && (firstObj === -1 || firstArr < firstObj)) {
        start = firstArr;
        end = text.lastIndexOf(']');
      } else if (firstObj !== -1) {
        start = firstObj;
        end = text.lastIndexOf('}');
      }
      if (start !== -1 && end > start) {
        return JSON.parse(text.slice(start, end + 1));
      }
      throw new Error('Yapay zeka yanıtı yapılandırılmış JSON olarak okunamadı.');
    }
  }

  function getOptionalClientKeys() {
    const s = window.ArslanogluStore?.getSettings() || {};
    return {
      gemini: (s.geminiApiKey || '').trim(),
      claude: (s.claudeApiKey || '').trim(),
      openrouter: (s.openrouterApiKey || '').trim(),
      groq: (s.groqApiKey || '').trim(),
      openai: (s.openaiApiKey || '').trim(),
      proxyUrl: (s.proxyUrl || '').trim()
    };
  }

  function splitDataUrl(dataUrl) {
    const m = /^data:([^;]+);base64,(.+)$/i.exec(dataUrl || '');
    return m ? { mimeType: m[1], data: m[2] } : null;
  }

  function getActiveProxyUrl() {
    const keys = getOptionalClientKeys();
    return (keys.proxyUrl || DEFAULT_PROXY_URL).replace(/\/+$/, '');
  }

  async function fetchServerStatus() {
    const proxy = getActiveProxyUrl();
    const statusEndpoint = proxy
      ? proxy + '/status'
      : isStaticGithubPages()
        ? null
        : './api/ai/status';

    if (statusEndpoint) {
      try {
        const res = await fetch(statusEndpoint, { method: 'GET' });
        if (res.ok) {
          serverStatusCache = await res.json();
          return serverStatusCache;
        }
      } catch (_) {}
    }

    serverStatusCache = {
      ok: true,
      mode: isStaticGithubPages() ? 'github-pages' : 'client-direct',
      providers: [
        { id: 'gemini', name: 'Google Gemini', priority: 1, serverReady: false, vision: true },
        { id: 'claude', name: 'Anthropic Claude', priority: 2, serverReady: false, vision: true },
        { id: 'openrouter', name: 'OpenRouter Ücretsiz', priority: 3, serverReady: false, vision: true },
        { id: 'groq', name: 'Groq Ücretsiz', priority: 4, serverReady: false, vision: true },
        { id: 'openai', name: 'OpenAI', priority: 5, serverReady: false, vision: true },
        { id: 'free-cloud', name: 'Ücretsiz Anahtarsız AI + Yerel Türkçe OCR', priority: 6, serverReady: true, vision: false }
      ]
    };
    return serverStatusCache;
  }

  // OpenAI-compatible browser helper (OpenRouter, Groq, OpenAI)
  async function callBrowserOpenAICompat({ url, apiKey, models, label, prompt, images, expectJson, temperature, extraHeaders = {} }) {
    const userContent = images.length
      ? [{ type: 'text', text: prompt }, ...images.map((u) => ({ type: 'image_url', image_url: { url: u } }))]
      : prompt;
    const messages = [
      ...(expectJson ? [{ role: 'system', content: 'Yalnızca geçerli Türkçe JSON döndür; kod bloğu veya ekstra metin ekleme.' }] : []),
      { role: 'user', content: userContent }
    ];

    let lastErr = `${label} yanıt vermedi`;
    for (const model of models) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
            ...extraHeaders
          },
          body: JSON.stringify({ model, messages, temperature })
        });
        if (res.ok) {
          const data = await res.json();
          const text = (data?.choices?.[0]?.message?.content || '').trim();
          if (text) return { text, provider: `${label} (${model})` };
        } else {
          const errData = await res.json().catch(() => ({}));
          lastErr = errData?.error?.message || `HTTP ${res.status}`;
        }
      } catch (e) {
        lastErr = e.message || String(e);
      }
    }
    throw new Error(`${label}: ${lastErr}`);
  }

  // Full 6-Provider Client-Side Failover Chain (runs seamlessly on GitHub Pages!)
  async function directClientFallback({ prompt, images = [], expectJson = true, temperature = 0.5, onStatus }) {
    const keys = getOptionalClientKeys();
    const attempts = [];

    // 1) Google Gemini (1. Öncelik)
    if (keys.gemini) {
      if (onStatus) onStatus('1. Google Gemini bağlanıyor...');
      const parts = [{ text: prompt }];
      images.forEach((url) => {
        const p = splitDataUrl(url);
        if (p) parts.push({ inlineData: p });
      });
      for (const model of ['gemini-2.5-flash', 'gemini-2.0-flash']) {
        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(keys.gemini)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ role: 'user', parts }],
                generationConfig: {
                  temperature,
                  ...(expectJson ? { responseMimeType: 'application/json' } : {})
                }
              })
            }
          );
          if (res.ok) {
            const data = await res.json();
            const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n').trim();
            if (text) return { text, provider: `Google Gemini (${model})`, attempts };
          }
        } catch (e) {
          attempts.push({ provider: `Google Gemini (${model})`, error: e.message });
        }
      }
      if (onStatus) onStatus('Gemini yanıt vermedi → 2. Anthropic Claude deneniyor...');
    }

    // 2) Anthropic Claude (2. Öncelik)
    if (keys.claude) {
      if (onStatus) onStatus('2. Anthropic Claude bağlanıyor...');
      const content = [];
      images.forEach((url) => {
        const p = splitDataUrl(url);
        if (p) {
          content.push({ type: 'image', source: { type: 'base64', media_type: p.mimeType, data: p.data } });
        }
      });
      content.push({ type: 'text', text: prompt });
      for (const model of ['claude-sonnet-4-5-20250929', 'claude-3-5-haiku-20241022']) {
        try {
          const res = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': keys.claude,
              'anthropic-version': '2023-06-01',
              'anthropic-dangerous-direct-browser-access': 'true'
            },
            body: JSON.stringify({
              model,
              max_tokens: 4096,
              temperature,
              ...(expectJson ? { system: 'Yalnızca geçerli Türkçe JSON nesnesi döndür; başka açıklama yazma.' } : {}),
              messages: [{ role: 'user', content }]
            })
          });
          if (res.ok) {
            const data = await res.json();
            const text = (data?.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
            if (text) return { text, provider: `Anthropic Claude (${model})`, attempts };
          }
        } catch (e) {
          attempts.push({ provider: `Anthropic Claude (${model})`, error: e.message });
        }
      }
      if (onStatus) onStatus('Claude yanıt vermedi → 3. OpenRouter Ücretsiz deneniyor...');
    }

    // 3) OpenRouter Free Models (3. Öncelik)
    if (keys.openrouter) {
      if (onStatus) onStatus('3. OpenRouter Ücretsiz bağlanıyor...');
      try {
        const models = images.length
          ? ['google/gemini-2.0-flash-exp:free', 'qwen/qwen2.5-vl-72b-instruct:free']
          : ['google/gemini-2.0-flash-exp:free', 'meta-llama/llama-3.3-70b-instruct:free', 'qwen/qwen-2.5-72b-instruct:free'];
        const out = await callBrowserOpenAICompat({
          url: 'https://openrouter.ai/api/v1/chat/completions',
          apiKey: keys.openrouter,
          models,
          label: 'OpenRouter Ücretsiz',
          prompt,
          images,
          expectJson,
          temperature,
          extraHeaders: { 'HTTP-Referer': window.location.origin, 'X-Title': 'ARSLANOGLU Egitim Sistemleri' }
        });
        return { ...out, attempts };
      } catch (e) {
        attempts.push({ provider: 'OpenRouter Ücretsiz', error: e.message });
      }
    }

    // 4) Groq Free Tier (4. Öncelik)
    if (keys.groq) {
      if (onStatus) onStatus('4. Groq Ücretsiz bağlanıyor...');
      try {
        const models = images.length
          ? ['meta-llama/llama-4-scout-17b-16e-instruct']
          : ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'];
        const out = await callBrowserOpenAICompat({
          url: 'https://api.groq.com/openai/v1/chat/completions',
          apiKey: keys.groq,
          models,
          label: 'Groq Ücretsiz',
          prompt,
          images,
          expectJson,
          temperature
        });
        return { ...out, attempts };
      } catch (e) {
        attempts.push({ provider: 'Groq Ücretsiz', error: e.message });
      }
    }

    // 5) OpenAI (5. Öncelik)
    if (keys.openai) {
      if (onStatus) onStatus('5. OpenAI bağlanıyor...');
      try {
        const out = await callBrowserOpenAICompat({
          url: 'https://api.openai.com/v1/chat/completions',
          apiKey: keys.openai,
          models: ['gpt-4o-mini'],
          label: 'OpenAI',
          prompt,
          images,
          expectJson,
          temperature
        });
        return { ...out, attempts };
      } catch (e) {
        attempts.push({ provider: 'OpenAI', error: e.message });
      }
    }

    // 6) Zero-Key Public Free Cloud AI (text requests)
    if (!images.length) {
      if (onStatus) onStatus('Ücretsiz Bulut AI motoruna geçiliyor...');
      try {
        const fullPrompt = expectJson ? `Yalnızca geçerli Türkçe JSON döndür.\n\n${prompt}` : prompt;
        const res = await fetch('https://text.pollinations.ai/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'openai',
            messages: [{ role: 'user', content: fullPrompt }]
          })
        });
        const raw = (await res.text()).trim();
        if (res.ok && raw && !raw.includes('Free limit reached')) {
          let text = raw;
          try {
            const parsed = JSON.parse(raw);
            if (parsed && Array.isArray(parsed.choices)) {
              text = (parsed.choices[0]?.message?.content || '').trim();
            }
          } catch (_) {}
          if (text) return { text, provider: 'Ücretsiz Bulut AI (Otomatik)', attempts };
        }
      } catch (e) {
        attempts.push({ provider: 'Ücretsiz Bulut AI', error: e.message });
      }
    }

    const err = new Error(
      'Ücretsiz genel yapay zeka havuzu şu an yoğun. Kesintisiz ve hızlı Gemini/Claude kullanımı için Ayarlar (⚙️) → Gelişmiş bölümünden ücretsiz bir Gemini/Groq/OpenRouter anahtarı veya Kurumsal AI Proxy adresi ekleyebilirsiniz.'
    );
    err.needsLocalOcrFallback = images.length > 0;
    err.attempts = attempts;
    throw err;
  }

  // Unified Automatic Failover Request
  async function requestAI({ prompt, images = [], expectJson = true, temperature = 0.5, onStatus }) {
    if (onStatus) onStatus('ARSLANOĞLU Yapay Zeka Ağına bağlanılıyor (1. Gemini → 2. Claude → Ücretsiz Cloudflare AI)...');

    const keys = getOptionalClientKeys();
    // If user entered personal keys locally, try them first; otherwise go straight to our live zero-key Cloudflare Worker!
    const hasPersonalKey = Boolean(keys.gemini || keys.claude || keys.openrouter || keys.groq || keys.openai);
    if (hasPersonalKey) {
      try {
        const direct = await directClientFallback({ prompt, images, expectJson, temperature, onStatus });
        lastProviderUsed = direct.provider;
        return {
          data: expectJson ? parseJsonResponse(direct.text) : direct.text,
          provider: lastProviderUsed,
          attempts: direct.attempts || []
        };
      } catch (_) {}
    }

    const apiEndpoint = getActiveProxyUrl() || (isStaticGithubPages() ? null : './api/ai');

    if (apiEndpoint) {
      try {
        const res = await fetch(apiEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt, images, expectJson, temperature, keys })
        });
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const data = await res.json();
          if (res.ok && data.ok && data.text) {
            lastProviderUsed = data.provider || 'Yapay Zeka';
            if (onStatus) onStatus(`✅ ${lastProviderUsed} ile yanıt alındı.`);
            return {
              data: expectJson ? parseJsonResponse(data.text) : data.text,
              provider: lastProviderUsed,
              attempts: data.attempts || []
            };
          }
          const err = new Error(data.error || 'Yapay zeka sağlayıcısı yanıt vermedi.');
          err.needsLocalOcrFallback = Boolean(data.needsLocalOcrFallback);
          err.fromServerProxy = true;
          err.attempts = data.attempts || [];
          throw err;
        }
      } catch (e) {
        if (e.needsLocalOcrFallback || e.fromServerProxy) throw e;
      }
    }

    const direct = await directClientFallback({ prompt, images, expectJson, temperature, onStatus });
    lastProviderUsed = direct.provider;
    return {
      data: expectJson ? parseJsonResponse(direct.text) : direct.text,
      provider: lastProviderUsed,
      attempts: direct.attempts || []
    };
  }

  // ---------- Image Compression Helper ----------
  function compressImageFile(file, maxDim = 1600, quality = 0.87) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Fotoğraf okunamadı.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Geçersiz görsel dosyası.'));
        img.onload = () => {
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (w > maxDim || h > maxDim) {
            if (w >= h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // ---------- Client-Side Turkish OCR Fallback (Tesseract.js lazy-loaded on demand) ----------
  let tesseractLoadPromise = null;
  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (!tesseractLoadPromise) {
      tesseractLoadPromise = new Promise((resolve, reject) => {
        const sc = document.createElement('script');
        sc.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
        sc.onload = () => (window.Tesseract ? resolve(window.Tesseract) : reject(new Error('OCR yüklenemedi')));
        sc.onerror = () => reject(new Error('Yerel Türkçe OCR kütüphanesi yüklenemedi.'));
        document.head.appendChild(sc);
      });
    }
    return tesseractLoadPromise;
  }

  async function runLocalTurkishOcr(imageDataUrl, onStatus) {
    if (onStatus) onStatus('Yerel Türkçe OCR motoru hazırlanıyor (anahtarsız yedek)...');
    const Tesseract = await loadTesseract();
    const res = await Tesseract.recognize(imageDataUrl, 'tur', {
      logger: (m) => {
        if (m.status === 'recognizing text' && onStatus) {
          onStatus(`Fotoğraf yerel Türkçe OCR ile okunuyor... %${Math.round((m.progress || 0) * 100)}`);
        }
      }
    });
    return (res?.data?.text || '').trim();
  }

  // ---------- Local Turkish Multi-Question Parser ----------
  function parseTurkishMcqText(rawText, optionCount = 4) {
    const text = String(rawText || '').replace(/\r/g, '').trim();
    if (!text) return [];

    const chunks = text.split(/(?:^|\n)\s*(?=\d{1,2}\s*[.)]\s+\S)/g).map((c) => c.trim()).filter(Boolean);
    const questions = [];

    for (const chunk of chunks) {
      const cleaned = chunk.replace(/^\d{1,2}\s*[.)]\s*/, '').trim();
      const optRegex = /(?:^|\n|\s)([A-E])\s*[).]\s+/g;
      const hits = [];
      let m;
      while ((m = optRegex.exec(cleaned)) !== null) {
        hits.push({ key: m[1], start: m.index, textStart: m.index + m[0].length });
      }
      if (hits.length < 3) continue;

      const bodyPart = cleaned.slice(0, hits[0].start).trim();
      const options = { A: '', B: '', C: '', D: '' };
      if (optionCount === 5) options.E = '';

      for (let i = 0; i < hits.length; i++) {
        const cur = hits[i];
        const end = i + 1 < hits.length ? hits[i + 1].start : cleaned.length;
        const val = cleaned.slice(cur.textStart, end).replace(/\s+/g, ' ').trim();
        if (['A', 'B', 'C', 'D', 'E'].includes(cur.key) && !options[cur.key]) {
          options[cur.key] = val;
        }
      }

      if (!options.A && !options.B) continue;

      const paras = bodyPart.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
      let passage = '';
      let stem = bodyPart;
      if (paras.length >= 2) {
        stem = paras.pop();
        passage = paras.join('\n\n');
      }

      questions.push({ passage, stem, options, answer: '', solution: '' });
    }

    return questions;
  }

  // ---------- Automatic Bounding-Box Cropper for Figures/Diagrams/Graphs ----------
  function cropNormalizedBox(imageDataUrl, box) {
    return new Promise((resolve) => {
      if (!imageDataUrl || !Array.isArray(box) || box.length !== 4) return resolve('');
      const nums = box.map((n) => Number(n));
      if (nums.some((n) => !Number.isFinite(n))) return resolve('');

      // Support either 0..1000 or 0..1 normalized coordinates
      const scaleMax = Math.max(...nums) <= 1.05 ? 1 : 1000;
      let [ymin, xmin, ymax, xmax] = nums.map((n) => Math.max(0, Math.min(1, n / scaleMax)));
      if (ymax <= ymin || xmax <= xmin) return resolve('');

      const bw = xmax - xmin;
      const bh = ymax - ymin;
      // Ignore tiny noise or full-page boxes
      if (bw < 0.05 || bh < 0.04 || (bw > 0.92 && bh > 0.85)) return resolve('');

      // Add gentle 1.5% breathing padding so graph axes & labels never clip
      xmin = Math.max(0, xmin - 0.015);
      ymin = Math.max(0, ymin - 0.015);
      xmax = Math.min(1, xmax + 0.015);
      ymax = Math.min(1, ymax + 0.015);

      const img = new Image();
      img.onerror = () => resolve('');
      img.onload = () => {
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        const sx = Math.round(xmin * iw);
        const sy = Math.round(ymin * ih);
        const sw = Math.max(24, Math.round((xmax - xmin) * iw));
        const sh = Math.max(24, Math.round((ymax - ymin) * ih));

        const maxOut = 900;
        const ratio = sw > maxOut ? maxOut / sw : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(sw * ratio);
        canvas.height = Math.round(sh * ratio);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.9));
      };
      img.src = imageDataUrl;
    });
  }

  // ---------- High-Level Capabilities ----------
  async function generateQuestions({
    subject,
    topic,
    level,
    optionCount = 4,
    difficulty = 'Orta',
    count = 6,
    extraNotes = '',
    includeAnswers = true,
    onStatus
  }) {
    const optKeys = optionCount === 5 ? 'A, B, C, D, E' : 'A, B, C, D';
    const optSchema = optionCount === 5
      ? '{"A": "...", "B": "...", "C": "...", "D": "...", "E": "..."}'
      : '{"A": "...", "B": "...", "C": "...", "D": "..."}';

    const prompt = `Sen Türkiye MEB müfredatına ve ÖSYM/LGS soru standartlarına tam hakim, deneyimli bir öğretmen ve soru yazarısın.

Aşağıdaki kriterlere göre TAM ${count} adet özgün, bilimsel olarak doğru, imla ve noktalama kurallarına uygun çoktan seçmeli Türkçe soru hazırla:
- Ders: ${subject}
- Konu / Kazanım: ${topic}
- Sınıf / Sınav Seviyesi: ${level}
- Zorluk Düzeyi: ${difficulty}
- Şık Sayısı: ${optionCount} (${optKeys})
${extraNotes ? `- Öğretmenin Ek İsteği: ${extraNotes}` : ''}

Kurallar:
1. Sorular soru bankası kalitesinde ve tek bir kesin doğru cevabı olacak şekilde hazırlanmalıdır.
2. Doğru cevapları şıklara (${optKeys}) dengeli dağıt.
3. Paragraf veya I-II-III öncülleri "passage" alanına; soru cümlesini "stem" alanına koy. Paragraf yoksa "passage" boş "" olsun.
4. Şıkların başına tekrar "A)" yazma.
5. ${includeAnswers ? 'Her soru için doğru şıkkı ("answer"), konu/kazanım başlığını ("topicTag"), öğrenciye konuyu öğreten 2 cümlelik ders notunu ("conceptNote") ve doğru şıkkın neden doğru / çeldiricilerin neden yanlış olduğunu anlatan adım adım çözümü ("solution") mutlaka doldur.' : '"answer", "topicTag", "conceptNote" ve "solution" alanlarını boş "" bırak.'}

Yalnızca şu JSON şemasında yanıt ver:
{
  "questions": [
    {
      "passage": "",
      "stem": "Soru kökü",
      "options": ${optSchema},
      "answer": "${includeAnswers ? 'A' : ''}",
      "topicTag": "${includeAnswers ? 'Konu / Kazanım Başlığı' : ''}",
      "conceptNote": "${includeAnswers ? 'Öğrenciye konuyu hatırlatan kısa ders notu' : ''}",
      "solution": "${includeAnswers ? 'Adım adım öğretici çözüm ve şık analizi' : ''}"
    }
  ]
}`;

    const res = await requestAI({ prompt, expectJson: true, temperature: 0.55, onStatus });
    const list = Array.isArray(res.data) ? res.data : res.data?.questions;
    if (!Array.isArray(list) || !list.length) {
      throw new Error('Yapay zeka soru listesi oluşturamadı. Konuyu daha açık yazıp tekrar deneyin.');
    }
    return { questions: list, provider: res.provider };
  }

  async function generateQuestionsFromTextbook({
    bookTitle,
    subject,
    level,
    startPage,
    endPage,
    textContent,
    pageImages = [],
    optionCount = 4,
    difficulty = 'Orta',
    count = 6,
    focusTopic = '',
    includeAnswers = true,
    onStatus
  }) {
    const optKeys = optionCount === 5 ? 'A, B, C, D, E' : 'A, B, C, D';
    const optSchema = optionCount === 5
      ? '{"A": "...", "B": "...", "C": "...", "D": "...", "E": "..."}'
      : '{"A": "...", "B": "...", "C": "...", "D": "..."}';

    const finalText = String(textContent || '').trim();
    const imagesToSend = pageImages || [];

    const buildPrompt = (sourceText) => `Sen Türkiye MEB müfredatına hakim uzman bir öğretmen ve soru bankası yazarısın.
Aşağıda "${bookTitle}" adlı ders kitabının ${startPage}-${endPage}. sayfalarından alınan içerik verilmiştir.

Yalnızca bu ders kitabı içeriğine ve kazanımlarına dayanarak TAM ${count} adet özgün, öğretici çoktan seçmeli Türkçe soru hazırla:
- Ders: ${subject || 'Kitap Dersi'}
- Sınıf / Seviye: ${level || 'Genel'}
- Zorluk: ${difficulty}
- Şık Sayısı: ${optionCount} (${optKeys})
${focusTopic ? `- Özellikle Odaklanılacak Alt Konu: ${focusTopic}` : ''}

Kurallar:
1. Sorular doğrudan kitap metnindeki kavramlar, örnekler, tanımlar ve bilgilerden çıkarılmalıdır; metin dışı uydurma bilgi olmasın.
2. Doğru cevapları şıklara (${optKeys}) dengeli dağıt.
3. Gerekli alıntı/öncülleri "passage", asıl soru cümlesini "stem" alanına koy. Şıkların başına tekrar "A)" yazma.
4. ${includeAnswers ? 'Her soru için kesin doğru şıkkı ("answer"), konu başlığını ("topicTag"), kitaptaki bilgiyi öğrenciye ders notu gibi özetleyen "conceptNote" alanını ve adım adım "solution" çözümünü doldur.' : '"answer", "topicTag", "conceptNote" ve "solution" alanlarını boş "" bırak.'}

${sourceText ? `DERS KİTABI İÇERİĞİ (Sayfa ${startPage}-${endPage}):\n"""\n${sourceText.slice(0, 15000)}\n"""` : 'Ders kitabı sayfaları ekli görsellerdedir; görsellerdeki metin ve bilgilerden soruları oluştur.'}

Yalnızca şu JSON formatında yanıt ver:
{
  "questions": [
    {
      "passage": "",
      "stem": "Soru kökü",
      "options": ${optSchema},
      "answer": "${includeAnswers ? 'A' : ''}",
      "topicTag": "${includeAnswers ? 'Konu Başlığı' : ''}",
      "conceptNote": "${includeAnswers ? 'Öğrenciye konuyu özetleyen ders notu' : ''}",
      "solution": "${includeAnswers ? 'Adım adım çözüm açıklaması' : ''}"
    }
  ]
}`;

    try {
      const res = await requestAI({
        prompt: buildPrompt(finalText),
        images: imagesToSend,
        expectJson: true,
        temperature: 0.5,
        onStatus
      });
      const list = Array.isArray(res.data) ? res.data : res.data?.questions;
      if (!Array.isArray(list) || !list.length) {
        throw new Error('Kitap içeriğinden soru oluşturulamadı.');
      }
      return { questions: list, provider: res.provider };
    } catch (err) {
      if (err.needsLocalOcrFallback && imagesToSend.length > 0) {
        let ocrCombined = '';
        for (let i = 0; i < imagesToSend.length; i++) {
          const txt = await runLocalTurkishOcr(imagesToSend[i], (m) =>
            onStatus && onStatus(`Taranmış kitap sayfası ${i + 1}/${imagesToSend.length}: ${m}`)
          );
          if (txt) ocrCombined += `\n--- SAYFA ${startPage + i} ---\n${txt}\n`;
        }
        if (ocrCombined.trim().length < 40) {
          throw new Error('Taranmış kitap sayfalarından okunabilir metin çıkarılamadı.');
        }
        const res = await requestAI({
          prompt: buildPrompt(ocrCombined),
          images: [],
          expectJson: true,
          temperature: 0.5,
          onStatus
        });
        const list = Array.isArray(res.data) ? res.data : res.data?.questions;
        if (!Array.isArray(list) || !list.length) {
          throw new Error('Kitap içeriğinden soru oluşturulamadı.');
        }
        return { questions: list, provider: `Yerel Türkçe OCR + ${res.provider}` };
      }
      throw err;
    }
  }

  // ---------- Smart Vertical Gutter Detector + Scanner Contrast Enhancement ----------
  function detectTwoColumnGutter(img) {
    // Downscale onto a fast 320px analysis canvas and check vertical whitespace band in middle 38%..62%
    const aw = 320;
    const ah = Math.max(120, Math.round((img.naturalHeight || img.height) * (aw / (img.naturalWidth || img.width))));
    const c = document.createElement('canvas');
    c.width = aw;
    c.height = ah;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, aw, ah);
    ctx.drawImage(img, 0, 0, aw, ah);
    const data = ctx.getImageData(0, 0, aw, ah).data;

    const yStart = Math.round(ah * 0.14);
    const yEnd = Math.round(ah * 0.88);
    const rows = Math.max(1, yEnd - yStart);

    // Measure paper brightness baseline (top 20% brightest samples)
    let sumBright = 0;
    let cntBright = 0;
    for (let y = yStart; y < yEnd; y += 4) {
      for (let x = 0; x < aw; x += 4) {
        const idx = (y * aw + x) * 4;
        const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        if (lum > 180) { sumBright += lum; cntBright++; }
      }
    }
    const paperLum = cntBright > 20 ? sumBright / cntBright : 235;
    const inkThreshold = Math.max(115, paperLum - 48);

    // Count ink density per column x
    const inkRatio = new Float32Array(aw);
    for (let x = 0; x < aw; x++) {
      let dark = 0;
      for (let y = yStart; y < yEnd; y++) {
        const idx = (y * aw + x) * 4;
        const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        if (lum < inkThreshold) dark++;
      }
      inkRatio[x] = dark / rows;
    }

    // Verify there is substantial ink on BOTH left (10%..36%) and right (64%..90%) sides
    let leftInk = 0, rightInk = 0;
    for (let x = Math.round(aw * 0.1); x < Math.round(aw * 0.36); x++) leftInk += inkRatio[x];
    for (let x = Math.round(aw * 0.64); x < Math.round(aw * 0.9); x++) rightInk += inkRatio[x];
    if (leftInk < 0.8 || rightInk < 0.8) return null;

    // Look for a clean vertical whitespace band (width >= 2% of page) near center (38%..62%)
    // Allow a 1-2px vertical divider line right in the middle of the gutter
    const xMin = Math.round(aw * 0.38);
    const xMax = Math.round(aw * 0.62);
    const bandHalf = 3; // 7px window (~2.2% of page width)
    let bestX = -1;
    let bestScore = Infinity;

    for (let x = xMin; x <= xMax; x++) {
      // Ignore the single darkest 1px line inside the band (center vertical rule)
      let bandVals = [];
      for (let dx = -bandHalf; dx <= bandHalf; dx++) {
        bandVals.push(inkRatio[x + dx]);
      }
      bandVals.sort((a, b) => a - b);
      // Average of the cleanest 5 of 7 columns (ignores a 1-2px divider line)
      const avgClean = (bandVals[0] + bandVals[1] + bandVals[2] + bandVals[3] + bandVals[4]) / 5;
      if (avgClean < bestScore) {
        bestScore = avgClean;
        bestX = x;
      }
    }

    // True 2-column gutter has < 1.5% ink across the whitespace band!
    if (bestX !== -1 && bestScore < 0.015) {
      return bestX / aw;
    }
    return null;
  }

  // ---------- Horizontal Whitespace Question-Band Segmenter (prevents vertical squash!) ----------
  function segmentSliceIntoQuestionBands(sliceCanvas, colLabel) {
    const sw = sliceCanvas.width;
    const sh = sliceCanvas.height;
    // If slice is already compact (aspect ratio <= 1.25), keep as a single ultra-sharp question block
    if (sh <= sw * 1.25) {
      return [{ dataUrl: sliceCanvas.toDataURL('image/jpeg', 0.92), label: colLabel }];
    }

    // Measure horizontal ink density per row on a fast analysis pass
    const ctx = sliceCanvas.getContext('2d', { willReadFrequently: true });
    const imgData = ctx.getImageData(0, 0, sw, sh).data;

    // Sample paper baseline
    let sumB = 0, cntB = 0;
    for (let y = 0; y < sh; y += 6) {
      for (let x = 0; x < sw; x += 6) {
        const i = (y * sw + x) * 4;
        const lum = 0.299 * imgData[i] + 0.587 * imgData[i + 1] + 0.114 * imgData[i + 2];
        if (lum > 180) { sumB += lum; cntB++; }
      }
    }
    const paperLum = cntB > 20 ? sumB / cntB : 235;
    const inkThresh = Math.max(115, paperLum - 46);

    const rowInk = new Float32Array(sh);
    for (let y = 0; y < sh; y++) {
      let dark = 0;
      for (let x = 4; x < sw - 4; x += 2) {
        const i = (y * sw + x) * 4;
        const lum = 0.299 * imgData[i] + 0.587 * imgData[i + 1] + 0.114 * imgData[i + 2];
        if (lum < inkThresh) dark++;
      }
      rowInk[y] = dark / Math.max(1, (sw - 8) / 2);
    }

    // Detect clean whitespace gaps (consecutive rows with < 0.8% ink, min height >= 12px)
    const gaps = [];
    let gapStart = -1;
    for (let y = 0; y < sh; y++) {
      if (rowInk[y] < 0.008) {
        if (gapStart === -1) gapStart = y;
      } else {
        if (gapStart !== -1 && y - gapStart >= 12) {
          gaps.push({ mid: Math.round((gapStart + y) / 2), height: y - gapStart });
        }
        gapStart = -1;
      }
    }

    // Target readable crop height ~ 0.95 * sw (roughly 1–2 questions max per crisp square tile!)
    const targetH = Math.max(380, Math.round(sw * 1.05));
    const minBandH = Math.max(220, Math.round(sw * 0.45));
    const cuts = [0];
    let lastCut = 0;

    while (sh - lastCut > targetH * 1.18) {
      const idealY = lastCut + targetH;
      // Find the widest real whitespace gap within [lastCut + minBandH .. idealY + targetH*0.25]
      const searchMin = lastCut + minBandH;
      const searchMax = Math.min(sh - 120, Math.round(idealY + targetH * 0.25));
      let bestGap = null;
      let bestScore = -1;
      for (const g of gaps) {
        if (g.mid >= searchMin && g.mid <= searchMax) {
          // Prefer taller gaps (true gaps between questions) near idealY
          const distPenalty = Math.abs(g.mid - idealY) / targetH;
          const score = g.height - distPenalty * 14;
          if (score > bestScore) {
            bestScore = score;
            bestGap = g;
          }
        }
      }

      if (bestGap) {
        cuts.push(bestGap.mid);
        lastCut = bestGap.mid;
      } else {
        // Fallback: safe overlap cut if no wide gap found
        cuts.push(idealY);
        lastCut = idealY - Math.round(targetH * 0.12);
      }
    }
    cuts.push(sh);

    const bands = [];
    for (let i = 0; i < cuts.length - 1; i++) {
      const y0 = Math.max(0, cuts[i] - (i > 0 ? 14 : 0));
      const y1 = Math.min(sh, cuts[i + 1] + (i < cuts.length - 2 ? 14 : 0));
      const bh = y1 - y0;
      if (bh < 80) continue;

      // Skip blank header/footer strips with almost no ink
      let bandInkSum = 0;
      for (let y = y0; y < y1; y += 3) bandInkSum += rowInk[y];
      if (bandInkSum / Math.max(1, bh / 3) < 0.008) continue;

      const bc = document.createElement('canvas');
      bc.width = sw;
      bc.height = bh;
      const bctx = bc.getContext('2d');
      bctx.fillStyle = '#ffffff';
      bctx.fillRect(0, 0, sw, bh);
      bctx.drawImage(sliceCanvas, 0, y0, sw, bh, 0, 0, sw, bh);
      bands.push({
        dataUrl: bc.toDataURL('image/jpeg', 0.92),
        label: `${colLabel} • Bölüm ${bands.length + 1}`
      });
    }

    return bands.length ? bands : [{ dataUrl: sliceCanvas.toDataURL('image/jpeg', 0.92), label: colLabel }];
  }

  function prepareVisionSlices(imageDataUrl, layoutMode = 'auto') {
    return new Promise((resolve) => {
      const img = new Image();
      img.onerror = () => resolve([{ dataUrl: imageDataUrl, label: 'Tam Sayfa', xOffset: 0, xScale: 1 }]);
      img.onload = () => {
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;

        const makeCanvasSlice = (sx, sw, maxW = 1200) => {
          const ratio = Math.min(1, maxW / sw);
          const cw = Math.max(60, Math.round(sw * ratio));
          const ch = Math.max(60, Math.round(ih * ratio));
          const canvas = document.createElement('canvas');
          canvas.width = cw;
          canvas.height = ch;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, cw, ch);
          try {
            ctx.filter = 'contrast(1.16) brightness(1.03)';
          } catch (_) {}
          ctx.drawImage(img, sx, 0, sw, ih, 0, 0, cw, ch);
          return canvas;
        };

        let splitRatio = null;
        if (layoutMode === 'two-col' && iw >= 520) {
          splitRatio = detectTwoColumnGutter(img) || 0.5;
        } else if (layoutMode === 'auto' && iw >= 520 && iw / ih > 0.55) {
          splitRatio = detectTwoColumnGutter(img);
        }

        const resultBands = [];
        if (splitRatio !== null) {
          const pad = 0.015;
          const leftW = Math.round(iw * Math.min(0.65, splitRatio + pad));
          const rightX = Math.round(iw * Math.max(0.35, splitRatio - pad));
          const rightW = iw - rightX;

          const leftCanvas = makeCanvasSlice(0, leftW, 1100);
          const rightCanvas = makeCanvasSlice(rightX, rightW, 1100);
          resultBands.push(...segmentSliceIntoQuestionBands(leftCanvas, 'Sol Sütun'));
          resultBands.push(...segmentSliceIntoQuestionBands(rightCanvas, 'Sağ Sütun'));
        } else {
          const fullCanvas = makeCanvasSlice(0, iw, 1300);
          resultBands.push(...segmentSliceIntoQuestionBands(fullCanvas, 'Sayfa'));
        }
        resolve(resultBands);
      };
      img.src = imageDataUrl;
    });
  }

  // ---------- Bulletproof Delimited Parser (never breaks on Turkish quotes or newlines!) ----------
  function parseDelimitedQuestions(rawText, optionCount = 4) {
    const text = String(rawText || '').replace(/\r/g, '').trim();
    if (!text) return [];

    // 1) Primary: ===SORU=== delimited blocks (accepts both ASCII and Turkish O/Ö, I/İ, C/Ç, U/Ü field headers!)
    if (/===\s*SORU/i.test(text)) {
      const blocks = text.split(/===\s*SORU[^=\n]*===/i).map((b) => b.trim()).filter(Boolean);
      const headerStop =
        '(?:MET[Iİ]N|PARAGRAF|G[OÖ]RSEL_VAR|G[OÖ]RSEL_A[CÇ]IKLAMA|G[OÖ]RSEL_KUTU|K[OÖ]K|SORU_K[OÖ]K[UÜ]|A|B|C|D|E)';
      const out = [];
      for (const blk of blocks) {
        const readField = (pattern) => {
          const re = new RegExp(
            `(?:^|\\n)\\s*(?:${pattern})\\s*:\\s*([\\s\\S]*?)(?=\\n\\s*${headerStop}\\s*:|$)`,
            'i'
          );
          const m = blk.match(re);
          return m ? m[1].trim() : '';
        };

        const stripMetaLeaks = (val) =>
          String(val || '')
            .replace(/^\s*G[OÖ]RSEL_(?:VAR|KUTU|A[CÇ]IKLAMA)\s*:.*$/gim, '')
            .replace(/\n{3,}/g, '\n\n')
            .trim();

        let passage = stripMetaLeaks(readField('MET[Iİ]N|PARAGRAF')).replace(/^YOK$/i, '').trim();
        let stem = stripMetaLeaks(readField('K[OÖ]K|SORU_K[OÖ]K[UÜ]')).replace(/^YOK$/i, '').trim();
        const gorselVarRaw = readField('G[OÖ]RSEL_VAR');
        const hasVisual = /^evet|true|var$/i.test(gorselVarRaw);
        const visualDescription = readField('G[OÖ]RSEL_A[CÇ]IKLAMA').replace(/^YOK$/i, '').trim();
        const boxRaw = readField('G[OÖ]RSEL_KUTU');
        let visualBox = null;
        const boxNums = boxRaw.match(/\d+(?:\.\d+)?/g);
        if (boxNums && boxNums.length === 4) {
          visualBox = boxNums.map(Number);
        }

        // If Vision put passage + question stem together under METIN and left KOK blank, split cleanly!
        if (!stem && passage) {
          const lines = passage.split('\n').map((l) => l.trim()).filter(Boolean);
          if (lines.length >= 2 && /(\?|hangisi|hangisinde|söylenemez|ulaşılamaz|çıkarılamaz|değildir)\.?$/i.test(lines[lines.length - 1])) {
            stem = lines.pop();
            passage = lines.join('\n');
          } else {
            stem = passage;
            passage = '';
          }
        }

        const options = {
          A: stripMetaLeaks(readField('A')).replace(/^[A]\s*[).]\s*/, '').trim(),
          B: stripMetaLeaks(readField('B')).replace(/^[B]\s*[).]\s*/, '').trim(),
          C: stripMetaLeaks(readField('C')).replace(/^[C]\s*[).]\s*/, '').trim(),
          D: stripMetaLeaks(readField('D')).replace(/^[D]\s*[).]\s*/, '').trim()
        };
        const optE = stripMetaLeaks(readField('E')).replace(/^[E]\s*[).]\s*/, '').trim();
        if (optE && !/^YOK$/i.test(optE)) options.E = optE;

        const filledOpts = ['A', 'B', 'C', 'D', 'E'].filter((k) => options[k]).length;
        if ((stem || passage) && filledOpts >= 2) {
          out.push({
            passage,
            stem,
            hasVisual,
            visualBox,
            visualDescription,
            options,
            answer: '',
            topicTag: '',
            conceptNote: '',
            solution: ''
          });
        }
      }
      if (out.length) return out;
    }

    // 2) Fallback: JSON if model emitted JSON anyway
    try {
      const parsed = parseJsonResponse(text);
      const list = Array.isArray(parsed) ? parsed : parsed?.questions;
      if (Array.isArray(list) && list.length) return list;
    } catch (_) {}

    // 3) Fallback: Turkish numbered MCQ parser
    return parseTurkishMcqText(text, optionCount);
  }

  // ---------- Stage 2: Llama 3.3 70B Lossless Structural Parser & Turkish OCR Proofreader ----------
  async function structureVerbatimSliceText(rawText, optionCount = 4, onStatus) {
    const cleanRaw = String(rawText || '').trim();
    if (cleanRaw.length < 20) return [];

    const optKeys = optionCount === 5 ? 'A, B, C, D, E' : 'A, B, C, D';
    const optSchema = optionCount === 5
      ? '{"A":"","B":"","C":"","D":"","E":""}'
      : '{"A":"","B":"","C":"","D":""}';

    const prompt = `Aşağıda bir TÜRKÇE test/soru bankası fotoğrafından satır satır okunmuş HAM METİN bulunmaktadır.
Görevin: Bu metindeki TÜM çoktan seçmeli soruları TEK BİR KELİME, MADDE VEYA SAYI BİLE SİLMEDEN yapılandırılmış JSON dizisine ayırmaktır.

KESİN VE TAVİZSİZ KURALLAR:
1. HİÇBİR ŞEYİ SİLME, ÖZETLEME VEYA KISALTMA!
   - Sorunun başındaki üst açıklama, kutu içi bilgiler, tablo satırları, 1., 2., 3., 4. (veya I., II., III., IV.) sıralı maddeler VE altındaki kural/puanlama açıklamalarının (ör. "her doğru cevap için +10, yanlış için -5 puan...") TAMAMINI satır düzenini koruyarak "passage" alanına koy!
   - Yalnızca sorunun en dışındaki ana soru numarasını (ör. sorunun en başındaki "2. ") kaldır; sorunun İÇİNDEN geçen "1., 2., 3., 4." maddelerine ASLA DOKUNMA!
2. SORU KÖKÜNÜ ("stem") EKSİKSİZ AL:
   - En alttaki asıl soru cümlesinin TAMAMINI (ör. "Buna göre bu işaretlemeler değerlendirildiğinde öğrencinin toplam puanı kaç olacaktır?" veya "Aşağıdakilerden hangisi...") tek kelime eksiltmeden "stem" alanına koy!
   - Soru açıklamasını/puanlama kuralını "stem" ile karıştırma: açıklama/puanlama "passage"ın son paragrafı olsun, asıl soru soran son cümle "stem" olsun!
3. ŞIKLAR (${optKeys}):
   - Tüm şıkları eksiksiz al; şık metninin başına tekrar "A)" yazma.
4. SADECE AÇIK OCR HARF HATALARINI DÜZELT:
   - Bozuk Türkçe karakterleri (ğ, ü, ş, ı, İ, ö, ç) düzelt; asla İngilizce kelime bırakma.
   - ANCAK soru "yazım yanlışı / imla / noktalama" soruyorsa şıklardaki kasıtlı yazım/noktalama hatalarına ASLA DOKUNMA!
5. Eğer ham metinde "[GÖRSEL: ...]" notu varsa o soruda "hasVisual": true ve "visualDescription" alanını doldur.
6. Kenardan yarım kalmış eksik başka sütun kırıntılarını soru olarak alma.

HAM METİN:
"""
${cleanRaw.slice(0, 15000)}
"""

Yalnızca geçerli JSON döndür:
{
  "questions": [
    {
      "passage": "Varsa üst açıklama + tüm 1-2-3-4 / I-II-III maddeleri + puanlama/kural bilgisi (yoksa boş string)",
      "stem": "En alttaki eksiksiz soru cümlesi",
      "hasVisual": false,
      "visualDescription": "",
      "options": ${optSchema}
    }
  ]
}`;

    try {
      const res = await requestAI({
        prompt,
        images: [],
        expectJson: true,
        temperature: 0.05,
        onStatus
      });
      const list = Array.isArray(res.data) ? res.data : res.data?.questions;
      if (Array.isArray(list) && list.length) {
        return list.map((q) => ({
          passage: String(q.passage || '').trim(),
          stem: String(q.stem || '').trim(),
          hasVisual: Boolean(q.hasVisual),
          visualDescription: String(q.visualDescription || '').trim(),
          options: q.options || { A: '', B: '', C: '', D: '' },
          answer: '',
          topicTag: '',
          conceptNote: '',
          solution: ''
        }));
      }
    } catch (_) {}

    // Backup local parser if 70B JSON parse fails
    return parseTurkishMcqText(cleanRaw, optionCount);
  }

  // ---------- Single-Question High-Precision Extractor (for Step-by-Step Interactive Wizard!) ----------
  async function extractSingleQuestionFromCrop({ croppedDataUrl, sourcePageDataUrl, optionCount = 4, onStatus }) {
    if (!croppedDataUrl) throw new Error('Önce soru alanını seçin.');

    // Enhance crop contrast for maximum Turkish character sharpness
    const enhancedUrl = await new Promise((resolve) => {
      const img = new Image();
      img.onerror = () => resolve(croppedDataUrl);
      img.onload = () => {
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        const ratio = Math.min(1, 1300 / Math.max(iw, ih));
        const c = document.createElement('canvas');
        c.width = Math.max(40, Math.round(iw * ratio));
        c.height = Math.max(40, Math.round(ih * ratio));
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, c.width, c.height);
        try { ctx.filter = 'contrast(1.16) brightness(1.03)'; } catch (_) {}
        ctx.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.92));
      };
      img.src = croppedDataUrl;
    });

    if (onStatus) onStatus('1. Aşama: Seçili soru kelimesi kelimesine okunuyor...');
    const verbatimPrompt = `Bu görüntüde YALNIZCA TEK BİR TÜRKÇE ÇOKTAN SEÇMELİ SORU bulunmaktadır.
Görüntüdeki TÜM Türkçe yazıları yukarıdan aşağıya doğru, HİÇBİR SATIRI, 1-2-3-4 / I-II-III-IV MADDESİNİ, PARANTEZ İÇİ HARFİ ((D), (Y)), PUANLAMA KURALINI (+10, -5), TABLO BİLGİSİNİ VE EN ALTTAKİ KOYU YAZILI SORU CÜMLESİNİ ATLAMADAN KELİMESİ KELİMESİNE düz metin olarak yaz.
Asla özetleme yapma, asla İngilizce kelime uydurma, sadece fotoğrafta gördüğün her kelimeyi ve şıkkı (A, B, C, D${optionCount === 5 ? ', E' : ''}) eksiksiz aktar.
Soruda resim, grafik veya şekil varsa o kısma [GÖRSEL: kısa açıklama] notu ekle.`;

    let rawTranscript = '';
    let provider = '';
    try {
      const res = await requestAI({
        prompt: verbatimPrompt,
        images: [enhancedUrl],
        expectJson: false,
        temperature: 0.0,
        onStatus
      });
      rawTranscript = String(res.data || '').trim();
      provider = res.provider;
    } catch (err) {
      if (err.needsLocalOcrFallback) {
        rawTranscript = await runLocalTurkishOcr(enhancedUrl, onStatus);
        provider = 'Yerel Türkçe OCR';
      } else {
        throw err;
      }
    }

    if (rawTranscript.length < 15) {
      throw new Error('Seçilen alanda okunabilir soru metni bulunamadı. Çerçeveyi sorunun tamamını kapsayacak şekilde genişletin.');
    }

    if (onStatus) onStatus('2. Aşama: Soru kayıpsız olarak metin, soru kökü ve şıklara ayrılıyor...');
    const structured = await structureVerbatimSliceText(rawTranscript, optionCount, onStatus);
    if (!structured.length) {
      throw new Error('Seçili alandan çoktan seçmeli soru ayrıştırılamadı. Şıkların (A-D) çerçeve içinde olduğundan emin olun.');
    }

    const q = {
      ...structured[0],
      sourcePageDataUrl: sourcePageDataUrl || croppedDataUrl,
      rawTranscript
    };
    return { question: q, provider: provider || lastProviderUsed };
  }

  async function extractBulkQuestionsFromPages({
    pages,
    optionCount = 4,
    includeAnswers = false,
    layoutMode = 'auto',
    onQuestionReady,
    onStatus
  }) {
    if (!pages || !pages.length) {
      throw new Error('Lütfen en az bir soru sayfası fotoğrafı veya PDF yükleyin.');
    }

    const allExtracted = [];
    let usedProvider = '';

    for (let i = 0; i < pages.length; i++) {
      const page = pages[i];
      const pageLabel = `Sayfa ${i + 1}/${pages.length}`;
      let pageQuestions = [];
      const pageSeenKeys = new Set();

      // Fast path for digital PDFs with clean selectable text
      const digitalText = (page.text || '').trim();
      if (digitalText.length >= 180) {
        if (onStatus) onStatus(`${pageLabel}: PDF metni kayıpsız yapılandırılıyor...`);
        const structured = await structureVerbatimSliceText(digitalText, optionCount, (m) =>
          onStatus && onStatus(`${pageLabel}: ${m}`)
        );
        if (structured.length >= 1) {
          pageQuestions = structured.map((q) => ({ ...q, sourcePageDataUrl: page.imageDataUrl || '' }));
          usedProvider = 'PDF Metin Okuyucu + 70B Yapılandırıcı';
        }
      }

      if (!pageQuestions.length && page.imageDataUrl) {
        // Smart auto-gutter detection + scanner contrast boost
        const slices = await prepareVisionSlices(page.imageDataUrl, layoutMode);

        for (let sIdx = 0; sIdx < slices.length; sIdx++) {
          const slice = slices[sIdx];
          const sliceLabel = slices.length > 1 ? `${pageLabel} — ${slice.label}` : pageLabel;

          // STAGE 1: Pure Verbatim Line-by-Line Vision Transcription (ZERO tag/JSON juggling -> ZERO dropped lines!)
          if (onStatus) onStatus(`${sliceLabel} satır satır okunuyor (1. Aşama — Saf Görsel Okuma)...`);
          const verbatimPrompt = `Bu görüntü bir TÜRKÇE test/soru sayfasının ${slices.length > 1 ? slice.label.toUpperCase() + ' kısmıdır' : 'tamamıdır'}.
Görevin YALNIZCA görüntüde gözünün gördüğü TÜM TÜRKÇE YAZILARI yukarıdan aşağıya doğru, satır satır, KELİMESİ KELİMESİNE düz metin olarak yazmaktır.

KESİN KURALLAR:
1. HİÇBİR SATIRI, MADDEYİ (1, 2, 3, 4 veya I, II, III, IV), PARANTEZ İÇİ HARFİ ((D), (Y)), SAYIYI (+10, -5), TABLO HÜCRESİNİ VEYA EN ALTTAKİ KOYU YAZILI SORU CÜMLESİNİ ATLAMA!
2. Özetleme yapma, sınıflandırma yapma, yorum ekleme, JSON yazma — yalnızca fotoğrafta yazan her kelimeyi ve şıkkı (A, B, C, D${optionCount === 5 ? ', E' : ''}) aynen aktar.
3. Asla İngilizce kelime uydurma; yalnızca görüntüdeki gerçek Türkçe yazıları yaz.
4. Bir sorunun içinde resim, grafik, harita veya şekil varsa o yere tek satır [GÖRSEL: şeklin kısa açıklaması] yaz.
5. Kenardan yarım kesilmiş başka sütuna ait eksik harf parçalarını yazma.`;

          let rawTranscript = '';
          try {
            const res = await requestAI({
              prompt: verbatimPrompt,
              images: [slice.dataUrl],
              expectJson: false,
              temperature: 0.0,
              onStatus: (m) => onStatus && onStatus(`${sliceLabel}: ${m}`)
            });
            usedProvider = res.provider;
            rawTranscript = String(res.data || '').trim();
          } catch (err) {
            if (err.needsLocalOcrFallback) {
              rawTranscript = await runLocalTurkishOcr(slice.dataUrl, (m) =>
                onStatus && onStatus(`${sliceLabel}: ${m}`)
              );
              usedProvider = 'Yerel Türkçe OCR';
            } else {
              throw err;
            }
          }

          if (rawTranscript.length >= 25) {
            // STAGE 2: 70B Lossless Structural Parsing (preserves 100% of items, scoring rules & full bottom stem!)
            if (onStatus) onStatus(`${sliceLabel} kayıpsız yapılandırılıyor (2. Aşama — 70B Düzenleme)...`);
            const structuredSlice = await structureVerbatimSliceText(rawTranscript, optionCount, (m) =>
              onStatus && onStatus(`${sliceLabel}: ${m}`)
            );
            structuredSlice.forEach((sq) => {
              sq.sourcePageDataUrl = page.imageDataUrl;
              const dupKey = (sq.stem || sq.passage || '').toLocaleLowerCase('tr-TR').replace(/\s+/g, '').slice(0, 65);
              if (!dupKey || !pageSeenKeys.has(dupKey)) {
                if (dupKey) pageSeenKeys.add(dupKey);
                pageQuestions.push(sq);
                if (onQuestionReady) onQuestionReady(sq, allExtracted.length + pageQuestions.length);
              }
            });
          }
        }
      }

      if (pageQuestions.length) {
        // Deduplicate any question caught on the slight overlap seam between Left & Right columns
        const uniquePageQs = [];
        const seenKeys = new Set();
        for (const q of pageQuestions) {
          const key = (q.stem || q.passage || '').toLocaleLowerCase('tr-TR').replace(/\s+/g, '').slice(0, 65);
          if (key && seenKeys.has(key)) continue;
          if (key) seenKeys.add(key);
          uniquePageQs.push(q);
        }

        allExtracted.push(...uniquePageQs);
        if (onStatus) onStatus(`${pageLabel} tamamlandı → ${uniquePageQs.length} soru kayıpsız alındı (toplam ${allExtracted.length}).`);
      }
    }

    if (!allExtracted.length) {
      throw new Error('Yüklenen sayfalardan okunabilir çoktan seçmeli soru çıkarılamadı. Fotoğrafı daha yakın ve aydınlık çekerek tekrar deneyin.');
    }

    // STAGE 3: Pedagogical Konu Anlatımlı Öğrenci Cevap Anahtarı (3'erli doğru gruplar)
    if (includeAnswers) {
      try {
        const ak = await generateAnswerKey({
          questions: allExtracted,
          includeSolutions: true,
          onStatus
        });
        (ak.answers || []).forEach((ans) => {
          const idx = (ans.number || 1) - 1;
          if (allExtracted[idx]) {
            allExtracted[idx].answer = ans.answer || allExtracted[idx].answer;
            allExtracted[idx].topicTag = ans.topicTag || allExtracted[idx].topicTag;
            allExtracted[idx].conceptNote = ans.conceptNote || allExtracted[idx].conceptNote;
            allExtracted[idx].solution = ans.solution || allExtracted[idx].solution;
          }
        });
      } catch (_) {}
    }

    lastProviderUsed = usedProvider || lastProviderUsed;
    return { questions: allExtracted, provider: lastProviderUsed };
  }

  async function extractQuestionsFromImages({ images, optionCount = 4, includeAnswers = false, onStatus }) {
    const pages = (images || []).map((imageDataUrl) => ({ imageDataUrl }));
    const res = await extractBulkQuestionsFromPages({ pages, optionCount, includeAnswers, onStatus });
    return res.questions;
  }

  // Pedagogical Student-Study-Note Answer Key Generator (processed in accurate focused batches!)
  async function generateAnswerKey({ questions, includeSolutions = true, targetIndices = null, onStatus }) {
    if (!questions || !questions.length) {
      throw new Error('Cevap anahtarı oluşturmak için önce en az bir soru ekleyin.');
    }

    const indices = Array.isArray(targetIndices) && targetIndices.length
      ? targetIndices
      : questions.map((_, i) => i);

    const batchSize = 3; // Small focused batches prevent rushing & hallucinations!
    const allAnswers = [];
    let lastProv = '';

    for (let b = 0; b < indices.length; b += batchSize) {
      const batchIndices = indices.slice(b, b + batchSize);
      const batchNum = Math.floor(b / batchSize) + 1;
      const totalBatches = Math.ceil(indices.length / batchSize);
      if (onStatus) {
        onStatus(`Konu anlatımlı cevap anahtarı hazırlanıyor (Grup ${batchNum}/${totalBatches} • Soru ${batchIndices[0] + 1}-${batchIndices[batchIndices.length - 1] + 1})...`);
      }

      let textBlock = `Sen öğrencilerine konuyu sevdirerek ve eksiksiz öğreten, branşında çok titiz bir Türk öğretmenisin.
Görevin: Aşağıdaki ${batchIndices.length} soruyu HİÇ HATA YAPMADAN çözmek ve cevap anahtarını **öğrencinin çalışma sonrası okuyup konuyu öğrenebileceği bir DERS NOTU & ÇÖZÜM REHBERİ** olarak hazırlamak.

DOĞRULUK VE ÖĞRETİCİLİK KURALLARI (ÇOK ÖNEMLİ!):
1. Önce her sorunun paragrafını, öncüllerini (I-II-III), görsel açıklamasını ve TÜM şıklarını (A, B, C, D, varsa E) dikkatle analiz et.
2. Sakın tahmin yapma veya uydurma bilgi ekleme! Seçtiğin "answer" harfi, çözümde açıkladığın doğru seçenekle %100 aynı harf olmalıdır.
3. ASLA İNGİLİZCE KELİME KULLANMA (ör. "literal", "context" gibi kelimeler yerine saf Türkçe: "gerçek anlam", "bağlam" kullan).
4. Her soru için mutlaka şu 4 alanı doldur:
   - "topicTag": Sorunun ait olduğu kısa konu/kazanım adı (ör. "Eksen Eğikliği ve Mevsimler", "Cümlede Neden-Sonuç").
   - "conceptNote": **Öğrenciye Konu Özeti / Ders Notu** (2-3 net, öğretici cümleyle bu soruyu çözmek için bilinmesi gereken temel kuralı/kavramı anlat; öğrenci bunu okuyunca konuyu kavramalı!).
   - "solution": **Adım Adım Çözüm ve Şık Analizi** (Doğru şıkkın neden doğru olduğunu ve diğer önemli şıkların neden yanlış olduğunu net, anlaşılır ve doğru Türkçe ile açıkla).
   - "answer": Kesin doğru şık harfi (yalnızca tek büyük harf: "A", "B", "C", "D" veya "E").

SORULAR:
`;

      const images = [];
      batchIndices.forEach((qIdx) => {
        const q = questions[qIdx];
        const num = qIdx + 1;
        textBlock += `\n=== SORU ${num} ===\n`;
        if (q.passage) textBlock += `Paragraf / Öncüller:\n${q.passage}\n`;
        if (q.visualDescription) textBlock += `Görsel / Grafik Bilgisi: ${q.visualDescription}\n`;
        if (q.imageDataUrl) {
          images.push(q.imageDataUrl);
          textBlock += `[Ekli Görsel #${images.length} bu soruya aittir; çözümü görsele bakarak doğrula.]\n`;
        }
        if (q.stem) textBlock += `Soru Kökü: ${q.stem}\n`;
        const keys = ['A', 'B', 'C', 'D', 'E'].filter((k) => q.options && q.options[k]);
        keys.forEach((k) => {
          textBlock += `${k}) ${q.options[k]}\n`;
        });
      });

      textBlock += `
ÖNEMLİ SIRALAMA: Önce "conceptNote" ve "solution" alanlarını yazarak soruyu adım adım çöz, EN SONDA bulduğun kesin doğru harfi "answer" alanına yaz!

Yalnızca şu geçerli JSON formatında yanıt ver (başka metin ekleme):
{
  "answers": [
    {
      "number": ${batchIndices[0] + 1},
      "topicTag": "Kısa Konu Başlığı",
      "conceptNote": "Öğrenciye konuyu öğreten 2-3 cümlelik özet ders notu.",
      "solution": "Adım adım çözüm: Tüm şıkları değerlendir, doğru şıkkın gerekçesini ve diğer şıkların elenme nedenini açıkla. Son cümlede 'Doğru cevap X seçeneğidir.' diye belirt.",
      "answer": "A"
    }
  ]
}
Verilen tüm soru numaraları (${batchIndices.map((i) => i + 1).join(', ')}) için eksiksiz kayıt döndür.`;

      const res = await requestAI({
        prompt: textBlock,
        images,
        expectJson: true,
        temperature: 0.1,
        onStatus: (m) => onStatus && onStatus(`Grup ${batchNum}/${totalBatches}: ${m}`)
      });
      lastProv = res.provider;
      const list = Array.isArray(res.data) ? res.data : res.data?.answers;
      if (Array.isArray(list)) {
        list.forEach((item, localIdx) => {
          const num = parseInt(item.number, 10) || (batchIndices[localIdx] + 1);
          let ans = String(item.answer || '').trim().toUpperCase().replace(/[^A-E]/g, '').slice(0, 1);
          const solText = String(item.solution || '').trim();
          // Cross-check: if the solution's final conclusion explicitly names a single option letter, keep answer 100% consistent!
          const conclMatch = solText.match(/(?:doğru\s+(?:cevap|seçenek|şık)|cevap)\s*[:'"(\s]*([A-E])(?:\s*[)'":.,]|\s+(?:seçeneği|şıkkı|olmalıdır))/i);
          if (conclMatch && ['A', 'B', 'C', 'D', 'E'].includes(conclMatch[1].toUpperCase())) {
            ans = conclMatch[1].toUpperCase();
          }
          allAnswers.push({
            number: num,
            answer: ['A', 'B', 'C', 'D', 'E'].includes(ans) ? ans : '',
            topicTag: String(item.topicTag || '').trim(),
            conceptNote: String(item.conceptNote || '').trim(),
            solution: includeSolutions ? solText : ''
          });
        });
      }
    }

    if (!allAnswers.length) {
      throw new Error('Cevap anahtarı yanıtı alınamadı.');
    }
    return { answers: allAnswers, provider: lastProv || lastProviderUsed };
  }

  async function extractAnswerKeyFromImage({ imageDataUrl, questionCount, onStatus }) {
    const prompt = `Bu fotoğraftaki cevap anahtarını oku. Soru numaraları ve karşılık gelen doğru şık harflerini (A, B, C, D veya E) çıkar.
Toplam soru sayısı yaklaşık ${questionCount}.
Yalnızca şu JSON formatında yanıt ver:
{"answers":[{"number":1,"answer":"A"}]}`;

    try {
      const res = await requestAI({ prompt, images: [imageDataUrl], expectJson: true, temperature: 0.1, onStatus });
      const list = Array.isArray(res.data) ? res.data : res.data?.answers;
      if (!Array.isArray(list) || !list.length) throw new Error('Fotoğraftan cevap anahtarı okunamadı.');
      return { answers: list, provider: res.provider };
    } catch (err) {
      if (err.needsLocalOcrFallback) {
        const raw = await runLocalTurkishOcr(imageDataUrl, onStatus);
        const pairs = [...raw.toUpperCase().matchAll(/(\d{1,3})\s*[-.):\s]\s*([A-E])\b/g)].map((m) => ({
          number: parseInt(m[1], 10),
          answer: m[2]
        }));
        if (pairs.length) {
          return { answers: pairs, provider: 'Yerel Türkçe OCR' };
        }
      }
      throw err;
    }
  }

  async function repairQuestions({ issuesPayload, optionCount = 4, subject = '', level = '', onStatus }) {
    if (!issuesPayload || !issuesPayload.length) return [];
    const optKeys = optionCount === 5 ? 'A, B, C, D, E' : 'A, B, C, D';
    const prompt = `Sen ARSLANOĞLU Eğitim Sistemleri kalite kontrol ve dizgi editörüsün.
Aşağıda hata tespit edilen sorular verilmiştir. Her sorudaki belirtilen hataları EKSİKSİZ düzelt:
- Ders: ${subject || 'Genel'} | Seviye: ${level || 'Genel'} | Beklenen Şık Sayısı: ${optionCount} (${optKeys})

Kurallar:
1. Eksik şık varsa sorunun anlamına uygun yeni şık(lar) ekle; tüm ${optionCount} şık (${optKeys}) dolu ve birbirinden farklı olsun.
2. Tekrar eden/çakışan şık varsa birini özgün bir çeldirici ile değiştir.
3. Soru kökü eksik/belirsizse net, düzgün Türkçe soru kökü yaz.
4. Sütuna sığmayan aşırı uzun soru uyarısı varsa anlamı bozmadan daha özlü hale getir.
5. Şıkların başına tekrar "A)" yazma. Doğru cevabı ("answer") ve kısa çözümü ("solution") doğrula.
6. Her sorunun "index" numarasını aynen koru.

Düzeltilecek Sorular:
${JSON.stringify(issuesPayload, null, 2)}

Yalnızca şu JSON formatında yanıt ver:
{"repaired":[{"index":0,"passage":"","stem":"","options":{"A":"","B":"","C":"","D":""},"answer":"A","solution":""}]}`;

    const res = await requestAI({ prompt, expectJson: true, temperature: 0.3, onStatus });
    const list = Array.isArray(res.data) ? res.data : res.data?.repaired;
    return Array.isArray(list) ? list : [];
  }

  async function testConnection(onStatus) {
    const res = await requestAI({
      prompt: 'Sadece {"ok": true, "message": "Bağlantı başarılı"} JSON nesnesi döndür.',
      expectJson: true,
      temperature: 0,
      onStatus
    });
    return { ok: true, provider: res.provider, attempts: res.attempts || [] };
  }

  function getLastProvider() {
    return lastProviderUsed;
  }

  return {
    compressImageFile,
    fetchServerStatus,
    getLastProvider,
    testConnection,
    generateQuestions,
    generateQuestionsFromTextbook,
    extractSingleQuestionFromCrop,
    extractBulkQuestionsFromPages,
    extractQuestionsFromImages,
    generateAnswerKey,
    extractAnswerKeyFromImage,
    repairQuestions,
    parseTurkishMcqText
  };
})();

window.ArslanogluGemini = window.ArslanogluAI;
