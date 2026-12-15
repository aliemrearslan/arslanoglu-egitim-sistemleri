// ARSLANOĞLU Eğitim Sistemleri — Ücretsiz Cloudflare Worker Çoklu Yapay Zeka Ağ Geçidi
// ARSLANOĞLU YAZILIM & BİLİŞİM SİSTEMLERİ
//
// Sıralı Otomatik Geçiş Zinciri:
//   1. Google Gemini        (Secret: GEMINI_API_KEY — isteğe bağlı)
//   2. Anthropic Claude     (Secret: ANTHROPIC_API_KEY — isteğe bağlı)
//   3. OpenRouter Ücretsiz  (Secret: OPENROUTER_API_KEY — isteğe bağlı)
//   4. Groq Ücretsiz        (Secret: GROQ_API_KEY — isteğe bağlı)
//   5. OpenAI               (Secret: OPENAI_API_KEY — isteğe bağlı)
//   6. Cloudflare Workers AI (GÖMÜLÜ ÜCRETSİZ — Llama 4 Scout / Mistral Small 3.1 24B / Llama 3.3 70B)

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};

function jsonRes(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS }
  });
}

function getSecret(env, keyword) {
  if (!env || typeof env !== 'object') return '';
  const target = keyword.toLowerCase();
  for (const [rawKey, val] of Object.entries(env)) {
    if (typeof val !== 'string' || !val.trim()) continue;
    const norm = rawKey
      .replace(/İ/g, 'I')
      .replace(/ı/g, 'i')
      .toLowerCase()
      .trim();
    if (norm.includes(target)) return val.trim();
  }
  return '';
}

function splitDataUrl(url) {
  const m = /^data:([^;]+);base64,(.+)$/i.exec(url || '');
  return m ? { mimeType: m[1], data: m[2] } : null;
}

