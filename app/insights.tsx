import {applicationInsights,type Job} from './job-workflow.ts';
export default function Insights({jobs}:{jobs:Job[]}){
 const data=applicationInsights(jobs),percent=(n:number)=>data.sent?`${Math.round(n/data.sent*100)}%`:'—';
 return <div className="insights-page">
  <section className="insight-metrics" aria-label="Application outcomes">
   {[{label:'Applications sent',value:data.sent,detail:`${data.lastSeven} dated in the last 7 days`},{label:'Recorded responses',value:percent(data.responses),detail:`${data.responses} of ${data.sent} applications`},{label:'Interview or offer',value:data.interviews,detail:`${percent(data.interviews)} of applications`},{label:'Offers',value:data.offers,detail:`${percent(data.offers)} of applications`}].map(m=><article className="insight-metric" key={m.label}><span>{m.label}</span><strong>{m.value}</strong><small>{m.detail}</small></article>)}
  </section>
  <p className="insight-note">Based on your recorded stages and dates. Earlier outcomes may be missing; response figures are a lower bound, not an email inbox measure. A rejection only counts as a response if an application was recorded.</p>
  <div className="insight-grid"><section className="focus-card"><div className="section-title"><h2>Current pipeline</h2></div><div className="pipeline-bars">{data.stages.map(s=><div className="pipeline-bar" key={s.name}><span>{s.name}</span><div className="bar-track" aria-hidden="true"><div style={{width:`${jobs.length?s.count/jobs.length*100:0}%`}}/></div><strong>{s.count}</strong></div>)}</div></section>
  <section className="focus-card"><div className="section-title"><h2>Results by listing source</h2></div>{data.sources.length?<div className="source-results"><table><thead><tr><th>Listing domain</th><th>Sent</th><th>Responses</th><th>Offers</th></tr></thead><tbody>{data.sources.map(s=><tr key={s.domain}><th scope="row">{s.domain}</th><td>{s.sent}</td><td>{s.responses}</td><td>{s.offers}</td></tr>)}</tbody></table></div>:<p className="quiet-empty">Mark a job applied to start tracking outcomes by listing source.</p>}</section></div>
 </div>
}
