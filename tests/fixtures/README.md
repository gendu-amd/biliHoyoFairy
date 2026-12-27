# 离线测试样本

这些文件保留解析所需的字段和节点结构。名称、标识与统计量为测试数据。新增样本请裁剪并脱敏，移除账号信息、Cookie、私人名单、订阅地址和可识别的个人内容。

| 样本 | 主要用途 |
| --- | --- |
| 根目录 JSON | `tests/net.test.ts` 检查推荐、搜索、热门、排行榜、相关推荐和动态的数组路径与字段映射。新增 `FEED_HOOKS` 端点时补充对应样本。 |
| `html/home-feed-card.html` | 首页原生多层卡片，检查标题、作者、BV 号、统计和网格占位。 |
| `html/search-card.html` | 搜索页结构与搜索条件。 |
| `html/bewly-card.html` | BewlyCat 卡片与外层网格。浏览器用例还会构造开放 Shadow DOM 和共享容器，检查悬停与相邻卡片。 |

运行 `npm test` 验证解析与匹配。执行 `npm run build` 后用 `npm run test:browser` 检查界面和模拟账号操作。浏览器使用 [GM 替身](../../scripts/browser.mjs) 和独立存储，不连接真实账号。样本只能验证已记录的结构，站点现状另按[回归清单](../../docs/review/SMOKE-TEST.md)抽查。
