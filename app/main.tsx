import React,{lazy,Suspense,useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ArrowUpRight,ArrowRight,BriefcaseBusiness,CalendarDays,Files,LockKeyhole,Eye,EyeOff,Check} from 'lucide-react';
import './globals.css';

const Workspace=lazy(()=>import('./workspace'));
type User={userId:string;displayName:string;email:string};

function Brand(){
 return <div className="brand auth-product-mark" aria-label="Next Role"><span className="brandmark" aria-hidden="true"><ArrowUpRight size={22}/></span><span>nextrole<span className="branddot">.</span></span></div>;
}
function AuthIntro(){
 return <aside className="auth-intro" aria-label="About Next Role">
  <Brand/>
  <div className="auth-intro-content">
   <h2>Make your next<br className="auth-title-break"/> move count<span>.</span></h2>
   <p>Find the right opportunities, prepare your applications and stay on top of every follow-up.</p>
   <div className="auth-workflow" aria-label="Your job search workflow">
    <div className="auth-workflow-title"><span>Application workspace</span><span className="auth-workflow-mark" aria-hidden="true"><ArrowUpRight size={16}/></span></div>
    <div className="auth-workflow-row"><span className="auth-workflow-icon"><BriefcaseBusiness size={19}/></span><div><strong>Discover opportunities</strong><small>Keep promising roles in one place.</small></div><Check className="auth-step-check" size={17} aria-hidden="true"/></div>
    <div className="auth-workflow-row"><span className="auth-workflow-icon"><Files size={19}/></span><div><strong>Prepare your application</strong><small>Save tailored cover letters and CVs.</small></div></div>
    <div className="auth-workflow-row"><span className="auth-workflow-icon"><CalendarDays size={19}/></span><div><strong>Follow up on time</strong><small>Know what needs your attention.</small></div></div>
   </div>
  </div>
  <div className="auth-intro-foot"><LockKeyhole size={15}/> Your job search, in your private workspace.</div>
 </aside>;
}
function AuthForm({busy,error,onModeChange,onSubmit}:{busy:boolean;error:string;onModeChange:()=>void;onSubmit:(e:React.FormEvent<HTMLFormElement>,signup:boolean)=>void}){
 const [signup,setSignup]=useState(false),[password,setPassword]=useState(''),[showPassword,setShowPassword]=useState(false);
 const changeMode=(create:boolean)=>{if(create===signup||busy)return;setSignup(create);setPassword('');setShowPassword(false);onModeChange()};
 return <main className="auth-layout">
  <AuthIntro/>
  <div className="auth-form-side">
   <div className="auth-mobile-brand"><Brand/></div>
   <section className="auth-card" aria-labelledby="auth-title">
    <div className="auth-mode" role="group" aria-label="Account action">
     <button type="button" disabled={busy} aria-pressed={!signup} onClick={()=>changeMode(false)}>Sign in</button>
     <button type="button" disabled={busy} aria-pressed={signup} onClick={()=>changeMode(true)}>Create account</button>
    </div>
    <h1 id="auth-title">{signup?'Start your next chapter.':'Welcome back.'}</h1>
    <p>{signup?'Create your private job-search workspace.':'Sign in to continue your job search.'}</p>
    <form onSubmit={e=>onSubmit(e,signup)} aria-busy={busy}>
     {signup&&<label htmlFor="auth-name">Full name<input id="auth-name" name="name" autoComplete="name" placeholder="Your name" required maxLength={100}/></label>}
     <label htmlFor="auth-email">Email address<input id="auth-email" name="email" type="email" autoComplete="email" placeholder="you@example.com" required maxLength={254}/></label>
     <div className="auth-password-field">
      <label htmlFor="auth-password">Password</label>
      <div className="auth-password-input"><input id="auth-password" name="password" type={showPassword?'text':'password'} autoComplete={signup?'new-password':'current-password'} placeholder={signup?'Create a password':'Enter your password'} required minLength={signup?12:1} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)} aria-describedby={signup?'password-help':undefined}/><button className="password-toggle" type="button" aria-label={showPassword?'Hide password':'Show password'} aria-pressed={showPassword} onClick={()=>setShowPassword(v=>!v)}>{showPassword?<EyeOff size={19}/>:<Eye size={19}/>}</button></div>
      {signup&&<small id="password-help">Use at least 12 characters.</small>}
     </div>
     {error&&<p className="error" role="alert">{error}</p>}
     <button className="primary auth-submit" disabled={busy} type="submit">{busy?'Please wait…':signup?'Create account':'Sign in'}{!busy&&<ArrowRight size={18} aria-hidden="true"/>}</button>
    </form>
    <p className="auth-privacy"><LockKeyhole size={15} aria-hidden="true"/> Your applications and documents stay in your account.</p>
   </section>
  </div>
 </main>;
}
function Loading(){return <main className="auth-wrap auth-loading"><Brand/><p role="status">Loading your workspace…</p></main>}

function App(){
 const [user,setUser]=useState<User|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{fetch('/api/auth/me').then(r=>{if(!r.ok)throw new Error('Cannot reach the server.');return r.json()}).then(d=>setUser(d.user||null)).catch(()=>setError('Cannot reach the server. Please try again.')).finally(()=>setLoading(false))},[]);
 async function submit(e:React.FormEvent<HTMLFormElement>,signup:boolean){
  e.preventDefault();if(busy)return;setBusy(true);setError('');
  const data=Object.fromEntries(new FormData(e.currentTarget));
  try{const r=await fetch('/api/auth/'+(signup?'register':'login'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const d=await r.json();if(!r.ok)throw Error(d.error||'Could not sign in. Please try again.');setUser(d.user)}
  catch(e){setError(e instanceof Error?e.message:'Unable to connect. Please try again.')}finally{setBusy(false)}
 }
 async function logout(){try{const r=await fetch('/api/auth/logout',{method:'POST'});if(!r.ok)throw Error('Could not log out');setUser(null);setError('')}catch(e){alert(e instanceof Error?e.message:'Could not log out')}}
 if(loading)return <Loading/>;
 if(user)return <Suspense fallback={<Loading/>}><Workspace key={user.userId} user={user} onLogout={logout}/></Suspense>;
 return <AuthForm busy={busy} error={error} onModeChange={()=>setError('')} onSubmit={submit}/>;
}
createRoot(document.getElementById('root')!).render(<App/>);
