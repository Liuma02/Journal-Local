//! Native shell shared by the Windows and Android builds.
//!
//! All business logic and Supabase access lives in the shared React/TypeScript
//! frontend. The Rust side hosts the webview and the native plugins: the save
//! dialog and file writing used for reports and backups.
//! No Supabase secrets are compiled into this binary.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running TradeJournal");
}
