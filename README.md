# 大模型产业与技术雷达

静态 HTML + JSON，浏览页面无需构建或安装依赖。当前数据为导入样例，尚未独立核实，未接入采集程序。

## 查看

- 通过 HTTP 访问项目根目录。可以用 `python -m http.server 8765 --bind 127.0.0.1` 启动本地预览，打开 http://127.0.0.1:8765/ 。
- 双击 `index.html` 可选择整个 `data` 目录，或导入一个完整的 1.x `radar.json`。只在本机读取。旧的两文件部署在摘要返回 404 时也能读取旧 JSON。
- 首页保留国内外厂商、分类数量、重点动态、榜首和模型名称全览。按 `/` 搜索，`#names` 打开全名视图，`#model/117` 直接打开模型详情。
- 动态流首批 50 条，时间线首批 7 个有记录的日期，继续加载可看更早内容。筛选和搜索覆盖完整索引。模型详情和周简报按相关月份查索引，再加载命中的日文件。
- 右上角下载菜单和「部署说明」可导出完整 JSON。导出会临时合并所有归档，包含历史榜单和价格。不需要把导出文件放回站点。
- Hugging Face、Arena、GitHub 保留手动直连刷新，失败时保留原有榜单。关注、自建和隐藏的模型仍存在本机 localStorage。下载的文件不含本机修改或临时刷新结果。

## Agent 观察列表与榜单

- 顶部导航与总览的「Agent 与产品」都打开 `#agents`。按策划、研发、美术与制作、测试、运营、发行推广和游戏运行时筛选，也可以搜名称、别名、厂商、角色或交付物。产品可涉及多个环节，因此各环节数量会有重叠。
- 从卡片、榜单、搜索或关注进入详情。链接格式为 `#agent/产品ID`，例如 `#agent/unity-assistant`。点击「关注」将产品加入本机个人列表。「3DGameAgentBench」筛选参评工具，「游戏专项」筛选引擎助手、游戏创作、测试和运行时工具。
- 在 `data/catalog.json` 的 products 中维护 summary（简介）、targetUsers（角色）、gameStages（环节）、gameApplications（按环节存放 task 和 deliverable）和 validationTip（验收建议）。游戏应用为选型建议，公开榜单成绩单独展示。资料来源与核对日期记录在 url 和 sourceCheckedOn。索引构建时会校验游戏用例与环节是否一致。
- 总览分布表的 Agent 列在「全部」状态下合计 Agent 模型和已补充来源且关联现有厂商的产品。权重筛选、展开模型名、厂商矩阵和模型库只统计模型。独立团队的产品仍可从「Agent 与产品」访问。
- 榜单目录直接使用摘要。链接格式为 `#board/榜单ID`，例如 `#board/gamebench`。单榜详情按清单取所需批次，浏览器临时刷新产生的 GitHub 搜索榜单需在当前会话中查看。
- [3DGameAgentBench 论文](https://arxiv.org/abs/2612.41291)和[官方 v1.0 分数文件](https://github.com/3DGameAgentBench/3DGameAgentBench.github.io/blob/8e111b6fb8e0e6a4ac86c7b1023a0a1373f4ada5/assets/data/leaderboard-1.0.json)提供 25 组模型与 Agent 组合。按 overall 降序排列，同分并列。早期和末轮列来自 earlierModule 和 finalModule。原始工具名保留在 details.harness，界面以 productId 关联产品显示名称。只对名称完全匹配或仅空格、连字符及大小写不同的模型建立档案链接。
- 每个产品的 url 和 sourceCheckedOn 记录此次资料核对的出处与日期。原有未核对样例单独标注。游戏环节是建议用途，未做实测。榜单定义的 title、provider、description、icon 用于卡片展示。更新榜单和产品后按下方命令重建数据。周简报依动态来源时间确定窗口，独立更新榜单不会改变简报范围。

## 更新数据

后续只编辑下列源文件。文件和 ID 保持稳定，文件使用 UTF-8，日期使用 YYYY-MM-DD。各归档文件是 1.x 对应表的数组，不要把同一 ID 的记录重复写入不同文件。

| 文件 | 编辑内容 |
| --- | --- |
| `data/catalog.json` | 厂商、模型、版本、产品、来源、榜单定义、字典等。同步维护 meta.snapshotAt 和 sourceStatus |
| `data/events/YYYY-MM-DD.json` | 动态，优先按 observedOn，其次按 publishedOn。仅有生效日的记录保留所在归档日，首次迁移使用快照日 |
| `data/boards/YYYY-MM-DD.json` | 按 batchAt 转北京时间归档，同日可有多个完整批次。每个分榜按时间选最新批次 |
| `data/pricing/YYYY-MM.json` | 价格按 observedOn 的月份归档，保留原生效日期 |

在项目根目录使用 Node.js 18 或更高版本，无需 npm 安装。每次修改共享数据后运行以下命令。

```sh
node tools/radar.mjs build
node tools/radar.mjs check
```

`build` 会读入源文件，按日期重新归档、压紧 JSON 并更新变化的文件。请先保存编辑，避免多人同时写同一目录。更正日期时更新原记录即可。首次从旧版另行迁移可在没有 data 目录的新副本执行 `node tools/radar.mjs migrate 路径/radar.json`。当前项目已经迁移，无需重复运行。

以下文件由工具管理，不能作为共享资料的编辑入口。

- `overview.json` 是首屏和厂商矩阵的摘要。页面加载时只请求这一份业务数据。
- `manifest.json` 列出各分片的路径、字节数、SHA-256、版本和定位信息。页面核对版本与长度，在 HTTPS 或 localhost 等支持 Web Crypto 的环境中还会核对分片哈希。
- `index/YYYY-MM.json` 保存显示月份的筛选及定位信息，`search/YYYY-MM.json` 保存按关键词检索的文本。动态流和时间线取全期轻量索引，关键词搜索首次使用会取全期检索文本。归档日期可与展示日期不同。
- `legacy-order.json` 只用于恢复迁移前的记录顺序。新增记录不需要修改此文件。不要移除旧数据中保留的 raw 审计字段。

## 容量保护与发布

- 单个文件超过 5 MiB 时警告。归档及月索引达到 20 MiB 时，构建按完整记录拆分为同名文件和 `.002.json`、`.003.json` 等。单条记录、单个榜单批次、基础库或其他不可分文件达到 20 MiB 会报错停止。请精简超大字段或拆小批次再构建。
- 按项目目录保守计算总量，排除 .git。达到 800 MB 时警告，达到 1 GB 时停止。历史归档需另行迁出，工具不会按年限自动删除记录。
- `check` 只校验，不重写。索引过期、文件超限或主要 ID 引用错误时返回非零退出码。若有未通过的变更，请勿发布。
- 可选的本地提交钩子位于 `.githooks/pre-commit`。在以本项目为根目录的 Git 仓库中，确认没有需要保留的其他 hooksPath 设置，且 Git 可调用 node 后，执行 `git config --local core.hooksPath .githooks`。在 macOS 或 Linux 上需要给脚本设置执行权限。每份克隆需要单独启用。钩子会检查暂存的文件大小，要求数据与构建工具已完整暂存，再校验文件内容。网页直接上传不会执行钩子。
- GitHub Pages 部署时保持 `index.html` 和整个 `data/` 在同一层级，一次发布全部变更。网站可读取所有分片，请确认资料适合站点的访问范围。仓库可保留工具及 .gitattributes，后者可防止换行转换使校验失效。
