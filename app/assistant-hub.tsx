import {useEffect,useRef,useState} from 'react';
import {ArrowUpRight,Check,Copy,ExternalLink,KeyRound,RefreshCw,ShieldCheck,Upload,X} from 'lucide-react';
import {addSchema,type JobBatch} from './mcp/job-schema.ts';

type ImportedJob={id:string;company?:string;role?:string;status?:string;addedBy?:string;discoveredAt?:string;importChannel?:string};
type Receipt={added:number;existing:number;failed:number;results:{outcome:'added'|'already_exists'|'error';company?:string;role?:string;status?:string}[]};
type CredentialStatus={active:boolean;expiresAt:string|null};
const MAX_BYTES=300000;
const dateLabel=(value:string)=>new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
const day=(value:Date)=>value.toLocaleDateString('en-CA');
const dayLabel=(value:string)=>new Date(value+'T12:00:00').toLocaleDateString(undefined,{dateStyle:'medium'});
const importPrompt='Find verified, open vacancies matching my profile. If you can access my authenticated Next Role MCP connection, call add_next_role_jobs in batches of up to 20. Include truthful fit notes, eligibility, posting date if known, direct source URL and an optional tailored plain-text coverLetter. Never apply or contact employers. Confirm the returned counts. If the connection fails, provide a JSON block {"jobs":[{"company":"Company","role":"Job title","source":"https://example.org/jobs/123","location":"City or country","workMode":"Unconfirmed","notes":"Fit, posting date and when checked","coverLetter":"Tailored letter"}]} using actual verified openings only. Omit unsupported values; workMode must be Remote, Hybrid, On-site or Unconfirmed. Keep each batch to 20 jobs.';

