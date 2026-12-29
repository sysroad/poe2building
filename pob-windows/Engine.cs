using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;

namespace PoE2Builds;

// SimpleGraphic runs its own GLFW event loop. Do not wait for the WinForms
// thread inside a Lua callback: resizing an embedded HWND may also send messages.
internal sealed class Engine(Shell shell,Panel host,string home,string install)
{
    [DllImport("SimpleGraphic.dll",CallingConvention=CallingConvention.Cdecl)]
    static extern int RunLuaFileAsWin(int argc,[In] nint[] argv);
    [DllImport("user32.dll")] static extern nint SetParent(nint child,nint parent);
    [DllImport("user32.dll")] static extern nint GetParent(nint child);
    [DllImport("user32.dll")] static extern int GetWindowLongW(nint window,int field);
    [DllImport("user32.dll")] static extern int SetWindowLongW(nint window,int field,int value);
    [DllImport("user32.dll")] static extern bool MoveWindow(nint window,int x,int y,int w,int h,bool paint);
    [DllImport("user32.dll")] static extern bool PostMessageW(nint window,int msg,nint wp,nint lp);
    [DllImport("user32.dll")] static extern nint SetFocus(nint window);
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    delegate int Bridge(int op,nint text,nint response,int capacity);

    nint window;
    StartupConsole? startup;
    public bool StartupConsoleHidden=>startup?.Hidden==true;
    string? pending,character;
    readonly System.Collections.Concurrent.ConcurrentQueue<string> removed=new();
    public void Deleted(string path)=>removed.Enqueue(path.Replace('\\','/'));
    public bool Attached=>window!=0&&GetParent(window)==host.Handle;
    public void Character(string? command)=>Interlocked.Exchange(ref character,command);
    public volatile bool Covered=true;
    public bool Running {get;private set;}

    public void Launch(){
        startup=new StartupConsole();
        Running=true;
        var worker=new Thread(Run,8<<20){Name="PoB"};
        worker.SetApartmentState(ApartmentState.STA);
        worker.Start();
    }
    void Run(){
        Bridge bridge=Receive;
        nint[] argv=[];
        string? error=null;
        try{
            string[] args=[Path.Combine(install,"src","entry-windows.lua"),Marshal.GetFunctionPointerForDelegate(bridge).ToInt64().ToString(),
                home.Replace('\\','/'),install.Replace('\\','/')];
            argv=args.Select(Marshal.StringToCoTaskMemUTF8).ToArray();
            if(RunLuaFileAsWin(argv.Length,argv)!=0)error="PoB 편집기를 시작할 수 없습니다.";
        }catch(Exception e){error=e.Message;}
        finally{
            GC.KeepAlive(bridge);
            foreach(var s in argv)Marshal.FreeCoTaskMem(s);
            shell.BeginInvoke(()=>{startup?.Dispose();Running=false;window=0;shell.EngineExit(error);});
        }
    }
    void Attach(string message){
        string[] parts=message.Split('\n',2);
        var child=nint.Parse(parts[0]);
        if(child==0)throw new InvalidOperationException("PoB 창을 찾지 못했습니다.");
        if(child!=window){
            window=child;
            const int style=-16, childStyle=0x40000000;
            // Remove WS_POPUP, caption and sizing frame before setting WS_CHILD.
            SetWindowLongW(window,style,(GetWindowLongW(window,style)&~unchecked((int)0x80C40000))|childStyle);
            SetParent(window,host.Handle);
            if(GetParent(window)!=host.Handle)throw new InvalidOperationException("PoB 창을 연결하지 못했습니다.");
            Resize();
        }
        startup?.Dispose();
        shell.SetRoot(parts[1]);
    }
    public void Resize(){
        if(window!=0&&host.ClientSize.Width>0&&host.ClientSize.Height>0)
            MoveWindow(window,0,0,host.ClientSize.Width,host.ClientSize.Height,true);
    }
    public void Activate(string? action=null,string? path=null){
        if(action!=null)Interlocked.Exchange(ref pending,JsonSerializer.Serialize(new{
            action,title=Path.GetFileNameWithoutExtension(path),path=path?.Replace('\\','/')}));
        Covered=false;
        Resize();
        if(window!=0)SetFocus(window);
    }
    public void Close(){
        if(window!=0)PostMessageW(window,0x10,0,0);
    }
    int Receive(int op,nint text,nint response,int capacity){
        try{
            if(op==1)return Covered?1:0;
            string? value=Marshal.PtrToStringUTF8(text);
            if(op is 7 or 8 or 9 or 11 or 12 or 13){
                string? answer=op switch{
                    7=>Library.DisplayTitle(value!),
                    8=>Interlocked.Exchange(ref pending,null),
                    9=>Interlocked.Exchange(ref character,null),
                    11=>shell.SaveCharacter(value!),
                    12=>removed.TryDequeue(out var path)?path:null,
                    13=>shell.EditorTrash(value!),
                    _=>null
                };
                if(answer==null)return 0;
                byte[] data=Encoding.UTF8.GetBytes(answer);
                if(data.Length>capacity)return 0;
                Marshal.Copy(data,0,response,data.Length);
                return data.Length;
            }
            shell.BeginInvoke(()=>{
                try{
                    switch(op){
                        case 0: Attach(value!);break;
                        case 2: shell.ShowEditor();break;
                        case 3: shell.ShowLibrary();break;
                        case 4: shell.ShowGuide();break;
                        case 5: shell.CheckUpdate();break;
                        case 6: shell.Mode(value=="1");break;
                        case 10: shell.RenderCharacter(value!);break;
                    }
                }catch(Exception e){shell.Notify(e.Message);}
            });
            return 1;
        }catch{return 0;}
    }
}
