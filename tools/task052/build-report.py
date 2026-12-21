from pathlib import Path
import csv,json,shutil,hashlib,zipfile,datetime
repo=Path(__file__).resolve().parents[2]
e=repo/'task052-evidence'
out=Path('/Users/wangyijie/Documents/ChatGPT/请帮我看一眼/deliveries/MOWINK_Task_05_2_Phase1_2026-12-21');out.mkdir(parents=True,exist_ok=True)
import os
commit=os.environ.get('REVIEW_COMMIT','085b4b87ac16640d362a8cc6cab4747eeddec0b8');deploy=os.environ.get('REVIEW_DEPLOY','dep-dck9uglbedkc73a0e6dg');url='https://wish-globe-public-read.onrender.com/h5-preview-052/'
load=lambda name:json.loads((e/name).read_text())
records=load('metrics/run-public.json')['records'];private_records=load('metrics/run-private-A.json')['records'];all_records=records+private_records;reg=load('regression/node-regression.json');res=load('metrics/resource-verification.json')['results'];interactions=load('metrics/public-interaction.json') if (e/'metrics/public-interaction.json').exists() else [];private_interactions=load('metrics/private-interaction.json');widget=load('metrics/auth-widget-check.json');text_geometry=load('metrics/text-geometry.json') if (e/'metrics/text-geometry.json').exists() else []
write=lambda name,body:(out/name).write_text(body,encoding='utf-8')
write('01_Engineering_Root_Cause.md',f'''# Task 05.2 第一阶段工程审计与代表组件整改

线上候选 [05.2]({url})，部署 `{deploy}`，代码 `{commit}`。2026-12-18 开始审计，2026-12-21 继续真实 HTTPS 复测。

05.1 人工验收未通过。原有 118 张对照的 REVIEW_REQUIRED 是真实状态；由源模型产生的 inline style 与同一模型比较，只能证明数据转写，无法证明真实排版、文字可读、触达区域或视觉合成。

| 模块及根因 | 第一阶段改动 | 验收状态 |
|---|---|---|
| scene.mjs 对所有子节点使用 absolute，ResizeObserver 只按源几何推算，不观察实际文字、父容器内在尺寸 | representative-layout.mjs 对约定代表组件采用显式 Flex/Grid/正常流；保留局部图标和背景定位、正式图层 ID；剩余页面的 legacy renderer 暂留，等待第一阶段确认 | REVIEW_REQUIRED |
| world.mjs 搜索条目由 338px 固定克隆再以 top=index×82 重排，窄屏内部越界；样例文本匹配不可靠 | 真实数据按 title/subtitle/count 槽绑定，三列 Grid minmax(0,1fr)，列表滚动容器独立，原搜索框与清除按钮保持 | REVIEW_REQUIRED |
| wishSheet 固定正文高度与日期位置；父级图层叠放顺序可覆盖弹窗 | 原 458/472px 下部浮层、标题正文和元数据正常流、正文到回柬区独立滚动，原关闭及 CTA 保持；无新增视觉入口 | REVIEW_REQUIRED；1/N 回柬变体需真实账号补测 |
| records.mjs 固定横坐标和同一模板克隆；长正文挤占卡片底部，短屏底部按钮遮挡 | 238×314 原明信片横向 Flex、正文预览独立占位，顶部/底部流式；原有文字与照片变体按真实授权照片选择，保留原渐变层；没有实际照片的历史回柬使用原文字组件；信箱主区独立纵滚与底部双按钮 | REVIEW_REQUIRED 真实 A 账号已运行；有真实照片的变体 BLOCKED |
| globe 标签碰撞只比较点距离，长正文导致高度无限增长；短屏位置失败会丢光点；重合光点的 halo 叠加强化 | 实测按钮宽高排布；短屏容纳不下时在原地图区内 grid 排布并允许竖滚；保留原光点/label，限制长预览行数、全正文可进入原详情；相近 halo 只绘制一次；区县真实层级及数量 | REVIEW_REQUIRED，四组真实公开区县均保留 5 个光点，无矩形重叠 |
| auth 手机号容器将占位层宽度作为输入宽度，注册失败全部落到“网络连接暂不可用” | 表单正文正常流、原 00 手机号字段伸缩、原验证码/人机验证审批路径保留；错误分类及原反馈样式自适应 | REVIEW_REQUIRED 错误反馈回放；真实新注册 BLOCKED |
| confirmation 固定几何对动态响应不稳 | 原 D04 对话容器流式、居中、有最大高度及内部滚动 | REVIEW_REQUIRED 真实 A 账号已运行 |
| Earth 设置正文与选项、复选和操作按钮固定位置 | 原 V01/V02 等代表设置 sheet 流式、选项 Flex 与操作区，按实际宽高调整 | REVIEW_REQUIRED 真实 A 账号已运行 |
| 玻璃视觉：paint opacity 与颜色 alpha 处理不一致，父级 stacking/裁切改变 backdropFilter 合成，实际动态背景和图层不同 | 纠正透明度乘积，保留 Figma 填充/边框/阴影/Backdrop Blur 与 Safari 前缀；调整真实弹层 stacking，照片卡片保留原渐变；每张整屏及局部对照仍需人工视觉签收 | REVIEW_REQUIRED |

Figma 00–04 只读。2026-12-18 重新读取 850:135、850:372、850:1052、862:3478、1084:902、1059:2215、1091:1078、850:325 的 design context 与图像。存档原冻结帧作为变体参考。视觉不修改，外部真实内容、OS 状态栏及真实地理点位置与示例本身不同。

修改集中在独立 `preview052/`。部署 server.cjs 增加路径映射，原 `/h5/`、`/h5-preview/` 文件、lib、API、Supabase migration 内容未变化。最新线上资源 {len(res)}/{len(res)} 次核对中匹配 {sum(r['match'] for r in res)} 个。源版本完整记录于最终报告。\n''')
old=Path('/Users/wangyijie/Documents/ChatGPT/请帮我看一眼/deliveries/MOWINK_Task_05_1_2026-12-18/01_Figma_Freeze_Manifest.csv')
with old.open(encoding='utf-8-sig') as f: source=list(csv.DictReader(f))
lookup={r['frame']:[] for r in all_records}
for r in all_records:lookup[r['frame']].append(r['name'])
world={'850:135','850:214','850:260','850:325','850:982','850:1052','850:1124','850:1226'};search={'850:372','850:843'};auth={'862:3478','862:3530'};mail={'1084:902','1084:875','1092:5032','1008:463','1009:556','1084:860','1092:5057','1092:5072'};earth={'1091:581','1091:641','1091:1011','1091:1078','1091:1147','1091:1216','1091:1339','1093:1490'}
with (out/'02_Figma_Route_Component_Map.csv').open('w',encoding='utf-8-sig',newline='') as f:
 cols=['figma_node','formal_name','page','route','component','api','current_actual_screenshot','evidence_status','remaining']
 w=csv.DictWriter(f,fieldnames=cols);w.writeheader()
 for row in source:
  id=row['node'];component='原 05.1 renderer；阶段二未迁移';status='BLOCKED';reason='阶段一人工确认后迁移与真实验收';actual=''
  if id in world:component='flow-world-header / flow-wish-sheet / globe marker';reason='实际渲染且等待人工确认' if id in lookup else '变体真实场景待补测'
  elif id in search:component='flow-search-field / flow-location-row';reason='实际渲染且等待人工确认' if id in lookup else '城市选择变体待补测'
  elif id in auth:component='flow-auth-form / auth-error';reason='真实短信及 OTP 成功状态待新手机号授权'
  elif id in mail:component='flow-record-strip / flow-postcard';reason='真实 A 账号已运行部分状态；B 与真实照片变体待补测'
  elif id in earth:component='flow-earth-sheet / marker';reason='真实 A 账号已运行部分状态；B 与真实照片变体待补测'
  elif id=='1059:2215':component='flow-confirm-dialog';reason='真实 A 账号已运行 D04，等待人工确认'
  if id in lookup:status='REVIEW_REQUIRED';actual='; '.join('04_Production_Screen_Comparison/'+n+'.png' for n in lookup[id])
  if row['kind']=='SYSTEM_REFERENCE':component='外部通知参考';reason='实际通知通道及真机送达 BLOCKED'
  w.writerow(dict(figma_node=id,formal_name=row['formal_name'],page=row['page'],route=row['code_route'],component=component,api=row['api'],current_actual_screenshot=actual,evidence_status=status,remaining=reason))
