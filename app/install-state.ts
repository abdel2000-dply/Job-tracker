type InstallPrompt=Event & {prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>};
let promptEvent:InstallPrompt|null=null,installed=false;
const listeners=new Set<()=>void>();
const notify=()=>listeners.forEach(fn=>fn());
export const subscribe=(fn:()=>void)=>{listeners.add(fn);return ()=>listeners.delete(fn)};
export const snapshot=()=>installed?'installed':promptEvent?'ready':'instructions';
export function initInstall(){
 installed=window.matchMedia('(display-mode: standalone)').matches||Boolean((navigator as Navigator & {standalone?:boolean}).standalone);
 window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();promptEvent=event as InstallPrompt;notify()});
 window.addEventListener('appinstalled',()=>{installed=true;promptEvent=null;notify()});
 if('serviceWorker' in navigator&&window.isSecureContext) navigator.serviceWorker.register('/sw.js').catch(()=>{/* installation instructions remain available */});
}
export async function requestInstall(){
 const event=promptEvent;if(!event)return false;
 try{await event.prompt();const result=await event.userChoice;if(result.outcome==='accepted')installed=true;return true;}
 catch{return false}finally{promptEvent=null;notify()}
}