function base64ToUint8Array(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function extractWorkerResponseText(res) {
  const rawVal =
    res?.response ??
    res?.choices?.[0]?.message?.content ??
    res?.description ??
    '';
  if (typeof rawVal === 'string') return rawVal.trim();
  if (rawVal && typeof rawVal === 'object') return JSON.stringify(rawVal).trim();
  return '';
}

async function tryCloudflareWorkersAI(env, prompt, images, expectJson) {
  if (!env.AI) throw new Error('Workers AI binding (AI) bağlı değil');

  const sysMsg = expectJson
    ? 'Sen Türkiye MEB ve ÖSYM müfredatına tam hakim, titiz bir öğretmen ve yayınevi dizgi uzmanısın. Yalnızca geçerli Türkçe JSON nesnesi döndür; başka açıklama veya markdown yazma. Asla İngilizce kelime karıştırma.'
    : 'Sen Türkiye MEB ve ÖSYM müfredatına tam hakim, kusursuz Türkçe OCR ve dizgi uzmanısın. Görüntüdeki Türkçe metinleri, paragrafları, I-II-III öncüllerini ve şıkları KELİMESİ KELİMESİNE yalnızca Türkçe olarak aktar; asla İngilizce kelime veya uydurma ifade ekleme.';

  if (images.length > 0) {
    // Modern natively multimodal chat models (Llama 4 Scout & Mistral Small 3.1 24B)
    const multimodalModels = [
      { id: '@cf/meta/llama-4-scout-17b-16e-instruct', name: 'Cloudflare AI (Llama 4 Scout Vision — Ücretsiz)' },
      { id: '@cf/mistralai/mistral-small-3.1-24b-instruct', name: 'Cloudflare AI (Mistral Small 3.1 24B Vision — Ücretsiz)' },
      { id: '@cf/google/gemma-3-12b-it', name: 'Cloudflare AI (Gemma 3 12B Vision — Ücretsiz)' }
    ];

    const userContent = [
      { type: 'text', text: prompt },
      ...images.map((url) => ({ type: 'image_url', image_url: { url } }))
    ];

    let lastErr = 'Workers AI Vision yanıt vermedi';
    for (const m of multimodalModels) {
      try {
        const res = await env.AI.run(m.id, {
          messages: [
            { role: 'system', content: sysMsg },
            { role: 'user', content: userContent }
          ],
          max_tokens: 4096,
          temperature: 0.05
        });
        const text = extractWorkerResponseText(res);
        if (text && text !== '{}' && text !== '""') {
          return { text, provider: m.name };
        }
      } catch (e) {
        lastErr = `${m.id}: ${e.message || String(e)}`;
      }
    }

    // Fallback to Gemma 3 12B / Mistral Small 3.1 (skip legacy 11B 5016 license-blocked model)
    throw new Error(lastErr);
  }

  // High-reasoning Turkish text models
  const textModels = [
    { id: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', name: 'Cloudflare AI (Llama 3.3 70B — Ücretsiz)' },
    { id: '@cf/mistralai/mistral-small-3.1-24b-instruct', name: 'Cloudflare AI (Mistral Small 3.1 24B — Ücretsiz)' },
    { id: '@cf/meta/llama-4-scout-17b-16e-instruct', name: 'Cloudflare AI (Llama 4 Scout — Ücretsiz)' }
  ];

  let lastErr = 'Workers AI yanıt vermedi';
  for (const m of textModels) {
    try {
      const res = await env.AI.run(m.id, {
        messages: [
          { role: 'system', content: sysMsg },
          { role: 'user', content: prompt }
        ],
        max_tokens: 4096,
        temperature: 0.25
      });
      const text = extractWorkerResponseText(res);
      if (text && text !== '{}' && text !== '""') {
        return { text, provider: m.name };
      }
    } catch (e) {
      lastErr = `${m.id}: ${e.message || String(e)}`;
    }
  }
  throw new Error(lastErr);
}

let cachedGeminiModels = null;
let lastWorkingGeminiModel = null;

async function discoverGeminiModels(geminiKey) {
  if (Array.isArray(cachedGeminiModels) && cachedGeminiModels.length) {
    if (lastWorkingGeminiModel && cachedGeminiModels.includes(lastWorkingGeminiModel)) {
      return [lastWorkingGeminiModel, ...cachedGeminiModels.filter((m) => m !== lastWorkingGeminiModel)];
    }
    return cachedGeminiModels;
  }
  const preferredOrder = [
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-3.8-flash',
    'gemini-flash-lite-latest',
    'gemini-3.5-flash-lite',
    'gemini-3.6-pro',
    'gemini-pro-latest',
    'gemini-flash-latest'
  ];
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=60', {
      headers: { 'x-goog-api-key': geminiKey },
      signal: AbortSignal.timeout(8000)
    });
    if (r.ok) {
      const d = await r.json();
      const liveSet = new Set(
        (d.models || [])
          .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
          .map((m) => String(m.name || '').replace(/^models\//, ''))
      );
      // Pick up to 5 distinct Gemini model pools (each has its own free-tier quota bucket!)
      const picked = preferredOrder.filter((m) => liveSet.has(m));
      const extraLiteOrPro = [...liveSet].filter(
        (n) =>
          /^gemini-.*(flash-lite|pro)/i.test(n) &&
          !picked.includes(n) &&
          !/(embedding|tts|audio|live|image|thinking|deep-research|customtools)/i.test(n)
      );
      const combined = [...picked, ...extraLiteOrPro].slice(0, 5);
      if (combined.length) {
        cachedGeminiModels = combined;
        return cachedGeminiModels;
      }
    }
  } catch (_) {}
  return preferredOrder.slice(0, 4);
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const geminiKey = getSecret(env, 'gemini') || getSecret(env, 'google_api');
    const claudeKey = getSecret(env, 'anthropic') || getSecret(env, 'claude');
    const openrouterKey = getSecret(env, 'openrouter');
    const groqKey = getSecret(env, 'groq');
    const openaiKey = getSecret(env, 'openai');

    const url = new URL(req.url);
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname.endsWith('/status'))) {
      const gModels = geminiKey ? await discoverGeminiModels(geminiKey) : [];
      return jsonRes({
        ok: true,
        app: 'ARSLANOĞLU Eğitim Sistemleri AI Ağ Geçidi',
        mode: 'cloudflare-worker',
        geminiModels: gModels,
        providers: [
          { id: 'gemini', name: 'Google Gemini', priority: 1, serverReady: Boolean(geminiKey), vision: true },
          { id: 'claude', name: 'Anthropic Claude', priority: 2, serverReady: Boolean(claudeKey), vision: true },
          { id: 'openrouter', name: 'OpenRouter Ücretsiz', priority: 3, serverReady: Boolean(openrouterKey), vision: true },
          { id: 'groq', name: 'Groq Ücretsiz', priority: 4, serverReady: Boolean(groqKey), vision: true },
          { id: 'openai', name: 'OpenAI', priority: 5, serverReady: Boolean(openaiKey), vision: true },
          { id: 'free-cloud', name: 'Cloudflare Workers AI (Llama 4 Vision + 70B Ücretsiz)', priority: 6, serverReady: Boolean(env.AI), vision: true }
        ]
      });
    }

    if (req.method !== 'POST') {
      return jsonRes({ ok: false, error: 'POST isteği bekleniyor' }, 405);
    }

    const body = await req.json().catch(() => null);
    if (!body?.prompt) {
      return jsonRes({ ok: false, error: 'Prompt eksik' }, 400);
    }

    const { prompt, images = [], expectJson = true, temperature = 0.3 } = body;
    const attempts = [];

    // 1. Google Gemini (1. Öncelik — Dinamik en güncel Flash/Pro model keşfi!)
    if (geminiKey) {
      const parts = [{ text: prompt }];
      images.forEach((u) => {
        const p = splitDataUrl(u);
        if (p) parts.push({ inlineData: p });
      });
      const geminiModels = await discoverGeminiModels(geminiKey);
      for (const model of geminiModels) {
        try {
          const isGemini3 = /^gemini-3/i.test(model);
          const genConfig = {
            temperature,
            ...(expectJson ? { responseMimeType: 'application/json' } : {}),
            ...(isGemini3 ? { thinkingConfig: { thinkingLevel: !expectJson ? 'minimal' : 'low' } } : {})
          };
          const r = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': geminiKey
              },
              signal: AbortSignal.timeout(24000),
              body: JSON.stringify({
                contents: [{ role: 'user', parts }],
                generationConfig: genConfig
              })
            }
          );
          if (r.ok) {
            const d = await r.json();
            const text = d?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n').trim();
            if (text) {
              lastWorkingGeminiModel = model;
              return jsonRes({ ok: true, text, provider: `Google Gemini (${model})`, attempts });
            }
          } else {
            const errTxt = await r.text().catch(() => '');
            attempts.push({ provider: `Google Gemini (${model})`, error: `HTTP ${r.status} ${errTxt.slice(0, 120)}` });
          }
        } catch (e) {
          attempts.push({ provider: `Google Gemini (${model})`, error: e.message });
        }
      }
    }

    // 2. Anthropic Claude (2. Öncelik)
    if (claudeKey) {
      const content = [];
      images.forEach((u) => {
        const p = splitDataUrl(u);
        if (p) content.push({ type: 'image', source: { type: 'base64', media_type: p.mimeType, data: p.data } });
      });
      content.push({ type: 'text', text: prompt });
      for (const model of ['claude-sonnet-4-5-20250929', 'claude-3-5-haiku-20241022']) {
        try {
          const r = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': claudeKey,
              'anthropic-version': '2023-06-01'
            },
            body: JSON.stringify({
              model,
              max_tokens: 4096,
              temperature,
              ...(expectJson ? { system: 'Yalnızca geçerli Türkçe JSON döndür.' } : {}),
              messages: [{ role: 'user', content }]
            })
          });
          if (r.ok) {
            const d = await r.json();
            const text = (d?.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
            if (text) return jsonRes({ ok: true, text, provider: `Anthropic Claude (${model})`, attempts });
          } else {
            attempts.push({ provider: `Anthropic Claude (${model})`, error: `HTTP ${r.status}` });
          }
        } catch (e) {
          attempts.push({ provider: `Anthropic Claude (${model})`, error: e.message });
        }
      }
    }

    // 3-5. OpenRouter / Groq / OpenAI
    const compatList = [
      {
        key: openrouterKey,
        url: 'https://openrouter.ai/api/v1/chat/completions',
        label: 'OpenRouter Ücretsiz',
        models: images.length
          ? ['google/gemini-2.0-flash-exp:free', 'qwen/qwen2.5-vl-72b-instruct:free']
          : ['google/gemini-2.0-flash-exp:free', 'meta-llama/llama-3.3-70b-instruct:free']
      },
      {
        key: groqKey,
        url: 'https://api.groq.com/openai/v1/chat/completions',
        label: 'Groq Ücretsiz',
        models: images.length
          ? ['meta-llama/llama-4-scout-17b-16e-instruct']
          : ['llama-3.3-70b-versatile']
      },
      {
        key: openaiKey,
        url: 'https://api.openai.com/v1/chat/completions',
        label: 'OpenAI',
        models: ['gpt-4o-mini']
      }
    ];

    for (const item of compatList) {
      if (!item.key) continue;
      const userContent = images.length
        ? [{ type: 'text', text: prompt }, ...images.map((u) => ({ type: 'image_url', image_url: { url: u } }))]
        : prompt;
      for (const model of item.models) {
        try {
          const r = await fetch(item.url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${item.key}` },
            body: JSON.stringify({
              model,
              temperature,
              messages: [
                ...(expectJson ? [{ role: 'system', content: 'Yalnızca geçerli Türkçe JSON döndür.' }] : []),
                { role: 'user', content: userContent }
              ]
            })
          });
          if (r.ok) {
            const d = await r.json();
            const text = (d?.choices?.[0]?.message?.content || '').trim();
            if (text) return jsonRes({ ok: true, text, provider: `${item.label} (${model})`, attempts });
          } else {
            attempts.push({ provider: `${item.label} (${model})`, error: `HTTP ${r.status}` });
          }
        } catch (e) {
          attempts.push({ provider: `${item.label} (${model})`, error: e.message });
        }
      }
    }

    // 6. Cloudflare Workers AI (GÖMÜLÜ ÜCRETSİZ — Llama 4 Scout / Mistral Small 3.1 / Llama 3.3 70B)
    if (env.AI) {
      try {
        const out = await tryCloudflareWorkersAI(env, prompt, images, expectJson);
        return jsonRes({ ok: true, ...out, attempts });
      } catch (e) {
        attempts.push({ provider: 'Cloudflare Workers AI', error: e.message });
      }
    }

    const has429 = attempts.some((a) => String(a.error || '').includes('429'));
    return jsonRes(
      {
        ok: false,
        needsLocalOcrFallback: false,
        quotaLimited: has429,
        error: has429
          ? 'Google Gemini ücretsiz dakika/günlük kotasına ulaşıldı (HTTP 429) ve yedek Cloudflare AI meşgul. 1 dakika bekleyip tekrar deneyin veya Cloudflare Settings → Variables and Secrets kısmına ücretsiz bir GROQ_API_KEY / OPENROUTER_API_KEY yedek anahtarı ekleyin.'
          : 'Yapay zeka sağlayıcılarına şu an ulaşılamıyor. Biraz sonra tekrar deneyin.',
        attempts
      },
      503
    );
  }
};
