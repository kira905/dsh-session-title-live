# 变更记录

本文件只记**使用者能观察到**的变化（新增 / 修复 / 破坏性变更），倒序（最新在最上）。
版本号怎么定、发布前要跑什么，见 [`docs/RELEASING.md`](./docs/RELEASING.md)。

## [0.3.2] - 2026-11-09

### 修复（使用者可见）

- **宿主 API 变了不再拖崩 profile**：`apply` 先探测 `ctx.on` / `sessionTitle.register` /
  `sessionTitle.get` / `llm.stream` / `sessions.get`，缺哪个就打一行
  `[@kira905/dsh-session-title-live] 宿主缺 <API>（版本可能不匹配），本插件已跳过，不影响其它插件`，
  然后整插件 no-op（不注册 provider、不挂钩子、不装打标、不起自调度）。
  此前会直接抛 TypeError ⇒ 异常顺着插件加载链把**整个 profile** 拖下来。

### 影响面

宿主 API 齐全时行为与 0.3.1 完全一致（原有 121 条测试全绿，新增 `_test/test-fail-soft.mjs` 30 条）。
**无需迁移动作**。

## [0.3.1] - 2026-11-06

### 变更（使用者可见）

- **不再用 `peerDependencies` 声明宿主版本**，也不再带 `peerDependenciesMeta`。
  原因见 README「支持哪个版本的 DSH」：那句区间在每一个真实宿主上都会误报，纯噪音。
- 支持范围改为写在 README（DSH **0.2.x**），靠**运行时特性探测 + 降级**而不是靠包管理器卡版本。
- `engines.dsh` 同步放宽为 `>=0.2.0`。

### 影响面

装的时候不再出现 `missing peer @deepseek-ai/dsh` 这类警告；API 与行为无变化，**无需迁移动作**。

## [0.3.0] - 2026-11-06

### Added

- **主线名直写（可选）**：如果宿主侧有一份「会话 → 主线」账本，命中时会话标题**直接写成主线名**，
  既不猜、也不花一次标题模型调用。两条触发链（自调度 / 服务通路）都拦，避免一边写主线名、
  另一边又被自动摘要覆盖。默认 fail-open：账本不存在 / 损坏 / 同一会话命中两条不同名主线
  ⇒ 一律回落自动生成。账本格式（`<home>/mainline-ledger/_lines.json` + `_sids/<lineId>.jsonl`）
  与开关（`mainline.enabled` / `mainline.ledgerDir` / `mainline.home` / `mainline.cacheMs`）
  见 README「主线名直写」一节。新文件 `lib/mainline-title.js`（开发源 sha16 `d881ea50c06f0047`），
  配套单测 `_test/test-mainline-title.mjs`（开发源 sha16 `2b62660f7237ee98`，31 项）。
- **接力轴保留**：标题上除「状态轴」（`【运行】`/`【完成】`，本插件每轮重写）之外，还可以叠一层
  「接力轴」（`【续】`/`【已交接】`，由交接/接力脚本写入，本插件**只保留、从不自己写**）。
  此前单层剥前缀会把接力标记当状态前缀吃掉 ⇒ 交接来的会话**首个回合边界就丢轴**。
  轴词表可配：`marks.relayAxis`（默认 `["续","已交接"]`）；基名自带的方括号（如 `【跨机同步】X`）不受影响。

### Fixed

- **新主包上「取不到事件」不再伪装成「没有历史」**：主包某个版本把会话事件接口从
  `session.events` 换成 `session.snapshotEvents()`。旧实现直接读 `session.events`，
  拿到 `undefined` 后当空数组用 ⇒ 主题锚 / 已覆盖 seq / 打标依据**全部静默失效**（界面上看不出来）。
  现在两种接口都认，取不到时**显式告警**并按降级路径继续。开发源 sha16 `56751ea6168da1b1`。
- **标题生成请求不再带自定义成员 `scheduler`**：较新主包对该事件的 data 是严格 schema，
  多一个成员就可能让整份会话被拒收。通路归属（一条人类消息只发一条请求）改由进程内记账承载：
  写入侧不再写标记，读侧仍兼容老会话里已有的 `scheduler` 字段。
