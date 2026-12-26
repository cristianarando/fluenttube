import type {Plugin} from 'vite';
import {readdirSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {normalise, type Lesson} from './src/grammar/model';
import type {Pattern} from './src/grammar/patterns/model';

export function grammarIndex(): Plugin {
  const folder=fileURLToPath(new URL('./src/grammar/content/',import.meta.url));
  const id='virtual:grammar-index';
  const wordsId='virtual:grammar-pattern-index';
  const patterns=fileURLToPath(new URL('./src/grammar/patterns/content/',import.meta.url));
  return {
    name:'grammar-reference-index',
    resolveId(name) { if (name===id || name===wordsId) return '\0'+name; },
    load(name) {
      if(name==='\0'+wordsId){
        const words=readdirSync(patterns).filter(file=>file.endsWith('.json')).sort().flatMap(file=>{
          this.addWatchFile(patterns+file);
          const collection=file.slice(0,-5);
          const entries:Pattern[]=JSON.parse(readFileSync(patterns+file,'utf8'));
          return entries.map(({id,word,senses})=>({id:collection+'/'+id,word,collection,
            senses:senses.map(({id,label,groups,aliases,placement,examples})=>({
              id,label,groups,aliases,placement,exampleText:' '+examples.map(normalise).join(' | ')+' ',
            }))}));
        });
        return 'export default '+JSON.stringify(words);
      }
      if (name!=='\0'+id) return;
      const entries=readdirSync(folder).filter(file=>/^[ABC][12]\.json$/.test(file)).sort().flatMap(file=>{
        const path=folder+file;
        this.addWatchFile(path);
        const lessons:Lesson[]=JSON.parse(readFileSync(path,'utf8'));
        return lessons.map(({id,title,family,aliases,form,pairs,checks})=>({id,title,family,aliases,form,hasChecks:!!checks?.length,level:file.slice(0,2),
          examples:pairs.flatMap(p=>[p.first,p.second]).join(' | ')}));
      });
      return 'export default '+JSON.stringify(entries);
    },
  };
}
