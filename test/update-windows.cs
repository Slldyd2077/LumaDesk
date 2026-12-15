using System;
using System.IO;
using System.Diagnostics;
[assembly:System.Reflection.AssemblyProduct("LumaDesk")]
[assembly:System.Reflection.AssemblyInformationalVersion("0.8.0")]
internal static class UpdateCheck {
    static string Read(string dir){return File.ReadAllText(Path.Combine(dir,"version"));}
    static void Make(string dir,string version){
        Directory.CreateDirectory(dir);
        File.WriteAllText(Path.Combine(dir,"version"),version);
        File.WriteAllText(Path.Combine(dir,"LumaDesk.exe"),"fixture, not executable: "+version);
    }
    static void Require(bool condition){if(!condition)throw new InvalidOperationException();}
    static void Reject(Action action){
        try{action();}
        catch(InvalidDataException){return;}
        throw new InvalidOperationException("Expected rejected transaction");
    }
    public static void Main(string[] args){
        if(args.Length==2 && args[0]=="probe-lock"){
            try{using(UpdateGuard.Acquire(args[1])){}}
            catch(IOException){return;}
            throw new InvalidOperationException("Competing recoveries acquired the same target");
        }
        if(args.Length==2){
            Require(InstallTransaction.Fingerprint(args[0])==args[1]);
            Console.WriteLine("Installer and native backup digests agree");
            return;
        }
        string root=Path.Combine(Path.GetTempPath(),"lumadesk-update-check-"+Guid.NewGuid().ToString("N"));
        string app=Path.Combine(root,"Example");
        var noRecord=new Action<string,string>(delegate(string source,string fingerprint){});
        try{
            Make(app,"old");
            var original=InstallTransaction.Fingerprint(app);
            var b1=Path.Combine(root,"Previous1");
            Require(!InstallTransaction.Switch(app,b1,root,original,
                delegate{Require(Read(app)=="old");return false;},delegate{return true;},noRecord));
            Require(InstallTransaction.Fingerprint(app)==original);
            var b2=Path.Combine(root,"Previous2");
            Require(!InstallTransaction.Switch(app,b2,root,original,
                delegate{
                    Require(Read(app)=="old");
                    Make(app,"partial");
                    File.WriteAllText(Path.Combine(app,"unexpected.dll"),"incomplete");
                    return true;
                },delegate{return false;},noRecord,delegate{InstallTransaction.Recover(app,b2,original,root);}));
            Require(InstallTransaction.Fingerprint(app)==original);
            // A new app process may appear while the independent wizard
            // is open. Automatic recovery must leave the changed tree alone.
            var race=Path.Combine(root,"Restarted");
            Reject(delegate{
                bool running=false;
                InstallTransaction.Switch(app,race,root,original,delegate{Make(app,"reopened");running=true;return false;},
                    delegate{return false;},noRecord,delegate{throw new Exception("Must not restore");},delegate{return !running;});
            });
            Require(Read(app)=="reopened" && InstallTransaction.Fingerprint(race)==original);
            Reject(delegate{InstallTransaction.Recover(app,race,original,root,delegate{return false;});});
            Require(Read(app)=="reopened");
            InstallTransaction.Recover(app,race,original,root);
            var b3=Path.Combine(root,"Previous3");
            Require(InstallTransaction.Switch(app,b3,root,original,
                delegate{Require(Read(app)=="old");Make(app,"new");return true;},delegate{return Read(app)=="new";},noRecord));
            Require(InstallTransaction.Fingerprint(b3)==original);
            string upgraded=InstallTransaction.Fingerprint(app);
            // A replacement with the same version is still a different tree.
            File.AppendAllText(Path.Combine(b3,"LumaDesk.exe"),"changed");
            Reject(delegate{InstallTransaction.Switch(app,b3,root,original,null,delegate{return true;},noRecord);});
            Require(InstallTransaction.Fingerprint(app)==upgraded);
            Reject(delegate{
                InstallTransaction.Switch(app,b1,root,original,null,delegate{return true;},
                    delegate(string name,string hash){File.AppendAllText(Path.Combine(b1,"LumaDesk.exe"),"late");});
            });
            Require(InstallTransaction.Fingerprint(app)==upgraded);
            Reject(delegate{
                InstallTransaction.Switch(app,b2,root,original,null,delegate{return true;},
                    delegate(string name,string hash){Make(app,"another-complete-install");});
            });
            Require(Read(app)=="another-complete-install");
            Make(app,"new");
            Require(InstallTransaction.Switch(app,b2,root,original,null,delegate{return Read(app)=="old";},noRecord));
            Require(InstallTransaction.Fingerprint(app)==original);
            // Simulate a killed wizard by starting with only part of the new tree.
            Make(app,"interrupted");
            File.Delete(Path.Combine(app,"version"));
            InstallTransaction.Recover(app,b2,original,root);
            Require(InstallTransaction.Fingerprint(app)==original);
            var partial=Path.Combine(root,"PartiallyInstalled");
            Require(ReleaseHandoff.Repairable(partial,"0.7.1","0.8.0"));
            Directory.CreateDirectory(partial);
            File.Copy(Process.GetCurrentProcess().MainModule.FileName,Path.Combine(partial,"LumaDesk.exe"));
            Require(ReleaseHandoff.Repairable(partial,"0.7.1","0.8.0"));
            Require(ReleaseHandoff.Repairable(partial,"0.8.0","0.8.1"));
            Require(!ReleaseHandoff.Repairable(partial,"0.6.0","0.7.0"));
            var bin=Path.Combine(partial,"resources","app.asar.unpacked","native","bin");
            Directory.CreateDirectory(bin);
            File.WriteAllText(Path.Combine(partial,"resources","app.asar"),"fixture");
            Require(ReleaseHandoff.Repairable(partial,"0.7.1","0.8.0"));
            File.WriteAllText(Path.Combine(bin,"trust.exe"),"fixture");
            Require(!ReleaseHandoff.Repairable(partial,"0.7.1","0.8.0"));
            Require(!ReleaseHandoff.Repairable(partial,"0.6.0","0.7.0"));
            Require(ReleaseHandoff.Repairable(partial,"0.8.0","0.8.1"));
            using(UpdateGuard.Acquire(root)){
                var probe=new ProcessStartInfo(Process.GetCurrentProcess().MainModule.FileName,"probe-lock \""+root+"\"");
                probe.UseShellExecute=false;
                using(var child=Process.Start(probe)){Require(child.WaitForExit(10000)&&child.ExitCode==0);}
            }
            using(UpdateGuard.Acquire(root)){}
            bool refused=false;
            using(UpdateGuard.ExcludeWizard()){
                try{using(UpdateGuard.ExcludeWizard()){}}
                catch(IOException){refused=true;}
            }
            Require(refused);
            string record="Previous\n"+original+"\n0.7.1\ninstall\n0.8.0\n"+Guid.NewGuid().ToString("N");
            var work=Path.Combine(root,"Transaction");
            Directory.CreateDirectory(work);
            InstallTransaction.Snapshot(app,Path.Combine(work,"Previous"),original);
            File.WriteAllText(Path.Combine(work,"recovery"),record);
            File.WriteAllText(Path.Combine(work,"outcome"),"pending");
            File.WriteAllText(Path.Combine(root,".lumadesk-transaction"),UpdateGuard.Token(work,record));
            Require(UpdateGuard.ReadRecovery(root,work,app)==record);
            File.WriteAllText(Path.Combine(work,"outcome"),"installed");
            Reject(delegate{UpdateGuard.ReadRecovery(root,work,app);});
            File.WriteAllText(Path.Combine(work,"outcome"),"pending");
            File.WriteAllText(Path.Combine(root,".lumadesk-transaction"),new String('d',64));
            Reject(delegate{UpdateGuard.ReadRecovery(root,work,app);});
            var change=Path.Combine(app,"shape");
            File.WriteAllText(change,"before");
            string source=Path.Combine(root,"Changed");
            InstallTransaction.Snapshot(app,source,InstallTransaction.Fingerprint(app));
            File.Delete(change);
            Directory.CreateDirectory(change);
            File.WriteAllText(Path.Combine(change,"child"),"after");
            var changed=Path.Combine(root,"Changed2");
            InstallTransaction.Snapshot(app,changed,InstallTransaction.Fingerprint(app));
            InstallTransaction.Recover(app,source,InstallTransaction.Fingerprint(source),root);
            Require(File.Exists(change));
            InstallTransaction.Recover(app,changed,InstallTransaction.Fingerprint(changed),root);
            Require(Directory.Exists(change));
            Console.WriteLine("Check passed: wizard exclusion, concurrent recovery, changed status, obsolete records and file/directory swaps");
            Console.WriteLine("Cancel, failed verification, interrupted repair, backup tampering and rollback passed");
        }finally{Directory.Delete(root,true);}
    }
}
