/* Pengaman fitur Tanya AI (F23). Modul murni: tanpa jaringan, tanpa React.
   - F05: AI tidak boleh menampilkan jawaban akhir soal yang sedang dikerjakan → leaksAnswer() menyaring balasan.
   - Aturan 7: butir tes (isTestItem) tidak pernah dikirim ke AI.
   - Aturan 18: pertanyaan siswa dibersihkan dari email/nomor HP sebelum dikirim. */

export const MAX_QUESTION = 400;   // karakter per pertanyaan
export const MAX_TURNS = 12;       // pesan yang dikirim ulang ke server (riwayat percakapan)

const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };

/** Desimal berkoma untuk n/d bila berakhir ≤ 4 angka di belakang koma (0,375), selain itu null */
function decimalComma(n, d) {
  for (let k = 0; k <= 4; k++) {
    const scaled = (n * 10 ** k) / d;
    if (Number.isInteger(scaled)) {
      const s = (scaled / 10 ** k).toFixed(k);
      return s.replace('.', ',');
    }
  }
  return null;
}

/**
 * Bentuk-bentuk jawaban akhir sebuah langkah yang tidak boleh muncul di balasan AI.
 * Pecahan: 3/8 dan bentuk sederhananya, desimal (0,375 / 0.375), persen (37,5%).
 * Bilangan: ditulis sebagai kesimpulan ("= 6", "adalah 6", "jawabannya 6").
 * @param {any} check  `step.check` / `quest.check`
 * @returns {RegExp[]}
 */
export function answerPatterns(check) {
  if (!check) return [];
  const pats = [];
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (check.type === 'fraction' && Array.isArray(check.answer)) {
    const [n, d] = check.answer;
    const g = gcd(n, d);
    const forms = new Set([`${n}/${d}`, `${n / g}/${d / g}`]);
    for (const f of forms) {
      const [a, b] = f.split('/');
      // 3/8, 3 / 8, "3 per 8", "3 dari 8"
      pats.push(new RegExp(`(^|[^\\d,.])${a}\\s*(/|per|dari)\\s*${b}(?![\\d])`, 'i'));
    }
    const dec = decimalComma(n, d);
    if (dec && dec !== '0' && dec !== '1') {
      pats.push(new RegExp(`(^|[^\\d])${esc(dec)}(?![\\d])`));
      pats.push(new RegExp(`(^|[^\\d])${esc(dec.replace(',', '.'))}(?![\\d])`));
      const pct = decimalComma(n * 100, d);
      if (pct) pats.push(new RegExp(`(^|[^\\d])${esc(pct)}\\s*%`));
    }
  } else if (check.type === 'number' && typeof check.answer === 'number') {
    const v = esc(String(check.answer).replace('.', ','));
    pats.push(new RegExp(`(=|adalah|ialah|yaitu|jawaban(nya)?|hasil(nya)?)\\s*:?\\s*${v}(?![\\d,])`, 'i'));
  }
  return pats;
}

/** true bila balasan AI memuat jawaban akhir (salah satu pola) */
export function leaksAnswer(text, patterns) {
  if (!text || !patterns?.length) return false;
  const flat = text.replace(/\*\*/g, '').replace(/\\frac\{(\d+)\}\{(\d+)\}/g, '$1/$2');
  return patterns.some(p => p.test(flat));
}

/** Bersihkan pertanyaan siswa: buang email & nomor HP, rapikan spasi, potong panjang. */
export function sanitizeQuestion(text) {
  return String(text ?? '')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email dihapus]')
    .replace(/(\+62|62|0)8[\d\s-]{7,13}\d/g, '[nomor dihapus]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_QUESTION);
}

const plainStem = (s) => String(s ?? '').replace(/\[\[([^\]]+)\]\]/g, '$1');

/**
 * Konteks soal yang dikirim ke AI. Tanpa kunci jawaban; tanpa data siswa.
 * @param {any} item  butir latihan (PRACTICE_ITEMS)
 * @param {number} stepIdx  indeks langkah yang sedang dikerjakan
 */
export function itemContext(item, stepIdx) {
  if (!item || item.isTestItem) throw new Error('Butir tes tidak boleh dikirim ke AI');
  const step = item.steps[stepIdx];
  return {
    title: item.title,
    stem: plainStem(item.stem),
    done: item.steps.slice(0, stepIdx).map(s => s.prompt),
    step: step.prompt,
    options: Array.isArray(step.check.options) ? step.check.options : undefined,
    hints: step.hints   // petunjuk bawaan: sudah dirancang tanpa jawaban
  };
}

/** Riwayat percakapan → format yang dikirim (role user/assistant, isi teks, dipotong ke MAX_TURNS terakhir) */
export function trimHistory(messages) {
  const rows = messages.filter(m => (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text);
  let out = rows.slice(-MAX_TURNS);
  while (out.length && out[0].role !== 'user') out = out.slice(1);   // API: pesan pertama harus dari user
  return out.map(m => ({ role: m.role, content: m.text }));
}
