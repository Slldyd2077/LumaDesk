// This fixture runs only on a disposable Windows runner. Type exclusively
// into our own, newly-created empty form. Stop on focus loss or non-US layout.
using System;
using System.IO;
using System.Text;
using System.Threading;
using System.Diagnostics;
using System.Windows.Forms;
using System.Runtime.InteropServices;

class WindowsText {
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    static readonly TextBox box = new TextBox { Width=620, Multiline=false };
    static readonly Form form = new Form { Text="LumaDesk isolated input trial", Width=675, Height=160 };
    static Process helper;
    static void Pump(int ms) {
        var clock=Stopwatch.StartNew();
        while (clock.ElapsedMilliseconds<ms) { Application.DoEvents(); Thread.Sleep(5); }
    }
    static bool Focused() { return form.Handle == GetForegroundWindow() && box.Focused; }
    static void Put(string message) {
        if (!Focused()) throw new InvalidOperationException("Text fixture lost foreground");
        helper.StandardInput.WriteLine(message);
        helper.StandardInput.Flush();
    }
    static void AssertField(string name, string expected) {
        Pump(650);
        if (!Focused()) throw new InvalidOperationException("Text fixture lost foreground");
        if (box.Text != expected) throw new InvalidOperationException(name+" did not match the expected string");
        Console.WriteLine("Exact field match: " + name);
        box.Clear();
    }
    [STAThread]
    static int Main(string[] args) {
        if (Environment.GetEnvironmentVariable("GITHUB_ACTIONS")!="true" ||
            Environment.GetEnvironmentVariable("RUNNER_OS")!="Windows" || args.Length != 2) return 2;
        form.Controls.Add(box);
        form.Show();
        form.Activate();
        box.Focus();
        Pump(400);
        if (!Focused() || !Environment.UserInteractive) {
            Console.WriteLine("SKIPPED: no interactive desktop owned by the fixture");
            form.Dispose(); return 0;
        }
        var display = Screen.PrimaryScreen.Bounds;
        helper = new Process();
        helper.StartInfo = new ProcessStartInfo {
            FileName=Path.GetFullPath(args[0]),
            Arguments="--session "+display.X+" "+display.Y+" "+display.Width+" "+display.Height,
            UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,RedirectStandardOutput=true
        };
        try {
            helper.Start();
            Pump(400);
            Put("{\"type\":\"text\",\"text\":\"LumaDesk test\"}");
            AssertField("Unicode mixed case and space","LumaDesk test");
            Put("{\"type\":\"text\",\"text\":\"D:\\\\\\u4e2d\\u6587 \\\\v2\\\\a b.txt\"}");
            AssertField("literal backslashes and UTF-16","D:\\\u4e2d\u6587 \\v2\\a b.txt");
            var layout=InputLanguage.CurrentInputLanguage.Culture.Name;
            if (layout=="en-US" && Control.ModifierKeys==Keys.None && !Control.IsKeyLocked(Keys.CapsLock)) {
                foreach (var packet in File.ReadAllLines(args[1])) Put(packet);
                AssertField("physical US scan codes incl. Shift and Space","LumaDesk test");
            } else Console.WriteLine("SKIPPED: no neutral US keyboard layout");
            helper.StandardInput.Close();
            if (!helper.WaitForExit(4000)) throw new TimeoutException("Input helper did not close");
            return helper.ExitCode;
        } finally {
            if (!helper.HasExited) helper.StandardInput.Close();
            helper.Dispose();
            form.Dispose();
        }
    }
}
