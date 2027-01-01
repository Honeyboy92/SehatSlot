using System;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;

internal static class Updater {
    internal static readonly Version Current=Assembly.GetExecutingAssembly().GetName().Version;
    internal static bool Authentic(byte[] hash,byte[] signature){
        using(var rsa=new RSACryptoServiceProvider(new CspParameters(24){Flags=CspProviderFlags.CreateEphemeralKey})){
            rsa.FromXmlString(Encoding.UTF8.GetString(Program.Resource("update-public.xml")));
            return rsa.VerifyHash(hash,CryptoConfig.MapNameToOID("SHA256"),signature);
        }
    }
    internal static async Task Install(Version version,Action<string> progress){
        if(version<=Current || version.Revision>=0 || version.Build<0)throw new InvalidDataException();
        string root="https://github.com/Honeyboy92/SehatSlot/releases/download/desktop-v"+version+"/SehatSlot-Windows-"+version+".exe";
        string path=Application.ExecutablePath;
        string stage=path+"."+Guid.NewGuid().ToString("N")+".tmp";
        string backup=path+".v"+Current.ToString(3)+".previous";
        try{
            using(var client=new HttpClient{Timeout=TimeSpan.FromMinutes(5), MaxResponseContentBufferSize=4096}){
                client.DefaultRequestHeaders.UserAgent.ParseAdd("SehatSlot-Windows/"+Current.ToString(3));
                var sig=await client.GetByteArrayAsync(root+".sig");
                using(var response=await client.GetAsync(root,HttpCompletionOption.ResponseHeadersRead)){
                    response.EnsureSuccessStatusCode();
                    var size=response.Content.Headers.ContentLength;
                    if(!size.HasValue || size<=0 || size>128*1024*1024)throw new InvalidDataException();
                    using(var input=await response.Content.ReadAsStreamAsync())
                    using(var file=new FileStream(stage,FileMode.CreateNew,FileAccess.Write,FileShare.None,65536,true))
                    using(var timeout=new System.Threading.CancellationTokenSource(TimeSpan.FromMinutes(5))){
                        byte[] buf=new byte[65536];
                        int n;
                        while((n=await input.ReadAsync(buf,0,buf.Length,timeout.Token))>0){
                            if(file.Position+n>size.Value)throw new InvalidDataException();
                            await file.WriteAsync(buf,0,n);
                            progress("Downloading "+file.Position*100/size.Value+"%");
                        }
                        if(file.Position!=size.Value)throw new EndOfStreamException();
                    }
                }
                progress("Verifying update...");
                using(var file=File.OpenRead(stage))
                using(var sha=SHA256.Create()){
                    if(!Authentic(sha.ComputeHash(file),sig))throw new CryptographicException();
                    var id=AssemblyName.GetAssemblyName(stage);
                    if(id.Name!=Assembly.GetExecutingAssembly().GetName().Name ||
                       id.Version!=new Version(version.Major,version.Minor,version.Build,0))throw new InvalidDataException();
                }
            }
            progress("Restarting...");
            File.Move(path,backup);
            try{
                File.Move(stage,path);
                Process.Start(new ProcessStartInfo(path,Program.Testing?"--self-test":""){UseShellExecute=false});
            }catch{
                if(File.Exists(path))File.Move(path,stage);
                File.Move(backup,path);
                throw;
            }
        }finally{if(File.Exists(stage))File.Delete(stage);}
    }
}
