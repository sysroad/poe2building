#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#import "GuideDB.h"
#include <lua.hpp>
#import "GuideBar.h"

static NSString *const Releases=@"https://github.com/sysroad/poe2building/releases/latest/download/";
#import "BuildLibrary.h"
static id json(NSData *bytes){return bytes?[NSJSONSerialization JSONObjectWithData:bytes options:0 error:nil]:nil;}
static BOOL safeName(id name){
    return [name isKindOfClass:NSString.class] && [name length]<200 &&
      [name rangeOfString:@"^[a-zA-Z0-9_-][a-zA-Z0-9_.-]+$" options:NSRegularExpressionSearch].location!=NSNotFound;
}
static BOOL confirm(NSString *title,NSString *body,NSString *ok=nil){
    NSAlert *alert=[NSAlert new];alert.messageText=title;alert.informativeText=body?:@"";
    [alert addButtonWithTitle:ok?:@"확인"];
    if(ok)[alert addButtonWithTitle:@"취소"];
    return [alert runModal]==NSAlertFirstButtonReturn;
}
// GLFW supplies no native Edit menu. Dispatch standard text shortcuts only
// while WebKit is first responder, leaving the editor's bindings untouched.
@interface GuideView : WKWebView
@end
@implementation GuideView
- (BOOL)performKeyEquivalent:(NSEvent *)event{
    if(!self.hidden && event.type==NSEventTypeKeyDown &&
       (event.modifierFlags & NSEventModifierFlagDeviceIndependentFlagsMask)==NSEventModifierFlagCommand){
        NSString *name=@{@"v":@"paste:",@"c":@"copy:",@"x":@"cut:",@"a":@"selectAll:"}[event.charactersIgnoringModifiers];
        if(name&&[NSApp sendAction:NSSelectorFromString(name) to:nil from:self])return YES;
    }
    return [super performKeyEquivalent:event];
}
@end

@interface Desktop : NSObject <WKURLSchemeHandler,WKNavigationDelegate,WKScriptMessageHandler>
@property NSWindow *pob;
@property GuideBar *bar;
@property WKWebView *web;
@property GuideDB *db;
@property NSURL *home,*side,*resources;
@property WKWebView *guideView,*libraryView,*characterView;
@property NSData *characterCommand;
@property BuildLibrary *builds;
@property NSDictionary *pending;
@property BOOL busy,editorReady,openingDB,wantsGuide;
@property NSUInteger scan;
@property NSArray *lastCards;
@property dispatch_queue_t libraryQueue;
@property WKWebsiteDataStore *store;
@end

