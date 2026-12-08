#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{AppHandle, Manager};

#[tauri::command]
fn configure_windows_agent(
    app: AppHandle,
    device_id: String,
    device_token: String,
    supabase_url: String,
    anon_key: String,
) -> Result<String, String> {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, device_id, device_token, supabase_url, anon_key);
        return Err("Automatic PC monitoring is currently supported by the Windows desktop installer only.".into());
    }

    #[cfg(target_os = "windows")]
    {
        use std::{fs::{self, OpenOptions}, process::{Command, Stdio}};
        use std::os::windows::process::CommandExt;

        let device_id = device_id.trim();
        let supabase_url = supabase_url.trim().trim_end_matches('/');
        let anon_key = anon_key.trim();
        if device_id.len() != 36 || !device_id.chars().all(|c| c.is_ascii_hexdigit() || c == '-') {
            return Err("The registered device ID is invalid.".into());
        }
        if !supabase_url.starts_with("https://") || !supabase_url.contains(".supabase.co") {
            return Err("The Supabase project URL is invalid.".into());
        }
        if !(anon_key.starts_with("sb_publishable_") || anon_key.starts_with("eyJ")) {
            return Err("The public Supabase key is invalid.".into());
        }
        if device_token.trim().len() < 32 {
            return Err("The device authentication token is invalid.".into());
        }

        let resource = app.path().resource_dir().map_err(|e| e.to_string())?
            .join("AnywherePC-Agent.exe");
        if !resource.is_file() {
            return Err("The Windows monitoring component is missing from this installer. Reinstall the latest complete Windows package.".into());
        }

        let app_data = app.path().app_local_data_dir().map_err(|e| e.to_string())?
            .join("AnywherePC");
        fs::create_dir_all(&app_data).map_err(|e| e.to_string())?;
        let agent = app_data.join("AnywherePC-Agent.exe");
        if !agent.is_file() || fs::metadata(&resource).map_err(|e| e.to_string())?.len()
            != fs::metadata(&agent).map_err(|e| e.to_string())?.len() {
            fs::copy(&resource, &agent).map_err(|e| e.to_string())?;
        }

        let log_path = app_data.join("agent.log");
        let stdout = OpenOptions::new().create(true).append(true).open(&log_path).map_err(|e| e.to_string())?;
        let stderr = stdout.try_clone().map_err(|e| e.to_string())?;
        let mut child = Command::new(&agent);
        child.env("SUPABASE_URL", supabase_url)
            .env("SUPABASE_ANON_KEY", anon_key)
            .env("ANYWHEREPC_DEVICE_ID", device_id)
            .env("ANYWHEREPC_DEVICE_TOKEN", device_token.trim())
            .env("ANYWHEREPC_INTERVAL", "60")
            .current_dir(&app_data)
            .stdout(Stdio::from(stdout))
            .stderr(Stdio::from(stderr))
            .creation_flags(0x08000000);
        child.spawn().map_err(|e| format!("Could not start the Windows monitoring agent: {e}"))?;

        // HKCU startup entry resumes the user-scoped agent at each Windows sign-in.
        let run_key = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
        let command_value = format!("\"{}\"", agent.display());
        let status = Command::new("reg.exe")
            .args(["add", run_key, "/v", "AnywherePCMonitoring", "/t", "REG_SZ", "/d", &command_value, "/f"])
            .creation_flags(0x08000000)
            .status().map_err(|e| format!("Agent started, but Windows startup registration failed: {e}"))?;
        if !status.success() {
            return Err("Agent started, but Windows refused to register automatic startup. Run AnywherePC as your Windows user and retry.".into());
        }
        Ok("Windows monitoring agent started. It is configured to resume automatically at your next Windows sign-in.".into())
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|_app, _argv, _cwd| {}))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![configure_windows_agent])
        .run(tauri::generate_context!())
        .expect("error while running AnywherePC desktop");
}
