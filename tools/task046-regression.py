#!/usr/bin/env python3
"""Run current isolated regressions. No cloud mutations and no OTP requests."""
import json,os,subprocess,sys
from pathlib import Path
root=Path(__file__).resolve().parent.parent
out=root/(sys.argv[1] if len(sys.argv)>1 else 'audit/2026-12-08/task046')
out.mkdir(parents=True,exist_ok=True)
node=os.environ.get('NODE_BINARY','node')
source=root/'sites/task02-public-access' if (root/'sites/task02-public-access/package.json').exists() else root
edge_tests=root/'sites/mvp-backend-test-01/tests' if (root/'sites/mvp-backend-test-01/tests').exists() else root/'tests'
tests=sorted((source/'tests').glob('*.cjs'))
commands=[(str(f.relative_to(root)),[node,str(f)]) for f in tests]
commands.append(('Edge/Auth modules',[node,'--test',*[str(f) for f in sorted(edge_tests.glob('*.test.mjs'))]]))
commands.append(('Automation request guard',[node,str(root/'tools/task03-e2e/policy.test.cjs')]))
results=[]
with (out/'node-regression.txt').open('w') as log:
 for name,cmd in commands:
  r=subprocess.run(cmd,cwd=root,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,timeout=120)
  log.write('\n'+name+'\n'+r.stdout);log.flush()
  results.append({'test':name,'exit_code':r.returncode})
  print(('PASS ' if r.returncode==0 else 'FAIL ')+name,flush=True)
(out/'node-regression.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
sys.exit(any(r['exit_code'] for r in results))
