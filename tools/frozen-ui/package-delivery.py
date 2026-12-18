#!/usr/bin/env python3
"""Package the exact Git source and existing evidence. No credential directories are read."""
import os,csv,hashlib,io,json,pathlib,shutil,subprocess,zipfile
repo=pathlib.Path(__file__).resolve().parents[2]
out=pathlib.Path(os.environ.get('FROZEN_DELIVERY_DIR','/Users/wangyijie/Documents/ChatGPT/请帮我看一眼/deliveries/MOWINK_Task_05_1_2026-12-18'))
run=lambda *args:subprocess.check_output(args,cwd=repo)
source_commit=run('git','rev-parse','HEAD').decode().strip()
meta=json.loads((repo/'freeze-evidence/deployment/final.json').read_text())
# Rebuild the visual archive from the final captured renderer, without masking diffs.
with zipfile.ZipFile(out/'04_Visual_Acceptance.zip','w',zipfile.ZIP_DEFLATED,compresslevel=6)as z:
 for folder,prefix in [('freeze-evidence/figma/reference','reference'),('freeze-evidence/visual/actual','actual'),('freeze-evidence/visual/side-by-side','side-by-side'),('freeze-evidence/visual/diff','diff'),('freeze-evidence/mobile-layout','mobile-layout'),('freeze-evidence/auth-fixture','auth-fixture')]:
  for p in sorted((repo/folder).rglob('*')):
   if p.is_file():z.write(p,prefix+'/'+p.relative_to(repo/folder).as_posix())
 z.write(repo/'freeze-evidence/visual/results.json','results.json')
 z.write(repo/'freeze-evidence/visual/capture.log','capture.log')
 z.writestr('README.md',"""# Visual evidence scope

118 formal Figma references and isolated actual DOM renders: 113 onsite states plus 5 OS notification references. These are labeled ISOLATED_VISUAL_FIXTURE and do not prove backend operation or real OS delivery. The production site uses real APIs. Reference example content is confined to the evidence harness.

Files use Node IDs. reference / actual / side-by-side / diff correspond one-to-one. Diff images are unmasked. OS status/home indicator are omitted from the web implementation; raw differences remain visible. Page 01 font replacements were explicitly approved. Dynamic real data and the programmatic globe are tested separately in business evidence.

nativeBoundsMaxDelta measures model coordinates against native DOM inline layout values. It is not a measurement of text-ink outlines, cross-layer transformed pixels or physical device rendering. Raster differences and final visual signoff remain REVIEW_REQUIRED. No all-pixel match or universal 2 CSS px proof is claimed.

mobile-layout contains 128 desktop Chrome viewport cases (16 families x 4 widths x 2 heights). This does not substitute for real Safari/Android soft keyboards, browser bars, device permissions or physical notifications. auth-fixture is isolated and sends zero real SMS. Real A/B business, approved detail navigation, back/cache and empty-state tests are in the main package evidence directory; empty-state fixtures remain separately labeled.
""")
source=run('git','archive','--format=zip',source_commit)
source_meta={'source_commit':source_commit,'deployed_code_commit':meta['git'],'deployed_tree':meta['tree'],'deploy_id':meta['deploy'],'url':meta['url'],'baseline':'c5415a608fa18a672907a0b4d1cfe56a23e22880','runtime':'Node 24.x; npm ci; npm start','changes':'Independent preview frontend/static registration only; existing backend, database migrations, permissions and /h5/ preserved.','evidence':'Isolated rendering/auth UI fixtures are distinct from real HTTPS business tests. Real credentials are excluded.'}
checks=[]
with zipfile.ZipFile(io.BytesIO(source))as src,zipfile.ZipFile(out/'08_Source.zip','w',zipfile.ZIP_DEFLATED,compresslevel=6)as dest:
 for item in src.infolist():
  if item.is_dir():continue
  name=item.filename
  assert not name.startswith('/') and '..'not in pathlib.PurePosixPath(name).parts
  assert not any(x in pathlib.PurePosixPath(name).parts for x in ['node_modules','.local-private','.git','__pycache__'])
  data=src.read(item);dest.writestr(item,data);checks.append((name,hashlib.sha256(data).hexdigest()))
 data=json.dumps(source_meta,ensure_ascii=False,indent=2).encode();dest.writestr('SOURCE_VERSION.json',data);checks.append(('SOURCE_VERSION.json',hashlib.sha256(data).hexdigest()))
 dest.writestr('SHA256SUMS',''.join(f'{sha}  {name}\n'for name,sha in sorted(checks)))
evidence=out/'evidence'
if evidence.exists():shutil.rmtree(evidence)
for family in ['business','navigation','postflight','back-cache','regression','deployment','source','empty-state-fixture']:
 src=repo/'freeze-evidence'/family
 if src.exists():shutil.copytree(src,evidence/family)
