// SimpleGraphic owns its event loop. The Lua callback only queues UI work;
// it never waits for the host thread while Win32 is reparenting a window.
use crate::{
    Event, Tab,
    library::{self, Library, Staged},
    post, slash, system,
};
use anyhow::{Context, Result, ensure};
use serde_json::{Value, json};
use std::{
    collections::VecDeque,
    ffi::{CStr, CString, c_char},
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex, OnceLock,
        atomic::{AtomicBool, AtomicIsize, Ordering},
        mpsc,
    },
};
use windows::{
    Win32::{
        Foundation::*,
        System::{Com::*, LibraryLoader::*, Threading::GetCurrentProcessId},
        UI::{Accessibility::*, WindowsAndMessaging::*},
    },
    core::{HSTRING, s},
};

static SHARED: OnceLock<Bridge> = OnceLock::new();
struct Bridge {
    testing: bool,
    recycler: mpsc::Sender<Staged>,
    library: Arc<Mutex<Library>>,
    covered: AtomicBool,
    action: Mutex<Option<String>>,
    character: Mutex<Option<String>>,
    deleted: Mutex<VecDeque<String>>,
}
// Observe every show event during the test. Never hide an already visible window.
static TOP_LEVEL_EDITOR: AtomicBool = AtomicBool::new(false);
static FLASHED: AtomicBool = AtomicBool::new(false);
static CONSOLE: AtomicIsize = AtomicIsize::new(0);
unsafe extern "system" fn startup_window(
    _: HWINEVENTHOOK,
    event: u32,
    window: HWND,
    object: i32,
    child: i32,
    _: u32,
    _: u32,
) {
    if !matches!(event, EVENT_OBJECT_CREATE | EVENT_OBJECT_SHOW) || object != 0 || child != 0 {
        return;
    }
    unsafe {
        let mut pid = 0;
        GetWindowThreadProcessId(window, Some(&mut pid));
        if pid != GetCurrentProcessId() {
            return;
        }
        let mut name = [0u16; 64];
        let n = GetClassNameW(window, &mut name);
        let class = String::from_utf16_lossy(&name[..n as usize]);
        if event == EVENT_OBJECT_SHOW && GetWindowLongW(window, GWL_STYLE) as u32 & WS_CHILD.0 == 0
        {
            let mut title = [0u16; 128];
            let len = GetWindowTextW(window, &mut title);
            if class.starts_with("GLFW")
                || String::from_utf16_lossy(&title[..len as usize])
                    .starts_with("Path of Building (PoE2)")
            {
                TOP_LEVEL_EDITOR.store(true, Ordering::Release);
            }
        }
        if class == "SimpleGraphic Console Class" {
            CONSOLE.store(window.0 as isize, Ordering::Release);
            if event == EVENT_OBJECT_SHOW {
                FLASHED.store(true, Ordering::Release);
            }
        }
    }
}
pub fn standalone_editor_shown() -> bool {
    TOP_LEVEL_EDITOR.load(Ordering::Acquire)
}
pub fn console_hidden() -> bool {
    let hwnd = CONSOLE.load(Ordering::Acquire);
    hwnd != 0
        && !FLASHED.load(Ordering::Acquire)
        && !unsafe { IsWindowVisible(HWND(hwnd as _)) }.as_bool()
}

