#!/usr/bin/env python3
"""Read-only OpenAPI/schema validator. No service credentials, network or mutations.
Use isolated validator env jsonschema==4.25.1, openapi-spec-validator==0.7.2.
"""
import json,re,sys,warnings
from pathlib import Path
from urllib.parse import urlsplit
import jsonschema
from openapi_spec_validator import validate_spec
warnings.filterwarnings('ignore',category=DeprecationWarning)
ROOT=Path(__file__).resolve().parent.parent
spec=json.loads((ROOT/'openapi-v1.0.json').read_text())
resolver=jsonschema.RefResolver.from_schema(spec)
def operation(method,path):
    path=urlsplit(path).path
    for pattern,item in sorted(spec['paths'].items(),key=lambda p:p[0].count('{')):
        if re.fullmatch(re.sub(r'\{[^}]+\}',r'[^/]+',pattern),path) and method.lower() in item:
            return item[method.lower()]
    raise ValueError('Unknown operation: '+method+' '+path)
def validate_body(method,path,status,body,ctype='application/json'):
    op=operation(method,path);r=op['responses'].get(str(status),op['responses'].get('default'))
    if not r:raise ValueError('Undocumented status '+str(status)+' '+method+' '+path)
    content=r.get('content',{})
    if not content:return
    media=content.get(ctype.split(';')[0])
    if not media:raise ValueError('Undocumented media type '+ctype)
    jsonschema.Draft202012Validator(media.get('schema',{}),resolver=resolver,format_checker=jsonschema.FormatChecker()).validate(body)
def main():
    validate_spec(spec)
    if len(sys.argv)>1:
        items=json.loads(Path(sys.argv[1]).read_text());rows=items.get('responses',[]) if isinstance(items,dict) else items
        failures=[];n=0;external=0
        for x in rows:
            if not urlsplit(x['path']).path.startswith('/api/v1/'):
                external+=1;continue
            if x.get('sensitive_auth_omitted') or not x.get('content_type','application/json').startswith('application/json'):continue
            try:validate_body(x['method'],x['path'],x['status'],x['body'],x.get('content_type','application/json'));n+=1
            except Exception as e:failures.append({'method':x['method'],'path':x['path'],'status':x['status'],'error':str(e)[:1800]})
        print(json.dumps({'specification':'OpenAPI 3.1 validated','responses_validated':n,'external_Edge_probes_not_part_of_V1_contract':external,'failures':failures},ensure_ascii=False));return bool(failures)
    examples=json.loads((ROOT/'API响应示例.json').read_text());failures=[];n=0
    for x in examples['endpoints']:
        r=x['response']
        if 'body' not in r or not r.get('content_type','').startswith('application/json'):continue
        try:validate_body(x['method'],x['path'],r['status'],r['body'],r.get('content_type','application/json'));n+=1
        except Exception as e:failures.append({'method':x['method'],'path':x['path'],'error':str(e)[:1300]})
    print(json.dumps({'specification':'OpenAPI 3.1 validated','synthetic_response_examples_validated':n,'failures':failures},ensure_ascii=False));return bool(failures)
if __name__=='__main__':sys.exit(main())
