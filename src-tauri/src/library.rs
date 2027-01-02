//! The library index (docs/DESIGN.md §3.1, §7.3): a SQLite database in the app-data `library/` folder
//! with the catalog manifest, full-text search, favourites and recently used items. Search runs
//! locally, so it is instant and works offline even with tens of thousands of entries.

use rusqlite::{params, params_from_iter, Connection, OptionalExtension};
use serde::Deserialize;
use std::collections::HashMap;
use std::path::Path;

pub type Result<T> = std::result::Result<T, String>;

fn sql<E: std::fmt::Display>(e: E) -> String {
    format!("library: {e}")
}

#[derive(Deserialize, Clone, Debug)]
pub struct LibItem {
    pub id: String,
    pub name: String,
    pub category: String,
    pub rooms: Vec<String>,
    pub tags: Vec<String>,
    pub styles: Vec<String>,
    pub colors: Vec<String>,
    pub w: f64,
    pub d: f64,
    pub h: f64,
    pub source: String,
}

#[derive(Deserialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Filters {
    pub category: Option<String>,
    pub room: Option<String>,
    pub style: Option<String>,
    pub color: Option<String>,
    pub fit_w: Option<f64>,
    pub fit_d: Option<f64>,
}

pub fn open(path: &Path) -> Result<Connection> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(sql)?;
    }
    let conn = Connection::open(path).map_err(sql)?;
    init(&conn)?;
    Ok(conn)
}

pub fn init(conn: &Connection) -> Result<()> {
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
         CREATE TABLE IF NOT EXISTS items (
           id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL,
           rooms TEXT NOT NULL, styles TEXT NOT NULL, colors TEXT NOT NULL, tags TEXT NOT NULL,
           w REAL NOT NULL, d REAL NOT NULL, h REAL NOT NULL, source TEXT NOT NULL, ord INTEGER NOT NULL);
         CREATE VIRTUAL TABLE IF NOT EXISTS items_fts USING fts5(
           id UNINDEXED, name, tags, extra, tokenize = 'unicode61 remove_diacritics 2');
         CREATE TABLE IF NOT EXISTS synonyms (word TEXT NOT NULL, target TEXT NOT NULL);
         CREATE INDEX IF NOT EXISTS synonyms_word ON synonyms(word);
         CREATE TABLE IF NOT EXISTS favourites (id TEXT PRIMARY KEY, added_at INTEGER NOT NULL);
         CREATE TABLE IF NOT EXISTS recents (id TEXT PRIMARY KEY, used_at INTEGER NOT NULL);
         CREATE TABLE IF NOT EXISTS my_items (id TEXT PRIMARY KEY, json TEXT NOT NULL, updated_at INTEGER NOT NULL);",
    )
    .map_err(sql)
}

/// Lists are stored as `|a|b|` so a filter can match one entry with LIKE '%|a|%'.
fn joined(v: &[String]) -> String {
    format!("|{}|", v.join("|"))
}

/// Replaces the catalog part of the index when the manifest version changed. The user's own
/// items (source 'user', milestone 3) are left alone.
pub fn sync(conn: &mut Connection, items: &[LibItem], synonyms: &HashMap<String, Vec<String>>, version: &str) -> Result<bool> {
    let current: Option<String> = conn.query_row("SELECT value FROM meta WHERE key = 'catalog_version'", [], |r| r.get(0)).optional().map_err(sql)?;
    if current.as_deref() == Some(version) {
        return Ok(false);
    }
    let tx = conn.transaction().map_err(sql)?;
    tx.execute("DELETE FROM items_fts WHERE id IN (SELECT id FROM items WHERE source != 'user')", []).map_err(sql)?;
    tx.execute("DELETE FROM items WHERE source != 'user'", []).map_err(sql)?;
    for (ord, it) in items.iter().enumerate() {
        tx.execute(
            "INSERT OR REPLACE INTO items (id, name, category, rooms, styles, colors, tags, w, d, h, source, ord) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)",
            params![it.id, it.name, it.category, joined(&it.rooms), joined(&it.styles), joined(&it.colors), joined(&it.tags), it.w, it.d, it.h, it.source, ord as i64],
        )
        .map_err(sql)?;
        let extra = [vec![it.category.clone()], it.rooms.clone(), it.styles.clone(), it.colors.clone()].concat().join(" ");
        tx.execute("INSERT INTO items_fts (id, name, tags, extra) VALUES (?1, ?2, ?3, ?4)", params![it.id, it.name, it.tags.join(" "), extra]).map_err(sql)?;
    }
    tx.execute("DELETE FROM synonyms", []).map_err(sql)?;
    for (word, targets) in synonyms {
        for t in targets {
            tx.execute("INSERT INTO synonyms (word, target) VALUES (?1, ?2)", params![word, t]).map_err(sql)?;
        }
    }
    tx.execute("INSERT OR REPLACE INTO meta (key, value) VALUES ('catalog_version', ?1)", params![version]).map_err(sql)?;
    tx.commit().map_err(sql)?;
    Ok(true)
}

