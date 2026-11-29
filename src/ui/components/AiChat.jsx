import { useEffect, useRef, useState } from 'react';
import { askAi } from '../../data/aiTutor';
import { sanitizeQuestion, MAX_QUESTION } from '../../domain/learning/aiGuard';
import { AI_TEXT } from '../../domain/content/aiPrompts';

/* Percakapan Tanya AI (F23). Tanpa animasi (D3). Balasan ditampilkan sebagai teks biasa, bukan HTML.
   Percakapan tidak disimpan: hilang saat soal/layar ditutup (privasi). */
export function AiChat({ mode, context, guard, suggestions = [], intro, onAsk }) {
  const [msgs, setMsgs] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const endRef = useRef(null);

  useEffect(() => { endRef.current?.scrollIntoView?.({ block: 'nearest' }); }, [msgs, busy]);

  async function send(raw) {
    const q = sanitizeQuestion(raw);
    if (!q || busy) return;
    const history = [...msgs, { role: 'user', text: q }];
    setMsgs(history); setInput(''); setNotice(null); setBusy(true);
    onAsk?.();
    const r = await askAi({ mode, context, history, guard });
    setBusy(false);
    if ('text' in r) setMsgs([...history, { role: 'assistant', text: r.text.replace(/\*\*/g, '') }]);
    else {
      // pertanyaan dikembalikan ke kotak isian agar siswa bisa mencoba lagi
      setMsgs(msgs); setInput(q);
      setNotice(AI_TEXT[r.error] ?? AI_TEXT.error);
    }
  }

  return (
    <div className="ai-chat">
      {intro && <p className="note">{intro}</p>}
      {msgs.length > 0 && (
        <ol className="ai-msgs" aria-live="polite">
          {msgs.map((m, i) => <li key={i} className={'ai-msg ' + m.role}><b>{m.role === 'user' ? 'Kamu' : 'AI'}</b><p>{m.text}</p></li>)}
          {busy && <li className="ai-msg assistant"><b>AI</b><p className="note">{AI_TEXT.thinking}</p></li>}
          <li ref={endRef} aria-hidden="true" />
        </ol>
      )}
      {!msgs.length && !busy && suggestions.length > 0 && (
        <div className="row">
          {suggestions.map(s => <button key={s} className="chip small" onClick={() => void send(s)}>{s}</button>)}
        </div>
      )}
      {notice && <p className="fb warn">{notice}</p>}
      <form className="ai-form" onSubmit={e => { e.preventDefault(); void send(input); }}>
        <textarea rows={2} maxLength={MAX_QUESTION} value={input} placeholder={AI_TEXT.placeholder}
          aria-label="Pertanyaan untuk AI" onChange={e => setInput(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(input); } }} />
        <button className="btn primary" type="submit" disabled={busy || !input.trim()}>Kirim</button>
      </form>
      <p className="note small-note">{AI_TEXT.privacy}</p>
    </div>
  );
}
