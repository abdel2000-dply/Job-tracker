import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import Workspace from './workspace';
import './globals.css';
type User={userId:string;displayName:string;email:string};
function App(){
 const [user,setUser]=useState<User|null>(null),[loading,setLoading]=useState(true),[signup,setSignup]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{fetch('/api/auth/me').then(r=>r.json()).then(d=>setUser(d.user||null)).catch(()=>setError('Cannot reach the server.')).finally(()=>setLoading(false))},[]);
 async function submit(e:React.FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setError('');const data=Object.fromEntries(new FormData(e.currentTarget));try{const r=await fetch('/api/auth/'+(signup?'register':'login'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const d=await r.json();if(!r.ok)throw Error(d.error);setUser(d.user)}catch(e:any){setError(e.message)}finally{setBusy(false)}}
 async function logout(){try{const r=await fetch('/api/auth/logout',{method:'POST'});if(!r.ok)throw Error('Could not log out');setUser(null);setError('')}catch(e:any){alert(e.message)}}
 if(loading)return <main className="auth-wrap"><p>Loading your workspace…</p></main>;
 if(user)return <Workspace key={user.userId} user={user} onLogout={logout}/>;
 return <main className="auth-wrap"><section className="auth-card"><div className="brand">next role<span className="branddot">.</span></div><h1>{signup?'Create your account':'Welcome back'}</h1><p>Keep your job search organized in your private workspace.</p><form onSubmit={submit}>{signup&&<label>Full name<input name="name" autoComplete="name" required maxLength={100}/></label>}<label>Email<input name="email" type="email" autoComplete="email" required maxLength={254}/></label><label>Password<input name="password" type="password" autoComplete={signup?'new-password':'current-password'} required minLength={signup?12:1} maxLength={128}/></label>{signup&&<small>Use at least 12 characters. Keep your password somewhere safe.</small>}{error&&<p className="error" role="alert">{error}</p>}<button className="primary" disabled={busy}>{busy?'Please wait…':signup?'Create account':'Sign in'}</button></form><button className="text-button" onClick={()=>{setSignup(!signup);setError('')}}>{signup?'Already have an account? Sign in':'New here? Create an account'}</button></section></main>
}
createRoot(document.getElementById('root')!).render(<App/>);
