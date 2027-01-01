export type Job = {id:string; [key:string]:any}
export type Sort = 'Fit first' | 'Recently added' | 'Follow-up date' | 'Company'
export const stages = ['To apply','Saved','Applied','Interview','Offer','Rejected']
export const today = () => new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
export function afterDays(date:string,days:number) {
  const d = new Date(date+'T12:00:00'); d.setDate(d.getDate()+days)
  return new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit'}).format(d)
}
export const isSent = (a:Job) => !!a.appliedDate || ['Applied','Interview','Offer'].includes(a.status)
export function stagePatch<T extends Job>(a:T, status:string, date=today()):T {
  if (a.status===status) return a
  const next={...a,status}
  if (status==='Applied' && !a.appliedDate) {
    Object.assign(next,{appliedDate:date})
    if (!a.followUp) Object.assign(next,{followUp:afterDays(date,7)})
    if (!a.nextAction || ['To apply','Saved'].includes(a.status)) Object.assign(next,{nextAction:'Follow up on your application'})
  }
  return next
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
