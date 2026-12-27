# biliHoyoFairy · B 站内容过滤

按关键词或 UP 主隐藏不想看的视频，过滤评论和推广卡片。**本地屏蔽不影响 B 站账号。**

[![安装脚本](https://img.shields.io/badge/Tampermonkey-安装脚本-c72d60?style=for-the-badge)](https://raw.githubusercontent.com/gendu-amd/biliHoyoFairy/main/biliHoyoFairy.user.js)　[Greasy Fork](https://greasyfork.org/zh-CN/scripts/582873) · [使用指南](docs/GUIDE.md) · [反馈问题](https://github.com/gendu-amd/biliHoyoFairy/issues)

![搜索「鸣潮」时，审查模式在视频卡片上标出命中原因，右侧面板显示最近拦截](docs/images/comparison.png)

这次搜索「鸣潮」共识别 42 张卡片，**38 张标题命中「鸣潮」**。审查模式会标记命中项，关闭审查模式后会直接隐藏。

[添加规则前](docs/images/before.png) · [查看实际屏蔽效果](docs/images/filtered.png)

## 快速开始

1. 安装 [Tampermonkey](https://www.tampermonkey.net/)，按提示启用用户脚本。选择上方任一来源安装脚本，只装一份即可。
2. 刷新 B 站页面，点右下角的脚本角标，打开「基础 → 添加规则」。
3. 选「屏蔽标题关键词」，输入 `鸣潮`，查看匹配示例后点「添加」。

**想找回某个视频？** 在「基础 → 最近拦截」点「只放行此视频」，其他规则照常生效。

![输入普通关键词预览匹配结果，从最近拦截放行单个视频](docs/images/workflow.png)

## 还可以做什么

- **屏蔽视频或 UP 主**　右键点击视频卡片，可以只隐藏一次、持续屏蔽该视频，或屏蔽这位作者。
- **单独过滤评论**　在「评论」中设置关键词和名单，和视频规则分开管理。
- **使用现成规则**　浏览预置规则，或[订阅可信来源](docs/GUIDE.md#名单订阅和备份)。白名单优先于屏蔽规则。

![按名称或 UID 管理视频名单，按等级、字数等条件单独过滤评论](docs/images/lists.png)

支持首页、热门、排行榜、搜索、播放页推荐、动态和评论区。截图来自 B 站公开搜索页和脚本实际面板，规则与名单仅作演示。

## 隐私与账号

普通关键词和 UID 在本地匹配。启用联网过滤会按需查询 B 站，订阅会访问你填写的网址。**只有确认拉黑后，脚本才会写入 B 站账号黑名单。** [了解联网和撤销范围](docs/GUIDE.md#联网与账号操作)

[常见问题](docs/GUIDE.md#常见问题) · [规则写法](docs/GUIDE.md#规则写法) · [更新日志](CHANGELOG.md) · [贡献指南](CONTRIBUTING.md) · [MIT 许可](LICENSE)

<details>
<summary>致谢与第三方许可</summary>

感谢 [mikodream 的 PR #2](https://github.com/gendu-amd/biliHoyoFairy/pull/2) 提供首页推广卡过滤方案。

设计调研并借鉴了 [tjxwork 的多维过滤脚本](https://greasyfork.org/zh-CN/scripts/481629)、[festoney8/bilibili-cleaner](https://github.com/festoney8/bilibili-cleaner)、[codertesla/bilibili-1-click-blocker](https://github.com/codertesla/bilibili-1-click-blocker)、[nanatuo/bilibili-blocker](https://github.com/nanatuo/bilibili-blocker) 与 [tjsky/TabulaBili](https://github.com/tjsky/TabulaBili)。

繁简对照表来自 [OpenCC](https://github.com/BYVoid/OpenCC) 的 `TSCharacters.txt`（Apache-2.0），已筛选单字映射，多候选取首项。详见[第三方许可与修改说明](THIRD-PARTY-NOTICES.txt)。仅在开启「繁简归一」时使用。

</details>
