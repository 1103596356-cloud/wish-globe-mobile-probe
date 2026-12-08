# 某刻 MOWINK｜正式前端 API 接口文档 V1.0

## 任务04.6-R1修订（2026-12-08，等待独立验收）

本轮不宣称API最终冻结获批。新建仅draft/published；从未寄出draft不能withdrawn；published/withdrawn不能draft。删除只经DELETE，deleted不可恢复且重复删除幂等。paused/expired/full只由服务器计算。转换矩阵和本轮结果见《任务04.6-R1_状态转换矩阵与实测结果.md》。

withdrawn→published保持既有合法恢复行为：必须有原接收起算锚点，保留first/receive锚点，仍受暂停、期限、数量和现有授权限制；不新增“绕过到期/满额”的恢复权限。历史legacy_created_at仍是兼容依据，不把它声称为核验过的真实首发。若产品以后要永久禁止撤回恢复，需要另行确认，本轮未作该改变。

已有回柬的愿望，主人仍可修改非空正文和目录内模糊地区（保持既有权限）；回柬仍关联同一wish_id，列表/信箱/公开回柬按当前愿望正文和地区展示，聚合同步变更，原照片/日期/回柬文字和作者不改。没有新增历史正文/目标地区快照；不能向前端宣称历史目标不变。

HTTP：有效字段的PATCH先核验资源归属/已删除状态，再校验目标和执行锁内转换；deleted返回410 WISH_DELETED。owner_id等禁止字段仍立即400 INVALID_ARGUMENT，不送数据库写入。非法状态转换400 INVALID_STATUS_TRANSITION；新建withdrawn/deleted/派生状态均拒绝。

测试页保存/管理期间互斥，载入和列表带身份/请求版本；超时结果不确定时保留原请求键，禁止开始新愿望直到核对重试；登出和换号立即清理，迟到响应不能覆盖当前身份或编辑对象。



R1候选规则日期：2026-12-08。契约版本1.0.1，OpenAPI 3.1；运行结果以《任务04.6_最终验收报告.md》和本轮HTTP证据为准。本文可用于接口独立验收，不代表已接入正式Figma界面或达到公开上线标准。

## 1. 唯一入口与认证

隔离环境基址：`https://wish-globe-public-read.onrender.com/api/v1`。正式前端优先与此Node服务同域部署，或使用受控同域反向代理；不得让大陆手机直接依赖Supabase域名。所有业务使用`/api/v1`；旧`/api/*`、`/supabase/*`仅为历史测试页兼容，不作为新集成入口。

客户端仅使用现有Supabase SDK和publishable key。通过`createAuthFetch`把SDK的Auth请求重写到同域`/api/v1/auth/*`；业务接口带`Authorization: Bearer <当前用户access_token>`。Node和数据库继续校验真实手机号、非匿名身份和活跃session；客户端传owner_id/author_id无效。内部身份、请求幂等键不出现在公开业务DTO。认证`GET /auth/user`原生响应只属于本人，包含本人账号字段，禁止公开、记日志或写测试交付包。

现有SDK storageKey为`wish-task01-phone-fpxihvyjajswouvztwwa-auth`。勿新建第二套登录或把登录存储当业务数据库。已过期access token先让SDK刷新一次；刷新失败提示会话失效，不循环刷新或自动发短信。退出仅`scope=local`（未指定时服务端也强制local）；清除界面私人内容、Blob URL及该身份的编辑缓存。global/others不开放。认证接口保留Supabase原生结构/错误；照片成功为image/jpeg；其余业务统一JSON信封。

跨域仅允许Render自身及`FRONTEND_ORIGINS`明确配置的精确Origin。陌生Origin返回403；不使用通配符、不依赖Cookie凭证。预检支持Authorization、Content-Type、apikey、x-client-info及x-supabase-api-version。不得把任意前端传来的上游URL转发，服务端密钥只留在既有Edge运行环境。

## 2. 统一返回、分页与重试

业务成功`{data,meta:{api_version:"1",request_id,...},error:null}`；失败`{data:null,meta:{api_version:"1",request_id},error:{code,message,request_id,retryable}}`。以HTTP状态及error判断，不以“200有响应”推断业务成功。request_id为服务器追踪ID，非客户端幂等键。各字段类型、可空性与additionalProperties约束见下方数据字典及`openapi-v1.0.json`；每条路由的合成JSON响应见`API响应示例.json`，不是实际证据。

愿望/回柬/照片游标页limit默认20、1–50；信箱默认10、1–30。返回has_more/next_cursor；不解析、不自造或跨筛选复用cursor。信箱sent按sent_at倒序，其余按created_at倒序，再按UUID倒序打破同时间；跨本次升级丢弃旧sent游标。地区接口limit默认50、1–100，使用next_after/after、地区编码升序。改变地区、tab、wish、unread筛选或账号后清空游标从第一页读取。

公开回柬及信箱三个tab的total_count是同权限/筛选下的全部记录数，不受limit/cursor截断影响；空尾页仍可total_count>0。公开Wish.public_reply_count仅合格公开回柬数，不暴露私人回柬数。summary的sent_count/received_count/replied_count为各完整tab数量；unread_reply_count=旧unread_count，unread_sender_count服务器去重，latest_unread_reply_id无未读时null。不能前端遍历分页补统计。计数取请求时数据库快照；多次HTTP之间允许真实并发数据变化。

GET网络失败、冷启动和retryable=true可有限指数退避（例如1/2/4秒后提示手动重试），不无限加载。写请求仅以相同request_id和完全相同载荷重试，先查询是否已保存；相同键不同载荷REQUEST_CONFLICT。七天限制、小时照片限额、短信限流和处理器配置缺失即使429/503也不自动重试。CAPTCHA过期由本人重新完成；不自动发送/重发验证码。

