// Photo ID: keeps the Gemini key on the server. Only notebooks listed in
// birdbook_id_allowed may use it (see supabase/schema.sql).
// Tried in order until one answers; Google's free models are sometimes too busy.
const MODELS = [Deno.env.get('GEMINI_MODEL') || 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'];
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, apikey, x-flock' };
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });
const S = { type: 'STRING' };

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    note: { type: 'STRING', description: 'One short, friendly sentence on the photo or how sure you are.' },
    matches: {
      type: 'ARRAY', maxItems: 3, description: 'Most likely first. Empty if there is no bird.',
      items: {
        type: 'OBJECT',
        properties: {
          common: S, sci: S,
          confidence: { type: 'STRING', enum: ['high', 'medium', 'low'] },
          look_for: { type: 'ARRAY', items: S, description: '2-3 field marks visible in THIS photo that point to the species' },
          tell_apart: { type: 'STRING', description: 'How to tell it from its closest look-alike, one sentence' },
        },
        required: ['common', 'sci', 'confidence', 'look_for', 'tell_apart'],
      },
    },
  },
  required: ['note', 'matches'],
};

async function allowed(flock: string) {
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(flock)))]
    .map(b => b.toString(16).padStart(2, '0')).join('');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/birdbook_id_allowed?select=flock_hash&flock_hash=eq.${hash}`,
    { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  return r.ok && (await r.json()).length > 0;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405);
  const flock = req.headers.get('x-flock');
  if (!flock || !await allowed(flock)) return reply({ error: 'Photo ID isn’t turned on for this notebook.' }, 403);
  const key = Deno.env.get('GEMINI_API_KEY');
  if (!key) return reply({ error: 'The server has no Gemini key yet.' }, 500);

  const { image, month, place, nearby, model: first } = await req.json().catch(() => ({}));
  if (typeof image !== 'string' || !image || image.length > 6e6) return reply({ error: 'That photo is empty or too large.' }, 400);

  const prompt = `Identify the bird in this photo. Taken in month ${Number(month) || 'unknown'} near ${String(place || 'an unknown place').slice(0, 80)}.
Species reported nearby (a hint, not a limit): ${(Array.isArray(nearby) ? nearby : []).slice(0, 200).join('; ').slice(0, 9000)}
Be honest: use "low" confidence when the photo is blurry, distant or could be several species. Use current scientific names as on iNaturalist.`;
  const body = JSON.stringify({
    contents: [{ parts: [{ inline_data: { mime_type: 'image/jpeg', data: image } }, { text: prompt }] }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, thinkingConfig: { thinkingLevel: 'low' } },
  });

  let status = 0;
  const order = MODELS.includes(first) ? [first, ...MODELS] : MODELS; // `model` is for testing
  for (const [i, model] of order.entries()) {
    if (i) await new Promise(r => setTimeout(r, 1000));
    const t = Date.now();
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        { method: 'POST', headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(15000) });
      status = r.status;
      if (!r.ok) { console.error(model, r.status, (await r.text()).slice(0, 400)); if ([404, 429, 500, 503].includes(status)) continue; break; }
      const d = await r.json();
      const text = d.candidates[0].content.parts.filter((p: { text?: string; thought?: boolean }) => p.text && !p.thought).map((p: { text: string }) => p.text).join('');
      console.log(model, `answered in ${Date.now() - t} ms`);
      return reply({ ...JSON.parse(text), model });
    } catch (e) { console.error(model, `failed after ${Date.now() - t} ms`, String(e)); status = 502; }
  }
  return reply({ error: status === 429 ? 'Hit the free limit for now. Try again in a bit.'
    : [400, 401, 403].includes(status) ? 'Google rejected the request. Check the Gemini key.'
    : 'The bird expert is unavailable. Try again shortly.' }, status === 429 ? 429 : 502);
});
