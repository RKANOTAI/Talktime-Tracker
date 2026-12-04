const columns=['schema_version','session_id','topic_id','participant_id','related_participant_id','event_type','start_ms','end_ms','duration_ms','utc_timestamp','category','confidence','value','name','note'];
function cell(v) {
  let s=String(v??'');
  // Spreadsheet formula injection is prevented, including user-entered names.
  if(/^[=+\-@\t\r]/.test(s)) s="'"+s;
  return '"'+s.replaceAll('"','""')+'"';
}
export function toCSV(data) {
  const rows=[];
  for(const p of data.summary.participants) rows.push({event_type:'session_summary',participant_id:p.id,name:p.name,duration_ms:p.speechMs,value:JSON.stringify(p)});
  for(const t of data.topics) for(const p of t.participants) rows.push({event_type:'topic_summary',topic_id:t.id,participant_id:p.id,name:t.name,duration_ms:p.speechMs,value:JSON.stringify(p)});
  for(const [key,event_type] of [['segments','speech_segment'],['strict_segments','strict_segment'],['coverage','measurement_coverage']]) for(const s of data[key]) rows.push({...s,event_type,duration_ms:s.end_ms-s.start_ms});
  rows.push(...data.events);
  for(const row of rows) if(Number.isFinite(row.start_ms) && !row.utc_timestamp) row.utc_timestamp=new Date(Date.parse(data.started_utc)+row.start_ms).toISOString();
  return '\uFEFF'+columns.join(',')+'\r\n'+rows.map(r=>columns.map(c=>cell(r[c]??(c==='schema_version'?1:c==='session_id'?data.session_id:''))).join(',')).join('\r\n');
}
