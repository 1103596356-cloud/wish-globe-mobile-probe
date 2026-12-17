# Figma 画板与 H5 接口

文件 `ziR8DINtVe97gFdOPV93lv`。00–04 由正式节点只读核对。后续页面的最新规则覆盖 Core Loop 的重复状态。以下 API 均以 `/api/v1` 为前缀。

## 00 · MOWINK DESIGN SYSTEM

| Section | 实现与数据库入口 | 逐画板节点 |
| --- | --- | --- |
| [MOWINK Design System · Foundations](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv/?node-id=879-71) | 主题 token · /h5/tokens.css | Section / 01 / Typography 字体系统 (879:76)、Section / 02 / Color 色彩系统 (879:83)、Section / 03 / Spacing & Shape 间距与形状 (879:102)、Section / 04 / Effects 效果 (879:108)、Section / 05 / Icon 规范 (879:113)、Section / 06 / Governance 设计治理 (879:117)、Section / 07 / System Status & Scope 系统状态与范围 (879:124)、Section / 08 · Typography Scale (886:70)、Section / 09 / Layout & Grid 布局系统 (946:24)、Section / 10 / Component Architecture 组件架构 (946:27)、Section / 11 / Interaction & Accessibility 交互与可访问性 (946:30)、Section / 12 / Codex Handoff & Versioning Codex 交付 (946:33)、Section / 13 / Theme Architecture 主题体系 (946:36) |
| [MOWINK Components · Library](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv/?node-id=916-22) | 按钮、字段、纸面、光点和玻璃组件 · /h5/styles.css | Button / Change Photo (1096:10670) |
| [MOWINK Components · Personal Earth](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv/?node-id=1090-309) | 我的地球、展示设置与他人只读 · #p=earth / #p=other |  |
| [MOWINK Components · External Notifications](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv/?node-id=1100-315) | 系统通知样式参考 · 本轮无推送投递源 |  |

## 01 · CORE LOOP｜核心玩法闭环

| Section | 实现与数据库入口 | 逐画板节点 |
| --- | --- | --- |
| [01·EXPLORE & SEARCH｜地球探索与地点搜索](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv/?node-id=850-981) | #p=world / #p=search · GET /regions, /wishes | Main Content (S001 探索 / 全球) (850:135)、Main Content (S003 探索 / 省级) (850:214)、Main Content (S004 探索 / 城市级) (850:325)、Main Content (S002 探索 / 国家级) (850:260)、Main Content (S006 搜索 / 匹配结果) (850:372)、N02-01_附近愿望_首次未开启定位-引导开定位 (850:537)、N02-01_附近愿望_点击定位图标_选择城市引导 (850:593)、N02-02_附近愿望_有数据列表 (850:640)、N02-02_附近愿望_有数据列表 (850:773)、N04-01_城市选择_全部地点 (850:843) |
| [02·WISH DETAIL｜愿望详情](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv/?node-id=850-1296) | #p=wish · GET /wishes?id=…, /public-replies, /public-replies/:id/photo | N05-01_附近愿望_无回柬详情 1 (850:982)、N05-04_附近愿望_有1封回柬 (850:1052)、N05-04_附近愿望_有多封回柬 (850:1124)、Main Content 本人查看自己愿望 (850:1226) |
| [03·CREATE A WISH｜寄出愿望](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv/?node-id=850-2150) | #p=compose · POST /wishes, PATCH /me/wishes/:id | Main Content (S013 寄柬 / 默认编辑) (850:1297)、Main Content (S014 寄柬 / 回柬数量选项) (850:1382)、Main Content (S015 寄柬 / 开放期限选项) (850:1479)、Main Content (S014 寄柬 / 回柬数量选项/选项选中反馈) (850:1575)、Main Content (S015 寄柬 / 开放期限选项) (850:1673)、Main Content (S016 寄柬 / 愿望为空提示) (850:1771)、Main Content (S016 寄柬 / 地点为空提示) (850:2041)、Main Content (S017 寄柬 / 按钮按下及提交中) (850:1856)、Main Content (S018 寄柬 / 愿望寄出成功) (850:1939) |
| [04 · SEND A REPLY｜回应愿望](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv/?node-id=862-2618) | #p=reply · POST /photos/prepare, /photos/:id/upload, /replies, /replies/:id/publication | Main Content (S019 示例照片初始) (862:2151)、Main Content (S020 本地照片已选) (862:2256)、Main Content (S021 仅寄柬人可见)/未选择照片 (862:2333)、Main Content (S024 拍摄日期校验提示) (862:2401)、Main Content (S025 回柬提交中) (862:2470)、Main Content (S026 回柬寄出成功) (862:2539) |
| [05 · RECEIVED LETTERS｜我的记录与收到的回应](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv/?node-id=862-3477) | #p=mail / #p=letter · GET /mailbox, /h5/replies, /h5/reply/:id, /photos/:id | Main Content (S031 我收到的 / 有数据) (862:2619)、Main Content (S032 我收到的 / 空状态) (862:2691)、Main Content (S027 湖泊回柬详情) (862:2746)、Main Content (S027 湖泊回柬详情/下滑后) (862:2818)、Main Content (S028 京都回柬详情) (862:2881)、Main Content (S028 京都回柬详情/下滑后) (862:2952)、Main Content (S029 多照片及切换) (862:3014)、T01-01b_收到的回柬_可感谢按钮下滑状态 (862:3096)、T01-01b_收到的回柬_已感谢按钮下滑状态 (862:3192)、T02-01_我回过的_新感谢未读 (862:3288)、T02-01_我回过的_新感谢未读弹窗 (862:3369) |
| [06 · AUTHENTICATION｜手机号登录注册](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv/?node-id=862-3585) | #p=login · POST /auth/otp, /auth/verify, /auth/token; GET /auth/user | Main Content (S054 登录 / 默认邮箱输入) (862:3478)、Main Content (S055 登录 / 提交占位反馈) (862:3530) |

