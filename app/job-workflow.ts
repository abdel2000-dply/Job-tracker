export type Job = {id:string; [key:string]:any}
export type Sort = 'Fit first' | 'Recently added' | 'Follow-up date' | 'Company'
export const stages = ['To apply','Saved','Applied','Interview','Offer','Rejected']
export const today = () => new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
export function afterDays(date:string,days:number) {
  const d = new Date(date+'T12:00:00'); d.setDate(d.getDate()+days)
  return new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit'}).format(d)
}
export const isSent = (a:Job) => !!a.appliedDate || a.milestones?.sent===true || ['Applied','Interview','Offer'].includes(a.status)
export function stagePatch<T extends Job>(a:T, status:string, date=today()):T {
  if (a.status===status) return a
  const next={...a,status}
  if (status==='Applied' && !a.appliedDate) {
    Object.assign(next,{appliedDate:date})
    if (!a.followUp) Object.assign(next,{followUp:afterDays(date,7)})
    if (!a.nextAction || ['To apply','Saved'].includes(a.status)) Object.assign(next,{nextAction:'Follow up on your application'})
  }
  return withMilestones(next,a)
}
export function compensation(a:Job) {
  const value=a.amount!=='' && a.amount!==undefined && a.amount!==null && Number.isFinite(Number(a.amount)) ? `${a.currency || ''} ${Number(a.amount).toLocaleString()} / ${a.period || 'year'}`.trim() : ''
  return {value, notes: String(a.compensationNotes||'').trim()}
}
export function listingUrl(source:unknown) {
  try {const url = new URL(String(source)); return ['http:','https:'].includes(url.protocol) ? url.href : ''} catch {return ''}
}
export function matchesFilter(a:Job,f:string) {
  const text=[a.company,a.role,a.location,a.region,a.workMode,a.tags].join(' ').toLowerCase()
  if(f==='Remote')return a.workMode==='Remote'
  if(f==='Europe' && a.region==='Switzerland')return true
  if(f==='Vue/Nuxt')return /vue|nuxt/.test(text)
  if(f==='AI')return /\bai\b|rag|langchain|machine learning/.test(text)
  return text.includes(f.toLowerCase())
}
export function matchesFilters(a:Job,active:string[]) {
  const regions=active.filter(f=>['Morocco','Europe','Switzerland'].includes(f))
  const rest=active.filter(f=>!regions.includes(f))
  return (!regions.length||regions.some(f=>matchesFilter(a,f))) && rest.every(f=>matchesFilter(a,f))
}
export function matchesQuery(a:Job,query:string) {
  const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const text=[a.company,a.role,a.location,a.workMode,a.tags,a.notes,a.authNotes,a.authorization,a.nextAction,a.compensationNotes,a.source].join(' ').toLowerCase()
  return words.every(w=>text.includes(w))
}
export function sortJobs<T extends Job>(jobs:T[],sort:Sort):T[] {
  const recency=(a:T,b:T)=>String(b.discoveredAt||b.createdAt||'').localeCompare(String(a.discoveredAt||a.createdAt||''))
  return [...jobs].sort((a,b)=> {
    if(sort==='Fit first')return (Number(b.fit)||0)-(Number(a.fit)||0)||recency(a,b)
    if(sort==='Follow-up date')return String(a.followUp||'9999').localeCompare(String(b.followUp||'9999'))||recency(a,b)
    if(sort==='Company')return String(a.company||'').localeCompare(String(b.company||''))||recency(a,b)
    return recency(a,b)
  })
}

export type FollowUpAction = {type:'done'} | {type:'snooze'; days:3|7} | {type:'reschedule'; date:string} | {type:'restore'}
export function followUpPatch<T extends Job>(a:T, action:FollowUpAction, date=today()):T {
  if(action.type==='done'){
    if(!a.followUp)return a
    return {...a,followUp:'',lastFollowUpDate:a.followUp,lastFollowUpCompletedAt:date,
      ...(a.nextAction==='Follow up on your application'?{nextAction:'Await employer response'}:{})}
  }
  if(action.type==='restore'){
    if(a.followUp||!a.lastFollowUpDate)return a
    return {...a,followUp:a.lastFollowUpDate,lastFollowUpDate:'',lastFollowUpCompletedAt:'',
      ...(a.nextAction==='Await employer response'?{nextAction:'Follow up on your application'}:{})}
  }
  const nextDate=action.type==='snooze'?afterDays(a.followUp&&a.followUp>date?a.followUp:date,action.days):action.date
  if(!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)||!Number.isFinite(Date.parse(nextDate))||new Date(nextDate).toISOString().slice(0,10)!==nextDate)throw new Error('Choose a valid date')
  return {...a,followUp:nextDate}
}
export function followUpGroups<T extends Job>(jobs:T[],date=today()) {
  const scheduled=jobs.filter(a=>a.followUp&&!['Rejected','Offer'].includes(a.status)).sort((a,b)=>a.followUp.localeCompare(b.followUp))
  return {due:scheduled.filter(a=>a.followUp<=date),upcoming:scheduled.filter(a=>a.followUp>date),
    completed:jobs.filter(a=>a.lastFollowUpCompletedAt&&!a.followUp).sort((a,b)=>b.lastFollowUpCompletedAt.localeCompare(a.lastFollowUpCompletedAt))}
}
export function matchesDetails(a:Job,workMode:string,authorization:string){
  return (workMode==='All arrangements'||(a.workMode||'Unconfirmed')===workMode)&&(authorization==='All eligibility'||(a.authorization||'Unconfirmed')===authorization)
}

