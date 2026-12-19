import { useDialogFocus } from '../hooks/useDialogFocus';
import { useEffect, useMemo, useRef, useState } from 'react';
import { request, phoneticsAudioUrl } from '../api/client';
import { useRecorder } from '../hooks/useRecorder';

import { PhoneticsCourse } from './PhoneticsCourse';
import { VoiceComparison } from './VoiceComparison';
import { ContrastPractice } from './ContrastPractice';
import { readingNotes, splitReading, type WordReading } from './phoneticsNavigation';
import { PhoneticsReference } from './PhoneticsReference';
import type { Diagram } from './ArticulationPlate';
import { soundInventory } from './articulationMotion';
import { ArticulationLesson } from './ArticulationLesson';
import { AudioClip } from './AudioClip';
import { ChoiceGroup } from './ChoiceGroup';
import { contrastFor } from './ContrastPractice';

interface Lesson {
  id: string; ipa: string; word: string; name: string; guide_es: string;
  contrast_id: string; contrast_word: string; diagram: Diagram;
}
interface Catalog {
  lessons: Lesson[];
  catalog: { ipa: string; category: string; lesson_id: string | null }[];
}
interface Review { lesson_id: string; attempts: number; correct: number; due: boolean; due_at: string }
interface Challenge { prompt?: string; id: string; options: { id: string; ipa: string }[] }

