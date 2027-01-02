param([string]$SdkPath, [switch]$SkipClient)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
if (!$SkipClient) {
    Push-Location ../client
    try {
        npm.cmd ci --ignore-scripts --no-audit
        if ($LASTEXITCODE) {throw "npm install failed"}
        npm.cmd run build -- --mode desktop --outDir ../desktop/web --emptyOutDir
        if ($LASTEXITCODE) {throw "Client build failed"}
    } finally {Pop-Location}
}
if(!$SdkPath) {
    $SdkPath=Join-Path $PSScriptRoot 'sdk'
    if (!(Test-Path "$SdkPath/lib/net462/Microsoft.Web.WebView2.Core.dll")) {
        $version="1.0.4443.33"
        New-Item -ItemType Directory -Force sdk | Out-Null
        Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile sdk/webview.zip -UseBasicParsing
        if ((Get-FileHash sdk/webview.zip).Hash -ne 'A570CB0767DB31C525040C4F889AA32CEDBD71FF92D5FC2E0E98B85F9530D44B') { throw 'WebView2 SDK integrity check failed' }
        Expand-Archive sdk/webview.zip -DestinationPath $SdkPath -Force
    }
}
$lib=Join-Path $SdkPath 'lib/net462'
New-Item -ItemType Directory -Force out | Out-Null
Copy-Item "$SdkPath/LICENSE.txt","$SdkPath/NOTICE.txt" out
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$web=(Resolve-Path web).Path
$stream=[IO.File]::Create("$PSScriptRoot/out/web.zip")
$zip=[IO.Compression.ZipArchive]::new($stream,[IO.Compression.ZipArchiveMode]::Create)
try {
    Get-ChildItem web -File -Recurse | ForEach-Object {
        $name=$_.FullName.Substring($web.Length+1).Replace('\','/')
        if($name -match '^(assets/|brands/|care/|pulse-logo.gif|medical/|syne.ttf|Syne-OFL.txt|verification.html|verification.js|index.html|karachi-directory.json|icon[^/]*\.png|favicon.svg|icons.svg|logo[^/]*\.svg|manifest.webmanifest)'){
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$_.FullName,$name) | Out-Null
        }
    }
} finally {$zip.Dispose(); $stream.Dispose()}
$png=[IO.File]::ReadAllBytes("$web/icon-192.png")
$writer=[IO.BinaryWriter]::new([IO.File]::Create("$PSScriptRoot/out/app.ico"))
try {
    $writer.Write([byte[]](0,0,1,0,1,0,192,192,0,0,1,0,32,0))
    $writer.Write([int]$png.Length);$writer.Write([int]22);$writer.Write($png)
} finally {$writer.Dispose()}
& "$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /out:out/SehatSlot.exe /win32icon:out/app.ico /r:System.Net.Http.dll /r:System.IO.Compression.dll /r:System.Web.Extensions.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll "/r:$lib/Microsoft.Web.WebView2.Core.dll" "/r:$lib/Microsoft.Web.WebView2.WinForms.dll" "/resource:$lib/Microsoft.Web.WebView2.Core.dll,Microsoft.Web.WebView2.Core.dll" "/resource:$lib/Microsoft.Web.WebView2.WinForms.dll,Microsoft.Web.WebView2.WinForms.dll" "/resource:$SdkPath/runtimes/win-x64/native/WebView2Loader.dll,WebView2Loader.dll" /resource:out/web.zip,web.zip /resource:out/LICENSE.txt,WebView2-LICENSE.txt /resource:out/NOTICE.txt,WebView2-NOTICE.txt /resource:update-public.xml,update-public.xml Program.cs DesktopWindow.cs Updater.cs
if ($LASTEXITCODE) {throw 'Windows build failed'}
Get-FileHash out/SehatSlot.exe
