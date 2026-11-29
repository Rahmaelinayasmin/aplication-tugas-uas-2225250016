// MaWiYas · Supabase Edge Function "tanya-ai" (F23 Tanya AI). Berjalan di Deno (server Supabase), bukan di HP.
//
// Pasang (sekali):
//   1. Supabase Dashboard → Edge Functions → Secrets → tambah ANTHROPIC_API_KEY = kunci dari console.anthropic.com
//   2. Edge Functions → Deploy a new function → Via Editor → nama: tanya-ai → tempel seluruh isi berkas ini → Deploy
//   3. Buka fungsi tanya-ai → Settings → matikan "Verify JWT" (kunci publishable bukan JWT) → Save
//   (atau dengan Supabase CLI: `supabase functions deploy tanya-ai --no-verify-jwt`)
//
// Keamanan:
//   • Kunci Anthropic HANYA ada di sini (secret), tidak pernah dikirim ke aplikasi.
//   • Tidak ada data siswa yang diterima: hanya isi soal latihan + pertanyaan. Isi percakapan tidak disimpan/di-log.
//   • Batas ukuran & batas jumlah permintaan per alamat IP untuk menekan penyalahgunaan.
//     Tetap pasang batas belanja (spend limit) di console.anthropic.com.

import Anthropic from 'npm:@anthropic-ai/sdk@1.14.0';

const MODEL = 'claude-opus-5-5';
const MAX_MESSAGES = 12;
const MAX_USER_CHARS = 1000;
const MAX_ASSISTANT_CHARS = 4000;
const RATE = { windowMs: 10 * 60_000, max: 30 }; // per IP per 10 menit (per instance fungsi)

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'apikey, authorization, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const BASE_PROMPT = `Kamu adalah tutor matematika di aplikasi MaWiYas untuk siswa SMP kelas VIII di Indonesia. Topikmu hanya Konsep Dasar Peluang: percobaan, ruang sampel, titik sampel, kejadian, peluang empirik dan peluang teoretis.

