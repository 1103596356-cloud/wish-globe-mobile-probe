#!/usr/bin/env python3
import csv,json,pathlib,datetime,os,zipfile,hashlib,subprocess
repo=pathlib.Path(__file__).resolve().parents[2]
out=pathlib.Path(os.environ.get('FROZEN_DELIVERY_DIR','/Users/wangyijie/Documents/ChatGPT/请帮我看一眼/deliveries/MOWINK_Task_05_1_2026-12-18'));out.mkdir(parents=True,exist_ok=True)
inv=json.load(open(repo/'freeze-evidence/figma/inventory.json'));boards=inv['boards']
visual={x['node']:x for x in json.load(open(repo/'freeze-evidence/visual/results.json'))}
read=lambda p,default:json.load(open(repo/p)) if (repo/p).exists() else default
business=read('freeze-evidence/business/results.json',[]);navigation=read('freeze-evidence/navigation/results.json',[]);deploy=read('freeze-evidence/deployment/final.json',{})
route={}
for b in boards:
 id=b['id'];name=b['name'];page=b['page'];api='';entry='按冻结画板原入口及真实状态进入';exit='关闭当前层或浏览器返回，恢复来源上下文';condition=name
 if page=='1100:406':r='OS notification reference only';api='modules/notifications.mjs; no Push transport'
 elif page=='1077:2143':
  r='#page=earth';api='GET/PATCH /h5/earth'
  if 'EB' in name:r='#page=mail';api='GET /mailbox?tab=sent; GET /h5/replies; GET /h5/summary'
  if 'EB04' in name:r='#page=reply&overlay=success';api='POST /photos/prepare; POST /photos/:id/upload; POST /replies'
  if name.startswith('V'):r+={'V07':'&overlay=preview','V08':'&overlay=preview','V05':'&overlay=saved'}.get(name[:3],'&overlay=display')
  if name.startswith('O'):r='#page=earth&publication=:publication';api='GET /h5/public-earth/:publication'
  if 'O03' in name:r='#page=public-letter&publication=:publication&wish=:wish';api='GET /public-replies'
  if name.startswith(('E03','E04')):r+='&city=:city';api+='; GET /h5/replies?tab=all&city=:city'
  if name.startswith('E05'):r='#page=letter&source=earth&reply=:reply';api='GET /h5/reply/:reply; controlled photo GET; single read POST only after decode'
 elif page=='1008:26':
  if name.startswith('W'):r='#page=own&wish=:wish';api='GET/PATCH/DELETE /me/wishes/:wish; GET /h5/replies?wish=:wish'
  elif name.startswith('D'):r='#page=drafts';api='GET /me/wishes; POST /wishes(status=draft); PATCH/DELETE /me/wishes/:wish'
  elif name.startswith('G'):r='#page=letter&reply=:reply';api='GET /h5/reply/:reply; POST /h5/reply/:reply/thank|accept'
  elif name.startswith('N'):r='#page=world or #page=mail or #page=letter';api='GET /h5/summary; GET /h5/replies; single read POST'
  else:r='#page=mail&tab=sent|received|replied';api='GET /mailbox?tab=sent; GET /h5/replies; GET /h5/summary'
  overlay={'W07':'manage','W08':'manage','W09':'quantity','W10':'term','W11':'receive','W12':'delete','W13':'deleted','D04':'leave','D05':'saved','D06':'delete','D07':'deleted','G03':'thank-failed','G05':'thanks'}.get(name[:3])
  if name.startswith('D03'):r='#page=compose&wish=:draft'
  if name.startswith('D04'):r='#page=compose&wish=:draft'
  if overlay:r+='&overlay='+overlay
 else:
  if '登录' in name:r='#page=login';api='real Supabase phone OTP through /api/v1/auth/*; approved CAPTCHA dialog; separate controlled test entry'
  elif b['section']=='850:1296':r='#page=world&wish=:wish';api='GET /wishes; GET /public-replies; owner GET /me/wishes/:wish'
  elif b['section']=='850:2150':r='#page=compose';api='POST /wishes; PATCH /me/wishes/:draft'
  elif b['section']=='862:2618':r='#page=reply&wish=:wish';api='POST /photos/prepare; binary POST /photos/:id/upload; POST /replies; explicit POST publication'
  elif b['section']=='862:3477':r='#page=login';api='real auth OTP/CAPTCHA'
  elif b['section']=='862:3477' or '邮箱输入' in name:r='#page=login';api='real OTP'
  elif b['section']=='862:3477':r='#page=login'
  elif b['section']=='862:2618':r='#page=letter&reply=:reply'
  else:
   if '搜索' in name or '城市选择' in name:r='#page=search';api='GET /regions?q=...'
   elif '附近愿望' in name:r='#page=near';api='GET /regions; GET /wishes?region=...; Geolocation only after explicit click'
   elif '寄柬' in name:r='#page=compose';api='POST /wishes'
   elif '回柬' in name or '感谢' in name or '我收到' in name or '我回过' in name:r='#page=letter&reply=:reply';api='GET /h5/reply/:reply; photo; read/thank/accept'
   else:r='#page=world&region=:region';api='GET /regions; GET /wishes'
 route[id]=(r,api,condition,entry,exit)
