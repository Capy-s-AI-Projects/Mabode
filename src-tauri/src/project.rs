//! `.mabode` project files and the small bits of app data around them (docs/DESIGN.md §3.1).
//!
//! A project file is a zip: `project.json` (the document) and `thumbnail.png`. Saves are atomic:
//! the new file is written next to the old one and renamed over it, so a crash can never leave a
//! half-written project. Imported models the project uses travel inside it as `models/<hash>.glb`,
//! and floor plan images traced over as `underlay/<hash>.jpg`, so a project opened on another
//! computer brings them along.

use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use zip::write::SimpleFileOptions;
use zip::CompressionMethod;

pub const PROJECT_JSON: &str = "project.json";
pub const THUMBNAIL: &str = "thumbnail.png";
/** Keep at most this many versions of each project's document. */
pub const HISTORY_KEEP: usize = 30;
/** A new history version is kept when the newest is older than this. */
pub const HISTORY_INTERVAL_MS: u128 = 5 * 60 * 1000;
pub const RECENT_KEEP: usize = 12;

pub type Result<T> = std::result::Result<T, String>;

fn err<E: std::fmt::Display>(context: &str) -> impl Fn(E) -> String + '_ {
    move |e| format!("{context}: {e}")
}

pub fn now_ms() -> u128 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0)
}

/// Only `.mabode` files are read or written through the app's commands.
pub fn check_project_path(path: &Path) -> Result<()> {
    let ok = path.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("mabode"));
    if ok && path.is_absolute() {
        Ok(())
    } else {
        Err(format!("not a .mabode file path: {}", path.display()))
    }
}

/// Project ids become folder names, so only allow plain characters.
pub fn check_id(id: &str) -> Result<()> {
    if !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
        Ok(())
    } else {
        Err("invalid project id".into())
    }
}

/// Model files are named by the SHA-256 of their contents.
pub fn check_hash(hash: &str) -> Result<()> {
    if hash.len() == 64 && hash.chars().all(|c| c.is_ascii_digit() || ('a'..='f').contains(&c)) {
        Ok(())
    } else {
        Err("invalid model id".into())
    }
}

/// A kind of file a project carries inside it, named by the SHA-256 of its contents: imported
/// models (`models/<hash>.glb`) and floor plan images to trace over (`underlay/<hash>.jpg`).
#[derive(Clone, Copy, Debug)]
pub struct Embedded {
    pub folder: &'static str,
    pub ext: &'static str,
    /// What it is called in error messages.
    pub what: &'static str,
}

pub const MODELS: Embedded = Embedded { folder: "models/", ext: "glb", what: "model" };
pub const UNDERLAYS: Embedded = Embedded { folder: "underlay/", ext: "jpg", what: "plan image" };

impl Embedded {
    /// Its name inside the project file.
    pub fn entry(&self, hash: &str) -> String {
        format!("{}{hash}.{}", self.folder, self.ext)
    }
    /// Its name in the library folder.
    pub fn file(&self, hash: &str) -> String {
        format!("{hash}.{}", self.ext)
    }
}

/// Embedded files to write into a project: their kind, their hashes, and the library folder they
/// are read from.
pub struct Carry<'a> {
    pub kind: Embedded,
    pub hashes: &'a [String],
    pub dir: &'a Path,
}

#[cfg(test)]
pub fn write_project(path: &Path, json: &str, thumbnail_png: Option<&[u8]>) -> Result<()> {
    write_project_with(path, json, thumbnail_png, &[])
}

#[cfg(test)]
pub fn write_project_with_models(path: &Path, json: &str, thumbnail_png: Option<&[u8]>, models: &[String], model_dir: &Path) -> Result<()> {
    write_project_with(path, json, thumbnail_png, &[Carry { kind: MODELS, hashes: models, dir: model_dir }])
}