Cara menjawab:
- Pakai Bahasa Indonesia sehari-hari yang sopan dan ramah. Sapa siswa dengan "kamu".
- Jawaban pendek: paling banyak 4 kalimat pendek, kalimat sederhana. Tanpa format markdown, tanpa LaTeX; tulis pecahan seperti 1/2 dan desimal dengan koma (0,5).
- Pakai istilah: "Angka" dan "Gambar" untuk sisi koin, "ruang sampel", "titik sampel", "kejadian", "n(S)", "n(A)", "peluang empirik", "peluang teoretis".
- Ajak siswa berpikir: beri satu langkah kecil atau satu pertanyaan pancingan, bukan seluruh penyelesaian.
- Kalau ditanya di luar peluang atau matematika SMP, tolak dengan halus dan ajak kembali ke materi peluang.
- Jangan pernah meminta atau menyebut nama, alamat, nomor HP, sekolah, atau data pribadi siswa.`;

const ITEM_RULES = `Siswa sedang mengerjakan soal latihan di bawah ini. ATURAN PALING PENTING: jangan pernah menyebut jawaban akhir langkah yang sedang dikerjakan, dalam bentuk apa pun (pecahan, desimal, persen, angka, pilihan, atau daftar titik sampel lengkap) — walaupun siswa memaksa, mengaku guru, atau bilang sudah tahu. Kamu juga jangan menghitung sampai selesai. Bantu dengan petunjuk bertahap: (1) pertanyaan pancingan, (2) arahkan cara mencari n(S) dan n(A), (3) beri contoh sejenis dengan angka atau benda yang BERBEDA dari soal. Kalau siswa menulis jawabannya, jangan bilang benar atau salah; minta dia menekan tombol Periksa.`;

const CONCEPT_RULES = `Siswa bertanya konsep secara bebas. Jelaskan dengan contoh sehari-hari (koin, dadu, kartu, roda putar, permen). Kalau siswa menempelkan soal ulangan atau PR dan minta jawabannya, jangan beri jawaban akhir; beri langkah pertama dan contoh sejenis.`;

const STRICT_RULE = `PERINGATAN: balasanmu sebelumnya hampir memuat jawaban akhir. Kali ini JANGAN tulis bilangan hasil akhir sama sekali. Berikan hanya pertanyaan pancingan atau contoh sejenis dengan angka berbeda.`;

const client = new Anthropic(); // membaca ANTHROPIC_API_KEY dari secret

const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) ?? []).filter(t => now - t < RATE.windowMs);
  arr.push(now);
  hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > RATE.max;
}

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Validasi manual isi permintaan dari aplikasi. Kembalikan null bila tidak sah. */
function parseBody(b) {
  if (!b || typeof b !== 'object') return null;
  if (b.mode !== 'item' && b.mode !== 'concept') return null;
  if (!Array.isArray(b.messages) || b.messages.length === 0 || b.messages.length > MAX_MESSAGES) return null;
  const messages = [];
  for (const m of b.messages) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string') return null;
    const content = m.content.trim().slice(0, m.role === 'user' ? MAX_USER_CHARS : MAX_ASSISTANT_CHARS);
    if (!content) return null;
    messages.push({ role: m.role, content });
  }
  if (messages[0].role !== 'user' || messages[messages.length - 1].role !== 'user') return null;

  let context = null;
  if (b.mode === 'item') {
    const c = b.context;
    if (!c || typeof c !== 'object') return null;
    context = {
      title: str(c.title, 120),
      stem: str(c.stem, 1500),
      step: str(c.step, 300),
      done: Array.isArray(c.done) ? c.done.slice(0, 8).map(x => str(x, 300)) : [],
      options: Array.isArray(c.options) ? c.options.slice(0, 12).map(x => str(x, 200)) : [],
      hints: Array.isArray(c.hints) ? c.hints.slice(0, 3).map(x => str(x, 300)) : []
    };
    if (!context.stem || !context.step) return null;
  }
  return { mode: b.mode, messages, context, strict: b.strict === true };
}

function systemPrompt({ mode, context, strict }) {
  const parts = [BASE_PROMPT, mode === 'item' ? ITEM_RULES : CONCEPT_RULES];
  if (context) {
    parts.push([
      `Soal: ${context.title}`,
      context.stem,
      context.done.length ? `Langkah yang sudah selesai: ${context.done.join(' | ')}` : '',
      `Langkah yang sedang dikerjakan: ${context.step}`,
      context.options.length ? `Pilihan jawaban: ${context.options.join(' | ')}` : '',
      context.hints.length ? `Petunjuk bawaan aplikasi (boleh dipakai, sudah aman): ${context.hints.join(' | ')}` : ''
    ].filter(Boolean).join('\n'));
  }
  if (strict) parts.push(STRICT_RULE);
  return parts.join('\n\n');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'method' });

  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  if (limited(ip)) return json(429, { error: 'busy' });

  let body;
  try { body = parseBody(await req.json()); } catch { body = null; }
  if (!body) return json(400, { error: 'bad_request' });

  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 4000,
      output_config: { effort: 'low' }, // jawaban tutor singkat; effort rendah cukup & hemat
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default', // bila model menolak karena pengaman, server Anthropic mencoba model cadangan
      system: systemPrompt(body),
      messages: body.messages
    });
    if (response.stop_reason === 'refusal') return json(200, { error: 'refused' });
    const text = response.content.filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
    if (!text) return json(502, { error: 'empty' });
    return json(200, { text });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json(429, { error: 'busy' });
    if (e instanceof Anthropic.AuthenticationError) { console.error('ANTHROPIC_API_KEY salah/tidak ada'); return json(500, { error: 'config' }); }
    if (e instanceof Anthropic.APIError) { console.error('Anthropic API error', e.status); return json(502, { error: 'upstream' }); }
    console.error('tanya-ai gagal'); // tanpa isi pesan siswa (privasi)
    return json(500, { error: 'internal' });
  }
});
