// 별메모장 — Windows 전용 프로그램
// 웹 앱(https://ereverse01.github.io/star-memo/)을 창에 띄우고, 폭을 마음대로 줄이고, 항상 위에 띄울 수 있게 합니다.
// 빌드: build.cmd (Windows에 들어 있는 C# 컴파일러 + WebView2)
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

static class Program
{
    public const string AppUrl = "https://ereverse01.github.io/star-memo/";
    public static readonly int ShowMsg = Native.RegisterWindowMessage("STARMEMO_DESKTOP_SHOW");

    [STAThread]
    static void Main()
    {
        // 화면 배율(125%·150%)에서 Windows 가 흐리게 늘이지 않도록 고해상도 지원을 알림
        try { Native.SetProcessDpiAwarenessContext((IntPtr)(-4)); } catch { }
        bool first;
        using (var mutex = new Mutex(true, "StarMemoDesktop_SingleInstance", out first))
        {
            if (!first)
            {
                // 이미 켜져 있으면 그 창을 앞으로
                Native.PostMessage((IntPtr)0xffff, ShowMsg, IntPtr.Zero, IntPtr.Zero);
                return;
            }
            Application.ThreadException += (s, e) => LogError(e.Exception);
            AppDomain.CurrentDomain.UnhandledException += (s, e) => LogError(e.ExceptionObject as Exception);
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new MemoApp());
        }
    }

    // 문제가 생기면 %LOCALAPPDATA%\StarMemo\error.log 에 기록
    public static void LogError(Exception ex)
    {
        try
        {
            string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "StarMemo");
            Directory.CreateDirectory(dir);
            File.AppendAllText(Path.Combine(dir, "error.log"), DateTime.Now.ToString("s") + " " + ex + Environment.NewLine);
        }
        catch { }
    }
}

// 창 여러 개 관리: 단축키는 숨은 창이 받고, 마지막 창이 닫히면 프로그램 종료
// 열린 창 목록은 바뀔 때마다 저장해 두었다가 다음에 켤 때 그대로 다시 엶
class MemoApp : ApplicationContext
{
    public static MemoApp Current;
    public readonly List<MemoForm> Forms = new List<MemoForm>();
    public System.Threading.Tasks.Task<CoreWebView2Environment> Env;
    internal readonly HotkeyWindow keys;
    readonly System.Windows.Forms.Timer saveTimer = new System.Windows.Forms.Timer { Interval = 800 };
    readonly NotifyIcon tray;
    bool ending; // 컴퓨터를 끄는 중이면 창이 닫혀도 목록을 지우지 않음
    bool quitting, hintShown; // 알림 영역 메뉴의 "끝내기"로만 진짜 종료

