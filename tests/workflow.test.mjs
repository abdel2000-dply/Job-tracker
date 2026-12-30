import test from 'node:test'
import assert from 'node:assert/strict'
import {stagePatch, isSent, compensation, listingUrl, matchesFilters, matchesQuery, sortJobs} from '../app/job-workflow.ts'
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
