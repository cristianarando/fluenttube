import {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {ArrowLeft, BookOpen, ChevronRight, List, Search, X} from 'lucide-react';
import {useDialogFocus} from '../hooks/useDialogFocus';
import {GrammarArticle} from './GrammarArticle';
import {LessonBrowser} from './LessonBrowser';
import {initial, sections, type Lesson, type Section} from './model';
import {collectionStart, isWord, lessonById, lookup, readPosition, savePosition, wordById, type BrowseFilter, type Destination, type Result} from './navigation';
import {PatternArticle} from './patterns/PatternArticle';
import {PatternBrowser} from './patterns/PatternBrowser';
import type {Pattern} from './patterns/model';
import {Tabs} from '../components/ui/Tabs';
import {Popover} from '../components/ui/Popover';
import './grammar.css';
import './patterns/patterns.css';

const lessonBooks=import.meta.glob<Lesson[]>('./content/*.json',{import:'default'});
const patternBooks=import.meta.glob<Pattern[]>('./patterns/content/*.json',{import:'default'});
type Page = {id:string; lesson:Lesson} | {id:string; pattern:Pattern};
const isMobile=()=>window.matchMedia?.('(max-width: 760px)').matches;

export default function GrammarReader({onClose, lessonId}:{onClose:()=>void; lessonId?:string}) {
  const [current,setCurrent]=useState<Destination>(() =>
    lessonId && lessonById.has(lessonId) ? {id:lessonId, section:'form', offset:0} : readPosition()
  );
  const [page,setPage]=useState<Page>();
  const [failed,setFailed]=useState(false);
  const [retry,setRetry]=useState(0);
  const [trail,setTrail]=useState<Destination[]>([]);
  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState<(BrowseFilter & {collection:string})>();
  const [mobileNav,setMobileNav]=useState(false);
  const [outlineOpen,setOutlineOpen]=useState(false);
  const dialog=useRef<HTMLElement>(null);
  const input=useRef<HTMLInputElement>(null);
  const mobileButton=useRef<HTMLButtonElement>(null);
  const body=useRef<HTMLDivElement>(null);
  const position=useRef(current);
  const last=useRef({lesson:initial,word:collectionStart('modals')});
  const word=isWord(current)?wordById.get(current.id):undefined;
  const lesson=lessonById.get(current.id);
  const active=page?.id===current.id?page:undefined;
  const results=useMemo(()=>lookup(query),[query]);
  useDialogFocus(dialog,true,onClose,isMobile()?mobileButton:input);

  useEffect(()=>{
    let live=true;
    setFailed(false);
    async function open() {
      if(word) {
        const book=await patternBooks['./patterns/content/'+word.collection+'.json']();
        const item=book.find(w=>word.collection+'/'+w.id===word.id);
        if(!item) throw Error('Missing word');
        if(live) setPage({id:word.id,pattern:item});
      } else if(lesson) {
        const book=await lessonBooks['./content/'+lesson.level+'.json']();
        const item=book.find(l=>l.id===lesson.id);
        if(!item) throw Error('Missing lesson');
        if(live) setPage({id:lesson.id,lesson:item});
      }
    }
    open().catch(()=>{if(live)setFailed(true);});
    return ()=>{live=false;};
  },[word,lesson,retry]);
  useLayoutEffect(()=>{
    const el=body.current;
    if(!el || !active || mobileNav) return;
    const pos=position.current;
    const top=isWord(pos)?0:el.querySelector<HTMLElement>('[data-section="'+pos.section+'"]')?.offsetTop;
    if(top!==undefined) el.scrollTop=top+pos.offset;
  },[current,active,mobileNav]);

  function remember() {
    const el=body.current;
    if(!el || !active || mobileNav || position.current.id!==current.id) return;
    if(isWord(current)) position.current={...current,offset:el.scrollTop};
    else {
      const items=Array.from(el.querySelectorAll<HTMLElement>('[data-section]'));
      const part=items.filter(node=>node.offsetTop<=el.scrollTop+2).pop()??items[0];
      if(!part) return;
      position.current={id:current.id,section:part.dataset.section as Section,offset:Math.max(0,el.scrollTop-part.offsetTop)};
    }
    savePosition(position.current);
  }
  function visit(pos:Destination,save=true,showIndex=false) {
    const prev=position.current;
    if(isWord(prev)) last.current.word=prev;
    else last.current.lesson=prev;
    if(save && (prev.id!==pos.id || prev.section!==pos.section)) setTrail(old=>[...old,prev]);
    position.current=pos;
    savePosition(pos);
    setCurrent(pos);
    setQuery('');
    setMobileNav(showIndex && !!isMobile());
    if(!showIndex || !isMobile()) requestAnimationFrame(()=>body.current?.focus({preventScroll:true}));
  }
  function back() {
    visit(trail[trail.length-1],false);
    setTrail(old=>old.slice(0,-1));
  }
  function choose(hit:Result) {
    setFilter(hit.filter?{...hit.filter,collection:hit.destination.id.split('/')[0]}:undefined);
    visit(hit.destination,true,!!hit.filter || hit.detail==='Collection');
  }
  function switchView(toWords:boolean) {
    setQuery('');
    if(toWords!==!!word) visit(toWords?last.current.word:last.current.lesson,true,true);
  }
  const wordSense=active && 'pattern' in active?active.pattern.senses.find(s=>s.id===current.section):undefined;
  return <section ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Grammar reference" className="grammar-workspace">
    <header className="grammar-header"><h1><BookOpen size={21}/>Grammar</h1>
      <Tabs<'lessons'|'words'>
        label="Grammar views"
        value={word?'words':'lessons'}
        className="grammar-views"
        tabClassName="grammar-view-tab"
        activeTabClassName="grammar-view-active"
        onChange={next=>switchView(next==='words')}
        options={[
          {value:'lessons',label:'Lessons'},
          {value:'words',label:'Words & patterns'},
        ]}
      />
      <button ref={mobileButton} className="quiet-button grammar-mobile" aria-expanded={mobileNav}
        onClick={()=>{setMobileNav(!mobileNav);if(!mobileNav)requestAnimationFrame(()=>input.current?.focus());}}>
        <List size={16}/>{mobileNav?'Read topic':'Browse topics'}</button>
      <button className="quiet-button grammar-close" onClick={onClose}><X size={17}/>Close Grammar</button>
    </header>
    <div className="grammar-layout" data-browsing={mobileNav}>
      <aside className="grammar-sidebar" aria-label="Topic index">
        <label className="grammar-search"><Search size={16}/><input ref={input} aria-label="Search grammar" placeholder="Search lessons or words"
          value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter' && results[0])choose(results[0]);}}/>
          {query && <button aria-label="Clear search" onClick={()=>{setQuery('');input.current?.focus();}}><X size={15}/></button>}
        </label>
        {query.trim()?<nav className="grammar-topics" aria-label="Search results">{results.map(hit=><button key={hit.detail+'|'+hit.destination.id+'|'+hit.title}
          onClick={()=>choose(hit)}><span>{hit.title}<small>{hit.detail}</small></span></button>)}
          {!results.length && <p role="status">No matches for “{query}”. Try a word, a phrase or a lesson title.</p>}</nav>:null}
        <div className="grammar-browse" hidden={!!query.trim()}>
          {word?<PatternBrowser entry={word} section={current.section} filter={word.collection===filter?.collection?filter:undefined}
            onFilter={next=>setFilter({...next,collection:word.collection})}
            visit={visit} openCollection={pos=>{setFilter(undefined);visit(pos,true,true);}}/>:lesson && <LessonBrowser entry={lesson} visit={visit}/>}
        </div>
      </aside>
      <main className="grammar-reading">
        <div className="grammar-tools">{trail.length>0 && <button className="grammar-back" onClick={back} aria-label="Back to previous topic"><ArrowLeft size={15}/>Back</button>}
          {lesson && <Popover
            open={outlineOpen}
            onOpenChange={setOutlineOpen}
            align="right"
            className="grammar-outline-wrap"
            panelClassName="grammar-outline-popover"
            ariaLabel="Sections on this page"
            trigger={(props)=>(
              <button {...props} type="button" className="grammar-outline-trigger">
                <span>On this page</span>
                <ChevronRight size={14}/>
              </button>
            )}
          >
            <nav aria-label="On this page">{(Object.keys(sections) as Section[]).map(section=><button type="button" key={section}
              aria-current={current.section===section?'location':undefined}
              onClick={()=>{setOutlineOpen(false);visit({id:lesson.id,section,offset:0},false);}}>
              {sections[section]}</button>)}</nav>
          </Popover>}
        </div>
        <div className="grammar-reading-body">
          <div className="grammar-scroll" ref={body} tabIndex={-1} onScroll={remember}>
            {failed?<p role="alert">This entry could not be loaded. <button className="quiet-button" onClick={()=>setRetry(n=>n+1)}>Retry</button></p>
              :active && 'lesson' in active && lesson?<GrammarArticle entry={lesson} lesson={active.lesson} openWord={visit} follow={(id,section)=>visit({id,section,offset:0})}/>
              :active && 'pattern' in active && word && wordSense?<PatternArticle entry={word} article={active.pattern} sense={wordSense} visit={visit}/>
              :<p role="status">Opening entry…</p>}
          </div>
          {lesson && (
            <aside className="grammar-toc" aria-label="Page outline">
              <p className="grammar-toc-title">On this page</p>
              <nav aria-label="Section links">
                {(Object.keys(sections) as Section[]).map(section => (
                  <button
                    key={section}
                    type="button"
                    aria-current={current.section === section ? 'location' : undefined}
                    onClick={() => visit({ id: lesson.id, section, offset: 0 }, false)}
                  >
                    {sections[section]}
                  </button>
                ))}
              </nav>
            </aside>
          )}
        </div>
      </main>
    </div>
  </section>;
}
