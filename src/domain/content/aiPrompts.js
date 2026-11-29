/* Konten fitur Tanya AI (F23). Teks UI pendek (≤ 20 kata), sapaan "kamu". */

export const AI_TEXT = {
  privacy: 'Jangan tulis nama, nomor HP, atau alamatmu.',
  itemIntro: 'Tanya bagian yang bikin bingung. AI kasih petunjuk, bukan jawaban.',
  conceptIntro: 'Tanya apa saja tentang peluang. Jawaban AI bisa keliru, cek lagi ya.',
  offline: 'Tanya AI butuh internet. Petunjuk biasa tetap bisa dipakai.',
  error: 'AI sedang tidak bisa dihubungi. Coba lagi sebentar lagi.',
  notReady: 'Tanya AI belum diatur di HP ini. Minta bantuan guru.',
  leaked: 'AI hampir memberi jawabannya. Coba pakai petunjuk, lalu tanya lagi bagian yang bingung.',
  refused: 'Pertanyaan itu tidak bisa dijawab. Coba tanya tentang peluang, ya.',
  placeholder: 'Tulis pertanyaanmu…',
  thinking: 'AI sedang berpikir…'
};

/** Pertanyaan pemantik di layar Tanya Konsep */
export const CONCEPT_SUGGESTIONS = [
  'Apa bedanya ruang sampel dan titik sampel?',
  'Kenapa peluang tidak bisa lebih dari 1?',
  'Apa bedanya peluang empirik dan teoretis?',
  'Bagaimana cara membuat diagram pohon dua koin?'
];

/** Pertanyaan pemantik di dalam soal latihan */
export const ITEM_SUGGESTIONS = [
  'Aku bingung mulai dari mana.',
  'Apa yang dimaksud soal ini?',
  'Bagaimana cara mencari n(S)?'
];
