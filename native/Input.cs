// Build with the in-box .NET Framework compiler. Runs only during a session,
// under the interactive user's normal privileges, with redirected pipes.
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Text;

[DataContract]
sealed class Packet {
    [DataMember(IsRequired = true)] public string type;
    [DataMember(EmitDefaultValue = false)] public int? x, y, button, clicks, code;
    [DataMember(EmitDefaultValue = false)] public bool? down;
    [DataMember(EmitDefaultValue = false)] public double? dx, dy;
    [DataMember(EmitDefaultValue = false)] public string text;
    [DataMember(EmitDefaultValue = false)] public int? units;
    [DataMember(EmitDefaultValue = false)] public long? receipt;
    [DataMember(EmitDefaultValue = false)] public bool? drag;
    [DataMember(EmitDefaultValue = false)] public string job,op,target,combo;
    [DataMember(EmitDefaultValue = false)] public long? until;
    [DataMember(EmitDefaultValue = false)] public int slot;
    [DataMember(EmitDefaultValue = false)] public int[] rects,codes;
    [DataMember(EmitDefaultValue = false)] public string[] apps;
    [DataMember(EmitDefaultValue = false)] public bool verify;
}

static partial class Input {
    [StructLayout(LayoutKind.Sequential)]
    struct Mouse {
        public int x, y, data;
        public uint flags, time;
        public UIntPtr extra;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Keyboard {
        public ushort vk, scan;
        public uint flags, time;
        public UIntPtr extra;
    }
    [StructLayout(LayoutKind.Explicit)]
    struct Payload {
        [FieldOffset(0)] public Mouse mouse;
        [FieldOffset(0)] public Keyboard key;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Record {
        public uint type;
        public Payload payload;
    }

    [DllImport("user32.dll", SetLastError = true)]
    static extern uint SendInput(uint count, [In] Record[] events, int size);
    [DllImport("user32.dll")]
    static extern int GetSystemMetrics(int index);
    [DllImport("user32.dll")]
    static extern bool SetProcessDpiAwarenessContext(IntPtr context);

    [StructLayout(LayoutKind.Sequential)]
    struct Rect { public int left, top, right, bottom; }
    [StructLayout(LayoutKind.Sequential)]
    struct ThreadInfo {
        public int size, flags;
        public IntPtr active, focus, capture, menu, move, caret;
        public Rect caretRect;
    }
    [DllImport("user32.dll")]
    static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")]
    static extern bool GetGUIThreadInfo(uint id, ref ThreadInfo info);
    [DllImport("user32.dll")]
    static extern bool GetWindowRect(IntPtr handle, out Rect rect);