/// Writes a project with the files it carries. Each is read from its library folder or, failing
/// that, carried over from the file being replaced.
pub fn write_project_with(path: &Path, json: &str, thumbnail_png: Option<&[u8]>, carry: &[Carry]) -> Result<()> {
    check_project_path(path)?;
    let dir = path.parent().ok_or("invalid path")?;
    fs::create_dir_all(dir).map_err(err("creating folder"))?;
    let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("project");
    let tmp = dir.join(format!(".{name}.{}.tmp", now_ms()));

    let write = || -> Result<()> {
        let file = fs::File::create(&tmp).map_err(err("creating file"))?;
        let mut zip = zip::ZipWriter::new(file);
        let deflated = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        zip.start_file(PROJECT_JSON, deflated).map_err(err("writing project"))?;
        zip.write_all(json.as_bytes()).map_err(err("writing project"))?;
        if let Some(png) = thumbnail_png {
            // PNGs are already compressed.
            let stored = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
            zip.start_file(THUMBNAIL, stored).map_err(err("writing thumbnail"))?;
            zip.write_all(png).map_err(err("writing thumbnail"))?;
        }
        let mut old = fs::File::open(path).ok().and_then(|f| zip::ZipArchive::new(f).ok());
        // GLBs (meshopt) and JPEGs are already compressed, so they are stored as they are:
        // compressing them again on every autosave only made saves slow.
        let stored = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
        let mut written = std::collections::HashSet::new();
        for c in carry {
            let what = format!("writing {}", c.kind.what);
            for hash in c.hashes {
                check_hash(hash)?;
                let name = c.kind.entry(hash);
                if !written.insert(name.clone()) {
                    continue;
                }
                if let Ok(mut src) = fs::File::open(c.dir.join(c.kind.file(hash))) {
                    zip.start_file(&name, stored).map_err(err(&what))?;
                    std::io::copy(&mut src, &mut zip).map_err(err(&what))?;
                } else if let Some(mut entry) = old.as_mut().and_then(|z| z.by_name(&name).ok()) {
                    zip.start_file(&name, stored).map_err(err(&what))?;
                    std::io::copy(&mut entry, &mut zip).map_err(err(&what))?;
                }
            }
        }
        let file = zip.finish().map_err(err("finishing file"))?;
        file.sync_all().map_err(err("flushing file"))?;
        Ok(())
    };
    if let Err(e) = write().and_then(|_| fs::rename(&tmp, path).map_err(err("replacing file"))) {
        let _ = fs::remove_file(&tmp);
        return Err(e);
    }
    Ok(())
}

pub fn read_project(path: &Path) -> Result<String> {
    check_project_path(path)?;
    let file = fs::File::open(path).map_err(err("opening file"))?;
    let mut zip = zip::ZipArchive::new(file).map_err(|_| "this file is not a Mabode project".to_string())?;
    let mut entry = zip.by_name(PROJECT_JSON).map_err(|_| "this file has no project data".to_string())?;
    let mut json = String::new();
    entry.read_to_string(&mut json).map_err(err("reading project"))?;
    Ok(json)
}

/// Copies the models inside a project file into the library, skipping ones already there.
/// Returns how many were added.
pub fn extract_models(path: &Path, model_dir: &Path) -> Result<usize> {
    extract_embedded(path, MODELS, model_dir)
}

/// Copies the floor plan images inside a project file into the library, as for models.
pub fn extract_underlays(path: &Path, dir: &Path) -> Result<usize> {
    extract_embedded(path, UNDERLAYS, dir)
}

