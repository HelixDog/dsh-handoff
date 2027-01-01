# 交接单（公开 Beta）

给 DeepSeek Harness 用的交接单插件，目前是 `v0.1.0-beta.8` 公开 Beta。

## 当前已经验证

- **文件夹选择器修复（beta.8）**：修复 DSH 0.4 客户端在 `uiWorkspace` 服务晚于插件就绪时，“选择文件夹…”首次加载被禁用、点击无反应的问题。`client.js` 改为在点击时解析 `uiWorkspace` 并调用 `pickDirectory()`；服务确实不可用时给出中文提示，仍可手动填写完整路径。自动化测试覆盖“懒解析、晚到服务可选、不可用时报中文错误”。隔离 DSH 0.4.0-rc.2 Web 实例实测：首次加载（未重载插件）按钮可用；点击后 DSH 启动独立原生选择器窗口，选择后路径回填到输入框；取消后按钮恢复、设置不变；保存配置后读取 2 条合成交接单。`host-smoke` 仍不覆盖这些界面步骤。
- **DSH 0.4.0-rc.2 适配（beta.7，历史记录）**：`engines.dsh` 为 `^0.4.0-rc.2`；`/handoff` 的真实库/演示两条路径都会在 `agent.followup` 消息里带上非空 `id` 与 `role: 'user'`（DSH 0.4 的 `UserMessage` 校验要求；缺 `id` 的消息在 0.4 上不符合数据契约）。在隔离 DSH_HOME、隔离 web profile、独立 DATA_DIR 和合成测试库中实测：插件加载无兼容性拒绝；未登录 `/handoff/api/health` 返回 401、登录后 200；面板、4 个工具与系统提示段均出现；`/handoff` 由模型完整走通 `handoff_library_read → handoff_library_save`（记录 `source: handoff`、revision 变化、`updatedVia: handoff`）；读取/保存/409/备份/恢复/归档/恢复归档/索引/搜索/历史/同步均通过；重启后状态保持；**在隔离 profile 清单中移除再加回插件后**，接口从 404 恢复为 401/200、侧栏入口消失后恢复。**实机验收的当前支持版本是 Windows + DSH 0.4.0-rc.2；DSH 0.3.x 不在本版本支持范围。**
- **通过 DSH 插件管理停用/启用（M1 收尾 C5）**：在 DSH 插件页实际点击“停用插件”后状态为“已关闭”、API 返回 404、刷新后侧栏入口消失；点击“启用插件”后状态为“运行中”、API 401/200、侧栏入口与面板恢复，数据哈希未变（隔离环境及合成测试库）。
- 左侧导航出现“交接单”入口，点击后打开面板。
- **首次打开的费用提醒**：弹出 `/handoff` 可能消耗 token 的提示，并说明本机操作不调用模型；可勾选“此后不再显示”，页脚可随时“重新显示费用提醒”。
- **配置引导**：面板右上角“配置目录”显示当前目录；有效目录下提供“更改目录”，点击会展开编辑区并尝试打开 DSH 原生文件夹选择器（服务在点击时解析；不可用时给出提示）。编辑区里也有“选择文件夹…”并支持手动输入。保存前验证路径、文件夹、`_index.md` 和“## 话题清单”，通过后写入 `settings.json` 并切换真实列表。旧设置会备份到 `library-settings-backups/`（最多 5 份）。
- **对话开头按需读取**：配置的交接单目录有效（存在 `_index.md`）时，插件通过 `ctx.systemPrompt.section` 提供一条开头阅读规则和当前总目录的完整路径：用户第一句话提到已有长期话题，或说「继续」「上次」「交接单」时，先用 `read` 工具读 `_index.md`，再按目录只读对应话题，其它话题不读；对不上号就先问是哪个话题；明显是新问题或闲聊就不读，不确定就先读目录确认。插件不主动读取或注入交接单正文；该规则不再需要写在个人 `AGENTS.md` 中。未配置有效目录时提示段为空。
- 面板读取真实交接单：序号、名称、简述、关键词、最后更新时间、最后更新对话。
- 真实交接单可在面板编辑标题、内容简述、关键词和 Markdown 正文；保存前会备份旧版（每份最多 3 个备份），并检查并发冲突；保存会更新 `_index.md` 的现状、时间、关键词和顶部“最后更新”。
- **跨窗口/外部编辑自动同步**：Host 监听当前交接单目录的 `*.md` 文件和插件数据目录的 `settings.json`、`library-archive.json`、`library-state.json`，用带登录态与同源校验的长轮询接口 `GET /handoff/api/watch?since=<version>` 唤醒面板；面板收到变化后立即重读。正在编辑的那份若 revision 变了，会提示“被其他窗口或外部程序改过”，并提供“载入最新版本”按钮（不会自动丢掉本地修改，也不会用旧版本覆盖）。窗口重获焦点时也会立即检查；旧版 Host 没有 `/watch` 时回退到 10 秒轮询。
- **DSH 0.3.0-rc.4 适配（beta.6，历史记录）**：修复 Host 在网站服务还没就绪时只同步检查一次、导致 `/handoff/api` 没有注册（面板显示“读取失败：HTTP 404”）的问题。现在通过 `ctx.inject(['webServer'], …)` 等 `webServer` 变成可用状态后再注册接口，并在这个服务重启时自动重新挂载、插件卸载时自动撤下。
- 跨窗口同步已实机验收（2026-12-17，Windows + DSH 0.3.0-rc.2，临时库副本）：面板显示“实时同步中”；外部改 `_index.md` 后约 3 秒内列表自动更新；编辑中外部改正文约 2 秒内出现冲突提示，可“载入最新版本”；旧版本保存仍被 409 拒绝；测完恢复真实库后逐文件哈希与冷备一致。
- 备份面板可查看、预览、对比当前、恢复（恢复前先备份当前版本）和撤销上一步；对比显示标题/简述/关键词前后值及正文逐行增删。
- 30 天未更新自动归档（启动时和每小时检查）、手动归档；归档区可恢复。归档只移出 `_index.md` 的活跃行，不删除正文；恢复归档保留原更新时间，并用 `reactivatedAt` 重新计算 30 天。
- 顶部工具条：全文搜索（活条目正文 + 归档元数据）、关键词/标签筛选；“操作历史”读取事件日志（含 `/handoff`、保存、恢复、归档、索引重建、切换目录）；“索引校验”检查缺失/重复/失效/已归档仍活跃等索引问题，并可重新生成索引（旧索引备份最多 10 份）。
- 标签栏和每条卡片下的标签默认折叠为一行，可“展开全部 / 收起”。
- 在对话里用 `/handoff 话题名` 可让当前模型读取真实交接单、重写标题/简述/正文并保存；首次指定后同一对话会记住目标。更新会记录最后对话标题。
- 没配置真实目录时，面板保留隔离的演示条目和演示 `/handoff` 路径。