pub struct Engine {
    pub child: HWND,
    hook: HWINEVENTHOOK,
    pub closing: bool,
}
impl Engine {
    pub fn launch(
        home: PathBuf,
        root: PathBuf,
        library: Arc<Mutex<Library>>,
        testing: bool,
    ) -> Result<Self> {
        let (recycler, jobs) = mpsc::channel::<Staged>();
        // IFileOperation can wait for Explorer or a volume. Give it its own
        // STA. The UI and editor can keep handling messages during the move.
        std::thread::Builder::new()
            .name("Recycle Bin".into())
            .spawn(move || {
                for pair in jobs {
                    let result = (|| -> Result<()> {
                        if testing {
                            crate::shell::verify::wait_for_ui()?;
                        }
                        unsafe {
                            CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
                        }
                        let result = system::recycle(&pair.folder);
                        unsafe {
                            CoUninitialize();
                        }
                        result
                    })();
                    post(Event::Recycled(pair, result));
                }
            })?;
        SHARED
            .set(Bridge {
                recycler,
                testing,
                library,
                covered: AtomicBool::new(true),
                action: Mutex::default(),
                character: Mutex::default(),
                deleted: Mutex::default(),
            })
            .map_err(|_| anyhow::anyhow!("engine already started"))?;
        let hook = if testing {
            unsafe {
                SetWinEventHook(
                    EVENT_OBJECT_CREATE,
                    EVENT_OBJECT_SHOW,
                    None,
                    Some(startup_window),
                    GetCurrentProcessId(),
                    0,
                    WINEVENT_OUTOFCONTEXT,
                )
            }
        } else {
            HWINEVENTHOOK::default()
        };
        std::thread::Builder::new()
            .name("PoB".into())
            .stack_size(8 << 20)
            .spawn(move || {
                let result = run(&home, &root);
                post(Event::Exit(result));
            })?;
        Ok(Self {
            child: HWND::default(),
            hook,
            closing: false,
        })
    }
    fn unhook(&mut self) {
        if !self.hook.0.is_null() {
            unsafe {
                let _ = UnhookWinEvent(self.hook);
            }
            self.hook = HWINEVENTHOOK::default();
        }
    }
    pub fn attach(&mut self, parent: HWND, window: isize) -> Result<()> {
        let child = HWND(window as _);
        unsafe {
            let mut pid = 0;
            GetWindowThreadProcessId(child, Some(&mut pid));
            ensure!(pid == GetCurrentProcessId(), "invalid engine window");
            // The engine leaves GLFW hidden, including when its saved setting
            // requested a maximized window. Show it only as a verified child.
            let style = GetWindowLongW(child, GWL_STYLE) as u32;
            ensure!(
                style & (WS_VISIBLE | WS_MAXIMIZE | WS_MINIMIZE).0 == 0,
                "독립 편집기 창이 감지됐습니다. 최신 ZIP 전체를 새 폴더에 풀어 주세요."
            );
            let embedded = (style & !(WS_POPUP | WS_OVERLAPPEDWINDOW).0) | WS_CHILD.0;
            SetWindowLongW(child, GWL_STYLE, embedded as i32);
            let _ = SetParent(child, Some(parent));
            ensure!(
                GetParent(child)? == parent
                    && GetWindowLongW(child, GWL_STYLE) as u32 & WS_CHILD.0 != 0,
                "편집기 창을 연결하지 못했습니다."
            );
            let mut bounds = RECT::default();
            GetClientRect(parent, &mut bounds)?;
            SetWindowPos(
                child,
                None,
                0,
                0,
                bounds.right.max(1),
                bounds.bottom.max(1),
                SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED | SWP_SHOWWINDOW,
            )?;
        }
        self.child = child;
        if self.closing {
            self.close();
        }
        Ok(())
    }
    pub fn close(&mut self) {
        self.closing = true;
        if !self.child.0.is_null() {
            unsafe {
                let _ = PostMessageW(Some(self.child), WM_CLOSE, WPARAM(0), LPARAM(0));
            }
        }
    }
}
impl Drop for Engine {
    fn drop(&mut self) {
        self.unhook();
    }
}
pub fn cover(tab: Tab) {
    let s = SHARED.get().unwrap();
    s.covered.store(tab != Tab::Editor, Ordering::Release);
    if tab != Tab::Character {
        *s.character.lock().unwrap() = None;
    }
}
pub fn command(action: &str, path: Option<&Path>) {
    let data = json!({"action":action,"path":path.map(slash),"title":path.and_then(Path::file_stem).and_then(|v|v.to_str())});
    *SHARED.get().unwrap().action.lock().unwrap() = Some(data.to_string());
}
pub fn character(data: String) {
    *SHARED.get().unwrap().character.lock().unwrap() = Some(data);
}
pub fn enqueue(library: &mut Library, pair: Staged) -> Result<()> {
    if let Err(e) = SHARED.get().unwrap().recycler.send(pair) {
        return library.finish(
            e.0,
            Err(anyhow::anyhow!("휴지통 작업을 시작할 수 없습니다.")),
        );
    }
    Ok(())
}
pub fn deleted(path: &Path) {
    SHARED
        .get()
        .unwrap()
        .deleted
        .lock()
        .unwrap()
        .push_back(slash(path));
}

