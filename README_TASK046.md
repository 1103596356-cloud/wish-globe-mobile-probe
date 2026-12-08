# 某刻 MOWINK · Task04.6交付索引

先阅读《任务04.6_最终验收报告.md》，再检查产品规则、API文档、OpenAPI、逐屏映射、兼容性与剩余事项。提交独立验收；未开始任务05、未宣布公开上线。

测试入口：https://wish-globe-public-read.onrender.com/wishes.html

- API机器契约：openapi-v1.0.json，合成例子API响应示例.json。
- 单测：npm ci（Node24，锁定Sharp0.35.5），npm test；完整回归见tools/任务04.6_测试运行说明.md。
- 真实浏览器会话只在本机.local-private，禁止加入Git/交付包。
- 实际部署/迁移版本见交付包audit/2026-12-08/task046/release.json，提交后生成，不嵌入其自身Git SHA。
- 紧急安全暂停只保留数据与门禁，见supabase/rollback/task046-safe-pause.sql；不盲删列或恢复已删除愿望。

GitHub Render仓库以服务源码为根（server.cjs、lib、supabase）；本地完整交付包保留sites/task02-public-access与sites/mvp-backend-test-01/supabase规范目录，两个映射在本轮变更文件清单写明。完整ZIP包含全部相关源文件、测试、工具、证据和逐文件SHA-256，不包含node_modules/令牌/私人照片。
