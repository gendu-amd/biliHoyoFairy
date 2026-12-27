# 架构说明 · ARCHITECTURE

> 给**维护者/二次开发者**看的地图：项目怎么组织、数据怎么流、想改某功能该去哪个文件、怎么加新能力。
> 安装入口见 [README](../README.md)，详细操作见[使用指南](GUIDE.md)；贡献流程在 [CONTRIBUTING](../CONTRIBUTING.md)。

---

## 1. 过滤与账号操作

biliHoyoFairy 是一个过滤 B 站内容的用户脚本。源码是 **TypeScript 多模块**（`src/`），经 **esbuild 打包成单文件** `biliHoyoFairy.user.js`（仓库根，供 Tampermonkey 安装/自动更新）。

**两层过滤模型**：

1. **拦截层（主）**：`document-start` 时 hook `fetch`/`XHR`，在 B 站读取推荐 JSON 之前就把命中规则的项从数组里删掉 → 页面只渲染保留项（不重复请求原推荐接口）。
2. **DOM 兜底层（薄）**：`MutationObserver` 处理拦截层覆盖不到的（首屏 SSR、需联网取数的进阶维度、评论区），命中即安全隐藏。观察器同样在 `document-start` 就装（`scanner.ts`）——首页首屏是 SSR，卡片由解析器一张张吐出来，拦截层改 JSON 够不着，等 `DOMContentLoaded` 再扫它们早就绘制出来了（会先闪一下再消失）。
3. **同一套规则**：两层共用 `matchRule` + 维度注册表，数据源不同、判定一致。
4. **账号操作**先解析实际 UID，再确认写入。记录和操作目标分开管理。

```mermaid
flowchart TD
  N["推荐接口"] --> M["matchRule 本地规则"]
  D["DOM 与开放 Shadow DOM"] --> M
  M -->|接口命中| T["stats 当前路由的候选缓存"]
  M -->|DOM 命中| H["隐藏单卡或仅标记"]
  M -->|符合联网过滤条件| Q["api 合并查询、缓存、限速"]
  Q -->|版本、路由、节点、BV 仍有效| A["matchApi"]
  A -->|命中| H
  T --> R["targets 复核、解析、去重"]
  H -->|当前仍隐藏| R
  U["手动选择或名单导入"] --> R
  R --> C["chooseAccounts 逐人勾选"]
  C -->|确认且未失效| B["blacklist 串行请求"]
  B --> L["记录账号结果与本地状态"]
```

- NET 缓存保留逐视频判定输入，不能把同一作者的所有视频合为一个条目。放行 BV 只排除该视频，放行 UID 排除该作者。历史日志仅供查看和手动操作。
- 搜索豁免只影响当前查询的普通标题词。严格搜索、UP 规则和正则各自独立。切换路由或改动规则会撤销旧的视觉标记并重判。
- 同步删除时拿不到视频标签。联网回调会再查标签白名单，已从接口移除的视频需用 BV 或 UID 放行并刷新。
- 跨页规则按三方合并并同步，统计按相对上次同步的增量写回。GM 存储没有跨进程事务，无法保证完全同时写入同一键的原子性。

---

## 2. 目录结构（每个文件一句话职责）