// The DLL and all C strings must stay alive until RunLuaFileAsWin returns.
fn run(home: &Path, root: &Path) -> Result<()> {
    type Run = unsafe extern "C" fn(i32, *mut *mut c_char) -> i32;
    let entry = root.join("src/entry-windows.lua");
    let mut args = [
        slash(&entry),
        (receive as *const () as usize).to_string(),
        slash(home),
        slash(root),
    ]
    .into_iter()
    .map(|arg| CString::new(arg).map(CString::into_bytes_with_nul))
    .collect::<Result<Vec<_>, _>>()?;
    let mut argv: Vec<_> = args
        .iter_mut()
        .map(|bytes| bytes.as_mut_ptr().cast::<c_char>())
        .collect();
    unsafe {
        CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
        let dll = LoadLibraryW(&HSTRING::from(root.join("SimpleGraphic.dll").as_os_str()))?;
        let proc = GetProcAddress(dll, s!("RunLuaFileAsWin")).context("SimpleGraphic.dll")?;
        let start: Run = std::mem::transmute(proc);
        let result = start(argv.len() as i32, argv.as_mut_ptr());
        CoUninitialize();
        ensure!(result == 0, "PoB 편집기를 시작하지 못했습니다.");
    }
    Ok(())
}

// The other side of this C ABI lives in entry-windows.lua. No account tokens
// cross the boundary. Caller owns both buffers for the duration of this call.
unsafe extern "C" fn receive(op: i32, ptr: *const c_char, out: *mut u8, capacity: i32) -> i32 {
    std::panic::catch_unwind(|| {
        let s = SHARED.get().unwrap();
        if op == 1 {
            return i32::from(s.covered.load(Ordering::Acquire));
        }
        let text = if ptr.is_null() {
            ""
        } else {
            let Ok(text) = unsafe { CStr::from_ptr(ptr) }.to_str() else {
                return 0;
            };
            text
        };
        let answer = match s.handle(op, text) {
            Ok(Some(data)) => data,
            Ok(None) => return 0,
            Err(e) => {
                if s.testing && op == 13 {
                    crate::shell::verify::trace(&format!("recycle check: {e:#}"));
                }
                return 0;
            }
        };
        if out.is_null() || capacity <= 0 || answer.len() > capacity as usize {
            return 0;
        }
        unsafe {
            std::ptr::copy_nonoverlapping(answer.as_ptr(), out, answer.len());
        }
        answer.len() as i32
    })
    .unwrap_or(0)
}
impl Bridge {
    fn handle(&self, op: i32, text: &str) -> Result<Option<String>> {
        match op {
            0 => {
                let (id, path) = text.split_once('\n').context("window id")?;
                post(Event::Attach(id.parse()?, PathBuf::from(path)));
            }
            2 => {
                // guide.lua checks visible() again in the same frame. If the UI
                // thread is still switching tabs, it would discard the draft XML.
                // A persistent PoB error can request this on every frame.
                if self.covered.swap(false, Ordering::AcqRel) {
                    post(Event::Show(Tab::Editor));
                }
            }
            3 => post(Event::Show(Tab::Library)),
            4 => post(Event::Show(Tab::Guide)),
            5 => post(Event::Update),
            6 => {} // The combined editor tab remains selected in import mode.
            7 => return Ok(library::display_title(Path::new(text))),
            8 => return Ok(self.action.lock().unwrap().take()),
            9 => return Ok(self.character.lock().unwrap().take()),
            10 => post(Event::Character(serde_json::from_str(text)?)),
            11 => {
                let req: Value = serde_json::from_str(text)?;
                let xml = req["xml"].as_str().context("xml")?;
                let title = self
                    .library
                    .lock()
                    .unwrap()
                    .import(xml.as_bytes(), req["title"].as_str().unwrap_or(""))?;
                return Ok(Some(title));
            }
            12 => return Ok(self.deleted.lock().unwrap().pop_front()),
            13 => {
                let req: Value = serde_json::from_str(text)?;
                let path = Path::new(req["path"].as_str().context("path")?);
                let mut lib = self.library.lock().unwrap();
                if req["modified"].is_null() {
                    return Ok(Some(lib.version(path)?.to_string()));
                }
                let pair = lib.stage(path, req["modified"].as_u64().context("timestamp")?)?;
                enqueue(&mut lib, pair)?;
                post(Event::Recycling);
                return Ok(Some("ok".into()));
            }
            _ => {}
        }
        Ok(None)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn draft_can_open_before_the_next_ui_message() -> Result<()> {
        let bridge = Bridge {
            testing: false,
            recycler: mpsc::channel().0,
            covered: AtomicBool::new(true),
            library: Arc::default(),
            action: Mutex::default(),
            character: Mutex::new(Some(r#"{"action":"open"}"#.into())),
            deleted: Mutex::default(),
        };
        assert!(bridge.handle(9, "")?.is_some());
        bridge.handle(2, "")?;
        // Deliberately do not pump any UI messages between the two calls.
        assert!(!bridge.covered.load(Ordering::Acquire));
        assert!(bridge.handle(8, "")?.is_none());
        Ok(())
    }
}
