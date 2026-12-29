#import <Cocoa/Cocoa.h>
#import <QuartzCore/QuartzCore.h>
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
@property BOOL busy,editorReady,openingDB,reportUpdate;
@property NSUInteger scan;
@property NSArray *lastCards;
@property NSMutableArray<NSString *> *removed;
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
            if(!_db){
                NSString *status=_openingDB||_busy?@"가이드 자료를 준비하고 있습니다.":@"가이드 자료를 받지 못했습니다. 인터넷 연결을 확인한 뒤 가이드를 다시 눌러 주세요.";
                NSString *page=[NSString stringWithFormat:@"<!doctype html><meta charset=utf-8><style>body{background:#10141a;color:#e3bf7c;display:grid;place-items:center;min-height:90vh;font:17px system-ui}</style><p>%@</p>",status];
                data=[page dataUsingEncoding:NSUTF8StringEncoding];
            }else{
                NSString *html=[NSString stringWithContentsOfURL:[_resources URLByAppendingPathComponent:@"index.html"] encoding:NSUTF8StringEncoding error:nil];
                data=[[html stringByReplacingOccurrencesOfString:@"__GUIDE_VERSION__" withString:_db.meta[@"version"]?:@""] dataUsingEncoding:NSUTF8StringEncoding];
            }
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
// ANGLE sizes its Metal drawable from the host layer, including when
// AppKit moves a maximized window between displays under a web view.
- (void)syncDisplay:(NSNotification *)event {
    NSView *view=_pob.contentView;
    CGFloat scale=_pob.backingScaleFactor;
    if(view.layer && scale>0 && view.layer.contentsScale!=scale)view.layer.contentsScale=scale;
}
- (void)focusPoB:(id)sender {
    if(!_editorReady){
        _bar.version.stringValue=@"PoB 편집기 준비 중…";
        return;
    }
    [self syncDisplay:nil];
    _web.hidden=YES;
    [_bar select:1];
    [_pob makeFirstResponder:_pob.contentView];
}
- (void)editor:(id)sender {
    _pending=@{@"editor":@YES};[self focusPoB:nil];
}
- (void)character:(id)sender {
    [self display:2];
}
- (BOOL)recycle:(NSURL *)folder{
#ifdef POB_GUIDE_TEST
    NSURL *bin=[self.home URLByAppendingPathComponent:@"QA Trash" isDirectory:YES];
    NSFileManager *fm=NSFileManager.defaultManager;
    return [fm createDirectoryAtURL:bin withIntermediateDirectories:YES attributes:nil error:nil]&&
           [fm moveItemAtURL:folder toURL:[bin URLByAppendingPathComponent:folder.lastPathComponent] error:nil];
#else
    return [NSFileManager.defaultManager trashItemAtURL:folder resultingItemURL:nil error:nil];
#endif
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
- (void)fetch:(NSString *)file complete:(void (^)(NSData *))done{
    if(!safeName(file)){done(nil);return;}
#ifdef POB_GUIDE_TEST
    // The test bundle exercises first-time installation from an isolated release.
    NSURL *source=[[self.side URLByDeletingLastPathComponent] URLByAppendingPathComponent:@"dist"];
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY,0),^{
        NSData *data=[NSData dataWithContentsOfURL:[source URLByAppendingPathComponent:file]];
        dispatch_async(dispatch_get_main_queue(),^{done(data);});
    });
    return;