## 3. 产品规则与隐私

- 愿望先按ECMAScript trim清理首尾，再按Unicode码点计≤500，不按UTF16或字素簇；😀为1、e+组合重音为2、👩‍💻为3。不NFC、不截断；NUL/孤立代理项拒绝。draft可空，published/withdrawn非空。回柬原文≤1000码点，保留新记录首尾空白。
- 首次正式发布在服务器写first_published_at，接收30/90天由该锚点计算，receive_days=null永久；草稿不计时，暂停/恢复/修改期限/重新发布不重置。历史first_published_at可能null，basis=legacy_created_at仅兼容计算，不宣称真实首发。接收期不是数据物理保留期。
- discovery_state优先级deleted→draft→withdrawn→paused→expired→full→open，can_receive_replies仅open为true。该字段表示愿望状态，当前用户仍需满足非本人/七天频率/会话等限制。公开探索、聚合、公开回柬及媒体统一只认open。暂停/满额/过期不会自动删除；再次open仅可恢复仍有效授权。
- 暂停PATCH accepting_replies=false；撤回PATCH status=withdrawn；DELETE是不可恢复用户可见软删除。删除后A管理/寄出/收到/未读和B照片读取均隐藏，B保留自己回柬/照片，wish_deleted=true、wish_text=null，前端显示“原愿望已删除”。不物理删B原图，旧RPC/历史链接/重复发布不能恢复。重复DELETE的id和deleted_at稳定；公开副本清理pending时用户删除已生效且公共访问已拒绝，可再次DELETE重试受控清理。
- 默认private。一封回柬一张照片，照片必须经现有可信服务端解码重编码、元数据清理和证明。photo prepare→upload→reply submit；pending仅为上传恢复，不是服务端回柬草稿。失败仅清理本人的未绑定照片，不触碰已有绑定记录。
- public_authorized只是意向。需作者显式rights_confirmed=true、people_policy为no_people/consented/blur_all并经v2证明才进入公开发布。no_people不是自动推断；consented需真实权利；blur_all为严格整图均匀遮蔽，不是局部马赛克。小尺寸/极端长宽比不可靠时422且保持private。私有桶不公开，公共路由只返回净化衍生图，不返回原图路径、EXIF/GPS、内部用户ID。撤销/删除/不再open立即移除公开资格；已下载到他人设备的副本无法远程收回。
- title不入库：display_title取首个非空行，行内空白折叠后24码点+可选…；无正文“照片回柬”。display_excerpt全文空白折叠后80码点+可选…；空正文为""。text原文不变。匿名固定“一位路过的陌生人”。展示文本必须textContent/框架转义，不能innerHTML。
- 信箱preview GET或关闭提醒不标读；正式打开且详情/照片成功加载后调用POST read，仅收件人可执行，重复保持首次read_at。发送者不展示收件人读时间。legacy_test自回柬默认不进真实信箱/公开统计。不做推送、锁屏、跨设备提醒关闭、服务器完整回柬草稿。
- 地区复用现有26叶编码/目录层级，以/api/v1/regions为准；无精确坐标/轨迹。目录外全球化和地图合规另行处理。

## 4. 错误处理约定

| HTTP / code | 前端行为与可重试性 |
|---|---|
| 400 INVALID_ARGUMENT / INVALID_QUERY / INVALID_CURSOR / INVALID_MAILBOX_QUERY / INVALID_MAILBOX_CURSOR / INVALID_TEXT_ENCODING | 修正参数或重置游标，false |
| 400 WISH_TEXT_TOO_LONG / WISH_TEXT_REQUIRED / INVALID_REPLY | 保留输入、显示500/1000规则，false |
| 400 WISH_NOT_RECEIVING / REPLY_LIMIT_REACHED / INVALID_STATUS_TRANSITION | 刷新愿望状态，不重复提交，false |
| 401 LOGIN_REQUIRED / AUTH_SESSION_INVALID / REAL_LOGIN_REQUIRED | 尝试SDK既有会话刷新；失效请本人登录，false |
| 403 WISH_NOT_OWN / FORBIDDEN / MAILBOX_READ_FORBIDDEN / SELF_REPLY_FORBIDDEN / ORIGIN_DENIED | 无权操作，不重试，false |
| 404 PHOTO_NOT_FOUND / MAILBOX_REPLY_NOT_FOUND / PUBLICATION_NOT_PUBLIC / PUBLIC_MEDIA_UNAVAILABLE / API_ROUTE_NOT_FOUND | 清理失效显示、回到列表，false |
| 409 REQUEST_CONFLICT / PUBLICATION_ALREADY_EXISTS / PHOTO_ALREADY_BOUND / PHOTO_STORAGE_BYTES_MISMATCH | 查已保存记录；不要新键盲重发，false |
| 410 WISH_DELETED | 移除管理入口，禁止恢复；作者显示删除占位，false |
| 413 BODY_TOO_LARGE / FILE_TOO_LARGE / PUBLIC_IMAGE_TOO_LARGE / COMPRESSED_IMAGE_TOO_LARGE | 缩小输入，false |
| 415 INVALID_IMAGE / UNSUPPORTED_IMAGE / INVALID_PUBLIC_IMAGE | 更换JPG/PNG/WebP，不自动重试，false |
| 422 PUBLIC_PRIVACY_UNSAFE | 保持private，不得跳过处理，false |
| 429 REPLY_TOO_FREQUENT / PHOTO_HOURLY_LIMIT / SMS_RATE_LIMIT | 等待业务窗口或人工检查，retryable=false |
| 429 RATE_LIMIT / UPLOAD_BUSY_RETRY_LATER / PUBLIC_PROCESSOR_BUSY | 有限退避，相同幂等键，true |
| 502/504 UPSTREAM_UNAVAILABLE / UPSTREAM_TIMEOUT / INVALID_UPSTREAM_RESULT等 | 显示失败与request_id，有限重试；写操作先核对结果，true |
| 503 PHOTO_PROCESSOR_NOT_READY | 管理员处理配置，retryable=false，不绕过证明 |

