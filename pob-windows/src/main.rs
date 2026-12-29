#![cfg_attr(windows, windows_subsystem = "windows")]
#![cfg_attr(not(windows), allow(dead_code))]
#[cfg(windows)]
mod engine;
mod guide;
mod library;
#[cfg(windows)]
mod pages;
#[cfg(windows)]
mod shell;
#[cfg(windows)]
mod system;
#[cfg(windows)]
use shell::{Event, Tab, post};

fn slash(path: &std::path::Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}
#[cfg(windows)]
fn main() {
    shell::start()
}
#[cfg(not(windows))]
fn main() {
    eprintln!("Windows x64 is required.")
}