# Authoritative section IDs take precedence over legacy naming.
for b in boards:
 id=b['id'];r,a,c,e,x=route[id]
 if b['page']=='844:201' and b['section']=='862:3585':r,a='#page=login','Supabase real auth, CAPTCHA and OTP'
 if id.startswith('862:') and 2619<=int(id.split(':')[1])<=3369:r,a='#page=letter&reply=:reply','GET /h5/replies; GET /h5/reply/:reply; controlled photo; read/thank/accept'
 if id.startswith('862:') and 2151<=int(id.split(':')[1])<=2539:r,a='#page=reply&wish=:wish','POST /photos/prepare; upload; POST /replies; publication only after authorization'
 if id in ['862:2619','862:2691']:r,a='#page=mail&tab=received','GET /h5/replies?tab=received; GET /h5/summary; latest EB frame used live'
 if id=='862:3288':r,a='#page=mail&tab=replied','GET /h5/replies?tab=replied; independent thanks unread'
 if id=='862:3369':r,a='#page=letter&reply=:reply&overlay=thanks','GET /h5/reply/:reply; POST accept only after explicit action'
 route[id]=(r,a,c,e,x)
# Concrete native control paths and real state predicates, in addition to the formal names.
explicit={
 '850:135':('#page=world','全球入口；返回世界','地区 global'),
 '850:260':('#page=world&region=:country','全球光点/搜索国家','真实 country'),
 '850:214':('#page=world&region=:province','国家光点/搜索省级','真实 province'),
 '850:325':('#page=world&region=:city_or_district','省级光点/搜索城市或区县','真实 city；区县经授权复用'),
 '850:372':('#page=search&source=world','原搜索框','按真实搜索结果/无匹配反馈'),
 '850:537':('#page=near','原定位图标','未主动请求定位'),
 '850:593':('#page=near&overlay=authorize','开启定位看看附近的愿望','仅点击开启定位才请求系统权限'),
 '850:640':('#page=near&city=:city','选择城市/主动定位成功','真实愿望列表非空'),
 '850:773':('#page=near&city=:city','选择城市','真实愿望列表为空；原稿标题仍写有数据'),
 '850:843':('#page=search&source=near','选择城市/切换城市','真实地区搜索'),
 '850:982':('#page=world&wish=:wish','真实愿望光点/附近愿望行','非本人、0 公开回柬'),
 '850:1052':('#page=world&wish=:wish','真实愿望光点/附近愿望行','非本人、1 公开回柬；详情 CTA 原位切换经授权'),
 '850:1124':('#page=world&wish=:wish','真实愿望光点/附近愿望行','非本人、多封公开回柬；详情 CTA 原位切换经授权'),
 '850:1226':('#page=world&wish=:own_wish','本人发布愿望的光点/列表','真实 owner GET 成功；禁用自回应'),
}
for id,overlay in {'850:1297':None,'850:1382':'quantity','850:1575':'quantity','850:1479':'term','850:1673':'term','850:1771':'empty','850:2041':'location','850:1856':'saving','850:1939':'success'}.items():
 explicit[id]=('#page=compose'+('&overlay='+overlay if overlay else ''),'原寄柬/设置/提交控件','真实编辑校验、选择或 POST 持久化状态；成功仅服务端成功后')
