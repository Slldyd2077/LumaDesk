using System;
using System.IO;
internal static class UpdateCheck {
    static string Read(string dir){return File.ReadAllText(Path.Combine(dir,"version"));}
    static void Make(string dir,string version){Directory.CreateDirectory(dir);File.WriteAllText(Path.Combine(dir,"version"),version);}
    static void Require(bool condition){if(!condition)throw new InvalidOperationException();}
    public static void Main(){
        string root=Path.Combine(Path.GetTempPath(),"lumadesk-update-check-"+Guid.NewGuid().ToString("N"));
        string app=Path.Combine(root,"Example"),backup=Path.Combine(root,"Previous");
        try{
            Make(app,"old");
            Require(!InstallTransaction.Switch(app,backup,backup,delegate{return false;},delegate{return false;}));
            Require(Read(app)=="old");
            Require(!InstallTransaction.Switch(app,backup,backup,delegate{Make(app,"incomplete");return true;},delegate{return false;}));
            Require(Read(app)=="old" && Read(Path.Combine(root,"Unconfirmed"))=="incomplete");
            Require(InstallTransaction.Switch(app,backup,backup,delegate{Make(app,"new");return true;},delegate{return Read(app)=="new";}));
            Require(Read(backup)=="old");
            Require(InstallTransaction.Switch(app,backup,Path.Combine(root,"Replaced"),null,delegate{return Read(app)=="old";}));
            Require(Read(app)=="old" && Read(Path.Combine(root,"Replaced"))=="new");
            Console.WriteLine("Canceled installation, verification failure, success and rollback passed");
        }finally{Directory.Delete(root,true);}
    }
}