fn extract_embedded(path: &Path, kind: Embedded, dest_dir: &Path) -> Result<usize> {
    check_project_path(path)?;
    let file = fs::File::open(path).map_err(err("opening file"))?;
    let mut zip = zip::ZipArchive::new(file).map_err(|_| "this file is not a Mabode project".to_string())?;
    let names: Vec<String> = zip.file_names().filter_map(|n| n.ok()).filter(|n| n.starts_with(kind.folder)).map(|n| n.into_owned()).collect();
    let what = format!("writing {}", kind.what);
    let mut added = 0;
    for name in names {
        let Some(hash) = name.strip_prefix(kind.folder).and_then(|n| n.strip_suffix(&format!(".{}", kind.ext))) else { continue };
        if check_hash(hash).is_err() {
            continue;
        }
        let dest = dest_dir.join(kind.file(hash));
        if dest.exists() {
            continue;
        }
        fs::create_dir_all(dest_dir).map_err(err("creating library folder"))?;
        let tmp = dest_dir.join(format!(".{hash}.{}.tmp", now_ms()));
        let mut entry = zip.by_name(&name).map_err(err(&what))?;
        let copy = (|| -> Result<()> {
            let mut out = fs::File::create(&tmp).map_err(err(&what))?;
            std::io::copy(&mut entry, &mut out).map_err(err(&what))?;
            out.sync_all().map_err(err(&what))?;
            fs::rename(&tmp, &dest).map_err(err(&what))
        })();
        if let Err(e) = copy {
            let _ = fs::remove_file(&tmp);
            return Err(e);
        }
        added += 1;
    }
    Ok(added)
}

/// Stores a model file in the library under its hash (atomically; an existing file is kept).
pub fn put_model(model_dir: &Path, hash: &str, bytes: &[u8]) -> Result<()> {
    if bytes.len() < 12 || &bytes[0..4] != b"glTF" {
        return Err("not a GLB file".into());
    }
    put_embedded(MODELS, model_dir, hash, bytes)
}

/// Stores a floor plan image (a JPEG, prepared by the front end) in the library under its hash.
pub fn put_underlay(dir: &Path, hash: &str, bytes: &[u8]) -> Result<()> {
    if bytes.len() < 4 || bytes[0..3] != [0xFF, 0xD8, 0xFF] {
        return Err("not a JPEG image".into());
    }
    put_embedded(UNDERLAYS, dir, hash, bytes)
}

fn put_embedded(kind: Embedded, dir: &Path, hash: &str, bytes: &[u8]) -> Result<()> {
    check_hash(hash)?;
    let dest = dir.join(kind.file(hash));
    if dest.exists() {
        return Ok(());
    }
    fs::create_dir_all(dir).map_err(err("creating library folder"))?;
    let tmp = dir.join(format!(".{hash}.{}.tmp", now_ms()));
    if let Err(e) = fs::write(&tmp, bytes).and_then(|_| fs::rename(&tmp, &dest)) {
        let _ = fs::remove_file(&tmp);
        return Err(format!("saving {}: {e}", kind.what));
    }
    Ok(())
}

/// Exports go only where the user chose, as one of the kinds the app makes, written atomically.
pub fn write_export(path: &Path, bytes: &[u8]) -> Result<()> {
    let ext = path.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase());
    if !path.is_absolute() || !matches!(ext.as_deref(), Some("png" | "pdf" | "csv")) {
        return Err(format!("cannot export to {}", path.display()));
    }
    let dir = path.parent().ok_or("invalid path")?;
    let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("export");
    let tmp = dir.join(format!(".{name}.{}.tmp", now_ms()));
    if let Err(e) = fs::write(&tmp, bytes).and_then(|_| fs::rename(&tmp, path)) {
        let _ = fs::remove_file(&tmp);
        return Err(format!("saving {}: {e}", path.display()));
    }
    Ok(())
}

pub fn get_model(model_dir: &Path, hash: &str) -> Result<Vec<u8>> {
    check_hash(hash)?;
    fs::read(model_dir.join(MODELS.file(hash))).map_err(err("reading model"))
}

pub fn get_underlay(dir: &Path, hash: &str) -> Result<Vec<u8>> {
    check_hash(hash)?;
    fs::read(dir.join(UNDERLAYS.file(hash))).map_err(err("reading plan image"))
}

// History -----------------------------------------------------------------------------------------

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct VersionEntry {
    pub file: String,
    pub saved_at: u64,
}

pub fn history_list(dir: &Path) -> Vec<VersionEntry> {
    let mut list: Vec<VersionEntry> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            let ms = name.strip_suffix(".json")?.parse::<u64>().ok()?;
            Some(VersionEntry { file: name, saved_at: ms })
        })
        .collect();
    list.sort_by(|a, b| b.saved_at.cmp(&a.saved_at));
    list
}

