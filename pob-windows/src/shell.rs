use crate::{
    engine::{self, Engine},
    guide::{self, Guide},
    library::{Library, Staged, configured_root},
    pages::{self, Page},
    system,
};
use anyhow::{Context, Result, ensure};
use serde_json::{Value, json};
use std::{
    cell::{Cell, RefCell},
    path::{Path, PathBuf},
    rc::Rc,
    sync::{Arc, Mutex, OnceLock, mpsc},
};
use windows::{
    Win32::{
        Foundation::*,
        Graphics::Gdi::*,
        System::{Com::*, LibraryLoader::GetModuleHandleW},
        UI::{
            Controls::*, HiDpi::GetDpiForWindow, Input::KeyboardAndMouse::SetFocus,
            WindowsAndMessaging::*,
        },
    },
    core::{HSTRING, w},
};

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Tab {
    Guide,
    Editor,
    Character,
    Library,
}
pub enum Event {
    Show(Tab),
    Update,
    Attach(isize, PathBuf),
    Exit(Result<()>),
    Character(Value),
    Message(Tab, String),
    External(String),
    Resize,
    Move,
    Check,
    Close,
    Click(usize),
    Found(Guide),
    Updated(Result<(Guide, bool, String)>),
    Cards(u64, Library, Result<Vec<Value>>, &'static str, bool),
    Recycling,
    Recycled(Staged, Result<()>),
}
static BUS: OnceLock<(isize, mpsc::Sender<Event>)> = OnceLock::new();
pub fn post(event: Event) {
    if let Some((hwnd, tx)) = BUS.get()
        && tx.send(event).is_ok()
    {
        unsafe {
            let _ = PostMessageW(Some(HWND(*hwnd as _)), WM_APP, WPARAM(0), LPARAM(0));
        }
    }
}
use std::sync::atomic::{AtomicUsize, Ordering};
use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Environment;
const VERSION: &str = env!("CARGO_PKG_VERSION");
const INK: COLORREF = COLORREF(0x1a1410);
const GOLD: COLORREF = COLORREF(0x7cbfe3);
const TABS: [Tab; 4] = [Tab::Guide, Tab::Editor, Tab::Character, Tab::Library];
const BAR: [(&str, i32); 8] = [
    ("PoE 2   BUILDS", 158),
    ("가이드", 92),
    ("PoB 편집기", 120),
    ("캐릭터 가져오기", 160),
    ("보관함", 92),
    ("업데이트", 100),
    ("정보", 70),
    ("", 0),
];
static ACTIVE: AtomicUsize = AtomicUsize::new(4);
fn scale(hwnd: HWND, n: i32) -> i32 {
    (n * unsafe { GetDpiForWindow(hwnd) }.max(96) as i32 + 48) / 96
}

fn draw_item(item: &DRAWITEMSTRUCT) {
    unsafe {
        let id = item.CtlID as usize;
        let active = id == ACTIVE.load(Ordering::Relaxed);
        let dc = item.hDC;
        let fill = CreateSolidBrush(if item.itemState.0 & ODS_SELECTED.0 != 0 {
            COLORREF(0x352b24)
        } else if active {
            COLORREF(0x23282b)
        } else {
            INK
        });
        FillRect(dc, &item.rcItem, fill);
        let _ = DeleteObject(fill.into());
        let mut rect = item.rcItem;
        if active {
            let mut bottom = rect;
            bottom.top = bottom.bottom - scale(item.hwndItem, 2);
            let line = CreateSolidBrush(GOLD);
            FillRect(dc, &bottom, line);
            let _ = DeleteObject(line.into());
        }
        let mut text = [0; 160];
        let length = GetWindowTextW(item.hwndItem, &mut text) as usize;
        let size = match id {
            0 => 17,
            7 => 12,
            _ => 14,
        };
        let font = CreateFontW(
            -scale(item.hwndItem, size),
            0,
            0,
            0,
            if active || id == 0 { 700 } else { 500 },
            0,
            0,
            0,
            DEFAULT_CHARSET,
            OUT_DEFAULT_PRECIS,
            CLIP_DEFAULT_PRECIS,
            CLEARTYPE_QUALITY,
            0,
            if id == 0 {
                w!("Georgia")
            } else {
                w!("Malgun Gothic")
            },
        );
        let old = SelectObject(dc, font.into());
        SetBkMode(dc, TRANSPARENT);
        SetTextColor(
            dc,
            if id == 0 || active {
                GOLD
            } else if id == 7 {
                COLORREF(0xada294)
            } else {
                COLORREF(0xd0c8c2)
            },
        );
        DrawTextW(
            dc,
            &mut text[..length],
            &mut rect,
            DT_SINGLELINE | DT_CENTER | DT_VCENTER | DT_NOPREFIX | DT_END_ELLIPSIS,
        );
        let _ = SelectObject(dc, old);
        let _ = DeleteObject(font.into());
    }
}

// Win32 and WebView2 both pump nested messages. Mutate Shell only in the
// outer message loop, never via a pointer borrowed by a callback.
unsafe extern "system" fn proc(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    unsafe {
        match msg {
            WM_SIZE if wp.0 == SIZE_MINIMIZED as usize => {
                verify::MINIMIZED.store(true, Ordering::Relaxed);
            }
            WM_SIZE => post(Event::Resize),
            WM_MOVE => post(Event::Move),
            WM_COMMAND if wp.0 >> 16 == BN_CLICKED as usize => post(Event::Click(wp.0 & 65535)),
            WM_CLOSE => post(Event::Close),
            WM_DPICHANGED => {
                let r = *(lp.0 as *const RECT);
                let _ = SetWindowPos(
                    hwnd,
                    None,
                    r.left,
                    r.top,
                    r.right - r.left,
                    r.bottom - r.top,
                    SWP_NOZORDER | SWP_NOACTIVATE,
                );
                post(Event::Resize);
            }
            WM_GETMINMAXINFO => {
                let m = &mut *(lp.0 as *mut MINMAXINFO);
                m.ptMinTrackSize = POINT {
                    x: scale(hwnd, 1070),
                    y: scale(hwnd, 600),
                };
            }
            WM_DRAWITEM if lp.0 != 0 => {
                draw_item(&*(lp.0 as *const DRAWITEMSTRUCT));
                return LRESULT(1);
            }
            _ => return DefWindowProcW(hwnd, msg, wp, lp),
        }
        LRESULT(0)
    }
}
struct Window {
    hwnd: HWND,
    panel: HWND,
    bar: Vec<HWND>,
    bounds: Cell<RECT>,
}
impl Window {
    fn new() -> Result<Self> {
        unsafe {
            let instance = HINSTANCE(GetModuleHandleW(None)?.0);
            let class = WNDCLASSW {
                lpfnWndProc: Some(proc),
                hInstance: instance,
                lpszClassName: w!("PoE2Builds"),
                hCursor: LoadCursorW(None, IDC_ARROW)?,
                hbrBackground: CreateSolidBrush(INK),
                ..Default::default()
            };
            ensure!(RegisterClassW(&class) != 0, "창 등록 실패");
            let hwnd = CreateWindowExW(
                WINDOW_EX_STYLE(0),
                class.lpszClassName,
                &HSTRING::from(format!("PoE 2 Builds  ·  {VERSION}")),
                WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN,
                CW_USEDEFAULT,
                CW_USEDEFAULT,
                1390,
                925,
                None,
                None,
                Some(instance),
                None,
            )?;
            let mut work = RECT::default();
            SystemParametersInfoW(
                SPI_GETWORKAREA,
                0,
                Some((&mut work as *mut RECT).cast()),
                SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0),
            )?;
            let width = scale(hwnd, 1390).min(work.right - work.left);
            let height = scale(hwnd, 925).min(work.bottom - work.top);
            MoveWindow(
                hwnd,
                (work.left + work.right - width) / 2,
                (work.top + work.bottom - height) / 2,
                width,
                height,
                false,
            )?;
            let mut bar = Vec::new();
            for (id, (name, _)) in BAR.iter().enumerate() {
                let style = WS_CHILD
                    | WS_VISIBLE
                    | WINDOW_STYLE(BS_OWNERDRAW as _)
                    | if id == 0 || id == 7 {
                        WS_DISABLED
                    } else {
                        WS_TABSTOP
                    };
                bar.push(CreateWindowExW(
                    WINDOW_EX_STYLE(0),
                    w!("BUTTON"),
                    &HSTRING::from(*name),
                    style,
                    0,
                    0,
                    0,
                    0,
                    Some(hwnd),
                    Some(HMENU(id as _)),
                    Some(instance),
                    None,
                )?);
            }
            let panel = CreateWindowExW(
                WINDOW_EX_STYLE(0),
                w!("STATIC"),
                w!(""),
                WS_CHILD | WS_CLIPCHILDREN,
                0,
                0,
                0,
                0,
                Some(hwnd),
                None,
                Some(instance),
                None,
            )?;
            Ok(Self {
                hwnd,
                panel,
                bar,
                bounds: Cell::default(),
            })
        }
    }
    fn status(&self, s: &str) -> Result<()> {
        unsafe {
            SetWindowTextW(self.bar[7], &HSTRING::from(s))?;
        }
        Ok(())
    }
    fn layout(&self, child: HWND) -> Result<RECT> {
        unsafe {
            let mut r = RECT::default();
            GetClientRect(self.hwnd, &mut r)?;
            r.top = scale(self.hwnd, 46);
            if r.bottom <= r.top {
                return Ok(r);
            }
            // Changing tabs does not resize the toolbar or the editor panel.
            if self.bounds.get() != r {
                let mut x = 0;
                for (button, (_, size)) in self.bar.iter().zip(BAR) {
                    let width = if size == 0 {
                        (r.right - x).max(0)
                    } else {
                        scale(self.hwnd, size)
                    };
                    MoveWindow(*button, x, 0, width, r.top, true)?;
                    x += width;
                }
                MoveWindow(self.panel, 0, r.top, r.right, r.bottom - r.top, true)?;
                self.bounds.set(r);
            }
            if !child.0.is_null() && IsWindow(Some(child)).as_bool() {
                let mut old = RECT::default();
                if GetClientRect(child, &mut old).is_ok()
                    && (old.right != r.right || old.bottom != r.bottom - r.top)
                {
                    let _ = SetWindowPos(
                        child,
                        None,
                        0,
                        0,
                        r.right,
                        r.bottom - r.top,
                        SWP_NOZORDER | SWP_NOACTIVATE | SWP_ASYNCWINDOWPOS,
                    );
                }
            }
            Ok(r)
        }
    }
}
struct Shell {
    win: Window,
    engine: Engine,
    tab: Tab,
    root: PathBuf,
    home: PathBuf,
    library: Arc<Mutex<Library>>,
    guide: Rc<RefCell<Guide>>,
    env: ICoreWebView2Environment,
    pages: [Option<Page>; 4],
    checking: bool,
    report: bool,
    ticket: u64,
    rows: Vec<Value>,
    cards_sent: bool,
    exit_pending: bool,
    testing: bool,
}
impl Shell {
    fn page(&self, tab: Tab) -> Option<&Page> {
        self.pages[tab as usize].as_ref()
    }
    fn resize(&self) -> Result<()> {
        if unsafe { IsIconic(self.win.hwnd) }.as_bool() {
            return Ok(());
        }
        let r = self.win.layout(if self.tab == Tab::Editor {
            self.engine.child
        } else {
            HWND::default()
        })?;
        if r.bottom > r.top
            && let Some(page) = self.page(self.tab)
        {
            page.resize(r)?;
        }
        Ok(())
    }
    fn display(&mut self, tab: Tab) -> Result<()> {
        if tab != Tab::Editor
            && self.page(tab).is_none()
            && (tab != Tab::Guide || !self.guide.borrow().version.is_empty())
        {
            self.pages[tab as usize] = Some(Page::create(
                self.win.hwnd,
                &self.env,
                self.root.join("Guide"),
                self.guide.clone(),
                tab,
            )?);
        }
        if self.testing {
            verify::trace(&format!("show {tab:?}"));
        }
        let previous = self.tab;
        self.tab = tab;
        engine::cover(tab);
        ACTIVE.store(tab as usize + 1, Ordering::Relaxed);
        unsafe {
            for changed in [previous, tab] {
                let _ = InvalidateRect(Some(self.win.bar[changed as usize + 1]), None, false);
            }
            if (previous == Tab::Editor) != (tab == Tab::Editor) {
                SetWindowPos(
                    self.win.panel,
                    None,
                    0,
                    0,
                    0,
                    0,
                    SWP_NOACTIVATE
                        | SWP_NOMOVE
                        | SWP_NOSIZE
                        | SWP_NOZORDER
                        | if tab == Tab::Editor {
                            SWP_SHOWWINDOW
                        } else {
                            SWP_HIDEWINDOW
                        },
                )?;
            }
        }
        if previous != tab
            && let Some(page) = self.page(previous)
        {
            page.show(false, false)?;
        }
        self.resize()?;
        let foreground =
            unsafe { GetForegroundWindow() == self.win.hwnd && !IsIconic(self.win.hwnd).as_bool() };
        if let Some(page) = self.page(tab) {
            page.show(true, foreground)?;
        }
        match tab {
            Tab::Editor => {
                self.engine.closing = false;
                if !self.engine.child.0.is_null() && foreground {
                    unsafe {
                        let _ = SetFocus(Some(self.engine.child));
                    }
                }
            }
            Tab::Library => self.refresh("", true),
            Tab::Character => engine::character(json!({"action":"status"}).to_string()),
            Tab::Guide if self.page(tab).is_none() => self.check(false)?,
            _ => {}
        }
        Ok(())
    }
    fn editor(&mut self, action: &str, path: Option<&Path>) -> Result<()> {
        engine::command(action, path);
        self.display(Tab::Editor)
    }
    fn refresh(&mut self, message: &'static str, ok: bool) {
        if self.tab != Tab::Library {
            return;
        }
        self.ticket += 1;
        let ticket = self.ticket;
        // Parsing every XML while holding the shared mutex would also block
        // editor actions. Commit only a current snapshot on the UI thread.
        let mut scan = self.library.lock().unwrap().clone();
        std::thread::spawn(move || {
            let result = scan.cards();
            post(Event::Cards(ticket, scan, result, message, ok));
        });
    }
    fn render_cards(&self, message: &str, success: bool) -> Result<()> {
        if self.tab == Tab::Library
            && let Some(page) = self.page(self.tab)
        {
            page.send(&json!({"cards":self.rows,"message":message,"success":success}).to_string())?;
        }
        Ok(())
    }
    fn receive(&mut self, tab: Tab, data: String) -> Result<()> {
        if data.len() > 2_100_000 {
            return Ok(());
        }
        let req: Value = serde_json::from_str(&data)?;
        let action = req["action"].as_str().context("action")?;
        if tab == Tab::Library && action == "list" {
            // The first navigation may finish after the user switched away.
            self.cards_sent = false;
            self.refresh("", true);
            return Ok(());
        }
        if tab != self.tab {
            return Ok(());
        }
        if tab == Tab::Character {
            if action == "library" {
                return self.display(Tab::Library);
            }
            if data.len() <= 1024
                && matches!(
                    action,
                    "status"
                        | "login"
                        | "logout"
                        | "prepare"
                        | "refresh"
                        | "open"
                        | "save"
                        | "back"
                )
            {
                engine::character(data);
            }
            return Ok(());
        }
        if tab != Tab::Library {
            return Ok(());
        }
        let id = req["id"].as_str().unwrap_or("");
        let title = req["title"].as_str().unwrap_or("");
        match action {
            "new" => self.editor("new", None)?,
            "open" => {
                let path = self.library.lock().unwrap().resolve(id)?;
                self.editor("build", Some(&path))?;
            }
            "edit" => {
                self.library.lock().unwrap().edit(id, &req["fields"])?;
                self.refresh("카드 정보를 저장했습니다.", true);
            }
            "trash" => {
                let stamp = req["modified"].as_u64().context("modified")?;
                let result = (|| -> Result<PathBuf> {
                    let mut lib = self.library.lock().unwrap();
                    let pair = lib.stage_card(id, stamp)?;
                    let path = pair.original.clone();
                    engine::enqueue(&mut lib, pair)?;
                    Ok(path)
                })();
                if let Ok(path) = result {
                    engine::deleted(&path);
                    self.ticket += 1;
                    self.rows.retain(|row| row["id"] != id);
                    self.render_cards("", true)?;
                    self.show_status()?;
                } else {
                    self.refresh(
                        "휴지통으로 옮기지 못했습니다. 파일 변경 여부와 폴더 권한을 확인하세요.",
                        false,
                    )
                }
            }
            "code" | "file" => {
                if action == "file" {
                    let Some(file) = system::choose_file(self.win.hwnd)? else {
                        return Ok(());
                    };
                    self.library.lock().unwrap().import_file(&file)?;
                } else {
                    self.library
                        .lock()
                        .unwrap()
                        .import_code(req["code"].as_str().context("code")?, title)?;
                }
                self.refresh("보관함에 추가했습니다.", true);
            }
            _ => {}
        }
        Ok(())
    }
    fn check(&mut self, report: bool) -> Result<()> {
        self.report |= report;
        self.win.status(if self.report {
            "업데이트 확인 중…"
        } else {
            "가이드 준비 중…"
        })?;
        if self.checking {
            return Ok(());
        }
        self.checking = true;
        let (home, root, testing) = (self.home.clone(), self.root.clone(), self.testing);
        std::thread::spawn(move || {
            let mut guide = Guide::find(&home, &root);
            if !guide.version.is_empty() {
                post(Event::Found(guide.clone()));
            }
            let result = if testing {
                Ok((false, VERSION.to_owned()))
            } else {
                guide.update(&home, None)
            };
            post(Event::Updated(
                result.map(|(changed, app)| (guide, changed, app)),
            ));
        });
        Ok(())
    }
    fn install(&mut self, guide: Guide) -> Result<()> {
        let changed = self.guide.borrow().version != guide.version;
        *self.guide.borrow_mut() = guide;
        if changed {
            if let Some(page) = self.page(Tab::Guide) {
                page.reload()?
            } else if self.tab == Tab::Guide {
                self.display(Tab::Guide)?;
            }
        }
        Ok(())
    }
    fn notify(&self, text: &str, ask: bool) -> bool {
        unsafe {
            MessageBoxW(
                Some(self.win.hwnd),
                &HSTRING::from(text),
                w!("PoE 2 Builds"),
                if ask { MB_YESNO } else { MB_OK },
            ) == IDYES
        }
    }
    fn updated(&mut self, result: Result<(Guide, bool, String)>) -> Result<()> {
        self.checking = false;
        let report = std::mem::take(&mut self.report);
        if let Ok((guide, changed, app)) = result {
            self.install(guide)?;
            if report {
                if guide::version(&app, 3)? > guide::version(VERSION, 3)? {
                    if self.notify(&format!("새 앱 {app}의 릴리스 페이지를 열까요?"), true)
                    {
                        system::open(guide::LATEST)?;
                    }
                } else {
                    self.notify(
                        if changed {
                            "가이드가 업데이트되었습니다."
                        } else {
                            "최신 버전입니다."
                        },
                        false,
                    );
                }
            }
        } else if report || self.tab == Tab::Guide && self.page(Tab::Guide).is_none() {
            self.notify(
                "업데이트에 실패했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.",
                false,
            );
        }
        self.show_status()
    }
    fn show_status(&self) -> Result<()> {
        if self.library.lock().unwrap().busy() {
            return self.win.status("휴지통으로 옮기는 중…");
        }
        let db = self.guide.borrow();
        self.win.status(&format!(
            "앱 {VERSION}   ·   가이드 {}",
            if db.version.is_empty() {
                "오프라인"
            } else {
                &db.version
            }
        ))
    }
    fn handle(&mut self, event: Event) -> Result<bool> {
        if self.exit_pending && !matches!(event, Event::Recycled(..)) {
            return Ok(true);
        }
        match event {
            Event::Resize => self.resize()?,
            Event::Move => {
                if let Some(page) = self.page(self.tab) {
                    page.moved()?;
                }
            }
            Event::Click(2) => self.editor("editor", None)?,
            Event::Click(id @ 1..=4) => self.display(TABS[id - 1])?,
            Event::Click(5) | Event::Update => self.check(true)?,
            Event::Click(6) => {
                const ABOUT: &str = concat!(
                    "Path of Building Community Fork for PoE 2 v0.28.0과 ",
                    "PathOfBuilding-i18n pob-v0.2.2를 수정한 비공식 버전입니다.\n",
                    "PoB © David Gowor 및 기여자 · i18n © Steven Schmid, Mibesr\n",
                    "Path of Exile © Grinding Gear Games\n\n라이선스 폴더를 열까요?"
                );
                if self.notify(ABOUT, true) {
                    system::open(
                        self.root
                            .join("notices")
                            .to_str()
                            .context("license folder")?,
                    )?;
                }
            }
            Event::Show(tab) => self.display(tab)?,
            Event::External(uri) => system::open(&uri)?,
            Event::Character(state) if self.tab == Tab::Character => {
                if self.testing {
                    verify::trace(&format!("character {}", state["phase"]));
                }
                if let Some(page) = self.page(self.tab) {
                    page.send(&json!({"state":state}).to_string())?;
                }
            }
            Event::Attach(window, path) => {
                if self.testing {
                    verify::trace("attach");
                }
                if self.engine.child.0 as isize != window {
                    self.engine.attach(self.win.panel, window)?;
                }
                self.library.lock().unwrap().set_root(&path)?;
                self.resize()?;
                self.refresh("", true);
                if self.testing {
                    verify::trace("attached");
                }
            }
            Event::Message(tab, data) => {
                if let Err(error) = self.receive(tab, data) {
                    if self.testing {
                        return Err(error);
                    }
                    self.refresh("파일이나 입력한 내용을 확인해 주세요.", false);
                }
            }
            Event::Cards(n, scan, result, message, success)
                if n == self.ticket && self.tab == Tab::Library =>
            {
                let rows = result?;
                let current = self.library.lock().unwrap().commit_scan(scan);
                if current {
                    // Retain the existing card DOM, filters and scroll position on a warm switch.
                    if !self.cards_sent || !message.is_empty() || self.rows != rows {
                        self.rows = rows;
                        self.render_cards(message, success)?;
                        self.cards_sent = true;
                    }
                } else {
                    self.refresh(message, success);
                }
            }
            Event::Recycling => self.show_status()?,
            Event::Recycled(pair, result) => {
                let folder = pair.folder.clone();
                let result = self.library.lock().unwrap().finish(pair, result);
                self.show_status()?;
                if let Err(error) = result {
                    if self.testing {
                        return Err(error);
                    }
                    self.refresh("", true);
                    if folder.exists() {
                        self.notify(
                            &format!(
                                "휴지통으로 옮기지 못했습니다. 복구 폴더를 확인하세요.\n{}",
                                folder.display()
                            ),
                            false,
                        );
                    } else {
                        self.notify(
                            "휴지통으로 옮기지 못했습니다. 보관함에서 원본을 확인하세요.",
                            false,
                        );
                    }
                }
                if self.exit_pending && !self.library.lock().unwrap().busy() {
                    return Ok(false);
                }
            }
            Event::Found(guide) => self.install(guide)?,
            Event::Updated(result) => self.updated(result)?,
            Event::Close => self.engine.close(),
            Event::Exit(result) => {
                result?;
                // Keep pumping completion messages if the user closed the
                // editor immediately after confirming a recycle operation.
                if !self.library.lock().unwrap().busy() {
                    return Ok(false);
                }
                self.exit_pending = true;
                self.engine.child = HWND::default();
            }
            _ => {}
        }
        Ok(true)
    }
}
#[path = "verify.rs"]
pub(crate) mod verify;
fn run(root: &Path, home: PathBuf, test: Option<&Path>) -> Result<()> {
    std::fs::create_dir_all(&home)?;
    let testing = test.is_some();
    if testing {
        verify::trace("database");
    }
    if let Some(release) = test {
        ensure!(Guide::default().update(&home, Some(release))?.0);
        ensure!(!Guide::find(&home, root).update(&home, Some(release))?.0);
    }
    let mut library = Library::default();
    library.set_root(&configured_root(&home))?;
    let library = Arc::new(Mutex::new(library));
    if testing {
        verify::trace("window");
    }
    let win = Window::new()?;
    let hwnd = win.hwnd;
    let (tx, rx) = mpsc::channel();
    BUS.set((hwnd.0 as isize, tx))
        .map_err(|_| anyhow::anyhow!("window already exists"))?;
    win.layout(HWND::default())?;
    win.status("시작 중…")?;
    unsafe {
        let _ = ShowWindow(hwnd, SW_SHOW);
    }
    let engine = Engine::launch(home.clone(), root.to_owned(), library.clone(), testing)?;
    if testing {
        verify::trace("WebView2 environment");
    }
    let env = pages::environment(&home)
        .context("Microsoft Edge WebView2 Runtime 설치를 확인해 주세요.")?;
    let mut shell = Shell {
        win,
        engine,
        env,
        home,
        root: root.to_owned(),
        library,
        tab: Tab::Library,
        guide: Rc::default(),
        pages: Default::default(),
        checking: false,
        report: false,
        ticket: 0,
        rows: Vec::new(),
        cards_sent: false,
        exit_pending: false,
        testing,
    };
    if testing {
        verify::trace("library");
    }
    shell.check(false)?;
    shell.display(Tab::Library)?;
    let mut qa = verify::Check::default();
    if testing {
        verify::trace("message loop");
        std::thread::spawn(|| {
            loop {
                std::thread::sleep(std::time::Duration::from_millis(200));
                post(Event::Check);
            }
        });
    }
    loop {
        let mut msg = MSG::default();
        unsafe {
            let state = GetMessageW(&mut msg, None, 0, 0);
            ensure!(state.0 > 0, "메시지 처리 실패");
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
        // Dispatch a bounded batch, then allow Windows to deliver input.
        for _ in 0..64 {
            let Ok(event) = rx.try_recv() else { break };
            if matches!(event, Event::Check) && testing {
                qa.tick(&mut shell)?;
                continue;
            }
            let exiting = matches!(event, Event::Exit(_));
            match shell.handle(event) {
                Ok(false) => {
                    if testing {
                        verify::trace("engine exit");
                    }
                    ensure!(!testing || qa.done(), "unexpected engine exit");
                    if testing {
                        std::fs::write(root.join("ui-pass.txt"), "ok")?;
                    }
                    return Ok(());
                }
                Err(e) if testing || exiting || shell.engine.child.0.is_null() => return Err(e),
                Err(e) => {
                    shell.notify(&e.to_string(), false);
                }
                Ok(true) => {}
            }
        }
    }
}
pub fn start() {
    let args: Vec<_> = std::env::args_os().collect();
    let test = if args.len() == 3 && args[1] == "--verify" {
        Some(Path::new(&args[2]))
    } else {
        None
    };
    let result = (|| -> Result<()> {
        let exe = std::env::current_exe()?;
        let root = exe.parent().context("app directory")?;
        std::env::set_current_dir(root)?;
        unsafe {
            CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
        }
        let tmp;
        let home = if test.is_some() {
            tmp = tempfile::tempdir()?;
            tmp.path().join("PathOfBuilding-i18n-PoE2-KR")
        } else {
            system::home()?
        };
        let result = run(root, home, test);
        unsafe {
            CoUninitialize();
        }
        result
    })();
    if let Err(e) = result {
        if test.is_some() {
            verify::trace(&format!("failure {e:#}"));
        } else {
            unsafe {
                MessageBoxW(
                    None,
                    &HSTRING::from(format!("{e:#}")),
                    w!("PoE 2 Builds"),
                    MB_ICONERROR,
                );
            }
        }
        std::process::exit(1);
    }
}
