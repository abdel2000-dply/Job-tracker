import React,{lazy,Suspense,useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ArrowUpRight,ArrowRight,LockKeyhole,Eye,EyeOff} from 'lucide-react';
import './globals.css';
import {initInstall} from './install-state.ts';
initInstall();

const Workspace=lazy(()=>import('./workspace'));
type User={userId:string;displayName:string;email:string};

function Brand(){
 return <div className="brand auth-product-mark" aria-label="Next Role"><span className="brandmark" aria-hidden="true"><ArrowUpRight size={22}/></span><span>nextrole<span className="branddot">.</span></span></div>;
}
function AuthIntro(){
 return <aside className="auth-intro" aria-label="About Next Role">
  <div className="auth-intro-content">
   <h2>Your next move,<br/> in focus.</h2>
   <p>Track roles, prepare tailored applications and make every follow-up count.</p>
  </div>
  <div className="auth-workspace-preview" aria-label="Illustrative workspace preview">
   <div className="auth-preview-header"><strong>nextrole.</strong><span>Workspace preview</span></div>
   <div className="auth-preview-heading"><strong>Today</strong><small>Example applications</small></div>
   <div className="auth-preview-row"><span className="auth-preview-logo" aria-hidden="true">N</span><div><strong>Frontend Developer</strong><small>Northstar Studio · Remote</small></div><span className="auth-preview-status">To apply</span></div>
   <div className="auth-preview-row"><span className="auth-preview-logo" aria-hidden="true">M</span><div><strong>Full Stack Engineer</strong><small>Maple Systems · Remote</small></div><span className="auth-preview-status applied">Applied</span></div>
   <div className="auth-preview-next"><small>Next action</small><strong>Review your cover letter</strong></div>
  </div>
  <p className="auth-intro-foot">Your job search, in your private workspace.</p>
 </aside>;
}
function AuthForm({busy,error,onModeChange,onSubmit}:{busy:boolean;error:string;onModeChange:()=>void;onSubmit:(e:React.FormEvent<HTMLFormElement>,signup:boolean)=>void}){
 const [signup,setSignup]=useState(false),[password,setPassword]=useState(''),[showPassword,setShowPassword]=useState(false);
 const changeMode=(create:boolean)=>{if(create===signup||busy)return;setSignup(create);setPassword('');setShowPassword(false);onModeChange()};
 return <main className="auth-layout">
  <div className="auth-form-side">
   <Brand/>
   <section className="auth-card" aria-labelledby="auth-title">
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
    <div className="auth-mode">{signup?'Already have an account?':'New to Next Role?'} <button type="button" disabled={busy} onClick={()=>changeMode(!signup)}>{signup?'Sign in':'Create account'}</button></div>
    <p className="auth-privacy"><LockKeyhole size={15} aria-hidden="true"/> Your applications and documents stay in your account.</p>
   </section>
  </div>
  <AuthIntro/>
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