    public MemoApp()
    {
        Current = this;
        Env = CoreWebView2Environment.CreateAsync(null, Path.Combine(Cfg.Dir, "WebView2"));
        keys = new HotkeyWindow(this);
        // 마지막 창을 X 로 닫아도 알림 영역에 남아 있어야 Ctrl+Alt+M 이 계속 먹음
        Icon ico = SystemIcons.Application;
        try { string p = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "app.ico"); if (File.Exists(p)) ico = new Icon(p); } catch { }
        var menu = new ContextMenuStrip();
        menu.Items.Add("열기", null, delegate { ShowMain(); });
        menu.Items.Add("끝내기", null, delegate { Quit(); });
        tray = new NotifyIcon { Icon = ico, Text = "별메모장", ContextMenuStrip = menu, Visible = true };
        tray.MouseClick += (o, e) => { if (e.Button == MouseButtons.Left) ShowMain(); };
        saveTimer.Tick += delegate { saveTimer.Stop(); SaveSession(); };
        Microsoft.Win32.SystemEvents.SessionEnding += delegate { ending = true; saveTimer.Stop(); };
        foreach (var s in WinState.LoadAll()) Open(s);
    }

    // WebView2 바탕 프로세스가 죽었을 때 새로 만들어 씀 (여러 창이 함께 실패해도 한 번만)
    DateTime envRenewed;
    public void RenewEnv()
    {
        if ((DateTime.Now - envRenewed).TotalSeconds < 5) return;
        envRenewed = DateTime.Now;
        Env = CoreWebView2Environment.CreateAsync(null, Path.Combine(Cfg.Dir, "WebView2"));
    }

    public MemoForm Main { get { return Forms.Count > 0 ? Forms[0] : null; } }

    // 새 창: 지금 앞에 있는 창 옆에 살짝 비켜서
    public MemoForm OpenNew(string pageId)
    {
        var s = new WinState { Id = pageId ?? "" };
        MemoForm from = Active() ?? Main;
        if (from != null)
        {
            Rectangle b = from.WindowState == FormWindowState.Normal ? from.Bounds : from.RestoreBounds;
            Rectangle wa = Screen.FromRectangle(b).WorkingArea;
            int x = b.X - b.Width - 8; if (x < wa.Left) x = Math.Min(b.X + 36, wa.Right - b.Width);
            s.Bounds = new Rectangle(x, Math.Min(b.Y + 24, wa.Bottom - b.Height), b.Width, b.Height);
            s.Top = from.TopMost;
        }
        return Open(s);
    }

    MemoForm Open(WinState s)
    {
        var f = new MemoForm(s);
        Forms.Add(f);
        // 사용자가 직접 닫은 창만 목록에서 뺌. 마지막 창은 다음에 다시 열리도록 남기고,
        // 컴퓨터를 끌 때 닫히는 창들은 목록을 그대로 둠
        f.FormClosing += (o, e) =>
        {
            if (e.CloseReason != CloseReason.UserClosing || Forms.Count != 1) return;
            SaveSession();
            if (quitting) { ending = true; return; }
            // 마지막 창은 닫지 않고 숨김 (알림 영역에서 계속 실행)
            e.Cancel = true; f.Hide();
            if (!hintShown) { hintShown = true; tray.ShowBalloonTip(4000, "별메모장", "알림 영역에서 계속 켜져 있어요. 아이콘을 누르면 다시 열려요.", ToolTipIcon.Info); }
        };
        f.FormClosed += (o, e) =>
        {
            if (e.CloseReason != CloseReason.UserClosing) ending = true;
            Forms.Remove(f);
            if (Forms.Count == 0) { saveTimer.Stop(); keys.Dispose(); tray.Visible = false; tray.Dispose(); ExitThread(); }
            else SaveSoon();
        };
        f.Show();
        SaveSoon();
        return f;
    }

    public void SaveSoon() { saveTimer.Stop(); if (!ending) saveTimer.Start(); }

    void SaveSession()
    {
        if (ending) return;
        var parts = new List<string>();
        foreach (var f in Forms) parts.Add(f.State().ToString());
        if (parts.Count > 0) Cfg.Set("wins", string.Join(";", parts.ToArray()));
    }

    public MemoForm Active()
    {
        IntPtr fg = Native.GetForegroundWindow();
        foreach (var f in Forms) if (f.Handle == fg) return f;
        return null;
    }

    // Ctrl+Alt+M : 모든 창 보이기 / 숨기기
    public void ToggleAll()
    {
        bool anyFront = Active() != null;
        foreach (var f in Forms)
        {
            if (anyFront) f.WindowState = FormWindowState.Minimized;
            else f.BringUp();
        }
    }

    public void PinActive()
    {
        MemoForm f = Active() ?? Main;
        if (f != null) f.SetPin(!f.TopMost);
    }

    public void ShowMain() { foreach (var f in Forms) f.BringUp(); }

    void Quit()
    {
        // 열린 창 전부를 다음 실행 때 다시 열도록 저장해 두고, 닫히는 동안에는 목록을 건드리지 않음
        SaveSession(); quitting = true; ending = true; saveTimer.Stop();
        foreach (var f in Forms.ToArray()) f.Close();
    }
}

