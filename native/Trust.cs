using System;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;

// Only LumaDesk's own generic grant items for the current Windows login.
// No user-selected target, roaming item, password input or enumeration.
internal static class LumaDeskGrant {
    const string Service = "LumaDesk/DeviceAccess/v2/";
    const uint Generic = 1, LocalMachine = 2;
    const int NotFound = 1168;

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct Item {
        public uint Flags, Type;
        public string TargetName, Comment;
        public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
        public uint Size;
        public IntPtr Blob;
        public uint Persist, AttributeCount;
        public IntPtr Attributes;
        public string TargetAlias, UserName;
    }
    [DllImport("Advapi32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern bool CredWriteW(ref Item item, uint flags);
    [DllImport("Advapi32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern bool CredReadW(string name, uint type, uint flags, out IntPtr item);
    [DllImport("Advapi32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern bool CredDeleteW(string name, uint type, uint flags);
    [DllImport("Advapi32.dll")]
    static extern void CredFree(IntPtr item);

    static string Handle(string line) {
        string[] f = line.Split('\t');
        if (f.Length != 3 || !Regex.IsMatch(f[1], @"\A[A-Za-z0-9_-]{43}\z")) return "error";
        string name = Service + f[1];
        if (f[0] == "erase") {
            return CredDeleteW(name,Generic,0) || Marshal.GetLastWin32Error()==NotFound ? "ok" : "error";
        }
        if (f[0] == "get") {
            IntPtr p;
            if (!CredReadW(name,Generic,0,out p)) return Marshal.GetLastWin32Error()==NotFound ? "absent" : "error";
            try {
                Item item=(Item)Marshal.PtrToStructure(p,typeof(Item));
                if(item.Size==0 || item.Size>1200 || item.TargetName!=name || item.Type!=Generic) return "error";
                byte[] bytes=new byte[item.Size];
                Marshal.Copy(item.Blob,bytes,0,bytes.Length);
                string data=Convert.ToBase64String(bytes);
                Array.Clear(bytes,0,bytes.Length);
                return "item:"+data;
            } finally { CredFree(p); }
        }
        if (f[0] == "put") {
            byte[] bytes=Convert.FromBase64String(f[2]);
            if (bytes.Length==0 || bytes.Length>1200) return "error";
            GCHandle handle=GCHandle.Alloc(bytes,GCHandleType.Pinned);
            try {
                Item item=new Item{Type=Generic,TargetName=name,Size=(uint)bytes.Length,
                    Blob=handle.AddrOfPinnedObject(),Persist=LocalMachine,UserName="LumaDesk"};
                return CredWriteW(ref item,0) ? "ok" : "error";
            } finally { Array.Clear(bytes,0,bytes.Length);handle.Free(); }
        }
        return "error";
    }
    static int Main() {
        string line;
        while ((line=Console.ReadLine())!=null) {
            if (line.Length>2048) return 2;
            try { Console.WriteLine(Handle(line)); }
            catch { Console.WriteLine("error"); }
        }
        return 0;
    }
}
