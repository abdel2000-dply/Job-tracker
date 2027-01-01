import {getChatGPTUser} from '../../../server/runtime.ts';
import {addSchema} from '../../mcp/job-schema.ts';
import {importJobs} from '../../mcp/job-import.ts';

const reply = (data:unknown,status=200) => Response.json(data,{status,headers:{'Cache-Control':'no-store'}});

// Browser imports deliberately use the same validation and deduplication as MCP.
// The workspace header is an additional stale-session check, never authentication.
export async function POST(request:Request) {
  const user = await getChatGPTUser();
  if(!user) return reply({error:'Sign in required'},401);
  if(request.headers.get('X-Workspace-Id') !== user.userId)
    return reply({error:'Workspace changed. Sign in again before importing.'},409);
  let payload:unknown;
  try {
    const text = await request.text();
    if(new TextEncoder().encode(text).length > 300000)
      return reply({error:'Batch too large. Split it into smaller batches.'},413);
    payload = JSON.parse(text);
  } catch { return reply({error:'Invalid JSON.'},400); }
  const parsed = addSchema.safeParse(payload);
  if(!parsed.success) return reply({error:'Invalid job shortlist.',issues:parsed.error.issues.map(i=>({path:i.path.join('.'),message:i.message}))},400);
  try { return reply(await importJobs(parsed.data,user.userId,'paste')); }
  catch { return reply({error:'Could not confirm the import. Check your jobs and retry safely.'},500); }
}
