use serde_json::{json, Value};
use std::io;
use tauri::{menu::{Menu, MenuItem}, tray::{TrayIconBuilder, MouseButton, MouseButtonState, TrayIconEvent}, Emitter, Manager};
use winreg::{enums::{HKEY_CURRENT_USER, KEY_READ, KEY_SET_VALUE}, RegKey};

const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const APPROVED: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
const NAME: &str = "Matcha";
fn startup_command() -> io::Result<String> {
    let exe = std::env::current_exe()?;
    Ok(format!("\"{}\" --tray", dunce::simplified(&exe).display()))
}
fn optional<T>(r: io::Result<T>) -> io::Result<Option<T>> {
    match r { Ok(v) => Ok(Some(v)), Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None), Err(e) => Err(e) }
}
fn registered() -> io::Result<bool> {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let cmd = startup_command()?;
    let value: Option<String> = optional(hkcu.open_subkey(RUN).and_then(|k| k.get_value(NAME)))?;
    if !value.is_some_and(|v| v.eq_ignore_ascii_case(&cmd)) { return Ok(false); }
    let flag = optional(hkcu.open_subkey(APPROVED).and_then(|k| k.get_raw_value(NAME)))?;
    Ok(!flag.is_some_and(|v| matches!(v.bytes.first(), Some(3 | 7))))
}
fn autostart(enable: bool) -> io::Result<()> {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let cmd = startup_command()?;
    if enable {
        let (key, _) = hkcu.create_subkey(RUN)?;
        key.set_value(NAME, &cmd)?;
        if let Some(k) = optional(hkcu.open_subkey_with_flags(APPROVED, KEY_SET_VALUE))? { optional(k.delete_value(NAME))?; }
    } else if let Some(key) = optional(hkcu.open_subkey_with_flags(RUN, KEY_READ | KEY_SET_VALUE))? {
        if optional(key.get_value::<String,_>(NAME))?.is_some_and(|v| v.eq_ignore_ascii_case(&cmd)) { optional(key.delete_value(NAME))?; }
    }
    Ok(())
}
pub fn behavior(_app: &tauri::AppHandle, cmd: &str, params: Option<&Value>) -> io::Result<Value> {
    if cmd == "launcher-behavior-set" {
        let patch = params.and_then(Value::as_object).filter(|p| !p.is_empty() &&
            p.iter().all(|(k,v)| matches!(k.as_str(),"autostart"|"closeToTray") && v.is_boolean()))
            .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "请指定启动器开关。"))?;
        if patch.get("closeToTray").and_then(Value::as_bool) == Some(false) {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "关闭窗口会收起到托盘，右键托盘图标可退出。"));
        }
        if let Some(enabled) = patch.get("autostart") { autostart(enabled.as_bool().unwrap())?; }
    }
    Ok(json!({"closeToTray":true,"autostart":registered()?}))
}
pub fn show(app: &tauri::AppHandle) {
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.show();
        let _ = main.unminimize();
        let _ = main.set_focus();
        let _ = main.emit_to("main", "matcha://window-visibility", serde_json::json!({"visible": true}));
    }
}
pub fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let open = MenuItem::with_id(app,"show","显示 Matcha",true,None::<&str>)?;
    let quit = MenuItem::with_id(app,"quit","退出",true,None::<&str>)?;
    let menu = Menu::with_items(app,&[&open,&quit])?;
    let mut tray = TrayIconBuilder::with_id("matcha").tooltip("Matcha").menu(&menu).show_menu_on_left_click(false);
    if let Some(icon) = app.default_window_icon() { tray = tray.icon(icon.clone()); }
    tray.on_menu_event(|app,e| match e.id.as_ref() { "show"=>show(app), "quit"=>app.exit(0), _=>{} })
        .on_tray_icon_event(|tray,e| if matches!(e,TrayIconEvent::Click{button:MouseButton::Left,button_state:MouseButtonState::Up,..}) {show(tray.app_handle())}).build(app)?;
    Ok(())
}

/// 零子进程微秒级原生心跳探针：用 Win32 ToolHelp 快照检测游戏进程、用 winreg 直读系统代理，
/// 彻底消除 Node 后台每 5~8 秒拉起 powershell.exe 与 reg.exe 的开销。
#[cfg(windows)]
pub fn native_heartbeat_probe() -> Value {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
    };

    let mut game_pids = Vec::new();
    let mut probe_ok = false;
    unsafe {
        if let Ok(snapshot) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) {
            probe_ok = true;
            let mut entry = PROCESSENTRY32W {
                dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
                ..Default::default()
            };
            if Process32FirstW(snapshot, &mut entry).is_ok() {
                loop {
                    let len = entry
                        .szExeFile
                        .iter()
                        .position(|&c| c == 0)
                        .unwrap_or(entry.szExeFile.len());
                    let raw = String::from_utf16_lossy(&entry.szExeFile[..len]);
                    let lower = raw.to_ascii_lowercase();
                    // 模糊匹配所有 left4dead2 变体（如 left4dead2_3dx.exe / vulkan / d3d9ex 等）与 L4D2Bridge*
                    if lower.ends_with(".exe")
                        && (lower.contains("left4dead2") || lower.contains("l4d2bridge"))
                    {
                        let stem = raw.strip_suffix(".exe").or_else(|| raw.strip_suffix(".EXE")).unwrap_or(&raw);
                        game_pids.push(json!({ "pid": entry.th32ProcessID, "name": stem }));
                    }
                    if Process32NextW(snapshot, &mut entry).is_err() {
                        break;
                    }
                }
            }
            let _ = CloseHandle(snapshot);
        }
    }

    let sys_proxy = (|| -> Option<String> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let key = hkcu
            .open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Internet Settings")
            .ok()?;
        let enabled: u32 = key.get_value("ProxyEnable").unwrap_or(0);
        if enabled != 1 {
            return Some(String::new());
        }
        let srv: String = key.get_value("ProxyServer").unwrap_or_default();
        Some(srv)
    })();

    json!({
        "ok": probe_ok,
        "gamePids": game_pids,
        "sysProxy": sys_proxy,
    })
}

#[cfg(not(windows))]
pub fn native_heartbeat_probe() -> Value {
    json!({ "ok": false })
}