/** Eligibility tone expresses only the explicit label, never inferred permission. */
export function eligibilityTone(value?:string): 'positive'|'warning'|'uncertain'|'neutral' {
 if (value==='Sponsorship offered'||value==='Already authorized') return 'positive';
 if (value==='Sponsorship needed'||value==='Existing authorization required') return 'warning';
 if (!value||value==='Unconfirmed') return 'uncertain';
 return 'neutral';
}

/** Keep location and work arrangement distinct, without repeating identical labels. */
export function jobLocation(a:Job){
 const location=String(a.location||'').trim(), mode=String(a.workMode||'Unconfirmed').trim();
 return location&&location.toLowerCase()===mode.toLowerCase()?location:[location||'Location not set',mode||'Unconfirmed'].join(' · ');
}

/** Today's suggested applications: no inferred eligibility or fabricated fit. */
export function dailyPlan<T extends Job>(jobs:T[],limit=3){
 const candidates=jobs.filter(a=>['To apply','Saved'].includes(a.status)&&!isSent(a));
 const hasLetter=(a:T)=>typeof a.coverLetter==='string'&&!!a.coverLetter.trim();
 const fit=(a:T)=>Number(a.fit)>=1&&Number(a.fit)<=5?Number(a.fit):0;
 return [...candidates].sort((a,b)=>fit(b)-fit(a)||Number(hasLetter(b))-Number(hasLetter(a))||Number(a.status==='Saved')-Number(b.status==='Saved')||String(b.discoveredAt||b.createdAt||'').localeCompare(String(a.discoveredAt||a.createdAt||''))||a.id.localeCompare(b.id)).slice(0,limit).map(job=>({job,reason:[fit(job)?`${fit(job)}/5 fit`:'Fit not rated',hasLetter(job)?'Letter ready':'Review application materials',job.status==='Saved'?'Saved role':''].filter(Boolean).join(' · ')}));
}

/** Preserve observed milestones on subsequent transitions without inventing prior dates. */
export function withMilestones<T extends Job>(job:T,previous?:Job):T {
 const history={...(previous?.milestones||{}),...(job.milestones||{})};
 for(const a of [previous,job])if(a){
  if(isSent(a))history.sent=true;
  if(['Interview','Offer'].includes(a.status))history.interviewOrOffer=true;
  if(a.status==='Offer')history.offer=true;
 }
 if(history.sent&&[previous?.status,job.status].includes('Rejected'))history.response=true;
 if(history.interviewOrOffer)history.response=true;
 return Object.keys(history).length?{...job,milestones:history}:job;
}
export function applicationInsights(jobs:Job[],date=today()){
 const observed=jobs.map(a=>withMilestones(a));
 const sent=observed.filter(a=>a.milestones?.sent===true);
 const count=(key:string,rows=sent)=>rows.filter(a=>a.milestones?.[key]===true).length;
 const since=afterDays(date,-6);
 const sources=new Map<string,Job[]>();
 for(const a of sent){let domain='No listing source';try{const u=new URL(a.source);if(['http:','https:'].includes(u.protocol))domain=u.hostname.replace(/^www\./,'')}catch{/* unset */} sources.set(domain,[...(sources.get(domain)||[]),a]);}
 return {sent:sent.length,responses:count('response'),interviews:count('interviewOrOffer'),offers:count('offer'),lastSeven:sent.filter(a=>typeof a.appliedDate==='string'&&a.appliedDate>=since&&a.appliedDate<=date).length,stages:stages.map(name=>({name,count:jobs.filter(a=>a.status===name).length})),sources:[...sources].map(([domain,rows])=>({domain,sent:rows.length,responses:count('response',rows),offers:count('offer',rows)})).sort((a,b)=>b.sent-a.sent||a.domain.localeCompare(b.domain))};
}