上表是应用错误族；完整可返回HTTP状态由每路由OpenAPI声明。原生Auth错误（bad_jwt、session_not_found、otp_expired、captcha_failed等）保持上游HTTP/JSON，不包装成业务成功，不在日志保存phone/OTP/token。不能把未知错误吞掉当空列表。

## 5. 路由逐项契约

下列全部路径已含/api/v1。请求/响应Schema名链接到本文件数据字典；具体JSON示例在同名机器契约及响应示例文件中逐路由提供。成功返回200，logout为204。所有业务路由还可能拒绝Origin/限流/参数/身份/上游错误；具体错误码见上节，不依赖HTTP200计数。

### `GET /api/v1/health` — 进程健康，不代表全部依赖健康
身份：游客可调用（认证提交另有CAPTCHA等限制）。operationId：`health`。

响应：200 application/json → HealthResponse。

### `GET /api/v1/auth/settings` — 原生Auth设置
身份：游客可调用（认证提交另有CAPTCHA等限制）。operationId：`authSettings`。

响应：200 application/json → AuthSettings。

### `POST /api/v1/auth/otp` — 本人显式请求短信；HTTP200不代表送达
身份：游客可调用（认证提交另有CAPTCHA等限制）。operationId：`authOtp`。

请求体：`application/json` → `object`。

响应：200 application/json → AuthOk。

### `POST /api/v1/auth/verify` — 原生本人短信验证码验证
身份：游客可调用（认证提交另有CAPTCHA等限制）。operationId：`authVerify`。

请求体：`application/json` → `object`。

响应：200 application/json → AuthSession。

### `POST /api/v1/auth/token` — SDK原生会话刷新
身份：游客可调用（认证提交另有CAPTCHA等限制）。operationId：`authRefresh`。
| 位置/参数 | 必填 | 类型/约束 | 说明 |
|---|---|---|---|
| query / grant_type | 是 | 'refresh_token' |  |

请求体：`application/json` → `object`。

响应：200 application/json → AuthSession。

### `GET /api/v1/auth/user` — 本人原生Auth用户；不是公开业务身份
身份：真实手机号登录。operationId：`authUser`。

响应：200 application/json → AuthUser。

### `POST /api/v1/auth/logout` — 仅注销本机session，缺省安全默认local
身份：真实手机号登录。operationId：`authLogout`。
| 位置/参数 | 必填 | 类型/约束 | 说明 |
|---|---|---|---|
| query / scope | 否 | "local" | global/others拒绝；SDK仍应显式local |

响应：204 无响应体。

### `GET /api/v1/wishes` — 只列open愿望及合格公开回柬数量
身份：游客可调用（认证提交另有CAPTCHA等限制）。operationId：`listWishes`。
| 位置/参数 | 必填 | 类型/约束 | 说明 |
|---|---|---|---|
| query / id | 否 | UUID |  |
| query / region | 否 | RegionCode | 默认global，必须现有目录编码。 |
| query / limit | 否 | integer; minimum=1; maximum=50 |  |
| query / cursor | 否 | string; maxLength=500 | Opaque. 04.6升级清空旧sent游标；不可自行拼接。 |

响应：200 application/json → WishListResponse。

### `POST /api/v1/wishes` — 本人发布或保存draft，同request_id幂等
身份：真实手机号登录。operationId：`createWish`。

请求体：`application/json` → `WishCreate`。

响应：200 application/json → WishResponse。

### `GET /api/v1/me/wishes` — 本人未删除管理列表，含draft，按创建时间倒序
身份：真实手机号登录。operationId：`myWishes`。
| 位置/参数 | 必填 | 类型/约束 | 说明 |
|---|---|---|---|
| query / limit | 否 | integer; minimum=1; maximum=50 |  |
| query / cursor | 否 | string; maxLength=500 | Opaque. 04.6升级清空旧sent游标；不可自行拼接。 |

响应：200 application/json → WishListResponse。

### `GET /api/v1/me/wishes/{wish_id}` — 本人未删管理详情；已删除410
身份：真实手机号登录。operationId：`getOwnWish`。
| 位置/参数 | 必填 | 类型/约束 | 说明 |
|---|---|---|---|
| path / wish_id | 是 | UUID |  |

响应：200 application/json → WishResponse。

### `PATCH /api/v1/me/wishes/{wish_id}` — 本人白名单部分更新，不能改身份/时间/恢复deleted
身份：真实手机号登录。operationId：`patchOwnWish`。
| 位置/参数 | 必填 | 类型/约束 | 说明 |
|---|---|---|---|
| path / wish_id | 是 | UUID |  |

请求体：`application/json` → `WishPatch`。

响应：200 application/json → WishResponse。

### `DELETE /api/v1/me/wishes/{wish_id}` — 不可恢复用户可见软删，保留B自有内容，非withdrawn
身份：真实手机号登录。operationId：`deleteOwnWish`。
| 位置/参数 | 必填 | 类型/约束 | 说明 |
|---|---|---|---|
| path / wish_id | 是 | UUID |  |

响应：200 application/json → DeleteWishResponse。

### `GET /api/v1/regions` — 26叶地区目录聚合/搜索，无精确GPS
身份：游客可调用（认证提交另有CAPTCHA等限制）。operationId：`regions`。
| 位置/参数 | 必填 | 类型/约束 | 说明 |
|---|---|---|---|
| query / parent | 否 | RegionCode |  |
| query / level | 否 | "global" / "country" / "province" / "city" / "district" |  |
| query / q | 否 | string |  |
| query / after | 否 | RegionCode |  |
| query / limit | 否 | integer; minimum=1; maximum=100 |  |
| query / include_empty | 否 | boolean |  |

