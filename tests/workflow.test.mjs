import test from 'node:test'
import assert from 'node:assert/strict'
import {stagePatch, isSent, compensation, listingUrl, matchesFilters, matchesQuery, sortJobs, jobLocation} from '../app/job-workflow.ts'
const job = {id:'x',company:'Acme',role:'Vue developer',status:'To apply',region:'Morocco',workMode:'Remote',notes:'PHP plugins',authNotes:'Ask about B2B',fit:4,discoveredAt:'2026-12-30'}
test('applying records a date and a seven-day follow-up, preserves other fields',()=>{
  const applied=stagePatch(job,'Applied','2026-12-30')
  assert.equal(applied.appliedDate,'2026-12-30')
  assert.equal(applied.followUp,'2027-01-06')
  assert.equal(applied.notes,job.notes)
  assert.equal(applied.status,'Applied')
  assert.equal(isSent(applied),true)
  const history=stagePatch({...job,appliedDate:'2026-12-01',followUp:'2026-12-10'},'Applied','2026-12-30')
  assert.equal(history.appliedDate,'2026-12-01')
  assert.equal(history.followUp,'2026-12-10')
  assert.equal(isSent({...job,status:'Rejected',appliedDate:'2026-12-01'}),true)
  assert.equal(isSent({...job,status:'Rejected'}),false)
})
test('filters allow alternatives across locations and require tech/work arrangement',()=>{
  assert.equal(matchesFilters(job,['Morocco','Europe','Remote','Vue/Nuxt']),true)
  assert.equal(matchesFilters(job,['Europe','Remote']),false)
  assert.equal(matchesFilters({...job,workMode:'Hybrid'},['Remote']),false)
  assert.equal(matchesQuery(job,'  PHP b2b  '),true)
})
test('sort and compensation ranges remain visible without numeric amount',()=>{
  const jobs=[job,{...job,id:'more',fit:5,discoveredAt:'2026-12-25'}]
  assert.equal(sortJobs(jobs,'Fit first')[0].id,'more')
  assert.equal(sortJobs(jobs,'Recently added')[0].id,'x')
  assert.equal(compensation({...job,amount:'',compensationNotes:'USD 1000–1500'}).notes,'USD 1000–1500')
  assert.equal(compensation({...job,amount:0,currency:'USD',period:'month'}).value,'USD 0 / month')
  assert.equal(listingUrl('javascript:alert(1)'),'')
  assert.equal(listingUrl('https://example.org/job'),'https://example.org/job')
})

test('follow-ups can be completed, postponed, rescheduled and restored without losing job details', async()=>{
  const {followUpPatch,followUpGroups}=await import('../app/job-workflow.ts')
  const a={...job,status:'Applied',followUp:'2026-12-28',nextAction:'Follow up on your application'}
  const done=followUpPatch(a,{type:'done'},'2026-12-30')
  assert.equal(done.followUp,'')
  assert.equal(done.lastFollowUpDate,'2026-12-28')
  assert.equal(done.lastFollowUpCompletedAt,'2026-12-30')
  assert.equal(done.notes,job.notes)
  assert.equal(done.status,'Applied')
  assert.equal(done.nextAction,'Await employer response')
  assert.equal(followUpPatch(done,{type:'restore'},'2026-12-30').followUp,'2026-12-28')
  assert.equal(followUpPatch(a,{type:'snooze',days:3},'2026-12-30').followUp,'2027-01-02')
  assert.equal(followUpPatch({...a,followUp:'2027-01-10'},{type:'snooze',days:7},'2026-12-30').followUp,'2027-01-17')
  assert.equal(followUpPatch(a,{type:'reschedule',date:'2027-01-09'}).followUp,'2027-01-09')
  assert.throws(()=>followUpPatch(a,{type:'reschedule',date:'2027-02-30'}))
  const g=followUpGroups([a,done,{...a,id:'future',followUp:'2027-01-03'},{...a,id:'rejected',status:'Rejected'}],'2026-12-30')
  assert.equal(g.due.length,1);assert.equal(g.upcoming.length,1);assert.equal(g.completed.length,1)
})
test('exact work arrangement and eligibility filters never infer authorization',async()=>{
  const {matchesDetails}=await import('../app/job-workflow.ts')
  assert.equal(matchesDetails(job,'Remote','Unconfirmed'),true)
  assert.equal(matchesDetails(job,'Remote','Sponsorship offered'),false)
  assert.equal(matchesDetails({...job,authorization:'Sponsorship offered'},'Remote','Sponsorship offered'),true)
})