## 测试与发布准备

- 仓库自带 `tests/library.test.mjs`（15 项）：只使用系统临时目录和合成交接单，不读取个人数据。覆盖编辑/冲突、备份/对比/恢复、归档、索引校验/重建、搜索/历史、配置引导、客户端文件夹选择器懒解析、跨窗口同步、开头阅读提示、`webServer` 晚就绪时的路由注册/卸载、安全边界和 `/handoff` 中间层。
- 宿主兼容性冒烟测试 `scripts/host-smoke.mjs`（15 项之外的独立脚本，`npm run smoke:host`）：在临时 DSH_HOME + 官方 web 模板 profile + 合成测试库 + 独立 DATA_DIR 下启动真实 DSH 0.4 Web 实例并跑插件 HTTP API 全流程（加载、401/200、读写、409、备份、恢复、归档、索引、搜索、历史、同步、重启）。需要 `DSH_NODE_EXECUTABLE` 与 `DSH_INSTALL_DIR`，不需要模型和 API key，不读取真实数据。**不会自动验证**面板 UI 显示、原生确认框、文件夹选择器的实际界面和模型驱动的 `/handoff` 闭环；这几项按下面的验收清单人工验证。
- 执行 `npm test`（Node.js 24）可运行全部测试；GitHub Actions 在 Ubuntu 和 Windows 上自动运行。2027-01-01 的 beta.8 提交上，两个平台 Node 24 的 `npm test` 均实际通过；本地 Node 24 为 15/15 + 宿主冒烟 31/31，Node 26 为 15/15。
- 干净 profile 与 ZIP：beta.8 的 GitHub ZIP 解压包（15 个文件）已核对完整，并在全新隔离 profile 中以本地 `link:` 加载；接口未登录 401、登录后 200、读取 2 条合成交接单、归档 0 条。**官方 `dsh plugin ... add` 的 pnpm 安装链路在本机未通过**（本机 pnpm 报 `pnpm is not installed for this Node.js version.`；临时 pnpm 12 报 `ERR_PNPM_STORE_DIR_OPEN_OPERATION_LOCK ... 拒绝访问`），官方安装器/升级流程待在有可用 pnpm 的环境补验。
- 安全边界：索引文件名只接受库内普通 `.md`；拒绝 `../`、子目录和 `_index.md`；简述不能换行或包含 ` | `；关键词不能含竖线；备份名与归档记录均有校验；面板 API 需 DSH 登录态并检查同源。