@implementation Desktop
- (void)webView:(WKWebView *)web startURLSchemeTask:(id<WKURLSchemeTask>)task {
    NSURL *url=task.request.URL;
    NSString *path=url.path;
    if(!path.length||[path isEqual:@"/"])path=@"/index.html";
    NSData *data=nil;
    NSString *ext=path.pathExtension;
    NSString *type=@{@"html":@"text/html; charset=utf-8",@"css":@"text/css; charset=utf-8",@"js":@"text/javascript; charset=utf-8",
        @"svg":@"image/svg+xml",@"webp":@"image/webp",@"png":@"image/png",@"jpg":@"image/jpeg",@"woff2":@"font/woff2",
        @"json":@"application/json",@"txt":@"text/plain"}[ext]?:@"application/json";
    if([url.host isEqual:@"local"] && ![path containsString:@".."]){
        if([path isEqual:@"/library.html"]||[path isEqual:@"/character.html"]||([ext isEqual:@"webp"]&&[path hasPrefix:@"/portraits/"]&&safeName(path.lastPathComponent))) data=[NSData dataWithContentsOfURL:[_resources URLByAppendingPathComponent:[path substringFromIndex:1]]];
        else if([path isEqual:@"/index.html"]){
            NSString *html=[NSString stringWithContentsOfURL:[_resources URLByAppendingPathComponent:@"index.html"] encoding:NSUTF8StringEncoding error:nil];
            data=[[html stringByReplacingOccurrencesOfString:@"__GUIDE_VERSION__" withString:_db.meta[@"version"]?:@""] dataUsingEncoding:NSUTF8StringEncoding];
        }else if(([ext isEqual:@"js"]||[ext isEqual:@"css"])&&safeName(path.lastPathComponent))
            data=[NSData dataWithContentsOfURL:[_resources URLByAppendingPathComponent:path.lastPathComponent]];
        else if([path hasPrefix:@"/assets/"]||[path hasPrefix:@"/api/"])data=[_db data:path];
    }
    NSDictionary *headers=@{@"Content-Type":type,@"Access-Control-Allow-Origin":@"*",@"Cache-Control":@"no-store",
      @"X-Content-Type-Options":@"nosniff",@"Content-Security-Policy":@"default-src 'none'; script-src poe2guide:; connect-src poe2guide:; style-src poe2guide: 'unsafe-inline'; img-src poe2guide: data: blob:; font-src poe2guide:; frame-src https://www.youtube-nocookie.com; base-uri 'none'; form-action 'none'"};
    [task didReceiveResponse:[[NSHTTPURLResponse alloc] initWithURL:url statusCode:data?200:404 HTTPVersion:@"HTTP/1.1" headerFields:headers]];
    if(data)[task didReceiveData:data];
    [task didFinish];
}
#ifdef POB_GUIDE_TEST
- (void)webView:(WKWebView *)web didFinishNavigation:(WKNavigation *)nav{
    if(_web==web&&!web.hidden)[web evaluateJavaScript:@"window.qaActive=true" completionHandler:nil];
}
#endif
- (void)webView:(WKWebView *)web stopURLSchemeTask:(id<WKURLSchemeTask>)task {}
- (void)webView:(WKWebView *)web decidePolicyForNavigationAction:(WKNavigationAction *)action decisionHandler:(void (^)(WKNavigationActionPolicy))finish {
    NSURL *url=action.request.URL;
    BOOL local=[url.scheme isEqual:@"poe2guide"]&&[url.host isEqual:@"local"];
    BOOL video=action.targetFrame&&!action.targetFrame.mainFrame&&[url.scheme isEqual:@"https"]&&[url.host isEqual:@"www.youtube-nocookie.com"];
    if(local&&action.targetFrame.mainFrame){
        BOOL vault=[url.path isEqual:@"/library.html"];
        local=web==_characterView?[url.path isEqual:@"/character.html"]:web==_libraryView?vault:([url.path isEqual:@"/"]||[url.path isEqual:@"/index.html"]);
    }
    if(!local && action.sourceFrame.mainFrame && action.navigationType==WKNavigationTypeLinkActivated &&
       [url.scheme isEqual:@"https"]&&url.host.length&&!url.user&&!url.password)[NSWorkspace.sharedWorkspace openURL:url];
    finish(local||video?WKNavigationActionPolicyAllow:WKNavigationActionPolicyCancel);
}
- (void)focusPoB:(id)sender {
    if(!_editorReady){
        _bar.version.stringValue=@"PoB 편집기 준비 중…";
        return;
    }
    _web.hidden=YES;
    [_bar select:1];
    [_pob makeFirstResponder:_pob.contentView];
}
- (void)editor:(id)sender {
    _wantsGuide=NO;_pending=@{@"editor":@YES};[self focusPoB:nil];
}
- (void)character:(id)sender {
    [self display:2];
}
- (void)refreshCards:(NSString *)message success:(BOOL)success {
    if(_web!=_libraryView||_web.hidden||![_web.URL.path isEqual:@"/library.html"])return;
    // Publish an immutable scan only if it still belongs to this root and
    // request. The main thread continues handling tab clicks during XML I/O.
    NSUInteger ticket=++_scan;
    BuildLibrary *snapshot=[BuildLibrary new];
    snapshot.root=_builds.root;
    snapshot.identifiers=_builds.identifiers;
    dispatch_async(_libraryQueue,^{@autoreleasepool{
        NSArray *cards=snapshot.cards;
        dispatch_async(dispatch_get_main_queue(),^{
            if(ticket!=self.scan || self.web!=self.libraryView || self.web.hidden)return;
            self.builds=snapshot;
            if(!message&&[self.lastCards isEqual:cards])return;
            self.lastCards=cards;
            [self.web callAsyncJavaScript:@"window.renderCards?.(cards,message,success)"
              arguments:@{@"cards":cards,@"message":message?:@"",@"success":@(success)}
              inFrame:nil inContentWorld:WKContentWorld.pageWorld completionHandler:nil];
        });
    }});
}
- (void)importData:(NSData *)data title:(NSString *)title{
    NSString *saved=[_builds importData:data title:title];
    [self refreshCards:saved?[NSString stringWithFormat:@"‘%@’ 저장 완료",saved]:@"저장하지 못했습니다. PoE 2 코드나 XML 파일과 저장 폴더를 확인하세요." success:(saved!=nil)];
}
- (void)chooseBuild{
    NSOpenPanel *panel=NSOpenPanel.openPanel;
    panel.message=@"PoE 2 빌드 XML 파일을 보관함에 복사합니다.";
    panel.allowedFileTypes=@[@"xml"];
    panel.canChooseDirectories=NO;panel.allowsMultipleSelection=NO;
    if([panel runModal]!=NSModalResponseOK)return;
    if([_builds inside:panel.URL]){
        [self refreshCards:@"이미 보관함 폴더에 있는 파일입니다." success:NO];return;
    }
    [self importData:readBuild(panel.URL) title:panel.URL.URLByDeletingPathExtension.lastPathComponent];
}
- (void)fetch:(NSString *)file nearby:(NSURL *)nearby complete:(void (^)(NSData *))done{
    if(!safeName(file)){done(nil);return;}
    NSURL *source=[nearby URLByAppendingPathComponent:file];
    if(source && [NSFileManager.defaultManager fileExistsAtPath:source.path]){
        done([NSData dataWithContentsOfURL:source]);return;
    }
    NSURL *url=[NSURL URLWithString:[Releases stringByAppendingString:file]];
    NSMutableURLRequest *request=[NSMutableURLRequest requestWithURL:url cachePolicy:NSURLRequestReloadIgnoringLocalCacheData timeoutInterval:45];
    NSURLSessionConfiguration *config=NSURLSessionConfiguration.ephemeralSessionConfiguration;
    config.URLCredentialStorage=nil;config.HTTPCookieStorage=nil;
    NSURLSession *session=[NSURLSession sessionWithConfiguration:config];
    [[session dataTaskWithRequest:request completionHandler:^(NSData *data,NSURLResponse *response,NSError *error){
        BOOL ok=!error&&[response isKindOfClass:NSHTTPURLResponse.class]&&((NSHTTPURLResponse *)response).statusCode==200&&[response.URL.scheme isEqual:@"https"];
        dispatch_async(dispatch_get_main_queue(),^{done(ok?data:nil);});
    }]resume];
    [session finishTasksAndInvalidate];
}
- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message{
    if(!message.frameInfo.mainFrame||![message.frameInfo.request.URL.host isEqual:@"local"]||![message.body isKindOfClass:NSDictionary.class])return;
    id action=message.body[@"action"],key=message.body[@"id"];
    if(![action isKindOfClass:NSString.class])return;
    if(message.webView!=_web || _web.hidden || ![message.frameInfo.request.URL.scheme isEqual:@"poe2guide"])return;
    BOOL library=_web==_libraryView && [message.frameInfo.request.URL.path isEqual:@"/library.html"];
    BOOL character=_web==_characterView && [message.frameInfo.request.URL.path isEqual:@"/character.html"];
    if(character && [@[@"status",@"login",@"logout",@"prepare",@"refresh",@"back",@"open",@"save"] containsObject:action]){
        NSData *cmd=[NSJSONSerialization dataWithJSONObject:message.body options:0 error:nil];
        if(cmd.length<=1024 && (!_characterCommand||[action isEqual:@"logout"]||[json(_characterCommand)[@"action"] isEqual:@"status"]))_characterCommand=cmd;
    }
    else if([action isEqual:@"library"])[self library:nil];
    else if(library&&[action isEqual:@"list"]){_lastCards=nil;[self refreshCards:nil success:YES];}
    else if(library&&[action isEqual:@"edit"]&&safeName(key)){
        BOOL ok=[_builds edit:key fields:message.body[@"fields"]];
        [self refreshCards:ok?@"카드 정보 저장 완료":@"저장하지 못했습니다. 출처는 https 주소여야 합니다. 파일과 저장 권한도 확인하세요." success:ok];
    }
    else if(library&&[action isEqual:@"file"])[self chooseBuild];
    else if(library&&[action isEqual:@"code"]&&[message.body[@"title"] isKindOfClass:NSString.class]&&[message.body[@"title"] length]<=100){
        [self importData:decodePoB(message.body[@"code"]) title:message.body[@"title"]];
    }else if(library&&[action isEqual:@"new"]){
        _pending=@{@"new":@YES};[self focusPoB:nil];
    }else if(library&&[action isEqual:@"open"]&&safeName(key)){
        NSURL *file=[_builds resolve:key];
        if(!file){[self refreshCards:@"파일이 변경되었습니다. 보관함을 새로 읽었습니다." success:NO];return;}
        _pending=@{@"title":file.URLByDeletingPathExtension.lastPathComponent.precomposedStringWithCanonicalMapping,@"path":file.path.precomposedStringWithCanonicalMapping};
        [self focusPoB:nil];
    }
#ifdef POB_GUIDE_TEST
    else if([action isEqual:@"character"])[self character:nil];
    else if([action isEqual:@"guide"])[self show:nil];
    else if([action isEqual:@"editor"])[self focusPoB:nil];
    else if([action isEqual:@"shot"]){
        NSURL *dest=[self.home URLByAppendingPathComponent:character?[NSString stringWithFormat:@"character-%@.png",safeName(message.body[@"text"])?message.body[@"text"]:@"test"]:library?@"cards.png":@"guide.png"];
        [_web takeSnapshotWithConfiguration:nil completionHandler:^(NSImage *img,NSError *error){
            NSBitmapImageRep *rep=[NSBitmapImageRep imageRepWithData:img.TIFFRepresentation];
            [[rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToURL:dest atomically:YES];
        }];
    }
    else if([action isEqual:@"test"])fprintf(stderr,"WK TEST %s\n",[message.body[@"text"] UTF8String]);
#endif
}
- (void)library:(id)sender{[self display:3];}
- (void)show:(id)sender{
    if(_openingDB){_pending=nil;_wantsGuide=YES;_bar.version.stringValue=@"정보 DB 확인 중…";return;}
    if(!_db){
        NSAlert *alert=[NSAlert new];
        alert.messageText=@"가이드 정보 DB 설치";
        alert.informativeText=@"공통 가이드를 보려면 PoE2-Guide.sqlite 파일을 선택하거나 GitHub에서 내려받으세요.";
        [alert addButtonWithTitle:@"파일 선택"];[alert addButtonWithTitle:@"GitHub에서 받기"];[alert addButtonWithTitle:@"나중에"];
        NSModalResponse result=[alert runModal];
        if(result==NSAlertFirstButtonReturn)[self choose:nil];
        if(result==NSAlertSecondButtonReturn)[self update:nil];
        return;
    }
    [self display:0];
}
- (WKWebView *)prepare:(NSInteger)index{
    BOOL library=index==3,character=index==2;
    WKWebView *existing=character?_characterView:library?_libraryView:_guideView;
    if(existing)return existing;
    WKWebViewConfiguration *cfg=[WKWebViewConfiguration new];
    cfg.websiteDataStore=_store;
    [cfg setURLSchemeHandler:self forURLScheme:@"poe2guide"];
    [cfg.userContentController addScriptMessageHandler:self name:@"guide"];
#ifdef POB_GUIDE_TEST
    NSString *script=[NSString stringWithContentsOfFile:@(getenv("GUIDE_TEST_JS")) encoding:NSUTF8StringEncoding error:nil];
    [cfg.userContentController addUserScript:[[WKUserScript alloc] initWithSource:script injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:YES]];
#endif
    NSView *canvas=_pob.contentView;
    WKWebView *view=[[GuideView alloc] initWithFrame:canvas.bounds configuration:cfg];
    view.hidden=YES;
    if(@available(macOS 12.0,*))view.underPageBackgroundColor=ink(0x10141a);
    view.autoresizingMask=NSViewWidthSizable|NSViewHeightSizable;
    view.navigationDelegate=self;
    view.allowsBackForwardNavigationGestures=YES;
    [canvas addSubview:view positioned:NSWindowAbove relativeTo:nil];
    if(character)_characterView=view;else if(library)_libraryView=view;else _guideView=view;
    NSURL *url=[NSURL URLWithString:character?@"poe2guide://local/character.html":library?@"poe2guide://local/library.html":@"poe2guide://local/?version=1.0&act=1"];
    [view loadRequest:[NSURLRequest requestWithURL:url]];
    return view;
}
- (void)display:(NSInteger)index{
    BOOL library=index==3,character=index==2;
    _wantsGuide=NO;
    if(!_editorReady)_pending=nil;
    if(_web&&!_web.hidden&&_web==(character?_characterView:library?_libraryView:_guideView)){
        if(library)[self refreshCards:nil success:YES];
        return;
    }
    _characterCommand=nil;
    _web.hidden=YES;
    BOOL fresh=library?!_libraryView:character?!_characterView:!_guideView;
    _web=[self prepare:index];
    _web.hidden=NO;
    if(library&&!fresh)[self refreshCards:nil success:YES];
    if(character&&!fresh)_characterCommand=[@"{\"action\":\"status\"}" dataUsingEncoding:NSUTF8StringEncoding];
    [_bar select:index];
    [self updateVersion];
    [_pob makeFirstResponder:_web];
#ifdef POB_GUIDE_TEST
    [_web evaluateJavaScript:@"window.qaActive=true" completionHandler:nil];
    fprintf(stderr,"WK TEST shared=%d window=%s size=%.0f x %.0f bar=%.0f x %.0f\n",_web.window==_pob,NSStringFromClass(_pob.contentView.class).UTF8String,_web.frame.size.width,_web.frame.size.height,_bar.frame.size.width,_bar.frame.size.height);
#endif
}
- (void)install:(NSURL *)url{
    GuideDB *next=[GuideDB install:url current:_db directory:_home];
    if(!next){confirm(@"정보 DB를 적용하지 못했습니다",@"파일 무결성과 패치 대상 버전을 확인하세요. 현재 DB는 그대로 유지됩니다.");return;}
    _db=next;
    [_guideView reload];[self show:nil];
}
- (void)manifest:(NSData *)bytes directory:(NSURL *)directory{
    NSDictionary *manifest=json(bytes),*choice=ChooseRelease(manifest,_db);
    if(!choice){confirm(@"업데이트 목록을 확인하지 못했습니다",@"GitHub 공개 릴리스 또는 로컬 updates.json 파일을 확인하세요.");return;}
    NSString *text=[NSString stringWithFormat:@"앱  %@  →  %@\n정보 DB  %@  →  %@",AppVersion,manifest[@"appVersion"],_db.meta[@"version"]?:@"미설치",manifest[@"database"][@"version"]];
    NSDictionary *file=choice[@"file"];
    if([choice[@"app"] boolValue]&&confirm(@"새 앱 버전이 있습니다",text,@"릴리스 보기"))
        [NSWorkspace.sharedWorkspace openURL:[NSURL URLWithString:@"https://github.com/sysroad/poe2building/releases/latest"]];
    if(!file){if(![choice[@"app"] boolValue])confirm(@"최신 버전입니다",text);return;}
    NSString *name=file[@"file"];
    text=[text stringByAppendingFormat:@"\n%@  ·  %@",[name hasSuffix:@".poe2patch"]?@"변경분 패치":@"전체 DB",[NSByteCountFormatter stringFromByteCount:[file[@"size"] longLongValue] countStyle:NSByteCountFormatterCountStyleFile]];
    if(!confirm(@"정보 DB 업데이트",text,@"다운로드 및 적용"))return;
    _busy=YES;
    [self fetch:name nearby:directory complete:^(NSData *data){
        self.busy=NO;
        NSURL *temp=[self.home URLByAppendingPathComponent:[NSUUID.UUID.UUIDString stringByAppendingPathExtension:name.pathExtension]];
        if(!data||![file[@"size"] isEqual:@(data.length)]||![SHA256(data) isEqual:file[@"sha256"]]||![data writeToURL:temp atomically:YES]){
            confirm(@"업데이트 실패",@"다운로드한 파일을 확인할 수 없습니다.");return;
        }
        [self install:temp];[NSFileManager.defaultManager removeItemAtURL:temp error:nil];
    }];
}
- (void)choose:(id)sender{
    if(_busy)return;
    NSOpenPanel *panel=NSOpenPanel.openPanel;
    panel.message=@"정보 DB(.sqlite), 변경분(.poe2patch) 또는 업데이트 목록(updates.json)을 선택하세요.";
    panel.canChooseDirectories=NO;panel.allowsMultipleSelection=NO;
    if([panel runModal]!=NSModalResponseOK)return;
    NSURL *url=panel.URL;
    if([url.pathExtension isEqual:@"json"])[self manifest:[NSData dataWithContentsOfURL:url] directory:url.URLByDeletingLastPathComponent];
    else [self install:url];
}
- (void)update:(id)sender{
    if(_busy)return;
    _busy=YES;
    [self fetch:@"updates.json" nearby:nil complete:^(NSData *bytes){self.busy=NO;[self manifest:bytes directory:nil];}];
}
- (void)about:(id)sender{
    NSAlert *notice=[NSAlert new];
    notice.messageText=[NSString stringWithFormat:@"PoE 2 Builds %@",AppVersion];
    notice.informativeText=@"공개 오픈 소스인 Path of Building Community Fork for PoE 2 v0.28.0과 PathOfBuilding-i18n pob-v0.2.2를 수정해 재배포하는 비공식 버전입니다.\n\n한국어 편집기와 캐릭터 가져오기를 개선하고 보관함과 오프라인 가이드를 통합했습니다.\n\nPoB © David Gowor (Openarl) 및 기여자\ni18n © Steven Schmid, Mibesr · MIT 라이선스\nPath of Exile © Grinding Gear Games";
    [notice addButtonWithTitle:@"확인"];
    [notice addButtonWithTitle:@"소스 보기"];
    [notice addButtonWithTitle:@"라이선스 보기"];
    NSModalResponse choice=[notice runModal];
    if(choice==NSAlertSecondButtonReturn)
        [NSWorkspace.sharedWorkspace openURL:[NSURL URLWithString:@"https://github.com/sysroad/poe2building"]];
    if(choice==NSAlertThirdButtonReturn)
        [NSWorkspace.sharedWorkspace openURL:[NSBundle.mainBundle.resourceURL URLByAppendingPathComponent:@"notices"]];
}
- (void)start{
    _pob=NSApp.keyWindow?:NSApp.mainWindow?:NSApp.windows.firstObject;
    for(NSWindow *candidate in NSApp.windows)
        if([NSStringFromClass(candidate.contentView.class) containsString:@"GLFW"]){_pob=candidate;break;}
    _pob.appearance=[NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
    _pob.titlebarAppearsTransparent=YES;_pob.titleVisibility=NSWindowTitleHidden;
    _pob.backgroundColor=ink(0x10141a);
    _pob.contentMinSize=NSMakeSize(1070,600);
    if(_pob.contentView.bounds.size.width<1000){
        NSSize size=_pob.screen.visibleFrame.size;
        [_pob setContentSize:NSMakeSize(MIN(1380,size.width-48),MIN(900,size.height-112))];[_pob center];
    }
    NSTitlebarAccessoryViewController *accessory=[NSTitlebarAccessoryViewController new];
    accessory.layoutAttribute=NSLayoutAttributeBottom;
    _bar=[[GuideBar alloc] initWithWidth:_pob.contentView.bounds.size.width target:self];
    accessory.view=_bar;
    [_pob addTitlebarAccessoryViewController:accessory];
    [_bar select:1];
    _home=[NSURL fileURLWithPath:@(getenv("POB_MAC_USER_DIR")) isDirectory:YES];
    _resources=[[NSURL fileURLWithPath:@(getenv("SG_BASE_PATH")) isDirectory:YES] URLByAppendingPathComponent:@"Guide"];
    _store=WKWebsiteDataStore.nonPersistentDataStore;
    _libraryQueue=dispatch_queue_create("local.poe2builds.library",DISPATCH_QUEUE_SERIAL);
    BuildLibrary *library=_builds;
    dispatch_async(_libraryQueue,^{
        [library migrateMetadataFrom:self.home];
    });
    _side=NSBundle.mainBundle.bundleURL.URLByDeletingLastPathComponent;
    _openingDB=YES;
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED,0),^{
        GuideDB *db=[GuideDB open:[self.home URLByAppendingPathComponent:DBName] verify:YES];
        if(!db)db=[GuideDB open:[self.side URLByAppendingPathComponent:DBName] verify:YES];
        dispatch_async(dispatch_get_main_queue(),^{
            self.openingDB=NO;
            if(!self.db)self.db=db;
            [self updateVersion];
            if(self.wantsGuide)[self show:nil];
            else if(self.db)[self prepare:0];
        });
    });
    [self updateVersion];
    NSMenu *appMenu=NSApp.mainMenu.itemArray.firstObject.submenu;
    NSMenuItem *about=[appMenu itemWithTitle:@"PoE 2 Builds 정보"];
    if(!about)about=[appMenu insertItemWithTitle:@"PoE 2 Builds 정보" action:@selector(about:) keyEquivalent:@"" atIndex:0];
    about.target=self;
    NSMenu *menu=[[NSMenu alloc] initWithTitle:@"가이드"];
    NSMenuItem *parent=[[NSMenuItem alloc] initWithTitle:menu.title action:nil keyEquivalent:@""];
    parent.submenu=menu;[NSApp.mainMenu addItem:parent];
    for(NSArray *row in @[@[@"가이드 열기",@"show:",@"g"],@[@"PoB 열기",@"editor:",@"p"],@[@"보관함 열기",@"library:",@"b"],@[@"정보 DB 또는 패치 열기…",@"choose:",@""],@[@"업데이트 확인…",@"update:",@""]]){
        NSMenuItem *item=[menu addItemWithTitle:row[0] action:NSSelectorFromString(row[1]) keyEquivalent:row[2]];
        item.target=self;
    }
    [self library:nil];
    dispatch_async(dispatch_get_main_queue(),^{ [self prepare:2]; });
}
- (void)updateVersion{
    _bar.version.stringValue=[NSString stringWithFormat:@"앱 %@   ·   DB %@",AppVersion,_db.meta[@"version"]?:@"미설치"];
}
@end

