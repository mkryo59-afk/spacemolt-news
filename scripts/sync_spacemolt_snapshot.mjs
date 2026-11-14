import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
export const REMOTE='https://github.com/mkryo59-afk/spacemolt-news.git';
export const REQUIRED=['report.json','data_system.json','data_market.json','data_forum.json','data_factions.json'];
export const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
// Redact in memory before logging; never persist raw stderr.
export function redactGitError(value='') {
  let s=String(value).replace(/\x1b\[[0-9;]*[A-Za-z]/g,'');
  s=s.replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/g,'[REDACTED PRIVATE KEY]');
  s=s.replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s<>"']+/gi,url=>{
    return url.replace(/^(\w[\w+.-]*:\/\/)[^/]*@/,'$1[REDACTED]@').replace(/[?#].*$/,'?[REDACTED]');
  });
  s=s.replace(/^.*(?:authorization|proxy-authorization|cookie|set-cookie|extraheader)\s*[:=].*$/gim,'[REDACTED AUTH HEADER]');
  s=s.replace(/^.*\b(?:[\w-]*(?:token|password|passwd|secret|credential|api[_-]?key)[\w-]*)["']?\s*[:=].*$/gim,'[REDACTED SECRET FIELD]');
  s=s.replace(/\b(?:Bearer|Basic)\s+\S+/gi,'[REDACTED AUTH VALUE]');
  s=s.replace(/\b(?:gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+|sk-[A-Za-z0-9_-]+)\b/g,'[REDACTED TOKEN]');
  s=s.replace(/\b[A-Za-z0-9_+\/-]{32,}={0,2}\b/g,'[REDACTED OPAQUE VALUE]');
  return s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,'').slice(0,6000);
}
export function classifyGitFailure(stderr='',errorCode='') {
  const s=String(stderr);
  if(errorCode==='ETIMEDOUT') return 'process_timeout';
  if(errorCode==='ENOENT') return 'git_executable_missing';
  if(/Could not resolve (host|proxy)|Failed to connect|Connection timed out|Network is unreachable/i.test(s)) return 'network_resolution_or_connection';
  if(/SSL certificate problem|certificate verify failed/i.test(s)) return 'tls_certificate_failure';
  if(/Authentication failed|could not read Username|terminal prompts disabled|Cannot prompt because user interactivity has been disabled/i.test(s)) return 'authentication_unavailable';
  if(/Repository not found|repository .* not found/i.test(s)) return 'repository_missing_or_not_authorized';
  if(/Permission denied|Access is denied|dubious ownership/i.test(s)) return 'access_or_ownership_denied';
  return 'unclassified';
}
export function validateDate(date,now=new Date()) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date||'') || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date) throw Error('Invalid explicit date');
  if(date!==new Date(now.getTime()+9*3600000).toISOString().slice(0,10)) throw Error('HOLD: target must be today in Japan');
}
export function validateInputs(files,date,now=new Date()) {
  validateDate(date,now); const earliest=Date.parse(date+'T01:00:00Z'); const result={};
  for(const name of REQUIRED) {
    if(!files[name]) throw Error('HOLD: missing '+name);
    let j; try{j=JSON.parse(files[name]);}catch{throw Error('HOLD: invalid JSON '+name);}
    if(name==='report.json' && j.meta?.date!==date) throw Error('HOLD: report date mismatch');
    const timestamp=name==='report.json'?j.meta?.generated_at:j.collected_at; const t=Date.parse(timestamp);
    if(typeof timestamp!=='string'||!Number.isFinite(t)||t<earliest||t>now.getTime()+300000) throw Error('HOLD: stale/future timestamp '+name);
    result[name]={sha256:hash(files[name]),timestamp,bytes:Buffer.byteLength(files[name])};
  }
  return result;
}
function git(args,cwd) {
  const r=spawnSync('git',['-c','core.hooksPath=NUL',...args],{cwd,encoding:'utf8',timeout:120000,maxBuffer:32*1024*1024,env:{...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'Never'}});
  if(r.error||r.status!==0) {
    const category=classifyGitFailure(r.stderr,r.error?.code);
    const diagnostic={stage:args[0],exit:r.status,category,time:new Date().toISOString(),rawStderrRetained:false,safeErrorExcerpt:redactGitError(r.stderr || r.error?.message || '(no stderr)')};
    fs.writeFileSync(path.join(cwd,'failure_'+crypto.randomUUID()+'.json'),JSON.stringify(diagnostic,null,2),{flag:'wx'});
    throw Error('HOLD: git '+args[0]+' failed (exit '+r.status+', '+category+'); no fallback or authentication prompt');
  }
  return r.stdout;
}
export function acquire({date,base,now=new Date(),runGit=git}) {
  validateDate(date,now); const root=path.join(base,date+'_'+crypto.randomUUID());
  fs.mkdirSync(root,{recursive:true}); const gitdir=path.join(root,'fetch'); fs.mkdirSync(gitdir);
  runGit(['init','--quiet'],gitdir);
  runGit(['fetch','--quiet','--depth=1',REMOTE,'HEAD'],gitdir);
  const commit=runGit(['rev-parse','FETCH_HEAD'],gitdir).trim();
  if(!/^[0-9a-f]{40,64}$/.test(commit)) throw Error('HOLD: invalid commit');
  const files={}; for(const n of REQUIRED) files[n]=runGit(['show',commit+':output/'+date+'/'+n],gitdir);
  const inputs=validateInputs(files,date,now);
  const output=path.join(root,'verified');fs.mkdirSync(output);
  for(const n of REQUIRED) fs.writeFileSync(path.join(output,n),files[n],{flag:'wx',encoding:'utf8'});
  // Marker is written last: missing marker means production is forbidden.
  const manifest={state:'verified',date,remote:REMOTE,commit,fetchedAt:now.toISOString(),inputs};
  fs.writeFileSync(path.join(output,'verified_snapshot.json'),JSON.stringify(manifest,null,2),{flag:'wx'});
  return output;
}
export function verifySnapshot(input,date,now=new Date()) {
  const marker=JSON.parse(fs.readFileSync(path.join(input,'verified_snapshot.json'),'utf8'));
  if(marker.state!=='verified'||marker.date!==date||marker.remote!==REMOTE||!/^[0-9a-f]{40,64}$/.test(marker.commit||'')) throw Error('HOLD: missing verified acquisition');
  const fetched=Date.parse(marker.fetchedAt);
  if(!Number.isFinite(fetched)||fetched<Date.parse(date+'T01:00:00Z')||fetched>now.getTime()+300000||now.getTime()-fetched>6*3600000) throw Error('HOLD: acquisition expired; fetch anew');
  const files=Object.fromEntries(REQUIRED.map(n=>[n,fs.readFileSync(path.join(input,n))]));
  const checks=validateInputs(files,date,now);
  for(const n of REQUIRED) if(checks[n].sha256!==marker.inputs?.[n]?.sha256) throw Error('HOLD: snapshot hash mismatch '+n);
  return marker;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'); const i=process.argv.indexOf('--destination');
    const base=i<0?path.join(repo,'output','sync_snapshots'):path.resolve(process.argv[i+1]);
    console.log(acquire({date:process.argv[2],base}));
  } catch(e) {console.error(e.message);process.exitCode=1;}
}
