using System;
using System.IO;
using System.Drawing;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using System.Security.Cryptography;

[assembly: AssemblyTitle("SehatSlot Desktop")]
[assembly: AssemblyProduct("SehatSlot")]
[assembly: AssemblyVersion("1.2.8.0")]
[assembly: AssemblyFileVersion("1.2.8.0")]

internal static class Program {
    internal static readonly string Home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SehatSlot","Desktop");
    internal static bool Testing;
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode,SetLastError=true)]
    static extern IntPtr LoadLibraryEx(string path,IntPtr file,uint flags);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    internal static byte[] Resource(string name) {
        using(var input=Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        using(var buf=new MemoryStream()) {input.CopyTo(buf);return buf.ToArray();}
    }
    static string Digest(byte[] bytes) {
        using(var sha=SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-","");
    }
    internal static void Result(string line) {
        if(Testing) File.AppendAllText(Path.Combine(Home,"diagnostics.txt"),line+Environment.NewLine);
    }
    [STAThread] static int Main(string[] args) {
        Testing=args.Length==1 && args[0]=="--self-test";
        System.Net.ServicePointManager.SecurityProtocol=System.Net.SecurityProtocolType.Tls12;
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Directory.CreateDirectory(Home);
        if(Testing) File.WriteAllText(Path.Combine(Home,"diagnostics.txt"),"");
        try {
            AppDomain.CurrentDomain.AssemblyResolve += (sender,e)=>{
                string n=new AssemblyName(e.Name).Name;
                if(n=="Microsoft.Web.WebView2.Core" || n=="Microsoft.Web.WebView2.WinForms")
                    return Assembly.Load(Resource(n+".dll"));
                return null;
            };
            var loader=Resource("WebView2Loader.dll");
            var dir=Path.Combine(Home,Digest(loader));
            Directory.CreateDirectory(dir);
            var path=Path.Combine(dir,"WebView2Loader.dll");
            if(!File.Exists(path)) {
                using(var fs=new FileStream(path,FileMode.CreateNew,FileAccess.Write,FileShare.None))fs.Write(loader,0,loader.Length);
            }
            using(var locked=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read)){
                if(Digest(File.ReadAllBytes(path))!=Digest(loader) || LoadLibraryEx(path,IntPtr.Zero,0x900)==IntPtr.Zero)
                    throw new InvalidOperationException("WebView2 loader could not be verified.");
                Run();
            }
            return Environment.ExitCode;
        } catch(Exception ex) {
            if(Testing) Result("FAIL: "+ex.GetType().Name+" "+ex.Message);
            else MessageBox.Show("SehatSlot could not open. Check that Microsoft Edge WebView2 Runtime is installed and try again.\n\n"+ex.Message,"SehatSlot");
            return 1;
        }
    }
    [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
    static void Run(){ Application.Run(new DesktopWindow()); }
}
