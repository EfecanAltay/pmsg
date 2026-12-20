#![cfg_attr(windows, windows_subsystem = "windows")]

use pmsg_core::{Action, Session};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder};

#[cfg(windows)]
mod single_instance {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::ptr;

    const ERROR_ALREADY_EXISTS: u32 = 183;
    const SW_RESTORE: i32 = 9;

    #[link(name = "kernel32")]
    extern "system" {
        fn CreateMutexW(attrs: *const u8, initial_owner: i32, name: *const u16) -> *mut u8;
        fn GetLastError() -> u32;
        fn CloseHandle(handle: *mut u8) -> i32;
    }

    #[link(name = "user32")]
    extern "system" {
        fn FindWindowW(class_name: *const u16, window_name: *const u16) -> *mut u8;
        fn ShowWindow(hwnd: *mut u8, cmd_show: i32) -> i32;
        fn SetForegroundWindow(hwnd: *mut u8) -> i32;
    }

    fn to_wide(s: &str) -> Vec<u16> {
        OsStr::new(s).encode_wide().chain(Some(0)).collect()
    }

    pub struct InstanceGuard(*mut u8);

    impl Drop for InstanceGuard {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe {
                    CloseHandle(self.0);
                }
            }
        }
    }

    /// Acquires a per-user Windows mutex. Returns `None` if another `pmsg.exe` is already running
    /// (and brings the existing window to the foreground).
    pub fn acquire() -> Option<InstanceGuard> {
        let name = to_wide("Local\\app.piko.pmsg.single_instance");
        unsafe {
            let handle = CreateMutexW(ptr::null(), 0, name.as_ptr());
            if handle.is_null() {
                return Some(InstanceGuard(ptr::null_mut()));
            }
            if GetLastError() == ERROR_ALREADY_EXISTS {
                CloseHandle(handle);
                let title = to_wide("Piko Messanger");
                let hwnd = FindWindowW(ptr::null(), title.as_ptr());
                if !hwnd.is_null() {
                    ShowWindow(hwnd, SW_RESTORE);
                    SetForegroundWindow(hwnd);
                }
                return None;
            }
            Some(InstanceGuard(handle))
        }
    }
}

type Shared = Mutex<Session>;

#[tauri::command]
fn snapshot(state: State<'_, Shared>) -> Result<Session, String> {
    state
        .lock()
        .map(|s| s.clone())
        .map_err(|_| "Oturum okunamadı.".into())
}

#[tauri::command]
fn dispatch(app: AppHandle, state: State<'_, Shared>, action: Action) -> Result<Session, String> {
    let updated = {
        let mut session = state.lock().map_err(|_| "Oturum kilitlendi.")?;
        session.apply(action)?;
        session.clone()
    };
    // Never hold the session lock while notifying other windows.
    if let Err(err) = app.emit("pmsg-changed", updated.revision) {
        eprintln!("Window notification failed: {err}");
    }
    Ok(updated)
}

// WebView2 window creation must run outside a synchronous Windows command.
#[tauri::command]
async fn open_chat(
    app: AppHandle,
    state: State<'_, Shared>,
    peer: u32,
    name: Option<String>,
    mode: Option<String>,
) -> Result<(), String> {
    let display_name = match name {
        Some(n) if !n.trim().is_empty() => n,
        _ => state
            .lock()
            .map_err(|_| "Oturum okunamadı.")?
            .person(peer)?
            .name
            .clone(),
    };
    let label = format!("chat-{peer}");
    if let Some(w) = app.get_webview_window(&label) {
        w.unminimize().map_err(|e| e.to_string())?;
        return w.set_focus().map_err(|e| e.to_string());
    }
    let page = if mode.as_deref() == Some("server") {
        format!("index.html?mode=server&peer={peer}")
    } else {
        "index.html".to_string()
    };
    let url = WebviewUrl::App(page.into());
    let builder = WebviewWindowBuilder::new(&app, label, url)
        .title(format!("{display_name} • Piko Messanger"))
        .decorations(false)
        .inner_size(690., 640.)
        .min_inner_size(388., 400.);
    let mut builder = builder.center();
    if let Some(main) = app.get_webview_window("main") {
        if let (Ok(Some(mon)), Ok(pos), Ok(size)) = (
            main.current_monitor(),
            main.outer_position(),
            main.outer_size(),
        ) {
            let scale = mon.scale_factor();
            let left = mon.position().x as f64 / scale;
            let top = mon.position().y as f64 / scale;
            let right = left + mon.size().width as f64 / scale;
            let bottom = top + mon.size().height as f64 / scale;
            let after = (pos.x as f64 + size.width as f64) / scale + 14.;
            let before = pos.x as f64 / scale - 704.;
            let y = (pos.y as f64 / scale + 20.).min(bottom - 695.).max(top);
            if after + 690. <= right {
                builder = builder.position(after, y)
            } else if before >= left {
                builder = builder.position(before, y)
            }
        }
    }
    builder.build().map_err(|e| e.to_string())?;
    Ok(())
}

fn main() {
    #[cfg(windows)]
    let _instance_guard = match single_instance::acquire() {
        Some(guard) => guard,
        None => return,
    };

    tauri::Builder::default()
        .manage(Mutex::new(Session::demo()))
        .setup(|app| {
            // Keep space next to the roster for an independent conversation.
            if let Some(w) = app.get_webview_window("main") {
                if let Ok(Some(m)) = w.current_monitor() {
                    let scale = m.scale_factor();
                    let width = m.size().width as f64 / scale;
                    let height = m.size().height as f64 / scale;
                    if width > 1080. {
                        let x = m.position().x as f64 / scale + (width - 1049.) / 2.;
                        let y = m.position().y as f64 / scale + ((height - 730.) / 2.).max(0.);
                        let _ = w.set_position(tauri::LogicalPosition::new(x, y));
                    }
                }
            }
            Ok(())
        })
        .on_window_event(|w, event| {
            if w.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
                w.app_handle().exit(0);
            }
        })
        .invoke_handler(tauri::generate_handler![snapshot, dispatch, open_chat])
        .run(tauri::generate_context!())
        .expect("Piko Messanger could not start");
}