#endif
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
    else if(library&&[action isEqual:@"trash"]&&safeName(key)&&[message.body[@"modified"] isKindOfClass:NSNumber.class]){
        NSURL *file=[_builds trash:key modified:message.body[@"modified"] recycle:^BOOL(NSURL *folder){
            return [self recycle:folder];
        }];
        if(file){
            if(!_removed)_removed=[NSMutableArray array];
            [_removed addObject:file.path.precomposedStringWithCanonicalMapping];
        }
        [self refreshCards:file?@"빌드를 휴지통으로 옮겼습니다.":@"휴지통으로 옮기지 못했습니다. 파일 변경 여부와 폴더 권한을 확인하세요." success:file!=nil];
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
    if(!_db && !_openingDB && !_busy)[self checkUpdates];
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
- (void)finishUpdate:(NSDictionary *)manifest next:(GuideDB *)next{
    BOOL report=_reportUpdate;
    _reportUpdate=NO;
    _busy=NO;
    if(next)_db=next;
    [self updateVersion];
    if(!_db||next)[_guideView reload];
    if(next&&!_guideView)[self prepare:0];
    if(!report)return;
    if(!manifest){
        confirm(@"업데이트를 완료하지 못했습니다",_db?@"기존 가이드를 유지합니다. 잠시 후 다시 시도해 주세요.":@"인터넷 연결과 GitHub 릴리스를 확인한 뒤 다시 시도해 주세요.");
        return;
    }
    if([manifest[@"appVersion"] compare:AppVersion options:NSNumericSearch]==NSOrderedDescending){
        if(confirm(@"새 앱 버전이 있습니다",manifest[@"appVersion"],@"릴리스 보기"))
            [NSWorkspace.sharedWorkspace openURL:[NSURL URLWithString:@"https://github.com/sysroad/poe2building/releases/latest"]];
    }else confirm(next?@"가이드가 업데이트되었습니다":@"최신 버전입니다",_bar.version.stringValue);
}
- (void)checkUpdates{
    if(_busy||_openingDB)return;
    _busy=YES;
    [self updateVersion];
    if(!_db)[_guideView reload];
    [self fetch:@"updates.json" complete:^(NSData *bytes){
        NSDictionary *manifest=bytes.length<=1024*1024?json(bytes):nil;
        GuideDB *prior=self.db;
        NSDictionary *choice=ChooseRelease(manifest,prior);
        NSDictionary *file=choice[@"file"];
        if(!file){[self finishUpdate:choice?manifest:nil next:nil];return;}
        NSString *name=file[@"file"];
        [self fetch:name complete:^(NSData *data){
            dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY,0),^{
                NSURL *temp=[self.home URLByAppendingPathComponent:[NSUUID.UUID.UUIDString stringByAppendingPathExtension:name.pathExtension]];
                GuideDB *next=nil;
                if(data&&[file[@"size"] isEqual:@(data.length)]&&[SHA256(data) isEqual:file[@"sha256"]]&&[data writeToURL:temp atomically:YES]){
                    next=[GuideDB install:temp current:prior directory:self.home expected:manifest[@"database"]];
                    [NSFileManager.defaultManager removeItemAtURL:temp error:nil];
                }
                dispatch_async(dispatch_get_main_queue(),^{[self finishUpdate:next?manifest:nil next:next];});
            });
        }];
    }];
}
- (void)update:(id)sender{
    _reportUpdate=YES;
    [self checkUpdates];
    [self updateVersion];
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
    for(NSString *event in @[NSWindowDidChangeBackingPropertiesNotification,NSWindowDidChangeScreenNotification,NSWindowDidResizeNotification])
        [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(syncDisplay:) name:event object:_pob];
    [self syncDisplay:nil];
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
            if(db){
                if(self.guideView)[self.guideView reload];
                else [self prepare:0];
            }
            [self checkUpdates];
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
    for(NSArray *row in @[@[@"가이드 열기",@"show:",@"g"],@[@"PoB 열기",@"editor:",@"p"],@[@"보관함 열기",@"library:",@"b"],@[@"업데이트 확인…",@"update:",@""]]){
        NSMenuItem *item=[menu addItemWithTitle:row[0] action:NSSelectorFromString(row[1]) keyEquivalent:row[2]];
        item.target=self;
    }
    [self library:nil];
    dispatch_async(dispatch_get_main_queue(),^{ [self prepare:2]; });
}
- (void)updateVersion{
    NSString *state=_openingDB||(_busy&&!_db)?@"가이드 준비 중…":_busy&&_reportUpdate?@"업데이트 확인 중…":nil;
    _bar.version.stringValue=state?:[NSString stringWithFormat:@"앱 %@   ·   가이드 %@",AppVersion,_db.meta[@"version"]?:@"오프라인"];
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
    static int tick=0;
    static NSScreen *startScreen;
    ++tick;
    NSWindow *window=desktop.pob;
    if(tick==1)startScreen=window.screen;
    if(tick==15||tick==54){
        NSScreen *dest=startScreen;
        if(tick==15)for(NSScreen *candidate in NSScreen.screens){
            if(candidate.backingScaleFactor!=startScreen.backingScaleFactor){dest=candidate;break;}
        }
        NSRect rect=NSInsetRect(dest.visibleFrame,20,30);
        [window setFrame:rect display:YES animate:NO];
    }
    if(tick==9||tick==36||tick==75){
        NSView *view=window.contentView;
        NSSize pixels=[view convertSizeToBacking:view.bounds.size];
        lua_getglobal(L,"GetScreenSize");lua_call(L,0,2);
        int w=lua_tointeger(L,-2),h=lua_tointeger(L,-1);lua_pop(L,2);
        lua_getglobal(L,"GetScreenScale");lua_call(L,0,1);
        double dpi=lua_tonumber(L,-1);lua_pop(L,1);
        fprintf(stderr,"WK TEST render %d screens=%lu points=%.0fx%.0f scale=%.2f pixels=%.0fx%.0f engine=%dx%d dpi=%.3f layer=%.1f\n",tick,(unsigned long)NSScreen.screens.count,view.bounds.size.width,view.bounds.size.height,window.backingScaleFactor,pixels.width,pixels.height,w,h,dpi,view.layer.contentsScale);
        if(w!=pixels.width||h!=pixels.height||fabs(dpi-window.backingScaleFactor)>0.001)
            fprintf(stderr,"WK TEST ERROR invalid display dimensions\n");
        for(CALayer *layer in view.layer.sublayers){
            if([layer isKindOfClass:CAMetalLayer.class]){
                CGSize size=((CAMetalLayer *)layer).drawableSize;
                if(!CGSizeEqualToSize(size,pixels))fprintf(stderr,"WK TEST ERROR invalid Metal drawable\n");
                fprintf(stderr,"WK TEST metal %.0fx%.0f scale=%.2f frame=%.0fx%.0f\n",size.width,size.height,layer.contentsScale,layer.frame.size.width,layer.frame.size.height);
            }
        }
    }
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
static int editorTrash(lua_State *L){
    NSURL *file=[NSURL fileURLWithPath:@(luaL_checkstring(L,1)) isDirectory:NO];
    if(lua_gettop(L)==1){
        NSNumber *stamp=[desktop.builds trashVersion:file];
        if(!stamp)return 0;
        lua_pushnumber(L,stamp.doubleValue);
    }else{
        NSNumber *stamp=@((long long)luaL_checknumber(L,2));
        NSURL *removed=[desktop.builds trashFile:file modified:stamp recycle:^BOOL(NSURL *folder){
            return [desktop recycle:folder];
        }];
        lua_pushboolean(L,removed!=nil);
    }
    return 1;
}
static int deleted(lua_State *L){
    if(!desktop.removed.count)return 0;
    lua_pushstring(L,desktop.removed.firstObject.UTF8String);
    [desktop.removed removeObjectAtIndex:0];
    return 1;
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
    const luaL_Reg methods[]={{"ready",ready},{"characterPoll",characterPoll},{"renderCharacter",renderCharacter},{"saveCharacter",saveCharacter},{"start",start},{"show",show},{"cardTitle",cardTitle},{"update",update},{"library",library},{"editor",editor},{"visible",visible},{"mode",mode},{"poll",poll},{"deleted",deleted},{"editorTrash",editorTrash},{nullptr,nullptr}};
    luaL_register(L,"poeguide",methods);return 1;
}