class HotkeyWindow : NativeWindow, IDisposable
{
    const int HK_SHOW = 1, HK_PIN = 2;
    readonly MemoApp app;
    public HotkeyWindow(MemoApp app)
    {
        this.app = app;
        CreateHandle(new CreateParams { Caption = "StarMemoHotkeys" });
        Register("show", Saved("show"));
        Register("pin", Saved("pin"));
    }
    // 저장 형식 "보조키,글쇠" (Alt=1, Ctrl=2, Shift=4). 0,0 = 쓰지 않음
    static int[] Saved(string k)
    {
        string[] p = Cfg.Get("hk_" + k).Split(',');
        int m, v;
        if (p.Length == 2 && int.TryParse(p[0], out m) && int.TryParse(p[1], out v)) return new[] { m, v };
        return new[] { 3, (int)(k == "show" ? Keys.S : Keys.P) };
    }
    bool Register(string k, int[] key)
    {
        int id = k == "show" ? HK_SHOW : HK_PIN;
        Native.UnregisterHotKey(Handle, id);
        return key[1] == 0 || Native.RegisterHotKey(Handle, id, key[0] | 0x4000, key[1]);
    }
    public bool Change(string k, int mods, int vk)
    {
        if (!Register(k, new[] { mods, vk })) { Register(k, Saved(k)); return false; }
        Cfg.Set("hk_" + k, mods + "," + vk);
        return true;
    }
    public string Label(string k)
    {
        int[] key = Saved(k);
        if (key[1] == 0) return "";
        string name = ((Keys)key[1]).ToString();
        if (name.Length == 2 && name[0] == 'D') name = name.Substring(1);
        return ((key[0] & 2) != 0 ? "Ctrl+" : "") + ((key[0] & 1) != 0 ? "Alt+" : "") + ((key[0] & 4) != 0 ? "Shift+" : "") + name;
    }
    protected override void WndProc(ref Message m)
    {
        if (m.Msg == 0x0312)
        {
            if ((int)m.WParam == HK_SHOW) app.ToggleAll();
            else if ((int)m.WParam == HK_PIN) app.PinActive();
            return;
        }
        if (m.Msg == Program.ShowMsg && Program.ShowMsg != 0) { app.ShowMain(); return; }
        base.WndProc(ref m);
    }
    public void Dispose()
    {
        if (Handle == IntPtr.Zero) return;
        Native.UnregisterHotKey(Handle, HK_SHOW); Native.UnregisterHotKey(Handle, HK_PIN);
        DestroyHandle();
    }
}

class MemoForm : Form
{
    const int SC_PIN = 0x1F0;   // 시스템 메뉴: 항상 위에
    const int SC_RESET = 0x1F1; // 시스템 메뉴: 크기 기본값
    const int SC_NEWWIN = 0x1F2; // 시스템 메뉴: 새 창
    WebView2 web;
    string pageId;
    double zoom;
    bool wasMax;

    public MemoForm(WinState s)
    {
        pageId = s.Id;
        zoom = s.Zoom;
        Text = "별메모장";
        MinimumSize = new Size(Dpi.Scale(200), Dpi.Scale(160));
        StartPosition = FormStartPosition.Manual;
        BackColor = Color.White;
        try
        {
            string png = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "app.ico");
            if (File.Exists(png)) Icon = new Icon(png);
        }
        catch { }
        PlaceAt(s.Bounds);
        if (s.Max) WindowState = FormWindowState.Maximized;
        wasMax = s.Max;
        TopMost = s.Top;

