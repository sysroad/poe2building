use anyhow::{Context, Result, ensure};
use std::{
    ffi::c_void,
    io::Write,
    path::{Path, PathBuf},
    ptr::{null, null_mut},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
};
use windows::{
    Win32::{
        Foundation::{E_ABORT, ERROR_CANCELLED, HWND},
        Networking::WinHttp::*,
        System::Com::{CLSCTX_INPROC_SERVER, CoCreateInstance},
        UI::{
            Shell::{Common::COMDLG_FILTERSPEC, *},
            WindowsAndMessaging::SW_SHOWNORMAL,
        },
    },
    core::{HRESULT, HSTRING, PCWSTR, Ref, Result as WinResult, implement, w},
};

pub fn home() -> Result<PathBuf> {
    let path = unsafe { SHGetKnownFolderPath(&FOLDERID_RoamingAppData, KF_FLAG_DEFAULT, None)? };
    Ok(PathBuf::from(webview2_com::take_pwstr(path)).join("PathOfBuilding-i18n-PoE2-KR"))
}
pub fn open(target: &str) -> Result<()> {
    let result = unsafe {
        ShellExecuteW(
            None,
            w!("open"),
            &HSTRING::from(target),
            None,
            None,
            SW_SHOWNORMAL,
        )
    };
    ensure!(result.0 as usize > 32, "연결된 프로그램을 열 수 없습니다.");
    Ok(())
}
pub fn choose_file(hwnd: HWND) -> Result<Option<PathBuf>> {
    unsafe {
        let dlg: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)?;
        dlg.SetOptions(
            dlg.GetOptions()? | FOS_FORCEFILESYSTEM | FOS_FILEMUSTEXIST | FOS_NOCHANGEDIR,
        )?;
        dlg.SetFileTypes(&[COMDLG_FILTERSPEC {
            pszName: w!("PoB 파일 (*.xml)"),
            pszSpec: w!("*.xml"),
        }])?;
        if let Err(error) = dlg.Show(Some(hwnd)) {
            if error.code() == HRESULT::from_win32(ERROR_CANCELLED.0) {
                return Ok(None);
            }
            return Err(error.into());
        }
        let path = dlg.GetResult()?.GetDisplayName(SIGDN_FILESYSPATH)?;
        Ok(Some(PathBuf::from(webview2_com::take_pwstr(path))))
    }
}