for family,patterns in [('figma',['*.json']),('visual',['results.json','capture.log']),('mobile-layout',['results.json']),('auth-fixture',['results.json'])]:
 for pattern in patterns:
  for src in (repo/'freeze-evidence'/family).glob(pattern):
   dst=evidence/family/src.name;dst.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(src,dst)
(out/'SOURCE_VERSION.json').write_text(json.dumps(source_meta,ensure_ascii=False,indent=2))
(out/'00_Delivery_Guide.md').write_text(f'''# 某刻 MOWINK · 任务 05.1 候选验收交付

手机 HTTPS：{meta['url']}
独立测试入口：https://wish-globe-public-read.onrender.com/h5-preview/test-access.html
原 /h5/ 保持不变，等待产品负责人验收后再切换。

代码版本：{meta['git']}；Render：{meta['deploy']}。
源码及验收工具版本：{source_commit}。08_Source.zip 中 SOURCE_VERSION.json 和 SHA256SUMS 可校验。
前后端继续使用现有 Render 服务和 Supabase；后端、迁移与权限策略无改动。

## 阅读与复测

1. 先读 07_Final_Acceptance_Report.md 和 05_Business_Regression_Report.md。
2. 01 台账列出全部 118 画板和接口；02 为组件/字体/授权补齐记录；03 为 NAV01–08 映射。
3. 解压 04_Visual_Acceptance.zip：reference、actual、side-by-side、diff 按 Node ID 对应。隔离夹具只证明渲染，真实业务证据在 evidence/business 等目录。
4. 06_Mobile_Device_Checklist.md 是实体手机复测步骤。分别使用 A/B 两个账号，勿在同一浏览器会话混用。
5. 本机先运行源码 tools/frozen-ui/issue-credentials.py，或打开已签发的私有文件 /Users/wangyijie/Documents/ChatGPT/请帮我看一眼/.local-private/h5-acceptance/frozen-ui-credentials.json 。把各自一次性凭证填入独立测试入口。签发器到期：北京时间 2026-12-19 10:27:14；一次性凭证有效期由现有 Supabase Auth 策略控制，若过期请在签发器到期前重新运行脚本。私有凭证不放入交付 ZIP。

## 真实验收边界

- 已实现并运行：真实登录会话、愿望、回柬上传、隐私授权、信箱、草稿、感谢、我的地球、展示与关闭、管理和历史留存；逐项结果以 evidence 当前 results.json 为准。
- 隔离渲染：113 站内 + 5 系统通知参考；5 张参考不等于系统通知已接通。
- 桌面移动视口：128 组；不等于 iPhone/Android 软键盘与设备能力验收。
- 未验证：真实短信送达、实体 iPhone/Android 行为与正式视觉签收。
- 未实现/平台限制：外部 Push 通道与 PN01–05 的实际送达、锁屏隐私。未申请权限，未增加付费服务。
- Page 05 商业化、支付、特殊信纸、先驱主题和专项动效不属于本轮。

历史失败和修复尝试保留为 attempt/pass-before 文件；当前结果为 results.json。照片为明确标识的合成测试 PNG，走真实可信处理与接口，不冒充现场摄影。通知和真实短信从未用夹具结果冒充通过。
''')
required=['01_Figma_Freeze_Manifest.csv','02_Design_Tokens_and_Components.md','03_Navigation_Matrix.csv','04_Visual_Acceptance.zip','05_Business_Regression_Report.md','06_Mobile_Device_Checklist.md','07_Final_Acceptance_Report.md','08_Source.zip']
assert all((out/n).is_file()for n in required)
with(out/required[0]).open(encoding='utf-8-sig')as f:
 rows=list(csv.DictReader(f));assert len(rows)==118;assert sum(r['kind']=='SITE_STATE'for r in rows)==113
for name in ['04_Visual_Acceptance.zip','08_Source.zip']:
 with zipfile.ZipFile(out/name)as z:assert z.testzip()is None
files=sorted(p for p in out.rglob('*')if p.is_file()and p.name!='SHA256SUMS')
(out/'SHA256SUMS').write_text(''.join(f'{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.relative_to(out).as_posix()}\n'for p in files))
bundle=out.parent/'MOWINK_Task_05_1_Acceptance.zip'
with zipfile.ZipFile(bundle,'w',zipfile.ZIP_DEFLATED,compresslevel=6)as z:
 for p in sorted(out.rglob('*')):
  if p.is_file():z.write(p,p.relative_to(out))
with zipfile.ZipFile(bundle)as z:assert z.testzip()is None
print(json.dumps({'source_commit':source_commit,'delivery':str(out),'bundle':str(bundle),'bundle_bytes':bundle.stat().st_size,'source_files':len(checks),'manifest_rows':len(rows)},ensure_ascii=False))