        NewWeb();
        Load += OnLoad;
        // 옮기거나 크기를 바꾸면 창 목록 저장
        Move += delegate { MemoApp.Current.SaveSoon(); };
        Resize += delegate
        {
            if (WindowState != FormWindowState.Minimized) wasMax = WindowState == FormWindowState.Maximized;
            MemoApp.Current.SaveSoon();
        };
    }

    // 다음에 다시 열 때 쓸 이 창의 상태
    public WinState State()
    {
        return new WinState
        {
            Id = pageId ?? "",
            Bounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds,
            Max = wasMax,
            Top = TopMost,
            Zoom = zoom
        };
    }

    async void OnLoad(object sender, EventArgs e)
    {
        var sm = Native.GetSystemMenu(Handle, false);
        Native.AppendMenu(sm, 0x800, IntPtr.Zero, null);
        Native.AppendMenu(sm, 0, (IntPtr)SC_PIN, "항상 위에 표시");
        Native.AppendMenu(sm, 0, (IntPtr)SC_RESET, "창 크기 기본값으로");
        Native.AppendMenu(sm, 0, (IntPtr)SC_NEWWIN, "새 창 열기	Ctrl+Shift+N");
        UpdatePinMenu();
        await InitWeb();
    }

    // 화면을 그리는 WebView2 가 죽으면(절전 해제·오래 숨겨 둔 뒤 등) 하얀 창만 남으므로 다시 띄움
    void NewWeb()
    {
        if (web != null) { Controls.Remove(web); try { web.Dispose(); } catch { } }
        web = new WebView2();
        web.Dock = DockStyle.Fill;
        web.DefaultBackgroundColor = Color.White;
        Controls.Add(web);
    }

    bool recovering;
    async void Recover(bool browserDied)
    {
        if (recovering || IsDisposed) return;
        recovering = true;
        try
        {
            if (!browserDied && web.CoreWebView2 != null) { LoadApp(); return; }
            MemoApp.Current.RenewEnv();
            NewWeb();
            await InitWeb();
        }
        catch (Exception ex) { Program.LogError(ex); }
        finally { recovering = false; }
    }

    async System.Threading.Tasks.Task InitWeb()
    {
        try
        {
            var env = await MemoApp.Current.Env;
            await web.EnsureCoreWebView2Async(env);
        }
        catch (Exception ex)
        {
            Program.LogError(ex);
            MessageBox.Show("화면을 띄우는 구성 요소(WebView2)를 찾지 못했어요.\n\n" + ex.Message, "별메모장", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
            return;
        }
        var core = web.CoreWebView2;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.AreDefaultContextMenusEnabled = true;
        core.Settings.IsZoomControlEnabled = true;
        // 브라우저 단축키(Ctrl + - / = 확대·축소 등)는 끄고 메모장이 직접 처리:
        // 글자를 골라 두었으면 고른 글자 크기만, 아니면 메모장이 "zoom:" 메시지를 보내 창 전체 확대·축소
        core.Settings.AreBrowserAcceleratorKeysEnabled = false;
        core.DocumentTitleChanged += delegate
        {
            // 제목이 아직 없으면 WebView2 가 주소(ereverse01.github.io/…)를 대신 넘겨주므로 그때는 앱 이름으로
            string t = core.DocumentTitle ?? "";
            bool isUrl = t.StartsWith("http", StringComparison.OrdinalIgnoreCase) || t.Contains("github.io/");
            Text = (t.Length == 0 || isUrl) ? "별메모장" : t;
        };
        core.ProcessFailed += (s, a) =>
        {
            Program.LogError(new Exception("webview " + a.ProcessFailedKind));
            bool browserDied = a.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited;
            BeginInvoke((Action)(() => Recover(browserDied)));
        };
        // 메모장 화면이 다 뜨면 페이지가 "ready" 를 보냄. 그 전까지(인터넷이 늦게 붙음, 불러오기가 멈춤,
        // 실패 화면) 는 감시 타이머가 계속 다시 불러옴 → 하얀 창으로 남지 않게
        if (watch == null)
        {
            watch = new System.Windows.Forms.Timer { Interval = 4000 };
            watch.Tick += delegate
            {
                if (pageReady || recovering || DateTime.Now < holdUntil || (DateTime.Now - navAt).TotalSeconds <= 12) return;
                // 다시 불러오기를 3번 해도 안 뜨면(불러오기 자체가 멈춘 경우 — 2026-11-12 아침) WebView2 를 통째로 새로 띄움
                if (navTries >= 3) { Program.LogError(new Exception("stuck after " + navTries + " loads, restarting webview")); RestartBrowser(); }
                else LoadApp();
            };
            watch.Start();
            FormClosed += delegate { watch.Stop(); watch.Dispose(); };
        }
        // 구글 로그인 팝업은 프로그램 안에서 띄움 (밖의 브라우저로 넘기면 로그인 결과가 돌아오지 않음)
        core.NewWindowRequested += (s, a) => { a.Handled = true; OpenExternal(a.Uri); };
        core.NavigationStarting += (s, a) =>
        {
            if (!a.Uri.StartsWith(Program.AppUrl, StringComparison.OrdinalIgnoreCase) && !a.Uri.StartsWith("about:", StringComparison.OrdinalIgnoreCase))
            { a.Cancel = true; OpenExternal(a.Uri); }
        };
        core.WebMessageReceived += (s, a) =>
        {
            string m = a.TryGetWebMessageAsString();
            if (m == "pin") SetPin(!TopMost);
            else if (m == "ready")
            {
                if (navTries > 1 || restarts > 0) Program.LogError(new Exception("ready after " + navTries + " loads, " + restarts + " restarts"));
                pageReady = true; navTries = 0; restarts = 0; SendPin(); SendHotkeys();
                try { web.CoreWebView2.PostWebMessageAsString("caps:copyimgs"); } catch { }
            }
            else if (m == "zoom:+") web.ZoomFactor = Math.Min(5, Math.Round(web.ZoomFactor * 1.1, 2));
            else if (m == "zoom:-") web.ZoomFactor = Math.Max(0.25, Math.Round(web.ZoomFactor / 1.1, 2));
            else if (m == "zoom:0") web.ZoomFactor = 1;
            else if (m == "loginstart") StartLogin();
            else if (m.StartsWith("openlogin:https://accounts.google.com/")) OpenExternal(m.Substring(10));
            else if (m.StartsWith("hotkey:")) ChangeHotkey(m.Substring(7));
            else if (m.StartsWith("newwin:")) MemoApp.Current.OpenNew(m.Substring(7));
            else if (m.StartsWith("open:")) OpenFile(m.Substring(5));
            else if (m.StartsWith("copyimgs:")) CopyImages(m.Substring(9));
        };
        // 보고 있는 페이지(주소의 #아이디)와 확대 비율이 바뀌면 창 목록 저장
        core.SourceChanged += delegate
        {
            string src = core.Source ?? "";
            int i = src.IndexOf('#');
            string id2 = i >= 0 ? src.Substring(i + 1) : "";
            if (WinState.IsPageId(id2) && id2 != pageId) { pageId = id2; MemoApp.Current.SaveSoon(); }
        };
        web.ZoomFactor = zoom;
        web.ZoomFactorChanged += delegate { zoom = web.ZoomFactor; MemoApp.Current.SaveSoon(); };
        LoadApp();
    }

    System.Windows.Forms.Timer watch;
    bool pageReady;
    DateTime navAt;
    int navTries, restarts;
    DateTime holdUntil;

    // 본체(브라우저) 프로세스를 끝내면 ProcessFailed(BrowserProcessExited) → Recover(true) 가 새로 만듦.
    // 못 끝내면 직접 Recover. 너무 자주 하지 않게: 5번째부터는 2분 간격
    void RestartBrowser()
    {
        navTries = 0; restarts++; holdUntil = DateTime.Now.AddSeconds(restarts > 4 ? 120 : 0);
        try { Process.GetProcessById((int)web.CoreWebView2.BrowserProcessId).Kill(); }
        catch (Exception ex) { Program.LogError(ex); Recover(true); }
    }

    void LoadApp()
    {
        if (web == null || web.CoreWebView2 == null) return;
        pageReady = false; navAt = DateTime.Now; navTries++;
        string id = pageId ?? "";
        try { web.CoreWebView2.Navigate(Program.AppUrl + (id.Length > 0 && WinState.IsPageId(id) ? "#" + id : "")); }
        catch (Exception ex) { Program.LogError(ex); }
    }

    TcpListener login;
    void StartLogin()
    {
        try
        {
            if (login != null) login.Stop();
            login = new TcpListener(IPAddress.Loopback, 0);
            login.Start();
            Notify("loginport:" + ((IPEndPoint)login.LocalEndpoint).Port);
            WaitLogin(login);
        }
        catch (Exception ex) { Program.LogError(ex); }
    }
    async void WaitLogin(TcpListener listener)
    {
        var stop = new System.Windows.Forms.Timer { Interval = 5 * 60 * 1000 };
        stop.Tick += delegate { stop.Stop(); listener.Stop(); };
        stop.Start();
        try
        {
            while (true)
            {
                using (var client = await listener.AcceptTcpClientAsync())
                {
                    var stream = client.GetStream();
                    var buffer = new byte[16384];
                    var read = stream.ReadAsync(buffer, 0, buffer.Length);
                    if (await System.Threading.Tasks.Task.WhenAny(read, System.Threading.Tasks.Task.Delay(3000)) != read) continue;
                    Match m = Regex.Match(Encoding.ASCII.GetString(buffer, 0, read.Result), @"^GET /(\?[A-Za-z0-9%&=._~+\-/]*state=[^ ]*) HTTP");
                    if (!m.Success) continue;
                    byte[] body = Encoding.UTF8.GetBytes("<meta charset=utf-8><body style='font-family:sans-serif;text-align:center;padding:60px'><h2>로그인 확인을 받았어요</h2><p>이 창을 닫고 별메모장으로 돌아가세요.</p>");
                    byte[] head = Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: " + body.Length + "\r\nConnection: close\r\n\r\n");
                    await stream.WriteAsync(head, 0, head.Length);
                    await stream.WriteAsync(body, 0, body.Length);
                    Notify("oauth:" + m.Groups[1].Value);
                    BringUp();
                    break;
                }
            }
        }
        catch (ObjectDisposedException) { }
        catch (Exception ex) { Program.LogError(ex); }
        finally { stop.Stop(); stop.Dispose(); listener.Stop(); }
    }

    void SendHotkeys()
    {
        var keys = MemoApp.Current.keys;
        Notify("hotkey:show:" + keys.Label("show"));
        Notify("hotkey:pin:" + keys.Label("pin"));
    }
    void ChangeHotkey(string data)
    {
        Match m = Regex.Match(data, @"^(show|pin):(\d):(\d{1,3})$");
        if (!m.Success) return;
        string k = m.Groups[1].Value;
        if (!MemoApp.Current.keys.Change(k, int.Parse(m.Groups[2].Value), int.Parse(m.Groups[3].Value))) Notify("hotkeyfail:" + k + ":");
        SendHotkeys();
    }

    void OpenExternal(string uri)
    {
        if (string.IsNullOrEmpty(uri)) return;
        if (!(uri.StartsWith("http://") || uri.StartsWith("https://") || uri.StartsWith("mailto:"))) return;
        try { Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true }); } catch { }
    }

    // 사진 여러 장 복사: 웹은 클립보드에 그림을 한 장만 넣을 수 있고, 한글은 HTML 속 사진을 받지 않음.
    // 그래서 사진을 임시 폴더에 파일로 저장하고 '파일 복사'처럼 클립보드에 넣는다 (한글·카톡·워드·탐색기에 모두 붙음).
    void CopyImages(string data)
    {
        try
        {
            string root = Path.Combine(Path.GetTempPath(), "StarMemoCopy");
            Directory.CreateDirectory(root);
            foreach (string old in Directory.GetDirectories(root))   // 하루 지난 복사본 정리
                try { if (Directory.GetCreationTime(old) < DateTime.Now.AddDays(-1)) Directory.Delete(old, true); } catch { }
            string dir = Path.Combine(root, DateTime.Now.ToString("yyyyMMdd-HHmmss-fff"));
            Directory.CreateDirectory(dir);
            var files = new System.Collections.Specialized.StringCollection();
            int n = 0;
            foreach (string url in data.Split('\n'))
            {
                Match mm = Regex.Match(url.Trim(), @"^data:image/(png|jpeg|jpg|gif|bmp);base64,(.+)$", RegexOptions.Singleline);
                if (!mm.Success) continue;
                string ext = mm.Groups[1].Value == "jpeg" ? "jpg" : mm.Groups[1].Value;
                n++;
                string f = Path.Combine(dir, "사진" + n.ToString("00") + "." + ext);
                File.WriteAllBytes(f, Convert.FromBase64String(mm.Groups[2].Value));
                files.Add(f);
            }
            if (files.Count == 0) { Notify("copied:0"); return; }
            var obj = new DataObject();
            obj.SetFileDropList(files);
            obj.SetData("Preferred DropEffect", new MemoryStream(new byte[] { 1, 0, 0, 0 }));   // 복사(잘라내기 아님)
            for (int i = 0; ; i++)
            {
                try { Clipboard.SetDataObject(obj, true); break; }
                catch (ExternalException) { if (i >= 5) throw; Thread.Sleep(100); }
            }
            Notify("copied:" + files.Count);
        }
        catch (Exception ex) { Program.LogError(ex); Notify("copied:0"); }
    }
    void Notify(string msg) { try { if (web.CoreWebView2 != null) web.CoreWebView2.PostWebMessageAsString(msg); } catch { } }

    // 메모 속 file:/// 링크 → 기본 프로그램(한글, 엑셀…)으로 열기. 실행 파일은 열지 않는다.
    static readonly string[] Blocked = { ".exe", ".bat", ".cmd", ".com", ".scr", ".msi", ".ps1", ".vbs", ".vbe", ".js", ".jse", ".wsf", ".wsh", ".lnk", ".reg", ".hta", ".cpl", ".jar", ".pif" };
    void OpenFile(string uri)
    {
        string path;
        try { Uri u = new Uri(uri); if (!u.IsFile) return; path = u.LocalPath; } catch { return; }
        if (Array.IndexOf(Blocked, System.IO.Path.GetExtension(path).ToLowerInvariant()) >= 0) return;
        if (!System.IO.File.Exists(path))
        {
            MessageBox.Show(this, "파일을 찾을 수 없어요.\n옮기거나 지웠을 수 있어요.\n\n" + path, "별메모장", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return;
        }
        try { Process.Start(new ProcessStartInfo(path) { UseShellExecute = true }); } catch { }
    }

    public void SetPin(bool on)
    {
        TopMost = on;
        MemoApp.Current.SaveSoon();
        UpdatePinMenu();
        SendPin();
    }

    void SendPin()
    {
        try { if (web.CoreWebView2 != null) web.CoreWebView2.PostWebMessageAsString(TopMost ? "pin:1" : "pin:0"); } catch { }
    }

    void UpdatePinMenu()
    {
        Native.CheckMenuItem(Native.GetSystemMenu(Handle, false), SC_PIN, TopMost ? 0x8 : 0x0);
    }

    public void BringUp()
    {
        if (!Visible) Show();
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        // 숨어 있는 동안 화면이 제대로 안 떴으면 바로 다시 불러옴
        if (!pageReady && (DateTime.Now - navAt).TotalSeconds > 3) LoadApp();
        Activate();
        Native.SetForegroundWindow(Handle);
        if (web != null) web.Focus();
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == 0x02E0) // WM_DPICHANGED
        {
            var rc = (Native.RECT)Marshal.PtrToStructure(m.LParam, typeof(Native.RECT));
            Bounds = new Rectangle(rc.Left, rc.Top, rc.Right - rc.Left, rc.Bottom - rc.Top);
            return;
        }
        if (m.Msg == 0x0112) // WM_SYSCOMMAND
        {
            int id = (int)m.WParam & 0xFFF0;
            if ((int)m.WParam == SC_PIN) { SetPin(!TopMost); return; }
            if ((int)m.WParam == SC_RESET) { WindowState = FormWindowState.Normal; Size = new Size(Dpi.Scale(420), Dpi.Scale(640)); return; }
            if ((int)m.WParam == SC_NEWWIN) { MemoApp.Current.OpenNew(null); return; }
        }
        if (m.Msg == Program.ShowMsg && Program.ShowMsg != 0) { MemoApp.Current.ShowMain(); return; }
        base.WndProc(ref m);
    }

    // 저장된 자리가 화면 밖(모니터를 뺐을 때 등)이면 기본 자리(주 화면 오른쪽)로
    void PlaceAt(Rectangle saved)
    {
        Rectangle r = new Rectangle(0, 0, Dpi.Scale(420), Dpi.Scale(640));
        Rectangle wa = Screen.PrimaryScreen.WorkingArea;
        r.X = wa.Right - r.Width - Dpi.Scale(40); r.Y = wa.Top + Dpi.Scale(60);
        if (!saved.IsEmpty)
        {
            saved.Width = Math.Max(Dpi.Scale(200), saved.Width); saved.Height = Math.Max(Dpi.Scale(160), saved.Height);
            foreach (var s in Screen.AllScreens)
                if (s.WorkingArea.IntersectsWith(new Rectangle(saved.X + 40, saved.Y + 10, 40, 20))) { r = saved; break; }
        }
        Bounds = r;
    }
}

