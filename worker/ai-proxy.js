// ARSLANOĞLU Eğitim Sistemleri — Opsiyonel Ücretsiz Cloudflare Worker AI Proxy
// GitHub Pages üzerinde tüm öğretmenlerin API anahtarı girmeden 1. Gemini → 2. Claude → 3. OpenRouter → 4. Groq → 5. OpenAI
// zincirini ortak kullanması için tek dosyalık ücretsiz Worker (dash.cloudflare.com → Workers → Create Worker).
// Worker Secrets olarak ekleyin: GEMINI_API_KEY, ANTHROPIC_API_KEY, OPENROUTER_API_KEY, GROQ_API_KEY, OPENAI_API_KEY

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

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });

    const url = new URL(req.url);
    if (req.method === 'GET' && url.pathname.endsWith('/status')) {
      return jsonRes({
        ok: true,
        mode: 'cloudflare-worker',
        providers: [
          { id: 'gemini', name: 'Google Gemini', priority: 1, serverReady: Boolean(env.GEMINI_API_KEY), vision: true },
          { id: 'claude', name: 'Anthropic Claude', priority: 2, serverReady: Boolean(env.ANTHROPIC_API_KEY), vision: true },
          { id: 'openrouter', name: 'OpenRouter Ücretsiz', priority: 3, serverReady: Boolean(env.OPENROUTER_API_KEY), vision: true },
          { id: 'groq', name: 'Groq Ücretsiz', priority: 4, serverReady: Boolean(env.GROQ_API_KEY), vision: true },
          { id: 'openai', name: 'OpenAI', priority: 5, serverReady: Boolean(env.OPENAI_API_KEY), vision: true },
          { id: 'free-cloud', name: 'Ücretsiz Bulut AI + Yerel OCR', priority: 6, serverReady: true, vision: false }
        ]
      });
    }

    if (req.method !== 'POST') return jsonRes({ ok: false, error: 'POST bekleniyor' }, 405);

    const body = await req.json().catch(() => null);
    if (!body?.prompt) return jsonRes({ ok: false, error: 'Prompt eksik' }, 400);

    const { prompt, images = [], expectJson = true, temperature = 0.5 } = body;
    const attempts = [];

    // 1. Google Gemini
    if (env.GEMINI_API_KEY) {
      const parts = [{ text: prompt }];
      images.forEach((u) => { const p = splitDataUrl(u); if (p) parts.push({ inlineData: p }); });
      for (const model of ['gemini-2.5-flash', 'gemini-2.0-flash']) {
        try {
          const r = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ role: 'user', parts }],
                generationConfig: { temperature, ...(expectJson ? { responseMimeType: 'application/json' } : {}) }
              })
            }
          );
          if (r.ok) {
            const d = await r.json();
            const text = d?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n').trim();
            if (text) return jsonRes({ ok: true, text, provider: `Google Gemini (${model})`, attempts });
          }
        } catch (e) { attempts.push({ provider: `Google Gemini (${model})`, error: e.message }); }
      }
    }

    // 2. Anthropic Claude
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
            headers: { 'Content-Type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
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
          }
        } catch (e) { attempts.push({ provider: `Anthropic Claude (${model})`, error: e.message }); }
      }
    }

    // 3-5. OpenRouter / Groq / OpenAI
    const compatList = [
      { key: env.OPENROUTER_API_KEY, url: 'https://openrouter.ai/api/v1/chat/completions', label: 'OpenRouter Ücretsiz', models: images.length ? ['google/gemini-2.0-flash-exp:free', 'qwen/qwen2.5-vl-72b-instruct:free'] : ['google/gemini-2.0-flash-exp:free', 'meta-llama/llama-3.3-70b-instruct:free'] },
      { key: env.GROQ_API_KEY, url: 'https://api.groq.com/openai/v1/chat/completions', label: 'Groq Ücretsiz', models: images.length ? ['meta-llama/llama-4-scout-17b-16e-instruct'] : ['llama-3.3-70b-versatile'] },
      { key: env.OPENAI_API_KEY, url: 'https://api.openai.com/v1/chat/completions', label: 'OpenAI', models: ['gpt-4o-mini'] }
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
          }
        } catch (e) { attempts.push({ provider: item.label, error: e.message }); }
      }
    }

    return jsonRes({ ok: false, needsLocalOcrFallback: images.length > 0, error: 'Yapay zeka sağlayıcılarına ulaşılamadı.', attempts }, 503);
  }
};
