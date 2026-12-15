using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Text;
using System.Threading;
using System.Windows.Automation;

[DataContract]
sealed class WindowRef {
    [DataMember] public string windowId;
    [DataMember] public string app;
    [DataMember] public int display;
}
[DataContract]
sealed class FocusResponse {
    [DataMember] public string type="assist";
    [DataMember] public string job;
    [DataMember(EmitDefaultValue=false)] public string error, app, windowId, focusId, role;
    [DataMember(EmitDefaultValue=false)] public int? display;
    [DataMember(EmitDefaultValue=false)] public bool canType, multiline, posted, activated;
    [DataMember(EmitDefaultValue=false)] public bool? match;
    [DataMember(EmitDefaultValue=false)] public WindowRef[] windows;
}

// UI Automation is consulted only after an explicit signed application
// grant. Never use titles, control names or values to infer the type of
// a field. Unknown secure-field and geometry states are non-actionable.
static partial class Input {
    delegate bool VisitWindow(IntPtr window,IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumWindows(VisitWindow visit,IntPtr data);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window,out uint process);

    class ApprovedWindow {
        public IntPtr Handle;
        public uint Pid;
        public WindowRef Public;
    }
    class FocusCheck {
        public ApprovedWindow Owner;
        public AutomationElement Element;
        public string Id=Guid.NewGuid().ToString("D");
        public Stopwatch Age=Stopwatch.StartNew();
        public string Role;
        public bool Editable;
        public bool Multiline;
    }
    static FocusCheck lastFocus;
    static readonly Dictionary<string,ApprovedWindow> knownWindows=new Dictionary<string,ApprovedWindow>();
    static readonly DataContractJsonSerializer FocusJson=new DataContractJsonSerializer(typeof(FocusResponse));
    static bool Fresh(Packet p){
        long now=(DateTime.UtcNow.Ticks-621355968000000000L)/TimeSpan.TicksPerMillisecond;
        return p.until.HasValue && p.until.Value>now && p.until.Value-now<=2000;
    }
    static int ScreenOf(Packet p,double x,double y,double right,double bottom,double border){
        if(p.rects==null || p.rects.Length>20 || p.rects.Length%5!=0 || !(right>x && bottom>y))return 0;
        int slot=0;
        for(int i=0;i<p.rects.Length;i+=5){
            int l=p.rects[i+1],t=p.rects[i+2],w=p.rects[i+3],h=p.rects[i+4];
            if(x>=l-border && y>=t-border && right<=l+w+border && bottom<=t+h+border){
                if(slot!=0)return 0;
                slot=p.rects[i];
            }
        }
        return slot;
    }
    static string Family(uint pid){
        string path;
        using(Process app=Process.GetProcessById((int)pid)){
            path=Path.GetFullPath(app.MainModule.FileName);
        }
        string windows=Environment.GetFolderPath(Environment.SpecialFolder.Windows);
        string local=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        if(IsAt(path,windows,"explorer.exe"))return "explorer";
        if(IsAt(path,windows,@"System32\notepad.exe")||IsAt(path,windows,"notepad.exe"))return "notepad";
        foreach(string root in new[]{Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
          Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),local}){
            if(String.IsNullOrEmpty(root))continue;
            if(IsAt(path,root,@"Google\Chrome\Application\chrome.exe"))return "chrome";
            if(IsAt(path,root,@"Microsoft\Edge\Application\msedge.exe"))return "edge";
            if(IsAt(path,root,@"Microsoft VS Code\Code.exe")||IsAt(path,root,@"Programs\Microsoft VS Code\Code.exe"))return "code";
            if(root!=local && path.StartsWith(Path.Combine(root,@"WindowsApps\Microsoft.WindowsNotepad_"),StringComparison.OrdinalIgnoreCase)
               && path.EndsWith(@"__8wekyb3d8bbwe\Notepad\Notepad.exe",StringComparison.OrdinalIgnoreCase))return "notepad";
        }
        return null;
    }
    static bool IsAt(string path,string dir,string file){
        return !String.IsNullOrEmpty(dir) && String.Equals(path,Path.Combine(dir,file),StringComparison.OrdinalIgnoreCase);
    }
    static ApprovedWindow Describe(IntPtr window,Packet p){
        try{
            Rect rect;
            uint pid;
            if(!Fresh(p)||window==IntPtr.Zero||!IsWindowVisible(window)||IsIconic(window)||
               !GetWindowRect(window,out rect)||GetWindowThreadProcessId(window,out pid)==0)return null;
            // Allow Windows' invisible resize border around a maximized app.
            int slot=ScreenOf(p,rect.left,rect.top,rect.right,rect.bottom,12);
            if(slot<=0)return null;
            string family=Family(pid);
            if(family==null||p.apps==null||!p.apps.Contains(family))return null;
            var existing=knownWindows.Values.FirstOrDefault(w=>w.Handle==window && w.Pid==pid &&
                w.Public.app==family && w.Public.display==slot);
            return existing ?? new ApprovedWindow{Handle=window,Pid=pid,
                Public=new WindowRef{app=family,display=slot,windowId=Guid.NewGuid().ToString("D")}};
        }catch{return null;}
    }
    static FocusCheck CurrentControl(Packet p){
        var window=Describe(GetForegroundWindow(),p);
        if(window==null)return null;
        var el=AutomationElement.FocusedElement;
        if(el==null || el.Current.ProcessId!=window.Pid || !el.Current.HasKeyboardFocus)return null;
        object protectedField=el.GetCurrentPropertyValue(AutomationElement.IsPasswordProperty,true);
        if(!(protectedField is bool) || (bool)protectedField)return null;
        var bounds=el.Current.BoundingRectangle;
        if(ScreenOf(p,bounds.Left,bounds.Top,bounds.Right,bounds.Bottom,0)!=window.Public.display)return null;
        var type=el.Current.ControlType;
        bool input=type==ControlType.Edit || type==ControlType.Document || type==ControlType.ComboBox;
        string role=type==ControlType.Document?"document":input?"edit":"other";
        string cls=el.Current.ClassName??"",aid=(el.Current.AutomationId??"").ToLowerInvariant();
        string app=window.Public.app;
        if(input && ((app=="explorer" && (aid=="41477" || aid=="addresseditbox")) ||
            ((app=="chrome"||app=="edge") && (cls=="Chrome_OmniboxView"||aid=="omnibox"))))role="address";
        else if(input && (aid=="searchbox"||aid=="searcheditbox"||aid=="searchinput"))role="search";
        object pattern;
        bool editable=input && el.Current.IsEnabled && el.TryGetCurrentPattern(ValuePattern.Pattern,out pattern)
            && !((ValuePattern)pattern).Current.IsReadOnly;
        if(!Fresh(p)||GetForegroundWindow()!=window.Handle)return null;
        return new FocusCheck{Owner=window,Element=el,Role=role,Editable=editable,
            Multiline=editable && app=="notepad" && (cls=="Edit" || cls.StartsWith("RichEdit",StringComparison.OrdinalIgnoreCase))};
    }
    static bool SameFocus(FocusCheck focus,Packet p){
        var current=CurrentControl(p);
        return current!=null && current.Owner.Handle==focus.Owner.Handle && current.Owner.Pid==focus.Owner.Pid &&
            current.Owner.Public.display==p.slot && current.Role==focus.Role && current.Editable==focus.Editable &&
            Automation.Compare(focus.Element,current.Element) && Fresh(p);
    }
    static FocusResponse AssistedAction(Packet p){
        var denied=new FocusResponse{error="focus"};
        if(dryRun || !Fresh(p) || Keys.Count!=0 || Buttons.Count!=0)return denied;
        if(p.op=="windows"){
            knownWindows.Clear();
            EnumWindows(delegate(IntPtr handle,IntPtr ignored){
                var window=Describe(handle,p);
                if(window!=null)knownWindows[window.Public.windowId]=window;
                return knownWindows.Count<32 && Fresh(p);
            },IntPtr.Zero);
            return new FocusResponse{windows=knownWindows.Values.Select(w=>w.Public).ToArray()};
        }
        if(p.op=="activate"){
            ApprovedWindow saved;
            if(p.target==null||!knownWindows.TryGetValue(p.target,out saved)||saved.Public.display!=p.slot ||
               Describe(saved.Handle,p)!=saved||!Fresh(p))return denied;
            lastFocus=null;
            if(!SetForegroundWindow(saved.Handle)||GetForegroundWindow()!=saved.Handle)return new FocusResponse{error="unconfirmed"};
            return new FocusResponse{activated=true};
        }
        if(p.op=="inspect"){
            lastFocus=null;
            var item=CurrentControl(p);
            if(item==null)return denied;
            var window=item.Owner.Public;
            if(knownWindows.Count<32)knownWindows[window.windowId]=item.Owner;
            var answer=new FocusResponse{app=window.app,windowId=window.windowId,display=window.display};
            if(window.display==p.slot){
                answer.focusId=item.Id;
                answer.role=item.Role;
                answer.canType=item.Editable;
                answer.multiline=item.Multiline;
                lastFocus=item;
            }
            return answer;
        }
        var focus=lastFocus;
        lastFocus=null;
        if(focus==null || p.target!=focus.Id || focus.Age.ElapsedMilliseconds>8000 || !SameFocus(focus,p))return denied;
        if(p.op=="send_text"){
            if(!focus.Editable || String.IsNullOrEmpty(p.text) || p.text.Length>4096 ||
              (!focus.Multiline && (p.text.Contains("\r")||p.text.Contains("\n"))))return denied;
            Text(p.text);
            var reply=new FocusResponse{posted=true};
            // Readback is opt-in and restricted to a checked plain editor.
            // The only result returned from the comparison is equality.
            if(p.verify && focus.Owner.Public.app=="notepad"){
                Thread.Sleep(85);
                object pattern;
                if(SameFocus(focus,p)&&focus.Element.TryGetCurrentPattern(ValuePattern.Pattern,out pattern)){
                    bool match=String.Equals(((ValuePattern)pattern).Current.Value,p.text,StringComparison.Ordinal);
                    if(SameFocus(focus,p))reply.match=match;
                }
            }
            return reply;
        }
        if(p.op!="send_shortcut"||p.codes==null||p.codes.Length<1||p.codes.Length>3)return denied;
        var app=focus.Owner.Public.app;
        if((p.combo=="address" || p.combo=="find")&&app!="explorer")return denied;
        if(p.combo=="browserAddress"&&app!="chrome"&&app!="edge")return denied;
        try{
            foreach(int code in p.codes)Key(code,true);
            for(int i=p.codes.Length-1;i>=0;i--)Key(p.codes[i],false);
        }finally{Release();}
        return new FocusResponse{posted=true};
    }
    static void Assist(Packet p){
        FocusResponse response;
        try{response=AssistedAction(p);}
        catch{response=new FocusResponse{error="unconfirmed"};}
        response.job=p.job;
        using(var output=new MemoryStream()){
            FocusJson.WriteObject(output,response);
            Console.WriteLine(Encoding.UTF8.GetString(output.ToArray()));
        }
    }
}