// The shell can downgrade a recycle request to a permanent delete on some
// volumes. Veto that operation and only accept a returned recycle-bin item.
#[implement(IFileOperationProgressSink)]
struct Guard(Arc<AtomicBool>);
type Item<'a> = Ref<'a, IShellItem>;
macro_rules! ignore_event {
    ($name:ident ($($arg:ty),*))=>{fn $name(&self,$(_:$arg),*)->WinResult<()>{Ok(())}}
}
impl IFileOperationProgressSink_Impl for Guard_Impl {
    fn PreDeleteItem(&self, flags: u32, _: Item) -> WinResult<()> {
        if flags & TSF_DELETE_RECYCLE_IF_POSSIBLE.0 as u32 == 0 {
            return Err(E_ABORT.into());
        }
        Ok(())
    }
    fn PostDeleteItem(&self, _: u32, _: Item, result: HRESULT, dest: Item) -> WinResult<()> {
        self.0
            .store(result.is_ok() && dest.is_some(), Ordering::Release);
        Ok(())
    }
    ignore_event!(StartOperations());
    ignore_event!(FinishOperations(HRESULT));
    ignore_event!(PreRenameItem(u32, Item, &PCWSTR));
    ignore_event!(PostRenameItem(u32, Item, &PCWSTR, HRESULT, Item));
    ignore_event!(PreMoveItem(u32, Item, Item, &PCWSTR));
    ignore_event!(PostMoveItem(u32, Item, Item, &PCWSTR, HRESULT, Item));
    ignore_event!(PreCopyItem(u32, Item, Item, &PCWSTR));
    ignore_event!(PostCopyItem(u32, Item, Item, &PCWSTR, HRESULT, Item));
    ignore_event!(PreNewItem(u32, Item, &PCWSTR));
    ignore_event!(PostNewItem(u32, Item, &PCWSTR, &PCWSTR, u32, HRESULT, Item));
    ignore_event!(UpdateProgress(u32, u32));
    ignore_event!(ResetTimer());
    ignore_event!(PauseTimer());
    ignore_event!(ResumeTimer());
}
pub fn recycle(folder: &Path) -> Result<()> {
    // Lua uses forward slashes even on Windows. SHCreateItemFromParsingName
    // needs a native shell path, without a mixture of '/' and '\'.
    use std::os::windows::ffi::OsStrExt;
    let native: Vec<u16> = folder
        .as_os_str()
        .encode_wide()
        .map(|unit| if unit == 47 { 92 } else { unit })
        .collect();
    let path = HSTRING::from_wide(&native);
    let done = Arc::new(AtomicBool::new(false));
    unsafe {
        let operation: IFileOperation =
            CoCreateInstance(&FileOperation, None, CLSCTX_INPROC_SERVER)?;
        let item: IShellItem =
            SHCreateItemFromParsingName(&path, None).context("parse recycle folder")?;
        let guard: IFileOperationProgressSink = Guard(done.clone()).into();
        operation.SetOperationFlags(
            FOFX_RECYCLEONDELETE
                | FOFX_EARLYFAILURE
                | FOF_SILENT
                | FOF_NOCONFIRMATION
                | FOF_NOERRORUI,
        )?;
        operation.DeleteItem(&item, &guard)?;
        operation.PerformOperations().context("recycle operation")?;
        ensure!(
            !operation.GetAnyOperationsAborted()?.as_bool() && done.load(Ordering::Acquire),
            "휴지통 이동 실패"
        );
    }
    Ok(())
}

struct Http(*mut c_void);
impl Http {
    fn new(raw: *mut c_void) -> WinResult<Self> {
        if raw.is_null() {
            Err(windows::core::Error::from_thread())
        } else {
            Ok(Self(raw))
        }
    }
}
impl Drop for Http {
    fn drop(&mut self) {
        unsafe {
            let _ = WinHttpCloseHandle(self.0);
        }
    }
}
// WinHTTP uses the system trust store. Never send game account information to GitHub.
pub fn download(name: &str, out: &mut dyn Write, max: u64) -> Result<()> {
    let resource = HSTRING::from(format!(
        "/sysroad/poe2building/releases/latest/download/{name}"
    ));
    unsafe {
        let session = Http::new(WinHttpOpen(
            w!("PoE2Builds"),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            None,
            None,
            0,
        ))?;
        WinHttpSetTimeouts(session.0, 10000, 10000, 15000, 45000)?;
        let conn = Http::new(WinHttpConnect(session.0, w!("github.com"), 443, 0))?;
        let req = Http::new(WinHttpOpenRequest(
            conn.0,
            w!("GET"),
            &resource,
            None,
            None,
            null(),
            WINHTTP_FLAG_SECURE,
        ))?;
        WinHttpSetOption(
            Some(req.0),
            WINHTTP_OPTION_DISABLE_FEATURE,
            Some(&WINHTTP_DISABLE_COOKIES.to_ne_bytes()),
        )?;
        WinHttpSendRequest(req.0, None, None, 0, 0, 0)?;
        WinHttpReceiveResponse(req.0, null_mut())?;
        let mut status = 0u32;
        let mut size = 4;
        WinHttpQueryHeaders(
            req.0,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            None,
            Some((&raw mut status).cast()),
            &mut size,
            null_mut(),
        )?;
        ensure!(status == 200, "update HTTP {status}");
        let mut total = 0u64;
        let mut buf = [0u8; 65536];
        loop {
            let mut n = 0;
            WinHttpReadData(req.0, buf.as_mut_ptr().cast(), buf.len() as u32, &mut n)?;
            if n == 0 {
                break;
            }
            total += n as u64;
            ensure!(total <= max, "oversize response");
            out.write_all(&buf[..n as usize])?;
        }
        Ok(())
    }
}