```
src/
├─ main.ts              入口 bootstrap：装 hook、接线注入 seam、起 scanner、注册菜单（只装配，无业务逻辑）
├─ meta.js              UserScript 头部（@version 单一来源；esbuild 把它 prepend 到产物）
│
│  ── 基础模块──
├─ constants.ts         存储键 / DOM 标记属性 / 风控码 / 内置名单（AI机器人、广告正则）
├─ util.ts              纯工具：getCookie / parseDuration / parseCount / escapeHtml
├─ page.ts              按站点和路径识别页面，供搜索策略、右键菜单和运行状态共用。定位视频卡片及网格单元
├─ selectors.ts         ★B 站 DOM 选择器登记表（唯一来源；B 站改版只改这一个文件）
├─ events.ts            通过 emitRulesChanged 通知调用方重建匹配器
├─ presets.ts           预置规则库数据（PRESET_LIBRARY）
├─ shadow.ts            开放 shadowRoot 注册表（评论/卡片穿透用）
├─ gm.ts                GM_xmlhttpRequest 的唯一出口（超时兜底、单次结算，发送失败时返回 false）
├─ batch.ts             名单批量解析 parseNameList（文本或作者 JSON → UID 与名称）
├─ match/normalize.ts   文本归一 + 规则行编译 + 作用域关键词 + splitRuleInput（fuzzy 注入）
├─ match/t2s.ts         繁简归一字表
├─ search.ts           搜索词拆分与严格搜索判定
├─ rule-dims.ts        规则维度、命中原因、联网依赖与订阅能力
├─ subscriptions/parse.ts  订阅文本解析（JSON / uBlock 文本双格式）
├─ ui/hooks.ts          UI 回调注入桥（低层模块经它回调面板，避免 import 面板成环）
├─ ui/panel.styles.ts   面板 CSS（import 副作用注入，含暗色 @media）
├─ ui/confirm.ts        样式化确认/输入弹窗 confirmModal/promptModal（替代原生 confirm/prompt；零内部依赖）
│
│  ── L1~L3 状态 / 数据 / 副作用 ──
├─ config.ts            AppConfig 类型 + CONFIG 单例 + 存取/合并/导入导出（deepMerge 原型链防护）
├─ logging.ts           log / logErr / safe（错误边界）+ BADGE（传函数即惰性求值）
├─ health.ts            运行状态计数器 + filterStatus/healthReport/healthSummary（识别「静默失效」）
├─ cardinfo.ts          卡片信息抽取：DOM(extractCardInfo) 与接口(normFeedItem) 归一成同形 CardInfo
├─ stylehide.ts         整段样式隐藏：热搜榜 / 首页角标推广单卡（注入/移除一段 CSS）
├─ block-event.ts       统一视频、评论和账号操作的本页记录字段
├─ stats.ts             拦截计数 + 环形屏蔽记录 + setStatsListener（命中后回调 UI）
├─ subscriptions/store.ts   订阅缓存存取 + collectSubRules（汇总启用订阅）
├─ api.ts              接口层：风控熔断 riskGuard + 限速并发队列 + fetchView/Tags/Card
├─ match/engine.ts     ★匹配引擎：M/ruleVersion + 维度注册表 SYNC_DIMS/API_DIMS + matchRule/matchApi
├─ net.ts             ★拦截层：FEED_HOOKS + NET 管线 + filterFeedJson + fetch/XHR 钩子
│
│  ── L4~L5 领域 / DOM ──
├─ rules.ts             规则增删统一入口 addToList/removeFromList/pushUnique（改完发 events）
├─ subscriptions/refresh.ts  订阅刷新（联网拉取→解析→写缓存→发 events）
├─ comments.ts          评论区过滤：readCmt/matchComment（纯判定，可单测）+ 折叠/隐藏（DOM）
├─ dom.ts               DOM 兜底层：扫描/隐藏/审查标记/按需联网评估 + rescanAfterRuleChange（扫描**什么**）
├─ scanner.ts           ★扫描调度：document-start 起观察器 + 分阶段合批策略（扫描**何时**）
├─ rulehealth.ts        规则分析：规则集 × 持久化命中计数 → 过宽的 / 从没命中的（判死规则的三条自我约束见文件头）
├─ targets.ts           核验自动候选，反查 BV 和联合投稿人，按 UID 去重
├─ blacklist.ts         执行 relation/modify，区分新增、已存在、失败与未知，处理限速、停止和撤销
│
│  ── L6+ UI ──
├─ ui/local-actions.ts  本地增量写入、放行优先级与撤销检查。账号操作保留独立确认流程
├─ ui/account-result.ts  拉黑结果、失败原因、未处理与未知状态
├─ ui/icons.ts          面板图标
├─ ui/reason.ts         将内部命中原因转换为界面用语
├─ ui/toast.ts          角标 updateBadge + 轻提示 toast
├─ ui/field.ts          门面 → ui/field/{types,models,list,actions,controls}.ts
├─ ui/listfilter.ts     名单搜索的判定部分（纯函数：普通词=包含、/.../ =正则；与渲染分开以便单测）
├─ ui/menu.ts           门面 → ui/menu/{locate,context,hover,shared}.ts
├─ hide.ts              隐藏/恢复元素的唯一入口（内联 + 原值存档；文档级 CSS 到不了影子树）
└─ ui/panel/            设置面板
   ├─ index.ts          面板外壳：Tab 骨架 + 分区注册表 SECTIONS（数组顺序=显示顺序）+ 开关/重渲
   ├─ search.ts         设置与名单检索，使用字段模型匹配完整列表
   ├─ guides.ts         进阶、评论和名单的导航及生效条件
   ├─ quick-rule.ts     只读本地卡片样本，快速添加规则
   ├─ ctx.ts            分区契约 PanelSection/PanelCtx（叶子：不 import 任何 section，也不 import index）
   └─ sections/*.ts     按功能拆分：base / lists / advanced / comment / presets / regex-tester
                        / io / backups / name-list / subscriptions / batch-block / reset / health / rule-health / log / help
```