/// Keeps a copy of the document if the newest copy is old enough, and trims the oldest.
pub fn history_record(dir: &Path, json: &str, now: u128) -> Result<()> {
    let list = history_list(dir);
    if let Some(newest) = list.first() {
        if now.saturating_sub(newest.saved_at as u128) < HISTORY_INTERVAL_MS {
            return Ok(());
        }
    }
    fs::create_dir_all(dir).map_err(err("creating history folder"))?;
    fs::write(dir.join(format!("{now}.json")), json).map_err(err("writing history"))?;
    for old in history_list(dir).into_iter().skip(HISTORY_KEEP) {
        let _ = fs::remove_file(dir.join(old.file));
    }
    Ok(())
}

pub fn history_read(dir: &Path, file: &str) -> Result<String> {
    let valid = file.strip_suffix(".json").is_some_and(|n| !n.is_empty() && n.chars().all(|c| c.is_ascii_digit()));
    if !valid {
        return Err("invalid version".into());
    }
    fs::read_to_string(dir.join(file)).map_err(err("reading version"))
}

// Recent projects ---------------------------------------------------------------------------------

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RecentEntry {
    pub path: String,
    pub name: String,
    pub opened_at: u64,
}

pub fn recent_read(file: &Path) -> Vec<RecentEntry> {
    fs::read_to_string(file).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}

pub fn recent_add(file: &Path, path: &str, name: &str, now: u128) -> Result<()> {
    let mut list = recent_read(file);
    list.retain(|r| r.path != path);
    list.insert(0, RecentEntry { path: path.into(), name: name.into(), opened_at: now as u64 });
    list.truncate(RECENT_KEEP);
    if let Some(dir) = file.parent() {
        fs::create_dir_all(dir).map_err(err("creating settings folder"))?;
    }
    let json = serde_json::to_string_pretty(&list).map_err(err("saving recent projects"))?;
    fs::write(file, json).map_err(err("saving recent projects"))
}

/// Takes a project off the recent list (the file itself stays where it is).
pub fn recent_forget(file: &Path, path: &str) -> Result<()> {
    let mut list = recent_read(file);
    let before = list.len();
    list.retain(|r| r.path != path);
    if list.len() == before {
        return Ok(());
    }
    let json = serde_json::to_string_pretty(&list).map_err(err("saving recent projects"))?;
    fs::write(file, json).map_err(err("saving recent projects"))
}

// The home page ---------------------------------------------------------------------------------

/// One home on the home page: a draft (saved by itself in app data) or a named file.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HomeEntry {
    pub path: String,
    pub name: String,
    pub modified_at: u64,
    pub draft: bool,
    /// The home's picture as a `data:image/png;base64,…` URL, when it has one.
    pub thumbnail: Option<String>,
}

/// A project's name and picture, read without its models or the rest of the document.
pub fn peek_project(path: &Path) -> Result<(String, Option<Vec<u8>>)> {
    let json = read_project(path)?;
    let name = serde_json::from_str::<serde_json::Value>(&json)
        .ok()
        .and_then(|v| v.get("name").and_then(|n| n.as_str()).map(|n| n.trim().to_string()))
        .filter(|n| !n.is_empty())
        .unwrap_or_else(|| "Untitled home".into());
    let file = fs::File::open(path).map_err(err("opening file"))?;
    let mut zip = zip::ZipArchive::new(file).map_err(|_| "this file is not a Mabode project".to_string())?;
    let thumb = match zip.by_name(THUMBNAIL) {
        Ok(mut entry) => {
            let mut png = Vec::new();
            entry.read_to_end(&mut png).ok().map(|_| png)
        }
        Err(_) => None,
    };
    Ok((name, thumb))
}