## 02 · MAILBOX & MANAGEMENT

| Section | 实现与数据库入口 | 逐画板节点 |
| --- | --- | --- |
| [01 · MAILBOX NAVIGATION](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv/?node-id=1009-715) | #p=mail · GET /mailbox?tab=sent, /h5/replies?tab=received|replied, /h5/summary | M01_我寄出的_有数据 (1008:32)、M02_我寄出的_空状态 (1008:116)、M04_我收到的_全部已读 (1008:171)、M03_我收到的_有未读回应 (1008:243)、M05_我收到的_空状态 (1008:395)、M07_我回应的_有未读感谢 (1008:463)、M06_我回应的_无未读感谢 (1009:556)、M08_我回应的_空状态 (1009:643) |
| [02 · WISH MANAGEMENT｜愿望管理](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv/?node-id=1053-772) | #p=manage · GET/PATCH/DELETE /me/wishes/:id, GET /h5/replies?wish=… | W01_本人愿望详情_无回柬 (1053:773)、W02_本人愿望详情_有1封回柬 (1053:874)、W03_本人愿望详情_有多封回柬 (1053:978)、W04_本人愿望详情_已暂停接收 (1053:1085)、W05_本人愿望详情_接收数量已满 (1053:1191)、W06_本人愿望详情_接收期限已到 (1053:1297)、W07_管理愿望_默认状态 (1053:1403)、W08_管理愿望_设置已修改 (1053:1508)、W09_回柬数量选择 (1053:1616)、W10_开放期限选择 (1053:1738)、W11_接收状态选择 (1053:1860)、W12_删除正式愿望_确认 (1074:3271)、W13_删除正式愿望_成功 (1074:3302) |
| [03 · DRAFTS｜草稿管理](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv/?node-id=1059-2008) | #p=drafts / #p=compose · GET /me/wishes, POST /wishes, PATCH/DELETE /me/wishes/:id | D01_草稿箱_有草稿 (1059:2009)、D02_草稿箱_空状态 (1059:2085)、D03_继续编辑_恢复草稿 (1059:2130)、D04_未保存修改_离开确认 (1059:2215)、D05_草稿保存成功_反馈 (1059:2269)、D06_删除草稿_确认 (1059:2282)、D07_删除草稿后_剩余1封 (1060:2312) |
| [04 · GRATITUDE｜感谢机制](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv/?node-id=1064-2377) | #p=thanks / #p=letter · POST /h5/reply/:id/thank, /h5/reply/:id/accept | G01_收到的回柬_可感谢 (1064:2378)、G02_感谢发送成功_已感谢 (1064:2476)、G03_感谢发送失败_可重试 (1064:2574)、G04_我回应的_收到新感谢 (1064:2674)、G06_收下感谢后_已读 (1064:2766)、G05_收到感谢弹窗 (1064:2857) |
| [05 · IN-APP NOTIFICATIONS｜站内提醒](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv/?node-id=1067-4638) | #p=world / #p=mail / #p=letter · GET /h5/summary, POST /h5/reply/:id/read | N01_首页_单封新回柬提醒 (1067:4639)、N02_首页_多封回柬合并提醒 (1067:4703)、N03_暂时关闭提醒_未读保留 (1067:4767)、N04_信箱_3封未读 (1067:4815)、N05_打开最新回柬_仍有未读 (1067:4897)、N06_阅读1封后_剩余2封未读 (1067:4979)、N07_全部回柬已读 (1067:5061)、N08_回柬与感谢同时未读 (1067:5140)、N09_信箱内_明信片预览提醒 (1067:5224)、N10_回柬已读_感谢仍未读 (1068:3209) |
| [06 · NAVIGATION｜跨模块跳转](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv/?node-id=1072-3271) | 共享路由、浏览器回退、登录续接、未保存保护 | NAV 01 · 地球探索与登录拦截 (1072:3272)、NAV 02 · 寄柬、回柬与成功返回 (1072:3295)、NAV 03 · 信箱与本人愿望管理 (1072:3318)、NAV 04 · 草稿与编辑状态恢复 (1072:3341)、NAV 05 · 新回柬、感谢与未读状态 (1072:3364)、NAV 06 · 统一返回规则与交付边界 (1072:3391) |

