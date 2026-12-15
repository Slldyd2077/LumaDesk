using System;
using System.IO;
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
                },delegate{return false;},noRecord));
            Require(InstallTransaction.Fingerprint(app)==original);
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
            Require(InstallTransaction.Switch(app,b2,root,original,null,delegate{return Read(app)=="old";},noRecord));
            Require(InstallTransaction.Fingerprint(app)==original);
            // Simulate a killed wizard by starting with only part of the new tree.
            Make(app,"interrupted");
            File.Delete(Path.Combine(app,"version"));
            InstallTransaction.Recover(app,b2,original,root);
            Require(InstallTransaction.Fingerprint(app)==original);
            Console.WriteLine("Cancel, failed verification, interrupted repair, backup tampering and rollback passed");
        }finally{Directory.Delete(root,true);}
    }
}