响应：200 application/json → RegionsResponse。

### `POST /api/v1/photos/prepare` — 本人预留私有上传；不是回柬完整draft
身份：真实手机号登录。operationId：`preparePhoto`。

请求体：`application/json` → `PhotoPrepareRequest`。

响应：200 application/json → PreparedResponse。

### `POST /api/v1/photos/{photo_id}/upload` — 可信解码/重编码/清EXIF/GPS及回读绑定
身份：真实手机号登录。operationId：`uploadPhoto`。
| 位置/参数 | 必填 | 类型/约束 | 说明 |
|---|---|---|---|
| path / photo_id | 是 | UUID |  |

请求体：`image/jpeg` → `string(binary); maxLength=12582912`；`image/png` → `string(binary); maxLength=12582912`；`image/webp` → `string(binary); maxLength=12582912`。

响应：200 application/json → ProcessedResponse。

### `GET /api/v1/photos/{photo_id}` — 受控私图；删父后仅上传者自身资格保留
身份：真实手机号登录。operationId：`readPrivatePhoto`。
| 位置/参数 | 必填 | 类型/约束 | 说明 |
|---|---|---|---|
| path / photo_id | 是 | UUID |  |

响应：200 image/jpeg → string(binary)。

### `DELETE /api/v1/photos/{photo_id}` — 仅本人未绑定临时照片清理，已绑定拒绝
身份：真实手机号登录。operationId：`removeUnboundPhoto`。
| 位置/参数 | 必填 | 类型/约束 | 说明 |
|---|---|---|---|
| path / photo_id | 是 | UUID |  |

响应：200 application/json → RemovedResponse。

### `GET /api/v1/photos/pending` — 本人待处理/清理照片分页，不是完整回柬草稿
身份：真实手机号登录。operationId：`pendingPhotos`。
| 位置/参数 | 必填 | 类型/约束 | 说明 |
|---|---|---|---|
| query / limit | 否 | integer; minimum=1; maximum=50 |  |
| query / cursor | 否 | string; maxLength=500 | Opaque. 04.6升级清空旧sent游标；不可自行拼接。 |

响应：200 application/json → PendingResponse。

### `POST /api/v1/replies` — 一张可信照片回柬；禁止自回柬/同愿望七天重复
身份：真实手机号登录。operationId：`submitReply`。

请求体：`application/json` → `ReplySubmit`。

响应：200 application/json → CreatedReplyResponse。

### `GET /api/v1/replies` — 双方可见非legacy回柬，删父后B只保留自己内容
身份：真实手机号登录。operationId：`privateReplies`。
| 位置/参数 | 必填 | 类型/约束 | 说明 |
|---|---|---|---|
| query / wish | 是 | UUID |  |
| query / limit | 否 | integer; minimum=1; maximum=50 |  |
| query / cursor | 否 | string; maxLength=500 | Opaque. 04.6升级清空旧sent游标；不可自行拼接。 |

响应：200 application/json → PrivateRepliesResponse。

### `GET /api/v1/replies/{reply_id}` — 私人详情别名，只读取不自动标读
身份：真实手机号登录。operationId：`replyDetailAlias`。
| 位置/参数 | 必填 | 类型/约束 | 说明 |
|---|---|---|---|
| path / reply_id | 是 | UUID |  |

响应：200 application/json → DetailResponse。

### `PATCH /api/v1/replies/{reply_id}/visibility` — 作者意向标记；private同步撤销公开，意向不是发布
身份：真实手机号登录。operationId：`replyVisibility`。
| 位置/参数 | 必填 | 类型/约束 | 说明 |
|---|---|---|---|
| path / reply_id | 是 | UUID |  |

请求体：`application/json` → `VisibilityRequest`。

响应：200 application/json → VisibilityResponse。

### `POST /api/v1/replies/{reply_id}/publication` — 作者显式权利确认及可信v2公开；blur_all严格整图遮罩
身份：真实手机号登录。operationId：`publishReply`。
| 位置/参数 | 必填 | 类型/约束 | 说明 |
|---|---|---|---|
| path / reply_id | 是 | UUID |  |

请求体：`application/json` → `PublicationRequest`。

响应：200 application/json → PublishedResponse。

### `GET /api/v1/replies/{reply_id}/publication` — 作者自己的发布状态或null，无path/作者ID
身份：真实手机号登录。operationId：`ownPublication`。
| 位置/参数 | 必填 | 类型/约束 | 说明 |
|---|---|---|---|
| path / reply_id | 是 | UUID |  |

响应：200 application/json → OwnPublicationResponse。

### `DELETE /api/v1/replies/{reply_id}/publication` — 作者撤销；公共资格先失效，随后清理衍生图
身份：真实手机号登录。operationId：`revokePublication`。
| 位置/参数 | 必填 | 类型/约束 | 说明 |
|---|---|---|---|
| path / reply_id | 是 | UUID |  |

响应：200 application/json → RevokedResponse。

### `GET /api/v1/public-replies` — 合格授权公开列表；total_count为过滤全集，不随游标缩小
身份：游客可调用（认证提交另有CAPTCHA等限制）。operationId：`publicReplies`。
| 位置/参数 | 必填 | 类型/约束 | 说明 |
|---|---|---|---|
| query / region | 否 | RegionCode | 默认global，必须现有目录编码。 |
| query / wish | 否 | UUID |  |
| query / limit | 否 | integer; minimum=1; maximum=50 |  |
| query / cursor | 否 | string; maxLength=500 | Opaque. 04.6升级清空旧sent游标；不可自行拼接。 |

响应：200 application/json → PublicRepliesResponse。

