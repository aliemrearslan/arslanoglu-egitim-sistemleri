// ARSLANOĞLU Eğitim Sistemleri — Ücretsiz Cloudflare Worker Çoklu Yapay Zeka Ağ Geçidi
// ARSLANOĞLU YAZILIM & BİLİŞİM SİSTEMLERİ
//
// Sıralı Otomatik Geçiş Zinciri:
//   1. Google Gemini        (Secret: GEMINI_API_KEY — isteğe bağlı)
//   2. Anthropic Claude     (Secret: ANTHROPIC_API_KEY — isteğe bağlı)
//   3. OpenRouter Ücretsiz  (Secret: OPENROUTER_API_KEY — isteğe bağlı)
//   4. Groq Ücretsiz        (Secret: GROQ_API_KEY — isteğe bağlı)
//   5. OpenAI               (Secret: OPENAI_API_KEY — isteğe bağlı)
//   6. Cloudflare Workers AI (GÖMÜLÜ ÜCRETSİZ — HİÇBİR API ANAHTARI GEREKTİRMEZ! Metin + Görsel)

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

async function tryCloudflareWorkersAI(env, prompt, images, expectJson) {
  if (!env.AI) throw new Error('Workers AI binding (AI) bağlı değil');

  const sysMsg = expectJson
    ? 'Sen Türkiye MEB müfredatına hakim uzman bir eğitim yayıncısısın. Yalnızca geçerli Türkçe JSON nesnesi döndür; başka açıklama veya kod bloğu yazma.'
    : 'Sen Türkiye MEB müfredatına hakim uzman bir eğitim yayıncısısın. Net ve düzgün Türkçe yanıt ver.';

  if (images.length > 0) {
    // Built-in free Vision model on Cloudflare Workers AI
    const parsed = splitDataUrl(images[0]);
    if (!parsed) throw new Error('Geçersiz görsel verisi');
    const imgBytes = Array.from(base64ToUint8Array(parsed.data));
    const res = await env.AI.run('@cf/meta/llama-3.2-11b-vision-instruct', {
      prompt: `${sysMsg}\n\n${prompt}`,
      image: imgBytes,
      max_tokens: 3000
    });
    const rawVis = res?.response ?? res?.description ?? '';
    const text = (typeof rawVis === 'string' ? rawVis : JSON.stringify(rawVis)).trim();
    if (!text || text === '{}' || text === '""') throw new Error('Workers AI Vision boş yanıt döndürdü');
    return { text, provider: 'Cloudflare Workers AI (Llama 3.2 Vision — Ücretsiz)' };
  }

  // Built-in free high-quality Turkish-capable text models on Cloudflare Workers AI
  const textModels = [
    { id: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', name: 'Cloudflare AI (Llama 3.3 70B — Ücretsiz)' },
    { id: '@cf/meta/llama-3.1-8b-instruct', name: 'Cloudflare AI (Llama 3.1 8B — Ücretsiz)' }
  ];

  let lastErr = 'Workers AI yanıt vermedi';
  for (const m of textModels) {
    try {
      const res = await env.AI.run(m.id, {
        messages: [
          { role: 'system', content: sysMsg },
          { role: 'user', content: prompt }
        ],
        max_tokens: 3500
      });
      const rawVal = res?.response ?? res?.choices?.[0]?.message?.content ?? '';
      const text = (typeof rawVal === 'string' ? rawVal : JSON.stringify(rawVal)).trim();
      if (text && text !== '{}' && text !== '""') return { text, provider: m.name };
    } catch (e) {
      lastErr = e.message || String(e);
    }
  }
  throw new Error(lastErr);
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(req.url);
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname.endsWith('/status'))) {
      return jsonRes({
        ok: true,
        app: 'ARSLANOĞLU Eğitim Sistemleri AI Ağ Geçidi',
        mode: 'cloudflare-worker',
        providers: [
          { id: 'gemini', name: 'Google Gemini', priority: 1, serverReady: Boolean(env.GEMINI_API_KEY), vision: true },
          { id: 'claude', name: 'Anthropic Claude', priority: 2, serverReady: Boolean(env.ANTHROPIC_API_KEY), vision: true },
          { id: 'openrouter', name: 'OpenRouter Ücretsiz', priority: 3, serverReady: Boolean(env.OPENROUTER_API_KEY), vision: true },
          { id: 'groq', name: 'Groq Ücretsiz', priority: 4, serverReady: Boolean(env.GROQ_API_KEY), vision: true },
          { id: 'openai', name: 'OpenAI', priority: 5, serverReady: Boolean(env.OPENAI_API_KEY), vision: true },
          { id: 'free-cloud', name: 'Cloudflare Workers AI (Yerleşik Ücretsiz)', priority: 6, serverReady: Boolean(env.AI), vision: true }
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

    const { prompt, images = [], expectJson = true, temperature = 0.5 } = body;
    const attempts = [];

    // 1. Google Gemini (1. Öncelik)
    if (env.GEMINI_API_KEY) {
      const parts = [{ text: prompt }];
      images.forEach((u) => {
        const p = splitDataUrl(u);
        if (p) parts.push({ inlineData: p });
      });
      for (const model of ['gemini-2.5-flash', 'gemini-2.0-flash']) {
        try {
          const r = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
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
          if (r.ok) {
            const d = await r.json();
            const text = d?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n').trim();
            if (text) return jsonRes({ ok: true, text, provider: `Google Gemini (${model})`, attempts });
          } else {
            attempts.push({ provider: `Google Gemini (${model})`, error: `HTTP ${r.status}` });
          }
        } catch (e) {
          attempts.push({ provider: `Google Gemini (${model})`, error: e.message });
        }
      }
    }

    // 2. Anthropic Claude (2. Öncelik)
    if (env.ANTHROPIC_API_KEY) {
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
              'x-api-key': env.ANTHROPIC_API_KEY,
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
        key: env.OPENROUTER_API_KEY,
        url: 'https://openrouter.ai/api/v1/chat/completions',
        label: 'OpenRouter Ücretsiz',
        models: images.length
          ? ['google/gemini-2.0-flash-exp:free', 'qwen/qwen2.5-vl-72b-instruct:free']
          : ['google/gemini-2.0-flash-exp:free', 'meta-llama/llama-3.3-70b-instruct:free']
      },
      {
        key: env.GROQ_API_KEY,
        url: 'https://api.groq.com/openai/v1/chat/completions',
        label: 'Groq Ücretsiz',
        models: images.length
          ? ['meta-llama/llama-4-scout-17b-16e-instruct']
          : ['llama-3.3-70b-versatile']
      },
      {
        key: env.OPENAI_API_KEY,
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

    // 6. Cloudflare Workers AI (GÖMÜLÜ ÜCRETSİZ — SIFIR HARİCİ ANAHTAR!)
    if (env.AI) {
      try {
        const out = await tryCloudflareWorkersAI(env, prompt, images, expectJson);
        return jsonRes({ ok: true, ...out, attempts });
      } catch (e) {
        attempts.push({ provider: 'Cloudflare Workers AI', error: e.message });
      }
    }

    return jsonRes(
      {
        ok: false,
        needsLocalOcrFallback: images.length > 0,
        error: 'Yapay zeka sağlayıcılarına ulaşılamadı.',
        attempts
      },
      503
    );
  }
};
