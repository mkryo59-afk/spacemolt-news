// Preparation only: never launches production, a browser, or an upload.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {verifySnapshot} from './sync_spacemolt_snapshot.mjs';
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const date = process.argv[2];
if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || new Date(date).toISOString().slice(0,10) !== date) throw Error('Explicit valid YYYY-MM-DD required');
const names = ['analyze_report.mjs','make_tts_text.mjs','voicepeak_tts.mjs','make_timeline.mjs','generate_assets.mjs','build_video.mjs'];
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const inputIndex=process.argv.indexOf('--verified-input');
if(inputIndex<0 || !process.argv[inputIndex+1]) throw Error('HOLD: --verified-input from successful isolated sync is required');
const input = path.resolve(process.argv[inputIndex+1]);
const acquisition=verifySnapshot(input,date);
const report = JSON.parse(fs.readFileSync(path.join(input,'report.json'),'utf8'));
if (report.meta?.date !== date) throw Error('report.meta.date mismatch');
const sources = {};
const inputs = {};
for (const n of ['report.json','data_system.json','data_market.json','data_forum.json','data_factions.json']) {
  const bytes=fs.readFileSync(path.join(input,n)); const j=JSON.parse(bytes);
  if(sha(bytes)!==acquisition.inputs[n].sha256) throw Error('HOLD: input changed after verification: '+n);
  const timestamp=n==='report.json'?j.meta.generated_at:j.collected_at;
  if (!timestamp || !Number.isFinite(Date.parse(timestamp)) || new Date(timestamp).toISOString().slice(0,10)!==date) throw Error('Missing/wrong collection day: '+n);
  inputs[n]={bytes,sha256:sha(bytes),timestamp};
}
function replaceOnce(s,old,replacement) {
  if (s.split(old).length!==2) throw Error('Source changed; review required: '+old);
  return s.replace(old,replacement);
}
for (const n of names) {
  let s=fs.readFileSync(path.join(repo,'scripts',n),'utf8'); const originalSha256=sha(s);
  if (n==='build_video.mjs') {
    s=replaceOnce(s,'segVideos.forEach(f => { try { fs.unlinkSync(f); } catch {} });','// Retain all intermediate videos.');
    s=replaceOnce(s,'try { fs.unlinkSync(videoOnly); } catch {}','// Retain video_only.mp4.');
    s=replaceOnce(s,'try { fs.unlinkSync(listFile); } catch {}','// Retain concat list.');
    s=s.replaceAll(' -y ',' -n ');
  }
  if (n==='voicepeak_tts.mjs') {
    s=replaceOnce(s,'if (fs.existsSync(wav)) fs.unlinkSync(wav);',"if (fs.existsSync(wav)) throw Error('Existing WAV retained; use a new attempt');");
    s=replaceOnce(s,'for (let attempt = 1; attempt <= 2; attempt++)','for (let attempt = 1; attempt <= 1; attempt++)');
    s=replaceOnce(s,'if (!crashed || attempt === 2)', 'if (true)');
    s=s.replaceAll("'-y'","'-n'");
  }
  if (n==='generate_assets.mjs') {
    s=replaceOnce(s,"const forceWhisper = process.argv.includes('--whisper');", "const forceWhisper = process.argv.includes('--whisper');\nif (forceWhisper || !fs.existsSync(vpManifest) || !fs.existsSync(srtOut)) throw Error('Verified VOICEPEAK SRT/manifest required; Whisper route disabled');");
    s=s.replaceAll('if (fs.existsSync(whisperSrt)) fs.unlinkSync(whisperSrt);',"throw Error('Whisper route disabled');");
    s=s.replaceAll('if (fs.existsSync(srtOut))     fs.unlinkSync(srtOut);','// Existing subtitles retained.');
  }
  sources[n]={text:"import './preserve_files.mjs';\n"+s,originalSha256};
}
if (process.argv.includes('--check')) {
  console.log(JSON.stringify({date,preflight:'passed',writes:0,productionStarted:false,inputs:Object.fromEntries(Object.entries(inputs).map(([n,v])=>[n,{sha256:v.sha256,timestamp:v.timestamp}]))},null,2));
  process.exit(0);
}
if (!process.argv.includes('--prepare')) throw Error('Use --check or --prepare');
const runId=date+'_'+crypto.randomUUID();
const root=path.join(repo,'output','automation_runs',runId);
fs.mkdirSync(root,{recursive:true});
for (const d of ['scripts','assets',path.join('output',date)]) fs.mkdirSync(path.join(root,d),{recursive:true});
const guard=`import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const originalWrite=fs.writeFileSync.bind(fs);
fs.writeFileSync=(p,data,options)=>{
 const target=path.resolve(p); const rel=path.relative(root,target);
 if(rel.startsWith('..')||path.isAbsolute(rel)) throw Error('Write outside isolated run denied');
 if(fs.existsSync(target)) throw Error('Existing file retained: '+target);
 const opts=typeof options==='string'?{encoding:options}:options||{};
 return originalWrite(target,data,{...opts,flag:'wx'});
};
for(const key of ['unlinkSync','rmSync','rmdirSync','renameSync','truncateSync','appendFileSync']) fs[key]=()=>{throw Error('Deletion/overwrite disabled');};
`;
fs.writeFileSync(path.join(root,'scripts','preserve_files.mjs'),guard,{flag:'wx'});
for(const [n,v] of Object.entries(sources)) fs.writeFileSync(path.join(root,'scripts',n),v.text,{flag:'wx'});
for(const [n,v] of Object.entries(inputs)) fs.writeFileSync(path.join(root,'output',date,n),v.bytes,{flag:'wx'});
fs.writeFileSync(path.join(root,'run.json'),JSON.stringify({date,runId,root,acquisition,channelId:'UCI9c3_9rpFKfxrdeigCMs7A',privacy:'private',aiDisclosure:true,state:'prepared_only',inputs:Object.fromEntries(Object.entries(inputs).map(([n,v])=>[n,{sha256:v.sha256,timestamp:v.timestamp}])),sourceHashes:Object.fromEntries(Object.entries(sources).map(([n,v])=>[n,v.originalSha256]))},null,2),{flag:'wx'});
console.log(root);
