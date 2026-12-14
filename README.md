# AgentInspector · AI 验收官

**Check what an AI actually changed in Excel and Word.** Use the offline HTML app or JSON CLI, or connect a local MCP server to Codex or Claude Code. Snapshot the original before editing and check each revision against the same rules.

只让 AI 修改数量，它是否也动了单价？把原稿、交付稿和要求交给 AgentInspector，逐条核对实际结果。验收引擎无需账号、模型或 Office。

**[下载 Windows 免安装版（x64）](https://github.com/xiaoni030/AgentInspector/raw/refs/heads/main/windows/AgentInspector.exe)**　·　[下载离线网页版](https://github.com/xiaoni030/AgentInspector/raw/refs/heads/main/AgentInspector.html)　·　[Windows 运行要求、校验值和构建说明](windows/README.md)

**v0.4.0 · Excel 验收升级**　选两份文件就能看到内容、格式、公式和行列变化。输入“初稿改成定稿”自动定位并验收，多处匹配可以点选。同名文件按内容核对。

- **识别增删行列**　按表头、行首文字和整行或整列内容寻找唯一对应位置。中途插入一行时，一致移动的记录和简单公式引用可以合并成一条结构变动。
- **查出格式变化**　检查已有内容的单元格。例如单价仍为 35，但显示格式由常规改成百分比，也会单独列出。
- **检查公式异常**　标出公式被覆盖、失效引用、错误保存值等问题。报告列出复算数量和实际比对过的保存值数量。可按类别筛选，导出的 JSON 保留完整报告。

**v0.3.0** · 支持中文品名和表头定位、Word 段落替换、[MCP 规则预览](#mcp) 和[可选模型复核](#opinion)。用 Node.js 22+ 运行 `npm ci` 和 `npm run demo`，可看到 Word 示例先因发布日期被误改而失败，修复后通过。示例只在临时目录操作虚构文件。

![内置 Excel 示例的验收报告](preview.png)

## 体验一下

下载 [AgentInspector.html](https://github.com/xiaoni030/AgentInspector/raw/refs/heads/main/AgentInspector.html)，用桌面版 Chrome 或 Edge 打开。也可以下载整个仓库并解压，双击同名文件。选择「试用 Excel 示例」即可看到数量改对、单价被改以及公式被覆盖的情况。示例使用虚构数据。

1. 选取原始文件和修改后文件。若工具会覆盖原件，先另存备份，或在修改前选好原件并保持页面打开。内存快照不能用于恢复文件。
2. 两份文件选好后会自动列出差异。要求留空只显示变化，不会判定通过。输入中文要求后自动核对。只选原稿时，可点「预览要求」查看位置、原值和预期值。未指定的受检内容默认应保持原样。
3. 逐行核对预期值和实际值，复制返工清单交给 Agent。返工后重新选择交付稿再检查。

### 中文要求

Excel 可直接写“初稿改成定稿”，不需要表头或坐标。会在原稿的工作表单元格中查找文字，保留同一格内的前后文。匹配多个单元格时，可在界面选择一个位置，或明确要求“初稿全部改成定稿”。只做文字定位时不会改写公式。Word 默认对正文所有相同文字进行替换核对。

> 把预算表中安全帽的数量改为100，单价不要变，其他内容保持不变。

在内置示例中，工具将「安全帽」对应到第 2 行，要求 B2 从 80 改为 100，保护 C2 的原价 35。示例交付稿改了单价、把单价格式变成百分比、用固定数字覆盖 D2 的公式，还多加了一行手套。验收会报告这四项额外改动。

按品名定位时，Excel 需有「品名」「产品」「名称」「项目」「物资名称」等标识列，以及同一行的目标表头。支持「数量（件）」等带单位的表头。按原稿的文本和位置定位，多个匹配会要求明确坐标。多项可分行写，或用中文分号分隔。自然语言定位不会直接把原有公式改成数值。也可以继续使用坐标句式。

```text
只把 预算!B2 改为 12，其他不变
将 预算!A3 改为「纸张」
将 预算!D2 改为 =B2*C2
```

Word 用引号标明新旧文字。可以指定段落，也可以全文替换。段落按正文 XML 顺序计数，包含表格段落和空段，每段最多一条规则。以下为两个独立示例。

```text
把第2段的“周三”改为“周五”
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

> 用 agentinspector 验收工作夹中的 预算.xlsx。只把 预算!B2 改为 12，其他不变。先调用 plan_review 预览规则，再带上 planId 调用 start_review，另存为 交付.xlsx，保存后调用 check_review。若未通过，只修正报告中的问题并使用同一编号复验一次。返回结论、编号和未检查项。

| 操作 | MCP 参数示例 | 返回结果 |
| --- | --- | --- |
| 只读调用 `plan_review` | `{"file":"预算.xlsx","task":"把安全帽的数量改成100，单价不变"}` | 清单及 `planId`，预览不写快照。建议把完全相同的参数连同 `planId` 交给 `start_review` |
| 编辑前直接调用 `start_review` | `{"file":"预算.xlsx","task":"只把 预算!B2 改为 12，其他不变"}` | 原稿摘要、范围和 `reviewId`，请保存此编号 |
| 另存后调用 `check_review` | `{"reviewId":"<首次返回的64位编号>","candidate":"交付.xlsx"}` | 结论、目标及越界统计、问题位置、实际值、预期值和建议 |
| 原地修改后复验 | `{"reviewId":"<首次返回的64位编号>"}` | 省略 `candidate` 时检查最初的文件路径 |

- `PASS` 仅表示受检项通过。遇到 `FAIL` 应按原始要求核实问题，用原编号复验。文件缺失、规则无效或快照校验失败会返回工具错误，不能宣称通过。
- 每页最多 12 条问题。有 `nextOffset` 时将其作为 `offset`，连同上一页的 `candidateSha256` 和原参数传入。修订后从首页重新检查。长值会标记 `truncated`，请回看原件。
- 仅传工作夹内的相对路径，支持普通子目录。不支持链接、隐藏目录、上级路径或绝对路径。系统不会拦截客户端的编辑，只有调用 `start_review` 后才有快照。工具本身不会编辑原文件或主动重试。

### Agent 提议规则

离线要求无法解析时，客户端模型可把原话与建议规则一起传给 `plan_review`。下例将“一打”解释为 12。工作表名和位置由客户端按原稿提供。

```json
{
  "file": "预算.xlsx",
  "task": "把打印纸的采购量改成一打",
  "proposal": [
    {"op":"set","sheet":"预算","cell":"B2","kind":"number","value":"12"}
  ]
}
```

Excel 的 `kind` 可为 `number`、`text` 或 `formula`，值始终传字符串。Word 可用 `{"op":"replace","find":"周三","replace":"周五","paragraph":2}`，省略段号会替换全文。

请将建议逐项与用户要求核对。确认后，传入同样的原话、建议和 `planId` 调用 `start_review`。预览摘要绑定文件名、原稿内容、任务和规则，发生变化需重新预览。摘要只校验一致性，无法证明提议完整或用户已同意。明确重复或冲突的目标应先澄清。规则会随原稿固化，复验不重新询问模型。直接调用旧版 `start_review` 仍适用于可离线解析的要求。

### 快照与隐私

每次启动验收会在工作夹的 `.agent-inspector/<reviewId>/` 内新增原稿副本及 `review.json`，以明文保留至手动清理。快照可跨进程复用。SHA-256 用于核对原稿和要求，无法阻止具备本机写入权限的人删除文件。保留独立备份，勿将工作夹纳入公开仓库或共享盘。

网页和 CLI 在本地处理文件。使用 MCP 时，文件名、任务描述及问题中的文字或数值会返回给客户端，可能随会话发给模型服务。请只处理获准使用的数据。工作夹限制仅约束本 MCP 服务，不改变其他工具的权限。

<a id="opinion"></a>

## 可选的独立模型复核

默认关闭。离线网页不含模型请求代码。CLI 仅在传入 `--second-opinion` 时请求复核。MCP 启动环境中另设 `INSPECTOR_ENABLE_OPINION=1` 才会注册 `second_opinion`，使用时需传入验收编号、同一候选文件及其 `candidateSha256` 和 `sendSummary:true`。请先获得发送授权。

| INSPECTOR_PROVIDER | 服务 | 密钥环境变量 |
| --- | --- | --- |
| ollama | [Ollama](https://docs.ollama.com/openai) 本机 127.0.0.1 的 11434 端口 | 无 |
| openai | [OpenAI](https://developers.openai.com/api/reference/cli/resources/chat/subresources/completions/methods/create) | OPENAI_API_KEY |
| deepseek | [DeepSeek](https://api-docs.deepseek.com/) | DEEPSEEK_API_KEY |

选择支持 Chat Completions 和 JSON 对象输出的模型，将其名称设为 `INSPECTOR_MODEL`。例如在 PowerShell 中使用已在本机运行的 Ollama 模型。

```powershell
$env:INSPECTOR_PROVIDER = 'ollama'
$env:INSPECTOR_MODEL = '替换为本机已安装的模型名'
node cli.mjs --second-opinion before.xlsx after.xlsx "把安全帽的数量改为100，单价不变"
```

复核请求包含任务前 1600 个字符、检查范围、判定、统计及最多 12 条核对记录，优先选择问题项。**文字和数值可能敏感，云端服务可能计费。** 只对获准发送的数据启用，不要提交密钥。本地判定始终保留。模型意见 `AGREE` 表示认同原判，包括认同失败。`REVIEW`、`UNCERTAIN`、证据截断和请求失败都提示人工复核。

## 验收范围

| 文件 | 检查 | 限制 |
| --- | --- | --- |
| Excel .xlsx | 内容、类型、公式文本、部分公式结果、常用单元格格式、增删行列、工作表顺序与可见性、名称、合并区域 | 有歧义时回退到坐标比对。数值按底层字符串比较，12 和 12.0 可能被判为不同。共享、数组等特殊公式需人工复核。 |
| Word .docx | 正文及表格段落中的全部字面替换、段落数量及其他段落文字 | 按段落顺序对齐，增删段落可能导致后续错位。修订、文本框需人工复核。忽略页眉、页脚、批注。 |

### 怎样看 Excel 报告

- **结构**　原稿位置用于定义要求。能对齐时，报告用“B2 → B3”标注修改稿位置。新增和删除行列仍计为额外改动，每条展示最多四个值的摘要。重复、重排、稀疏数据可能无法对齐，单元格内容不足时也无法推断空白区域变化。
- **格式**　比对两边都有内容的单元格在样式表中引用的数字格式、字体、填充、边框、对齐。样式编号不同时按定义比较。不同软件重写样式定义也可能产生差异。未检查空白格样式、条件格式、主题、行高列宽和最终渲染。
- **公式**　只为同表数值引用、四则运算、括号、百分比和常见 SUM 区域做有限复算。对比已有数值缓存，检查错误值、失效引用和可识别的除零、循环引用。没有保存值时只能复算，无法核对缓存。跨表引用、复杂函数、范围超过 1 万格或超出计算预算的部分请在 Excel 中复核。原稿已存在且未变化的异常会提示，不当作本次新增错误。复算一致不保证业务逻辑正确。
- **判定**　要求描述的内容以外，检测到的结构、格式和公式额外变化默认判为未通过。本版暂不支持把增删行列或改格式写成允许的目标。若只想查看改动，请把要求留空。

**通过仅表示受检项目符合要求。** 本版不检查 Word 样式、图表、图片、打印设置或最终排版，不支持任意自然语言、自动监听 Agent 或自动返工。只使用来源可信、未加密的常规 Office 文件。每份文件上限 16 MiB，所读 XML 总计不超过 32 MiB，最多 10 万个非空单元格。

文件在本地处理。JSON 报告含任务、差异内容和两个文件的 SHA-256，分享报告或返工清单前请检查隐私。界面最多预览 250 行，打印最多 2000 行，全部结果见 JSON。

## CLI 与开发

使用 Node.js 22 或更新版本。在仓库根目录执行以下命令。

```sh
npm ci
npm test
npm run build
node cli.mjs --plan before.xlsx "把安全帽的数量改为100，单价不要变"
node cli.mjs before.xlsx after.xlsx "只把 预算!B2 改为 12，其他不变"
node cli.mjs before.docx after.docx "将「初稿」替换为「定稿」"
```

多条 Excel 要求可以分别作为命令行参数。标准输出为 JSON。退出码 0 表示 PASS，1 表示 FAIL，2 表示无法判断或本地通过后仍需人工复核。在 Codex 或 Claude Code 工作流中可要求执行上述命令，读取报告并仅修复失败项。请保留独立原稿，避免让执行工具覆盖基准或随意改写规则。

- `src/read.mjs` 解析 Office 文件，`src/plan.mjs` 定位目标，`src/verify.mjs` 汇总差异。
- `src/align.mjs` 对齐 Excel 行列，`src/styles.mjs` 解析格式，`src/formula.mjs` 执行有限复算。
- `src/ui.mjs`、`cli.mjs` 与 `mcp.mjs` 共用验收逻辑。`src/reviews.mjs` 负责快照校验与分页反馈。
- 修改源码后运行 `npm run build` 更新单文件网页。

## License

[MIT](LICENSE) · Standalone HTML includes fflate under its MIT license.
