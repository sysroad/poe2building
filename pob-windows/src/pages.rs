use crate::{Event, Tab, guide::Guide, library::external, post};
use anyhow::{Context, Result};
use std::{
    cell::RefCell,
    path::{Path, PathBuf},
    rc::Rc,
    sync::mpsc,
};
use webview2_com::{Microsoft::Web::WebView2::Win32::*, *};
use windows::{
    Win32::{Foundation::*, UI::Shell::SHCreateMemStream},
    core::{BOOL, HSTRING, Interface, PWSTR, w},
};

const ORIGIN: &str = "https://poe2.invalid";
const POLICY: &str = "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; frame-src https://www.youtube-nocookie.com; base-uri 'none'; form-action 'none'";
const BRIDGE: &str = r#"
if(window===window.top && location.origin==='https://poe2.invalid'){
    window.webkit={messageHandlers:{guide:{postMessage:o=>window.chrome.webview.postMessage(o)}}};
    window.chrome.webview.addEventListener('message',e=>{
        const m=e.data;
        if(m.cards)window.renderCards?.(m.cards,m.message,m.success);
        if(m.state)window.renderCharacter?.(m.state);
    });
}"#;

fn local(url: &str) -> Option<&str> {
    url.strip_prefix(ORIGIN)?
        .split(['?', '#'])
        .next()
        .filter(|p| p.starts_with('/'))
}
fn resource(root: &Path, db: &Guide, path: &str) -> Option<Vec<u8>> {
    if path == "/" {
        return Some(
            std::fs::read_to_string(root.join("index.html"))
                .ok()?
                .replace("__GUIDE_VERSION__", &db.version)
                .into_bytes(),
        );
    }
    if path.starts_with("/api/") || path.starts_with("/assets/") {
        return db.read(path).ok();
    }
    let file = path.strip_prefix('/')?;
    let safe = |name: &str| {
        !name.starts_with('.')
            && name
                .bytes()
                .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || b"-.".contains(&c))
    };
    if matches!(file, "library.html" | "character.html")
        || (safe(file) && (file.ends_with(".css") || file.ends_with(".js")))
        || file
            .strip_prefix("portraits/")
            .is_some_and(|p| safe(p) && p.ends_with(".webp"))
    {
        return std::fs::read(root.join(file)).ok();
    }
    None
}
fn mime(path: &str) -> &'static str {
    match path.rsplit('.').next().unwrap_or("") {
        "/" | "html" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" => "text/javascript; charset=utf-8",
        "svg" => "image/svg+xml",
        "webp" => "image/webp",
        "woff2" => "font/woff2",
        "jpeg" | "jpg" => "image/jpeg",
        "png" => "image/png",
        "txt" => "text/plain; charset=utf-8",
        _ => "application/json",
    }
}
pub fn environment(home: &Path) -> Result<ICoreWebView2Environment> {
    let folder = HSTRING::from(home.join("WebView").as_os_str());
    let (tx, rx) = mpsc::channel();
    CreateCoreWebView2EnvironmentCompletedHandler::wait_for_async_operation(
        Box::new(move |handler| unsafe {
            CreateCoreWebView2EnvironmentWithOptions(None, &folder, None, &handler)
                .map_err(Into::into)
        }),
        Box::new(move |status, env| {
            status?;
            let _ = tx.send(env);
            Ok(())
        }),
    )?;
    rx.recv()?
        .context("Microsoft Edge WebView2 Runtime이 필요합니다.")
}

