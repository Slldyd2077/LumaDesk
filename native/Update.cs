using System;
using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text.RegularExpressions;
using System.Threading;

using System.Runtime.InteropServices;

internal static class ReleaseHandoff {
    static void Require(bool condition) {
        if (!condition) throw new InvalidOperationException();
    }
    static bool MatchesProduct(string file,string version) {
        if (!File.Exists(file) || (File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0) return false;
        FileVersionInfo info = FileVersionInfo.GetVersionInfo(file);
        return info.ProductName == "LumaDesk" && (info.ProductVersion == version || info.ProductVersion == version + ".0");
    }
    static bool HasResources(string path) {
        return File.Exists(Path.Combine(path,"resources","app.asar"))
            && File.Exists(Path.Combine(path,"resources","app.asar.unpacked","native","bin","trust.exe"));
    }
    static bool VersionAt(string path,string version) {
        return InstallTransaction.Plain(path) && MatchesProduct(Path.Combine(path,"LumaDesk.exe"),version) && HasResources(path);
    }
    // Only a missing entry point, the pre-transaction version, or the
    // specific incomplete replacement from this transaction is repairable.
    // Never restore over a complete replacement or an unrelated program.
    internal static bool Repairable(string target,string previous,string intended) {
        if(!Directory.Exists(target))return !File.Exists(target);
        if(!InstallTransaction.Plain(target))return false;
        string file=Path.Combine(target,"LumaDesk.exe");
        if(!File.Exists(file))return !Directory.Exists(file);
        if(MatchesProduct(file,previous))return true;
        return MatchesProduct(file,intended) && !HasResources(target);
    }
    static bool Exact(string a,string b) {
        return String.Equals(Path.GetFullPath(a).TrimEnd('\\'),Path.GetFullPath(b).TrimEnd('\\'),StringComparison.OrdinalIgnoreCase);
    }
    static bool OtherRunning(string target) {
        foreach (Process proc in Process.GetProcessesByName("LumaDesk")) {
            using(proc) {
                try { if (!proc.HasExited && Exact(proc.MainModule.FileName,Path.Combine(target,"LumaDesk.exe"))) return true; }
                catch { return true; }
            }
        }
        return false;
    }
    static void CheckDigest(FileStream stream,string expected) {
        using (SHA256 sha = SHA256.Create()) {
            stream.Position=0;
            string actual=BitConverter.ToString(sha.ComputeHash(stream)).Replace("-","").ToLowerInvariant();
            Require(actual==expected);
        }
    }
    static void Record(string work,string name,string value) {
        string file=Path.Combine(work,name);
        string tmp=Path.Combine(work,Guid.NewGuid().ToString("N"));
        File.WriteAllText(tmp,value);
        if(File.Exists(file))File.Replace(tmp,file,null);
        else File.Move(tmp,file);
    }
    [DllImport("user32.dll",CharSet=CharSet.Unicode)]
    static extern int MessageBox(IntPtr parent,string text,string caption,uint flags);
    // Manual recovery can run even when the GUI itself cannot launch. No
    // argument supplied by the user is interpreted as a destination path.
    static int Recovery(string programs,string target,string expectedNote=null) {
        string work=Path.GetFullPath(AppDomain.CurrentDomain.BaseDirectory).TrimEnd('\\');
        Require(InstallTransaction.Plain(programs)&&InstallTransaction.Plain(work));
        Require(Exact(Path.GetDirectoryName(work),programs) &&
                Regex.IsMatch(Path.GetFileName(work),@"\A\.lumadesk-update-[a-f0-9]{32}\z"));
        string note=UpdateGuard.ReadRecovery(programs,work,target);
        Require(expectedNote==null || expectedNote==note);
        string[] lines=note.Split('\n');
        string source=Path.Combine(work,lines[0]);
        string before=UpdateGuard.Snapshot(target);
        Require(VersionAt(source,lines[2])&&!OtherRunning(target));
        // A later completed installation must never be overwritten merely
        // because a stale transaction directory happens to remain.
        Require(Repairable(target,lines[2],lines[4]));
        bool zh=System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName=="zh";
        string question=zh?"\u66f4\u65b0\u4e2d\u65ad\uff0c\u786e\u8ba4\u6062\u590d\u672c\u673a\u7a0b\u5e8f\uff1f":
            "Update interrupted. Restore the previous local application?";
        if(MessageBox(IntPtr.Zero,question+"\nLumaDesk "+lines[2]+"\n"+target+"\nSHA-256 "+lines[1],
            "LumaDesk",0x134)!=6)return 2; // Warning, Yes/No, default No.
        Func<bool> unchanged=delegate {
            return UpdateGuard.ReadRecovery(programs,work,target)==note &&
                UpdateGuard.Snapshot(target)==before && VersionAt(source,lines[2]) &&
                Repairable(target,lines[2],lines[4]) && !OtherRunning(target);
        };
        Require(unchanged());
        InstallTransaction.Recover(target,source,lines[1],work,unchanged);
        Require(VersionAt(target,lines[2]) && InstallTransaction.Fingerprint(target)==lines[1]);
        Record(work,lines[3]=="install"?"outcome":"rollback-status","recovered");
        return 0;
    }
    static int Main(string[] args) {
        string pendingWork=null,resultFile=null;
        FileStream exclusive=null;
        Mutex installerBlock=null;
        try {
            Require(!new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator));
            string programs=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs");
            string target=Path.Combine(programs,"LumaDesk");
            exclusive=UpdateGuard.Acquire(programs);
            if(args.Length==1 && args[0]=="--recover"){
                installerBlock=UpdateGuard.ExcludeWizard();
                return Recovery(programs,target);
            }
            Require(args.Length==7 && (args[0]=="install" || args[0]=="rollback"));
            Require(Regex.IsMatch(args[1],@"\A[0-9a-f]{32}\z") && Regex.IsMatch(args[4],@"\A[0-9a-f]{64}\z") &&
                Regex.IsMatch(args[6],@"\A[0-9a-f]{64}\z"));
            for(int i=2;i<=3;i++) Require(Regex.IsMatch(args[i],@"\A\d{1,5}\.\d{1,5}\.\d{1,5}\z"));
            bool forward=args[0]=="install";
            if(forward){using(UpdateGuard.ExcludeWizard()){}}
            else installerBlock=UpdateGuard.ExcludeWizard();
            resultFile=forward?"outcome":"rollback-status";
            Require((new Version(args[3]).CompareTo(new Version(args[2]))>0)==forward && args[2]!=args[3]);
            string work=Path.Combine(programs,".lumadesk-update-"+args[1]);
            string previous=Path.Combine(work,"Previous");
            string setup=Path.Combine(work,"LumaDesk-Setup-x64.exe");
            Require(InstallTransaction.Plain(programs) && InstallTransaction.Plain(work));
            Require(Exact(AppDomain.CurrentDomain.BaseDirectory,work) && VersionAt(target,args[2]));
            if(!forward)Require(args[4]==args[6] && VersionAt(previous,args[3]) &&
                InstallTransaction.Fingerprint(previous)==args[6]);
            if(forward)Require((File.GetAttributes(setup)&FileAttributes.ReparsePoint)==0);
            using(FileStream stream=forward?File.Open(setup,FileMode.Open,FileAccess.Read,FileShare.Read):null)
            using(Process parent=Process.GetProcessById(Int32.Parse(args[5]))) {
                Require(Exact(parent.MainModule.FileName,Path.Combine(target,"LumaDesk.exe")));
                if(forward)CheckDigest(stream,args[4]);
                Console.WriteLine("ready");Console.Out.Flush();
                Require(Console.ReadLine()=="apply");
                Console.WriteLine("accepted");Console.Out.Flush();
                Require(parent.WaitForExit(60000));
                for(int n=0;n<50 && OtherRunning(target);n++)Thread.Sleep(120);
                Require(!OtherRunning(target) && VersionAt(target,args[2]) && InstallTransaction.Plain(work));
                Func<bool> launch=null;
                if(forward) {
                    launch=delegate {
                        CheckDigest(stream,args[4]);
                        Require(!OtherRunning(target));
                        // Keep the standard wizard and Windows attachment checks.
                        var options=new ProcessStartInfo(setup);
                        options.UseShellExecute=true;
                        options.WorkingDirectory=work;
                        options.Arguments="/NORESTART /NOCLOSEAPPLICATIONS /NORESTARTAPPLICATIONS /DIR=\""+target+"\"";
                        using(Process child=Process.Start(options)) {
                            if(child==null)return false;
                            child.WaitForExit();
                            return child.ExitCode==0;
                        }
                    };
                }
                string expectedNote=null;
                bool ok=InstallTransaction.Switch(target,previous,work,args[6],launch,
                    delegate {return VersionAt(target,args[3]);},
                    delegate(string saved,string hash) {
                        string note=String.Join("\n",new[]{saved,hash,args[2],args[0],args[3],Guid.NewGuid().ToString("N")});
                        Record(work,"recovery",note);
                        Record(programs,".lumadesk-transaction",UpdateGuard.Token(work,note));
                        Record(work,resultFile,"pending");
                        pendingWork=work;
                        expectedNote=note;
                    },delegate {
                        // The wizard runs independently. If its failure left
                        // changed files, do not silently undo an intervening
                        // restart or installation. Re-enter guarded recovery.
                        Require(expectedNote!=null && Recovery(programs,target,expectedNote)==0);
                    },delegate { return !OtherRunning(target); });
                Record(work,resultFile,ok?(forward?"installed":"restored"):"recovered");
                return ok?0:2;
            }
        }catch{
            if(pendingWork!=null)try{Record(pendingWork,resultFile,"interrupted");}catch{}
            return 1;
        }finally{
            if(installerBlock!=null)installerBlock.Dispose();
            if(exclusive!=null)exclusive.Dispose();
        }
    }
}
