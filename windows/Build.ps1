param(
    [string]$BuildDir = (Join-Path $PSScriptRoot '..\dist\windows'),
    [string]$OutputFile = (Join-Path $PSScriptRoot '..\dist\AgentInspector.exe')
)
$ErrorActionPreference = 'Stop'
$base = Split-Path $PSScriptRoot -Parent
$version = '1.0.4370.26'
$hash = '1C0DACAC84B70109B3FD42F90C53A0BA942ABC3A87590D7A4E0CCD86E4A06CF4'
$BuildDir = [IO.Path]::GetFullPath($BuildDir)
$OutputFile = [IO.Path]::GetFullPath($OutputFile)
[IO.Directory]::CreateDirectory($BuildDir) | Out-Null
[IO.Directory]::CreateDirectory((Split-Path $OutputFile -Parent)) | Out-Null
$archive = Join-Path $BuildDir 'sdk.zip'
if (-not (Test-Path -LiteralPath $archive)) {
    Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -UseBasicParsing -OutFile $archive
}
if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $hash) {throw 'Unexpected SDK hash.'}
$sdk = Join-Path $BuildDir 'sdk'
Expand-Archive -LiteralPath $archive -DestinationPath $sdk -Force
$core = Join-Path $sdk 'lib\net462\Microsoft.Web.WebView2.Core.dll'
$forms = Join-Path $sdk 'lib\net462\Microsoft.Web.WebView2.WinForms.dll'
$loader = Join-Path $sdk 'runtimes\win-x64\native\WebView2Loader.dll'
$icon = Join-Path $BuildDir 'AgentInspector.ico'
Add-Type -AssemblyName System.Drawing
$pngs = New-Object 'System.Collections.Generic.List[byte[]]'
$sizes = @(16,24,32,48,64,128,256)
foreach ($size in $sizes) {
    $bitmap = [Drawing.Bitmap]::new($size,$size)
    $g = [Drawing.Graphics]::FromImage($bitmap)
    $g.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.ScaleTransform(($size/64.0),($size/64.0))
    $shape = [Drawing.Drawing2D.GraphicsPath]::new()
    $shape.AddLines([Drawing.Point[]]@([Drawing.Point]::new(5,11),[Drawing.Point]::new(32,2),[Drawing.Point]::new(59,11),[Drawing.Point]::new(59,30)))
    $shape.AddBezier(59,30,59,44,50,56,32,62)
    $shape.AddBezier(32,62,14,56,5,44,5,30)
    $shape.CloseFigure()
    $brush = [Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Point]::new(7,2),[Drawing.Point]::new(51,62),[Drawing.Color]::FromArgb(49,139,255),[Drawing.Color]::FromArgb(22,63,211))
    $g.FillPath($brush,$shape)
    $pen = [Drawing.Pen]::new([Drawing.Color]::White,6.0)
    $pen.StartCap = $pen.EndCap = [Drawing.Drawing2D.LineCap]::Round
    $pen.LineJoin = [Drawing.Drawing2D.LineJoin]::Round
    $g.DrawLines($pen,[Drawing.Point[]]@([Drawing.Point]::new(18,31),[Drawing.Point]::new(28,41),[Drawing.Point]::new(46,21)))
    $stream = [IO.MemoryStream]::new()
    $bitmap.Save($stream,[Drawing.Imaging.ImageFormat]::Png)
    $pngs.Add($stream.ToArray())
    foreach ($obj in @($stream,$pen,$brush,$shape,$g,$bitmap)) { $obj.Dispose() }
}
$writer = [IO.BinaryWriter]::new([IO.File]::Create($icon))
try {
    $writer.Write([int16]0)
    $writer.Write([int16]1)
    $writer.Write([int16]$sizes.Count)
    $offset = 6+16*$sizes.Count
    for ($i=0;$i -lt $sizes.Count;$i++) {
        $writer.Write([byte]($sizes[$i]%256))
        $writer.Write([byte]($sizes[$i]%256))
        $writer.Write([int16]0)
        $writer.Write([int16]1)
        $writer.Write([int16]32)
        $writer.Write([int]$pngs[$i].Length)
        $writer.Write([int]$offset)
        $offset += $pngs[$i].Length
    }
    foreach ($png in $pngs) { $writer.Write([byte[]]$png) }
} finally { $writer.Dispose() }

$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$opts = @('/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001',
    "/out:$OutputFile","/win32icon:$icon","/win32manifest:$PSScriptRoot\app.manifest",
    '/r:System.Windows.Forms.dll','/r:System.Drawing.dll',"/r:$core","/r:$forms",
    "/resource:$base\AgentInspector.html,AgentInspector.html",
    "/resource:$base\LICENSE,MIT.txt",
    "/resource:$sdk\LICENSE.txt,WebView2.LICENSE.txt",
    "/resource:$sdk\NOTICE.txt,WebView2.NOTICE.txt",
    "/resource:$core,Microsoft.Web.WebView2.Core.dll",
    "/resource:$forms,Microsoft.Web.WebView2.WinForms.dll",
    "/resource:$loader,WebView2Loader.dll","$PSScriptRoot\AgentInspector.cs")
& $csc @opts
if ($LASTEXITCODE -ne 0) { throw 'Compilation failed.' }
Get-FileHash -LiteralPath $OutputFile
