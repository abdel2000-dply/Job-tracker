import {useState,useSyncExternalStore} from 'react';
import {Download,Smartphone} from 'lucide-react';
import {subscribe,snapshot,requestInstall} from './install-state.ts';
export default function InstallApp(){
 const state=useSyncExternalStore(subscribe,snapshot),[expanded,setExpanded]=useState(false);
 async function install(){
  if(!await requestInstall())setExpanded(true);
 }
 return <section className="install-card" aria-label="Install Next Role"><Smartphone size={25}/><div><h3>{state==='installed'?'Next Role is installed':'Install Next Role'}</h3><p>Open your workspace directly from your home screen or desktop. An internet connection is required; private records are not cached for offline use.</p>{state!=='installed'&&<><button className="secondary" onClick={state==='ready'?install:()=>setExpanded(v=>!v)} aria-expanded={state==='instructions'?expanded:undefined}><Download size={16}/>{state==='ready'?'Install app':expanded?'Hide instructions':'How to install'}</button>{expanded&&<div className="install-instructions"><p><strong>Android or desktop:</strong> open the browser menu and look for Install app or Add to Home screen.</p><p><strong>iPhone or iPad:</strong> open in Safari, tap Share, then Add to Home Screen.</p><p>If the option is missing, use a supported browser or keep using the website.</p></div>}</>}</div></section>
}