pub fn tokenize(text: &str) -> Vec<String> {
    text.to_lowercase().split(|c: char| !c.is_alphanumeric()).filter(|t| !t.is_empty()).map(String::from).collect()
}

pub fn edit_distance(a: &str, b: &str, max: usize) -> usize {
    let a: Vec<char> = a.chars().collect();
    let b: Vec<char> = b.chars().collect();
    if a.len().abs_diff(b.len()) > max {
        return max + 1;
    }
    let mut prev: Vec<usize> = (0..=b.len()).collect();
    for i in 1..=a.len() {
        let mut cur = vec![i; b.len() + 1];
        let mut best = i;
        for j in 1..=b.len() {
            let cost = if a[i - 1] == b[j - 1] { 0 } else { 1 };
            cur[j] = (prev[j] + 1).min(cur[j - 1] + 1).min(prev[j - 1] + cost);
            best = best.min(cur[j]);
        }
        if best > max {
            return max + 1;
        }
        prev = cur;
    }
    prev[b.len()]
}

fn typo_budget(len: usize) -> usize {
    if len >= 8 {
        2
    } else if len >= 4 {
        1
    } else {
        0
    }
}

/// SQL WHERE fragment and values for the filters, on table alias `i`.
fn filter_sql(f: &Filters) -> (String, Vec<rusqlite::types::Value>) {
    use rusqlite::types::Value;
    let mut clauses = vec!["1 = 1".to_string()];
    let mut vals: Vec<Value> = vec![];
    if let Some(c) = &f.category {
        clauses.push("i.category = ?".into());
        vals.push(Value::Text(c.clone()));
    }
    for (col, v) in [("rooms", &f.room), ("styles", &f.style), ("colors", &f.color)] {
        if let Some(v) = v {
            clauses.push(format!("i.{col} LIKE ?"));
            vals.push(Value::Text(format!("%|{v}|%")));
        }
    }
    // Same rule as the front end: one number is the width; two allow either way round.
    match (f.fit_w, f.fit_d) {
        (Some(w), None) => {
            clauses.push("i.w <= ?".into());
            vals.push(Value::Real(w));
        }
        (None, Some(d)) => {
            clauses.push("i.d <= ?".into());
            vals.push(Value::Real(d));
        }
        (Some(w), Some(d)) => {
            clauses.push("((i.w <= ? AND i.d <= ?) OR (i.w <= ? AND i.d <= ?))".into());
            vals.extend([Value::Real(w), Value::Real(d), Value::Real(d), Value::Real(w)]);
        }
        (None, None) => {}
    }
    (clauses.join(" AND "), vals)
}

fn synonyms_of(conn: &Connection, word: &str) -> Result<Vec<String>> {
    let mut stmt = conn.prepare_cached("SELECT target FROM synonyms WHERE word = ?1").map_err(sql)?;
    let rows = stmt.query_map([word], |r| r.get::<_, String>(0)).map_err(sql)?;
    rows.collect::<std::result::Result<Vec<_>, _>>().map_err(sql)
}

