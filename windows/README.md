# AgentInspector for Windows x64

[下载 AgentInspector.exe](https://github.com/xiaoni030/AgentInspector/raw/refs/heads/main/windows/AgentInspector.exe) 后双击运行。需要 Windows x64、.NET Framework 4.8 和 Microsoft Edge WebView2 运行时。此版本未签名。

拖入两份 .xlsx 或两份 .docx 文件即可查看差异。若顺序颠倒，点「交换顺序」。输入“会议室301改成会议室302”这样的要求即可自动核对。按 F1 可查看说明与第三方许可。

仓库内 v0.3.1 可执行文件的 SHA-256 为 `4002613B3CE5C3F2F681A2FAB74F3A5EC1F970D9740FEA099B4675F19AA50A6E`。

桌面端仅提供手动文件验收。MCP、模型复核和持久快照仍由原来的 Node.js 工具提供。不要移动已注册的 MCP 路径。单独复制 EXE 不影响现有配置。

## 在 Windows 上构建

需要 Windows x64、.NET Framework 4.8 和 Microsoft Edge WebView2 运行时。源码目录应保留顶层 AgentInspector.html 与 LICENSE。构建脚本从 NuGet 下载并校验固定版本的 WebView2 SDK，使用系统自带的 .NET Framework C# 编译器生成可执行文件。网页源码有调整时先运行 npm run build。

在项目根目录的 PowerShell 中运行

```powershell
.\windows\Build.ps1
Start-Process -FilePath .\dist\AgentInspector.exe -ArgumentList '--self-test' -WindowStyle Hidden -Wait -PassThru | Select-Object ExitCode
```

退出码 0 表示内置 Excel、Word、规则预览和 JSON 下载事件自检通过。自检在保存对话框出现之前取消下载。运行时仅需 EXE，加载组件及 WebView2 用户数据保存在 %LOCALAPPDATA%\AgentInspector。此构建未进行代码签名。