// 창 하나의 상태: 보던 페이지, 위치·크기, 최대화, 항상 위, 확대 비율
// settings.txt 에 wins=창;창;… (창 = 아이디,x,y,w,h,최대화,항상위,확대) 로 저장
class WinState
{
    public string Id = "";
    public Rectangle Bounds = Rectangle.Empty;
    public bool Max, Top;
    public double Zoom = 1;
    static readonly CultureInfo Inv = CultureInfo.InvariantCulture;

    public static bool IsPageId(string id) { return id != null && Regex.IsMatch(id, "^[a-z0-9]+$"); }

    public override string ToString()
    {
        return string.Join(",", new[] {
            IsPageId(Id) ? Id : "",
            Bounds.X.ToString(Inv), Bounds.Y.ToString(Inv), Bounds.Width.ToString(Inv), Bounds.Height.ToString(Inv),
            Max ? "1" : "0", Top ? "1" : "0", Zoom.ToString(Inv) });
    }

    static WinState Parse(string text)
    {
        string[] p = text.Split(',');
        int x, y, w, h; double z;
        if (p.Length != 8 || !int.TryParse(p[1], NumberStyles.Integer, Inv, out x) || !int.TryParse(p[2], NumberStyles.Integer, Inv, out y)
            || !int.TryParse(p[3], NumberStyles.Integer, Inv, out w) || !int.TryParse(p[4], NumberStyles.Integer, Inv, out h)) return null;
        var s = new WinState { Id = IsPageId(p[0]) ? p[0] : "", Bounds = new Rectangle(x, y, w, h), Max = p[5] == "1", Top = p[6] == "1" };
        if (double.TryParse(p[7], NumberStyles.Float, Inv, out z) && z >= 0.25 && z <= 5) s.Zoom = z;
        return s;
    }

