# MOWINK 05.1 验收工具

运行环境：Node 24.x、Python 3、Chrome；生产依赖按仓库 `package-lock.json`，验收工具的 Playwright 1.62.1 按 `deps/package-lock.json`。先在源码根目录执行：

```sh
npm ci
npm --prefix tools/frozen-ui/deps ci
export NODE_PATH="$PWD/tools/frozen-ui/deps/node_modules:$PWD/node_modules"
export PLAYWRIGHT_MODULE="$PWD/tools/frozen-ui/deps/node_modules/playwright"
```

这些脚本默认使用 macOS Chrome 路径；可设 FROZEN_CHROME 指向其他 Chrome/Chromium。FROZEN_PRIVATE_DIR 可指向本机存有已授权 issuer.key 的私有目录，禁止将该目录加入源码。FROZEN_DELIVERY_DIR 可覆盖交付输出目录。它们区分三类证据：真实 HTTPS 业务；隔离视觉/认证夹具；桌面 Chrome 视口。后两类不替代真实账号、真实短信或实体手机验收。

- `business.cjs`：15 组真实 A/B 与匿名场景，使用现有受控测试签发器、真实 API 和照片处理服务。测试生成的 PNG 是明确标记的测试文件，不声称是实地拍摄照片。只在已有授权测试项目运行。
- `navigation.cjs`：原有入口、登录拦截/返回、搜索、草稿、三个 Tab 的地球入口、设置预览与手机宽度操作。会创建明确标记的测试草稿并通过原接口删除。
- `empty-state-fixture.cjs`：4 个冻结空状态入口，隔离身份与空列表响应，仅证明原按钮导航绑定，不作为真实账号/数据验收。
- `auth-fixture.cjs`：隔离 SDK/验证码/人机验证控件的界面流程；不向真实短信服务发请求。
- `capture.cjs`：118 画板隔离渲染；保存原稿、实际、并排、未遮罩差异及本地坐标测量。先从交付的视觉 ZIP 提取 `reference` 至 `freeze-evidence/figma/reference`。
- `mobile-layout.cjs`：16 类布局 × 4 宽度 × 2 高度，共 128 组。只代表桌面浏览器布局，不代表实体手机软键盘/系统通知。
- `verify-deployment.cjs`：全部部署前端及原 `/h5/` 文件的实际 HTTP 字节和 SHA256 核对。
- `postflight.cjs`：真实所有权、自回应禁用、经授权的有公开回柬回应路径、浏览器返回与账号缓存隔离；FROZEN_CLEANUP=1 只通过原生命周期清理本轮明确标记数据。
- `back-cache.cjs`：真实 A/B 会话下，浏览器返回、取消、明确丢弃与退出后缓存隔离。FROZEN_LOCAL_MODULES=1 是部署前源码模块覆盖检查，不是线上部署证据；最终结果使用未覆盖的实际 HTTPS。
- `package-delivery.py`：从实际 Git 提交导出完整源码、证据、校验和与八项交付；不得将私有凭证加入 Git。
- `issue-credentials.py`：读取本机私有 `issuer.key`，签发既有 A/B 的一次性凭证，只写入 0600 私有文件。真实凭证不属于源码或交付包。
- `build-delivery.py`：汇总验收文档。`fonts.py` 为维护时可选的字体子集生成器，需要原始 OFL 字体输入和 FontTools；运行站点和复测直接使用已交付的 WOFF2，不需要重新生成字体。

本地视觉站：

```sh
FROZEN_VISUAL_FIXTURES=1 PORT=9241 FRONTEND_ORIGINS=http://127.0.0.1:9241 npm start
node tools/frozen-ui/capture.cjs
node tools/frozen-ui/mobile-layout.cjs
```

本地进程不包含真实照片校验签名密钥，因此真实上传验收指向现有授权 HTTPS 环境：

```sh
FROZEN_ORIGIN=https://wish-globe-public-read.onrender.com node tools/frozen-ui/business.cjs
node tools/frozen-ui/navigation.cjs
node tools/frozen-ui/auth-fixture.cjs
node tools/frozen-ui/verify-deployment.cjs
```

既有回归：`python3 tools/task046-regression.py freeze-evidence/regression`。209 项 SQL 状态矩阵来源 `tests/wish-state-r1.sql`，包含合成 Auth/session/Storage 元数据且最终回滚，不当作真实 JWT/照片证据。

真实手机步骤、受控入口及签发器到期时间见交付的 `06_Mobile_Device_Checklist.md`。不自动申请通知权限、不接付费服务、不发送未经用户主动操作的真实短信。

受控真实账号脚本请按顺序运行。为同一账号再次签发一次性凭证会使前一张尚未使用的凭证失效；不要同时运行 `business.cjs`、`navigation.cjs` 或 `postflight.cjs` 的同账号签发。A/B 是两个独立账号；同一个账号的一次性凭证只用于一次登录。
