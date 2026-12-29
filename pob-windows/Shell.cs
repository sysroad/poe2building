using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Diagnostics;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Xml.Linq;

namespace PoE2Builds;

internal sealed class Shell : Form
{
    static readonly Color Gold=Color.FromArgb(227,191,124),Ink=Color.FromArgb(16,20,26);
    readonly string home,root;
    readonly GuideData guide;
    readonly Library library=new();
    readonly Panel body=new(){Dock=DockStyle.Fill};
    readonly Panel editor=new(){Dock=DockStyle.Fill};
    readonly Label status=new(){AutoSize=true,Margin=new Padding(18,12,0,0)};
    readonly Label placeholder=new(){Dock=DockStyle.Fill,TextAlign=ContentAlignment.MiddleCenter,ForeColor=Gold};
    readonly Dictionary<string,Button> tabs=[];
    readonly Engine engine;
    readonly Pages pages;
    readonly WebView2 cards=View(),character=View(),articles=View();
    static WebView2 View()=>new(){Dock=DockStyle.Fill,DefaultBackgroundColor=Ink,Visible=false};
    bool closing,checking,report,ready;
    readonly bool testing;
    public bool Verified {get;private set;}
    int refresh;
    CoreWebView2Environment? env;
    string tab="보관함";

    public Shell(string home,string root,bool testing=false){
        this.testing=testing;
        this.home=home;this.root=root;
        guide=new(home,root);
        pages=new(Path.Combine(root,"Guide"),guide);
        Text="PoE 2 Builds  ·  "+Program.Version;
        BackColor=Ink;ForeColor=Color.FromArgb(194,200,208);
        Font=new Font("Malgun Gothic",10);
        MinimumSize=new Size(1070,600);Size=new Size(1390,925);
        StartPosition=FormStartPosition.CenterScreen;
        var bar=new FlowLayoutPanel{Dock=DockStyle.Top,Height=46,Padding=new Padding(12,0,0,0),WrapContents=false};
        bar.Controls.Add(new Label{Text="PoE 2   BUILDS",Font=new Font("Georgia",12,FontStyle.Bold),ForeColor=Gold,
            AutoSize=true,Margin=new Padding(3,12,20,3)});
        void Add(string text,Action run){
            var b=new Button{Text=text,FlatStyle=FlatStyle.Flat,AutoSize=true,Height=42,Padding=new Padding(10,0,10,0),Margin=Padding.Empty};
            b.FlatAppearance.BorderSize=0;
            b.FlatAppearance.MouseOverBackColor=Color.FromArgb(36,43,53);
            b.Click+=(_,_)=>run();
            tabs[text]=b;bar.Controls.Add(b);
        }
        Add("가이드",ShowGuide);Add("PoB 편집기",()=>ShowEditor("editor"));Add("캐릭터 가져오기",ShowCharacter);
        Add("보관함",ShowLibrary);Add("업데이트",CheckUpdate);Add("정보",About);
        bar.Controls.Add(status);
        body.Controls.AddRange([editor,cards,character,articles,placeholder]);
        Controls.Add(body);Controls.Add(bar);
        engine=new(this,editor,home,root);
        editor.SizeChanged+=(_,_)=>engine.Resize();
        Shown+=(_,_)=>Start();
    }
    async void Start(){
        try{
            string path=Path.Combine(home,"Builds");
            try{
                var settings=Path.Combine(home,"Settings.xml");
                if(File.Exists(settings)&&XDocument.Load(settings).Root?.Element("Misc")?.Attribute("buildPath")?.Value is string configured
                    &&Path.IsPathFullyQualified(configured))path=configured;
            }catch(System.Xml.XmlException){}
            library.SetRoot(path);
            _=editor.Handle;
            ShowLibrary();
            engine.Launch();
            LoadData();
            env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(home,"WebView"));
            await pages.Init(cards,env,"/library.html",s=>Receive(cards,s));
            await pages.Init(character,env,"/character.html",s=>Receive(character,s));
            ready=true;
            if(guide.Revision!=null)await InitGuide();
            if(tab=="가이드")Display(tab,articles);
            if(testing)await VerifyWindow();
        }catch(WebView2RuntimeNotFoundException){
            Notify("Microsoft Edge WebView2 Runtime이 필요합니다. 설치 후 다시 실행해 주세요.");
            Close();
        }catch(Exception ex){Notify(ex.Message);Close();}
    }
    async Task VerifyWindow(){
        async Task Wait(string name,Func<Task<bool>> test){
            for(int i=0;i<250;i++){
                if(await test())return;
                await Task.Delay(200);
            }
            throw new TimeoutException(name);
        }
        await Wait("editor attachment",()=>Task.FromResult(engine.Attached));
        await Wait("library",async()=>await cards.ExecuteScriptAsync("document.querySelector('#empty')?.hidden===false")=="true");
        ShowCharacter();
        await Wait("character",async()=>await character.ExecuteScriptAsync("document.querySelector('main')?.dataset.phase==='account'")=="true");
        if(!engine.StartupConsoleHidden)throw new InvalidOperationException("SimpleGraphic startup console was not suppressed.");
        if(File.Exists(Path.Combine(root,"src","windows-qa.lua"))){
            await character.ExecuteScriptAsync("document.querySelector('[data-provider=kakao]').click()");
            await Wait("login callback and character list",async()=>{
                string state=await character.ExecuteScriptAsync("document.querySelector('main').dataset.phase");
                string message=await character.ExecuteScriptAsync("document.querySelector('#notice').textContent");
                if(message!="\"\"" && state=="\"account\"")throw new InvalidOperationException("Account test: "+JsonSerializer.Deserialize<string>(message));
                return await character.ExecuteScriptAsync("document.querySelector('#cards .hero')?.textContent.includes('시험')")== "true";
            });
            await character.ExecuteScriptAsync("document.querySelector('#logout').click()");
            await Wait("logout",async()=>await character.ExecuteScriptAsync("document.querySelector('main').dataset.phase==='account'")=="true");
        }
        ShowGuide();
        await Wait("campaign",async()=>await articles.ExecuteScriptAsync("!!document.querySelector('.act-tabs')")=="true");
        ShowEditor("editor");
        await Task.Delay(400);
        Verified=true;
        Close();
    }
    void Display(string name,Control view){
        tab=name;
        engine.Covered=view!=editor;
        if(view!=character)engine.Character(null);
        if(view==articles&&articles.CoreWebView2==null)view=placeholder;
        view.Visible=true;view.BringToFront();
        foreach(Control child in body.Controls)if(child!=view)child.Visible=false;
        foreach(var pair in tabs){
            pair.Value.ForeColor=pair.Key==name?Gold:ForeColor;
            pair.Value.BackColor=pair.Key==name?Color.FromArgb(43,40,35):Ink;
        }
        view.Focus();
    }
    public void Mode(bool importing){if(!engine.Covered)tabs["PoB 편집기"].ForeColor=Gold;}
    public void ShowLibrary(){Display("보관함",cards);RefreshCards();}
    void ShowCharacter(){Display("캐릭터 가져오기",character);engine.Character("{\"action\":\"status\"}");}
    public void ShowEditor(string? action=null,string? path=null){
        closing=false;
        Display("PoB 편집기",editor);
        engine.Activate(action,path);
    }
    public void ShowGuide(){
        Display("가이드",articles);
        if(!checking&&guide.Revision==null)LoadData();
    }
    public void SetRoot(string path){
        if(closing){engine.Close();return;}
        lock(library)library.SetRoot(path);
        if(tab=="보관함")RefreshCards();
    }
    public string SaveCharacter(string json){
        var value=JsonNode.Parse(json)!;
        lock(library)return library.Import(Encoding.UTF8.GetBytes(value["xml"]!.GetValue<string>()),value["title"]!.GetValue<string>());
    }
    public string EditorTrash(string json){
        var request=JsonNode.Parse(json)!;
        var path=request["path"]!.GetValue<string>();
        lock(library){
            if(request["modified"]==null)return library.TrashVersion(path).ToString();
            library.TrashFile(path,request["modified"]!.GetValue<long>(),RecycleBin.Move);
            return "ok";
        }
    }
    public void RenderCharacter(string state){
        if(character.Visible)character.CoreWebView2?.PostWebMessageAsJson(JsonSerializer.Serialize(new {state=JsonNode.Parse(state)}));
    }
    async void RefreshCards(string? message=null,bool success=true){
        if(cards.CoreWebView2==null||!cards.Visible)return;
        int ticket=++refresh;
        try{
            var json=await Task.Run(()=>{lock(library)return JsonSerializer.Serialize(new {cards=library.Cards(),message,success});});
            if(ticket==refresh&&!IsDisposed&&cards.Visible)cards.CoreWebView2?.PostWebMessageAsJson(json);
        }catch(Exception e){Notify(e.Message);}
    }
    void Receive(WebView2 view,string bytes){
        if(!view.Visible||bytes.Length>2100000)return;
        try{
            var command=JsonNode.Parse(bytes)!;
            string action=command["action"]!.GetValue<string>();
            if(view==character){
                if(action=="library")ShowLibrary();
                else if(bytes.Length<=1024&&action is "login" or "logout" or "prepare" or "refresh" or "status" or "open" or "save" or "back")
                    engine.Character(bytes);
                return;
            }
            switch(action){
                case "list": RefreshCards();return;
                case "new": ShowEditor("new");return;
                case "open":
                    string path;
                    lock(library)path=library.Resolve(command["id"]!.ToString());
                    ShowEditor("build",path);
                    return;
                case "edit":
                    lock(library)library.Edit(command["id"]!.ToString(),command["fields"]!.AsObject());
                    RefreshCards("카드 정보를 저장했습니다.");return;
                case "trash":
                    try{
                        string removed;
                        lock(library)removed=library.Trash(command["id"]!.GetValue<string>(),
                            command["modified"]!.GetValue<long>(),RecycleBin.Move);
                        engine.Deleted(removed);
                        RefreshCards("빌드를 휴지통으로 옮겼습니다.");
                    }catch(Exception){
                        RefreshCards("휴지통으로 옮기지 못했습니다. 파일 변경 여부와 폴더 권한을 확인하세요.",false);
                    }
                    return;
                case "code":
                    var xml=Library.Decode(command["code"]!.ToString());
                    lock(library)library.Import(xml,command["title"]!.ToString());
                    break;
                case "file":
                    using(var file=new OpenFileDialog{Filter="PoB 파일 (*.xml)|*.xml",RestoreDirectory=true}){
                        if(file.ShowDialog(this)!=DialogResult.OK)return;
                        lock(library){
                            if(file.FileName.StartsWith(library.Root+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)){
                                RefreshCards("이미 보관함에 있는 파일입니다.",false);return;
                            }
                            library.Import(Library.ReadXml(file.FileName),Path.GetFileNameWithoutExtension(file.FileName));
                        }
                    }
                    break;
                default:return;
            }
            RefreshCards("보관함에 추가했습니다.");
        }catch(Exception){RefreshCards("파일이나 입력한 내용을 확인해 주세요.",false);}
    }
    public void CheckUpdate(){
        report=true;
        if(checking)status.Text="업데이트 확인 중…";
        else LoadData();
    }
    Task? initGuide;
    Task InitGuide()=>initGuide??=pages.Init(articles,env!,"/",_=>{});
    async void LoadData(){
        if(checking)return;
        checking=true;
        placeholder.Text="가이드 자료를 준비하고 있습니다.";
        status.Text=report?"업데이트 확인 중…":"가이드 준비 중…";
        try{
            if(guide.Revision==null)await Task.Run(guide.Find);
            if(IsDisposed)return;
            if(guide.Revision!=null&&ready){
                await InitGuide();
                if(tab=="가이드")Display(tab,articles);
            }
            if(testing)return;
            var (changed,app)=await Task.Run(()=>guide.Update());
            if(IsDisposed)return;
            if(changed&&ready){
                if(initGuide!=null){await initGuide;articles.Reload();}
                else await InitGuide();
                if(tab=="가이드")Display(tab,articles);
            }
            if(!report)return;
            if(app>Version.Parse(Program.Version)){
                if(MessageBox.Show(this,$"새 앱 {app}의 릴리스 페이지를 열까요?",Text,MessageBoxButtons.YesNo)==DialogResult.Yes)
                    Process.Start(new ProcessStartInfo(GuideData.Latest){UseShellExecute=true});
            }else Notify(changed?"가이드가 업데이트되었습니다.":"최신 버전입니다.");
        }catch(Exception){
            if(report)Notify("업데이트에 실패했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.");
        }finally{
            checking=report=false;
            if(!IsDisposed){
                status.Text=$"앱 {Program.Version}   ·   가이드 {guide.Revision??"오프라인"}";
                placeholder.Text="가이드 자료를 받지 못했습니다. 인터넷 연결을 확인한 뒤 가이드를 다시 눌러 주세요.";
            }
        }
    }
    void About(){
        if(MessageBox.Show(this,"Path of Building Community Fork for PoE 2 v0.28.0과 PathOfBuilding-i18n pob-v0.2.2를 수정한 비공식 버전입니다.\nPoB © David Gowor 및 기여자 · i18n © Steven Schmid, Mibesr\nPath of Exile © Grinding Gear Games\n\n라이선스 폴더를 열까요?",Text,MessageBoxButtons.YesNo)==DialogResult.Yes)
            Process.Start(new ProcessStartInfo(Path.Combine(root,"notices")){UseShellExecute=true});
    }
    public void Notify(string text){
        if(testing){File.WriteAllText(Path.Combine(root,"shell-failure.txt"),text);Environment.Exit(2);}
        if(!IsDisposed)MessageBox.Show(this,text,Text);
    }
    public void EngineExit(string? error){if(error!=null)Notify(error);Close();}
    protected override void OnFormClosing(FormClosingEventArgs e){
        if(engine.Running){
            e.Cancel=true;
            closing=true;
            engine.Close();
        }
        base.OnFormClosing(e);
    }
}
