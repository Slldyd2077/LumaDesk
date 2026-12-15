using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
// This test-only entry point forwards Playwright's developer runtime flags.
// It isn't compiled into the distributable LumaDesk-MCP.exe.
internal static class PipeFixture {
    public static int Main(string[] args){
        if(Environment.GetEnvironmentVariable("LUMA_DRY_RUN")!="1" ||
            String.IsNullOrEmpty(Environment.GetEnvironmentVariable("LUMA_TEST_ROOT")) ||
            args.Length<3||!args.Contains("--mcp-stdio")||
            !Path.GetFileName(args[0]).Equals("electron.exe",StringComparison.OrdinalIgnoreCase)||
            args.Any(arg=>arg.Contains("\"")))return 2;
        Process desktop=null;
        int status=McpBridge.Run(delegate(string route){
            var all=args.Skip(1).Select(a=>"\""+a+"\"").ToList();
            all.Insert(0,"--mcp-local="+route);
            var start=new ProcessStartInfo(args[0],String.Join(" ",all));
            start.UseShellExecute=false;
            desktop=Process.Start(start);
            remembered=desktop.Id;
            return desktop;
        });
        // Keep Playwright attached for the desktop status assertion after EOF.
        if(desktop!=null)try{Process.GetProcessById(remembered).WaitForExit(25000);}catch(ArgumentException){}
        return status;
    }
    static int remembered;
}
