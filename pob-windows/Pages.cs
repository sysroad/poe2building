using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Diagnostics;
using System.Text;
using System.Text.RegularExpressions;

namespace PoE2Builds;

// Serve the same offline pages as macOS. Never map a profile directory into WebView.
internal sealed class Pages(string root,GuideData guide)
{
    const string Origin="https://poe2.invalid";
    const string Policy="default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; frame-src https://www.youtube-nocookie.com; base-uri 'none'; form-action 'none'";
    const string Bridge="""
        if(window===window.top && location.origin==='https://poe2.invalid'){
            window.webkit={messageHandlers:{guide:{postMessage:o=>window.chrome.webview.postMessage(o)}}};
            window.chrome.webview.addEventListener('message',e=>{
                const m=e.data;
                if(m.cards)window.renderCards?.(m.cards,m.message,m.success);
                if(m.state)window.renderCharacter?.(m.state);
            });
        }
        """;
    static bool Local(Uri uri)=>uri.GetLeftPart(UriPartial.Authority)==Origin;
    static void External(Uri uri){
        if(uri.Scheme=="https"&&!Local(uri)&&uri.UserInfo==""&&uri.Host.Length>0)
            try{Process.Start(new ProcessStartInfo(uri.AbsoluteUri){UseShellExecute=true});}
            catch(System.ComponentModel.Win32Exception){MessageBox.Show("브라우저를 열 수 없습니다.");}
    }
    byte[]? Read(string path){
        if(path=="/"){
            var html=File.ReadAllText(Path.Combine(root,"index.html"));
            return Encoding.UTF8.GetBytes(html.Replace("__GUIDE_VERSION__",guide.Revision));
        }
        if(Regex.IsMatch(path,"^/([a-z0-9.-]+[.](css|js)|portraits/[a-z0-9-]+[.]webp|library[.]html|character[.]html)$"))
            return File.ReadAllBytes(Path.Combine(root,path[1..]));
        return path.StartsWith("/api/")||path.StartsWith("/assets/")?guide.Read(path):null;
    }
    static string TypeOf(string path)=>Path.GetExtension(path) switch {
        "" when path=="/"=>"text/html; charset=utf-8",
        ".html"=>"text/html; charset=utf-8",".js"=>"text/javascript; charset=utf-8",
        ".css"=>"text/css; charset=utf-8",".svg"=>"image/svg+xml",".woff2"=>"font/woff2",
        ".jpg" or ".jpeg"=>"image/jpeg",".webp"=>"image/webp",".png"=>"image/png",
        ".txt"=>"text/plain; charset=utf-8",_=>"application/json"
    };
    public async Task Init(WebView2 view,CoreWebView2Environment env,string page,Action<string> receive){
        await view.EnsureCoreWebView2Async(env);
        var core=view.CoreWebView2;
        core.Settings.AreDevToolsEnabled=false;
        core.Settings.AreHostObjectsAllowed=false;
        core.Settings.IsWebMessageEnabled=page!="/";
        core.Settings.AreDefaultContextMenusEnabled=false;
        bool Allowed(string url)=>Uri.TryCreate(url,UriKind.Absolute,out var u)&&Local(u)&&u.AbsolutePath==page;
        core.NavigationStarting+=(_,e)=>{
            if(Allowed(e.Uri))return;
            e.Cancel=true;
            if(e.IsUserInitiated&&Uri.TryCreate(e.Uri,UriKind.Absolute,out var uri))External(uri);
        };
        core.NewWindowRequested+=(_,e)=>{
            e.Handled=true;
            if(e.IsUserInitiated&&Uri.TryCreate(e.Uri,UriKind.Absolute,out var uri))External(uri);
        };
        core.PermissionRequested+=(_,e)=>e.State=CoreWebView2PermissionState.Deny;
        core.DownloadStarting+=(_,e)=>e.Cancel=true;
        core.AddWebResourceRequestedFilter(Origin+"/*",CoreWebView2WebResourceContext.All);
        core.WebResourceRequested+=(_,e)=>{
            var url=new Uri(e.Request.Uri);
            byte[]? bytes=null;
            if(Local(url)&&e.Request.Method=="GET"){
                try{bytes=Read(url.AbsolutePath);}
                catch(Exception err){Trace.WriteLine(err.Message);}
            }
            var headers=$"Content-Type: {TypeOf(url.AbsolutePath)}\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nContent-Security-Policy: {Policy}";
            e.Response=env.CreateWebResourceResponse(new MemoryStream(bytes??[]),bytes==null?404:200,bytes==null?"Not Found":"OK",headers);
        };
        if(page!="/"){
            await core.AddScriptToExecuteOnDocumentCreatedAsync(Bridge);
            core.WebMessageReceived+=(_,e)=>{if(Allowed(e.Source))receive(e.WebMessageAsJson);};
        }
        core.Navigate(Origin+page+(page=="/"?"?version=1.0&act=1":""));
    }
}
