using System;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;

// Use a verified side copy, without ever moving the live program directory
// aside to start the installer. All files remain in user-owned locations.
internal static class InstallTransaction {
    internal static bool Plain(string path) {
        return Directory.Exists(path) && (File.GetAttributes(path)&FileAttributes.ReparsePoint)==0;
    }
    static void Check(bool value) { if(!value)throw new InvalidDataException(); }
    static string Hex(byte[] bytes) {return BitConverter.ToString(bytes).Replace("-","").ToLowerInvariant();}
    static FileSystemInfo[] Entries(string path){
        Check(Plain(path));
        var entries=new DirectoryInfo(path).GetFileSystemInfos().OrderBy(e=>e.Name,StringComparer.Ordinal).ToArray();
        foreach(var entry in entries)Check((entry.Attributes&FileAttributes.ReparsePoint)==0);
        return entries;
    }
    static string HashFile(string path){
        using(var digest=SHA256.Create())
        using(var stream=File.Open(path,FileMode.Open,FileAccess.Read,FileShare.Read))
            return Hex(digest.ComputeHash(stream));
    }
    static void Collect(string root,string prefix,SHA256 hash){
        foreach(var entry in Entries(root)){
            string name=prefix+entry.Name;
            string record;
            if(entry is DirectoryInfo){
                Collect(entry.FullName,name+"/",hash);
                record="dir\0"+name+"\0";
            }else{
                var file=(FileInfo)entry;
                record="file\0"+name+"\0"+file.Length.ToString(CultureInfo.InvariantCulture)+"\0"+HashFile(entry.FullName)+"\0";
            }
            var bytes=Encoding.UTF8.GetBytes(record);
            hash.TransformBlock(bytes,0,bytes.Length,bytes,0);
        }
    }
    // Same NUL-separated, UTF-8, ordinal, depth-first records as installer.cjs.
    internal static string Fingerprint(string path){
        using(var digest=SHA256.Create()){
            Collect(path,"",digest);
            digest.TransformFinalBlock(new byte[0],0,0);
            return Hex(digest.Hash);
        }
    }
    static void Copy(string source,string dest){
        Check(!Directory.Exists(dest)&&!File.Exists(dest));
        Directory.CreateDirectory(dest);
        Check(Plain(dest));
        foreach(var entry in Entries(source)){
            var output=Path.Combine(dest,entry.Name);
            if(entry is DirectoryInfo)Copy(entry.FullName,output);
            else File.Copy(entry.FullName,output,false);
        }
    }
    internal static void Snapshot(string source,string dest,string expected) {
        Check(Fingerprint(source)==expected);
        Copy(source,dest);
        Check(Fingerprint(dest)==expected);
    }
    static void Apply(string stage,string target,string preserved) {
        Check(Plain(stage)&&Plain(target));
        Directory.CreateDirectory(preserved);
        Check(Plain(preserved));
        var next=Entries(stage);
        var old=Entries(target);
        // Preserve unexpected and changed files in the transaction directory.
        // The running entry point itself is replaced last, never unlinked.
        foreach(var entry in old){
            if(!next.Any(n=>String.Equals(n.Name,entry.Name,StringComparison.OrdinalIgnoreCase) && (n is DirectoryInfo)==(entry is DirectoryInfo))){
                var to=Path.Combine(preserved,"extra-"+Guid.NewGuid().ToString("N"));
                if(entry is DirectoryInfo)Directory.Move(entry.FullName,to);
                else File.Move(entry.FullName,to);
            }
        }
        foreach(var entry in next.OrderBy(e=>String.Equals(e.Name,"LumaDesk.exe",StringComparison.OrdinalIgnoreCase)?1:0)){
            var file=Path.Combine(target,entry.Name);
            var prior=Path.Combine(preserved,entry.Name);
            if(entry is DirectoryInfo){
                Directory.CreateDirectory(file);
                Apply(entry.FullName,file,prior);
            }else if(File.Exists(file)){
                Check((File.GetAttributes(file)&FileAttributes.ReparsePoint)==0);
                File.Replace(entry.FullName,file,prior);
            }else File.Move(entry.FullName,file);
        }
    }
    // Interrupted recovery can be retried from the untouched side copy.
    internal static void Recover(string target,string source,string hash,string work,Func<bool> permitted=null) {
        Check(Plain(work) && Fingerprint(source)==hash);
        if(Plain(target) && Fingerprint(target)==hash)return;
        string id=Guid.NewGuid().ToString("N");
        string stage=Path.Combine(work,"Stage-"+id);
        Snapshot(source,stage,hash);
        Check(Fingerprint(source)==hash && (permitted==null || permitted()));
        Directory.CreateDirectory(target);
        Apply(stage,target,Path.Combine(work,"Preserved-"+id));
        Check(Fingerprint(target)==hash);
    }
    internal static bool Switch(string target,string backup,string work,string previousHash,Func<bool> launch,
                                Func<bool> verify,Action<string,string> saveRecovery,
                                Action repairChanged=null,Func<bool> idle=null) {
        Check(Plain(target)&&Plain(work));
        bool rollback=launch==null;
        if(rollback) Check(Fingerprint(backup)==previousHash);
        string restoreFrom=rollback?Path.Combine(work,"Current-"+Guid.NewGuid().ToString("N")):backup;
        string original=rollback?Fingerprint(target):previousHash;
        Snapshot(target,restoreFrom,original);
        saveRecovery(Path.GetFileName(restoreFrom),original);
        bool ok=false,applying=false;
        try{
            if(rollback){
                // Re-read the backup after waiting for shutdown and before
                // changing any installed file. The original backup is retained.
                Check(Fingerprint(backup)==previousHash);
                Recover(target,backup,previousHash,work,delegate{
                    applying=Fingerprint(target)==original && (idle==null || idle());
                    return applying;
                });
                Check(Fingerprint(target)==previousHash);
            }else{
                Check(Fingerprint(target)==original && (idle==null || idle()));
                applying=true;
                if(!launch())return false;
            }
            ok=verify() && (!rollback || Fingerprint(target)==previousHash);
            return ok;
        }finally{
            if(!ok && applying){
                if(rollback)Recover(target,restoreFrom,original,work,idle);
                else using(UpdateGuard.ExcludeWizard()){
                    if(UpdateGuard.Snapshot(target)!=original){
                        Check(repairChanged!=null && (idle==null || idle()));
                        repairChanged();
                        Check(Fingerprint(target)==original);
                    }
                }
            }
        }
    }
}