export function PhoneticsLab({ onClose, reading, returnLabel = 'Return to study' }: { onClose: () => void; reading?: WordReading; returnLabel?: string }) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [selected, setSelected] = useState('kit');
  const [activity,setActivity] = useState<'lesson'|'course'|'browse'>('lesson');
  const [symbolNote, setSymbolNote] = useState('');
  const [tipOpen,setTipOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [answer, setAnswer] = useState<{ correct: boolean; answer_ipa: string; word: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [heard, setHeard] = useState(false);
  const [panel,setPanel] = useState<'movement'|'contrast'|'practice'>('movement');
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const dialog = useRef<HTMLElement>(null);
  const generation = useRef(0);
  const recorder = useRecorder({ onBeforeStart: () => dialog.current?.querySelectorAll('audio').forEach(player => player.pause()) });
  const busyRecording = recorder.isRecording || recorder.state === 'requesting_permission' || recorder.state === 'stopping';
  useEffect(() => { if (busyRecording) setPanel('practice'); },[busyRecording]);
  const lesson = catalog?.lessons.find(item => item.id === selected);
  const inventory = useMemo(()=>soundInventory(catalog?.lessons ?? []),[catalog]);
  const notationQuiz = lesson?.diagram.kind === 'notation' || ['near','square','cure'].includes(selected);

  useDialogFocus(dialog, true, () => { if (!busyRecording) onClose(); }, dialog);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const motion = () => setReducedMotion(media.matches);
    motion(); media.addEventListener('change', motion);
    return () => media.removeEventListener('change', motion);
  }, []);

  useEffect(() => {
    let active = true;
    setError('');
    Promise.all([request<Catalog>('/phonetics/catalog'), request<{ items: Review[] }>('/phonetics/reviews')])
      .then(([content, progress]) => {
        if (!active) return;
        if (content.lessons.some(item => !item.diagram)) {
          setError('Restart the local FluentTube backend to load the updated sound atlas.');
          return;
        }
        setCatalog(content);
        setReviews(progress.items);
        const inventory = content.catalog.map(item => item.ipa);
        const parts = reading ? splitReading(reading.ipa, [...inventory, ...Object.keys(readingNotes)]) : [];
        const first = parts.find(part => !['ˈ','ˌ','ː'].includes(part) && (readingNotes[part] || inventory.includes(part)));
        const note = first && readingNotes[first];
        const initial = first ? readingNotes[first]?.lesson ?? content.catalog.find(item => item.ipa === first)?.lesson_id
                              : progress.items.find(row => row.due && row.attempts)?.lesson_id;
        if (initial) setSelected(initial);
        if (note) setSymbolNote(first + ' · ' + note.note);
      })
      .catch(() => { if (active) setError('Could not load the lab. Check the local server and retry.'); });
    return () => { active = false; };
  }, [retry, reading]);

  useEffect(() => {
    generation.current += 1;
    setChallenge(null); setAnswer(null); setHeard(false); setPending(false); setPanel('movement');
    recorder.resetRecording();
    return () => { generation.current += 1; };
  }, [selected]); // Recording is deliberately scoped to the selected lesson.

  async function startQuiz() {
    const token = generation.current;
    setPending(true); setError(''); setAnswer(null); setChallenge(null); setHeard(false);
    try {
      const next = await request<Challenge>(`/phonetics/quizzes/${selected}`, { method: 'POST' });
      if (generation.current === token) setChallenge(next);
    } catch { if (generation.current === token) setError('Exercise unavailable. Try again.'); }
    finally { if (generation.current === token) setPending(false); }
  }

  async function submitAnswer(id: string) {
    if (!challenge || pending) return;
    const token = generation.current;
    setPending(true); setError('');
    try {
      const result = await request<NonNullable<typeof answer>>(`/phonetics/quizzes/${challenge.id}/answer`,
        { method: 'POST', body: JSON.stringify({ selected_id: id }) });
      if (generation.current !== token) return;
      setAnswer(result);
      const progress = await request<{ items: Review[] }>('/phonetics/reviews');
      if (generation.current === token) setReviews(progress.items);
    } catch { if (generation.current === token) setError('Could not save your answer. Retry the same choice.'); }
    finally { if (generation.current === token) setPending(false); }
  }

  const lessonHeading = useRef<HTMLHeadingElement>(null);
  const chartSearch = useRef<HTMLInputElement>(null);
  function selectLesson(id: string) {
    setActivity('lesson'); setSymbolNote(''); setTipOpen(false); setSelected(id);
    requestAnimationFrame(() => lessonHeading.current?.focus({ preventScroll:true }));
  }
  return <section ref={dialog} role="dialog" aria-modal="true" aria-label="Phonetics Lab" tabIndex={-1}
    className="lab-workspace"
    onPlayCapture={event => dialog.current?.querySelectorAll('audio').forEach(player => { if (player !== event.target || busyRecording) player.pause(); })}>
    <div className="lab-shell">
      <header className="lab-header"><div><h1>Phonetics Lab</h1><small>Southern British pronunciation</small></div>
        <nav aria-label="Lab activities"><ChoiceGroup label="Lab activity" value={activity}
          options={[{value:'lesson',label:'Sound lesson'},{value:'browse',label:'Browse sounds'},{value:'course',label:'Guided course'}]} disabled={busyRecording}
          onChange={setActivity}/></nav>
        <button className="secondary-button" disabled={busyRecording} onClick={onClose}>{returnLabel}</button></header>
      {error && <div role="alert"><p>{error}</p><button className="quiet-button" onClick={() => setRetry(value => value + 1)}>Retry loading</button></div>}
      {!catalog && !error && <p role="status">Loading lessons…</p>}
      {catalog && reading && activity==='lesson' && <section className="reading-bridge" aria-label="Sounds in the dictionary reading">
        <h2>{reading.word} · {reading.ipa}</h2><div role="group" aria-label="Choose a sound from this reading">{splitReading(reading.ipa,[...catalog.catalog.map(i => i.ipa), ...Object.keys(readingNotes)]).map((part,i) => {
        const note = readingNotes[part];
        const id = note?.lesson ?? catalog.catalog.find(item => item.ipa === part)?.lesson_id;
        return id || note ? <button className="secondary-button" key={i} disabled={busyRecording} onClick={() => { if (id) selectLesson(id); setSymbolNote(note ? part + ' · ' + note.note : ''); }}>{part}</button> : <span key={i}>{part}</span>;
      })}</div>{symbolNote && <div role="status" className="reading-note">{symbolNote}{symbolNote.startsWith('i ·') && <AudioClip label="Happy vowel example" src={phoneticsAudioUrl('/examples/happy')}/>}</div>}</section>}
      {activity==='course' && <PhoneticsCourse/>}
      {activity==='browse' && <div className="sound-browser">
      <aside>
        <nav aria-label="Review queue" className="rounded-panel border border-border bg-surface p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold text-sm">Review today</h2>
            <span className="text-[11px] font-mono text-accent">{reviews.filter(row => row.attempts > 0).length} practised</span>
          </div>
          <p className="text-xs text-text-muted">Perception practice from your listening exercises.</p>
          <div className="flex flex-wrap gap-2 pt-1">
            {reviews.filter(row => row.due && row.attempts > 0).map(row => (
              <button disabled={busyRecording} key={row.lesson_id} className="secondary-button" onClick={() => selectLesson(row.lesson_id)}>
                /{catalog?.lessons.find(item => item.id === row.lesson_id)?.ipa}/ · Due
              </button>
            ))}
            {reviews.length > 0 && !reviews.some(row => row.due && row.attempts > 0) && (
              <p className="text-xs text-text-secondary">No scheduled reviews due. Choose a symbol to practise.</p>
            )}
          </div>
        </nav>
        {catalog && <PhoneticsReference disabled={busyRecording} onPractice={selectLesson}/>}
      </aside>
      <section className="sound-index">
        <div className="sound-search-row">
          <label className="block text-xs font-semibold text-text-secondary" htmlFor="phonetics-sound-search">Search IPA or example</label>
          <div className="relative mt-1">
            <input
              id="phonetics-sound-search"
              ref={chartSearch}
              placeholder="Filter by symbol or keyword (e.g. iː, sheep)"
              className="block w-full bg-background border border-border rounded-control px-3 py-2 pr-8 text-sm text-text-primary"
              value={search}
              onChange={event => setSearch(event.target.value)}
            />
            {search && (
              <button
                type="button"
                aria-label="Clear sound search"
                onClick={() => { setSearch(''); chartSearch.current?.focus(); }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-text-secondary hover:text-white text-xs px-1"
              >
                ×
              </button>
            )}
          </div>
        </div>
        {['Vowels', 'Diphthongs', 'Consonants', 'Stress & symbols'].map(category => {
          const matching = catalog?.catalog.filter(item =>
            item.category === category &&
            `${item.ipa} ${catalog.lessons.find(row => row.id === item.lesson_id)?.word || ''}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
          ) ?? [];
          return (
            <div key={category}>
              <h2 className="font-semibold text-sm mb-2">{category}</h2>
              <div className="flex flex-wrap gap-2">
                {matching.map(item => {
                  const keyword = catalog?.lessons.find(row => row.id === item.lesson_id)?.word;
                  return (
                    <button
                      type="button"
                      key={item.ipa}
                      disabled={!item.lesson_id || busyRecording}
                      aria-pressed={item.lesson_id === selected}
                      className="secondary-button sound-tile disabled:opacity-40"
                      title={item.lesson_id ? `Open lesson: /${item.ipa}/ (${keyword ?? ''})` : 'Reference symbol; lesson not yet authored'}
                      onClick={() => item.lesson_id && selectLesson(item.lesson_id)}
                    >
                      <span className="sound-tile-ipa">{item.ipa}</span>
                      {keyword && <small className="sound-tile-word">{keyword}</small>}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </section></div>}
      {activity==='lesson' && lesson && <article key={selected} aria-label={'Lesson '+lesson.ipa} className="lab-lesson" data-panel={panel}>
        <header className="lesson-heading"><div><small>{lesson.name}</small><h2 ref={lessonHeading} tabIndex={-1}>{lesson.diagram.kind === 'notation' ? lesson.ipa : '/' + lesson.ipa + '/'} · {lesson.word}</h2></div>
          <button className="lesson-tip-toggle quiet-button" aria-expanded={tipOpen} aria-controls="lesson-guide" onClick={()=>setTipOpen(!tipOpen)}>Sound tip</button>
          <p id="lesson-guide" data-expanded={tipOpen}>{lesson.guide_es}</p></header>
        <ChoiceGroup className="lesson-mobile-nav" label="Lesson section" value={panel} onChange={setPanel} disabled={busyRecording}
          options={[{value:'movement',label:'How to form it'},...(contrastFor(selected) ? [{value:'contrast' as const,label:'Contrast'}] : []),{value:'practice',label:'Practise'}]}/>
        <div className="lesson-columns">
          <section className="lesson-panel movement-panel"><ArticulationLesson inventory={inventory} word={lesson.word} ipa={lesson.ipa} model={lesson.diagram}
              reducedMotion={reducedMotion} recording={busyRecording} src={phoneticsAudioUrl('/audio/'+selected)}/>
          </section>
          {contrastFor(selected) && <section className="lesson-panel contrast-panel"><ContrastPractice lessonId={selected} recorder={recorder}/></section>}
          <section className="lesson-panel practice-panel">
          <VoiceComparison recorder={recorder} lessonId={selected} word={lesson.word}/>
          <div className="ear-training border border-border rounded-panel p-3.5 space-y-2.5 bg-background/40">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
              Optional ear training · {lesson.ipa} / {catalog?.lessons.find(l => l.id === lesson.contrast_id)?.ipa}
            </h3>
            <p className="text-sm font-medium text-text-primary">{notationQuiz ? 'Read the notation' : 'Can you hear the contrast?'}</p>
            <p className="text-xs text-text-secondary">{notationQuiz ? 'Choose the symbol that matches the description.' : 'Listen once, then choose the sound you heard.'}</p>
            <button type="button" disabled={pending || busyRecording} className="primary-button" onClick={startQuiz}>{challenge ? 'New exercise' : notationQuiz ? 'Start notation exercise' : 'Start listening exercise'}</button>
            {challenge && <div className="space-y-3 pt-1">{challenge.prompt ? <p className="text-sm">{challenge.prompt}</p> : <AudioClip quiz disabled={busyRecording} label="Mystery word" src={phoneticsAudioUrl('/quizzes/'+challenge.id+'/audio')} onEnded={() => setHeard(true)}/>}
              <div className="flex gap-2 flex-wrap">{challenge.options.map(option => <button type="button" key={option.id} disabled={(!heard && !challenge.prompt) || pending || Boolean(answer)} className="secondary-button" onClick={() => submitAnswer(option.id)}>/{option.ipa}/</button>)}</div>
              {!heard && !challenge.prompt && <p className="text-xs text-text-muted">Listen to the full clip to unlock the choices.</p>}
              {answer && <p role="status" className="text-sm text-text-primary">{answer.correct ? 'Correct.' : challenge.prompt ? 'Check the highlighted notation.' : 'Listen again.'} {challenge.prompt ? 'Symbol' : 'You heard'} {answer.answer_ipa} in “{answer.word}”. Saved for review.</p>}
            </div>}
            {reviews.filter(row => row.lesson_id === selected && row.attempts > 0).map(row => <p key={row.lesson_id} className="text-xs text-text-secondary">{row.correct}/{row.attempts} listening answers correct. Next review {new Date(row.due_at).toLocaleDateString()}.</p>)}
          </div>
          </section>
        </div>
      </article>}
    </div>
  </section>;
}