### `GET /api/v1/public-replies/{publication_id}/photo` — 受控公开JPEG；撤销/父不可发现/旧处理版404
身份：游客可调用（认证提交另有CAPTCHA等限制）。operationId：`publicPhoto`。
| 位置/参数 | 必填 | 类型/约束 | 说明 |
|---|---|---|---|
| path / publication_id | 是 | UUID |  |

响应：200 image/jpeg → string(binary)。

### `GET /api/v1/mailbox` — 三个私人tab及total_count；sent按sent_at，其余按created_at倒序
身份：真实手机号登录。operationId：`mailbox`。
| 位置/参数 | 必填 | 类型/约束 | 说明 |
|---|---|---|---|
| query / tab | 否 | "sent" / "received" / "replied" |  |
| query / limit | 否 | integer; minimum=1; maximum=30 |  |
| query / cursor | 否 | string; maxLength=500 | Opaque. 04.6升级清空旧sent游标；不可自行拼接。 |
| query / wish | 否 | UUID | 仅received允许 |
| query / unread_only | 否 | boolean | 仅received允许 |

响应：200 application/json → MailboxResponse。

### `GET /api/v1/mailbox/summary` — 三个tab准确总数、未读封数/去重人数/最新ID
身份：真实手机号登录。operationId：`mailboxSummary`。

响应：200 application/json → SummaryResponse。

### `GET /api/v1/mailbox/replies/{reply_id}` — 双方私人详情，发送者不见收件人读回执
身份：真实手机号登录。operationId：`mailboxReply`。
| 位置/参数 | 必填 | 类型/约束 | 说明 |
|---|---|---|---|
| path / reply_id | 是 | UUID |  |

响应：200 application/json → DetailResponse。

### `POST /api/v1/mailbox/replies/{reply_id}/read` — 仅收件人正式加载成功后标读；首个时间幂等
身份：真实手机号登录。operationId：`markRead`。
| 位置/参数 | 必填 | 类型/约束 | 说明 |
|---|---|---|---|
| path / reply_id | 是 | UUID |  |

请求体：`application/json` → `object`。

响应：200 application/json → ReadResponse。

## 6. 数据字典（由最终OpenAPI生成）

下列“必填”是JSON属性是否必须存在；`null`单独标为可空。Schema组合及additionalProperties限制以机器契约原文为准。所有日期时间为带时区RFC3339服务器时间，taken_on为YYYY-MM-DD拍摄日；不可用客户端时间决定期限/七天规则。

### UUID

类型：`string(uuid)`。

### Timestamp

类型：`string(date-time)`。

### Count

类型：`integer; minimum=0`。

### RegionCode

类型：`string; minLength=1; maxLength=80; pattern=^[a-z][a-z0-9/-]*$`。

### LeafRegion

类型：`"cn/shandong/qingdao/shinan" / "cn/shandong/qingdao/shibei" / "cn/shandong/qingdao/licang" / "cn/shandong/rizhao/donggang" / "cn/shandong/rizhao/lanshan" / "cn/shanghai/shanghai/pudong" / "cn/shanghai/shanghai/xuhui" / "cn/zhejiang/hangzhou/xihu" / "cn/zhejiang/hangzhou/shangcheng" / "jp/kyoto/kyoto/higashiyama" / "jp/kyoto/kyoto/sakyo" / "jp/kyoto/kyoto/nakagyo" / "jp/tokyo/tokyo/shibuya" / "jp/tokyo/tokyo/shinjuku" / "jp/tokyo/tokyo/taito" / "it/trentino/bolzano/old-town" / "it/trentino/bolzano/valley" / "it/lazio/rome/historic-centre" / "it/lazio/rome/tiber" / "fr/ile-de-france/paris/3" / "fr/ile-de-france/paris/5" / "fr/ile-de-france/paris/18" / "gb/england/london/westminster" / "gb/england/london/shoreditch" / "us/new-york/new-york/manhattan" / "us/new-york/new-york/brooklyn"`。

### WishStatus

类型：`"draft" / "published" / "withdrawn" / "deleted"`。

### DiscoveryState

类型：`"deleted" / "draft" / "withdrawn" / "paused" / "expired" / "full" / "open"`。

### PublicationTimeBasis

类型：`"verified" / "legacy_created_at" / "unpublished" / "legacy_draft_unconfirmed"`。

### ReplyVisibility

类型：`"private" / "public_authorized"`。

### PeoplePolicy

类型：`"no_people" / "consented" / "blur_all"`。

### ScalarText

No U+0000/lone surrogate; no Unicode normalization.

类型：`string; pattern=^[^\u0000\uD800-\uDFFF]*$`。

### WishWriteText

ECMAScript trim then <=500 Unicode code points. Draft can be empty; published/withdrawn require non-whitespace. Raw body <=8192 bytes.

类型：`any`。

### ReplyText

0..1000 code points; original whitespace stored.

类型：`any`。

### Presentation

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| display_title | 是 | string; maxLength=25 |  |
| display_excerpt | 是 | string; maxLength=81 |  |
| anonymous_author_label | 是 | '一位路过的陌生人' |  |

### Wish

Safe DTO; no owner_id/idempotency_key. Ordinary lists exclude deleted.

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| id | 是 | UUID |  |
| text | 是 | string; maxLength=500 |  |
| region_code | 是 | LeafRegion |  |
| status | 是 | WishStatus |  |
| reply_limit | 是 | null / 5 / 20 |  |
| receive_days | 是 | null / 30 / 90 |  |
| expires_at | 是 | Timestamp 或 null |  |
| accepting_replies | 是 | boolean |  |
| created_at | 是 | Timestamp |  |
| updated_at | 是 | Timestamp |  |
| public_reply_count | 是 | Count |  |
| discovery_state | 是 | DiscoveryState |  |
| can_receive_replies | 是 | boolean |  |
| first_published_at | 是 | Timestamp 或 null |  |
| receive_started_at | 是 | Timestamp 或 null |  |
| publication_time_basis | 是 | PublicationTimeBasis |  |
| deleted_at | 是 | Timestamp 或 null |  |

