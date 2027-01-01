/** Shared source identity for browser and assistant imports. Never fetches the URL. */
export function canonicalSource(source: unknown): string {
 if(typeof source!=='string'||!source.trim())return '';
 try {
  const url=new URL(source);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password)return '';
  url.hash='';
  // Stable listing identifiers take precedence over tracking and slug variants.
  if(/(^|\.)linkedin\.com$/i.test(url.hostname)){
   const id=url.pathname.match(/^\/jobs\/view\/(?:[^/]*-)?(\d+)\/?$/)?.[1];
   if(id)return `https://www.linkedin.com/jobs/view/${id}`;
  }
  if(/(^|\.)indeed\.[a-z.]+$/i.test(url.hostname)&&['/viewjob','/rc/clk','/pagead/clk'].includes(url.pathname)){
   const id=url.searchParams.get('jk');if(id&&/^[a-z0-9]+$/i.test(id))return `https://${url.hostname.replace(/^www\./,'')}/viewjob?jk=${id}`;
  }
  for(const key of [...url.searchParams.keys()])if(/^(utm_.+|fbclid|gclid|trackingId|trk|refId|msclkid|mc_cid|mc_eid)$/i.test(key))url.searchParams.delete(key);
  url.searchParams.sort();url.pathname=url.pathname.replace(/\/+$/,'')||'/';return url.toString();
 }catch{return ''}
}
const normalize=(value:unknown)=>typeof value==='string'?value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' '):'';
export const sameRole=(a:Record<string,unknown>,b:Record<string,unknown>)=>['company','role','location'].every(key=>normalize(a[key])===normalize(b[key]));
export const sameSource=(a:unknown,b:unknown)=>{const key=canonicalSource(a);return !!key&&canonicalSource(b)===key};
export async function sourceId(userId:string,sourceKey:string){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([userId,sourceKey])));
 return 'job_'+Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}