★ = 关键设计（匹配引擎、拦截层），改动前务必理解（见 §5 扩展点）。

---

## 3. 状态与跨页同步

- **配置**由 `config.ts` 读取和迁移。保存时对照本页基准、当前修改与最新存储做三方合并。保留已有对象和数组引用，使已绑定的面板控件继续写入正确位置。计数、命中统计和作者名称另存。
- **本地操作**经 `rules.ts` 保存并通知重扫。账号操作需要再次确认。批量拉黑按实际处理进度一次性追加 UID。名单发生删除后，旧的拉黑记录不能移除重新添加的规则。
- **订阅**按 URL 缓存。刷新时记录请求编号，回包只更新仍在配置且编号匹配的来源。超限或格式错误保留上次有效结果。空的 `rules` 对象表示明确清空。远端规则更新后重新匹配，只有同步状态变化时刷新订阅列表。
- **界面**由 `main.ts` 装配。运行中保留批量控制器和停止按钮，结束后重建名单，保留结果及导出操作。没有存储监听能力的管理器需要刷新页面才能看到其他标签页的改动。

## 4. 主要回调

| 函数 | 定义处 | 注册处 | 用途 |
| --- | --- | --- | --- |
| `setUidListListener` | `config.ts` | `blacklist.ts` | 逐次检查本地和远端删除，恢复备份时解除原有 UID 的撤销关联 |
| `installConfigSync` | `config.ts` | `main.ts` | 合并跨页通知后采纳配置、重扫并更新面板 |
| `installSubSync` | `subscriptions/store.ts` | `main.ts` | 订阅缓存变化时刷新规则与订阅界面 |
| `setRulesChangedHandler` | `events.ts` | `main.ts` → `rescanAfterRuleChange` | `rules`/`subscriptions` 改完配置只发事件，由 DOM 层重建规则+重扫。**断 dom↔rules 环。** |
| `setStatsListener` | `stats.ts` | `main.ts` → 更新角标 + 刷新面板 | `recordBlock` 记账后回调 UI，stats 不依赖 UI。 |
| `setPanelHooks` | `ui/hooks.ts` | `main.ts` → panel 的 openPanel/refreshPanelIfOpen | 角标点击/放行等低层动作能打开/刷新面板。 |
| `configureFuzzy` / `configureTradNorm` | `match/normalize.ts` | `match/engine.ts`（自身加载时） | 注入模糊匹配和繁简归一开关。**注意时序：必须在首次 buildMatchers 前绑定。** |
| `configureCardDetect` | `cardinfo.ts` | `main.ts` | 把 `hideAd` 开关注入卡片抽取，使 cardinfo 不依赖 config。 |

---

## 5. 扩展点

### 加一个过滤维度（本地，免联网）
改 `match/engine.ts` 的 `SYNC_DIMS` 数组，push 一条 `{ match: (i: CardInfo) => 命中原因 | null }`。`matchRule` 会自动按序短路调用——**这一处加完即在拦截层和 DOM 层同时生效**。

### 加一个过滤维度（需要读接口）
改 `match/engine.ts` 的 `API_DIMS`：`{ source, needs, active, match }`。`needs` 指明依赖哪个接口（tag/view/card），`active()` 决定是否真去拉取（省请求）。务必默认关闭、复用 `api.ts` 的缓存+限速。`apiNeeds`/`matchApi` 自动派生。

### 加一个预置规则
改 `presets.ts` 的 `PRESET_LIBRARY`，加一条 `{ cat, name, desc, rules: { 维度: [...] } }`。面板预置库自动出现。

### 加一个订阅可携带的维度
同步更新 `subscriptions/parse.ts` 中的维度、文本前缀和上限，核对 `config.exportSubscription`、面板标签与匹配器。增加兼容性、停用和导出往返测试。

### 加一个 feed 接口端点（拦截层覆盖新页面）
改 `net.ts` 的 `FEED_HOOKS`，加一条 `{ re: URL正则, get: (data) => 可过滤数组 }`。

