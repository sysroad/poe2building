using System.Runtime.InteropServices;
using System.Text;

namespace PoE2Builds;

// SimpleGraphic's prebuilt Windows runtime creates its own top-level window
// with WS_VISIBLE on a worker thread. It is independent of the WinExe setting.
// Listen only to this process during startup and leave later error windows alone.
internal sealed class StartupConsole : IDisposable
{
    private const uint ObjectCreate=0x8000, ObjectShow=0x8002;
    private delegate void WindowEvent(nint observer,uint kind,nint window,int obj,int child,uint thread,uint time);

    [DllImport("user32.dll")]
    private static extern nint SetWinEventHook(uint first,uint last,nint library,WindowEvent callback,uint pid,uint thread,uint flags);
    [DllImport("user32.dll")] private static extern bool UnhookWinEvent(nint handle);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] private static extern int GetClassName(nint window,StringBuilder text,int size);
    [DllImport("user32.dll")] private static extern bool ShowWindowAsync(nint window,int command);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(nint window);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(nint window,out uint pid);

    private readonly WindowEvent callback;
    private nint observer,console;
    internal bool Hidden => console != 0 && !IsWindowVisible(console);
    internal StartupConsole(){
        callback=OnWindow;
        observer=SetWinEventHook(ObjectCreate,ObjectShow,0,callback,(uint)Environment.ProcessId,0,0);
    }
    private void OnWindow(nint source,uint kind,nint window,int obj,int child,uint thread,uint time){
        if(source!=observer||window==0||obj!=0||child!=0||kind is not (ObjectCreate or ObjectShow))return;
        if(GetWindowThreadProcessId(window,out uint pid)==0||pid!=(uint)Environment.ProcessId)return;
        var name=new StringBuilder(64);
        if(GetClassName(window,name,name.Capacity)==0||name.ToString()!="SimpleGraphic Console Class")return;
        console=window;
        ShowWindowAsync(window,0); // SW_HIDE
    }
    public void Dispose(){
        if(observer!=0){
            UnhookWinEvent(observer);
            observer=0;
        }
    }
}