### WishCreate

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| text | 是 | WishWriteText |  |
| region_code | 是 | LeafRegion |  |
| request_id | 是 | UUID |  |
| status | 否 | "draft" / "published" |  |
| reply_limit | 否 | null / 5 / 20 |  |
| receive_days | 否 | null / 30 / 90 |  |

### WishPatch

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| text | 否 | WishWriteText |  |
| region_code | 否 | LeafRegion |  |
| status | 否 | "draft" / "published" / "withdrawn" |  |
| reply_limit | 否 | null / 5 / 20 |  |
| receive_days | 否 | null / 30 / 90 |  |
| accepting_replies | 否 | boolean |  |

### WishDeleteAck

ID/deleted_at stable; cleanup-required is current pending state, not immutable. No private originals deleted.

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| id | 是 | UUID |  |
| status | 是 | 'deleted' |  |
| deleted_at | 是 | Timestamp |  |
| public_derivative_cleanup_required | 是 | boolean |  |
| public_derivative_cleanup | 是 | "complete" / "pending" |  |

### Region

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| region_code | 是 | RegionCode |  |
| stable_id | 是 | string; pattern=^region: |  |
| level | 是 | "global" / "country" / "province" / "city" / "district" |  |
| parent_code | 是 | RegionCode 或 null |  |
| display_name | 是 | string |  |
| path | 是 | array[RegionCode] |  |
| wish_count | 是 | Count |  |

### ReplyCreated

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| id | 是 | UUID |  |
| wish_id | 是 | UUID |  |
| text | 是 | ReplyText |  |
| taken_on | 是 | string(date) |  |
| photo_id | 是 | UUID |  |
| created_at | 是 | Timestamp |  |
| display_title | 是 | string; maxLength=25 |  |
| display_excerpt | 是 | string; maxLength=81 |  |
| anonymous_author_label | 是 | '一位路过的陌生人' |  |
| photo_visibility | 是 | ReplyVisibility |  |
| legacy_test | 是 | boolean |  |

### PrivateReplyRow

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| id | 是 | UUID |  |
| wish_id | 是 | UUID |  |
| text | 是 | ReplyText |  |
| taken_on | 是 | string(date) |  |
| photo_id | 是 | UUID |  |
| created_at | 是 | Timestamp |  |
| display_title | 是 | string; maxLength=25 |  |
| display_excerpt | 是 | string; maxLength=81 |  |
| anonymous_author_label | 是 | '一位路过的陌生人' |  |
| photo_visibility | 是 | ReplyVisibility |  |
| is_recipient | 是 | boolean |  |
| wish_deleted | 是 | boolean |  |
| wish_status | 是 | WishStatus |  |
| wish_text | 是 | string; maxLength=500 或 null |  |

### ReplyDetail

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| id | 是 | UUID |  |
| wish_id | 是 | UUID |  |
| text | 是 | ReplyText |  |
| taken_on | 是 | string(date) |  |
| photo_id | 是 | UUID |  |
| created_at | 是 | Timestamp |  |
| display_title | 是 | string; maxLength=25 |  |
| display_excerpt | 是 | string; maxLength=81 |  |
| anonymous_author_label | 是 | '一位路过的陌生人' |  |
| wish_text | 是 | string; maxLength=500 或 null |  |
| wish_deleted | 是 | boolean |  |
| wish_status | 是 | WishStatus |  |
| region_code | 是 | LeafRegion |  |
| is_recipient | 是 | boolean |  |
| read_at | 否 | Timestamp 或 null |  |

### PublicReply

id is publication_id. No original reply/photo ID or author identity.

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| id | 是 | UUID |  |
| wish_id | 是 | UUID |  |
| text | 是 | ReplyText |  |
| taken_on | 是 | string(date) |  |
| created_at | 是 | Timestamp |  |
| display_title | 是 | string; maxLength=25 |  |
| display_excerpt | 是 | string; maxLength=81 |  |
| anonymous_author_label | 是 | '一位路过的陌生人' |  |
| region_code | 是 | LeafRegion |  |
| photo_url | 是 | string; pattern=^/api/v1/public-replies/[a-fA-F0-9-]{36}/photo$ |  |

### MailboxReceived

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| id | 是 | UUID |  |
| wish_id | 是 | UUID |  |
| text | 是 | ReplyText |  |
| taken_on | 是 | string(date) |  |
| photo_id | 是 | UUID |  |
| created_at | 是 | Timestamp |  |
| display_title | 是 | string; maxLength=25 |  |
| display_excerpt | 是 | string; maxLength=81 |  |
| anonymous_author_label | 是 | '一位路过的陌生人' |  |
| wish_text | 是 | string; maxLength=500 或 null |  |
| wish_deleted | 是 | boolean |  |
| wish_status | 是 | WishStatus |  |
| region_code | 是 | LeafRegion |  |
| read_at | 是 | Timestamp 或 null |  |

### MailboxReplied

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| id | 是 | UUID |  |
| wish_id | 是 | UUID |  |
| text | 是 | ReplyText |  |
| taken_on | 是 | string(date) |  |
| photo_id | 是 | UUID |  |
| created_at | 是 | Timestamp |  |
| display_title | 是 | string; maxLength=25 |  |
| display_excerpt | 是 | string; maxLength=81 |  |
| anonymous_author_label | 是 | '一位路过的陌生人' |  |
| wish_text | 是 | string; maxLength=500 或 null |  |
| wish_deleted | 是 | boolean |  |
| wish_status | 是 | WishStatus |  |
| region_code | 是 | LeafRegion |  |

