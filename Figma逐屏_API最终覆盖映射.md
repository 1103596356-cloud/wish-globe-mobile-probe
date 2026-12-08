# 《某刻 MOWINK》Figma逐屏 API最终覆盖映射

## 任务04.6-R1修订（2026-12-08，等待独立验收）

本轮不宣称API最终冻结获批。新建仅draft/published；从未寄出draft不能withdrawn；published/withdrawn不能draft。删除只经DELETE，deleted不可恢复且重复删除幂等。paused/expired/full只由服务器计算。转换矩阵和本轮结果见《任务04.6-R1_状态转换矩阵与实测结果.md》。

withdrawn→published保持既有合法恢复行为：必须有原接收起算锚点，保留first/receive锚点，仍受暂停、期限、数量和现有授权限制；不新增“绕过到期/满额”的恢复权限。历史legacy_created_at仍是兼容依据，不把它声称为核验过的真实首发。若产品以后要永久禁止撤回恢复，需要另行确认，本轮未作该改变。

已有回柬的愿望，主人仍可修改非空正文和目录内模糊地区（保持既有权限）；回柬仍关联同一wish_id，列表/信箱/公开回柬按当前愿望正文和地区展示，聚合同步变更，原照片/日期/回柬文字和作者不改。没有新增历史正文/目标地区快照；不能向前端宣称历史目标不变。

HTTP：有效字段的PATCH先核验资源归属/已删除状态，再校验目标和执行锁内转换；deleted返回410 WISH_DELETED。owner_id等禁止字段仍立即400 INVALID_ARGUMENT，不送数据库写入。非法状态转换400 INVALID_STATUS_TRANSITION；新建withdrawn/deleted/派生状态均拒绝。

测试页保存/管理期间互斥，载入和列表带身份/请求版本；超时结果不确定时保留原请求键，禁止开始新愿望直到核对重试；登出和换号立即清理，迟到响应不能覆盖当前身份或编辑对象。


任务：04.6；整理日期：2026-12-08。本文件是**本轮产品规则与API的逐屏映射**，不是正式视觉接线、设计逐屏像素验收或最新母版100%覆盖证明。实现与运行验收以《任务04.6_最终验收报告.md》和《正式前端API接口文档_V1.0.md》为准；下面列出的接口契约需与其保持一致，不能拿映射表代替真实运行证据。

## 设计基线及不可确认的范围

