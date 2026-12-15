using System;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Threading;
using Microsoft.Win32.SafeHandles;

// The Windows GUI subsystem does not consistently expose inherited stdin.
// Launch one visible sibling desktop. This adapter has no tools, credentials
// or approval authority. A pipe lives only as long as this invocation.
internal static class McpBridge {
    [DllImport("kernel32.dll")]
    static extern IntPtr GetStdHandle(int which);
    [DllImport("kernel32.dll")]
    static extern uint GetFileType(IntPtr handle);
    [DllImport("kernel32.dll",SetLastError=true)]
    static extern bool GetNamedPipeClientProcessId(SafePipeHandle pipe,out uint pid);

    static void Pump(Stream from,Stream to,ManualResetEvent end){
        var worker=new Thread(delegate(){
            try{
                byte[] buffer=new byte[16384];
                for(;;){
                    int n=from.Read(buffer,0,buffer.Length);
                    if(n<=0)break;
                    to.Write(buffer,0,n);
                    to.Flush();
                }
            }catch(IOException){}catch(ObjectDisposedException){}
            finally{end.Set();}
        });
        worker.IsBackground=true;
        worker.Start();
    }
    internal static int Run(Func<string,Process> launch){
        if(GetFileType(GetStdHandle(-10))!=3 || GetFileType(GetStdHandle(-11))!=3)return 2;
        var sid=WindowsIdentity.GetCurrent().User;
        if(sid==null)return 2;
        var acl=new PipeSecurity();
        acl.SetAccessRuleProtection(true,false);
        acl.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.NetworkSid,null),
            PipeAccessRights.FullControl,AccessControlType.Deny));
        acl.AddAccessRule(new PipeAccessRule(sid,PipeAccessRights.FullControl,AccessControlType.Allow));
        string route=Guid.NewGuid().ToString("N");
        // An unrelated process connecting first only causes this launch to fail.
        using(var pipe=new NamedPipeServerStream("lumadesk-mcp-"+route,PipeDirection.InOut,1,
            PipeTransmissionMode.Byte,PipeOptions.Asynchronous,65536,65536,acl))
        using(var child=launch(route)){
            if(child==null)return 3;
            var pending=pipe.BeginWaitForConnection(null,null);
            var timer=Stopwatch.StartNew();
            while(!pending.AsyncWaitHandle.WaitOne(100)){
                if(child.HasExited||timer.ElapsedMilliseconds>30000)return 3;
            }
            pipe.EndWaitForConnection(pending);
            uint actual;
            if(!GetNamedPipeClientProcessId(pipe.SafePipeHandle,out actual) || actual!=(uint)child.Id ||
               child.HasExited)return 4;
            var done=new ManualResetEvent(false);
            Pump(Console.OpenStandardInput(),pipe,done);
            Pump(pipe,Console.OpenStandardOutput(),done);
            while(!done.WaitOne(350))if(child.HasExited)break;
            // Never terminate a user's desktop when the MCP client closes.
            return 0;
        }
    }
    static int Main(string[] args){
        try{
            if(args.Length!=0)return 2;
            string dir=AppDomain.CurrentDomain.BaseDirectory;
            string app=Path.Combine(dir,"LumaDesk.exe");
            if(!File.Exists(app)||(File.GetAttributes(app)&FileAttributes.ReparsePoint)!=0)return 2;
            return Run(delegate(string route){
                var start=new ProcessStartInfo(app,"--mcp-stdio --mcp-local="+route);
                start.UseShellExecute=false;
                start.WorkingDirectory=dir;
                // Chromium can write a startup newline to its inherited stdout
                // on Windows. Keep both GUI streams separate from JSON-RPC.
                start.RedirectStandardInput=true;
                start.RedirectStandardOutput=true;
                start.RedirectStandardError=true;
                var child=Process.Start(start);
                if(child==null)return null;
                child.StandardInput.Close();
                child.BeginOutputReadLine();
                child.BeginErrorReadLine();
                return child;
            });
        }catch{return 1;}
    }
}
