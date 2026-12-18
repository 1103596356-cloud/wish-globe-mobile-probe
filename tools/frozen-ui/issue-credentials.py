#!/usr/bin/env python3
"""Issue existing authorized A/B one-use credentials; never print secrets."""
import os,pathlib,json,urllib.request,datetime
private=pathlib.Path(os.environ.get('FROZEN_PRIVATE_DIR','/Users/wangyijie/Documents/ChatGPT/请帮我看一眼/.local-private/h5-acceptance'))
key=(private/'issuer.key').read_text().strip();target=private/'frozen-ui-credentials.json'
values={'created_at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'entry':'https://wish-globe-public-read.onrender.com/h5-preview/test-access.html','issuer_expires_at':'2026-12-19T02:27:14.820Z','usage':'Each account credential is single use. New issuance for that account invalidates a prior unused credential. Supabase Auth controls credential TTL; regenerate before issuer expiry if rejected.','accounts':{}}
for account in ['A','B']:
 request=urllib.request.Request('https://fpxihvyjajswouvztwwa.supabase.co/functions/v1/mowink-h5-test-issuer?account='+account,method='POST',headers={'x-mowink-test-key':key})
 with urllib.request.urlopen(request)as response:values['accounts'][account]=json.load(response)['token_hash']
fd=os.open(target,os.O_WRONLY|os.O_CREAT|os.O_TRUNC,0o600);os.fchmod(fd,0o600)
with os.fdopen(fd,'w')as output:json.dump(values,output,indent=2)
print('Credentials written to local private file:',target)
