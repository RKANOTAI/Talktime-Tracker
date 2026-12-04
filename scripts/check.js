import fs from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
let count=0;
for(const dir of ['src','public','scripts','test']) for(const name of await fs.readdir(dir)) if(name.endsWith('.js')) { const result=spawnSync(process.execPath,['--check',`${dir}/${name}`],{encoding:'utf8'}); if(result.status!==0) { console.error(result.stderr); process.exit(1); } count++; }
console.log(`${count} fichiers JavaScript vérifiés. Aucune compilation native ou étape de bundling requise.`);
