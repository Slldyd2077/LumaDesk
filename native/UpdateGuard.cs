using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

// File-share exclusion is scoped to the actual per-user target across
// Windows sessions. The additional named mutex is held by the Inno wizard
// itself, so an orphaned wizard also excludes recovery.
internal static class UpdateGuard {
    internal const string Wizard=@"Global\io.github.slldyd2077.lumadesk.install.v1";
    internal static FileStream Acquire(string programs){
        if(!InstallTransaction.Plain(programs))throw new IOException();
        string name=Path.Combine(programs,".lumadesk-update.lock");
        if(File.Exists(name)&&(File.GetAttributes(name)&FileAttributes.ReparsePoint)!=0)throw new IOException();
        return new FileStream(name,FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None);
    }
    internal static Mutex ExcludeWizard(){
        bool made;
        Mutex owner=new Mutex(false,Wizard,out made);
        if(!made){owner.Dispose();throw new IOException("An installer or recovery operation is active");}
        return owner;
    }
    internal static string Token(string directory,string content){
        using(var hash=SHA256.Create())return BitConverter.ToString(
            hash.ComputeHash(Encoding.UTF8.GetBytes(directory+"\0"+content))).Replace("-","").ToLowerInvariant();
    }
    static string Small(string path,int cap){
        if(!File.Exists(path)||(File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0||new FileInfo(path).Length>cap)
            throw new InvalidDataException();
        return File.ReadAllText(path);
    }
    internal static string ReadRecovery(string programs,string work,string target){
        string note=Small(Path.Combine(work,"recovery"),512);
        string[] lines=note.Split('\n');
        if(lines.Length!=6 || !Regex.IsMatch(lines[0],@"\A(Previous|Current-[0-9a-f]{32})\z") ||
           !Regex.IsMatch(lines[1],@"\A[0-9a-f]{64}\z") ||
           !Regex.IsMatch(lines[2],@"\A\d{1,5}\.\d{1,5}\.\d{1,5}\z") ||
           !(lines[3]=="install"||lines[3]=="rollback") ||
           !Regex.IsMatch(lines[4],@"\A\d{1,5}\.\d{1,5}\.\d{1,5}\z") ||
           !Regex.IsMatch(lines[5],@"\A[0-9a-f]{32}\z"))throw new InvalidDataException();
        string marker=Small(Path.Combine(programs,".lumadesk-transaction"),128);
        if(marker!=Token(work,note))throw new InvalidDataException();
        string status=Small(Path.Combine(work,lines[3]=="install"?"outcome":"rollback-status"),64);
        if(status!="pending" && status!="interrupted")throw new InvalidDataException();
        if(Directory.Exists(target) && !InstallTransaction.Plain(target))throw new InvalidDataException();
        if(InstallTransaction.Fingerprint(Path.Combine(work,lines[0]))!=lines[1])throw new InvalidDataException();
        return note;
    }
    internal static string Snapshot(string target){
        return Directory.Exists(target)?InstallTransaction.Fingerprint(target):"absent";
    }
}