### 加一个配置项
改 `config.ts`：`DEFAULT_CONFIG` 加默认值 + `AppConfig` 接口加字段。旧存档由 `deepMerge` 自动补默认，**纯新增字段无需写迁移、也不用升 `SCHEMA_VERSION`**。面板控件用 `ui/field.bindControl` 绑定。若属「高频后台数据」（每拦一次就变），加进 `config.STATS_FIELDS` 走独立存储键，别让计数器自增去重写全部规则。
只有当老存档需要被**改写**时（重命名字段、改变语义/单位）才升 `constants.SCHEMA_VERSION`，并在 `config.MIGRATIONS` 里加一步 `旧版本号 -> 改写函数`（迁移链会逐级执行到最新版）。

### 加一个面板分区
在 `ui/panel/sections/` 加一个文件，导出 `{ tab, render(host, ctx) }`（`tab` 取 `PANEL_TABS` 的 id），再把它加进 `ui/panel/index.ts` 的 `SECTIONS` 数组——**数组顺序即面板内的显示顺序**。分区只能 import `ctx.ts` 与更低层模块，**不要 import `index.ts` 或别的分区**（会成环）；需要整面板重渲染调 `ctx.rerender()`，需要「面板打开时刷新」用 `ui/hooks.refreshPanelIfOpen`。

### 加一个 B 站 DOM 选择器
一律加到 `selectors.ts`，业务模块从那里 import，别把选择器字面量写在业务代码里。注意：多个候选选择器有**优先级**时（先试 A 再试 B），必须逐个 `querySelector` 循环，不能 `join(',')`——那样返回的是文档序第一个而非优先级第一个。

`closest()` 有同一类陷阱，且更隐蔽：`el.closest('a, b')` 返回的是**最近的祖先**，不是「优先级最高的那个选择器」。`CELL_CONTAINERS`（网格格子定位）就踩过——首页真实结构是 `.container(display:grid) > .feed-card > .bili-feed-card > .bili-video-card`，网格项是外层 `.feed-card`，join 写法会停在更近的 `.bili-feed-card`，隐藏它之后 `.feed-card` 仍占着一个网格单元 → 屏蔽后留下空洞、后面的卡不补位。所以 `cellOf` 按 `CELL_CONTAINERS` 顺序（由外到内）逐个 `closest`；`tests/page.test.ts` 用一个手写的最小 DOM 替身锁住这个语义。

---

## 6. 「我要改 X，去哪」速查

| 想改的东西 | 去这里 |
|---|---|
| 某条规则怎么判命中 | `match/engine.ts`（SYNC_DIMS / API_DIMS）；文本匹配细节在 `match/normalize.ts` |
| 拦截哪些接口/页面 | `net.ts`（FEED_HOOKS） |
| 卡片信息怎么抠（标题/UP/UID…） | `cardinfo.ts` |
| 默认配置 / 配置结构 | `config.ts` |
| 设置面板长相/交互 | `ui/panel/sections/*.ts`（骨架与分区顺序在 `ui/panel/index.ts`；样式 `ui/panel.styles.ts`；列表字段组件 `ui/field.ts`） |
| B 站 DOM 选择器（改版失效） | `selectors.ts`（唯一来源） |
| 「脚本是不是失效了」自检 | `health.ts`（面板「工具 → 运行状态」+ 控制台首屏告警） |
| 右键菜单 / 悬停按钮 | `ui/menu.ts` |
| 单条及批量拉黑 | `targets.ts` 解析 → `ui/menu/shared.ts` 确认 → `blacklist.ts` 执行 |
| 评论区过滤 | `comments.ts` |
| 风控/限速 | `api.ts`（riskGuard、队列） |
| 预置词库 | `presets.ts` |
| 订阅格式/刷新 | `subscriptions/{parse,store,refresh}.ts` |
| 角标/提示文案 | `ui/toast.ts` |
| 启动顺序/事件接线 | `main.ts` |
| 什么时候扫描（首屏不闪 / 滚动节流） | `scanner.ts`（策略 `createScanScheduler` 可单测；扫描**内容**在 `dom.ts`） |
| 规则→原因串 / 原因串→规则 | `match/engine.ts` 的 `ruleKeyOf` / `locateRule`（两侧必须字节一致，`tests/rulehealth.test.ts` 守着） |
| 哪条规则过宽 / 从没命中 | `rulehealth.ts`（读 `CONFIG.ruleStats` × `enumerateRules()`） |
| 名单里搜某条规则 | `ui/listfilter.ts`（匹配语义）+ `ui/field.ts`（渲染；批量操作一律作用于筛出的集合） |