pub struct Page {
    controller: ICoreWebView2Controller,
    view: ICoreWebView2,
}
impl Page {
    pub fn create(
        hwnd: HWND,
        env: &ICoreWebView2Environment,
        root: PathBuf,
        db: Rc<RefCell<Guide>>,
        tab: Tab,
    ) -> Result<Self> {
        let path = match tab {
            Tab::Library => "/library.html",
            Tab::Character => "/character.html",
            Tab::Guide => "/",
            _ => unreachable!(),
        };
        let (tx, rx) = mpsc::channel();
        let parent = env.clone();
        CreateCoreWebView2ControllerCompletedHandler::wait_for_async_operation(
            Box::new(move |handler| unsafe {
                parent
                    .CreateCoreWebView2Controller(hwnd, &handler)
                    .map_err(Into::into)
            }),
            Box::new(move |status, controller| {
                status?;
                let _ = tx.send(controller);
                Ok(())
            }),
        )?;
        let controller = rx.recv()?.context("WebView2 컨트롤러 초기화 실패")?;
        unsafe {
            controller.SetIsVisible(false)?;
            controller
                .cast::<ICoreWebView2Controller2>()?
                .SetDefaultBackgroundColor(COREWEBVIEW2_COLOR {
                    A: 255,
                    R: 16,
                    G: 20,
                    B: 26,
                })?;
            let view = controller.CoreWebView2()?;
            let settings = view.Settings()?;
            settings.SetAreDevToolsEnabled(false)?;
            settings.SetAreHostObjectsAllowed(false)?;
            settings.SetAreDefaultContextMenusEnabled(false)?;
            settings.SetIsWebMessageEnabled(tab != Tab::Guide)?;
            let mut token = 0;
            view.add_NavigationStarting(
                &NavigationStartingEventHandler::create(Box::new(move |_, args| {
                    if let Some(a) = args {
                        let mut raw = PWSTR::null();
                        a.Uri(&mut raw)?;
                        let uri = take_pwstr(raw);
                        if local(&uri) != Some(path) {
                            a.SetCancel(true)?;
                            let mut user = BOOL::default();
                            a.IsUserInitiated(&mut user)?;
                            if user.as_bool() && external(&uri) {
                                post(Event::External(uri));
                            }
                        }
                    }
                    Ok(())
                })),
                &mut token,
            )?;
            view.add_NewWindowRequested(
                &NewWindowRequestedEventHandler::create(Box::new(|_, args| {
                    if let Some(a) = args {
                        a.SetHandled(true)?;
                        let mut user = BOOL::default();
                        a.IsUserInitiated(&mut user)?;
                        let mut raw = PWSTR::null();
                        a.Uri(&mut raw)?;
                        let uri = take_pwstr(raw);
                        if user.as_bool() && external(&uri) {
                            post(Event::External(uri));
                        }
                    }
                    Ok(())
                })),
                &mut token,
            )?;
            view.add_PermissionRequested(
                &PermissionRequestedEventHandler::create(Box::new(|_, args| {
                    if let Some(a) = args {
                        a.SetState(COREWEBVIEW2_PERMISSION_STATE_DENY)?;
                    }
                    Ok(())
                })),
                &mut token,
            )?;
            view.cast::<ICoreWebView2_4>()?.add_DownloadStarting(
                &DownloadStartingEventHandler::create(Box::new(|_, args| {
                    if let Some(a) = args {
                        a.SetCancel(true)?;
                    }
                    Ok(())
                })),
                &mut token,
            )?;
            view.AddWebResourceRequestedFilter(
                w!("https://poe2.invalid/*"),
                COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
            )?;
            let environment = env.clone();
            view.add_WebResourceRequested(&WebResourceRequestedEventHandler::create(Box::new(move|_,args|{
                if let Some(a)=args{
                    let req=a.Request()?;
                    let mut raw=PWSTR::null();req.Uri(&mut raw)?;let uri=take_pwstr(raw);
                    req.Method(&mut raw)?;let method=take_pwstr(raw);
                    let target=local(&uri).unwrap_or("");
                    let data=if method=="GET"{resource(&root,&db.borrow(),target)}else{None};
                    let (code,reason)=if data.is_some(){(200,w!("OK"))}else{(404,w!("Not Found"))};
                    let headers=HSTRING::from(format!("Content-Type: {}\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nContent-Security-Policy: {POLICY}",mime(target)));
                    let stream=SHCreateMemStream(data.as_deref());
                    let response=environment.CreateWebResourceResponse(stream.as_ref(),code,reason,&headers)?;
                    a.SetResponse(&response)?;
                }
                Ok(())
            })),&mut token)?;
            if tab != Tab::Guide {
                let core = view.clone();
                AddScriptToExecuteOnDocumentCreatedCompletedHandler::wait_for_async_operation(
                    Box::new(move |handler| {
                        core.AddScriptToExecuteOnDocumentCreated(&HSTRING::from(BRIDGE), &handler)
                            .map_err(Into::into)
                    }),
                    Box::new(|status, _| status),
                )?;
                view.add_WebMessageReceived(
                    &WebMessageReceivedEventHandler::create(Box::new(move |_, args| {
                        if let Some(a) = args {
                            let mut raw = PWSTR::null();
                            a.Source(&mut raw)?;
                            if local(&take_pwstr(raw)) == Some(path) {
                                a.WebMessageAsJson(&mut raw)?;
                                let data = take_pwstr(raw);
                                if data.len() <= 2_100_000 {
                                    post(Event::Message(tab, data));
                                }
                            }
                        }
                        Ok(())
                    })),
                    &mut token,
                )?;
            }
            let query = if tab == Tab::Guide {
                "?version=1.0&act=1"
            } else {
                ""
            };
            view.Navigate(&HSTRING::from(format!("{ORIGIN}{path}{query}")))?;
            Ok(Self { controller, view })
        }
    }
    pub fn resize(&self, rect: RECT) -> Result<()> {
        unsafe {
            self.controller.SetBounds(rect)?;
            self.controller.NotifyParentWindowPositionChanged()?;
        }
        Ok(())
    }
    pub fn moved(&self) -> Result<()> {
        unsafe {
            self.controller.NotifyParentWindowPositionChanged()?;
        }
        Ok(())
    }
    pub fn show(&self, visible: bool, focus: bool) -> Result<()> {
        unsafe {
            self.controller.SetIsVisible(visible)?;
            if visible && focus {
                let _ = self
                    .controller
                    .MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
            }
        }
        Ok(())
    }
    pub fn send(&self, data: &str) -> Result<()> {
        unsafe {
            self.view.PostWebMessageAsJson(&HSTRING::from(data))?;
        }
        Ok(())
    }
    pub fn reload(&self) -> Result<()> {
        unsafe {
            self.view.Reload()?;
        }
        Ok(())
    }
    pub fn evaluate(&self, js: &'static str) -> Result<String> {
        let core = self.view.clone();
        let (tx, rx) = mpsc::channel();
        ExecuteScriptCompletedHandler::wait_for_async_operation(
            Box::new(move |handler| unsafe {
                core.ExecuteScript(&HSTRING::from(js), &handler)
                    .map_err(Into::into)
            }),
            Box::new(move |status, answer| {
                status?;
                let _ = tx.send(answer);
                Ok(())
            }),
        )?;
        Ok(rx.recv()?)
    }
}
impl Drop for Page {
    fn drop(&mut self) {
        unsafe {
            let _ = self.controller.Close();
        }
    }
}