test('eligibility is not presented as confirmed when authorization is required or uncertain',async()=>{
 const {eligibilityTone}=await import('../app/job-workflow.ts');
 assert.equal(eligibilityTone('Sponsorship offered'),'positive');
 assert.equal(eligibilityTone('Already authorized'),'positive');
 assert.equal(eligibilityTone('Sponsorship needed'),'warning');
 assert.equal(eligibilityTone('Existing authorization required'),'warning');
 assert.equal(eligibilityTone('Unconfirmed'),'uncertain');
 assert.equal(eligibilityTone(undefined),'uncertain');
 assert.equal(eligibilityTone('Remote contractor possible'),'neutral');
 assert.equal(eligibilityTone('Not applicable'),'neutral');
});

test('job location avoids duplicate arrangement labels without discarding distinct information',()=>{
 assert.equal(jobLocation({...job,location:'Remote'}),'Remote');
 assert.equal(jobLocation({...job,location:' remote '}),'remote');
 assert.equal(jobLocation({...job,location:'Morocco'}),'Morocco · Remote');
 assert.equal(jobLocation({...job,location:'',workMode:''}),'Location not set · Unconfirmed');
})

test('daily plan uses explicit fit, then letter readiness, and excludes sent jobs',async()=>{
 const {dailyPlan}=await import('../app/job-workflow.ts');
 const jobs=[{...job,id:'unrated',fit:''},{...job,id:'ready',fit:4,coverLetter:'Draft'},{...job,id:'top',fit:5,status:'Saved'},{...job,id:'sent',status:'Applied',fit:5},{...job,id:'previously-sent',status:'Saved',appliedDate:'2026-12-28',fit:5}];
 const plan=dailyPlan(jobs);assert.deepEqual(plan.map(p=>p.job.id),['top','ready','unrated']);assert.match(plan[1].reason,/Letter ready/);assert.match(plan[2].reason,/Fit not rated/);
});
test('outcome history keeps real milestones and does not count unsent rejection as response',async()=>{
 const {applicationInsights,withMilestones}=await import('../app/job-workflow.ts');
 const interviewed=stagePatch(stagePatch({...job,source:'https://www.example.test/role'},'Applied','2026-12-30'),'Interview','2026-12-31');
 const rejected=stagePatch(interviewed,'Rejected','2027-01-01');
 const data=applicationInsights([rejected,{...job,id:'unsent',status:'Rejected'},withMilestones({...job,id:'offer',status:'Offer'}),{...job,id:'sent',status:'Applied',appliedDate:'2026-12-20'}],'2027-01-01');
 assert.equal(data.sent,3);assert.equal(data.responses,2);assert.equal(data.interviews,2);assert.equal(data.offers,1);assert.equal(data.lastSeven,1);assert.equal(data.sources.find(s=>s.domain==='example.test').responses,1);
});
test('source identity strips known tracking and normalizes stable listing IDs, not distinct jobs',async()=>{
 const {canonicalSource,sameSource,sameRole,sourceId}=await import('../server/job-identity.ts');
 assert.equal(canonicalSource('https://www.linkedin.com/jobs/view/vue-developer-12345/?trackingId=abc'),'https://www.linkedin.com/jobs/view/12345');
 assert.equal(sameSource('https://linkedin.com/jobs/view/12345','https://www.linkedin.com/jobs/view/12346'),false);
 assert.equal(sameSource('https://example.test/job?id=1&utm_source=email','https://example.test/job/?id=1&gclid=123#apply'),true);
 assert.equal(sameSource('https://example.test/job?id=1','https://example.test/job?id=2'),false);
 assert.equal(sameSource('bad','bad'),false);assert.equal(sameRole({company:'Acme',role:'Dev',location:null},{company:' acme ',role:'DEV'}),true);
 assert.notEqual(await sourceId('one','https://example.test/job'),await sourceId('two','https://example.test/job'));
});
