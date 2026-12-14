using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("AgentInspector · AI 验收官")]
[assembly: AssemblyProduct("AgentInspector")]
[assembly: AssemblyCompany("xiaoni030")]
[assembly: AssemblyDescription("Excel 和 Word 离线文件验收")]
[assembly: AssemblyVersion("0.4.0.0")]
[assembly: AssemblyFileVersion("0.4.0.0")]

internal static class Program {
    internal const string Title = "AgentInspector  ·  AI 验收官";
    internal static readonly string Data = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "AgentInspector");
    internal static bool Test;

    internal static byte[] Read(string name) {
        using (Stream stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(name)) {
            if (stream == null) throw new FileNotFoundException("未找到内置文件", name);
            using (var buffer = new MemoryStream()) {
                stream.CopyTo(buffer);
                return buffer.ToArray();
            }
        }
    }

    static Assembly Resolve(object sender, ResolveEventArgs args) {
        string name = new AssemblyName(args.Name).Name;
        if (name == "Microsoft.Web.WebView2.Core" || name == "Microsoft.Web.WebView2.WinForms")
            return Assembly.Load(Read(name + ".dll"));
        return null;
    }

    static string Digest(byte[] bytes) {
        using (var h = SHA256.Create()) return BitConverter.ToString(h.ComputeHash(bytes)).Replace("-", "");
    }

    static string LoaderFolder() {
        const string dll = "WebView2Loader.dll";
        byte[] bytes = Read(dll);
        string digest = Digest(bytes);
        string dir = Path.Combine(Data, "runtime", digest.Substring(0,16));
        Directory.CreateDirectory(dir);
        string dest = Path.Combine(dir, dll);
        if (!File.Exists(dest)) {
            string temp = Path.Combine(dir, Guid.NewGuid().ToString("N") + ".tmp");
            try {
                File.WriteAllBytes(temp,bytes);
                try { File.Move(temp,dest); }
                catch (IOException) { if (!File.Exists(dest)) throw; }
            } finally { if (File.Exists(temp)) File.Delete(temp); }
        }
        if (Digest(File.ReadAllBytes(dest)) != digest) throw new InvalidDataException("组件校验失败：" + dest);
        return dir;
    }

    internal static void Error(Exception e) {
        Environment.ExitCode = 1;
        if (Test) Console.Error.WriteLine(e.ToString());
        else MessageBox.Show("启动失败。请检查 Microsoft Edge WebView2 运行时是否可用。\r\n\r\n" +
            e.Message, Title, MessageBoxButtons.OK, MessageBoxIcon.Error);
    }

    [STAThread]
    static void Main(string[] args) {
        Test = args.Length > 0 && args[0] == "--self-test";
        if (Test) Environment.ExitCode = 2;
        AppDomain.CurrentDomain.AssemblyResolve += Resolve;
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        try { Run(LoaderFolder(),args); } catch (Exception e) { Error(e); }
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    static void Run(string loader, string[] args) {
        CoreWebView2Environment.SetLoaderDllFolderPath(loader);
        using (var window = new InspectorWindow(args)) Application.Run(window);
    }
}

internal sealed class InspectorWindow : Form {
    const string Address = "https://agentinspector.invalid/index.html";
    readonly WebView2 view = new WebView2();
    readonly Label pending = new Label();
    readonly byte[] page = Program.Read("AgentInspector.html");
    readonly string[] args;
    readonly TaskCompletionSource<bool> exportCheck = new TaskCompletionSource<bool>();
    bool first = true;

    internal InspectorWindow(string[] args) {
        this.args = args;
        Text = Program.Title;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        Size screen = Screen.PrimaryScreen.WorkingArea.Size;
        float scale;
        using (Graphics graphics = CreateGraphics()) scale = graphics.DpiX / 96f;
        Size = new Size(Math.Min((int)(1290*scale),screen.Width-32),Math.Min((int)(1010*scale),screen.Height-32));
        MinimumSize = new Size(440,410);
        BackColor = Color.FromArgb(244,247,252);
        pending.Text = "正在打开 AI 验收官…";
        pending.Font = new Font("Microsoft YaHei UI",12f);
        pending.TextAlign = ContentAlignment.MiddleCenter;
        view.Dock = pending.Dock = DockStyle.Fill;
        Controls.Add(view);
        Controls.Add(pending);
        pending.BringToFront();
        if (Program.Test) { Opacity=0; ShowInTaskbar=false; }
    }