- **打标写回补齐依据 seq**：主包要求 provider 标题必须引用至少一条人类消息（
  「`messageSeqs` 为空 ⇔ 来源是 user」）。外部流程预置的标题（宿主改名写的 `messageSeqs: []`）
  照抄就会写出非法形态 ⇒ 现在退到事件流里最后一条人类消息；连人类消息都还没有时**宁可不打标**。
- **带接力轴的人工标题不再被误判成"人工改名"**：交接/接力脚本写标题走的是宿主改名接口
  （一律标 `source=user`），旧口径会把它们 pin 掉 ⇒ 状态前缀从此不再更新。现在按「前缀段是否带轴」区分。

### 兼容性

- 配置新增 `mainline` 段与 `marks.relayAxis`，**都是可选项**；不配 = 老行为（除上面列的修复）。
- 没有 `mainline-ledger` 账本的环境：本版行为与 0.2.7 一致（多花的只是那几处修复）。
- 与 0.2.7 相比无破坏性变更：导出符号只增不减（新增 `splitTitleAxes` / `titleRelayAxis` / `lastHumanSeqIn`）。

## [0.2.7] - 2026-11-03

### Fixed

- 🔴 **在 DSH 0.2.1 及以上版本上会让会话直接报错（严重）**：消息的 `source` 曾被写成
  `{ kind: 'plugin', plugin: 'dsh-session-title-live' }` —— 这是会话日志 **v4 已退役**的形态。
  v4 的准入校验**硬拒** `source.kind === 'plugin'`，而本插件写的 `session/title-llm-request`
  事件的 `messages` 恰好在那套校验的扫描列表里。后果是双重的：
  ① 事件落盘被拒 ⇒ 整个回合直接 error（使用者看到的是「执行 1–5 秒就 failed」）；
  ② 坏行留在日志里 ⇒ 界面「查看会话」读盘时报同一句
  `format v4 message requires a producer-owned source kind`。
  本插件是全局钩子（每轮人类消息后都会触发）⇒ **所有会话**都会中招，不是个别场景。
- 修复：`source` 改用主包白名单内的官方名 `{ kind: 'dsh-session-title-llm' }`
  （即 `RELEASED_SAME_NAME_PRODUCERS` 里的名字，v3→v4 迁移器同样原样保留）。
  新增导出常量 `OFFICIAL_TITLE_REQ_PLUGIN` 收口该字面量，避免再次散落。

### 升级建议

- **0.2.4 / 0.2.5 / 0.2.6 在 DSH 0.2.1 及以上都不要用**，请直接升到 0.2.7。
- 升级后**已经崩掉的旧会话不会自动恢复**（坏行已写进日志）：先整份备份 `sessions` 目录，
  再处置那批会话；新会话不受影响。

## [0.2.5] - 2026-10-20

### Added

- **本包现在声明 `dsh.bundle`，是「可安装」的 DSH 插件**：`package.json#dsh.bundle.patch = ./cordis.patch.yml`，
  仓库根新增 `cordis.patch.yml`（`insert`：`id: dsh-session-title-live` / `name: '@kira905/dsh-session-title-live'`）。
  此前本包**完全没有 `dsh` 段**（也没有 client 半），只能靠手工改 profile 的 `cordis.patch.yml` 挂载。
  现在 `dsh plugin --profile <name> add @kira905/dsh-session-title-live` 会把它作为 **profile 层**自动挂载。
  影响面 / 迁移动作：**已经手工 insert 过的现有安装别跟着再走 bundle 层**（同一条 id 撞
  `duplicate loader entry id`）；要么继续手工，要么先删手工条目再改走 bundle。
- `files` 补 `cordis.patch.yml`（保证 npm 包里带上它）。

### Changed

- `cordis.patch.yml.example` 改写为「**旧版 / 手动注册参考**」：删掉「本包没有 client 半、只能走手工 insert」
  这类**已被本版推翻的前提**，改为「正常走 bundle 层；手工 insert 只用于老宿主 / 手工拷贝安装」，
  其余 `config` 键全部保留。**选择改写而非删除**：它是唯一的「全部配置键」清单。
- 🔴 **bundle 层自带 `disable: session-title-llm`**：官方首轮 provider 与本插件注册**同一个 provider id**，
  两者同时挂载时后一个会报 `session-title provider "dsh-session-title-live" is already registered`
  且整条 entry 不激活（隔离实例 0.2.0-rc.2 实测，修前启动日志有 `1 entry did not activate`）。
  所以「关掉官方 provider」不是可选项，而是装本插件的必要动作；手工装时同样要加那一段 `disable`。
  想恢复官方 provider，在自己的 profile patch 层里覆盖即可（profile 层在 bundle 层之后生效）。