---

## 7. 类型与输入边界

TypeScript 启用 `strict`、`noUnusedLocals` 和 `noUnusedParameters`。面板静态节点通过 `ui/panel/ctx.ts` 的 `q<T>` 获取，缺失时抛出含选择器的错误。脚本管理器的 HTTP 请求通过 `gmRequest` 统一处理超时、中止和单次结算。外部响应进入匹配和名单逻辑前检查结构。

## 8. 构建与验证

使用 Node.js 24，运行 `npm ci` 和 `npm run verify`。测试流程、升级回放、性能和实站抽查见[回归清单](review/SMOKE-TEST.md)。源码在 `src/`，根目录用户脚本由构建产生。版本来自 `src/meta.js`，需与包清单、锁文件一致。构建在脚本尾部附加 [MIT 许可](../LICENSE)和[第三方声明](../THIRD-PARTY-NOTICES.txt)。

新增接口时补齐[测试样本](../tests/fixtures/README.md)。CI 在 PR 中检查相对主分支的版本增长，并校验产物漂移。发布流程见[贡献指南](../CONTRIBUTING.md#版本与发布)。

## 9. 不变量 / 红线

- **不要改 `constants.ts` 的 `STORE_KEY`**（会丢老用户本地配置）。
- 产物**始终输出仓库根**单文件，保 `@updateURL` 自动更新链路；不引入 CDN/远程运行时加载。
- 新增联网维度必须**默认关 + 缓存 + 限速**（防风控）。
- **缓存/存档有界**：API `view/tag/card` 缓存用 `util.capMapSet` 限容；`CONFIG.uidNames` 软上限 5000。任何会随会话无界增长的结构都要设上限。
- **DOM 观察器全量 `scanAll` 是有意为之**：单卡判定由 `PROCESSED` 短路，每批仅一次原生 `querySelectorAll`；增量化会牺牲 shadow/skeleton 覆盖，无 profiling 证据前不改。
- **确认对话框统一使用 `ui/confirm`**（单项使用 confirmModal，账号名单使用 chooseAccounts），不再用原生 `confirm()`；账号写/销毁类操作传 `danger:true`。新增确认入口请沿用，勿引回原生弹窗。
- **只有本次新增且操作编号仍有效的记录可撤销**。22120、失败、超时和重复撤销均不得发送解黑。确认后调用 `unblockUp`，仅成功时移除本次新增的本地视频 UID。原有本地规则、删除后重加的规则与评论规则保留。账号黑名单导入需逐页核对登录 UID，换号后不得写入部分名单。
- **自有 UI 配色集中在 `ui/panel.styles.ts`**：新增表面要同时给暗色（`@media prefers-color-scheme:dark`）覆盖，说明性文字保证 WCAG AA（≥4.5:1）。
- `@updateURL` 指向 main = 合入即发布；对外可见改动要 bump `meta.js` 的 `@version`，否则用户不会自动更新。
- 保留第三方来源、修改说明和随产物分发的许可文本。
- **安全红线**（0.0.6 起）：`@connect` 只声明已知域（B 站 + 常见 CDN），不留 `*`；配置**导出与导入都剔除 `NON_PORTABLE`**（尤其 `subscriptions`，防分享文件注入自动联网 URL）；订阅/导入的 `/正则/` 受 `MAX_REGEX_LEN` 长度限制，不能据此保证任意正则的执行时间。
- **不可信配置必须过 `sanitizeConfigInput`**（0.0.8 起）：导入路径按 `DEFAULT_CONFIG` 的形状清洗，未知键 / 类型不符的值 / 数组里的非字符串元素一律丢弃。它**只用于导入，不用于 `loadConfig`**——`DEFAULT_CONFIG.uidNames` 是 `{}`、`subscriptions` 是 `[]`，拿它们当类型参照会把用户已存的缓存与订阅全部清空。读取本地存档时先做结构迁移和 `validStoredConfig` 校验。若结构损坏，保留原文以便恢复。
- **账号写操作红线**：单条拉黑（右键/悬停）执行前必须二次确认；批量拉黑必须可停止、限速、风控自动退避；`doBlacklistMany` 批量本地屏蔽统一一次 `saveConfig+emitRulesChanged`（勿逐条重扫）。
