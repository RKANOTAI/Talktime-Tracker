import {createApp} from '../src/server.js';
import {spawn} from 'node:child_process';
try {
  const app=await createApp();
  const url=`http://127.0.0.1:${app.port}/control`;
  console.log(`\nTALK TIME · Régie OBS\n${url}\n\nGardez cette fenêtre ouverte. Ctrl+C pour sauvegarder et arrêter.\n`);
  const child=process.platform==='win32'?spawn('cmd.exe',['/c','start','',url],{windowsHide:true,stdio:'ignore'}):spawn(process.platform==='darwin'?'open':'xdg-open',[url],{stdio:'ignore'});
  child.on('error',()=>console.log('Ouvrez cette adresse dans votre navigateur : '+url));child.unref();
  const stop=async()=>{await app.close();process.exit(0);};process.once('SIGINT',stop);process.once('SIGTERM',stop);
} catch(e) {console.error(e.code==='EADDRINUSE'?'Une instance utilise déjà ce port. Ouvrez le dock existant ou changez PORT.':'Démarrage impossible : '+e.message);process.exitCode=1;}