## 03 · MY EARTH｜我的地球

| Section | 实现与数据库入口 | 逐画板节点 |
| --- | --- | --- |
| [05 · NAVIGATION｜个人地球开发规范](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv/?node-id=1080-8666) | 个人地球的去重、点亮、分享和回退规则 | NAV 07 · 我的地球与公开展示 (1080:8667) |
| [04 · ENTRY｜入口状态](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv/?node-id=1084-859) | #p=mail / #p=success → #p=earth · GET /h5/earth | EB01_信箱空状态_查看我的地球入口 (1084:860)、EB02_我收到的有数据_查看我的地球入口 (1084:875)、EB03_我寄出的有数据_查看我的地球入口 (1084:902)、EB04_回柬成功_查看我的地球 (1091:1682)、EB05_我收到的_全部已读_个人地球入口 (1092:5032)、EB06_我收到的_空状态_个人地球入口 (1092:5057)、EB07_我回应的_空状态_个人地球入口 (1092:5072) |
| [01 · MY EARTH｜个人地球](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv/?node-id=1091-578) | #p=earth · GET /h5/earth, /h5/replies?tab=all&city=… | E01_我的地球_初始空状态 (1091:581)、E02_我的地球_有光点及互动统计 (1091:641)、E03_城市光点_单封回应 (1091:695)、E04_城市光点_多封回应 (1091:770)、E05_城市光点_展开回应详情 (1091:837)、E06_我的地球_数据加载中 (1091:908)、E07_我的地球_加载失败 (1091:955) |
| [02 · EARTH DISPLAY｜展示设置](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv/?node-id=1091-579) | #p=earth 展示设置 Sheet · GET /h5/earth, PATCH /h5/earth；预览仅使用本人已读入汇总 | V01_展示设置_关闭状态 (1091:1011)、V02_展示设置_勾选未保存 (1091:1078)、V03_展示设置_已开启 (1091:1147)、V04_展示设置_取消勾选未保存 (1091:1216)、V05_展示设置_保存成功 (1091:1283)、V06_展示设置_保存失败 (1091:1339)、V07_公开预览_拟开启展示 (1091:1410)、V08_公开预览_拟关闭展示 (1091:1455)、V09_展示设置_保存中 (1093:1490) |
| [03 · OTHER'S EARTH｜他人的地球](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv/?node-id=1091-580) | #p=other · GET /h5/public-earth/:publication_id | O01_他人的地球_匿名只读展示 (1091:1500)、O02_对方暂未开放地球 (1091:1549)、O04_他人的地球_加载失败 (1091:1641)、O03_返回原回柬详情 (1092:4964) |

## 04 · EXTERNAL NOTIFICATIONS｜系统通知

| Section | 实现与数据库入口 | 逐画板节点 |
| --- | --- | --- |
| [01 · EXTERNAL BANNER｜App外顶部通知](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv/?node-id=1100-407) | 站内降级 · GET /h5/summary；系统顶部通知待渠道配置 | PN01_App外顶部通知_单封可预览 (1100:408)、PN02_App外顶部通知_隐藏内容预览 (1100:448)、PN03_App外顶部通知_多封合并 (1100:486) |
| [02 · LOCK SCREEN｜锁屏通知](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv/?node-id=1100-526) | 站内降级 · POST /h5/reply/:id/read；系统锁屏待渠道配置 | PN04_锁屏未解锁_隐藏内容 (1100:527)、PN05_锁屏已解锁_允许内容预览 (1100:561) |
| [03 · NAVIGATION｜系统通知开发规范](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv/?node-id=1100-600) | 共用站内未读与独立已读链路 | NAV 08 · 系统通知与隐私 (1100:601) |