- 🔴 **顺带纠正一处语法错**：旧示例里的 `- disable:` + `- id:` 列表**不是** loader patch 的语法
  （宿主只认「`id` + `disabled: true`」这种针对单条的覆盖），实测被静默跳过，只在
  `--dump-config` 里留一行 `patch: id is required for non-insert patches` —— 也就是说**照着旧示例抄，
  官方 provider 其实从来没被关掉过**。本版 cordis patch、示例、README 全部改成正确写法。
- README（中英）安装段同步：手工装法保留 `disable` 段并说明原因。
- README（中英）第七节第 6 条「`bundles` 加载方式未实测」按本轮隔离实测结果更新。
- 宿主兼容区间、运行时行为**均无改动**。

## [0.2.4] - 2026-10-16

### Changed

- 🔴 **许可**：**自本版起为 `AGPL-3.0-only` + 商业授权（双许可）**。README「许可」段此前写的是「**当前状态：待拍板**」，本版改为**已定稿**并补**商业授权**段（`LICENSE` 与 `package.json#license` 不变）。⚠️ 术语必须读准：**AGPL 本身不禁商用**（AGPL / MIT / Apache 本身都不禁商用，AGPL 只要求**衍生作品也开源**）；「+ 商业授权」= **双许可** —— 「要么按 AGPL 衍生开源、要么取得商业授权」。已发布版本的旧授权**收不回**，变更只约束**未来版本**。
- **宿主兼容区间据实刷新 + 端到端实测**：`peerDependencies` 由 `>=0.1.1-rc.2 <0.2.0` 改为 **`>=0.2.0-rc.2 <0.3.0`**。依据 = **隔离实例（端口 3090，主包 `0.2.0-rc.2`）上的真装真跑**：装载面无 skip / 无 `failed to import`；**功能实证** = 在该实例上新建会话并发一条消息，会话标题被生成为 **`【完成】…`** —— `【完成】` 正是本插件的**回合状态标记**（本仓 `MARK_RE` 口径），证明 host 半在 `0.2.0-rc.2` 下真在工作。README 同步写明「**实测过的宿主版本**」与「**未实测不作承诺**」。
- **本轮无代码与行为改动**（推送内容为 `package.json` + `README.md` / `README.en.md` + 本文件）。

## [0.2.3] - 2026-10-12

### Changed

- **本轮文档更新（本次发版内容）**：新增**英文 README**（`README.en.md`，与中文 `README.md` 内容对等、章节 1:1）—— 补齐文档仓《发布说明》§4.8「组件仓 README 英文必备」的语言政策欠账（开源主档待办 24）；中文 README 顶部加英文版互链。本轮**无代码与行为改动**（推送内容为改动后的 `README.md` + 新增 `README.en.md`）。

## [0.2.2] - 2026-09-28

### Changed

- **本轮文档更新（本次发版内容）**：README 新增**「设计依据」节**（回链文档仓的具体章节，补齐文档仓 §4.2 / §4.3 规定的组件仓必备节）；「相关组件」互链节补入两件新发布的伴生组件。本轮**无代码与行为改动**（推送内容仅 `README.md`）。

## [0.2.1] - 2026-09-22

### Changed

- **本轮文档更新（本次发版内容）**：README 新增「相关组件」互链节（回链同系已发布组件）；「宿主版本兼容区间」按 2026-09-21 静态兼容性审计更新（未实测项已如实标注）。本轮**无代码与行为改动**（推送内容仅 `README.md`）。

## [0.2.0] - 2026-09-21（首个开源版）

这一版做的是**通用化**：把一份在私人环境里跑通的插件，抽成别人也能装、也能配的形态。
功能行为与 0.1.0 一致；变化集中在"可配置性"与"不许再出现本机痕迹"。

### Added

- **配置层**（`lib/config.js`）：全部参数可外置 —— 默认值 ⊕ `SESSION_TITLE_LIVE_CONFIG` 指向的
  JSON ⊕ 宿主 `cordis.patch.yml` 的 `config:` 三层合并；对象段深合并（只覆盖你写的键）；
  非法值清洗成默认值并打一条 warn，不会让插件起不来。
