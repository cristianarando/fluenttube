import {useState} from 'react';
import {ChevronDown, ChevronLeft} from 'lucide-react';
import words from 'virtual:grammar-pattern-index';
import {collectionKeys, collectionStart, type BrowseFilter} from '../navigation';
import {collectionGuide, collections, facetValues, wordPosition, type Collection, type PatternIndex, type WordPosition} from './model';
import {Popover} from '../../components/ui/Popover';

const dependentEndings:Record<string,string[]> = {
  apply:['to','for'], apologise:['to','for'], provide:['with','for'], responsible:['for','to'], 'effect-on':['of','on'],
};
type BrowseBy = BrowseFilter['facet'];
function values(entry:PatternIndex, by:BrowseBy) {
  if (by==='Words') return [];
  if (by==='Preposition') return dependentEndings[entry.id.split('/')[1]] ?? entry.word.split(' ').slice(-1);
  return facetValues(entry,by);
}
const grouped = Object.fromEntries(collectionKeys.map(c=>[c,words.filter(w=>w.collection===c)
  .sort((a,b)=>a.word.localeCompare(b.word,'en'))])) as Record<Collection,PatternIndex[]>;

interface Props {
  entry:PatternIndex; section:string; filter?:BrowseFilter; onFilter:(filter:BrowseFilter)=>void;
  visit:(pos:WordPosition)=>void; openCollection:(pos:WordPosition)=>void;
}
export function PatternBrowser({entry, section, filter, onFilter, visit, openCollection}:Props) {
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  const collection=entry.collection;
  const tabs:BrowseBy[]=collection==='multi'?['Base verb','Ending','Meaning']:collection==='dependent'?['Words','Preposition','Meaning']:['Words','Meaning'];
  const by=filter?.facet ?? tabs[0];
  const value=filter?.value ?? '';
  const members=grouped[collection];
  const groupCounts=new Map<string,number>();
  for(const member of members){
    const labels=by==='Meaning'?member.senses.flatMap(s=>s.groups):values(member,by);
    for(const label of labels) groupCounts.set(label,(groupCounts.get(label)??0)+1);
  }
  const groups=[...groupCounts].sort(([a],[b])=>a.localeCompare(b,'en'));
  const choices=members.filter(w=>!value || values(w,by).includes(value)).flatMap(entry=>{
    const senses=by==='Meaning'?entry.senses.filter(s=>s.groups.includes(value)):[entry.senses[0]];
    return senses.map(sense=>({entry,sense}));
  });
  return <>
    <Popover
      open={collectionsOpen}
      onOpenChange={setCollectionsOpen}
      align="left"
      className="pattern-collections-wrap"
      panelClassName="pattern-collections-popover"
      ariaLabel="Word collections"
      trigger={(props)=>(
        <button {...props} type="button" className="pattern-collections-trigger">
          <span>{collections[collection].title}</span>
          <ChevronDown size={16}/>
        </button>
      )}
    >
      <nav aria-label="Word collections">{collectionKeys.map(key=><button type="button" key={key} aria-current={key===collection?'page':undefined}
        onClick={()=>{setCollectionsOpen(false);openCollection(collectionStart(key));}}>
        <span>{collections[key].title}</span><small>{grouped[key].length}</small></button>)}</nav>
    </Popover>
    <p className="pattern-guide">{collectionGuide[collection]}</p>
    <div className="grammar-switch" role="group" aria-label="Group entries">{tabs.map(tab=><button key={tab} aria-pressed={by===tab}
      onClick={()=>onFilter({facet:tab,value:''})}>{tab}</button>)}</div>
    {value && <button className="pattern-group-back" onClick={()=>onFilter({facet:by,value:''})}><ChevronLeft size={15}/>{value}</button>}
    <nav className="grammar-topics" aria-label={by!=='Words' && !value?'Groups':'Words'}>
      {by!=='Words' && !value ? groups.map(([group,count])=><button key={group} onClick={()=>onFilter({facet:by,value:group})}>{group}<small>{count}</small></button>)
        : choices.map(({entry:w,sense})=><button key={w.id+'/'+sense.id}
            aria-current={entry.id===w.id && (by!=='Meaning' || sense.id===section)?'page':undefined}
            onClick={()=>visit(wordPosition(w,sense.id))}>
            <span>{w.word}{by==='Meaning' && <small>{sense.label}</small>}</span>
            {by!=='Meaning' && w.senses.length>1 && <small>{w.senses.length} uses</small>}
          </button>)}
    </nav>
  </>;
}
