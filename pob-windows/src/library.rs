use anyhow::{Context, Result, ensure};
use base64::Engine;
use serde_json::{Map, Value, json};
use std::{
    collections::HashMap,
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};
use url::Url;
use walkdir::WalkDir;

const LIMIT: u64 = 12 << 20;
const FIELDS: [(&str, usize); 7] = [
    ("title", 100),
    ("league", 90),
    ("skill", 120),
    ("creator", 100),
    ("editor", 100),
    ("source", 2048),
    ("note", 5000),
];

fn regular(meta: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {
            return false;
        }
    }
    !meta.is_symlink()
}

fn read(path: &Path, limit: u64) -> Result<Vec<u8>> {
    let m = fs::symlink_metadata(path)?;
    ensure!(
        m.is_file() && regular(&m) && m.len() <= limit,
        "invalid build file"
    );
    let mut bytes = Vec::new();
    fs::File::open(path)?
        .take(limit + 1)
        .read_to_end(&mut bytes)?;
    ensure!(bytes.len() as u64 <= limit, "file too large");
    Ok(bytes)
}

pub fn configured_root(home: &Path) -> PathBuf {
    let load = || -> Option<PathBuf> {
        let xml = read(&home.join("Settings.xml"), LIMIT).ok()?;
        let doc = roxmltree::Document::parse(std::str::from_utf8(&xml).ok()?).ok()?;
        let path = PathBuf::from(
            doc.root_element()
                .children()
                .find(|n| n.has_tag_name("Misc"))?
                .attribute("buildPath")?,
        );
        path.is_absolute().then_some(path)
    };
    load().unwrap_or_else(|| home.join("Builds"))
}

fn token() -> Result<String> {
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes).map_err(|_| anyhow::anyhow!("OS randomness unavailable"))?;
    Ok(format!("{:032x}", u128::from_le_bytes(bytes)))
}

fn info(path: &Path) -> PathBuf {
    path.with_file_name(format!(
        ".{}.pobinfo",
        path.file_name().unwrap_or_default().to_string_lossy()
    ))
}
fn annotation(path: &Path) -> Value {
    read(&info(path), 1_000_000)
        .ok()
        .and_then(|raw| serde_json::from_slice(&raw).ok())
        .unwrap_or(Value::Null)
}
pub fn display_title(path: &Path) -> Option<String> {
    annotation(path)["title"]
        .as_str()
        .filter(|t| valid("title", t))
        .map(str::to_owned)
}
pub fn external(text: &str) -> bool {
    Url::parse(text).is_ok_and(|u| {
        u.scheme() == "https"
            && u.has_host()
            && u.username().is_empty()
            && u.password().is_none()
            && u.host_str() != Some("poe2.invalid")
    })
}
fn valid(key: &str, text: &str) -> bool {
    FIELDS
        .iter()
        .any(|&(name, n)| name == key && text.encode_utf16().count() <= n)
        && (key != "source" || text.is_empty() || external(text))
}

fn inspect(raw: &[u8]) -> Result<Value> {
    ensure!(raw.len() as u64 <= LIMIT, "oversize XML");
    let text = std::str::from_utf8(raw)?;
    ensure!(
        !text.contains("<!DOCTYPE") && !text.contains("<!ENTITY"),
        "invalid XML"
    );
    let xml = roxmltree::Document::parse_with_options(
        text,
        roxmltree::ParsingOptions {
            nodes_limit: 250_000,
            ..Default::default()
        },
    )?;
    let root = xml.root_element();
    let mut headers = root.children().filter(|n| n.has_tag_name("Build"));
    let build = headers.next().context("no PoB build")?;
    ensure!(
        root.has_tag_name("PathOfBuilding2") && headers.next().is_none(),
        "not PoE 2"
    );
    let level = build.attribute("level").context("level")?.parse::<u32>()?;
    let base = build.attribute("className").context("class")?;
    ensure!(
        (1..=100).contains(&level) && (1..=80).contains(&base.encode_utf16().count()),
        "invalid character"
    );
    let league = root
        .children()
        .find(|n| n.has_tag_name("Import"))
        .and_then(|n| n.attribute("lastLeague"))
        .or(build.attribute("league"))
        .unwrap_or("");
    let mut stats = Map::new();
    for stat in build.children().filter(|n| n.has_tag_name("PlayerStat")) {
        let key = stat.attribute("stat").unwrap_or("");
        if matches!(key, "Life" | "Mana" | "EnergyShield" | "CombinedDPS")
            && let Ok(value) = stat.attribute("value").unwrap_or("").parse::<u32>()
            && value > 0
        {
            stats.insert(key.into(), json!(value));
        }
    }
    Ok(
        json!({"base":base,"asc":build.attribute("ascendClassName").unwrap_or(""),"level":level,"league":league,"stats":stats}),
    )
}