- **目录解析通用化**：`SESSION_TITLE_LIVE_HOME` > `DSH_HOME` > `~/.dsh`（`os.homedir()`），
  跨平台，源码里不再有任何机器路径。
- **状态前缀文案字典化**（`marks.prefix` / `marks.textToState` / `marks.baseFallback`）：
  前缀形状可换（例如 `[RUN]` / `[DONE]`）；识别表**自动合并**「本插件写出去的前缀」与
  「要识别的历史前缀」两个来源，因此自定义形状的前缀不会被叠层。
- **提示词可定制**：内置系统提示词可整体覆盖（`systemPrompt`），引导句可配（`promptIntro`），
  标题落盘字节上限可配（`maxTitleBytes`，默认 80）。
- **活开关泛化**：可指向任意形状相同的 JSON 开关文件（默认 `<home>/dsh-session-title-live.json`；
  也支持顶层 `{ "enabled": false }` 简写）+ 环境变量 `SESSION_TITLE_LIVE_DISABLED=1` 立即停；
  恢复提示可配，不再指向某个具体命令行工具。
- **验证脚本三件**：
  - `scripts/verify-source.mjs`：语法 + 配置层真实行为 + 脱敏扫描（本机标识由 `BUILD_*` 注入）；
  - `scripts/test-e2e.mjs`：干净临时路径 + 一份**非默认**配置 + 假宿主跑完整流程；
  - `scripts/verify-live.mjs`：对运行中的真实例做**只读**核对（协议常量是否过时、事件形状是否还成立）。
- **合规件**：`README.md` / `CHANGELOG.md` / `docs/RELEASING.md` / `LICENSE`。
- **脱敏扫描支持"内部专有名"注入**（`BUILD_INTERNAL_TERMS`）：内部组件名与项目代号**没有可枚举的
  形态**（不是 id、不是路径、不是称呼），只有从发布环境注入才拦得住 —— 它挡的正是"测试样本或注释里
  顺手写了自己环境里的举例"这一类残留。

### Changed

- 主包协议常量（事件名 / 服务名）改为本包内联的 `lib/host-protocol.js`：单文件、只需核对一处，
  不再依赖任何外部"宿主适配层"文件。
- 注释与文案全面去个人化：称谓、机器名、用户名、路径、会话 id、内部编号一律移除。
- 事件 / 服务的裸字面量全部收敛到 `EV.*` / `SVC.*`。
- **脱敏扫描器不再内置任何私人称呼**：规则表里原本硬编码了若干私人自称 —— 那等于把要藏的东西
  写进要发布的源码（扫描器自身也会进公开仓）。现在这一类改由 `BUILD_PERSONAL_TERMS` 注入
  （与机器名 / 用户名同一条通道），扫描器源码内零真实标识。
  **代价（发布前必读）**：不注入时这一类不会再被自动拦 ⇒ 发布前**必须**带上该变量再跑一遍
  （`docs/RELEASING.md` 检查单已写明）。

### Fixed

- **自定义前缀形状会被叠层**：若把 `marks.prefix` 配成 `[RUN]` 这类形状，而识别字典仍是
  `【运行】…`（默认值），上一轮写出的 `[RUN]` 认不出来 → 下一轮标题会变成 `[DONE][RUN]base`。
  现在识别表同时收 `prefix` 的字面值，不再叠层。
- **测试样本与注释里的"语义级专有名"残留**：形态规则拦不住内部组件名、内部任务编号、私人对话样本
  （它们既不是路径也不是 id）。已逐处换成中性样本，并给扫描器补上 `BUILD_INTERNAL_TERMS` 注入项，
  使这一类在后续改动里可被自动拦住。

### Breaking

- **活开关真相源变了**：默认开关文件名从"某个自定义自治文件"改为 `<home>/dsh-session-title-live.json`。
  迁移：把 `killSwitch.file` 指到你原来的文件（结构相同即可），或直接删掉旧文件（缺文件 = 继续工作）。
- `killSwitchPath()` 无参调用不再读 `BUTLER_DSH_HOME`，改为
  `SESSION_TITLE_LIVE_HOME` > `DSH_HOME` > `~/.dsh`。
- `parseKillSwitch(text)` 新增第二个可选参数 `moduleId`（默认 `session-title-live`，与旧行为一致）。
