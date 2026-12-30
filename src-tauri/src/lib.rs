//! Mabode desktop shell. The web front end does everything visible; this side owns the file system:
//! project files, drafts, recent projects and version history (docs/DESIGN.md §3.1).

mod library;
#[cfg(target_os = "macos")]
mod pointer_lock;
mod project;

use base64::Engine;
use project::{RecentEntry, VersionEntry};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};

/// Files the OS asked us to open before the front end was listening.
#[derive(Default)]
struct StartupFiles(Mutex<Vec<String>>);

/// Set once the front end has saved and asked to quit, so that exit goes through.
#[derive(Default)]
struct Quitting(AtomicBool);

/// The front end has saved the open project: quit now.
#[tauri::command]
fn quit(app: AppHandle, quitting: State<'_, Quitting>) {
    quitting.0.store(true, Ordering::SeqCst);
    app.exit(0);
}

fn data_dir(app: &AppHandle, sub: &str) -> Result<PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join(sub))
}

fn recent_file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_config_dir().map_err(|e| e.to_string())?.join("recent.json"))
}

#[tauri::command]
fn take_startup_files(state: State<'_, StartupFiles>) -> Vec<String> {
    std::mem::take(&mut *state.0.lock().unwrap())
}

/// Imported model files, by content hash.
fn model_dir(app: &AppHandle) -> Result<PathBuf, String> {
    data_dir(app, "library/mine/models")
}

/// Floor plan images to trace over, by content hash.
fn underlay_dir(app: &AppHandle) -> Result<PathBuf, String> {
    data_dir(app, "library/mine/underlays")
}

#[tauri::command]
async fn project_save(app: AppHandle, path: String, project_id: String, json: String, thumbnail: Option<String>, models: Option<Vec<String>>, underlays: Option<Vec<String>>) -> Result<(), String> {
    project::check_id(&project_id)?;
    let png = thumbnail
        .as_deref()
        .and_then(|t| t.strip_prefix("data:image/png;base64,"))
        .and_then(|b64| base64::engine::general_purpose::STANDARD.decode(b64).ok())
        // No new picture (the view was not drawn yet): keep the one the home already has.
        .or_else(|| project::peek_project(Path::new(&path)).ok().and_then(|(_, png)| png));
    let (models, underlays) = (models.unwrap_or_default(), underlays.unwrap_or_default());
    let carry = [
        project::Carry { kind: project::MODELS, hashes: &models, dir: &model_dir(&app)? },
        project::Carry { kind: project::UNDERLAYS, hashes: &underlays, dir: &underlay_dir(&app)? },
    ];
    project::write_project_with(Path::new(&path), &json, png.as_deref(), &carry)?;
    // History is best effort: a failure here must not fail the save.
    let _ = project::history_record(&data_dir(&app, "history")?.join(&project_id), &json, project::now_ms());
    Ok(())
}

#[tauri::command]
async fn project_read(app: AppHandle, path: String) -> Result<String, String> {
    let json = project::read_project(Path::new(&path))?;
    // Models are best effort: the project still opens (with boxes) if they cannot be copied.
    if let Err(e) = project::extract_models(Path::new(&path), &model_dir(&app)?) {
        eprintln!("Copying models from {path}: {e}");
    }
    // So is the plan image: without it the project opens without the image.
    if let Err(e) = project::extract_underlays(Path::new(&path), &underlay_dir(&app)?) {
        eprintln!("Copying plan images from {path}: {e}");
    }
    Ok(json)
}

/// Stores an imported model. The bytes arrive as the raw request body, the hash in a header.
#[tauri::command]
async fn model_put(app: AppHandle, request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected the model file as raw bytes".into());
    };
    let hash = request.headers().get("x-model-hash").and_then(|h| h.to_str().ok()).ok_or("missing model hash")?;
    project::put_model(&model_dir(&app)?, hash, bytes)
}

/// Writes an exported image, PDF or spreadsheet where the user chose in the Save dialog.
/// The bytes arrive as the raw request body, the path in a header.
#[tauri::command]
async fn export_write(request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected the file as raw bytes".into());
    };
    let path = request.headers().get("x-path").and_then(|h| h.to_str().ok()).ok_or("missing path")?;
    let path = percent_decode(path)?;
    project::write_export(Path::new(&path), bytes)
}

fn percent_decode(s: &str) -> Result<String, String> {
    let mut out = Vec::with_capacity(s.len());
    let b = s.as_bytes();
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            let hex = std::str::from_utf8(&b[i + 1..i + 3]).map_err(|e| e.to_string())?;
            out.push(u8::from_str_radix(hex, 16).map_err(|e| e.to_string())?);
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8(out).map_err(|e| e.to_string())
}

