import fs from 'node:fs';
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