    // 지난번에 열려 있던 창들. 예전 버전은 첫 창 하나만 x/y/w/h/max/top/zoom 으로 저장했었음
    public static List<WinState> LoadAll()
    {
        var list = new List<WinState>();
        foreach (var part in Cfg.Get("wins").Split(new[] { ';' }, StringSplitOptions.RemoveEmptyEntries))
        {
            var s = Parse(part);
            if (s != null && list.Count < 20) list.Add(s);
        }
        if (list.Count > 0) return list;

        var old = new WinState { Max = Cfg.Get("max") == "1", Top = Cfg.Get("top") == "1" };
        int x, y, w, h; double z;
        if (int.TryParse(Cfg.Get("x"), out x) && int.TryParse(Cfg.Get("y"), out y) && int.TryParse(Cfg.Get("w"), out w) && int.TryParse(Cfg.Get("h"), out h))
        {
            if (Cfg.Get("dpi") != "1") { x = Dpi.Scale(x); y = Dpi.Scale(y); w = Dpi.Scale(w); h = Dpi.Scale(h); }
            old.Bounds = new Rectangle(x, y, w, h);
        }
        if (double.TryParse(Cfg.Get("zoom"), NumberStyles.Float, Inv, out z) && z >= 0.25 && z <= 5) old.Zoom = z;
        list.Add(old);
        return list;
    }
}