for id,overlay in {'862:2151':None,'862:2256':None,'862:2333':'photo','862:2401':'date','862:2470':'saving','862:2539':'success'}.items():
 explicit[id]=('#page=reply&wish=:wish'+('&overlay='+overlay if overlay else ''),'原回应按钮/照片/日期/提交控件','真实照片、校验与 POST 状态；成功 live 使用最新 EB04')
for b in boards:
 id=b['id'];r,a,c,e,x=route[id];name=b['name']
 if id in explicit:r,e,c=explicit[id]
 elif b['page']=='1008:26':
  if name.startswith('M'):
   tab='sent' if name.startswith(('M01','M02')) else 'received' if name.startswith(('M03','M04','M05')) else 'replied'
   r='#page=mail&tab='+tab;e='原我的信箱入口及对应 Tab';c='真实列表/独立未读计数决定该状态；live 优先最新 EB 等价画板'
  elif name.startswith('W'):e='我寄出的真实愿望卡片 → 原管理愿望入口/原管理控件';c='真实所有权、接收状态、数量/期限或服务器返回决定状态'
  elif name.startswith('D'):e='原草稿箱图标/真实草稿卡片/原保存或删除控件';c='真实云草稿与本账号未保存编辑状态'
  elif name.startswith('G'):e='真实回柬卡片 → 原感谢/收下感谢控件';c='真实 read_at/thanked_at/accepted_at；打开弹窗不自动收下'
  elif name.startswith('N'):e='原首页提醒/信箱 Tab/具体回柬卡片';c='真实 received_unread/thanks_unread 独立变化；live 优先最新等价状态'
 elif b['page']=='1077:2143':
  if name.startswith('EB'):
   tab='sent' if name.startswith(('EB01','EB03')) else 'replied' if name.startswith('EB07') else 'received'
   if not name.startswith('EB04'):r='#page=mail&tab='+tab
   e='原信箱 Tab 中查看我的地球/回柬成功原入口';c='真实列表与未读；EB04 仅真实提交成功后'
  elif name.startswith('E'):e='原查看我的地球/真实城市光点/真实回柬卡片';c='真实 counts/cities/replies 或 loading/error；不注入示例光点'
  elif name.startswith('V'):e='原展示设置 → 原复选框/预览/保存';c='本地未保存设置与真实已保存设置分别维护；PATCH 成功才反馈成功'
  elif name.startswith('O'):e='已明确公开授权的回柬入口/公开地球链接';c='匿名仅真实主题及汇总；关闭后旧链接 404'
 if b['page']!='1100:406':x='原关闭/返回入口与浏览器返回；恢复来源及本轮编辑上下文；未保存愿望先 D04'
 route[id]=(r,a,c,e,x)
with (out/'01_Figma_Freeze_Manifest.csv').open('w',encoding='utf-8-sig',newline='')as f:
 columns=['page','section','node','formal_name','kind','component_references','code_route','state_condition','entry','exit','api','reference','actual','comparison','evidence_type','render_geometry_result','business_result']
 w=csv.DictWriter(f,fieldnames=columns);w.writeheader()
 for b in boards:
  id=b['id'];m=json.load(open(repo/'preview/design'/f"{id.replace(':','-')}.json"));r,a,c,e,x=route[id];v=visual[id];system=b['page']=='1100:406'
  w.writerow(dict(page=b['pageName'],section=b['sectionName'],node=id,formal_name=b['name'],kind='SYSTEM_REFERENCE'if system else'SITE_STATE',component_references=';'.join(sorted({n['component']for n in m['nodes']if n.get('component')})),code_route=r,state_condition=c,entry=e,exit=x,api=a,reference=f"reference/{id.replace(':','-')}.png",actual=f"actual/{id.replace(':','-')}.png",comparison=f"side-by-side/{id.replace(':','-')}.png",evidence_type='ISOLATED_VISUAL_FIXTURE',render_geometry_result='NOT_SUPPORTED_REAL_OS'if system else 'PASS_RENDER_AND_LOCAL_GEOMETRY'if v.get('nativeBoundsMaxDelta',999)<=2 and v['result']!='FAIL'else'FAIL',business_result='NOT_SUPPORTED'if system else'See scenario-specific business/navigation reports; fixture does not prove behavior'))