export default function AssistantHub({user,jobs,onRefresh,onReview,onOpen}:{
  user:{userId:string;email:string}; jobs:ImportedJob[];
  onRefresh:()=>Promise<void>;onReview:()=>void;onOpen:(id:string)=>void;
}) {
  const [credential,setCredential]=useState<CredentialStatus|null>(null);
  const [credentialError,setCredentialError]=useState('');
  const [token,setToken]=useState('');
  const [tokenBusy,setTokenBusy]=useState(false);
  const [feedback,setFeedback]=useState('');
  const [refreshing,setRefreshing]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const [raw,setRaw]=useState('');
  const [batch,setBatch]=useState<JobBatch|null>(null);
  const [selected,setSelected]=useState<boolean[]>([]);
  const [receipt,setReceipt]=useState<Receipt|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const imports=jobs.filter(job=>job.addedBy==='Assistant');
  const recent=imports.filter(job=>job.discoveredAt && Number.isFinite(Date.parse(job.discoveredAt)))
    .sort((a,b)=>b.discoveredAt!.localeCompare(a.discoveredAt!));
  const newest=recent[0]?.discoveredAt;
  const addedToday=recent.filter(job=>day(new Date(job.discoveredAt!))===day(new Date())).length;
  const pending=imports.filter(job=>job.status==='To apply').length;
  const recentDays=[...new Set(recent.map(job=>day(new Date(job.discoveredAt!))))].slice(0,5);
  const endpoint=window.location.origin+'/mcp';

  async function loadStatus(){
    setCredentialError('');
    try {
      const response=await fetch('/api/auth/assistant-status');
      if(!response.ok) throw Error();
      setCredential(await response.json());
    } catch {setCredential(null);setCredentialError('Could not check token status. Try refreshing.');}
  }
  useEffect(()=>{void loadStatus();},[]);
  async function refresh(){
    setRefreshing(true);
    try {await Promise.all([onRefresh(),loadStatus()]);}
    finally {setRefreshing(false)}
  }
  async function manageToken(revoke=false){
    if(tokenBusy)return;
    if((revoke||credential?.active||credential===null)&&!window.confirm(revoke?'Revoke the assistant token? Scheduled imports using it will stop.':'Create a new token? Any previous connection will stop working.'))return;
    setTokenBusy(true);setToken('');setFeedback('');
    try {
      const response=await fetch('/api/auth/'+(revoke?'revoke-token':'token'),{method:'POST',headers:{'X-Workspace-Id':user.userId}});
      const data=await response.json();
      if(!response.ok)throw Error(data.error);
      setToken(data.token||'');
      setFeedback(revoke?'Token revoked.':'New token created.');
      await loadStatus();
    } catch(e) {setCredentialError(e instanceof Error?e.message:'Could not complete this request.');}
    finally {setTokenBusy(false)}
  }
  async function copy(value:string,label:string){
    try {await navigator.clipboard.writeText(value);setFeedback(label+' copied.');}
    catch {setFeedback('Copy failed. Select the text manually.');}
  }
  function preview(){
    setError('');setReceipt(null);
    if(new TextEncoder().encode(raw).length>MAX_BYTES){setError('This batch is too large. Split it into smaller batches.');return}
    try {
      const parsed=addSchema.safeParse(JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'')));
      if(!parsed.success){
        const issue=parsed.error.issues[0];
        setError(issue.path.join('.')+' — '+issue.message);return;
      }
      setBatch(parsed.data);setSelected(parsed.data.jobs.map(()=>true));
    } catch {setError('Paste one complete JSON object with a jobs array.')}
  }
  async function chooseFile(file?:File){
    if(!file)return;
    setError('');
    if(file.size>MAX_BYTES){setError('File is too large. Split it into smaller batches.');return;}
    try {setRaw(await file.text());}catch{setError('Could not read this file.')}
  }
  async function submit(){
    if(!batch||busy)return;
    const selectedJobs=batch.jobs.filter((_,i)=>selected[i]);
    if(!selectedJobs.length)return;
    setBusy(true);setError('');
    try{
      const response=await fetch('/api/imports',{
        method:'POST',headers:{'Content-Type':'application/json','X-Workspace-Id':user.userId},
        body:JSON.stringify({jobs:selectedJobs})
      });
      if(response.status===413)throw Error('Batch too large. Select fewer jobs.');
      const result=await response.json();
      if(!response.ok)throw Error(result.error||'Import could not be confirmed.');
      if(!Array.isArray(result.results)||result.results.length!==selectedJobs.length)throw Error('Import could not be confirmed.');
      setReceipt(result);setBatch(null);
      setRaw(result.failed?JSON.stringify({jobs:selectedJobs.filter((_,i)=>result.results[i].outcome==='error')},null,2):'');
      await onRefresh();
    }catch(e){setError((e instanceof Error?e.message:'Import could not be confirmed.')+' Existing jobs are preserved on retry.');}
    finally{setBusy(false)}
  }
  const count=selected.filter(Boolean).length;
  function openImport(){
    setError('');setReceipt(null);
    if(!dialog.current?.open)dialog.current?.showModal();
  }
  return <div className="assistant-hub">
    <section className="assistant-summary" aria-label="Assistant imports">
      <div><div className="assistant-kicker">YOUR ASSISTANT INBOX</div><h2>{pending} <span>to review</span></h2><p>{addedToday} added today · {imports.length} imported in total</p>
      <div className="assistant-summary-actions"><button className="primary" onClick={onReview}>Review new jobs <ArrowUpRight size={17}/></button><button className="secondary" onClick={openImport}><Upload size={16}/>Import jobs</button></div></div>
      <div className="assistant-latest"><div className="assistant-kicker">LATEST SAVED OPPORTUNITY</div><strong>{newest?dateLabel(newest):'No imports yet'}</strong><p>Automatic and manual imports appear here as jobs are saved.</p><button className="text-button" disabled={refreshing} onClick={refresh}><RefreshCw size={16}/>{refreshing?'Refreshing…':'Refresh workspace'}</button></div>
    </section>
    {imports.length>0&&<section className="assistant-panel recent-imports">
      <div className="section-title"><h2>Recently imported</h2><button className="text-button" onClick={onReview}>Review inbox <ArrowUpRight size={15}/></button></div>
      {recentDays.length?recentDays.map(date=><div className="import-day" key={date}><div className="import-day-heading"><h3>{date===day(new Date())?'Today':dayLabel(date)}</h3><span>{recent.filter(job=>day(new Date(job.discoveredAt!))===date).length} saved</span></div>
        {recent.filter(job=>day(new Date(job.discoveredAt!))===date).map(job=><button key={job.id} className="import-job" onClick={()=>onOpen(job.id)}><span className="company-icon">{(job.company||'?').slice(0,1)}</span><span><strong>{job.role}</strong><small>{job.company} · {job.importChannel==='paste'?'Manual import':'Assistant'}</small></span><span className={'status '+String(job.status||'').toLowerCase().replaceAll(' ','-')}>{job.status}</span><ArrowUpRight size={16}/></button>)}</div>):<p className="quiet-empty">No dated imports yet. New jobs will appear here after your first import.</p>}
      <p className="assistant-note">Shows the five most recent days with saved imports, based on jobs still in your workspace.</p>
    </section>}
    <div className="assistant-grid">
      <section className="assistant-panel">
        <div className="assistant-panel-heading"><span className="assistant-panel-icon"><KeyRound size={20}/></span><div><h2>Connect your assistant</h2><p>Automatic daily imports via MCP</p></div></div>
        <div className="credential-status"><span className={'credential-dot '+(credential?.active?'active':'')}/><strong>{credential===null?'Status unavailable':credential.active?'Token active':'No active token'}</strong>{credential?.expiresAt&&<small>Expires {new Date(credential.expiresAt).toLocaleDateString()}</small>}</div>
        <ol className="assistant-steps">
          <li>Create a token for this workspace.</li><li>In a compatible MCP client, use the endpoint below and the token as Bearer authentication.</li><li>Ask your assistant to add verified jobs. Confirm connection by importing a real shortlist.</li>
        </ol>
        <div className="assistant-copy"><code>{endpoint}</code><button className="icon-btn" aria-label="Copy MCP endpoint" onClick={()=>copy(endpoint,'Endpoint')}><Copy size={17}/></button></div>
        <div className="assistant-buttons"><button className="secondary" disabled={tokenBusy} onClick={()=>manageToken()}>{credential?.active?'Replace token':'Generate token'}</button>{credential?.active&&<button className="secondary" disabled={tokenBusy} onClick={()=>manageToken(true)}>Revoke token</button>}</div>
        {token&&<div className="token-reveal"><p><strong>Copy now.</strong> This token is shown once. Store it securely in your assistant's connection settings.</p><div className="assistant-copy"><input aria-label="Assistant token" readOnly value={token} onFocus={e=>e.currentTarget.select()}/><button className="icon-btn" aria-label="Copy assistant token" onClick={()=>copy(token,'Token')}><Copy size={17}/></button></div></div>}
        {credentialError&&<p className="assistant-error" role="alert">{credentialError}</p>}
        <p className="assistant-note"><ShieldCheck size={17}/> An active token enables access. It does not confirm the assistant is connected or scheduled. The token can read jobs and profile details and save jobs or cover letters.</p>
      </section>
      <section className="assistant-panel">
        <div className="assistant-panel-heading"><span className="assistant-panel-icon"><Upload size={20}/></span><div><h2>Import a shortlist</h2><p>Works with any assistant that can return JSON</p></div></div>
        <p>If automatic delivery is unavailable, paste your assistant's JSON report or upload a JSON file. Review each opportunity before adding it to this account.</p>
        <div className="assistant-feature-list"><span><Check size={16}/> Select up to 20 jobs</span><span><Check size={16}/> Skip duplicates and keep existing stages</span><span><Check size={16}/> Retain tailored cover letters</span></div>
        <div className="assistant-buttons"><button className="primary" onClick={openImport}><Upload size={17}/>Paste or upload</button><button className="secondary" onClick={()=>copy(importPrompt,'Prompt')}><Copy size={16}/>Copy assistant prompt</button></div>
        <details className="assistant-prompt"><summary>View prompt</summary><textarea readOnly aria-label="Assistant prompt" value={importPrompt} rows={6} onFocus={e=>e.currentTarget.select()}/></details>
        <p className="assistant-note"><ShieldCheck size={17}/> Imports save opportunities in To apply. They never submit applications or contact employers.</p>
      </section>
    </div>
    {feedback&&<p className="assistant-feedback" role="status">{feedback}</p>}
    <dialog className="shortlist-dialog" ref={dialog} aria-labelledby="shortlist-title" onCancel={e=>{if(busy)e.preventDefault()}}>
      <header className="dialog-header"><div><h2 id="shortlist-title">{receipt?'Import results':batch?'Review shortlist':'Import shortlist'}</h2><p className="muted">Account · {user.email}</p></div><button className="icon-btn" aria-label="Close import" disabled={busy} onClick={()=>dialog.current?.close()}><X size={22}/></button></header>
      <div className="shortlist-body">
        {receipt?<><div className="receipt-summary" role="status"><div><strong>{receipt.added}</strong>Added</div><div><strong>{receipt.existing}</strong>Already tracked</div><div><strong>{receipt.failed}</strong>Failed</div></div>{receipt.results.map((item,i)=><div className="shortlist-result" key={i}><span>{item.role}<small>{item.company}</small></span><strong>{item.outcome==='added'?'Added':item.outcome==='error'?'Failed':item.status||'Already tracked'}</strong></div>)}</>:batch?
          <><div className="shortlist-selection"><p>Choose which jobs to add. Existing records will be kept unchanged.</p><button className="text-button" disabled={busy} onClick={()=>setSelected(batch.jobs.map(()=>count!==batch.jobs.length))}>{count===batch.jobs.length?'Deselect all':'Select all'}</button></div>
          {batch.jobs.map((job,i)=><article className="shortlist-job" key={i}><label><input type="checkbox" checked={selected[i]} disabled={busy} onChange={()=>setSelected(old=>old.map((value,j)=>j===i?!value:value))}/><span><strong>{job.role}</strong><small>{[job.company,job.location,job.workMode].filter(Boolean).join(' · ')}</small>{job.coverLetter&&<small>Cover letter included</small>}</span></label><a href={job.source} target="_blank" rel="noreferrer" aria-label={'Open listing for '+job.role}>{new URL(job.source).hostname} <ExternalLink size={13}/></a></article>)}</>:
          <><p>Paste a JSON report with a jobs array, or select a JSON file. Each batch can contain up to 20 jobs.</p><label className="shortlist-input">Shortlist JSON<textarea rows={8} value={raw} onChange={e=>{setRaw(e.currentTarget.value);setError('')}} placeholder='{"jobs": [...]}' maxLength={MAX_BYTES}/></label><label className="shortlist-file">Upload JSON file<input type="file" accept=".json,application/json" onChange={e=>{void chooseFile(e.currentTarget.files?.[0]);e.currentTarget.value=''}}/></label></>}
        {error&&<p className="assistant-error" role="alert">{error}</p>}
      </div>
      <footer className="dialog-actions">{receipt?<>{receipt.failed>0&&<button className="secondary" disabled={busy} onClick={()=>setReceipt(null)}>Retry failed jobs</button>}<button className="primary" disabled={busy} onClick={()=>{dialog.current?.close();onReview()}}>Review To apply</button></>:batch?<><button className="secondary" disabled={busy} onClick={()=>{setBatch(null);setError('')}}>Back</button><button className="primary" disabled={busy||!count} onClick={submit}>{busy?'Importing…':'Import selected ('+count+')'}</button></>:<button className="primary" disabled={!raw.trim()} onClick={preview}>Preview jobs</button>}</footer>
    </dialog>
  </div>
}