// %LOCALAPPDATA%\StarMemo\settings.txt (모든 창이 함께 씀)
static class Cfg
{
    public static readonly string Dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "StarMemo");
    static readonly Dictionary<string, string> map = Load();

    public static string Get(string k) { string v; return map.TryGetValue(k, out v) ? v : ""; }
    public static void Set(string k, string v) { map[k] = v; Save(); }

    static Dictionary<string, string> Load()
    {
        var d = new Dictionary<string, string>();
        try
        {
            string f = Path.Combine(Dir, "settings.txt");
            if (File.Exists(f))
                foreach (var line in File.ReadAllLines(f))
                {
                    int i = line.IndexOf('=');
                    if (i > 0) d[line.Substring(0, i)] = line.Substring(i + 1);
                }
        }
        catch { }
        return d;
    }

    static void Save()
    {
        try
        {
            Directory.CreateDirectory(Dir);
            var lines = new List<string>();
            foreach (var kv in map) lines.Add(kv.Key + "=" + kv.Value);
            File.WriteAllLines(Path.Combine(Dir, "settings.txt"), lines.ToArray());
        }
        catch { }
    }
}

static class Dpi
{
    public static int Scale(int v) { int d = 96; try { d = Native.GetDpiForSystem(); } catch { } return v * d / 96; }
}

static class Native
{
    [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] public static extern int GetDpiForSystem();
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] public static extern bool RegisterHotKey(IntPtr hWnd, int id, int mods, int vk);
    [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr hWnd, int id);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int RegisterWindowMessage(string name);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, int msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] public static extern IntPtr GetSystemMenu(IntPtr hWnd, bool revert);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern bool AppendMenu(IntPtr menu, int flags, IntPtr id, string text);
    [DllImport("user32.dll")] public static extern int CheckMenuItem(IntPtr menu, int id, int flags);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