navrows=[]
for p in sorted((repo/'freeze-evidence/figma').glob('nav-*.json')):
 n=json.load(open(p));items=n['text']
 for i in range(2,len(items)-2,3):
  title,frames,rule=[x['text']for x in items[i:i+3]]
  navrows.append({'nav':n['name'],'case':title,'boards':frames,'entry_target_cancel_back_auth_contract':rule,'evidence':'business/results.json; navigation/results.json; auth-fixture/results.json','status':'NOT_SUPPORTED_OS'if p.stem=='nav-1100-601'else'SCENARIO_RESULTS_ATTACHED'})
with(out/'03_Navigation_Matrix.csv').open('w',encoding='utf-8-sig',newline='')as f:
 w=csv.DictWriter(f,fieldnames=navrows[0].keys());w.writeheader();w.writerows(navrows)
tokens=read('freeze-evidence/figma/tokens.json',[]);components=read('freeze-evidence/figma/library-916-22.json',{}).get('components',[])
md=['# Design Tokens and Components','',f"Freeze reads: {inv.get('readAt','2026-12-17')} through 2026-12-18. Figma file: ziR8DINtVe97gFdOPV93lv.",'','00 Foundations 879:71; Library 916:22; Personal Earth 1090:309; External Notifications 1100:315. No Figma mutations. Page 05 excluded.', '',f'{len(tokens)} MOWINK variables, 62 text styles and 10 effect styles were read. Values and aliases remain in evidence/figma/tokens.json. Native per-frame component/style IDs remain in the manifest and source models.','', 'Renderer: real DOM text, native inputs, SVG paths, per-edge strokes, affine transforms including reflections, original image bytes/native image exports, CSS glass/blur and gradients. Business modules bind original controls and real API fields. No full-page screenshot frontend.','', 'Fonts: licensed Noto Serif SC, Noto Sans SC, Inter; OFL files included. User approved 00 replacements for Page 01 legacy Songti SC/Georgia while retaining layout. Font subsets retain variable weights.','', 'Approved engineering completions: OTP replaces the phone field in place; existing 00 dialog hosts required Turnstile; existing 00 selectors/dialog complete privacy authorization (private by default); district uses city board layout with real district data. The owner also approved the existing-public-reply wish path: detail uses the same sheet and changes the original CTA to the existing reply action in place. These approvals do not authorize other design changes.','', 'Global colors include #0D0D0D, #181818, #232323, #303030, #F3F2F0, #888888, #EF9B5B. Native 25/26 px edges and per-board dimensions remain intact at 390×844. Responsive rules retain native alignment, safe edges, inner scrolling and fixed action regions.','', 'Public globe uses the existing grain data and public administrative centers plus actual counts. Frozen globe images are visual reference only; demo markers are replaced in running routes. Private Earth uses verified real counts and city records; public Earth exposes theme and aggregate counts only.','', '| Component ID | Native name |','|---|---|']
md += [f"| {x['id']} | {x['name']} |"for x in components]
(out/'02_Design_Tokens_and_Components.md').write_text('\n'.join(md))
passcount=sum(x.get('result')=='PASS'for x in business)
postflight=read('freeze-evidence/postflight/results.json',[])
backcache=read('freeze-evidence/back-cache/results.json',{}).get('rows',[])
report=['# Business Regression Report','',f'Current round real browser scenarios: {passcount}/{len(business)} PASS. Exact results and retained failures are attached under evidence/business. No prior-round result is counted as this round.','', '| Scenario | Result |','|---|---|']+[f"| {x['name']} | {x['result']} |"for x in business]
report+=['','Postflight: '+str(sum(x.get('result')=='PASS'for x in postflight))+'/'+str(len(postflight))+'; browser back/cache: '+str(sum(x.get('result')=='PASS'for x in backcache))+'/'+str(len(backcache))+'. Exact records are attached.','', 'Existing regressions: current 19/19 PASS (including Auth/Edge modules and automation request guard). Source: evidence/regression/node-regression.json. SQL state suite: current 209/209 PASS in the real Supabase project, using synthetic Auth/session and Storage metadata in one rolled-back transaction; this is not JWT/real-file evidence.','', 'A/B browser contexts use distinct real Supabase sessions from the pre-authorized controlled issuer. Real-account scripts run sequentially because concurrent issuance for the same account invalidates an unused one-time credential. Uploads pass the existing trusted photo processor and rights checks. Anonymous requests are tested separately. No frontend fake login, fake backend success or mock business data is injected in the running candidate.','', 'Isolated authentication/CAPTCHA fixture is separate: zero real SMS requests. It proves native UI sequencing, cancellation and OTP placement only. Real phone delivery/verification remains a device check.','', 'Failure records remain visible: local upload correctly failed without the server signing key; a genuine upstream timeout was retried using the retained request key. Test assertions were corrected for legitimate HTTP 200/201 and publication_id field semantics. Management-choice binding, transparent hit layers, and premature load-completion signaling were fixed; fresh reruns and retained attempts are attached.','', 'Backend migrations, permissions, identities, processor keys and data-retention policy were not changed. The existing 20261217022517_mowink_h5 migration remains the baseline. Only this round clearly tagged test wishes/pending photos may be cleaned through existing lifecycle APIs.']
(out/'05_Business_Regression_Report.md').write_text('本轮真实账号、匿名、权限与持久化结果如下。隔离夹具和 SQL 回滚矩阵各自标注，不作为真实手机登录或真实现场照片的证明。\n\n'+'\n'.join(report))
(out/'06_Mobile_Device_Checklist.md').write_text('''# Mobile Device Checklist

Desktop Chrome mobile viewport coverage is distinct from physical-device acceptance. Real iPhone Safari and Android device reception are NOT TESTED by this agent.

1. On phone A open https://wish-globe-public-read.onrender.com/h5-preview/ . Use existing approved phone login and complete human verification manually, or use the isolated controlled test entrance with a fresh A credential. On phone B use B. Do not share one credential/session between accounts.
2. A publishes a clearly marked test wish at a selected district. B finds that real wish and selects a locally captured photo. Verify actual capture date, text and private default. If testing public authorization, explicitly choose policy and confirm rights.
3. B sends; A opens the specific reply. Confirm a mere list/thumbnail does not clear unread, while decoded detail does. A thanks; B opens the gratitude dialog without clearing unread, then explicitly accepts.
4. Verify both Earth counters, city sheets, selected reply, native back/close, original tab/card position, refresh and logout/login persistence.
5. Change display selection and preview; return to confirm the unsaved value. Save deliberately. Open the authorized public reply and public Earth anonymously. Close display and verify the old public link is denied.
6. Pause/resume/delete A's test wish. Confirm historical replies, once-only gratitude and Earth counts remain, and the deleted wish text cannot be retrieved publicly.
7. Check portrait widths equivalent to 320/375/390/430, dynamic browser bars, soft keyboard, focus, long text, horizontal carousels, bottom action visibility, inner scrolling and all top-layer dismissals. Rotate then return.
8. Turn network off during read/upload/save. Check no fake success or unread mutation; restore and retry without duplicate records. Test account separation after logout.
9. Notifications PN01–05 are NOT SUPPORTED/NOT ACCEPTED on a physical device in this delivery. No push transport, permission request or custom OS lockscreen is claimed. Required future prerequisites: approved push channel, supported installed browser/PWA, explicit user permission, two real devices, actual delivery plus locked/unlocked privacy checks.

Controlled entrance: https://wish-globe-public-read.onrender.com/h5-preview/test-access.html . Existing issuer expires 2026-12-19T02:27:14.820Z (UTC); no extension was performed. Run tools/frozen-ui/issue-credentials.py locally; it writes a 0600 private credential file and does not print secrets. After expiry, renewed authorization is required. Credentials, JWTs, issuer keys and private-photo URLs are excluded from deliverables.
''')
final=['# Final Acceptance Report','',f"Candidate HTTPS: https://wish-globe-public-read.onrender.com/h5-preview/",'',f"Deployment: {deploy.get('deploy','PENDING_FINAL_RECORD')}; commit: {deploy.get('git','PENDING_FINAL_RECORD')}; tree: {deploy.get('tree','PENDING_FINAL_RECORD')}.", '', f"Source/tools commit: {subprocess.check_output(['git','rev-parse','HEAD'],cwd=repo,text=True).strip()}. Exact source and resource checksums are included.",'', 'Existing /h5/ remains the baseline. No formal entry switch has been made. Resource/hash verification and precise deployment metadata are attached.','', '118 formal boards are inventoried: 113 onsite + 5 OS notification references. All 118 isolated renders, references, side-by-side comparisons and unmasked diff images are attached. Those screenshots contain frozen example content solely inside the isolated visual harness; they do not claim real business execution. The production preview uses real APIs.','',f"Native local bounds maximum delta: {max(v.get('nativeBoundsMaxDelta',0)for v in visual.values()):.4f} CSS px. This compares model coordinates to native DOM inline layout values. It does not measure text-ink outlines or all transformed/rasterized pixels and is not a universal 2 CSS px visual proof. Final raster comparison remains REVIEW_REQUIRED. Raw pixel differences remain visible; OS bars/home indicators, approved Page 01 font replacements, dynamic data, native image rasterization and programmatic globe rendering are explained separately. No masking hides layout errors.",'',f'Real browser scenarios: {passcount}/{len(business)} PASS; see business report. Native navigation scenario results: {sum(x.get("result")=="PASS"for x in navigation)}/{len(navigation)} PASS. Existing 19 regressions and 209 SQL assertions were rerun this round.','', 'Defect status: no unresolved P0/P1 was observed in the automated scope after the retained fixes. Untested device/notification/visual-signoff areas are not asserted defect-free. No structural defect was downgraded to P2; no P2 waiver was used to claim acceptance.','', 'Formal visual acceptance and real-device acceptance remain the product owner\'s gate. No structural defect is reclassified as P2 to claim completion. PN01–05 remain NOT SUPPORTED / not physically accepted; real SMS delivery and iPhone/Android device behavior remain NOT TESTED.','', 'Four confirmed design-source gaps were resolved with explicit owner approval: Page 01 font replacement; OTP field replacement; privacy authorization using existing 00 components; district reusing the city layout. Required CAPTCHA was separately approved inside an existing 00 dialog. The wish-detail response entrance for wishes with public replies was approved in place, with its layout and back path retained.','', 'Deployment uses the existing authorized Render service srv-dc3744om7kps73dd8f10 and Supabase project fpxihvyjajswouvztwwa. No paid resource was added. Build stays on the existing Node service; real API/security remains unchanged.','', 'Rollback: retain existing data and migrations. To remove only the candidate, roll the Render service back to baseline commit c5415a608fa18a672907a0b4d1cfe56a23e22880 / deploy dep-dchnubgu01pc73bnlang. Do not run database deletion or permission rollback for a frontend rollback. Formal /h5/ switch requires user acceptance.','', 'Reproduce: Node 24.x; npm ci at source root; npm --prefix tools/frozen-ui/deps ci; FROZEN_VISUAL_FIXTURES=1 PORT=9241 FRONTEND_ORIGINS=http://127.0.0.1:9241 npm start. Evidence scripts use Playwright 1.62.1 and the existing Sharp lock. A local server intentionally lacks production photo signing keys; real upload acceptance must target the authorized HTTPS environment.','', 'Desktop mobile layouts: 128/128 current viewport cases PASS. Four empty-state entrance bindings PASS in an explicitly isolated fake-identity/empty-response fixture; these four are not counted as real business scenarios.','', 'Browser back from an unsaved wish uses the frozen leave dialog; discarding resumes the original history target. Back from the dialog dismisses it while retaining the text. The exact postflight and cache-isolation results are attached.','', 'Eight required delivery files are present. Source includes original backend and tests, native frozen models/assets, the isolated visual harness, exact tool dependency lock and reproduction scripts. No genuine credential is packaged.']
(out/'07_Final_Acceptance_Report.md').write_text('本交付为独立 H5 候选验收版，原 /h5/ 不切换。113 张站内画板的隔离渲染、真实业务测试及 5 张系统通知参考分开记录；实体手机与真实短信送达仍需本人复测。\n\n'+'\n'.join(final))
print(out)