fn decode(code: &str) -> Result<Vec<u8>> {
    ensure!(code.len() <= 2_000_000, "code too long");
    let data: String = code.chars().filter(|c| !c.is_whitespace()).collect();
    let bytes = base64::engine::general_purpose::STANDARD_NO_PAD.decode(
        data.trim_end_matches('=')
            .replace('-', "+")
            .replace('_', "/"),
    )?;
    let mut out = Vec::new();
    flate2::read::ZlibDecoder::new(bytes.as_slice())
        .take(LIMIT + 1)
        .read_to_end(&mut out)?;
    ensure!(out.len() as u64 <= LIMIT, "code too long");
    Ok(out)
}
fn modified(path: &Path) -> Result<u64> {
    Ok(path
        .metadata()?
        .modified()?
        .duration_since(UNIX_EPOCH)?
        .as_millis() as u64)
}

// Moving the pair on the same volume is fast. The Shell operation can
// take seconds and runs without borrowing Library or holding its mutex.
#[derive(Debug)]
pub struct Staged {
    pub original: PathBuf,
    pub folder: PathBuf,
    annotated: bool,
}
impl Staged {
    fn staged_xml(&self) -> PathBuf {
        self.folder.join(self.original.file_name().unwrap())
    }
    fn restore(&self) -> Result<()> {
        let xml = self.staged_xml();
        // A concurrent Save As may have reclaimed this name. Preserve both
        // copies, including their annotations, rather than overwriting either.
        if xml.try_exists()? {
            ensure!(
                !self.original.try_exists()?
                    && (!self.annotated || !info(&self.original).try_exists()?),
                "name reused"
            );
            fs::rename(&xml, &self.original)?;
            if self.annotated
                && let Err(e) = fs::rename(info(&xml), info(&self.original))
            {
                let _ = fs::rename(&self.original, &xml);
                return Err(e.into());
            }
        }
        fs::remove_dir(&self.folder)?;
        Ok(())
    }
}

#[derive(Default, Clone)]
pub struct Library {
    root: PathBuf,
    pending: HashMap<PathBuf, PathBuf>,
    // Only the native host resolves opaque ids into paths.
    cards: HashMap<String, (PathBuf, Value)>,
}