    static string License(string name) {
        return Encoding.UTF8.GetString(Program.Read(name)).Replace("\r\n","\n").Replace("\n","\r\n");
    }

    void ShowHelp() {
        using (Form box = new Form()) {
            box.Text = "使用说明与第三方许可  ·  AgentInspector 0.4.0";
            box.StartPosition = FormStartPosition.CenterParent;
            box.Size = new Size(680,500);
            box.Icon = Icon;
            var text = new TextBox { Multiline=true, Dock=DockStyle.Fill, ReadOnly=true,
                BackColor=Color.White, ScrollBars=ScrollBars.Vertical, Font=new Font("Microsoft YaHei UI",10f) };
            string html = Encoding.UTF8.GetString(page);
            int pos = html.LastIndexOf("<!-- Bundled fflate",StringComparison.Ordinal);
            text.Text = "AI 验收官   /   Windows x64   ·   v0.4.0\r\n\r\n" +
                "选好原稿和修改稿即可对比。想检查具体修改，输入“原文改成新文”。\r\n" +
                "也可以点击界面上方的 Excel 或 Word 示例。支持 .xlsx 和 .docx，每份最大 16 MB。\r\n\r\n" +
                "本窗口仅执行本地检查，不会改写文件。导出的报告可能包含敏感数据。\r\n" +
                "程序组件和 WebView2 的运行数据位于 " + Program.Data + "\r\n\r\n" +
                License("MIT.txt") + "\r\nWebView2 SDK\r\n" + License("WebView2.LICENSE.txt") + "\r\n" +
                License("WebView2.NOTICE.txt") + (pos < 0 ? "" : "\r\n"+html.Substring(pos+5).Replace("-->","").Replace("\n","\r\n"));
            text.Select(0,0);
            box.Controls.Add(text);
            box.ShowDialog(this);
        }
    }

