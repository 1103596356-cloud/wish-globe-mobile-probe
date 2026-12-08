# 任务03：双真实账号自动验收

仅连接现有隔离项目和Render测试站。不会创建愿望、上传照片、新建用户或开发任务04。两个独立Playwright BrowserContext，分别载入A/B自己的真实会话，不使用角色模拟。

## 环境

Node 24、Playwright 1.62.1、本机Chrome。可在独立工具目录安装锁定版本的Playwright，或将 `PLAYWRIGHT_MODULE` 指向现有安装（不在业务网站增加依赖）。默认Chrome路径为macOS，可用 `CHROME_EXECUTABLE` 指定。脚本不连接用户原有浏览器的调试端口，不读取其Cookie数据库。

## 真实会话只需准备一次

生产 Turnstile 不支持 Playwright 完成挑战。不要再用 prepare-session.cjs 请求短信或尝试挑战；它仅保留为旧工具。当前采用：

1. `node tools/task03-e2e/native-session.cjs open A`，打开本工具新建的普通 Chrome 配置（无自动化或调试参数）。本人在真实页面完成手机号登录；不在聊天发送验证码。
2. 登录后运行 `node tools/task03-e2e/native-session.cjs capture A`。只关闭本工具拥有的普通 Chrome 进程，使用同一专用配置核验 UUID，保存受保护的 Playwright state。B 同理，分别准备，不能串用。
3. `open` 和 `capture` 均不自动发送短信、不读取验证码、不创建账号。新浏览器配置与用户日常 Chrome 配置隔离；整个 .local-private 禁止交付。

程序向服务端核验真实UUID，必须分别匹配config中的既有A/B，否则拒绝保存。会话保存 `.local-private/task03-auth/A.auth-state.json` 和B：目录0700、文件0600，已加入.gitignore，禁止Git/交付包/日志/trace/HAR/视频导出。这些本地文件包含登录凭证，不要分享。不同域名原会话不会自动转移；没有读取用户原浏览器配置。过期时重新执行准备，不自动发短信。

`--request-once` 每个角色的请求标记防止脚本重启重复发送。标记含角色/时间，不含号码或验证码。若一次请求失败，程序不会自动补发；检查供应商结果后由本人决定，明确确认后才清除标记并重新准备。

## 自动回归

运行 `node tools/task03-e2e/run-live.cjs`；需要查看过程可带 `--headed`。会话缺失/过期/身份不符时记录具体BLOCKED/FAIL并停止；默认不触发登录短信。

1. A/B独立进入、服务端身份核验、刷新后同UUID、保存更新后的本地会话。
2. B查看现有回柬，A用真实身份点击读图，核对HTTP200、JPEG、74561字节、原SHA256及浏览器实际解码尺寸。
3. B用两个不同request_id并发尝试同愿望，命中HTTP429/REPLY_TOO_FREQUENT。不登记照片，使用固定不存在的照片ID，避免频率规则回归时意外创建有效回柬；其他错误不算频率通过。超过原回柬7天则标BLOCKED，绝不新建回柬“续样本”。
4. B向真实Data API PATCH A愿望：提交与原文字相同的no-op载荷，预期RLS返回空数组（0行）或拒绝。独立A前后快照比较包括updated_at，任何变化均FAIL，不自动修复或伪称无变化。
5. A自回柬业务错误403；匿名照片读取401。
6. A通过真实Data API读取RLS可见wishes/replies/photos前后记录与数量，逐字节比较，报告清楚这是A可见范围，不冒充全库管理员统计。助手另通过Supabase MCP执行database-check.sql做全库只读对照，不需要用户手动查数据库。

## 证据与后续扩展

每次生成 `audit/日期/automated-时间/report.json`、report.md、数据库快照及必要截图。HTTP只保存角色、方法、路径、状态和有限错误码，不保存Authorization、OTP、任意响应全文或会话数据。私有照片仅在内存校验，截图遮盖图片及手机号/验证码，不存私有图片字节。禁用trace、HAR、视频。

默认禁止所有业务写入与上传，仅放行上述固定拒绝载荷、B对指定愿望的no-op PATCH和Auth refresh。后续任务04/05可复用runtime和会话；新增写入测试必须单独明确作用域、对照和清理，不能扩大当前工具允许范围。

仍需本人参与：首次/过期真实手机号登录、必要CAPTCHA、短信验证码输入；供应商故障/短信服务恢复及付费授权。工具不充值、不创建账号。会话文件不随交付包提供。