write('05_Real_Device_Test_Report.md',f'''# 真实设备与移动视口验收\n\n状态 **BLOCKED（完整真机验收）**。配对实体 iPhone 16 Pro Max，devicectl 启动 Safari 并传入候选 HTTPS URL 返回成功，随后 Capture Screenshot 返回 CoreDeviceError 1001（设备不支持该功能）。尚未取得屏幕渲染、操作或键盘证据。Android adb 不可用。07 报告的浏览器结果由桌面 Chrome 移动视口产生。\n\n| 当前真实 HTTPS 浏览器检查 | 结果 |\n|---|---|\n| 390×844、320×640、375×640、430×900 | {len(all_records)} 张当前运行页截图及真实 getBoundingClientRect、scrollWidth / clientWidth、Range 文本矩形、elementFromPoint 记录。人工视觉 REVIEW_REQUIRED |\n| 搜索结果/空搜索、愿望长短正文及滚至底部、真实区县光点 | 已运行，详见 evidence/run-public.json |\n| 320px 登录表单输入聚焦、错误横幅 | 已运行；历史错误回放使用隔离验证码，实际 SMS 请求 0 |\n| 短屏私有信箱、D04、个人地球 | 12-21 真实 A 会话在线验证共 {len(private_records)} 个私有场景；照片变体及 B 账号仍 BLOCKED |\n| 真机 iOS Safari / Android Chrome、软键盘、安全区和系统浏览器栏 | BLOCKED，未获得实际设备测试证据 |\n\n真机执行步骤：打开 {url}；分别检查 320/375/390/430 的实际屏幕宽度、浏览器地址栏变化、输入法弹出、纵横滚动、原浮层关闭与返回。随后用授权 A/B 测试账号跑信箱明信片、未保存确认、地球设置。新手机号验证码由设备持有人输入。不得以桌面视口模拟结果签收真机。\n''')
write('06_Registration_Test_Report.md',f'''# 手机号注册专项\n\n状态 **BLOCKED / 历史故障已定位、错误提示已修复**。\n\n2026-12-18 14:22:45、14:22:58（北京时间），真实 Supabase Auth 日志包含两次 `Unexpected status code returned from hook: 403`，并出现 `500 unexpected_failure`；受保护号码仅在日志中存在，报告不留明文。读取生产 `send-sms-cn` v12（ACTIVE）源码及本地对应 handler。签名、手机号/OTP 格式、发送开关检查通过后，唯一 403 分支是 SHA-256 白名单不匹配 `Recipient is outside the test scope`。`SMS_ALLOWED_PHONE_SHA256` 必须使用 `+86` 规范化号码计算小写 SHA-256；未获得当前密钥列表的可读取值，因此没有改写或覆盖。失败发生在调用短信服务之前，无法声称短信已进入阿里云。当前未改 Hook、发送开关、人机验证、频控及 Auth 配置。\n\n新增 auth-errors.mjs，区分内测名单、短信发送失败、验证码错误/过期、超时、真实网络问题、请求频控、人机验证、未知拒绝。十项错误映射代码测试通过；真实候选页面在 320px 下重放日志对应的 HTTP 500/403 响应，显示“该手机号尚未加入内测名单，请联系项目负责人。” 截图及实际几何在 `04_Production_Screen_Comparison/ISOLATED-auth-403-feedback.png` 和 `evidence/auth-feedback-isolated.json`，该回放的真实短信发送数为 0。\n\n必须完成的真实注册步骤：用户提供并授权新号码，仅追加该号码哈希保留原范围；确认原配置下实际发送一次，核对 Hook / 发送队列 / provider 接受事件，收到验证码后由用户在设备中输入，再核查新账户 phone_confirmed_at、真实 session、刷新、退出、本地凭证移除、再次真实登录及业务操作恢复。已有 A/B 测试身份只用于组件验收。本轮新号码、白名单修改授权和实际验证码收取尚未提供。\n\n已按 Cloudflare 官方尺寸规范，内置组件宽度不足 300px 时采用 compact（150×140），其他尺寸 flexible，验证码六格采用实际 Grid。真实 Cloudflare 控件在 320/390/430px 实际显示并测量边界，挑战未由测试员完成，实际 SMS 请求 0。三组隔离 OTP 回放通过，真实验证码登录未验证。详见 evidence/auth-widget-check.json。

[Cloudflare widget 尺寸](https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/widget-configurations/)

[Supabase SMS Hook 文档](https://supabase.com/docs/guides/auth/auth-hooks/send-sms-hook)\n''')
publicpass=sum(not x['rootOverflow'] for x in records);geometry=[x for x in records if 'district' in x['name']];searches=[x for x in records if 'public-search-' in x['name'] and 'empty' not in x['name']]
write('07_Full_Regression_Report.md',f'''# 本阶段回归报告\n\n- 现有不改动的本地后端回归 {sum(r['exit_code']==0 for r in reg)}/{len(reg)} PASS，日志与 JSON 附证。没有重新执行 209 SQL 矩阵或完整 15 组真实双账号业务测试，需阶段二和权限恢复后补齐。\n- 当前 HTTPS 公开路由 {len(records)} 组运行采集，根文档无横向溢出 {publicpass}/{len(records)}。所有视觉仍为 REVIEW_REQUIRED。数据来自真实现有 API，测试愿望标记 TASK052。实际元素边界和 Range 文字矩形记录在 evidence/run-public.json。\n- 区县实际验证：{', '.join(x['name']+'='+str(x['markerCount'])+'个/'+str(x['markerOverlap'])+'重叠' for x in geometry)}。\n- 搜索内部水平溢出：{sum(any(i['scrollWidth']>i['clientWidth'] for i in x['items'] if i['selector'] in ['.flow-location-row','.flow-search-list-scroll']) for x in searches)}/{len(searches)} 组存在。\n- 真实公开导航检查：{sum(x['result']=='PASS' for x in interactions)}/{len(interactions)} 通过，详见 evidence/public-interaction.json。失败保留。\n- A 账号真实私有导航 {sum(x['result']=='PASS' for x in private_interactions)}/{len(private_interactions)} 通过，长正文卡片、D04 编辑取消/丢弃、Earth 预览与退出不写服务器。\n- 真实文本行区域测量 {len(text_geometry)} 组，待人工视觉确认。可见文本区域交叠数 {sum(x['unexpected'] for x in text_geometry)}。详见 evidence/text-geometry.json。\n- 认证错误映射 10/10 单元测试通过，历史 403 响应隔离浏览器回放通过，真实短信新用户注册 BLOCKED。\n- 12-18 早期本地真实 A/B 数据截图 40 张仅作历史。12-21 已有签发器到期，B 会话真实私有 API 401，A 刷新会话成功并复跑 {len(private_records)} 张当前 HTTPS 私有路由截图。A 的实际 14 条历史回柬 photo_id 全为空，照片卡变体不能宣称通过。\n- 资源对应 {sum(r['match'] for r in res)}/{len(res)} 线上真实文件字节匹配。\n''')
write('08_Remaining_Issues.md','''# 剩余事项（阶段一）\n\n| 事项 | 状态 | 解决条件 |\n|---|---|---|\n| 八类代表组件最新全部真实运行证据 | BLOCKED | A 复用已授权有效会话完成信箱、D04、地球当前版实测；B 会话 401 且签发期限过期。需授权续开 B 或具备另一真实账号，验证有实际照片的明信片和双账号闭环 |\n| 公开主页/搜索/愿望浮层/登录/光点视觉 | REVIEW_REQUIRED | 逐项原稿与真实运行截图、局部对照待人工确认；真实地理布局与冻结示意图存在数据差别 |\n| 注册新手机号 | BLOCKED | 获得新手机号及精确哈希白名单追加授权；本人接收短信和输入 OTP，真实退出/重新登录与业务恢复 |\n| 真机 iOS Safari / Android Chrome | BLOCKED | 实体 iPhone Safari 已启动 URL，Capture Screenshot 不支持；需用户实际屏幕截图和操作反馈。Android 尚无设备接口；两端键盘和安全区需补测 |\n| 全部正式画板/异常状态和全真实双账号回归 | BLOCKED | 第一阶段代表组件通过人工确认后执行阶段二 |\n| 外部通知 PN01–05 | BLOCKED | 真实通知通道与实际接收、隐私验证；无当前通过证据 |\n\n所有尚未验证事项维持 REVIEW_REQUIRED、FAIL 或 BLOCKED。阶段二不得提前大规模复制或迁移。\n''')
write('09_Final_Acceptance_Report.md',f'''# Task 05.2 第一阶段验收记录（未签收）\n\n候选运行地址 [{url}]({url})，2026-12-21 最后复核时部署 live。\n\n- 代码 Commit SHA `{commit}`\n- Render deploy `{deploy}`\n- 仓库分支 `codex/mowink-task052`，部署分支 `codex/cloud-read-test`\n- 复用原有 Supabase Auth/API、数据库与权限。旧 `/h5/` 与 `/h5-preview/` 保留其原有文件，新增独立路径。\n\n本阶段已完成八类代表组件的工程布局整改和短信历史 403 错误提示修复，当前公开页面 {len(records)} 张、真实 A 私有页面 {len(private_records)} 张运行采集，19 项既有回归已执行。照片卡片真实照片变体、B 账号、真实注册及完整真机仍未完成有效验收。**总体 BLOCKED，代表组件视觉 REVIEW_REQUIRED。**\n\n正式的 118 张画板映射保留于 02 CSV；未完成迁移/测试的全部行明确标记 BLOCKED 或 REVIEW_REQUIRED。03 局部对照、04 当前 HTTPS 整屏对照，当前私有组件为实际 A 会话，明确标为 CURRENT_HTTPS_REAL_A_ACCOUNT；隔离 OTP 与错误回放单独标注。原稿、当前实际数据、不同设计示例与设备边界分别有记录，未把先前渲染夹具作为此次真实验收。\n\n第一阶段的八类代表组件已有实际公开页面或真实 A 私有页面证据。仍需有照片变体与真机证据，并由产品负责人确认，之后才开始全量迁移。当前不得切换正式版本。新注册需要用户新增测试号码及白名单授权。\n''')
# JSON evidence and redacted receipts only. Keep private credential folders outside the delivery.
(out/'evidence').mkdir(exist_ok=True)
for p in [e/'auth-error-test.txt',e/'review-wishes.json',e/'regression/node-regression.json',e/'regression/node-regression.txt']:
 if p.exists():shutil.copy2(p,out/'evidence'/p.name)
write('evidence/deployment.json',json.dumps({'commit':commit,'deploy':deploy,'url':url,'status':'live'},indent=2))
print('Report sections',len(source),'formal rows',len(records),'real public captures',len(reg),'existing regressions')
