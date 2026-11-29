import { DEFAULT_CLOUD, cloudConfigured } from './cloud';
import { leaksAnswer, trimHistory } from '../domain/learning/aiGuard';

/* Tanya AI (F23) — memanggil Supabase Edge Function `tanya-ai`.
   - Kunci Anthropic HANYA ada di server (secret Edge Function), tidak pernah di aplikasi.
   - Fitur tambahan, bukan fungsi inti: tanpa internet aplikasi tetap jalan (aturan 19).
   - Yang dikirim: isi soal latihan + pertanyaan siswa. Tanpa kode siswa, tanpa ID perangkat (aturan 18).
   - Bila balasan memuat jawaban akhir (F05), minta ulang sekali dalam mode ketat; masih bocor → tidak ditampilkan. */

export const FUNCTION_NAME = 'tanya-ai';
const TIMEOUT_MS = 45_000;

/**
 * @param {{ mode: 'item'|'concept', context?: object, history: {role:string,text:string}[], guard?: RegExp[] }} req
 * @returns {Promise<{ text: string } | { error: 'notReady'|'offline'|'error'|'leaked'|'refused' }>}
 */
export async function askAi(req, cfg = DEFAULT_CLOUD, fetchFn = globalThis.fetch) {
  if (!cloudConfigured(cfg)) return { error: 'notReady' };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { error: 'offline' };
  const messages = trimHistory(req.history);
  if (!messages.length || messages[messages.length - 1].role !== 'user') return { error: 'error' };

  for (const strict of [false, true]) {
    const r = await call(cfg, { mode: req.mode, context: req.context ?? null, messages, strict }, fetchFn);
    if ('error' in r) return r;
    if (!leaksAnswer(r.text, req.guard)) return r;
  }
  return { error: 'leaked' };
}

async function call(cfg, body, fetchFn) {
  const headers = { 'Content-Type': 'application/json', apikey: cfg.key };
  if (cfg.key.startsWith('eyJ')) headers.Authorization = `Bearer ${cfg.key}`;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), TIMEOUT_MS) : null;
  try {
    const res = await fetchFn(`${cfg.url}/functions/v1/${FUNCTION_NAME}`, {
      method: 'POST', headers, body: JSON.stringify(body), signal: ctrl?.signal
    });
    let data = null;
    try { data = await res.json(); } catch { /* bukan JSON */ }
    if (data?.error === 'refused') return { error: 'refused' };
    // validasi manual data dari luar (agents.md §4)
    if (!res.ok || typeof data?.text !== 'string' || !data.text.trim()) return { error: 'error' };
    return { text: data.text.trim().slice(0, 4000) };
  } catch {
    return { error: 'error' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
