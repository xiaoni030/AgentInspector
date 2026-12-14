# AgentInspector · AI 验收官

**Check what an AI actually changed in Excel and Word.** Use the offline HTML app or JSON CLI, or connect a local MCP server to Codex or Claude Code. Snapshot the original before editing and check each revision against the same rules.

只让 AI 修改数量，它是否也动了单价？把原稿、交付稿和要求交给 AgentInspector，逐条核对实际结果。验收引擎无需账号、模型或 Office。

**v0.2.0** 新增 [MCP 接入和快照复验](#mcp)。用 Node.js 22+ 运行 `npm ci` 和 `npm run demo`，可看到 Word 示例先因发布日期被误改而失败，修复后通过。示例只在临时目录操作虚构文件。

![内置 Excel 示例的验收报告](preview.png)

## 体验一下

下载 [AgentInspector.html](https://github.com/xiaoni030/AgentInspector/raw/refs/heads/main/AgentInspector.html)，用桌面版 Chrome 或 Edge 打开。也可以下载整个仓库并解压，双击同名文件。选择「试用 Excel 示例」即可看到数量改对、单价被改以及公式被覆盖的情况。示例使用虚构数据。

1. 选取原始文件和修改后文件。若工具会覆盖原件，先另存备份，或在修改前选好原件并保持页面打开。内存快照不能用于恢复文件。
2. 使用下列固定句式。Excel 每行一条，Word 每次一条。未指定的受检内容默认应保持原样。
3. 点击「开始验收」。逐行核对预期值和实际值，复制返工清单交给 Agent。返工后重新选择交付稿再检查。

```text
只把 预算!B2 改为 12，其他不变
将 预算!A3 改为「纸张」
将 预算!D2 改为 =B2*C2
```

```text
将「初稿」替换为「定稿」
```

<a id="mcp"></a>

## 接入 Codex 或 Claude Code

在源码目录安装 Node.js 22+ 依赖。为待验收文件准备一个专用目录。下面的 PowerShell 命令只需运行一次，两个客户端按需选用。项目目录与工作夹之后都要保留在原位置。

```powershell
npm ci
$server = (Resolve-Path '.\mcp.mjs').Path
$nodeExe = (Get-Command node.exe).Source
$folder = (New-Item -ItemType Directory -Force -Path '..\验收工作夹').FullName

# Codex 用户级配置
codex mcp add agentinspector -- "$nodeExe" "$server" --root "$folder"
codex mcp get agentinspector

# Claude Code 当前项目的本地配置
claude mcp add --transport stdio --scope local agentinspector -- "$nodeExe" "$server" --root "$folder"
```

其他 MCP 客户端可将命令设为 Node 可执行文件，参数依次为 `mcp.mjs` 的绝对路径、`--root` 和已存在的工作夹绝对路径。服务走标准输入输出，由客户端按需启动，不监听网络端口。移除注册可用 `codex mcp remove agentinspector` 或 `claude mcp remove --scope local agentinspector`。移除注册不会清空快照。

### 一次验收

把含「预算」工作表的示例文件放入工作夹，在新会话中发出以下请求。Agent 仍需具备编辑该文件的权限。

> 用 agentinspector 验收工作夹中的 预算.xlsx。只把 预算!B2 改为 12，其他不变。修改前调用 start_review，另存为 交付.xlsx，保存后调用 check_review。若未通过，只修正报告中的问题并使用同一编号复验一次。返回结论、编号和未检查项。

| 操作 | MCP 参数示例 | 返回结果 |
| --- | --- | --- |
| 编辑前调用 `start_review` | `{"file":"预算.xlsx","task":"只把 预算!B2 改为 12，其他不变"}` | 原稿摘要、范围和 `reviewId`，请保存此编号 |
| 另存后调用 `check_review` | `{"reviewId":"<首次返回的64位编号>","candidate":"交付.xlsx"}` | 结论、目标及越界统计、问题位置、实际值、预期值和建议 |
| 原地修改后复验 | `{"reviewId":"<首次返回的64位编号>"}` | 省略 `candidate` 时检查最初的文件路径 |

- `PASS` 仅表示受检项通过。遇到 `FAIL` 应按原始要求核实问题，用原编号复验。文件缺失、规则无效或快照校验失败会返回工具错误，不能宣称通过。
- 每页最多 12 条问题。有 `nextOffset` 时将其作为 `offset`，连同上一页的 `candidateSha256` 和原参数传入。修订后从首页重新检查。长值会标记 `truncated`，请回看原件。
- 仅传工作夹内的相对路径，支持普通子目录。不支持链接、隐藏目录、上级路径或绝对路径。系统不会拦截客户端的编辑，只有调用 `start_review` 后才有快照。工具本身不会编辑原文件或主动重试。

### 快照与隐私

每次启动验收会在工作夹的 `.agent-inspector/<reviewId>/` 内新增原稿副本及 `review.json`，以明文保留至手动清理。快照可跨进程复用。SHA-256 用于核对原稿和要求，无法阻止具备本机写入权限的人删除文件。保留独立备份，勿将工作夹纳入公开仓库或共享盘。

网页和 CLI 在本地处理文件。使用 MCP 时，文件名、任务描述及问题中的文字或数值会返回给客户端，可能随会话发给模型服务。请只处理获准使用的数据。工作夹限制仅约束本 MCP 服务，不改变其他工具的权限。

## 验收范围

| 文件 | 检查 | 限制 |
| --- | --- | --- |
| Excel .xlsx | 单元格类型、内容、公式文本、工作表顺序与可见性、名称、合并区域 | 按坐标和底层数值字符串精确比较，12 和 12.0 可能被判为不同。忽略公式缓存，不能判断算出的值是否正确。共享、数组等特殊公式需人工复核。 |
| Word .docx | 正文及表格段落中的全部字面替换、段落数量及其他段落文字 | 按段落顺序对齐，增删段落可能导致后续错位。修订、文本框需人工复核。忽略页眉、页脚、批注。 |

**通过仅表示受检项目符合要求。** 本版不检查样式、图表、图片、打印设置或最终排版，不支持任意自然语言、自动监听 Agent 或自动返工。只使用来源可信、未加密的常规 Office 文件。每份文件上限 16 MiB，所读 XML 总计不超过 32 MiB，最多 10 万个非空单元格。

文件在本地处理。JSON 报告含任务、差异内容和两个文件的 SHA-256，分享报告或返工清单前请检查隐私。界面最多预览 250 行，打印最多 2000 行，全部结果见 JSON。

## CLI 与开发

使用 Node.js 22 或更新版本。在仓库根目录执行以下命令。

```sh
npm ci
npm test
npm run build
node cli.mjs before.xlsx after.xlsx "只把 预算!B2 改为 12，其他不变"
node cli.mjs before.docx after.docx "将「初稿」替换为「定稿」"
```

多条 Excel 要求可以分别作为命令行参数。标准输出为 JSON。退出码 0 表示 PASS，1 表示 FAIL，2 表示 UNKNOWN（输入错误或无法验收）。在 Codex 或 Claude Code 工作流中可要求执行上述命令，读取报告并仅修复失败项。请保留独立原稿，避免让执行工具覆盖基准或随意改写规则。

- `src/read.mjs` 解析 Office 文件，`src/verify.mjs` 解释规则和核对差异。
- `src/ui.mjs`、`cli.mjs` 与 `mcp.mjs` 共用验收逻辑。`src/reviews.mjs` 负责快照校验与分页反馈。
- 修改源码后运行 `npm run build` 更新单文件网页。

## License

[MIT](LICENSE) · Standalone HTML includes fflate under its MIT license.
