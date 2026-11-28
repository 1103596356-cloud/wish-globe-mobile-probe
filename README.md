# 任务 02 游客查询备用入口

站点：https://wish-globe-task02-public.vercel.app/

该入口仅用于隔离项目公开愿望发现；完整认证发布界面仍在原测试站。没有短信、登录、写入或业务照片 API。

`api/page.js` 从固定 Supabase 上游以 anon 权限实时查询并输出 HTML；`api/wishes.js` 提供同域只读查询。`lib/cloud.cjs` 只接受 UUID、模糊区域和分页游标，不透传任意 PostgREST 参数、请求头或目标 URL。只使用公开 publishable key，RLS 和列权限继续生效。查询超时 8 秒，浏览器动态查询超时 12 秒。

`template.html` 必须按此文件名保留。根路径通过 vercel.json 重写到服务端；如再放入 index.html，静态首页优先级可能覆盖重写，失去服务端首屏内容。

固定部署上传清单：template.html、public.js、wish-regions.js、health.html、vercel.json、package.json、lib/cloud.cjs、lib/regions.json、api/page.js、api/wishes.js。不上传测试记录、审计文件、数据库凭证或浏览器会话。

2026-11-25：用户最新反馈手机仍一直加载，手机验收未通过。health.html 是完全无脚本的静态网络探针；其可达性不代表云端功能可用。

测试：`node tests/proxy.cjs`。真实线上 API 和 HTML 证据位于根工作区 `audit/2026-11-24/task02-same-origin-proxy.json`。手机最终复测待反馈，不能把电脑无痕浏览器成功当作手机成功。
