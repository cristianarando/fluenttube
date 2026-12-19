import { useState } from 'react';
import { ChoiceGroup } from './ChoiceGroup';

const topics = ['Reading IPA','Quick check','Common patterns','Accents','Spelling','Glossary'];

const checks = [
  { question:'What does ˈ indicate in /bəˈnɑːnə/?', choices:['The following syllable carries primary stress','The preceding vowel is long'], correct:0, lesson:'primary', tip:'The stress mark precedes the prominent syllable: NA in banana.' },
  { question:'When moving from fan to van, what changes primarily?', choices:['The point of contact','Vocal fold vibration (voicing)'], correct:1, lesson:'v', tip:'Keep the upper incisors near the lower lip and add voicing for /v/.' },
  { question:'What happens during the vowel in light?', choices:['The tongue glides towards a closer, front position','The tongue remains in a fixed position'], correct:0, lesson:'price', tip:'The movement of /aɪ/ happens smoothly within a single syllable.' },
];

export function PhoneticsReference({disabled,onPractice}:{disabled:boolean;onPractice:(id:string)=>void}) {
  const [topic,setTopic] = useState(0);
  const [answers,setAnswers] = useState<Record<number,number>>({});
  return <details className="rounded-panel border border-border p-4"><summary className="cursor-pointer font-semibold">Reference guide and initial diagnostic</summary>
    <div className="mt-4 space-y-4 text-sm"><ChoiceGroup label="Reference topic" value={String(topic)} options={topics.map((label,i)=>({label,value:String(i)}))} onChange={v=>setTopic(Number(v))}/>
      <section hidden={topic!==0}><h3>Reading the chart</h3><p>Slashes indicate phonemes: /ʃ/ is the opening sound in ship. Square brackets show phonetic realisation: [pʰ] includes the burst of air in pin. ˈ and ˌ precede the stressed syllable; ː follows a long vowel.</p></section>
      <section hidden={topic!==1}><h3>Find a starting point</h3><p>These three quick checks help orient your conceptual practice; they do not grade your voice.</p>
        {checks.map((c,i)=><fieldset key={c.lesson} className="mt-3 border-0 p-0 m-0 space-y-1.5">
          <legend className="text-xs font-medium text-text-primary">{c.question}</legend>
          <div className="grid gap-1.5">
            {c.choices.map((s,j)=>(
              <label key={s} className={`flex items-start gap-2 rounded-control border px-3 py-2 text-xs cursor-pointer transition ${answers[i]===j ? 'border-accent bg-accent/10 text-text-primary' : 'border-border bg-background/50 text-text-secondary hover:border-text-muted'}`}>
                <input
                  type="radio"
                  name={`phonetics-check-${i}`}
                  checked={answers[i]===j}
                  onChange={()=>setAnswers(a=>({...a,[i]:j}))}
                  className="mt-0.5 shrink-0"
                />
                <span>{s}</span>
              </label>
            ))}
          </div>
          {answers[i]!==undefined && <p role="status" className="text-xs text-text-secondary pt-0.5">{answers[i]===c.correct ? 'Correct. ' : 'Note this: '}{c.tip} <button type="button" className="quiet-button p-1 text-accent" disabled={disabled} onClick={()=>onPractice(c.lesson)}>Open lesson</button></p>}
        </fieldset>)}</section>
      <section hidden={topic!==2}><h3>Common interference patterns</h3><p>If ship and sheep sound identical to you, alternate both lessons and listen closely to vowel quality as well as length. If you tend to insert a vowel before stop clusters, hold /s/ cleanly first and link smoothly into /t/. Focus only on contrasts you notice in your own speech.</p></section>
      <section hidden={topic!==3}><h3>Contrasts and regional variation</h3><p>This chart uses Southern Standard British English as its baseline. NEAR, SQUARE, and CURE vary widely across speakers; a traditional transcription does not force every speaker to produce the same glide. You can also consult the <a className="underline" href="https://www.internationalphoneticassociation.org/content/ipa-chart" target="_blank" rel="noreferrer">International Phonetic Association chart</a> to locate symbols.</p></section>
      <section hidden={topic!==4}><h3>Spelling and sound</h3><p>The spelling ea sounds completely different in sea and head. Conversely, see and sea share the exact same pronunciation in this variety. Always check the whole word before generalising a spelling rule.</p></section>
      <section hidden={topic!==5}><h3>Glossary · edition 1</h3><dl><dt>Minimal pair</dt><dd>Two words distinguished by a single phoneme, such as fan and van.</dd><dt>Voicing</dt><dd>Vibration of the vocal folds during articulation.</dd><dt>Lexical stress</dt><dd>Relative prominence of a syllable within a word.</dd><dt>Intonation</dt><dd>Movement of vocal pitch across an utterance.</dd></dl></section>
    </div></details>;
}
