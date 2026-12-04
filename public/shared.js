export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function time(ms,{down=false,tenths=false,overflow=false}={}) {
  const negative=ms<0, value=Math.abs(overflow?ms:Math.max(0,ms));
  const units=tenths?10:1, rounded=(down&&!negative?Math.ceil(value/1000*units):Math.floor(value/1000*units))/units;
  const seconds=Math.floor(rounded), h=Math.floor(seconds/3600), m=Math.floor(seconds/60)%60,s=seconds%60;
  return (negative&&overflow?'+':'')+(h?String(h).padStart(2,'0')+':':'')+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')+(tenths?'.'+Math.round((rounded-seconds)*10):'');
}
export const stateLabel=s=>({active:'En parole',ending:'Fin candidate',candidate:'Activation candidate',silent:'Silence',unknown:'Sans mesure',muted:'Muet'}[s]??s);
export function subscribe({control=false,token,onState,onConnection}) {
  let socket,retry,watchdog,last=0,stopped=false,delay=500;
  function connect() {
    if(stopped) return;
    socket=new WebSocket(`${location.protocol==='https:'?'wss:':'ws:'}//${location.host}/ws/${control?'control':'state'}`,control?['control',token]:undefined);
    socket.onopen=()=>{ delay=500; last=Date.now(); };
    socket.onmessage=ev=>{ last=Date.now(); onConnection?.(true); try { onState(JSON.parse(ev.data)); } catch(err) { console.error('État reçu invalide',err); } };
    socket.onclose=()=>{ onConnection?.(false); clearTimeout(retry); if(!stopped) { retry=setTimeout(connect,delay); delay=Math.min(10000,delay*2); } };
    socket.onerror=()=>socket.close();
  }
  connect(); watchdog=setInterval(()=>{ if(last && Date.now()-last>2500) { onConnection?.(false); socket.close(); } },1000);
  return ()=>{ stopped=true; clearInterval(watchdog); clearTimeout(retry); socket?.close(); };
}
