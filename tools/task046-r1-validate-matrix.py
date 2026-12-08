#!/usr/bin/env python3
import json,datetime as dt
from pathlib import Path
root=Path(__file__).resolve().parent.parent;p=root/'audit/2026-12-08/task046-r1/http-state-matrix.json';r=json.loads(p.read_text());checks=[]
for x in r['rows']:
 a,b=x['before'],x['after'];source,target=x['source'],x['target'];assert x['passed'];assert a.get('discovery_state')==source or source=='deleted'and a['http_status']==410
 if x['actual_http_status']>=400:assert a==b
 elif target=='deleted':assert b['http_status']==410
 else:
  assert b['status']==target
  expected=target if target in ['draft','withdrawn'] else 'open' if source in ['draft','withdrawn'] else source
  assert b['discovery_state']==expected;assert b['can_receive_replies']==(expected=='open')
  if source=='draft'and target=='published':
   assert b['first_published_at']==b['receive_started_at'];assert b['publication_time_basis']=='verified';assert dt.datetime.fromisoformat(b['expires_at'])-dt.datetime.fromisoformat(b['first_published_at'])==dt.timedelta(days=30)
  else:
   for k in ['first_published_at','receive_started_at','expires_at']:assert a[k]==b[k],(source,target,k)
 checks.append({'source':source,'target':target,'verified':'HTTP/code + before/after persistent/derived state, receive flag and immutable clocks or deleted/unchanged-resource response'})
assert len(checks)==56 and len({(x['source'],x['target'])for x in checks})==56
for x in r['extras']:assert x['status']==400 and x['code']=='INVALID_STATUS_TRANSITION'
out={'scope':'independent assertions over captured actual HTTP data, not simulated responses','cases':len(checks),'forbidden_creates':len(r['extras']),'all_passed':True,'checks':checks};(p.parent/'http-state-matrix-validation.json').write_text(json.dumps(out,ensure_ascii=False,indent=2));print(json.dumps({'cases':56,'all_passed':True}))