impl Library {
    pub fn set_root(&mut self, path: &Path) -> Result<()> {
        ensure!(path.is_absolute(), "invalid library path");
        fs::create_dir_all(path)?;
        if self.root != path {
            self.root = path.to_owned();
            self.cards.clear();
        }
        Ok(())
    }
    fn check(&self, path: &Path) -> Result<Value> {
        ensure!(!self.root.as_os_str().is_empty(), "library unavailable");
        let rel = path.strip_prefix(&self.root)?;
        let name = path.file_name().and_then(|n| n.to_str()).context("name")?;
        ensure!(
            rel.components()
                .all(|c| matches!(c, std::path::Component::Normal(_)))
                && name.to_ascii_lowercase().ends_with(".xml")
                && !name.starts_with('.')
                && !name.eq_ignore_ascii_case("~~temp~~.xml"),
            "invalid path"
        );
        for folder in path.ancestors().skip(1).take_while(|&p| p != self.root) {
            ensure!(regular(&fs::symlink_metadata(folder)?), "linked folder");
        }
        inspect(&read(path, LIMIT)?)
    }
    pub fn cards(&mut self) -> Result<Vec<Value>> {
        let mut rows = Vec::new();
        let old: HashMap<_, _> = self
            .cards
            .iter()
            .map(|(id, (p, _))| (p.as_path(), id))
            .collect();
        let mut cards = HashMap::new();
        let files = WalkDir::new(&self.root)
            .follow_links(false)
            .into_iter()
            .filter_entry(|e| {
                if e.depth() == 0 {
                    return true;
                }
                if e.file_type().is_dir() && self.pending.contains_key(e.path()) {
                    return false;
                }
                e.metadata().is_ok_and(|m| {
                    #[cfg(windows)]
                    {
                        use std::os::windows::fs::MetadataExt;
                        if m.file_attributes() & 6 != 0 {
                            return false;
                        }
                    }
                    regular(&m)
                })
            });
        for file in files
            .filter_map(Result::ok)
            .filter(|e| e.file_type().is_file())
        {
            let p = file.path();
            let Ok(mut row) = self.check(p) else { continue };
            let Ok(time) = modified(p) else { continue };
            let id = match old.get(p) {
                Some(id) => (*id).clone(),
                None => token()?,
            };
            let name = p.file_stem().unwrap_or_default().to_string_lossy();
            row["id"] = json!(&id);
            row["fileTitle"] = json!(name);
            row["title"] = json!(name);
            row["folder"] = json!(
                p.parent()
                    .unwrap()
                    .strip_prefix(&self.root)?
                    .to_string_lossy()
            );
            row["modified"] = json!(time);
            cards.insert(id, (p.to_owned(), row.clone()));
            let extra = annotation(p);
            for (key, _) in FIELDS {
                if let Some(text) = extra[key].as_str().filter(|s| valid(key, s)) {
                    row[key] = json!(text);
                }
            }
            rows.push(row);
        }
        self.cards = cards;
        rows.sort_by_key(|v| std::cmp::Reverse(v["modified"].as_u64()));
        Ok(rows)
    }
    pub fn resolve(&self, id: &str) -> Result<PathBuf> {
        let (path, _) = self.cards.get(id).context("unknown build")?;
        self.check(path)?;
        Ok(path.clone())
    }
    pub fn edit(&self, id: &str, fields: &Value) -> Result<()> {
        let file = self.resolve(id)?;
        let mut out = Map::new();
        for (key, value) in fields.as_object().context("fields")? {
            let text = value.as_str().context("invalid text")?.trim();
            ensure!(valid(key, text), "invalid card field");
            if self.cards[id].1[key].as_str().unwrap_or("") != text
                && (key != "title" || !text.is_empty())
            {
                out.insert(key.to_string(), json!(text));
            }
        }
        let mut f = tempfile::NamedTempFile::new_in(file.parent().unwrap())?;
        serde_json::to_writer(&mut f, &out)?;
        f.as_file().sync_all()?;
        f.persist(info(&file))?;
        Ok(())
    }
    pub fn import_code(&self, code: &str, title: &str) -> Result<String> {
        self.import(&decode(code)?, title)
    }
    pub fn import_file(&self, file: &Path) -> Result<String> {
        ensure!(
            !file.canonicalize()?.starts_with(self.root.canonicalize()?),
            "already in library"
        );
        self.import(
            &read(file, LIMIT)?,
            file.file_stem()
                .and_then(|s| s.to_str())
                .context("filename")?,
        )
    }
    pub fn import(&self, bytes: &[u8], title: &str) -> Result<String> {
        let meta = inspect(bytes)?;
        let mut name = title.trim().to_owned();
        if name.is_empty() {
            name = format!("{} Lv.{}", meta["base"].as_str().unwrap(), meta["level"]);
        }
        let name = name.replace(|c: char| c.is_control() || r#"/\:*?"<>|"#.contains(c), "-");
        let name = name.trim_matches([' ', '.']);
        ensure!(
            !self.root.as_os_str().is_empty()
                && (1..=150).contains(&name.encode_utf16().count())
                && !name.eq_ignore_ascii_case("~~temp~~"),
            "invalid name"
        );
        let mut tmp = tempfile::NamedTempFile::new_in(&self.root)?;
        tmp.write_all(bytes)?;
        tmp.as_file().sync_all()?;
        for i in 1..10000 {
            let title = if i == 1 {
                name.to_owned()
            } else {
                format!("{name} ({i})")
            };
            let path = self.root.join(format!("{title}.xml"));
            if self.pending.values().any(|p| p == &path)
                || path.try_exists()?
                || info(&path).try_exists()?
            {
                continue;
            }
            tmp.persist_noclobber(path)?;
            return Ok(title);
        }
        anyhow::bail!("too many files")
    }
    pub fn version(&self, path: &Path) -> Result<u64> {
        self.check(path)?;
        modified(path)
    }
    pub fn commit_scan(&mut self, scan: Self) -> bool {
        if self.root != scan.root || self.pending != scan.pending {
            return false;
        }
        self.cards = scan.cards;
        true
    }
    pub fn busy(&self) -> bool {
        !self.pending.is_empty()
    }
    pub fn stage_card(&mut self, id: &str, stamp: u64) -> Result<Staged> {
        let (p, row) = self.cards.get(id).context("unknown build")?;
        ensure!(row["modified"] == stamp, "stale card");
        let file = p.clone();
        self.stage(&file, stamp)
    }
    pub fn stage(&mut self, path: &Path, stamp: u64) -> Result<Staged> {
        ensure!(
            !self.pending.values().any(|p| p == path),
            "already in progress"
        );
        ensure!(self.version(path)? == stamp, "stale file");
        let side = info(path);
        let annotated = match fs::symlink_metadata(&side) {
            Ok(m) => {
                ensure!(regular(&m) && m.is_file(), "bad sidecar");
                true
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => false,
            Err(e) => return Err(e.into()),
        };
        let name: String = path
            .file_stem()
            .unwrap()
            .to_string_lossy()
            .chars()
            .take(40)
            .collect();
        let dir = path
            .parent()
            .unwrap()
            .join(format!("PoB - {name} ({})", &token()?[..8]));
        fs::create_dir(&dir)?;
        let mut pair = Staged {
            original: path.to_owned(),
            folder: dir,
            annotated: false,
        };
        let xml = pair.staged_xml();
        let result = (|| -> Result<()> {
            ensure!(
                regular(&fs::symlink_metadata(&pair.folder)?),
                "linked folder"
            );
            fs::rename(path, &xml)?;
            if annotated {
                fs::rename(&side, info(&xml))?;
                pair.annotated = true;
            }
            Ok(())
        })();
        if let Err(error) = result {
            let _ = pair.restore();
            return Err(error);
        }
        self.pending
            .insert(pair.folder.clone(), pair.original.clone());
        self.cards.retain(|_, (p, _)| p != path);
        Ok(pair)
    }
    pub fn finish(&mut self, pair: Staged, result: Result<()>) -> Result<()> {
        ensure!(
            self.pending.remove(&pair.folder).as_ref() == Some(&pair.original),
            "unknown operation"
        );
        let result = result.and_then(|_| {
            ensure!(
                !pair.folder.try_exists()?,
                "휴지통에 폴더를 옮기지 못했습니다."
            );
            Ok(())
        });
        if result.is_err() {
            pair.restore()
                .with_context(|| format!("복구 폴더를 확인하세요. {}", pair.folder.display()))?;
        }
        result
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const XML: &[u8] = include_bytes!("../../pob-mac/tests/roundtrip.xml");
    #[test]
    fn compatibility_and_trash() -> Result<()> {
        let root = tempfile::tempdir()?;
        let mut lib = Library::default();
        lib.set_root(&root.path().join("Builds"))?;
        assert!(lib.cards()?.is_empty());
        lib.import(XML, "캐릭터")?;
        let row = lib.cards()?.pop().unwrap();
        let (id, time) = (
            row["id"].as_str().unwrap(),
            row["modified"].as_u64().unwrap(),
        );
        let file = lib.resolve(id)?;
        assert_eq!(row["level"], 80);
        fs::write(
            info(&file),
            r#"{"title":"\uB808\uC778\uC800","league":"SSF"}"#,
        )?;
        assert_eq!(display_title(&file).as_deref(), Some("레인저"));
        assert_eq!(lib.cards()?[0]["league"], "SSF");
        lib.edit(
            id,
            &json!({"title":"기존 카드","league":"SSF","note":"메모"}),
        )?;
        assert!(lib.edit(id, &json!({"source":"file:///etc"})).is_err());
        assert!(lib.stage_card(id, time - 1).is_err());
        let before = lib.clone();
        let pending = lib.stage_card(id, time)?;
        assert!(lib.busy() && !lib.commit_scan(before));
        assert!(lib.cards()?.is_empty() && lib.stage(&file, time).is_err());
        assert!(
            lib.finish(pending, Err(anyhow::anyhow!("offline")))
                .is_err()
        );
        assert!(!lib.busy());
        assert_eq!(fs::read(&file)?, XML);
        assert_eq!(display_title(&file).unwrap(), "기존 카드");
        let other = root.path().join("outside.xml");
        fs::write(&other, XML)?;
        assert!(lib.version(&other).is_err());
        assert!(lib.version(&lib.root.join("../outside.xml")).is_err());
        let row = lib.cards()?.pop().unwrap();
        let pair = lib.stage_card(row["id"].as_str().unwrap(), time)?;
        fs::rename(&pair.folder, root.path().join("Bin"))?;
        lib.finish(pair, Ok(()))?;
        assert!(lib.cards()?.is_empty() && !info(&file).exists());
        let bin = root.path().join("Bin/캐릭터.xml");
        assert_eq!(annotation(&bin)["note"], "메모");
        assert_eq!(fs::read(&bin)?, XML);
        assert_eq!(lib.import_file(&bin)?, "캐릭터");
        assert_eq!(lib.import_file(&bin)?, "캐릭터 (2)");
        Ok(())
    }
    #[test]
    fn a_concurrent_save_survives_a_failed_recycle() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut lib = Library::default();
        lib.set_root(dir.path())?;
        lib.import(XML, "original")?;
        let path = dir.path().join("original.xml");
        fs::write(info(&path), r#"{"note":"old"}"#)?;
        let pair = lib.stage(&path, lib.version(&path)?)?;
        let copy = pair.staged_xml();
        assert_eq!(lib.import(XML, "original")?, "original (2)");
        fs::write(&path, b"new save")?;
        assert!(lib.finish(pair, Err(anyhow::anyhow!("busy"))).is_err());
        assert_eq!(fs::read(&path)?, b"new save");
        assert!(!info(&path).exists());
        assert_eq!(fs::read(&copy)?, XML);
        assert_eq!(annotation(&copy)["note"], "old");
        Ok(())
    }
    #[test]
    fn portable_code() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let mut lib = Library::default();
        lib.set_root(tmp.path())?;
        let mut z = flate2::write::ZlibEncoder::new(Vec::new(), Default::default());
        z.write_all(XML)?;
        let code = base64::engine::general_purpose::URL_SAFE.encode(z.finish()?);
        assert_eq!(lib.import_code(&code, "QA")?, "QA");
        assert!(lib.import_code("broken", "QA").is_err());
        assert!(
            lib.import(b"<!DOCTYPE test><PathOfBuilding2/>", "invalid")
                .is_err()
        );
        assert!(!external("https://user:pass@example.org/"));
        Ok(())
    }
}
