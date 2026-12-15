using System;
using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text.RegularExpressions;
using System.Threading;

internal static class InstallTransaction {
    internal static bool Plain(string path) {
        return Directory.Exists(path) && (File.GetAttributes(path) & FileAttributes.ReparsePoint) == 0;
    }

    // Move, never erase, either version. The previous directory contains
    // all of its original application files, including the uninstaller.
    internal static bool Switch(string target, string alternate, string held, Func<bool> install, Func<bool> verify) {
        if (!Plain(target) || Directory.Exists(held) || File.Exists(held)) throw new IOException();
        bool rollback = install == null;
        if (rollback && !Plain(alternate)) throw new IOException();
        Directory.Move(target,held);
        bool ok = false;
        try {
            if (rollback) Directory.Move(alternate,target);
            else if (!install()) return false;
            ok = Plain(target) && verify();
            return ok;
        } finally {
            if (!ok) {
                if (Directory.Exists(target)) {
                    if (!Plain(target)) throw new IOException();
                    string failed = rollback ? alternate : Path.Combine(Path.GetDirectoryName(held),"Unconfirmed");
                    Directory.Move(target,failed);
                }
                Directory.Move(held,target);
            }
        }
    }
}

internal static class ReleaseHandoff {
    static void Require(bool condition) {
        if (!condition) throw new InvalidOperationException();
    }
    static bool VersionAt(string path,string version) {
        if (!InstallTransaction.Plain(path)) return false;
        string file = Path.Combine(path,"LumaDesk.exe");
        if (!File.Exists(file) || (File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0) return false;
        FileVersionInfo info = FileVersionInfo.GetVersionInfo(file);
        return info.ProductName == "LumaDesk" && (info.ProductVersion == version || info.ProductVersion == version + ".0")
            && File.Exists(Path.Combine(path,"resources","app.asar"))
            && File.Exists(Path.Combine(path,"resources","app.asar.unpacked","native","bin","trust.exe"));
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
    static int Main(string[] args) {
        try {
            Require(args.Length==6 && (args[0]=="install" || args[0]=="rollback"));
            Require(Regex.IsMatch(args[1],@"\A[0-9a-f]{32}\z") && Regex.IsMatch(args[4],@"\A[0-9a-f]{64}\z"));
            for(int i=2;i<=3;i++) Require(Regex.IsMatch(args[i],@"\A\d{1,5}\.\d{1,5}\.\d{1,5}\z"));
            Require(!new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator));
            bool forward=args[0]=="install";
            Require((new Version(args[3]).CompareTo(new Version(args[2]))>0)==forward && args[2]!=args[3]);
            string programs=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs");
            string target=Path.Combine(programs,"LumaDesk");
            string work=Path.Combine(programs,".lumadesk-update-"+args[1]);
            string previous=Path.Combine(work,"Previous");
            string result=Path.Combine(work,"outcome");
            string setup=Path.Combine(work,"LumaDesk-Setup-x64.exe");
            Require(InstallTransaction.Plain(programs) && InstallTransaction.Plain(work));
            Require(Exact(AppDomain.CurrentDomain.BaseDirectory,work) && VersionAt(target,args[2]));
            if(!forward) Require(VersionAt(previous,args[3]));
            if(forward) Require((File.GetAttributes(setup) & FileAttributes.ReparsePoint)==0);
            using(FileStream stream=forward?File.Open(setup,FileMode.Open,FileAccess.Read,FileShare.Read):null)
            using(Process parent=Process.GetProcessById(Int32.Parse(args[5]))) {
                Require(Exact(parent.MainModule.FileName,Path.Combine(target,"LumaDesk.exe")));
                if(forward) CheckDigest(stream,args[4]);
                Console.WriteLine("ready");
                Console.Out.Flush();
                Require(Console.ReadLine()=="apply");
                Console.WriteLine("accepted");
                Console.Out.Flush();
                Require(parent.WaitForExit(60000));
                for (int n=0;n<50 && OtherRunning(target);n++) Thread.Sleep(120);
                Require(!OtherRunning(target) && VersionAt(target,args[2]) && InstallTransaction.Plain(work));
                Func<bool> launch = null;
                if(forward) {
                    CheckDigest(stream,args[4]);
                    launch = delegate {
                        // Use the user's normal shell and the full Inno wizard.
                        // Do not disable attachment checks or request elevation.
                        ProcessStartInfo options=new ProcessStartInfo(setup);
                        options.UseShellExecute=true;
                        options.WorkingDirectory=work;
                        options.Arguments="/NORESTART /NOCLOSEAPPLICATIONS /NORESTARTAPPLICATIONS /DIR=\""+target+"\"";
                        using(Process child=Process.Start(options)) {
                            if(child==null) return false;
                            child.WaitForExit();
                            return child.ExitCode==0;
                        }
                    };
                }
                bool ok=InstallTransaction.Switch(target,previous,forward?previous:Path.Combine(work,"Replaced"),launch,
                    delegate {return VersionAt(target,args[3]);});
                string tmp=Path.Combine(work,Guid.NewGuid().ToString("N"));
                File.WriteAllText(tmp,ok?(forward?"installed":"restored"):"recovered");
                if(File.Exists(result))File.Replace(tmp,result,null);else File.Move(tmp,result);
                return ok ? 0 : 2;
            }
        } catch { return 1; }
    }
}
