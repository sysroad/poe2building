// The fixture is injected in the temporary staging directory after packaging.
// Run through WebView2 so the character test covers both asynchronous UI loops.
use super::*;
use std::sync::atomic::AtomicBool;
pub(super) static MINIMIZED: AtomicBool = AtomicBool::new(false);
// Pause the test worker until a real card has disappeared and the user
// interface has switched tabs. A synchronous delete must fail this check.
static HOLD_RECYCLE: AtomicBool = AtomicBool::new(false);
pub(crate) fn wait_for_ui() -> Result<()> {
    let start = std::time::Instant::now();
    while HOLD_RECYCLE.load(Ordering::Acquire) {
        ensure!(start.elapsed().as_secs() < 10, "UI blocked during recycle");
        std::thread::sleep(std::time::Duration::from_millis(20));
    }
    Ok(())
}
pub(crate) fn trace(step: &str) {
    use std::io::Write;
    if let Ok(app) = std::env::current_exe() {
        let path = app.with_file_name("ui-progress.txt");
        if let Ok(mut f) = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(path)
            && f.metadata().is_ok_and(|m| m.len() < 8192)
        {
            let _ = writeln!(f, "{step}");
        }
    }
}
#[derive(Default)]
pub(super) struct Check {
    step: u8,
    ticks: u32,
}
impl Check {
    pub(super) fn done(&self) -> bool {
        self.step == 16
    }
    pub(super) fn tick(&mut self, shell: &mut Shell) -> Result<()> {
        ensure!(
            !MINIMIZED.load(Ordering::Relaxed),
            "unexpected host minimize/restore"
        );
        ensure!(
            !engine::standalone_editor_shown(),
            "standalone GLFW editor flashed"
        );
        if !self.done() && !shell.engine.child.0.is_null() {
            unsafe {
                ensure!(
                    GetParent(shell.engine.child)? == shell.win.panel,
                    "editor detached"
                );
                ensure!(
                    IsWindowVisible(shell.engine.child).as_bool() == (shell.tab == Tab::Editor),
                    "editor visibility does not match active tab"
                );
            }
        }
        self.ticks += 1;
        if self.ticks == 1 {
            trace(&format!("step {}", self.step));
        }
        ensure!(
            self.ticks < 250,
            "Windows UI timeout at step {} ({:?})",
            self.step,
            shell.tab
        );
        let page = |tab| shell.page(tab).context("missing page");
        let character = |js| page(Tab::Character)?.evaluate(js);
        match self.step {
            0 => {
                if shell.engine.child.0.is_null()
                    || page(Tab::Library)?
                        .evaluate("document.querySelector('#empty')?.hidden===false")?
                        != "true"
                {
                    return Ok(());
                }
                ensure!(
                    engine::console_hidden(),
                    "console visible at startup or window never created"
                );
                shell.display(Tab::Character)?;
            }
            1 => {
                if character("document.querySelector('main')?.dataset.phase")? != r#""account""# {
                    return Ok(());
                }
                character("document.querySelector('[data-provider=kakao]').click()")?;
            }
            2 => {
                ensure!(
                    shell.tab == Tab::Character,
                    "unexpected editor during login"
                );
                if character(
                    "document.querySelector('#cards .hero')?.textContent.includes('시험')",
                )? != "true"
                {
                    ensure!(
                        character("document.querySelector('#notice').textContent")? == r#""""#,
                        "character login failed"
                    );
                    return Ok(());
                }
                character(
                    "document.querySelector('#cards .hero').click(); document.querySelector('#prepare').click()",
                )?;
            }
            3 => {
                if character("document.querySelector('main').dataset.phase")? != r#""done""# {
                    return Ok(());
                }
                character("document.querySelector('#open').click()")?;
            }
            4 => {
                if shell.tab != Tab::Editor || !shell.home.join("direct.ok").exists() {
                    return Ok(());
                }
                ensure!(
                    shell.library.lock().unwrap().cards()?.is_empty(),
                    "opening a draft wrote to the library"
                );
                shell.display(Tab::Character)?;
            }
            5 => {
                character("document.querySelector('#save').click()")?;
            }
            6 => {
                if character("!document.querySelector('#library').hidden")? != "true" {
                    return Ok(());
                }
                character("document.querySelector('#library').click()")?;
            }
            7 => {
                if shell.tab != Tab::Library
                    || page(Tab::Library)?.evaluate("!!document.querySelector('.card .open')")?
                        != "true"
                {
                    return Ok(());
                }
                page(Tab::Library)?.evaluate("document.querySelector('.card .open').click()")?;
            }
            8 => {
                if shell.tab != Tab::Editor || !shell.home.join("saved.ok").exists() {
                    return Ok(());
                }
                shell.display(Tab::Character)?;
            }
            9 => {
                character("document.querySelector('#logout').click()")?;
            }
            10 => {
                if character("document.querySelector('main').dataset.phase")? != r#""account""# {
                    return Ok(());
                }
                shell.display(Tab::Guide)?;
            }
            11 => {
                if page(Tab::Guide)?.evaluate("!!document.querySelector('.act-tabs')")? != "true" {
                    return Ok(());
                }
                shell.display(Tab::Library)?;
            }
            12 => {
                let library = page(Tab::Library)?;
                if library.evaluate("!!document.querySelector('.card .trash')")? != "true" {
                    return Ok(());
                }
                ensure!(
                    !shell.library.lock().unwrap().busy(),
                    "previous recycle pending"
                );
                HOLD_RECYCLE.store(true, Ordering::Release);
                library.evaluate("document.querySelector('.card .trash').click();document.querySelector('#trash button[type=submit]').click()")?;
            }
            13 => {
                if page(Tab::Library)?.evaluate(
                    "!document.querySelector('.card') && !document.querySelector('#empty').hidden",
                )? != "true"
                {
                    return Ok(());
                }
                ensure!(
                    shell.library.lock().unwrap().busy(),
                    "missing queued recycle"
                );
                shell.display(Tab::Character)?;
                trace("library updated and changed tabs while recycle worker paused");
                HOLD_RECYCLE.store(false, Ordering::Release);
            }
            14 => {
                if shell.library.lock().unwrap().busy() {
                    return Ok(());
                }
                ensure!(
                    shell.library.lock().unwrap().cards()?.is_empty(),
                    "unexpected staged XML"
                );
                shell.editor("editor", None)?;
            }
            15 => {
                ensure!(engine::console_hidden(), "console flashed during use");
                trace("embedded editor visible, no standalone window or unexpected minimization");
                shell.engine.close();
            }
            _ => return Ok(()),
        }
        self.step += 1;
        self.ticks = 0;
        Ok(())
    }
}