    [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
    struct Monitor {
        public int size;
        public Rect bounds, workArea;
        public uint flags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst=32)] public string device;
    }
    delegate bool VisitMonitor(IntPtr monitor, IntPtr dc, IntPtr bounds, IntPtr user);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    static extern bool GetMonitorInfo(IntPtr monitor, ref Monitor info);
    [DllImport("user32.dll")]
    static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, VisitMonitor callback, IntPtr data);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)]
    static extern int GetClassName(IntPtr hwnd, StringBuilder name, int length);
    [DllImport("user32.dll")]
    static extern bool IsIconic(IntPtr hwnd);

    // Only physical bounds and the numeric suffix of the GDI display name
    // leave this process. No device path, title, serial or window handle.
    static int EnumerateDisplays() {
        if (!SetProcessDpiAwarenessContext(new IntPtr(-4))) return 1;
        return EnumDisplayMonitors(IntPtr.Zero,IntPtr.Zero,delegate(IntPtr monitor,IntPtr dc,IntPtr rect,IntPtr data) {
            var m = new Monitor { size = Marshal.SizeOf(typeof(Monitor)) };
            if (!GetMonitorInfo(monitor, ref m)) return true;
            int n;
            const string prefix = @"\\.\DISPLAY";
            if (m.device.StartsWith(prefix,StringComparison.OrdinalIgnoreCase) &&
                int.TryParse(m.device.Substring(prefix.Length),out n) && n>0) {
                Console.WriteLine(String.Join(",", new int[] {n,m.bounds.left,m.bounds.top,
                    m.bounds.right-m.bounds.left,m.bounds.bottom-m.bounds.top}));
            }
            return true;
        },IntPtr.Zero) ? 0 : 1;
    }
    static string ForegroundState() {
        if (dryRun) return "unknown";
        IntPtr handle = GetForegroundWindow();
        if (handle == IntPtr.Zero) return "unknown";
        var name = new StringBuilder(128);
        if (GetClassName(handle,name,name.Capacity)==0) return "unknown";
        string kind = name.ToString();
        if (kind=="WorkerW" || kind=="Progman" || kind=="Shell_TrayWnd") return "desktop";
        if (IsIconic(handle)) return "minimized";
        Rect position;
        if (!GetWindowRect(handle,out position)) return "unknown";
        if (!Inside(position)) return "elsewhere";
        return kind=="CabinetWClass" || kind=="ExploreWClass" ? "explorer" : "window";
    }

    static int selectedX, selectedY, selectedWidth, selectedHeight, clickX, clickY;
    static IntPtr anchor;
    static bool clicked;

    static bool Inside(Rect rect) {
        int x = rect.left + (rect.right - rect.left) / 2;
        int y = rect.top + (rect.bottom - rect.top) / 2;
        return rect.right > rect.left && rect.bottom > rect.top &&
            x >= selectedX && x < selectedX + selectedWidth && y >= selectedY && y < selectedY + selectedHeight;
    }
    static bool HasFocus() {
        if (dryRun) return selectedWidth == 0; // Nonempty simulated bounds exercise unknown focus.
        int displays = GetSystemMetrics(80); // SM_CMONITORS
        if (displays <= 1) return displays == 1;
        if (!clicked) return false;
        IntPtr hwnd = GetForegroundWindow();
        ThreadInfo info = new ThreadInfo { size = Marshal.SizeOf(typeof(ThreadInfo)) };
        Rect active, focus;
        if (hwnd == IntPtr.Zero || !GetGUIThreadInfo(0, ref info) ||
            info.active != hwnd || info.focus == IntPtr.Zero ||
            !GetWindowRect(hwnd, out active) || !Inside(active) ||
            !GetWindowRect(info.focus, out focus) || !Inside(focus)) return false;
        if (anchor == IntPtr.Zero) {
            if (clickX < active.left || clickX >= active.right || clickY < active.top || clickY >= active.bottom)
                return false;
            anchor = hwnd;
        }
        return anchor == hwnd && hwnd == GetForegroundWindow();
    }
    static void Report(string kind, long? receipt, long started=0) {
        Console.WriteLine("{\"type\":\"" + kind + "\"" +
            (receipt.HasValue ? ",\"receipt\":" + receipt.Value : "") +
            (started>0 ? ",\"nativeMs\":" + ((System.Diagnostics.Stopwatch.GetTimestamp()-started)*1000.0/
              System.Diagnostics.Stopwatch.Frequency).ToString("0.000",System.Globalization.CultureInfo.InvariantCulture) : "") + "}");
    }

    const uint Move = 0x0001, Wheel = 0x0800, Horizontal = 0x1000, VirtualDesktop = 0x4000, Absolute = 0x8000;
    const uint Extended = 0x0001, KeyUp = 0x0002, Unicode = 0x0004, ScanCode = 0x0008;
    static readonly uint[] ButtonDown = { 2, 32, 8 }, ButtonUp = { 4, 64, 16 };
    static readonly int Size = Marshal.SizeOf(typeof(Record));
    static readonly DataContractJsonSerializer Json = new DataContractJsonSerializer(typeof(Packet));
    static readonly List<int> Keys = new List<int>(), Buttons = new List<int>();
    static readonly int[] Clicks = { 1, 1, 1 };
    static bool dryRun;
    static int left, top, width, height, cursorX, cursorY;
    static double remainderX, remainderY;

    static void Emit(params Record[] records) {
        if (!dryRun && SendInput((uint)records.Length, records, Size) != records.Length)
            throw new InvalidOperationException();
    }

    static void Trace(Packet p) {
        if (!dryRun) return;
        using (var bytes = new MemoryStream()) {
            Json.WriteObject(bytes, p);
            Console.WriteLine(Encoding.UTF8.GetString(bytes.ToArray()));
        }
    }

    static Record Stroke(int scan, uint flags) {
        Record r = new Record();
        r.type = 1;
        r.payload.key.scan = (ushort)scan;
        r.payload.key.flags = flags;
        return r;
    }

    static void Key(int code, bool down) {
        bool held = Keys.Contains(code);
        if (!held && !down) return;
        uint flags = ScanCode;
        if (code >= 0xe000) flags |= Extended;
        if (!down) flags |= KeyUp;
        Emit(Stroke(code & 0xff, flags));
        if (!down) Keys.Remove(code);
        else if (!held) Keys.Add(code);
        if (dryRun) Trace(new Packet { type = "key", code = code, down = down });
    }

    static void Text(string text) {
        if (String.IsNullOrEmpty(text) || text.Length > 4096) throw new InvalidDataException();
        // VK_PACKET text loses CR and LF in Chromium. The viewer explicitly
        // previews a multiline send as Shift+Enter. Treat CRLF as one break.
        var events = new List<Record>(text.Length * 2);
        for (int i = 0; i < text.Length; i++) {
            if (text[i] == '\n' || text[i] == '\r') {
                if (text[i] == '\r' && i+1 < text.Length && text[i+1] == '\n') i++;
                events.Add(Stroke(0x2A,ScanCode));
                events.Add(Stroke(0x1C,ScanCode));
                events.Add(Stroke(0x1C,ScanCode | KeyUp));
                events.Add(Stroke(0x2A,ScanCode | KeyUp));
            } else {
                events.Add(Stroke(text[i], Unicode));
                events.Add(Stroke(text[i], Unicode | KeyUp));
            }
        }
        Emit(events.ToArray());
        if (dryRun) {
            Trace(new Packet { type = "text", units = text.Length, down = true });
            Trace(new Packet { type = "text", units = text.Length, down = false });
        }
    }

    static int AbsoluteAxis(int pixel, int origin, int extent) {
        // Aim at the center of a pixel, including on displays left/above (0,0).
        double target = (pixel - origin + 0.5) * 65536.0 / extent;
        return Math.Max(0, Math.Min(65535, (int)target));
    }

    static Record Point(uint flags, int data, bool position) {
        Record r = new Record();
        if (position) {
            r.payload.mouse.x = AbsoluteAxis(cursorX, left, width);
            r.payload.mouse.y = AbsoluteAxis(cursorY, top, height);
            flags |= Move | VirtualDesktop | Absolute;
        }
        r.payload.mouse.flags = flags;
        r.payload.mouse.data = data;
        return r;
    }

    static void Button(int button, bool down, int clicks, bool position) {
        if (Buttons.Contains(button) == down) return;
        // Send the exact position and button edge as ordered records in
        // one batch. A separate previous move may be from a lossy channel.
        Record edge = Point(down ? ButtonDown[button] : ButtonUp[button], 0, false);
        if (position) Emit(Point(0x2000, 0, true), edge); // MOUSEEVENTF_MOVE_NOCOALESCE
        else Emit(edge);
        if (down) {
            Buttons.Add(button);
            Clicks[button] = clicks;
        } else Buttons.Remove(button);
        if (dryRun) Trace(new Packet { type = "button", button = button, down = down,
            x = cursorX, y = cursorY, clicks = Clicks[button] });
    }

    static void Scroll(double dx, double dy) {
        if (!(Math.Abs(dx) <= 8192 && Math.Abs(dy) <= 8192)) throw new InvalidDataException();
        // 100 DOM pixels per wheel notch. Windows uses 120 units and positive Y goes up.
        remainderX += dx * 1.2;
        remainderY -= dy * 1.2;
        int x = (int)Math.Round(remainderX), y = (int)Math.Round(remainderY);
        remainderX -= x;
        remainderY -= y;
        if (x == 0 && y == 0) return;
        var events = new List<Record> { Point(0, 0, true) };
        if (x != 0) events.Add(Point(Horizontal, x, false));
        if (y != 0) events.Add(Point(Wheel, y, false));
        Emit(events.ToArray());
        if (dryRun) Trace(new Packet { type = "wheel", dx = x, dy = y });
    }

    static bool Release() {
        bool ok = true;
        for (int i = Buttons.Count - 1; i >= 0; i--) {
            try { Button(Buttons[i], false, 1, false); } catch { ok = false; }
        }
        for (int i = Keys.Count - 1; i >= 0; i--) {
            try { Key(Keys[i], false); } catch { ok = false; }
        }
        remainderX = remainderY = 0;
        return ok;
    }

    static void Accept(Packet p) {
        if(p.type=="assist"){Assist(p);return;}
        if(p.type=="release"){lastFocus=null;knownWindows.Clear();}
        long started=p.receipt.HasValue?System.Diagnostics.Stopwatch.GetTimestamp():0;
        if ((p.type == "text" || (p.type == "key" && p.down == true)) && !HasFocus()) {
            clicked = false;
            anchor = IntPtr.Zero;
            if (!Release()) throw new InvalidOperationException();
            Report("focus-blocked", p.receipt);
            return;
        }
        ProcessPacket(p);
        if (p.receipt.HasValue) Report("posted", p.receipt,started);
    }
    static void ProcessPacket(Packet p) {
        switch (p.type) {
            case "window-state":
                Report(ForegroundState(),null);
                return;
            case "release":
                if (!Release()) throw new InvalidOperationException();
                return;
            case "key":
                int code = p.code.Value;
                if ((code & 0xff) < 1 || (code & 0xff) > 127 || ((code >> 8) != 0 && (code >> 8) != 0xe0))
                    throw new InvalidDataException();
                Key(code, p.down.Value);
                return;
            case "text":
                Text(p.text);
                return;
            case "move": case "button": case "wheel":
                cursorX = p.x.Value;
                cursorY = p.y.Value;
                if (!dryRun && (cursorX < left || cursorY < top || cursorX >= left + width || cursorY >= top + height))
                    throw new InvalidDataException();
                if (p.type == "move") {
                    Emit(Point(0, 0, true));
                    if (dryRun) Trace(new Packet { type = "move", x = cursorX, y = cursorY, drag = Buttons.Count != 0 });
                } else if (p.type == "button") {
                    int number = p.button.Value, count = p.clicks.Value;
                    if (number < 0 || number > 2 || count < 1 || count > 3) throw new InvalidDataException();
                    Button(number, p.down.Value, count, true);
                    if (number == 0 && p.down.Value) {
                        clicked = true;
                        clickX = cursorX;
                        clickY = cursorY;
                        anchor = IntPtr.Zero;
                    }
                } else Scroll(p.dx.Value, p.dy.Value);
                return;
            default: throw new InvalidDataException();
        }
    }

    static int Main(string[] args) {
        if (args.Length == 1 && args[0] == "--displays") return EnumerateDisplays();
        if (args.Length != 1 && args.Length != 5) return 64;
        if (args[0] != "--dry-run" && (args[0] != "--session" || args.Length != 5)) return 64;
        if (args.Length == 5 && (!int.TryParse(args[1], out selectedX) ||
            !int.TryParse(args[2], out selectedY) || !int.TryParse(args[3], out selectedWidth) ||
            !int.TryParse(args[4], out selectedHeight) || selectedWidth < 1 || selectedHeight < 1)) return 64;
        dryRun = args[0] == "--dry-run";
        bool ok = true;
        try {
            if (Size != (IntPtr.Size == 8 ? 40 : 28)) throw new InvalidOperationException();
            if (!dryRun && !SetProcessDpiAwarenessContext(new IntPtr(-4))) throw new InvalidOperationException();
            left = GetSystemMetrics(76);
            top = GetSystemMetrics(77);
            width = GetSystemMetrics(78);
            height = GetSystemMetrics(79);
            if (width <= 0 || height <= 0) throw new InvalidOperationException();
            using (var stream = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false, true))) {
                string line;
                while ((line = stream.ReadLine()) != null) {
                    if (line.Length > 32768) throw new InvalidDataException();
                    using (var bytes = new MemoryStream(Encoding.UTF8.GetBytes(line)))
                        Accept((Packet)Json.ReadObject(bytes));
                }
            }
        } catch { ok = false; }
        finally { if (!Release()) ok = false; }
        if (!ok) Console.Error.WriteLine("Windows input unavailable. Check the active display and application privileges.");
        return ok ? 0 : 1;
    }
}
