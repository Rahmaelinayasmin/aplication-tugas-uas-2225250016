import { useApp } from '../../app/store';
import { logHint } from '../../data/repo';
import { AI_TEXT, CONCEPT_SUGGESTIONS } from '../../domain/content/aiPrompts';
import { AiChat } from '../components/AiChat';
import { Empty, TopBar } from '../components/common';

/* F23 · Tanya Konsep: pertanyaan bebas tentang Konsep Dasar Peluang. Tidak terkait soal tes mana pun (aturan 7). */
export function AskAiScreen() {
  const { student, settings } = useApp();
  // Hanya jumlah pertanyaan yang dicatat (penelitian), isi pertanyaan tidak disimpan
  const onAsk = () => { if (student) void logHint({ studentCode: student.code, itemId: 'TANYA-KONSEP', stepNo: 0, level: 0, trigger: 'ai', ts: Date.now() }); };
  return (
    <main className="screen">
      <TopBar title="Tanya AI" sub="Tanya konsep peluang" />
      <section className="card">
        {settings.ai === false ? <Empty>Tanya AI sedang dimatikan oleh guru.</Empty>
          : <AiChat mode="concept" intro={AI_TEXT.conceptIntro} suggestions={CONCEPT_SUGGESTIONS} onAsk={onAsk} />}
      </section>
    </main>
  );
}
