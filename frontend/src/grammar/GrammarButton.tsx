import {createContext,useContext} from 'react';
export const OpenGrammar=createContext<((trigger:HTMLElement, lessonId?:string)=>void)|null>(null);

export function GrammarButton({disabled=false}:{disabled?:boolean}) {
  const open=useContext(OpenGrammar);
  return open && <button type="button" className="quiet-button" disabled={disabled} onClick={event=>open(event.currentTarget)}>Grammar</button>;
}
