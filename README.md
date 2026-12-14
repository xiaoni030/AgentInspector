# AgentInspector · AI 验收官

**Check what an AI actually changed in Excel and Word.** Compare before and after files against explicit edit instructions, offline. Includes a standalone Chinese UI and a JSON CLI.

只让 AI 修改数量，它是否也动了单价？把原稿、交付稿和要求交给 AgentInspector，逐条核对实际结果。无需账号、模型或 Office。当前版本为 **v0.1.0 原型**。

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
- `src/ui.mjs` 和 `cli.mjs` 共用验收逻辑。
- 修改源码后运行 `npm run build` 更新单文件网页。

## License

[MIT](LICENSE) · Standalone HTML includes fflate under its MIT license.