### MailboxSent

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| id | 是 | UUID |  |
| text | 是 | string; maxLength=500 |  |
| region_code | 是 | LeafRegion |  |
| status | 是 | WishStatus |  |
| created_at | 是 | Timestamp |  |
| first_published_at | 是 | Timestamp 或 null |  |
| receive_started_at | 是 | Timestamp 或 null |  |
| publication_time_basis | 是 | PublicationTimeBasis |  |
| expires_at | 是 | Timestamp 或 null |  |
| discovery_state | 是 | DiscoveryState |  |
| can_receive_replies | 是 | boolean |  |
| public_reply_count | 是 | Count |  |
| sent_at | 是 | Timestamp |  |
| reply_count | 是 | Count |  |
| unread_count | 是 | Count |  |

### MailboxSummary

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| unread_count | 是 | Count |  |
| unread_reply_count | 是 | Count |  |
| unread_sender_count | 是 | Count |  |
| sent_count | 是 | Count |  |
| received_count | 是 | Count |  |
| replied_count | 是 | Count |  |
| latest_unread_reply_id | 是 | UUID 或 null |  |

### MarkRead

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| reply_id | 是 | UUID |  |
| read_at | 是 | Timestamp |  |
| unread_count | 是 | Count |  |

### PreparedPhoto

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| id | 是 | UUID |  |
| wish_id | 是 | UUID |  |
| status | 是 | "pending" / "attached" / "deleting" |  |
| processing_status | 是 | "awaiting_upload" / "uploaded" / "verified" |  |
| mime_type | 是 | 'image/jpeg' |  |
| byte_size | 是 | integer; minimum=1; maximum=614400 或 null |  |
| sha256 | 是 | string; pattern=^[0-9a-f]{64}$ 或 null |  |
| created_at | 是 | Timestamp |  |
| processed_at | 是 | Timestamp 或 null |  |

### PhotoPrepared

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| photo | 是 | PreparedPhoto |  |

### PhotoProcessed

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| photo_id | 是 | UUID |  |
| processed | 是 | True |  |
| sha256 | 是 | string; pattern=^[0-9a-f]{64}$ |  |
| bytes | 是 | integer; minimum=1; maximum=614400 |  |

### PhotoRemoved

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| removed | 是 | True |  |

### PhotoPending

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| id | 是 | UUID |  |
| status | 是 | "pending" / "attached" / "deleting" |  |
| processing_status | 是 | "awaiting_upload" / "uploaded" / "verified" |  |
| created_at | 是 | Timestamp |  |

### PhotoPrepareRequest

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| wish_id | 是 | UUID |  |
| request_id | 是 | UUID |  |

### ReplySubmit

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| wish_id | 是 | UUID |  |
| photo_id | 是 | UUID |  |
| request_id | 是 | UUID |  |
| text | 是 | ReplyText |  |
| taken_on | 是 | string(date) |  |
| visibility | 是 | ReplyVisibility |  |

### VisibilityRequest

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| visibility | 是 | ReplyVisibility |  |

### VisibilityResult

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| reply_id | 是 | UUID |  |
| visibility | 是 | ReplyVisibility |  |

### PublicationRequest

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| request_id | 是 | UUID |  |
| rights_confirmed | 是 | True |  |
| people_policy | 是 | PeoplePolicy |  |

### PublicationPublished

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| publication_id | 是 | UUID |  |
| state | 是 | 'published' |  |
| published_at | 是 | Timestamp |  |

### PublicationOwn

类型：`object 或 null`。

### PublicationRevoked

类型：`object 或 object`。

### Meta

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| api_version | 是 | '1' |  |
| request_id | 是 | UUID |  |

### CursorMeta

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| api_version | 是 | '1' |  |
| request_id | 是 | UUID |  |
| has_more | 是 | boolean |  |
| next_cursor | 是 | string; minLength=1 或 null |  |

### CountedMeta

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| api_version | 是 | '1' |  |
| request_id | 是 | UUID |  |
| has_more | 是 | boolean |  |
| next_cursor | 是 | string; minLength=1 或 null |  |
| total_count | 是 | Count |  |

### MailboxMeta

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| api_version | 是 | '1' |  |
| request_id | 是 | UUID |  |
| has_more | 是 | boolean |  |
| next_cursor | 是 | string; minLength=1 或 null |  |
| total_count | 是 | Count |  |
| unread_count | 是 | Count |  |

### RegionMeta

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| api_version | 是 | '1' |  |
| request_id | 是 | UUID |  |
| has_more | 是 | boolean |  |
| next_after | 是 | RegionCode 或 null |  |

### BusinessError

所有业务错误（含Origin/速率前置拒绝）均返回服务器request_id及retryable。Auth原生响应和基础设施冷启动页另行处理。

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| data | 是 | null |  |
| meta | 是 | object |  |
| error | 是 | object |  |

### HealthResponse

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| data | 是 | object |  |
| meta | 是 | Meta |  |
| error | 是 | null |  |

### WishResponse

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| data | 是 | Wish |  |
| meta | 是 | Meta |  |
| error | 是 | null |  |

### WishListResponse

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| data | 是 | array[Wish] |  |
| meta | 是 | CursorMeta |  |
| error | 是 | null |  |

### DeleteWishResponse

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| data | 是 | WishDeleteAck |  |
| meta | 是 | Meta |  |
| error | 是 | null |  |

### RegionsResponse

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| data | 是 | array[Region] |  |
| meta | 是 | RegionMeta |  |
| error | 是 | null |  |

### PreparedResponse

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| data | 是 | PhotoPrepared |  |
| meta | 是 | Meta |  |
| error | 是 | null |  |