    protected override async void OnShown(EventArgs e) {
        base.OnShown(e);
        try {
            var env = await CoreWebView2Environment.CreateAsync(null,Path.Combine(Program.Data,"WebView"));
            if (IsDisposed) return;
            await view.EnsureCoreWebView2Async(env);
            if (IsDisposed) return;
            var web = view.CoreWebView2;
            web.Settings.AreBrowserAcceleratorKeysEnabled=false;
            view.KeyDown += (s,key) => {
                if (key.KeyCode==Keys.F1) { key.Handled=true; BeginInvoke(new Action(ShowHelp)); }
            };
            web.Settings.AreHostObjectsAllowed=false;
            web.Settings.IsWebMessageEnabled=false;
            web.Settings.IsStatusBarEnabled=false;
            web.Settings.AreDevToolsEnabled=false;
            web.Settings.AreDefaultContextMenusEnabled=false;
            web.Settings.IsPasswordAutosaveEnabled=false;
            web.Settings.IsGeneralAutofillEnabled=false;
            web.Settings.IsSwipeNavigationEnabled=false;
            web.NewWindowRequested += (s,n) => n.Handled=true;
            web.NavigationStarting += (s,n) => n.Cancel=n.Uri!=Address;
            web.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All,
                CoreWebView2WebResourceRequestSourceKinds.All);
            web.WebResourceRequested += (s,r) => {
                if (r.Request.Uri==Address) {
                    r.Response=env.CreateWebResourceResponse(new MemoryStream(page,false),200,"OK",
                        "Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store");
                } else if (!r.Request.Uri.StartsWith("blob:" + Address.Substring(0,Address.LastIndexOf('/')+1),StringComparison.Ordinal)) {
                    r.Response=env.CreateWebResourceResponse(null,403,"Blocked","");
                }
            };
            web.DownloadStarting += SaveReport;
            web.NavigationCompleted += Ready;
            web.Navigate(Address);
        } catch (Exception ex) { if (!IsDisposed) { Program.Error(ex); Close(); } }
    }

    void SaveReport(object sender,CoreWebView2DownloadStartingEventArgs e) {
        e.Handled=true;
        e.Cancel=true;
        if (!e.DownloadOperation.Uri.StartsWith("blob:https://agentinspector.invalid/",StringComparison.Ordinal)) return;
        if (Program.Test) { exportCheck.TrySetResult(true); return; }
        var defer=e.GetDeferral();
        BeginInvoke(new Action(delegate {
            try {
                using (var save = new SaveFileDialog {
                    Title="保存验收报告",FileName="AgentInspector.report.json",Filter="JSON 报告 (*.json)|*.json",
                    DefaultExt="json",AddExtension=true,OverwritePrompt=true,RestoreDirectory=true }) {
                    if (save.ShowDialog(this)==DialogResult.OK &&
                        string.Equals(Path.GetExtension(save.FileName),".json",StringComparison.OrdinalIgnoreCase)) {
                        e.ResultFilePath=save.FileName;
                        e.Cancel=false;
                    }
                }
            } finally { defer.Complete(); }
        }));
    }

    async void Ready(object sender,CoreWebView2NavigationCompletedEventArgs e) {
        try {
            if (!e.IsSuccess) throw new Exception("页面载入失败 " + e.WebErrorStatus);
            var web=view.CoreWebView2;
            if (await web.ExecuteScriptAsync("!!(window.isSecureContext && crypto.subtle && document.getElementById('check').onclick)")!="true")
                throw new Exception("验收引擎初始化未完成。");
            pending.Visible=false;
            if (!first) return;
            first=false;
            if (Program.Test) {
                await Smoke(web);
                Environment.ExitCode=0;
                Close();
            } else {
                view.Focus();
                if (args.Length>0 && args.Length<=2) {
                    for (int i=0;i<args.Length;i++) await Import(web,args[i],i);
                }
            }
        } catch (Exception ex) { if (!IsDisposed) { Program.Error(ex); Close(); } }
    }

    static async Task Import(CoreWebView2 web,string path,int index) {
        var file = new FileInfo(path);
        var ext = file.Extension.ToLowerInvariant();
        if (!file.Exists || (ext!=".xlsx" && ext!=".docx") || file.Length>16777216) return;
        var id = index==0?"old":"new";
        // Pass local bytes as base64, never interpolate filenames as executable JavaScript.
        string bytes = Convert.ToBase64String(File.ReadAllBytes(file.FullName));
        string name = Convert.ToBase64String(Encoding.UTF8.GetBytes(file.Name));
        string js = @"(()=>{const asBytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
        const input=document.getElementById('"+id+@"'), transfer=new DataTransfer();
        transfer.items.add(new File([asBytes('"+bytes+@"')],new TextDecoder().decode(asBytes('"+name+@"'))));
        input.files=transfer.files; input.dispatchEvent(new Event('change'));return true})()";
        if (await web.ExecuteScriptAsync(js)!="true") throw new Exception("请在窗口内选择文件。");
    }

    async Task Smoke(CoreWebView2 web) {
        await web.ExecuteScriptAsync("document.getElementById('sample').click();document.getElementById('json').click()");
        if (await Task.WhenAny(exportCheck.Task, Task.Delay(5000)) != exportCheck.Task)
            throw new Exception("未能生成 JSON 报告");
        string js=@"(()=>{const el=id=>document.getElementById(id);
            el('sample').click();
            if (el('badge').textContent!=='未通过'||document.querySelectorAll('em.extra').length!==4||!el('filters').textContent.includes('格式'))return false;
            el('preview').click();if(document.querySelectorAll('.rule').length!==2)return false;
            el('task').value='安全帽改成防护帽';el('check').click();
            if (!document.querySelector('tbody').textContent.includes('预算!A2')||el('badge').textContent!=='未通过')return false;
            el('task').value='';el('check').click();
            if (el('badge').textContent!=='仅对比'||document.querySelectorAll('tbody tr').length!==5)return false;
            el('word').click();if(document.querySelectorAll('tbody tr').length!==3)return false;
            el('clear').click();return !el('report').checkVisibility()})()";
        if (await web.ExecuteScriptAsync(js)!="true") throw new Exception("示例验收自检失败");
        if (args.Length!=5) return;
        for (int i=0;i<2;i++) {
            await web.ExecuteScriptAsync("document.getElementById('clear').click()");
            await Import(web,args[1+i*2],0);
            await Import(web,args[2+i*2],1);
            int retries=100;
            while (await web.ExecuteScriptAsync("document.querySelectorAll('label.ready').length")!="2" && --retries>0) await Task.Delay(50);
            string task=i==0?"把预算表中安全帽的数量改为100，单价不要变，其他内容保持不变。":"把第1段的“初稿”改为“定稿”";
            string check="document.getElementById('task').value='"+task+"';document.getElementById('check').click();document.getElementById('badge').textContent==='已检查项通过'";
            if (await web.ExecuteScriptAsync(check)!="true") throw new Exception("真实文档自检失败 "+i);
        }
    }
}
