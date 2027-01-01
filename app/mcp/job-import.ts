import {env} from '../../server/runtime.ts';
import type {JobBatch} from './job-schema.ts';
function canonicalSource(source: string) {
  const url = new URL(source); url.hash = ''; url.hostname = url.hostname.toLowerCase();
  for (const key of [...url.searchParams.keys()]) if (/^(utm_.+|fbclid|gclid|trackingId|trk|refId)$/i.test(key)) url.searchParams.delete(key);
  url.searchParams.sort(); url.pathname = url.pathname.replace(/\/+$/, '') || '/'; return url.toString();
}
const normalize = (text: unknown) => (typeof text === 'string' ? text : '').trim().toLocaleLowerCase().replace(/\s+/g, ' ');
const sameRole = (a: any, b: any) => ['company','role','location'].every(key => normalize(a[key]) === normalize(b[key]));
export async function records(userId: string, kind: string) {
  const rows = await env.DB!.prepare('SELECT id, kind, data, revision FROM records WHERE user_id = ? AND kind = ? ORDER BY updated_at DESC').bind(userId, kind).all();
  return rows.results.map((row: any) => ({ ...JSON.parse(row.data), id: row.id, kind: row.kind, revision: row.revision }));
}

export async function importJobs(batch:JobBatch,userId:string,channel:'mcp'|'paste') {
    const {jobs} = batch;
    const existing = await records(userId, 'application');
    const results: any[] = [];
    for (const job of jobs) {
      const sourceKey = canonicalSource(job.source);
      const match = existing.find((item: any) => {
        let sameSource = false;
        try { sameSource = !!item.source && canonicalSource(item.source) === sourceKey; } catch { /* legacy source without a valid URL */ }
        return sameSource || sameRole(item, job);
      });
      if (match) { results.push({ outcome: 'already_exists', id: match.id, company: match.company, role: match.role, status: match.status }); continue; }
      // A deterministic, user-scoped key makes retries and concurrent imports of a source idempotent.
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([userId, sourceKey])));
      const id = 'job_' + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      const now = new Date().toISOString();
      const data = { ...job, location: job.location ?? '', region: job.region ?? '', workMode: job.workMode ?? 'Unconfirmed', authorization: job.authorization ?? 'Unconfirmed', authNotes: job.authNotes ?? '', compensationNotes: job.compensationNotes ?? '', amount: job.amount ?? '', currency: job.currency ?? 'EUR', period: job.period ?? 'year', tags: [...new Set(job.tags ?? [])].join(', '), fit: job.fit ?? '', notes: job.notes ?? '', nextAction: job.nextAction || 'Review listing and tailor your application', status: 'To apply', appliedDate: '', followUp: '', cvId: '', letterId: '', addedBy: 'Assistant', importChannel: channel, discoveredAt: now };
      try {
        const inserted = await env.DB!.prepare('INSERT OR IGNORE INTO records (id,user_id,kind,data,revision,updated_at) VALUES (?,?,?,?,1,?)').bind(id, userId, 'application', JSON.stringify(data), now).run();
        if (inserted.meta.changes) {
          existing.push({ ...data, id, kind: 'application', revision: 1 });
          results.push({ outcome: 'added', id, company: data.company, role: data.role, status: 'To apply' });
        } else {
          const current = (await records(userId, 'application')).find((item: any) => item.id === id);
          results.push({ outcome: 'already_exists', id, status: current?.status, company: current?.company, role: current?.role });
        }
      } catch {
        results.push({ outcome: 'error', company: job.company, role: job.role, source: job.source, message: 'Could not save this job. A retry is safe.' });
      }
    }
    return { added: results.filter(r => r.outcome === 'added').length, existing: results.filter(r => r.outcome === 'already_exists').length, failed: results.filter(r => r.outcome === 'error').length, results, note: 'New jobs are ready in To apply. Existing stages and edits were preserved.' };
}