### ProcessedResponse

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| data | 是 | PhotoProcessed |  |
| meta | 是 | Meta |  |
| error | 是 | null |  |

### RemovedResponse

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| data | 是 | PhotoRemoved |  |
| meta | 是 | Meta |  |
| error | 是 | null |  |

### PendingResponse

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| data | 是 | array[PhotoPending] |  |
| meta | 是 | CursorMeta |  |
| error | 是 | null |  |

### CreatedReplyResponse

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| data | 是 | ReplyCreated |  |
| meta | 是 | Meta |  |
| error | 是 | null |  |

### PrivateRepliesResponse

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| data | 是 | array[PrivateReplyRow] |  |
| meta | 是 | CursorMeta |  |
| error | 是 | null |  |

### DetailResponse

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| data | 是 | ReplyDetail |  |
| meta | 是 | Meta |  |
| error | 是 | null |  |

### VisibilityResponse

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| data | 是 | VisibilityResult |  |
| meta | 是 | Meta |  |
| error | 是 | null |  |

### PublishedResponse

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| data | 是 | PublicationPublished |  |
| meta | 是 | Meta |  |
| error | 是 | null |  |

### OwnPublicationResponse

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| data | 是 | PublicationOwn |  |
| meta | 是 | Meta |  |
| error | 是 | null |  |

### RevokedResponse

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| data | 是 | PublicationRevoked |  |
| meta | 是 | Meta |  |
| error | 是 | null |  |

### PublicRepliesResponse

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| data | 是 | array[PublicReply] |  |
| meta | 是 | CountedMeta |  |
| error | 是 | null |  |

### MailboxResponse

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| data | 是 | array[MailboxSent 或 MailboxReceived 或 MailboxReplied] |  |
| meta | 是 | MailboxMeta |  |
| error | 是 | null |  |

### SummaryResponse

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| data | 是 | MailboxSummary |  |
| meta | 是 | Meta |  |
| error | 是 | null |  |

### ReadResponse

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| data | 是 | MarkRead |  |
| meta | 是 | Meta |  |
| error | 是 | null |  |

### AuthUser

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| id | 是 | UUID |  |
| is_anonymous | 否 | boolean |  |
| phone_confirmed_at | 否 | Timestamp 或 null |  |
| phone | 否 | string |  |

### AuthSettings

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| external | 否 | object |  |
| disable_signup | 否 | boolean |  |

### AuthSession

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|
| access_token | 是 | string |  |
| refresh_token | 是 | string |  |
| token_type | 是 | string |  |
| expires_in | 是 | integer; minimum=1 |  |
| expires_at | 否 | integer |  |
| user | 是 | AuthUser |  |

### AuthOk

| 字段 | 必填 | 类型/可空/约束 | 说明 |
|---|---|---|---|

### AuthNativeError

类型：`object 或 BusinessError`。

## 7. SDK接入示例与上线配置

```js
import { createMvpClient, createAuthFetch, validateWishText } from './client/mvp-client.mjs';
// supabase 是已有、固定版本SDK；不得另存一套手工access/refresh令牌。
const authFetch = createAuthFetch({supabaseUrl:'https://fpxihvyjajswouvztwwa.supabase.co'});
const auth = supabase.createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
  global:{fetch:authFetch},
  auth:{storageKey:'wish-task01-phone-fpxihvyjajswouvztwwa-auth',persistSession:true,autoRefreshToken:true}
});
const api = createMvpClient({getSession:async()=> (await auth.auth.getSession()).data.session});
const publicPage = await api.request('/wishes?region=cn/shandong/qingdao/shinan', {authenticated:false});
validateWishText(text, {allowEmpty:false});
// 一个提交动作只生成一次键，网络重试沿用，不能每次fetch生成新键。
const requestId = crypto.randomUUID();
const saved = await api.request('/wishes', {method:'POST', body:{text,region_code:'cn/shandong/qingdao/shinan',status:'published',receive_days:30,reply_limit:5,request_id:requestId}});
const summary = await api.request('/mailbox/summary');
const page = await api.request('/mailbox?tab=received&unread_only=true&limit=10');
const detail = await api.request('/replies/'+replyId);
const blob = await api.photo('/photos/'+detail.data.photo_id);
// 等图片实际load成功且用户正式打开后，才执行以下操作：
await api.request('/mailbox/replies/'+replyId+'/read', {method:'POST',body:{}});
```

只把已公开publishable key、项目URL和同域API基址提供给前端；不提供TASK03_PHOTO_ATTESTATION_KEY、阿里云凭证、service_role。现有Render和Edge私密环境保持原设置。API服务器对源代码/lib/.env不提供静态路由。相册私有图使用带当前身份的Blob获取；离开页面/退出时URL.revokeObjectURL，不把私有图片、用户令牌放公共CDN或交付包。

如果前端迁往另一域，先配置精确FRONTEND_ORIGINS并验证预检、Auth重写、图片和电信手机访问；不要为了接线放开任意Origin。新登录域还需Turnstile允许主机名；本人登录/CAPTCHA仍是人工边界，不能自动绕过。

## 8. 兼容性与冻结边界

本轮新增字段为兼容扩展，DELETE不可恢复语义、删除后收件方权限收紧、sent排序游标变更为明确破坏性变化，详见《数据库迁移与兼容性说明.md》。不恢复旧的owner_id读取、不撤销v2门槛。进一步变更必须升级文档、Schema、测试并说明影响，不能在正式视觉接线时临时改业务规则。

机器契约列出25条路径32个操作。没有服务器回柬完整草稿、编辑title、多图、会员、支付、皮肤、站外推送或任意地图坐标接口；这些不是待前端自行补做的核心业务。55历史状态的逐屏映射和最新Figma读取限制见《Figma逐屏_API最终覆盖映射.md》，不得用历史覆盖率宣称最新设计100%确认。