static Desktop *desktop;
static int start(lua_State *L){
    BOOL create=!desktop;
    if(create){desktop=[Desktop new];desktop.builds=[BuildLibrary new];}
    if(!create)desktop.builds=[BuildLibrary new];
    desktop.builds.root=[NSURL fileURLWithPath:@(luaL_checkstring(L,1)) isDirectory:YES].URLByStandardizingPath;
    desktop.scan++;
    if(create)[desktop start];
    else if(desktop.web==desktop.libraryView && !desktop.web.hidden)[desktop refreshCards:nil success:YES];
    return 0;
}
static int ready(lua_State *L){
    desktop.editorReady=YES;
    if(desktop.pending)[desktop focusPoB:nil];
    [desktop updateVersion];
    return 0;
}
static int library(lua_State *L){[desktop library:nil];return 0;}
static int show(lua_State *L){[desktop show:nil];return 0;}
static int visible(lua_State *L){
    lua_pushboolean(L,desktop.web && !desktop.web.hidden);
    return 1;
}
static int update(lua_State *L){[desktop update:nil];return 0;}
static int cardTitle(lua_State *L){
    if(!lua_isstring(L,1))return 0;
    NSURL *file=[NSURL fileURLWithPath:@(lua_tostring(L,1))];
    if(![desktop.builds inside:file])return 0;
    NSString *title=readCard(file)[@"title"];
    if(!title.length)return 0;
    lua_pushstring(L,title.UTF8String);return 1;
}
static int editor(lua_State *L){[desktop focusPoB:nil];return 0;}
static int mode(lua_State *L){
#ifdef POB_GUIDE_TEST
    if(lua_toboolean(L,2)){
        fprintf(stderr,"WK TEST loaded local build level=%d\n",(int)lua_tointeger(L,3));
    }
#endif
    if(desktop.web==nil||desktop.web.hidden)[desktop.bar select:lua_toboolean(L,1)?2:1];
    return 0;
}
static int characterPoll(lua_State *L){
    NSData *cmd=desktop.characterCommand;
    if(!cmd || desktop.web!=desktop.characterView || desktop.web.hidden)return 0;
    desktop.characterCommand=nil;
    lua_pushlstring(L,(const char *)cmd.bytes,cmd.length);return 1;
}
static int renderCharacter(lua_State *L){
    size_t n=0;const char *bytes=luaL_checklstring(L,1,&n);
    id state=json([NSData dataWithBytes:bytes length:n]);
    if([state isKindOfClass:NSDictionary.class])
        [desktop.characterView callAsyncJavaScript:@"window.renderCharacter?.(state)" arguments:@{@"state":state}
            inFrame:nil inContentWorld:WKContentWorld.pageWorld completionHandler:nil];
    return 0;
}
static int saveCharacter(lua_State *L){
    size_t n=0;const char *bytes=luaL_checklstring(L,1,&n);
    NSString *title=[desktop.builds importData:[NSData dataWithBytes:bytes length:n] title:@(luaL_checkstring(L,2))];
    if(!title)return 0;
    lua_pushstring(L,title.UTF8String);return 1;
}
static int poll(lua_State *L){
    NSDictionary *item=desktop.pending;if(!item)return 0;
    desktop.pending=nil;
    if(item[@"editor"]){lua_pushstring(L,"editor");return 1;}
    if(item[@"character"]){lua_pushstring(L,"character");return 1;}
    if(item[@"new"]){lua_pushstring(L,"new");return 1;}
    lua_pushstring(L,"build");
    lua_pushstring(L,[item[@"title"] UTF8String]);
    lua_pushstring(L,[item[@"path"] UTF8String]);
    return 3;
}
extern "C" int luaopen_poeguide(lua_State *L){
    const luaL_Reg methods[]={{"ready",ready},{"characterPoll",characterPoll},{"renderCharacter",renderCharacter},{"saveCharacter",saveCharacter},{"start",start},{"show",show},{"cardTitle",cardTitle},{"update",update},{"library",library},{"editor",editor},{"visible",visible},{"mode",mode},{"poll",poll},{nullptr,nullptr}};
    luaL_register(L,"poeguide",methods);return 1;
}
