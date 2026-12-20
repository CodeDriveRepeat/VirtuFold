#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod virtualization;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_store::Builder::default().build())
        .invoke_handler(tauri::generate_handler![
            virtualization::probe_capabilities,
            virtualization::list_libvirt_domains
        ])
        .on_page_load(|_webview, payload| {
            eprintln!("[virtufold] WebView page loaded: {}", payload.url());
        })
        .run(tauri::generate_context!())
        .expect("failed to run VirtuFold preview");
}