- 已知文件：[Figma设计文件](https://www.figma.com/design/ziR8DINtVe97gFdOPV93lv)。本轮只读session为`930e8a79-bf46-4986-8302-dac2fc486a99`。首次`get_metadata`立即返回Starter计划MCP调用限额；未升级、未反复调用、未修改Figma。**无法实测确认本轮节点是否又有变化**，也没有version/lastModified或全账号最新审批文件列表。
- 节点来源明确降级：下面55项节点沿用任务04.5 P0轮在2026-12-07实际读取的当前已知文件内容；当时读取0:1 Design System、8:2 Screens、8:3 Interaction References（空）。它们是“前轮实读节点，04.6未复核”，不是本轮重新读取成功。
- 前轮文件内已有20个早期正式Frame和重编的780/783/788/790等节点并存，旧S029 `44:2`失效后关联`788:2976`；S031有编号重复/误标，S023是语义变体关联。不得据编号、节点数字大小或导入回执自动选择定稿。
- 本轮用户T01–T09已冻结的产品规则优先用于后端：500码点、真实数量、不可恢复的用户可见软删除、未读人数、确定性摘要、首次发布时间起算、无服务端回柬草稿、明确公开授权、统一发现状态。冲突Frame保留并标注，不改视觉来“消除”差异。
- 55项仅是历史业务状态索引。品牌正式为《某刻 MOWINK》；旧品牌/旧文案需在正式前端阶段按批准母版处理，不据本表声称已覆盖此后全部新增设计。最新审批母版及新增状态清单属于待设计证据确认项，不以静态数量或假接口补齐。
- 以下API均以`/api/v1`为前缀；公开接口不返回作者内部UUID、手机号、邮箱或幂等标识。正常列表空值为`data:[]`，total_count为服务器过滤后总量，不能把当前页条数当总量。

## 每屏映射

“节点”均为**前轮实读，04.6限额未复核**。MVP=本轮后端范围；前端=显示/动效或设备能力；排除=本轮不开发。下表的正常/空/错误/重试是接入契约要求，是否已逐项运行通过应查看最终验收报告，不把合成响应或历史截图当新实测。

| 状态/界面 | 节点（证据见上） | 用户操作及API | 请求参数 | 响应字段/身份 | 正常状态 | 空状态 | 错误状态 | 加载与重试 | 范围/规则结果 |
|---|---|---|---|---|---|---|---|---|---|

| S001 探索 / 全球 | 36:138 / 14:2 | 缩放/进入地区；GET /regions、GET /wishes | level=global，parent/region；limit/cursor或after | region_code/parent_code/path/stable_id/wish_count；Wish.discovery_state/can_receive_replies；游客可读 | 仅open愿望计入光点与列表 | 地区wish_count=0；愿望[] | 400地区/游标无效；5xx | 请求中保留上次可用画面；GET有限退避，换区域清旧cursor | MVP数据；地球几何/动效前端；只保证既有26叶目录 |
| S002 探索 / 国家 | 36:8 / 12:2 | 缩放/进入地区；GET /regions、GET /wishes | level=country，parent/region；limit/cursor或after | region_code/parent_code/path/stable_id/wish_count；Wish.discovery_state/can_receive_replies；游客可读 | 仅open愿望计入光点与列表 | 地区wish_count=0；愿望[] | 400地区/游标无效；5xx | 请求中保留上次可用画面；GET有限退避，换区域清旧cursor | MVP数据；地球几何/动效前端；只保证既有26叶目录 |
| S003 探索 / 省级 | 36:73 / 13:2 | 缩放/进入地区；GET /regions、GET /wishes | level=province，parent/region；limit/cursor或after | region_code/parent_code/path/stable_id/wish_count；Wish.discovery_state/can_receive_replies；游客可读 | 仅open愿望计入光点与列表 | 地区wish_count=0；愿望[] | 400地区/游标无效；5xx | 请求中保留上次可用画面；GET有限退避，换区域清旧cursor | MVP数据；地球几何/动效前端；只保证既有26叶目录 |
| S004 探索 / 城市 | 36:367 / 18:2 | 缩放/进入地区；GET /regions、GET /wishes | level=city，parent/region；limit/cursor或after | region_code/parent_code/path/stable_id/wish_count；Wish.discovery_state/can_receive_replies；游客可读 | 仅open愿望计入光点与列表 | 地区wish_count=0；愿望[] | 400地区/游标无效；5xx | 请求中保留上次可用画面；GET有限退避，换区域清旧cursor | MVP数据；地球几何/动效前端；只保证既有26叶目录 |
| S005 探索 / 区县 | 36:198 / 15:2 | 缩放/进入地区；GET /regions、GET /wishes | level=district，parent/region；limit/cursor或after | region_code/parent_code/path/stable_id/wish_count；Wish.discovery_state/can_receive_replies；游客可读 | 仅open愿望计入光点与列表 | 地区wish_count=0；愿望[] | 400地区/游标无效；5xx | 请求中保留上次可用画面；GET有限退避，换区域清旧cursor | MVP数据；地球几何/动效前端；只保证既有26叶目录 |
| S006 搜索 / 匹配结果 | 36:263 / 17:2 | 搜索/切地区；GET /regions、GET /wishes | q、parent/level、after；region、limit/cursor | 地区名称/编码/数量及分页；游客 | 按当前服务器可发现资格匹配 | []及真实0，不生成虚构地点 | 400查询/游标；5xx | 防抖、过期响应不覆盖新查询；GET有限退避 | MVP；全球目录扩展另行，不自动支持任意地址 |
| S007 搜索 / 全部地点 | 788:3276 | 搜索/切地区；GET /regions、GET /wishes | q、parent/level、after；region、limit/cursor | 地区名称/编码/数量及分页；游客 | 按当前服务器可发现资格匹配 | []及真实0，不生成虚构地点 | 400查询/游标；5xx | 防抖、过期响应不覆盖新查询；GET有限退避 | MVP；全球目录扩展另行，不自动支持任意地址 |
| S008 搜索 / 无结果 | 36:432 / 779:358 | 搜索/切地区；GET /regions、GET /wishes | q、parent/level、after；region、limit/cursor | 地区名称/编码/数量及分页；游客 | 按当前服务器可发现资格匹配 | []及真实0，不生成虚构地点 | 400查询/游标；5xx | 防抖、过期响应不覆盖新查询；GET有限退避 | MVP；全球目录扩展另行，不自动支持任意地址 |
| S009 搜索 / 定位提示 | 36:536 / 780:675 | 定位提示/权限；地区目录查询，无精准坐标上传API | 设备端映射后的模糊region_code | 目录字段；游客 | 获准时仅使用模糊区域 | 拒绝定位仍可手动搜索 | 设备拒绝/不可用；接口400/5xx | 不得循环请求定位；显示手动入口 | 设备端+MVP目录；不保存精确GPS，不新增全球地理编码 |
| S010 Bottom Sheet / 湖泊愿望 / 有回柬 | 36:642 / 780:827 | 愿望详情/公开回柬/去回应；GET /wishes、GET /public-replies | id或wish；region；limit/cursor | Wish.public_reply_count、discovery_state、can_receive_replies；public-replies.meta.total_count；游客 | 只展示开放愿望与合格明确授权回柬 | public_reply_count=0；回柬[]、total_count=0 | 旧链接不可发现则无记录；400/5xx；不以私密总数补公开计数 | 详情与列表有独立加载态；GET有限退避，禁止无限加载 | MVP；G2服务器真实公开总数，标题见T05 |
| S011 Bottom Sheet / 京都愿望 / 有回柬 | 36:734 / 780:1002 | 愿望详情/公开回柬/去回应；GET /wishes、GET /public-replies | id或wish；region；limit/cursor | Wish.public_reply_count、discovery_state、can_receive_replies；public-replies.meta.total_count；游客 | 只展示开放愿望与合格明确授权回柬 | public_reply_count=0；回柬[]、total_count=0 | 旧链接不可发现则无记录；400/5xx；不以私密总数补公开计数 | 详情与列表有独立加载态；GET有限退避，禁止无限加载 | MVP；G2服务器真实公开总数，标题见T05 |
| S012 Bottom Sheet / 青岛愿望 / 等待回柬 | 36:826 | 愿望详情/公开回柬/去回应；GET /wishes、GET /public-replies | id或wish；region；limit/cursor | Wish.public_reply_count、discovery_state、can_receive_replies；public-replies.meta.total_count；游客 | 只展示开放愿望与合格明确授权回柬 | public_reply_count=0；回柬[]、total_count=0 | 旧链接不可发现则无记录；400/5xx；不以私密总数补公开计数 | 详情与列表有独立加载态；GET有限退避，禁止无限加载 | MVP；G2服务器真实公开总数，标题见T05 |
| S013 寄柬 / 默认编辑 | 36:918 / 24:2 | 填写/保存愿望草稿/正式发布；POST /wishes；GET/PATCH /me/wishes/:id | text/region_code/status/request_id；reply_limit=null/5/20；receive_days=null/30/90 | 真实Wish.id；首次/兼容接收锚点及expires_at；本人登录 | 首尾trim后1–500码点可发布；draft可空；不静默截断 | 草稿空正文可保存；暂无本人记录为[] | 未登录401；超500/空白正式发布400；重复不同载荷409；5xx | 提交禁连点；不明网络结果保留原request_id；已成功后管理用PATCH | MVP；G1/T01、G6/T06；草稿不新建接收计时；R1：新建仅draft/published，提交中互斥；超时原键重试；寄出后不能退草稿 |
| S014 寄柬 / 回柬数量选项 | 36:1003 / 26:2 / 780:1090 | 选择回柬数量；POST/PATCH愿望 | text/region_code/status/request_id；reply_limit=null/5/20；receive_days=null/30/90 | 真实Wish.id；首次/兼容接收锚点及expires_at；本人登录 | 首尾trim后1–500码点可发布；draft可空；不静默截断 | 草稿空正文可保存；暂无本人记录为[] | 未登录401；超500/空白正式发布400；重复不同载荷409；5xx | 提交禁连点；不明网络结果保留原request_id；已成功后管理用PATCH | MVP；G1/T01、G6/T06；草稿不新建接收计时；R1：新建仅draft/published，提交中互斥；超时原键重试；寄出后不能退草稿 |
| S015 寄柬 / 开放期限选项 | 36:1104 / 781:1580 / 781:1676 | 选择接收期限；POST/PATCH愿望 | text/region_code/status/request_id；reply_limit=null/5/20；receive_days=null/30/90 | 真实Wish.id；首次/兼容接收锚点及expires_at；本人登录 | 首尾trim后1–500码点可发布；draft可空；不静默截断 | 草稿空正文可保存；暂无本人记录为[] | 未登录401；超500/空白正式发布400；重复不同载荷409；5xx | 提交禁连点；不明网络结果保留原request_id；已成功后管理用PATCH | MVP；G1/T01、G6/T06；草稿不新建接收计时；R1：新建仅draft/published，提交中互斥；超时原键重试；寄出后不能退草稿 |
| S016 寄柬 / 愿望为空提示 | 36:1205 / 781:1857 | 空正文发布校验；POST /wishes | text/region_code/status/request_id；reply_limit=null/5/20；receive_days=null/30/90 | 真实Wish.id；首次/兼容接收锚点及expires_at；本人登录 | 首尾trim后1–500码点可发布；draft可空；不静默截断 | 草稿空正文可保存；暂无本人记录为[] | 未登录401；超500/空白正式发布400；重复不同载荷409；5xx | 提交禁连点；不明网络结果保留原request_id；已成功后管理用PATCH | MVP；G1/T01、G6/T06；草稿不新建接收计时；R1：新建仅draft/published，提交中互斥；超时原键重试；寄出后不能退草稿 |
| S017 寄柬 / 按钮按下及提交中 | 36:1292 / 781:1944 | 提交、重试及防重复；POST /wishes | text/region_code/status/request_id；reply_limit=null/5/20；receive_days=null/30/90 | 真实Wish.id；首次/兼容接收锚点及expires_at；本人登录 | 首尾trim后1–500码点可发布；draft可空；不静默截断 | 草稿空正文可保存；暂无本人记录为[] | 未登录401；超500/空白正式发布400；重复不同载荷409；5xx | 提交禁连点；不明网络结果保留原request_id；已成功后管理用PATCH | MVP；G1/T01、G6/T06；草稿不新建接收计时；R1：新建仅draft/published，提交中互斥；超时原键重试；寄出后不能退草稿 |
| S018 寄柬 / 愿望寄出成功 | 36:1377 / 30:2 | 服务端确认成功后返回；POST /wishes、GET /mailbox?tab=sent | text/region_code/status/request_id；reply_limit=null/5/20；receive_days=null/30/90 | 真实Wish.id；首次/兼容接收锚点及expires_at；本人登录 | 首尾trim后1–500码点可发布；draft可空；不静默截断 | 草稿空正文可保存；暂无本人记录为[] | 未登录401；超500/空白正式发布400；重复不同载荷409；5xx | 提交禁连点；不明网络结果保留原request_id；已成功后管理用PATCH | MVP；G1/T01、G6/T06；草稿不新建接收计时；R1：新建仅draft/published，提交中互斥；超时原键重试；寄出后不能退草稿 |
| S019 示例照片初始 | 36:1479 / 31:2 | 选照片/日期/正文；prepare→upload→POST /replies；显式publication | wish_id/photo_id/taken_on/text/visibility/request_id；公开另rights_confirmed及people_policy | processed/photo_id/Reply.id；回柬者登录；无独立title | 默认private；可信v2/接收状态/7天频率/非自回柬均通过后保存 | 正文可空仍有照片；pending不是回柬草稿 | 无父/无图/日期非法/照片未可信处理；401/403/409/413/415/422/429 | prepare/upload/submit各有进度；同提交标识恢复；失败文件可清理；不自动重发短信 | MVP；G7首版无服务端完整回柬草稿；G8明确授权，不默认勾选 |
| S020 本地照片已选 | 36:1542 / 32:2 | 选照片/日期/正文；prepare→upload→POST /replies；显式publication | wish_id/photo_id/taken_on/text/visibility/request_id；公开另rights_confirmed及people_policy | processed/photo_id/Reply.id；回柬者登录；无独立title | 默认private；可信v2/接收状态/7天频率/非自回柬均通过后保存 | 正文可空仍有照片；pending不是回柬草稿 | 无父/无图/日期非法/照片未可信处理；401/403/409/413/415/422/429 | prepare/upload/submit各有进度；同提交标识恢复；失败文件可清理；不自动重发短信 | MVP；G7首版无服务端完整回柬草稿；G8明确授权，不默认勾选 |
| S021 仅寄柬人可见 | 36:1605 / 783:2187 | 选照片/日期/正文；prepare→upload→POST /replies；显式publication | wish_id/photo_id/taken_on/text/visibility/request_id；公开另rights_confirmed及people_policy | processed/photo_id/Reply.id；回柬者登录；无独立title | 默认private；可信v2/接收状态/7天频率/非自回柬均通过后保存 | 正文可空仍有照片；pending不是回柬草稿 | 无父/无图/日期非法/照片未可信处理；401/403/409/413/415/422/429 | prepare/upload/submit各有进度；同提交标识恢复；失败文件可清理；不自动重发短信 | MVP；G7首版无服务端完整回柬草稿；G8明确授权，不默认勾选 |
| S022 未选择愿望提示 | 55:106 | 选择原愿望前阻止prepare/submit | wish_id/photo_id/taken_on/text/visibility/request_id；公开另rights_confirmed及people_policy | processed/photo_id/Reply.id；回柬者登录；无独立title | 默认private；可信v2/接收状态/7天频率/非自回柬均通过后保存 | 正文可空仍有照片；pending不是回柬草稿 | 无父/无图/日期非法/照片未可信处理；401/403/409/413/415/422/429 | prepare/upload/submit各有进度；同提交标识恢复；失败文件可清理；不自动重发短信 | MVP；G7首版无服务端完整回柬草稿；G8明确授权，不默认勾选 |
| S023 未选择照片提示 | 786:2319（语义变体；原38:2已失效） | 选择照片并等待可信处理后submit | wish_id/photo_id/taken_on/text/visibility/request_id；公开另rights_confirmed及people_policy | processed/photo_id/Reply.id；回柬者登录；无独立title | 默认private；可信v2/接收状态/7天频率/非自回柬均通过后保存 | 正文可空仍有照片；pending不是回柬草稿 | 无父/无图/日期非法/照片未可信处理；401/403/409/413/415/422/429 | prepare/upload/submit各有进度；同提交标识恢复；失败文件可清理；不自动重发短信 | MVP；G7首版无服务端完整回柬草稿；G8明确授权，不默认勾选 |
| S024 拍摄日期校验提示 | 788:2389 | 填写实际拍摄日期；POST /replies | wish_id/photo_id/taken_on/text/visibility/request_id；公开另rights_confirmed及people_policy | processed/photo_id/Reply.id；回柬者登录；无独立title | 默认private；可信v2/接收状态/7天频率/非自回柬均通过后保存 | 正文可空仍有照片；pending不是回柬草稿 | 无父/无图/日期非法/照片未可信处理；401/403/409/413/415/422/429 | prepare/upload/submit各有进度；同提交标识恢复；失败文件可清理；不自动重发短信 | MVP；G7首版无服务端完整回柬草稿；G8明确授权，不默认勾选 |
| S025 回柬提交中 | 788:2520 | 上传、异常恢复及清理；GET /photos/pending、DELETE /photos/:id | wish_id/photo_id/taken_on/text/visibility/request_id；公开另rights_confirmed及people_policy | processed/photo_id/Reply.id；回柬者登录；无独立title | 默认private；可信v2/接收状态/7天频率/非自回柬均通过后保存 | 正文可空仍有照片；pending不是回柬草稿 | 无父/无图/日期非法/照片未可信处理；401/403/409/413/415/422/429 | prepare/upload/submit各有进度；同提交标识恢复；失败文件可清理；不自动重发短信 | MVP；G7首版无服务端完整回柬草稿；G8明确授权，不默认勾选 |
| S026 回柬寄出成功 | 41:2 | 收到真实回柬ID后显示成功；POST /replies | wish_id/photo_id/taken_on/text/visibility/request_id；公开另rights_confirmed及people_policy | processed/photo_id/Reply.id；回柬者登录；无独立title | 默认private；可信v2/接收状态/7天频率/非自回柬均通过后保存 | 正文可空仍有照片；pending不是回柬草稿 | 无父/无图/日期非法/照片未可信处理；401/403/409/413/415/422/429 | prepare/upload/submit各有进度；同提交标识恢复；失败文件可清理；不自动重发短信 | MVP；G7首版无服务端完整回柬草稿；G8明确授权，不默认勾选 |
| S027 湖泊回柬详情 | 42:2 / 788:2726 | 打开、切换不同回柬/更多信息；GET /public-replies及/public-replies/:id/photo；私人GET /replies/:id | wish、region、limit/cursor；publication_id或private reply_id | text、display_title/display_excerpt、taken_on、photo_url、meta.total_count；公开游客/私人双方 | 一封一照片；固定匿名作者；更多=不同回柬 | 无公开授权则[]/0；正文空用照片回柬标签 | 撤销/不可发现父/旧处理版本404；私人无权401/403/404 | 照片独立加载/失败提示；GET有限退避；切换时撤销旧objectURL | MVP；G2/G5/T05；不是多图数组；仅预览不标已读 |
| S028 京都回柬详情 | 43:2 / 788:2905 | 打开、切换不同回柬/更多信息；GET /public-replies及/public-replies/:id/photo；私人GET /replies/:id | wish、region、limit/cursor；publication_id或private reply_id | text、display_title/display_excerpt、taken_on、photo_url、meta.total_count；公开游客/私人双方 | 一封一照片；固定匿名作者；更多=不同回柬 | 无公开授权则[]/0；正文空用照片回柬标签 | 撤销/不可发现父/旧处理版本404；私人无权401/403/404 | 照片独立加载/失败提示；GET有限退避；切换时撤销旧objectURL | MVP；G2/G5/T05；不是多图数组；仅预览不标已读 |
| S029 多照片及切换 | 788:2976 | 打开、切换不同回柬/更多信息；GET /public-replies及/public-replies/:id/photo；私人GET /replies/:id | wish、region、limit/cursor；publication_id或private reply_id | text、display_title/display_excerpt、taken_on、photo_url、meta.total_count；公开游客/私人双方 | 一封一照片；固定匿名作者；更多=不同回柬 | 无公开授权则[]/0；正文空用照片回柬标签 | 撤销/不可发现父/旧处理版本404；私人无权401/403/404 | 照片独立加载/失败提示；GET有限退避；切换时撤销旧objectURL | MVP；G2/G5/T05；不是多图数组；仅预览不标已读 |
| S030 回柬更多信息弹窗 | 45:2 | 打开、切换不同回柬/更多信息；GET /public-replies及/public-replies/:id/photo；私人GET /replies/:id | wish、region、limit/cursor；publication_id或private reply_id | text、display_title/display_excerpt、taken_on、photo_url、meta.total_count；公开游客/私人双方 | 一封一照片；固定匿名作者；更多=不同回柬 | 无公开授权则[]/0；正文空用照片回柬标签 | 撤销/不可发现父/旧处理版本404；私人无权401/403/404 | 照片独立加载/失败提示；GET有限退避；切换时撤销旧objectURL | MVP；G2/G5/T05；不是多图数组；仅预览不标已读 |
| S031 我寄出的 / 有数据 | 47:2（另788:3395误标S031却显示收到） | 刷新/分页sent；GET /mailbox、GET /mailbox/summary | tab=sent；limit/cursor | meta.total_count/has_more/next_cursor；summary各tab准确数量；本人登录 | 时间倒序混排；legacy隐藏；删除规则过滤；replied可保留本人删父回柬 | []、total_count=0及各tab真实0 | 401会话失效；400游标/筛选无效；5xx | 换tab清cursor与上一身份私人内容；GET有限退避，不无限读全量 | MVP；G2/T02；replied不展示收件人已读回执 |
| S032 我寄出的 / 空状态 | 48:2 / 789:3566 | 刷新/分页sent；GET /mailbox、GET /mailbox/summary | tab=sent；limit/cursor | meta.total_count/has_more/next_cursor；summary各tab准确数量；本人登录 | 时间倒序混排；legacy隐藏；删除规则过滤；replied可保留本人删父回柬 | []、total_count=0及各tab真实0 | 401会话失效；400游标/筛选无效；5xx | 换tab清cursor与上一身份私人内容；GET有限退避，不无限读全量 | MVP；G2/T02；replied不展示收件人已读回执 |
| S033 我收到的 / 有数据 | 53:106 | 刷新/分页received；GET /mailbox、GET /mailbox/summary | tab=received；limit/cursor；wish或unread_only=true/false可筛 | meta.total_count/has_more/next_cursor；summary各tab准确数量；本人登录 | 时间倒序混排；legacy隐藏；删除规则过滤；replied可保留本人删父回柬 | []、total_count=0及各tab真实0 | 401会话失效；400游标/筛选无效；5xx | 换tab清cursor与上一身份私人内容；GET有限退避，不无限读全量 | MVP；G2/T02；replied不展示收件人已读回执 |
| S034 我收到的 / 空状态 | 54:106 | 刷新/分页received；GET /mailbox、GET /mailbox/summary | tab=received；limit/cursor；wish或unread_only=true/false可筛 | meta.total_count/has_more/next_cursor；summary各tab准确数量；本人登录 | 时间倒序混排；legacy隐藏；删除规则过滤；replied可保留本人删父回柬 | []、total_count=0及各tab真实0 | 401会话失效；400游标/筛选无效；5xx | 换tab清cursor与上一身份私人内容；GET有限退避，不无限读全量 | MVP；G2/T02；replied不展示收件人已读回执 |
| S035 我回过的 / 有数据 | 56:106 | 刷新/分页replied；GET /mailbox、GET /mailbox/summary | tab=replied；limit/cursor | meta.total_count/has_more/next_cursor；summary各tab准确数量；本人登录 | 时间倒序混排；legacy隐藏；删除规则过滤；replied可保留本人删父回柬 | []、total_count=0及各tab真实0 | 401会话失效；400游标/筛选无效；5xx | 换tab清cursor与上一身份私人内容；GET有限退避，不无限读全量 | MVP；G2/T02；replied不展示收件人已读回执 |
| S036 我回过的 / 空状态 | 57:106 | 刷新/分页replied；GET /mailbox、GET /mailbox/summary | tab=replied；limit/cursor | meta.total_count/has_more/next_cursor；summary各tab准确数量；本人登录 | 时间倒序混排；legacy隐藏；删除规则过滤；replied可保留本人删父回柬 | []、total_count=0及各tab真实0 | 401会话失效；400游标/筛选无效；5xx | 换tab清cursor与上一身份私人内容；GET有限退避，不无限读全量 | MVP；G2/T02；replied不展示收件人已读回执 |
| S037 本人愿望详情 / 无回柬 | 58:106 | 查看本人愿望与收到回柬；GET /me/wishes/:id、/mailbox?tab=received、/photos/:id | wish ID；received的wish/limit/cursor | Wish状态/时间/设置；text、日期、照片、total_count；愿望主人 | 未删除历史可查看；加载成功正式打开后POST read | 关联回柬[]/0；空正文不报错 | 删除后A详情/照片不可见；401/403/404/5xx | 详情和照片都加载成功才标读；读操作幂等；返回重拉summary | MVP；A删除后收到内容隐藏；B通过replied只保留自己的内容；R1：来源状态矩阵、已删除410；draft无撤回，published无存草稿；撤回恢复仍受原期限/数量限制 |
| S038 本人愿望详情 / 有照片 | 59:106 | 查看本人愿望与收到回柬；GET /me/wishes/:id、/mailbox?tab=received、/photos/:id | wish ID；received的wish/limit/cursor | Wish状态/时间/设置；text、日期、照片、total_count；愿望主人 | 未删除历史可查看；加载成功正式打开后POST read | 关联回柬[]/0；空正文不报错 | 删除后A详情/照片不可见；401/403/404/5xx | 详情和照片都加载成功才标读；读操作幂等；返回重拉summary | MVP；A删除后收到内容隐藏；B通过replied只保留自己的内容；R1：来源状态矩阵、已删除410；draft无撤回，published无存草稿；撤回恢复仍受原期限/数量限制 |
| S039 默认管理 | 261:106 | 管理、暂停/恢复、数量/接收期；GET/PATCH /me/wishes/:id | accepting_replies；reply_limit；receive_days；仅发送变更字段 | discovery_state/can_receive_replies、first_published_at/receive_started_at/publication_time_basis/expires_at；主人 | paused/expired/full/withdrawn独立；恢复不重置计时或绕过限制 | 暂无本人愿望为[]；永久期限expires_at=null | 无权403/404；已删除不能PATCH恢复；参数400；5xx | 保存中禁重复；失败保留输入；重试PATCH不重置首次时间 | MVP；T06/T09；接收期限不是物理保留期限；R1：来源状态矩阵、已删除410；draft无撤回，published无存草稿；撤回恢复仍受原期限/数量限制 |
| S040 暂停接收选项及状态 | 262:106 | 管理、暂停/恢复、数量/接收期；GET/PATCH /me/wishes/:id | accepting_replies；reply_limit；receive_days；仅发送变更字段 | discovery_state/can_receive_replies、first_published_at/receive_started_at/publication_time_basis/expires_at；主人 | paused/expired/full/withdrawn独立；恢复不重置计时或绕过限制 | 暂无本人愿望为[]；永久期限expires_at=null | 无权403/404；已删除不能PATCH恢复；参数400；5xx | 保存中禁重复；失败保留输入；重试PATCH不重置首次时间 | MVP；T06/T09；接收期限不是物理保留期限；R1：来源状态矩阵、已删除410；draft无撤回，published无存草稿；撤回恢复仍受原期限/数量限制 |
| S041 数量限制选项 | 260:106 | 管理、暂停/恢复、数量/接收期；GET/PATCH /me/wishes/:id | accepting_replies；reply_limit；receive_days；仅发送变更字段 | discovery_state/can_receive_replies、first_published_at/receive_started_at/publication_time_basis/expires_at；主人 | paused/expired/full/withdrawn独立；恢复不重置计时或绕过限制 | 暂无本人愿望为[]；永久期限expires_at=null | 无权403/404；已删除不能PATCH恢复；参数400；5xx | 保存中禁重复；失败保留输入；重试PATCH不重置首次时间 | MVP；T06/T09；接收期限不是物理保留期限；R1：来源状态矩阵、已删除410；draft无撤回，published无存草稿；撤回恢复仍受原期限/数量限制 |
| S042 开放期限选项 | 263:106 | 管理、暂停/恢复、数量/接收期；GET/PATCH /me/wishes/:id | accepting_replies；reply_limit；receive_days；仅发送变更字段 | discovery_state/can_receive_replies、first_published_at/receive_started_at/publication_time_basis/expires_at；主人 | paused/expired/full/withdrawn独立；恢复不重置计时或绕过限制 | 暂无本人愿望为[]；永久期限expires_at=null | 无权403/404；已删除不能PATCH恢复；参数400；5xx | 保存中禁重复；失败保留输入；重试PATCH不重置首次时间 | MVP；T06/T09；接收期限不是物理保留期限；R1：来源状态矩阵、已删除410；draft无撤回，published无存草稿；撤回恢复仍受原期限/数量限制 |
| S043 删除确认 / 无关联回柬 | 264:106 | 确认用户可见软删除；DELETE /me/wishes/:id | 本人wish ID，无恢复参数 | {id,status:deleted,deleted_at}；主人；重复DELETE同一结果 | A正常管理/信箱隐藏；公共资格失效；B保留自己回柬/照片 | 已删除再次DELETE仍幂等；列表排除 | 非主人403/404；旧RPC/PATCH/历史键不能恢复；5xx | 确认后等待服务器回执；网络不确定可重试DELETE；不提前假成功 | MVP；G3/T03；不物理级联删B原始数据，withdrawn不转换deleted；R1：来源状态矩阵、已删除410；draft无撤回，published无存草稿；撤回恢复仍受原期限/数量限制 |
| S044 删除确认 / 有关联回柬 | 265:106 | 确认用户可见软删除；DELETE /me/wishes/:id | 本人wish ID，无恢复参数 | {id,status:deleted,deleted_at}；主人；重复DELETE同一结果 | A正常管理/信箱隐藏；公共资格失效；B保留自己回柬/照片 | 已删除再次DELETE仍幂等；列表排除 | 非主人403/404；旧RPC/PATCH/历史键不能恢复；5xx | 确认后等待服务器回执；网络不确定可重试DELETE；不提前假成功 | MVP；G3/T03；不物理级联删B原始数据，withdrawn不转换deleted；R1：来源状态矩阵、已删除410；draft无撤回，published无存草稿；撤回恢复仍受原期限/数量限制 |
| S045 删除确认 / 视觉样例 | 266:106 | 确认用户可见软删除；DELETE /me/wishes/:id | 本人wish ID，无恢复参数 | {id,status:deleted,deleted_at}；主人；重复DELETE同一结果 | A正常管理/信箱隐藏；公共资格失效；B保留自己回柬/照片 | 已删除再次DELETE仍幂等；列表排除 | 非主人403/404；旧RPC/PATCH/历史键不能恢复；5xx | 确认后等待服务器回执；网络不确定可重试DELETE；不提前假成功 | MVP；G3/T03；不物理级联删B原始数据，withdrawn不转换deleted；R1：来源状态矩阵、已删除410；draft无撤回，published无存草稿；撤回恢复仍受原期限/数量限制 |
| S046 单封新回柬提醒 | 267:106 | 读取站内提醒/直达最新未读；GET /mailbox/summary、/mailbox?tab=received | received可unread_only=true；limit/cursor；latest ID读详情 | unread_reply_count、unread_sender_count、latest_unread_reply_id；unread_count兼容等于封数；本人 | 封数和去重人数分开；deleted父不提醒；无author_id | 0/0/null；未读列表[]且total_count=0 | 401；400错误筛选；旧资源无权404；5xx | 不扫描所有分页凑总数；GET有限退避；打开成功才POST read | MVP站内；G4/T04；不加站外推送或跨设备关闭状态 |
| S047 多人回柬合并提醒 | 269:106 | 读取站内提醒/直达最新未读；GET /mailbox/summary、/mailbox?tab=received | received可unread_only=true；limit/cursor；latest ID读详情 | unread_reply_count、unread_sender_count、latest_unread_reply_id；unread_count兼容等于封数；本人 | 封数和去重人数分开；deleted父不提醒；无author_id | 0/0/null；未读列表[]且total_count=0 | 401；400错误筛选；旧资源无权404；5xx | 不扫描所有分页凑总数；GET有限退避；打开成功才POST read | MVP站内；G4/T04；不加站外推送或跨设备关闭状态 |
| S048 多封回柬合并提醒 | 272:106 | 读取站内提醒/直达最新未读；GET /mailbox/summary、/mailbox?tab=received | received可unread_only=true；limit/cursor；latest ID读详情 | unread_reply_count、unread_sender_count、latest_unread_reply_id；unread_count兼容等于封数；本人 | 封数和去重人数分开；deleted父不提醒；无author_id | 0/0/null；未读列表[]且total_count=0 | 401；400错误筛选；旧资源无权404；5xx | 不扫描所有分页凑总数；GET有限退避；打开成功才POST read | MVP站内；G4/T04；不加站外推送或跨设备关闭状态 |
| S049 提醒已关闭 / 仍未读 | 268:106 | 仅关闭本次提醒展示；不调用POST read；需要时GET summary | 前端本次显示状态；无服务端跨设备关闭参数 | 服务器read_at与未读数保持不变；本人 | 提醒关闭不等于已读 | 无提醒0/null | 读取失败不伪造已读；401/5xx | 本次显示状态本地短时管理，退出清理；不新增持久关闭API | 前端本次展示；跨设备抑制明确排除 |
| S050 已读 / 未读标记消失 | 270:106 | 正式详情和图片加载成功→POST /mailbox/replies/:id/read | reply ID、空JSON对象{} | 首次read_at、unread_count；仅收件人 | 未读减少；重复读首个时间不变；B不可代标 | 无未读0；latest=null | B/无关身份403；隐藏/删除资源拒绝；401/5xx | 详情/图片失败不标读；成功后刷新列表/summary；同ID标读可重试 | MVP；T04；不开发已读回执 |
| S051 明信片预览提醒 | 271:106 | 预览明信片→正式打开；GET详情/照片，正式打开后POST read | reply ID；预览无写已读请求 | 照片、text、display_title/display_excerpt、taken_on；双方读取 | 预览不改已读；正式内容加载后收件人标读 | 正文空仍正常显示照片 | 无权/删除后隐藏403/404；图片失败 | 预览独立加载；不能仅获取缩略图就提前标读 | MVP数据+前端明信片；动效不重做 |
| S052 App 外顶部通知 | 273:106 | 本轮不开发App外/锁屏通知 | 无device token/推送请求 | 无本轮接口 | 不伪造系统通知成功 | 不适用 | 不适用 | 不实现后台轮询伪推送 | 明确排除；不增加推送、支付或商业服务 |
| S053 锁屏卡片 | 274:106 | 本轮不开发App外/锁屏通知 | 无device token/推送请求 | 无本轮接口 | 不伪造系统通知成功 | 不适用 | 不适用 | 不实现后台轮询伪推送 | 明确排除；不增加推送、支付或商业服务 |
| S054 登录 / 默认邮箱输入 | 275:2 | 手机号注册/登录、会话恢复、退出；既有/auth/otp、verify、user、token、logout | +86号码/CAPTCHA/验证码只在安全页；logout scope=local | Supabase原生响应；真实本人UUID仅本人认证用途 | 复用既有Auth；实名短信送达另看实际结果，不模拟角色 | 游客仍可读公开；退出后无私人内容 | 原生错误码、冷却、验证码/CAPTCHA过期、会话失效 | 不自动发送或重发短信；刷新复用会话；切换清理私人状态/objectURL | MVP；旧邮箱节点名不作为重建邮箱登录要求 |
| S055 登录 / 提交占位反馈 | 790:3677 | 手机号注册/登录、会话恢复、退出；既有/auth/otp、verify、user、token、logout | +86号码/CAPTCHA/验证码只在安全页；logout scope=local | Supabase原生响应；真实本人UUID仅本人认证用途 | 复用既有Auth；实名短信送达另看实际结果，不模拟角色 | 游客仍可读公开；退出后无私人内容 | 原生错误码、冷却、验证码/CAPTCHA过期、会话失效 | 不自动发送或重发短信；刷新复用会话；切换清理私人状态/objectURL | MVP；旧邮箱节点名不作为重建邮箱登录要求 |


## G1–G8处理结果及旧设计冲突

| 原差异 | 本轮冻结依据 | API/显示处理 | 设计状态与后续 |
|---|---|---|---|
| G1 500/300 | T01明确500 Unicode码点 | 数据库/Node/测试页/SDK同计数；正式空白拒绝、draft可空、不截断 | 采用本轮规则；不修改旧画面 |
| G2 精确总数 | T02 | public_reply_count、public分页meta.total_count、三个私人tab meta.total_count及summary准确总量 | 数量由服务器过滤；不得静态填数或遍历全分页 |
| G3 删除/撤回混用 | T03 | 用户可见不可恢复软删；A隐藏；B本人内容保留且原愿望占位 | 旧“关联数据删除”文案不能解释成物理删除B内容；按本轮规则接入 |
| G4 提醒人数/最新未读 | T04 | unread_sender_count、unread_reply_count、latest_unread_reply_id；received未读筛选；关闭/预览不读 | 站内范围明确；站外/锁屏排除 |
| G5 独立标题 | T05 | 沿用text，确定性派生展示标题/摘要；固定匿名作者；一封一图 | 不新增可编辑title或真实昵称；衍生规则见规则清单/接口文档 |
| G6 保留/接收期、草稿起算 | T06 | 接收期限从首次正式发布开始；历史兼容锚点与source明确，不造真实发布日期 | 旧“保留”文案需按接收期理解；不自动删除数据 |
| G7 回柬草稿新旧变体 | T07明确首版无服务端完整回柬draft | pending仅用于上传/清理，不做跨设备完整草稿 | 旧36:1605有保存草稿、783:2187移除的冲突仍标注；本轮规则明确不实现，不擅改设计 |
| G8 明确公开权利 | T08 | 默认private；作者主动rights_confirmed+people_policy；v2证明、私有桶、受控媒体；blur_all严格整图均匀遮罩 | 正式接入须显示明确授权路径；不把“选公开”静默当全部授权；本轮不画新UI |

T09统一所有探索入口：只有服务器discovery_state=open/can_receive_replies=true的愿望公开可发现；暂停、到期、满额、撤回、deleted均退出公共探索与关联公开媒体资格。除删除规则外本人历史保留；恢复必须重新满足合法授权及状态，绝不恢复已撤销授权或已删父愿望。

## 实测层级与交付判断

- 产品规则：本轮用户明确指定，T01–T09已作映射；不是猜测Figma文案后自行定规则。
- Figma当前状态：**本轮未测试成功**，原因是Starter MCP限额；55节点为任务04.5 P0同日实读证据的历史复用，已逐项标明。不可写成本轮实时复查通过、最新审批母版或100%覆盖全部后续新增界面。
- 接口代码/数据库逻辑/真实HTTP：由任务04.6最终验收报告逐项给出证据，映射完成本身不等于测试通过。合成API示例和隔离SQL角色测试不冒充真实双手机号测试。
- 正式视觉接线、设计修改、像素匹配、系统推送和生产公开上线均未执行。本表不授权进入任务05；最新母版/新增设计范围仍须有可访问的设计证据后单独复核。


## 规则字段精确对照

- Wish：`public_reply_count:number`；`discovery_state:'open'|'draft'|'paused'|'expired'|'full'|'withdrawn'|'deleted'`；`can_receive_replies:boolean`；`first_published_at:timestamp|null`；`receive_started_at:timestamp|null`；`publication_time_basis:'verified'|'legacy_created_at'|'unpublished'|'legacy_draft_unconfirmed'`；`deleted_at:timestamp|null`。状态优先级deleted→draft→withdrawn→paused→expired→full→open。
- 列表：`meta.total_count:number`表示当前筛选全集，不被cursor截断。received可`unread_only=true/false`，其他tab不能使用该筛选。summary的sent_count不含draft，但本人管理/me/wishes含未删除draft，二者不能当同一计数。
- Summary：`sent_count/received_count/replied_count/unread_reply_count/unread_sender_count:number`，`latest_unread_reply_id:uuid|null`；`unread_count=unread_reply_count`。无内部作者ID或手机号。
- 删父后的B回柬：`wish_deleted:true,wish_status:'deleted',wish_text:null`；保留B自己的text、photo_id、taken_on和模糊region。固定占位“原愿望已删除”，禁止从旧wish文本快照重新填正文。
- 展示派生：`display_title/display_excerpt:string`，原标题不是独立编辑字段。title为首个非空行空白折叠后的24码点，excerpt为全文空白折叠后的80码点，超出加…；空正文title“照片回柬”、excerpt空串。匿名固定“一位路过的陌生人”。原text不变，不AI改写，不把派生内容写回数据库。

这些字段来源为任务04.6实现契约协调，不是从Figma静态样例推导的运行响应；最终响应类型/可空性及实际实测请核对OpenAPI和验收报告。没有实际执行的设计/设备测试不在此表预填通过。