/// Every home: the drafts, then the named files on the recent list that still exist; newest first.
/// Files that cannot be read are left out.
pub fn homes_list(drafts: &Path, recent: &[RecentEntry]) -> Vec<HomeEntry> {
    use base64::Engine;
    let mut paths: Vec<(PathBuf, bool)> = Vec::new();
    if let Ok(dir) = fs::read_dir(drafts) {
        for e in dir.flatten() {
            let p = e.path();
            if p.extension().is_some_and(|x| x == "mabode") {
                paths.push((p, true));
            }
        }
    }
    for r in recent {
        let p = PathBuf::from(&r.path);
        if p.exists() && !paths.iter().any(|(q, _)| q == &p) {
            let draft = is_inside(&p, drafts);
            paths.push((p, draft));
        }
    }
    let mut out: Vec<HomeEntry> = paths
        .into_iter()
        .filter_map(|(p, draft)| {
            let modified = fs::metadata(&p).ok()?.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_millis() as u64;
            let (name, png) = peek_project(&p).ok()?;
            let thumbnail = png.map(|b| format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(b)));
            Some(HomeEntry { path: p.to_string_lossy().into_owned(), name, modified_at: modified, draft, thumbnail })
        })
        .collect();
    out.sort_by(|a, b| b.modified_at.cmp(&a.modified_at));
    out
}

/// How many deleted drafts are kept (so a delete can be undone); older ones go for good.
pub const DELETED_KEEP: usize = 20;

/// Moves a draft out of the drafts folder into `deleted`, so it can be put back. Returns its new path.
pub fn draft_delete(path: &Path, drafts: &Path, deleted: &Path) -> Result<PathBuf> {
    check_project_path(path)?;
    if !is_inside(path, drafts) {
        return Err("not a draft".into());
    }
    fs::create_dir_all(deleted).map_err(err("creating folder"))?;
    let dest = deleted.join(path.file_name().ok_or("no file name")?);
    fs::rename(path, &dest).map_err(err("deleting"))?;
    // Keep the newest few.
    let mut old: Vec<(SystemTime, PathBuf)> = fs::read_dir(deleted)
        .map(|d| d.flatten().filter_map(|e| Some((e.metadata().ok()?.modified().ok()?, e.path()))).collect())
        .unwrap_or_default();
    old.sort_by(|a, b| b.0.cmp(&a.0));
    for (_, p) in old.into_iter().skip(DELETED_KEEP) {
        let _ = fs::remove_file(p);
    }
    Ok(dest)
}

/// Puts a deleted draft back where it was.
pub fn draft_restore(from: &Path, to: &Path, drafts: &Path, deleted: &Path) -> Result<()> {
    check_project_path(from)?;
    check_project_path(to)?;
    if !is_inside(from, deleted) || !is_inside(to, drafts) {
        return Err("not a deleted draft".into());
    }
    fs::create_dir_all(drafts).map_err(err("creating folder"))?;
    fs::rename(from, to).map_err(err("putting back"))
}

