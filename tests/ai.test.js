import { describe, expect, it } from 'vitest';
import { answerPatterns, itemContext, leaksAnswer, sanitizeQuestion, trimHistory, MAX_TURNS } from '../src/domain/learning/aiGuard';
import { askAi } from '../src/data/aiTutor';
import { PRACTICE_ITEMS } from '../src/domain/content/practiceItems';
import { TEST_ITEMS } from '../src/domain/content/testItems';

describe('aiGuard · answerPatterns + leaksAnswer (F05)', () => {
  const frac = answerPatterns({ type: 'fraction', answer: [3, 6] });
  it('mendeteksi pecahan asli, bentuk sederhana, desimal & persen', () => {
    for (const t of ['Jadi peluangnya 3/6.', 'hasilnya 1/2', 'yaitu 3 / 6', '1 per 2', 'sama dengan 0,5', 'atau 0.5', 'sekitar 50%', '**3/6**', '\\frac{1}{2}'])
      expect(leaksAnswer(t, frac), t).toBe(true);
  });
  it('tidak salah tangkap angka lain', () => {
    for (const t of ['Ada 6 mata dadu. Mana yang ganjil?', 'Contoh: kartu 1–5, peluang ganjil 3/5.', 'n(S) dadu ada berapa?', '13/60 bukan', '0,55'])
      expect(leaksAnswer(t, frac), t).toBe(false);
  });
  it('pecahan dengan desimal tak berhingga tidak membuat pola desimal', () => {
    const p = answerPatterns({ type: 'fraction', answer: [1, 3] });
    expect(leaksAnswer('kira-kira 0,33', p)).toBe(false);
    expect(leaksAnswer('jawabannya 1/3', p)).toBe(true);
  });
  it('bilangan: hanya bila ditulis sebagai kesimpulan', () => {
    const p = answerPatterns({ type: 'number', answer: 6 });
    expect(leaksAnswer('Jadi n(S) = 6.', p)).toBe(true);
    expect(leaksAnswer('jawabannya 6', p)).toBe(true);
    expect(leaksAnswer('Dadu bersisi 6. Coba sebutkan mata dadunya.', p)).toBe(false);
  });
  it('tanpa pola → tidak pernah bocor', () => {
    expect(leaksAnswer('apa saja', [])).toBe(false);
    expect(answerPatterns({ type: 'choice', options: ['a'], correct: 0 })).toEqual([]);
  });
});

describe('aiGuard · sanitizeQuestion (aturan 18)', () => {
  it('menghapus email & nomor HP, memotong panjang', () => {
    expect(sanitizeQuestion('email aku a.b@x.co.id ya')).toBe('email aku [email dihapus] ya');
    expect(sanitizeQuestion('wa 0812-3456-7890 dong')).toBe('wa [nomor dihapus] dong');
    expect(sanitizeQuestion('x'.repeat(1000)).length).toBe(400);
    expect(sanitizeQuestion('  halo \n  kak ')).toBe('halo kak');
  });
});

describe('aiGuard · itemContext (aturan 7)', () => {
  it('menolak butir tes', () => {
    expect(() => itemContext({ ...TEST_ITEMS[0], isTestItem: true }, 0)).toThrow();
  });
  it('tidak memuat kunci jawaban, kata kunci [[..]] dibersihkan', () => {
    const item = PRACTICE_ITEMS[0];
    const c = itemContext(item, 1);
    expect(c.stem).not.toContain('[[');
    expect(c.step).toBe(item.steps[1].prompt);
    expect(c.done).toEqual([item.steps[0].prompt]);
    expect(JSON.stringify(c)).not.toContain('"answer"');
  });
});

describe('aiGuard · trimHistory', () => {
  it('memotong riwayat dan memastikan mulai dari user', () => {
    const msgs = Array.from({ length: 20 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: 'm' + i }));
    const out = trimHistory(msgs);
    expect(out.length).toBeLessThanOrEqual(MAX_TURNS);
    expect(out[0].role).toBe('user');
    expect(out[out.length - 1]).toEqual({ role: 'assistant', content: 'm19' });
  });
});

describe('aiTutor · askAi', () => {
  const cfg = { url: 'https://contoh.supabase.co', key: 'sb_publishable_' + 'x'.repeat(30) };
  const history = [{ role: 'user', text: 'Bingung' }];
  const reply = (body, status = 200) => async () => ({ ok: status < 400, status, json: async () => body });

  it('memanggil Edge Function dengan apikey, tanpa kode siswa', async () => {
    let seen;
    const f = async (url, init) => { seen = { url, init }; return { ok: true, status: 200, json: async () => ({ text: 'Coba hitung n(S) dulu.' }) }; };
    const r = await askAi({ mode: 'concept', history }, cfg, f);
    expect(r).toEqual({ text: 'Coba hitung n(S) dulu.' });
    expect(seen.url).toBe('https://contoh.supabase.co/functions/v1/tanya-ai');
    expect(seen.init.headers.apikey).toBe(cfg.key);
    expect(seen.init.headers.Authorization).toBeUndefined();
    const body = JSON.parse(seen.init.body);
    expect(body).toEqual({ mode: 'concept', context: null, messages: [{ role: 'user', content: 'Bingung' }], strict: false });
  });

  it('jawaban bocor → minta ulang mode ketat → masih bocor → tidak ditampilkan', async () => {
    const bodies = [];
    const f = async (_u, init) => { bodies.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ text: 'Jawabannya 1/2.' }) }; };
    const r = await askAi({ mode: 'item', context: {}, history, guard: answerPatterns({ type: 'fraction', answer: [1, 2] }) }, cfg, f);
    expect(r).toEqual({ error: 'leaked' });
    expect(bodies.map(b => b.strict)).toEqual([false, true]);
  });

  it('mode ketat berhasil → balasan aman ditampilkan', async () => {
    let n = 0;
    const f = async () => ({ ok: true, status: 200, json: async () => ({ text: n++ ? 'Ada berapa sisi koin?' : 'Peluangnya 1/2' }) });
    const r = await askAi({ mode: 'item', history, guard: answerPatterns({ type: 'fraction', answer: [1, 2] }) }, cfg, f);
    expect(r).toEqual({ text: 'Ada berapa sisi koin?' });
  });

  it('galat & penolakan', async () => {
    expect(await askAi({ mode: 'concept', history }, { url: '', key: '' }, reply({}))).toEqual({ error: 'notReady' });
    expect(await askAi({ mode: 'concept', history }, cfg, reply({ error: 'busy' }, 429))).toEqual({ error: 'error' });
    expect(await askAi({ mode: 'concept', history }, cfg, reply({ error: 'refused' }))).toEqual({ error: 'refused' });
    expect(await askAi({ mode: 'concept', history }, cfg, async () => { throw new Error('net'); })).toEqual({ error: 'error' });
    expect(await askAi({ mode: 'concept', history: [] }, cfg, reply({ text: 'x' }))).toEqual({ error: 'error' });
  });
});

describe('AiChat · render', () => {
  it('menampilkan pemantik, kotak isian, dan catatan privasi', async () => {
    const { createElement } = await import('react');
    const { renderToString } = await import('react-dom/server');
    const { AiChat } = await import('../src/ui/components/AiChat.jsx');
    const html = renderToString(createElement(AiChat, { mode: 'concept', intro: 'Halo', suggestions: ['Apa itu ruang sampel?'] }));
    expect(html).toContain('Apa itu ruang sampel?');
    expect(html).toContain('textarea');
    expect(html).toContain('Jangan tulis nama');
  });
});
