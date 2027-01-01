using System;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Drawing;
using System.Diagnostics;
using System.Net.Http;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed class DesktopWindow : Form {
    new const string Site="https://sehatslot.vercel.app";
    readonly WebView2 web=new WebView2();
    readonly ToolStrip bar=new ToolStrip();
    readonly ToolStripLabel status=new ToolStripLabel("Starting…");
    readonly ToolStripButton back=new ToolStripButton("←  Back"), forward=new ToolStripButton("Forward  →"), refresh=new ToolStripButton("Reload"), updates=new ToolStripButton("Check for updates");
    readonly ToolStripButton zoom=new ToolStripButton("100%");
    readonly ZipArchive bundle=new ZipArchive(new MemoryStream(Program.Resource("web.zip")));
    readonly HttpClient http=new HttpClient {Timeout=TimeSpan.FromSeconds(15)};
    CoreWebView2 core;
    bool checking;
    static bool Trusted(string address){
        Uri u;
        return Uri.TryCreate(address,UriKind.Absolute,out u) && u.Scheme=="https" && u.Host=="sehatslot.vercel.app" && u.IsDefaultPort && u.UserInfo=="";
    }
    internal DesktopWindow() {
        Text="SehatSlot Desktop";
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Size=new Size(1250,840); MinimumSize=new Size(820,580);
        StartPosition=FormStartPosition.CenterScreen;
        WindowState=Program.Testing?FormWindowState.Normal:FormWindowState.Maximized;
        if(Program.Testing){ShowInTaskbar=false;Opacity=0;}
        BackColor=Color.White;
        bar.GripStyle=ToolStripGripStyle.Hidden;
        bar.RenderMode=ToolStripRenderMode.System;
        bar.BackColor=Color.FromArgb(238,248,244);
        bar.ForeColor=Color.FromArgb(18,76,59);
        bar.Font=new Font("Segoe UI",9.5f);
        bar.CanOverflow=true;
        bar.ShowItemToolTips=true;
        bar.Padding=new Padding(12,7,12,7);
        status.Margin=new Padding(18,0,0,0);
        updates.Alignment=ToolStripItemAlignment.Right;
        updates.ToolTipText="Check for a newer Windows build";
        var home=new ToolStripButton("Home");
        var print=new ToolStripButton("Print");
        print.Alignment=ToolStripItemAlignment.Right;
        var smaller=new ToolStripButton("\u2212"){AccessibleName="Zoom out",ToolTipText="Zoom out"};
        var larger=new ToolStripButton("+"){AccessibleName="Zoom in",ToolTipText="Zoom in"};
        zoom.ToolTipText="Reset zoom to 100%";
        zoom.AccessibleName="Reset zoom";
        smaller.Click+=(s,e)=>SetScale(-.1);
        larger.Click+=(s,e)=>SetScale(.1);
        zoom.Click+=(s,e)=>SetScale(0);
        status.Overflow=ToolStripItemOverflow.Never;
        updates.Overflow=ToolStripItemOverflow.Never;
        status.AutoSize=false;
        status.Width=132;
        bar.Items.AddRange(new ToolStripItem[]{back,forward,new ToolStripSeparator(),home,refresh,status,updates,print,smaller,zoom,larger});
        bar.SizeChanged+=(s,e)=>status.Visible=bar.Width>920;
        updates.Font=new Font(bar.Font,FontStyle.Bold);
        foreach(ToolStripItem item in bar.Items) item.Padding=new Padding(5,4,5,4);
        web.Dock=DockStyle.Fill;
        Controls.Add(web);Controls.Add(bar);
        web.BringToFront();
        back.Enabled=forward.Enabled=false;
        back.Click+=(s,e)=>{if(core!=null && core.CanGoBack)core.GoBack();};
        forward.Click+=(s,e)=>{if(core!=null && core.CanGoForward)core.GoForward();};
        refresh.Click+=(s,e)=>{if(core!=null)core.Reload();else Start();};
        home.Click+=(s,e)=>{if(core!=null)core.Navigate(Site+"/");};
        print.Click+=(s,e)=>{if(core!=null)core.ShowPrintUI();};
        updates.Click+=async(s,e)=>await CheckUpdates();
        http.DefaultRequestHeaders.UserAgent.ParseAdd("SehatSlot-Windows/1.2.6");
        Shown+=(s,e)=>Start();
        FormClosed+=(s,e)=>{http.Dispose();bundle.Dispose();};
    }
    void SetScale(double delta){
        if(core==null)return;
        web.ZoomFactor=delta==0?1:Math.Max(.7,Math.Min(1.8,Math.Round(web.ZoomFactor+delta,2)));
        zoom.Text=Math.Round(web.ZoomFactor*100)+"%";
    }
    static string Mime(string key) {
        switch(Path.GetExtension(key)){
            case ".html":return "text/html; charset=utf-8";
            case ".js":return "text/javascript; charset=utf-8";
            case ".css":return "text/css; charset=utf-8";
            case ".svg":return "image/svg+xml";
            case ".gif":return "image/gif";
            case ".png":return "image/png";
            case ".woff2":return "font/woff2";
            case ".ttf":return "font/ttf";
            case ".woff":return "font/woff";
            case ".webmanifest":return "application/manifest+json";
            default:return "application/octet-stream";
        }
    }
    void Serve(object sender,CoreWebView2WebResourceRequestedEventArgs e) {
        if(e.Request.Method!="GET" || !Trusted(e.Request.Uri))return;
        var path=new Uri(e.Request.Uri).AbsolutePath.TrimStart('/');
        if(path.StartsWith("api/") || path.StartsWith("uploads/"))return;
        if(e.ResourceContext==CoreWebView2WebResourceContext.Document && !Path.HasExtension(path))path="index.html";
        var entry=bundle.GetEntry(path);
        if(entry==null)return;
        var ms=new MemoryStream();
        using(var src=entry.Open())src.CopyTo(ms);
        ms.Position=0;
        e.Response=core.Environment.CreateWebResourceResponse(ms,200,"OK","Content-Type: "+Mime(path)+"\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
    }
    async void Start(){
        refresh.Enabled=false;
        try {
            var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(Program.Home,Program.Testing?"QA-profile":"Profile"));
            await web.EnsureCoreWebView2Async(env);
            core=web.CoreWebView2;
            core.Settings.AreDevToolsEnabled=false;
            core.Settings.AreHostObjectsAllowed=false;
            core.Settings.IsWebMessageEnabled=false;
            core.Settings.IsPasswordAutosaveEnabled=false;
            core.Settings.IsGeneralAutofillEnabled=false;
            core.Settings.IsStatusBarEnabled=false;
            core.AddWebResourceRequestedFilter(Site+"/*",CoreWebView2WebResourceContext.All);
            core.WebResourceRequested+=Serve;
            core.NavigationStarting+=(s,e)=>{
                if(!Trusted(e.Uri)) {e.Cancel=true;return;}
                status.Text="Loading…";
            };
            core.NewWindowRequested+=(s,e)=>{
                e.Handled=true;
                if(!e.IsUserInitiated)return;
                if(Trusted(e.Uri))core.Navigate(e.Uri);
                else if(e.Uri.StartsWith("https://",StringComparison.OrdinalIgnoreCase) &&
                    MessageBox.Show("Open "+new Uri(e.Uri).Host+" in your browser?","External website",MessageBoxButtons.YesNo)==DialogResult.Yes)
                    Process.Start(new ProcessStartInfo(e.Uri){UseShellExecute=true});
            };
            core.PermissionRequested+=(s,e)=>{
                e.SavesInProfile=false;
                e.State=CoreWebView2PermissionState.Deny;
                if(Trusted(e.Uri) && (e.PermissionKind==CoreWebView2PermissionKind.Camera || e.PermissionKind==CoreWebView2PermissionKind.Geolocation) && !Program.Testing)
                    e.State=CoreWebView2PermissionState.Default;
            };
            core.HistoryChanged+=(s,e)=>{back.Enabled=core.CanGoBack;forward.Enabled=core.CanGoForward;};
            core.ProcessFailed+=(s,e)=>{status.Text="Stopped - reload";};
            core.NavigationCompleted+=async(s,e)=>{
                if(!e.IsSuccess){status.Text="Offline - reload";return;}
                status.Text="SehatSlot";
                if(Program.Testing && !checking) {checking=true; await Smoke();}
                else if(!Program.Testing) {
                    try {using(var r=await http.GetAsync(Site+"/api/health"))r.EnsureSuccessStatusCode();if(!IsDisposed)status.Text="Online";}
                    catch {if(!IsDisposed)status.Text="Offline - reload";}
                }
            };
            core.Navigate(Site+"/login");
        } catch(Exception ex) {
            if(Program.Testing){Program.Result("FAIL: "+ex);Environment.ExitCode=1;Close();}
            else {status.Text="WebView2 unavailable";MessageBox.Show(ex.Message,"SehatSlot");}
        } finally {if(!IsDisposed)refresh.Enabled=true;}
    }
    async Task<Version> Latest(){
        string json;
        using(var response=await http.GetAsync("https://api.github.com/repos/Honeyboy92/SehatSlot/releases?per_page=100")){
            if((int)response.StatusCode==403 || (int)response.StatusCode==429){
                // Public GitHub API quota can be shared by an entire clinic.
                using(var request=new HttpRequestMessage(HttpMethod.Head,"https://github.com/Honeyboy92/SehatSlot/releases/latest"))
                using(var release=await http.SendAsync(request)){
                    release.EnsureSuccessStatusCode();
                    string url=release.RequestMessage.RequestUri.AbsoluteUri;
                    const string prefix="https://github.com/Honeyboy92/SehatSlot/releases/tag/desktop-v";
                    Version version;
                    if(url.StartsWith(prefix,StringComparison.OrdinalIgnoreCase) &&
                       Version.TryParse(url.Substring(prefix.Length),out version) &&
                       version.Build>=0 && version.Revision<0)return version;
                    throw new InvalidDataException();
                }
            }
            response.EnsureSuccessStatusCode();
            json=await response.Content.ReadAsStringAsync();
        }
        var releases=new JavaScriptSerializer().Deserialize<List<Dictionary<string,object>>>(json);
        Version newest=null;
        foreach(var item in releases) {
            string tag=(string)item["tag_name"];
            Version v;
            if(!(bool)item["draft"] && !(bool)item["prerelease"] && tag.StartsWith("desktop-v",StringComparison.Ordinal) &&
                Version.TryParse(tag.Substring(9),out v) && (newest==null || v>newest))newest=v;
        }
        return newest;
    }
    async Task CheckUpdates(){
        updates.Enabled=false;
        updates.Text="Checking...";
        try {
            var latest=await Latest();
            if(latest==null)throw new InvalidDataException();
            if(latest<=Updater.Current){
                MessageBox.Show("You are up to date. Version "+Updater.Current.ToString(3),"SehatSlot Desktop");
                return;
            }
            await Updater.Install(latest,delegate(string message){updates.Text=message;});
            Close();
        }catch(System.Security.Cryptography.CryptographicException){
            MessageBox.Show("The update signature was invalid. Your current app was kept.","SehatSlot");
        }catch(UnauthorizedAccessException){
            MessageBox.Show("Move SehatSlot to a folder you can write to, then try again.","SehatSlot");
        }catch{
            MessageBox.Show("Update failed. Check your connection, close other copies of SehatSlot and try again.","SehatSlot");
        }finally{if(!IsDisposed){updates.Text="Check for updates";updates.Enabled=true;}}
    }
    async Task Smoke(){
        try {
            for(int i=0;i<60;i++){
                if(await core.ExecuteScriptAsync("Boolean(document.querySelector('input[type=password]') && document.body.innerText.includes('Welcome back'))")=="true")break;
                if(i==59)throw new Exception("Login did not render");
                await Task.Delay(500);
            }
            Program.Result("PASS: Login UI rendered");
            SetScale(.1);
            if(Math.Abs(web.ZoomFactor-1.1)>.001)throw new Exception("Zoom failed");
            SetScale(0);
            if(Math.Abs(web.ZoomFactor-1)>.001)throw new Exception("Reset failed");
            Program.Result("PASS: Zoom and reset");
            if(Trusted("https://sehatslot.vercel.app.invalid") || Trusted("http://sehatslot.vercel.app") || !Trusted(Site+"/login"))throw new Exception("Origin checks failed");
            Program.Result("PASS: Origin checks");
            using(var res=await http.GetAsync(Site+"/api/health"))res.EnsureSuccessStatusCode();
            Program.Result("PASS: API health");
            if(Updater.Authentic(new byte[32],new byte[384]))throw new Exception("Invalid signature accepted");
            Program.Result("PASS: Invalid update rejected");
            await Latest();Program.Result("PASS: Desktop update request");
            core.Navigate(Site+"/register");
            for(int i=0;i<40;i++){
                await Task.Delay(500);
                if(await core.ExecuteScriptAsync("Boolean(location.pathname==='/register' && document.querySelector('input[type=password]'))")=="true"){
                    Program.Result("PASS: Registration UI rendered");return;
                }
            }
            throw new Exception("Registration did not render");
        } catch(Exception e){Program.Result("FAIL: "+e.GetBaseException().Message);Environment.ExitCode=1;}
        finally {Close();}
    }
}