/// Is `path` inside `dir`? Compared after resolving `..` and links where the files exist.
pub fn is_inside(path: &Path, dir: &Path) -> bool {
    let canon = |p: &Path| fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
    let parent: PathBuf = path.parent().map(canon).unwrap_or_default();
    parent.starts_with(canon(dir))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_a_project_and_replaces_it_atomically() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("home.mabode");
        write_project(&path, r#"{"a":1}"#, Some(&[1, 2, 3])).unwrap();
        write_project(&path, r#"{"a":2}"#, None).unwrap();
        assert_eq!(read_project(&path).unwrap(), r#"{"a":2}"#);
        // No temporary files left behind.
        let names: Vec<_> = fs::read_dir(dir.path()).unwrap().flatten().map(|e| e.file_name()).collect();
        assert_eq!(names.len(), 1);
    }

    #[test]
    fn lists_homes_newest_first_with_their_names_and_pictures() {
        let dir = tempfile::tempdir().unwrap();
        let drafts = dir.path().join("drafts");
        fs::create_dir_all(&drafts).unwrap();
        write_project(&drafts.join("a.mabode"), r#"{"name":"Flat"}"#, Some(&[137, 80])).unwrap();
        std::thread::sleep(std::time::Duration::from_millis(20));
        let named = dir.path().join("Cottage.mabode");
        write_project(&named, r#"{"name":"Cottage"}"#, None).unwrap();
        // Not a project: left out.
        fs::write(drafts.join("broken.mabode"), "nope").unwrap();
        let recent = vec![
            RecentEntry { path: named.to_string_lossy().into(), name: "Old name".into(), opened_at: 1 },
            RecentEntry { path: dir.path().join("gone.mabode").to_string_lossy().into(), name: "Gone".into(), opened_at: 2 },
        ];
        let homes = homes_list(&drafts, &recent);
        assert_eq!(homes.iter().map(|h| h.name.as_str()).collect::<Vec<_>>(), ["Cottage", "Flat"]);
        assert!(!homes[0].draft && homes[1].draft);
        assert!(homes[1].thumbnail.as_deref().unwrap().starts_with("data:image/png;base64,"));
        assert!(homes[0].thumbnail.is_none());
    }

    #[test]
    fn deleting_a_draft_can_be_undone_and_never_touches_other_files() {
        let dir = tempfile::tempdir().unwrap();
        let drafts = dir.path().join("drafts");
        let deleted = dir.path().join("deleted");
        fs::create_dir_all(&drafts).unwrap();
        let home = drafts.join("a.mabode");
        write_project(&home, r#"{"name":"Flat"}"#, None).unwrap();
        let moved = draft_delete(&home, &drafts, &deleted).unwrap();
        assert!(!home.exists() && moved.exists());
        draft_restore(&moved, &home, &drafts, &deleted).unwrap();
        assert!(home.exists());
        let elsewhere = dir.path().join("mine.mabode");
        write_project(&elsewhere, "{}", None).unwrap();
        assert!(draft_delete(&elsewhere, &drafts, &deleted).is_err());
        assert!(elsewhere.exists());
    }

    #[test]
    fn refuses_other_file_types() {
        assert!(write_project(Path::new("/tmp/x.txt"), "{}", None).is_err());
        assert!(read_project(Path::new("relative.mabode")).is_err());
    }

    #[test]
    fn rejects_files_that_are_not_projects() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("fake.mabode");
        fs::write(&path, "hello").unwrap();
        assert!(read_project(&path).is_err());
    }

    #[test]
    fn history_keeps_spaced_out_versions_and_trims() {
        let dir = tempfile::tempdir().unwrap();
        let h = dir.path().join("h");
        history_record(&h, "1", 1_000).unwrap();
        history_record(&h, "2", 2_000).unwrap(); // too soon: skipped
        assert_eq!(history_list(&h).len(), 1);
        for i in 1..=40u128 {
            history_record(&h, "x", 1_000 + i * HISTORY_INTERVAL_MS).unwrap();
        }
        assert_eq!(history_list(&h).len(), HISTORY_KEEP);
        assert!(history_read(&h, "../secret.json").is_err());
    }

    #[test]
    fn recent_list_dedupes_and_orders_newest_first() {
        let dir = tempfile::tempdir().unwrap();
        let f = dir.path().join("recent.json");
        recent_add(&f, "/a.mabode", "A", 1).unwrap();
        recent_add(&f, "/b.mabode", "B", 2).unwrap();
        recent_add(&f, "/a.mabode", "A2", 3).unwrap();
        let list = recent_read(&f);
        assert_eq!(list.iter().map(|r| r.name.as_str()).collect::<Vec<_>>(), ["A2", "B"]);
    }

    #[test]
    fn models_travel_inside_the_project() {
        let dir = tempfile::tempdir().unwrap();
        let lib = dir.path().join("lib");
        let other = dir.path().join("other-machine");
        let hash = "a".repeat(64);
        let glb = b"glTF\x02\0\0\0 some model bytes".to_vec();
        put_model(&lib, &hash, &glb).unwrap();
        assert!(put_model(&lib, "../evil", &glb).is_err());
        assert!(put_model(&lib, &"b".repeat(64), b"not a model").is_err());

        let path = dir.path().join("home.mabode");
        write_project_with_models(&path, "{}", None, &[hash.clone()], &lib).unwrap();
        // Another computer: the model comes out of the project into its library.
        assert_eq!(extract_models(&path, &other).unwrap(), 1);
        assert_eq!(get_model(&other, &hash).unwrap(), glb);
        assert_eq!(extract_models(&path, &other).unwrap(), 0);
        // Saving again without the model in the library keeps the copy already in the file.
        write_project_with_models(&path, "{\"v\":2}", None, &[hash.clone()], &dir.path().join("empty")).unwrap();
        assert_eq!(extract_models(&path, &dir.path().join("third")).unwrap(), 1);
        assert_eq!(read_project(&path).unwrap(), "{\"v\":2}");
    }

    #[test]
    fn plan_images_travel_inside_the_project() {
        let dir = tempfile::tempdir().unwrap();
        let lib = dir.path().join("lib");
        let models = dir.path().join("models");
        let other = dir.path().join("other-machine");
        let hash = "c".repeat(64);
        let jpg = b"\xFF\xD8\xFF\xE0 some jpeg bytes".to_vec();
        put_underlay(&lib, &hash, &jpg).unwrap();
        assert!(put_underlay(&lib, "../evil", &jpg).is_err());
        assert!(put_underlay(&lib, &"d".repeat(64), b"\x89PNG not a jpeg").is_err());

        // Saved next to a model, each in its own folder inside the file.
        let model = "a".repeat(64);
        put_model(&models, &model, b"glTF\x02\0\0\0 some model bytes").unwrap();
        let path = dir.path().join("home.mabode");
        let carry = |u: &[String], from: &Path| {
            write_project_with(&path, "{}", None, &[Carry { kind: MODELS, hashes: &[model.clone()], dir: &models }, Carry { kind: UNDERLAYS, hashes: u, dir: from }])
        };
        carry(&[hash.clone(), hash.clone()], &lib).unwrap();
        let zip = zip::ZipArchive::new(fs::File::open(&path).unwrap()).unwrap();
        let mut names: Vec<String> = zip.file_names().filter_map(|n| n.ok()).map(|n| n.into_owned()).collect();
        names.sort();
        assert_eq!(names, [format!("models/{model}.glb"), "project.json".to_string(), format!("underlay/{hash}.jpg")]);

        // Another computer: the image comes out of the project into its library, once.
        assert_eq!(extract_underlays(&path, &other).unwrap(), 1);
        assert_eq!(get_underlay(&other, &hash).unwrap(), jpg);
        assert_eq!(extract_underlays(&path, &other).unwrap(), 0);
        assert_eq!(extract_models(&path, &other).unwrap(), 1);
        assert!(get_underlay(&other, "../x").is_err());

        // Saving again without the image in the library keeps the copy already in the file.
        carry(&[hash.clone()], &dir.path().join("empty")).unwrap();
        assert_eq!(extract_underlays(&path, &dir.path().join("third")).unwrap(), 1);
        // Removed from the plan: it is no longer carried.
        carry(&[], &lib).unwrap();
        assert_eq!(extract_underlays(&path, &dir.path().join("fourth")).unwrap(), 0);
        // Files from before plan images open as before.
        let older = dir.path().join("older.mabode");
        write_project(&older, "{}", None).unwrap();
        assert_eq!(extract_underlays(&older, &other).unwrap(), 0);
    }

    #[test]
    fn exports_only_write_image_pdf_and_csv_files() {
        let dir = tempfile::tempdir().unwrap();
        write_export(&dir.path().join("plan.pdf"), b"%PDF").unwrap();
        assert_eq!(fs::read(dir.path().join("plan.pdf")).unwrap(), b"%PDF");
        assert!(write_export(&dir.path().join("evil.sh"), b"x").is_err());
        assert!(write_export(Path::new("relative.png"), b"x").is_err());
    }

    #[test]
    fn ids_are_plain() {
        assert!(check_id("p-1a2b3c4d").is_ok());
        assert!(check_id("../x").is_err());
    }
}