pub fn search(conn: &Connection, query: &str, filters: &Filters) -> Result<Vec<String>> {
    let (where_sql, vals) = filter_sql(filters);
    let words = tokenize(query);
    if words.is_empty() {
        let mut stmt = conn.prepare(&format!("SELECT i.id FROM items i WHERE {where_sql} ORDER BY i.ord")).map_err(sql)?;
        let rows = stmt.query_map(params_from_iter(vals.iter()), |r| r.get::<_, String>(0)).map_err(sql)?;
        return rows.collect::<std::result::Result<Vec<_>, _>>().map_err(sql);
    }

    // Full-text: every word (or one of its synonyms) must match as a prefix.
    let mut terms = vec![];
    for w in &words {
        let mut alts = vec![format!("\"{w}\"*")];
        for s in synonyms_of(conn, w)? {
            for t in tokenize(&s) {
                alts.push(format!("\"{t}\"*"));
            }
        }
        terms.push(format!("({})", alts.join(" OR ")));
    }
    let fts = terms.join(" AND ");
    let mut stmt = conn
        .prepare(&format!(
            "SELECT i.id FROM items_fts f JOIN items i ON i.id = f.id WHERE items_fts MATCH ? AND {where_sql} ORDER BY bm25(items_fts, 0.0, 5.0, 3.0, 1.0), i.ord LIMIT 500"
        ))
        .map_err(sql)?;
    let mut all = vec![rusqlite::types::Value::Text(fts)];
    all.extend(vals.iter().cloned());
    let found = stmt
        .query_map(params_from_iter(all.iter()), |r| r.get::<_, String>(0))
        .map_err(sql)?
        .collect::<std::result::Result<Vec<_>, _>>()
        .map_err(sql)?;
    if !found.is_empty() {
        return Ok(found);
    }

    // Nothing matched exactly: allow small typos.
    let mut stmt = conn.prepare(&format!("SELECT i.id, i.name, i.tags, i.category, i.rooms FROM items i WHERE {where_sql} ORDER BY i.ord")).map_err(sql)?;
    let rows = stmt
        .query_map(params_from_iter(vals.iter()), |r| {
            let id: String = r.get(0)?;
            let text: String = format!("{} {} {} {}", r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, String>(3)?, r.get::<_, String>(4)?);
            Ok((id, text))
        })
        .map_err(sql)?;
    let mut out = vec![];
    for row in rows {
        let (id, text) = row.map_err(sql)?;
        let item_words = tokenize(&text);
        let all_match = words.iter().all(|q| {
            let budget = typo_budget(q.chars().count());
            budget > 0 && item_words.iter().any(|w| w.starts_with(q.as_str()) || edit_distance(q, w, budget) <= budget)
        });
        if all_match {
            out.push(id);
        }
    }
    Ok(out)
}

/// Adds or replaces one of the user's own items (a design or an imported model), searchable like
/// the catalog. `json` is the full asset definition the front end needs to draw it.
pub fn mine_put(conn: &mut Connection, item: &LibItem, json: &str, now: i64) -> Result<()> {
    let tx = conn.transaction().map_err(sql)?;
    tx.execute("INSERT OR REPLACE INTO my_items (id, json, updated_at) VALUES (?1, ?2, ?3)", params![item.id, json, now]).map_err(sql)?;
    tx.execute("DELETE FROM items_fts WHERE id = ?1", [&item.id]).map_err(sql)?;
    tx.execute(
        "INSERT OR REPLACE INTO items (id, name, category, rooms, styles, colors, tags, w, d, h, source, ord) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,'user',-1)",
        params![item.id, item.name, item.category, joined(&item.rooms), joined(&item.styles), joined(&item.colors), joined(&item.tags), item.w, item.d, item.h],
    )
    .map_err(sql)?;
    let extra = [vec![item.category.clone(), "mine".into()], item.rooms.clone()].concat().join(" ");
    tx.execute("INSERT INTO items_fts (id, name, tags, extra) VALUES (?1, ?2, ?3, ?4)", params![item.id, item.name, item.tags.join(" "), extra]).map_err(sql)?;
    tx.commit().map_err(sql)
}

pub fn mine_list(conn: &Connection) -> Result<Vec<String>> {
    let mut stmt = conn.prepare("SELECT json FROM my_items ORDER BY updated_at DESC").map_err(sql)?;
    let rows = stmt.query_map([], |r| r.get::<_, String>(0)).map_err(sql)?;
    rows.collect::<std::result::Result<Vec<_>, _>>().map_err(sql)
}

pub fn mine_delete(conn: &Connection, id: &str) -> Result<()> {
    conn.execute("DELETE FROM my_items WHERE id = ?1", [id]).map_err(sql)?;
    conn.execute("DELETE FROM items_fts WHERE id = ?1", [id]).map_err(sql)?;
    conn.execute("DELETE FROM items WHERE id = ?1 AND source = 'user'", [id]).map_err(sql)?;
    Ok(())
}

pub fn set_favourite(conn: &Connection, id: &str, on: bool, now: i64) -> Result<()> {
    if on {
        conn.execute("INSERT OR REPLACE INTO favourites (id, added_at) VALUES (?1, ?2)", params![id, now]).map_err(sql)?;
    } else {
        conn.execute("DELETE FROM favourites WHERE id = ?1", [id]).map_err(sql)?;
    }
    Ok(())
}

pub fn add_recent(conn: &Connection, id: &str, now: i64) -> Result<()> {
    conn.execute("INSERT OR REPLACE INTO recents (id, used_at) VALUES (?1, ?2)", params![id, now]).map_err(sql)?;
    conn.execute("DELETE FROM recents WHERE id NOT IN (SELECT id FROM recents ORDER BY used_at DESC LIMIT 24)", []).map_err(sql)?;
    Ok(())
}