/// Stores a floor plan image (a JPEG). The bytes arrive as the raw request body, the hash in a header.
#[tauri::command]
async fn underlay_put(app: AppHandle, request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected the image as raw bytes".into());
    };
    let hash = request.headers().get("x-underlay-hash").and_then(|h| h.to_str().ok()).ok_or("missing image hash")?;
    project::put_underlay(&underlay_dir(&app)?, hash, bytes)
}

#[tauri::command]
async fn underlay_get(app: AppHandle, hash: String) -> Result<tauri::ipc::Response, String> {
    Ok(tauri::ipc::Response::new(project::get_underlay(&underlay_dir(&app)?, &hash)?))
}

#[tauri::command]
async fn model_get(app: AppHandle, hash: String) -> Result<tauri::ipc::Response, String> {
    Ok(tauri::ipc::Response::new(project::get_model(&model_dir(&app)?, &hash)?))
}

#[tauri::command]
async fn draft_path(app: AppHandle, project_id: String) -> Result<String, String> {
    project::check_id(&project_id)?;
    let dir = data_dir(&app, "drafts")?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(format!("{project_id}.mabode")).to_string_lossy().into_owned())
}

#[tauri::command]
async fn is_draft(app: AppHandle, path: String) -> Result<bool, String> {
    Ok(project::is_inside(Path::new(&path), &data_dir(&app, "drafts")?))
}

/// Removes a draft once the user has saved the project under a name. Only ever touches drafts.
#[tauri::command]
async fn draft_discard(app: AppHandle, path: String) -> Result<(), String> {
    let p = Path::new(&path);
    project::check_project_path(p)?;
    if !project::is_inside(p, &data_dir(&app, "drafts")?) {
        return Err("not a draft".into());
    }
    std::fs::remove_file(p).map_err(|e| e.to_string())
}

#[tauri::command]
async fn recent_list(app: AppHandle) -> Result<Vec<RecentEntry>, String> {
    let list = project::recent_read(&recent_file(&app)?);
    Ok(list.into_iter().filter(|r| Path::new(&r.path).exists()).collect())
}

/// The home page: every draft and named project, with names and pictures.
#[tauri::command]
async fn homes_list(app: AppHandle) -> Result<Vec<project::HomeEntry>, String> {
    let recent = project::recent_read(&recent_file(&app)?);
    Ok(project::homes_list(&data_dir(&app, "drafts")?, &recent))
}

/// Deletes a draft from the home page: it is moved aside, so Undo can put it back. Returns where it went.
#[tauri::command]
async fn home_delete(app: AppHandle, path: String) -> Result<String, String> {
    let dest = project::draft_delete(Path::new(&path), &data_dir(&app, "drafts")?, &data_dir(&app, "deleted")?)?;
    let _ = project::recent_forget(&recent_file(&app)?, &path);
    Ok(dest.to_string_lossy().into_owned())
}

#[tauri::command]
async fn home_restore(app: AppHandle, from: String, to: String) -> Result<(), String> {
    project::draft_restore(Path::new(&from), Path::new(&to), &data_dir(&app, "drafts")?, &data_dir(&app, "deleted")?)
}

/// Takes a named project off the home page (and the recent list). The file stays where it is.
#[tauri::command]
async fn home_forget(app: AppHandle, path: String) -> Result<(), String> {
    project::recent_forget(&recent_file(&app)?, &path)
}

#[tauri::command]
async fn recent_add(app: AppHandle, path: String, name: String) -> Result<(), String> {
    project::check_project_path(Path::new(&path))?;
    project::recent_add(&recent_file(&app)?, &path, &name, project::now_ms())
}

#[tauri::command]
async fn history_list(app: AppHandle, project_id: String) -> Result<Vec<VersionEntry>, String> {
    project::check_id(&project_id)?;
    Ok(project::history_list(&data_dir(&app, "history")?.join(project_id)))
}

#[tauri::command]
async fn history_read(app: AppHandle, project_id: String, file: String) -> Result<String, String> {
    project::check_id(&project_id)?;
    project::history_read(&data_dir(&app, "history")?.join(project_id), &file)
}

/// The library index, opened once at startup.
struct Library(Mutex<rusqlite::Connection>);

fn now_i64() -> i64 {
    project::now_ms() as i64
}

#[tauri::command]
async fn library_sync(lib: State<'_, Library>, items: Vec<library::LibItem>, synonyms: HashMap<String, Vec<String>>, version: String) -> Result<bool, String> {
    library::sync(&mut lib.0.lock().unwrap(), &items, &synonyms, &version)
}