## 当前限制

- 来源对话跳转、npm 发布、更多 DSH 版本/系统适配尚未完成；目前只在 Windows 上实测（当前支持 DSH 0.4.0-rc.2：隔离环境 M1 验收；更早的 0.3.0-rc.2 全功能验收与 0.3.0-rc.4 回归属于历史记录，0.3.x 不在本版支持范围）。0.4.x 的更晚版本未验证。
- 如果设置了 `DSH_HANDOFF_LIBRARY` 环境变量，它会覆盖面板里的目录配置。
- 运行数据在用户自己的 `~/.dsh/handoff`（可用 `DSH_HANDOFF_DATA_DIR` 覆盖），不在仓库里。
- `/handoff` 会让当前模型读取目标交接单全文，可能把其中的敏感信息交给已配置的模型提供方。
- 官方“添加插件”安装/升级依赖可用的 pnpm；本机 pnpm 不可用，因此该链路未完成验收（beta.8）。
- 不依赖、也不修改 `AGENTS.md`。

完整说明和安装步骤见仓库的 README。

## 宿主升级后的实机验收清单（人工）

自动化覆盖不到或需要在真实界面确认的部分：

1. 打开左侧“交接单”，面板显示真实库列表、标签、搜索按钮与“实时同步中”，无“读取失败”提示。
2. 编辑一份测试条目并保存：正文、`_index.md` 对应行与时间更新，来源显示面板编辑。
3. 打开“备份”：能查看、对比、恢复；原生确认框能正常弹出并生效。
4. 点“配置目录”：原生文件夹选择器能打开并回填路径（或当前 DSH 确实不提供时给出提示）。
5. 新开对话，确认系统提示出现交接单开头按需阅读段；工具表出现 `handoff_library_read`、`handoff_library_save`（以及演示工具）。
6. 在隔离测试库的会话里输入 `/handoff alpha`：命令入队，模型调用读取/保存工具，界面与事件日志显示 `source: handoff` 且 revision 变化。
7. 在另一个窗口或外部程序修改测试库文件：打开的面板自动刷新；正在编辑的条目提示冲突并可“载入最新版本”。
8. 重启 DSH 后插件仍加载，历史会话能正常打开，测试数据未被破坏。

### 升级 DSH 后需要重新检查的接口

`ctx.inject(['webServer'])` 与 `webServer.register({ kind, path, auth: 'required', handler })`；`ctx.tools.register` 的工具定义（`parameters`、`output.schema`、`output.render`、`execute(args, exec)` 与 `exec.agent`）；`ctx.commands.register` 的定义与返回值形状、`rawInput`/`agent` 字段；`agent.followup` 的 `UserMessage` 必填字段（`id`、`role`、`content`、`source`）与会话消息加载校验；`ctx.systemPrompt.section` 字段与 `getSectionOrder('DELIVERABLE_FILE_REFERENCES')`；`sessionTitle.get(session)` 的快照形状；Client 的 `dsh.client` 清单、`ctx.slots.inject/register` 的 `main`（keyed）与 `sidebar.panellist`（list）slot，以及 `uiWorkspace.pickDirectory()`。官方升级指引位于安装内的 `dsh/docs/upgrade-guide/`。