pub fn list(conn: &Connection, table: &str) -> Result<Vec<String>> {
    let order = if table == "recents" { "used_at" } else { "added_at" };
    let mut stmt = conn.prepare(&format!("SELECT id FROM {table} ORDER BY {order} DESC")).map_err(sql)?;
    let rows = stmt.query_map([], |r| r.get::<_, String>(0)).map_err(sql)?;
    rows.collect::<std::result::Result<Vec<_>, _>>().map_err(sql)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(id: &str, name: &str, category: &str, tags: &[&str], w: f64) -> LibItem {
        LibItem {
            id: id.into(),
            name: name.into(),
            category: category.into(),
            rooms: vec!["living".into()],
            tags: tags.iter().map(|s| s.to_string()).collect(),
            styles: vec!["modern".into()],
            colors: vec![],
            w,
            d: 0.9,
            h: 0.8,
            source: "generated".into(),
        }
    }

    fn db() -> Connection {
        let mut c = Connection::open_in_memory().unwrap();
        init(&c).unwrap();
        let items = vec![
            item("sofa-3", "Three-seat sofa", "seating", &["sofa"], 2.2),
            item("sofa-2", "Two-seat sofa", "seating", &["sofa"], 1.7),
            item("wardrobe", "Two-door wardrobe", "storage", &["wardrobe", "closet"], 1.0),
            item("table", "Round dining table", "tables", &["table", "round"], 1.1),
        ];
        let mut syn = HashMap::new();
        syn.insert("couch".to_string(), vec!["sofa".to_string()]);
        assert!(sync(&mut c, &items, &syn, "v1").unwrap());
        assert!(!sync(&mut c, &items, &syn, "v1").unwrap(), "same version is a no-op");
        c
    }

    #[test]
    fn finds_by_words_prefixes_and_synonyms() {
        let c = db();
        let f = Filters::default();
        assert_eq!(search(&c, "sofa", &f).unwrap().len(), 2);
        assert_eq!(search(&c, "sof", &f).unwrap().len(), 2);
        assert_eq!(search(&c, "couch", &f).unwrap().len(), 2);
        assert_eq!(search(&c, "round table", &f).unwrap(), vec!["table"]);
        assert_eq!(search(&c, "", &f).unwrap().len(), 4);
    }

    #[test]
    fn tolerates_typos_and_odd_input() {
        let c = db();
        let f = Filters::default();
        assert_eq!(search(&c, "wardobe", &f).unwrap(), vec!["wardrobe"]);
        // Quotes and operators are treated as plain text, not FTS syntax.
        assert!(search(&c, "\"sofa OR (", &f).is_ok());
    }

    #[test]
    fn filters_by_category_and_fit() {
        let c = db();
        let f = Filters { category: Some("seating".into()), fit_w: Some(1.8), ..Default::default() };
        assert_eq!(search(&c, "", &f).unwrap(), vec!["sofa-2"]);
    }

    #[test]
    fn my_items_are_searchable_and_survive_catalog_updates() {
        let mut c = db();
        let mut mine = item("my-1", "Oak bench seat", "seating", &["bench"], 1.2);
        mine.source = "user".into();
        mine_put(&mut c, &mine, "{\"id\":\"my-1\"}", 5).unwrap();
        assert!(search(&c, "oak bench", &Filters::default()).unwrap().contains(&"my-1".to_string()));
        assert!(search(&c, "mine", &Filters::default()).unwrap().contains(&"my-1".to_string()));
        // A new catalog version replaces catalog rows only.
        sync(&mut c, &[item("sofa-2", "Two-seat sofa", "seating", &["sofa"], 1.7)], &HashMap::new(), "v2").unwrap();
        assert_eq!(mine_list(&c).unwrap(), vec!["{\"id\":\"my-1\"}"]);
        assert!(search(&c, "bench", &Filters::default()).unwrap().contains(&"my-1".to_string()));
        mine_delete(&c, "my-1").unwrap();
        assert!(mine_list(&c).unwrap().is_empty());
        assert!(search(&c, "bench", &Filters::default()).unwrap().is_empty());
    }

    #[test]
    fn keeps_favourites_and_recents() {
        let c = db();
        set_favourite(&c, "sofa-2", true, 1).unwrap();
        set_favourite(&c, "table", true, 2).unwrap();
        set_favourite(&c, "sofa-2", false, 3).unwrap();
        assert_eq!(list(&c, "favourites").unwrap(), vec!["table"]);
        add_recent(&c, "a", 1).unwrap();
        add_recent(&c, "b", 2).unwrap();
        add_recent(&c, "a", 3).unwrap();
        assert_eq!(list(&c, "recents").unwrap(), vec!["a", "b"]);
    }
}