#[tauri::command]
async fn library_search(lib: State<'_, Library>, query: String, filters: library::Filters) -> Result<Vec<String>, String> {
    library::search(&lib.0.lock().unwrap(), &query, &filters)
}

#[tauri::command]
async fn library_favourites(lib: State<'_, Library>) -> Result<Vec<String>, String> {
    library::list(&lib.0.lock().unwrap(), "favourites")
}

#[tauri::command]
async fn library_set_favourite(lib: State<'_, Library>, id: String, on: bool) -> Result<(), String> {
    library::set_favourite(&lib.0.lock().unwrap(), &id, on, now_i64())
}

#[tauri::command]
async fn library_recents(lib: State<'_, Library>) -> Result<Vec<String>, String> {
    library::list(&lib.0.lock().unwrap(), "recents")
}

#[tauri::command]
async fn library_add_recent(lib: State<'_, Library>, id: String) -> Result<(), String> {
    library::add_recent(&lib.0.lock().unwrap(), &id, now_i64())
}

#[tauri::command]
async fn library_mine_list(lib: State<'_, Library>) -> Result<Vec<String>, String> {
    library::mine_list(&lib.0.lock().unwrap())
}

#[tauri::command]
async fn library_mine_save(lib: State<'_, Library>, item: library::LibItem, json: String) -> Result<(), String> {
    library::mine_put(&mut lib.0.lock().unwrap(), &item, &json, now_i64())
}

#[tauri::command]
async fn library_mine_delete(lib: State<'_, Library>, id: String) -> Result<(), String> {
    library::mine_delete(&lib.0.lock().unwrap(), &id)
}

fn project_args() -> Vec<String> {
    std::env::args()
        .skip(1)
        .filter(|a| a.to_lowercase().ends_with(".mabode"))
        .collect()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        // Windows and Linux pass double-clicked files as arguments.
        .manage(StartupFiles(Mutex::new(project_args())))
        .manage(Quitting::default())
        .setup(|app| {
            // library/ holds the index plus downloaded catalog models, the user's models and plan images, and thumbnails.
            let dir = app.path().app_data_dir()?.join("library");
            for sub in ["catalog", "mine", "mine/models", "mine/underlays", "thumbs"] {
                std::fs::create_dir_all(dir.join(sub))?;
            }
            let conn = library::open(&dir.join("index.sqlite"))?;
            app.manage(Library(Mutex::new(conn)));
            // Looking around in Walk view. Without it the app still works, so a failure is no reason to stop.
            #[cfg(target_os = "macos")]
            if let Some(window) = app.get_webview_window("main") {
                // SAFETY: `inner` is the window's WKWebView, and this runs on the main thread.
                let _ = window.with_webview(|w| unsafe { pointer_lock::install(w.inner()) });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            take_startup_files,
            quit,
            project_save,
            project_read,
            draft_path,
            is_draft,
            draft_discard,
            recent_list,
            recent_add,
            homes_list,
            home_delete,
            home_restore,
            home_forget,
            history_list,
            history_read,
            library_sync,
            library_search,
            library_favourites,
            library_set_favourite,
            library_recents,
            library_add_recent,
            library_mine_list,
            library_mine_save,
            library_mine_delete,
            model_put,
            model_get,
            underlay_put,
            underlay_get,
            export_write
        ])
        .build(tauri::generate_context!())
        .expect("error while building Mabode")
        .run(|_app, _event| {
            // Quitting (menu, Dock, last window): hold the exit until the front end has saved the
            // last second of work and calls `quit`. If it does not answer, quit anyway.
            if let tauri::RunEvent::ExitRequested { code: None, api, .. } = &_event {
                if !_app.state::<Quitting>().0.load(Ordering::SeqCst) && _app.get_webview_window("main").is_some() {
                    api.prevent_exit();
                    let _ = _app.emit("quit-requested", ());
                    let handle = _app.clone();
                    std::thread::spawn(move || {
                        std::thread::sleep(Duration::from_secs(5));
                        handle.state::<Quitting>().0.store(true, Ordering::SeqCst);
                        handle.exit(0);
                    });
                }
            }
            // macOS delivers double-clicked files as an event instead.
            #[cfg(any(target_os = "macos", target_os = "ios"))]
            if let tauri::RunEvent::Opened { urls } = _event {
                let files: Vec<String> = urls
                    .into_iter()
                    .filter_map(|u| u.to_file_path().ok())
                    .map(|p| p.to_string_lossy().into_owned())
                    .collect();
                _app.state::<StartupFiles>().0.lock().unwrap().extend(files.clone());
                let _ = _app.emit("open-files", files);
            }
        });
}
