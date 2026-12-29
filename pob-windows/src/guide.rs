use anyhow::{Context, Result, ensure};
use rusqlite::{Connection, OpenFlags, params};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
};

const NAME: &str = "PoE2-Guide.sqlite";
pub const LATEST: &str = "https://github.com/sysroad/poe2building/releases/latest";
type Metadata = HashMap<String, String>;

#[derive(Clone, Default)]
pub struct Guide {
    path: PathBuf,
    pub version: String,
    content: String,
}

pub fn version(text: &str, n: usize) -> Result<Vec<u32>> {
    let parts = text
        .split('.')
        .map(str::parse)
        .collect::<Result<Vec<_>, _>>()?;
    ensure!(parts.len() == n, "invalid version");
    Ok(parts)
}

fn open(file: &Path, patch: bool, write: bool) -> Result<Connection> {
    let db = Connection::open_with_flags(
        file,
        if write {
            OpenFlags::SQLITE_OPEN_READ_WRITE
        } else {
            OpenFlags::SQLITE_OPEN_READ_ONLY
        },
    )?;
    db.execute_batch("PRAGMA trusted_schema=OFF;")?;
    let ok:bool=db.query_row("SELECT (SELECT application_id FROM pragma_application_id)=?1
        AND (SELECT user_version FROM pragma_user_version)=1
        AND (SELECT count(*) FROM sqlite_master WHERE type='table' AND name IN ('metadata','files') AND sql NOT LIKE 'CREATE VIRTUAL%')=2
        AND NOT EXISTS (SELECT 1 FROM sqlite_master WHERE type IN ('view','trigger'))",
        [1347372338+patch as i32],|row|row.get(0))?;
    ensure!(ok, "정보 DB 형식이 올바르지 않습니다.");
    Ok(db)
}
fn metadata(db: &Connection) -> Result<Metadata> {
    let mut q = db.prepare("SELECT key,value FROM metadata LIMIT 32")?;
    let meta = q
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<Metadata>>()?;
    version(meta.get("version").context("missing version")?, 4)?;
    ensure!(
        meta.get("content")
            .is_some_and(|v| v.len() == 64 && v.bytes().all(|b| b.is_ascii_hexdigit())),
        "invalid content id"
    );
    Ok(meta)
}
impl Guide {
    fn verify(file: &Path) -> Result<Self> {
        let db = open(file, false, false)?;
        let m = metadata(&db)?;
        let mut sha = Sha256::new();
        let mut campaign = false;
        let mut q = db.prepare("SELECT path,part,bytes FROM files ORDER BY path,part")?;
        let mut rows = q.query([])?;
        while let Some(row) = rows.next()? {
            let key = row.get_ref(0)?.as_str()?;
            campaign |= key == "/api/guide/campaign";
            sha.update(key);
            sha.update([0]);
            sha.update(row.get_ref(1)?.as_str()?);
            sha.update([0]);
            sha.update(Sha256::digest(row.get_ref(2)?.as_blob()?));
        }
        ensure!(
            campaign && format!("{:x}", sha.finalize()) == m["content"],
            "정보 DB 검증에 실패했습니다."
        );
        Ok(Self {
            path: file.to_owned(),
            version: m["version"].clone(),
            content: m["content"].clone(),
        })
    }
    pub fn find(home: &Path, install: &Path) -> Self {
        [home, install]
            .into_iter()
            .find_map(|d| Self::verify(&d.join(NAME)).ok())
            .unwrap_or_default()
    }
    pub fn read(&self, key: &str) -> Result<Vec<u8>> {
        let db = open(&self.path, false, false)?;
        let mut q = db.prepare("SELECT bytes FROM files WHERE path=?1 ORDER BY part")?;
        let mut rows = q.query([key])?;
        let array = key.starts_with("/api/guide/")
            || key.ends_with("/skills")
            || key.ends_with("/passives");
        let mut data = Vec::new();
        while let Some(row) = rows.next()? {
            if array {
                data.push(if data.is_empty() { b'[' } else { b',' })
            }
            data.extend_from_slice(row.get_ref(0)?.as_blob()?);
            ensure!(data.len() <= 32 << 20, "resource too large");
        }
        ensure!(!data.is_empty(), "not found");
        if array {
            data.push(b']');
        }
        Ok(data)
    }
    fn apply(&self, patch: &Path, temp: &Path) -> Result<()> {
        let changes = open(patch, true, false)?;
        let m = metadata(&changes)?;
        ensure!(
            m.get("base_version") == Some(&self.version)
                && m.get("base_content") == Some(&self.content)
                && version(&m["version"], 4)? > version(&self.version, 4)?,
            "wrong patch base"
        );
        std::io::copy(
            &mut fs::File::open(&self.path)?,
            &mut fs::File::create(temp)?,
        )?;
        let mut db = open(temp, false, true)?;
        let tx = db.transaction()?;
        let mut q = changes.prepare("SELECT path,part,bytes FROM files")?;
        let mut rows = q.query([])?;
        while let Some(row) = rows.next()? {
            let (path, part) = (row.get_ref(0)?.as_str()?, row.get_ref(1)?.as_str()?);
            if let Some(bytes) = row.get_ref(2)?.as_blob_or_null()? {
                tx.execute(
                    "INSERT OR REPLACE INTO files VALUES(?1,?2,?3)",
                    params![path, part, bytes],
                )?;
            } else {
                tx.execute(
                    "DELETE FROM files WHERE path=?1 AND part=?2",
                    params![path, part],
                )?;
            }
        }
        tx.execute("DELETE FROM metadata", [])?;
        for (key, value) in m {
            if !key.starts_with("base_") {
                tx.execute("INSERT INTO metadata VALUES(?1,?2)", [key, value])?;
            }
        }
        tx.commit()?;
        Ok(())
    }

    // The whole operation runs on a worker. Only publish a verified replacement.
    pub fn update(&mut self, home: &Path, local: Option<&Path>) -> Result<(bool, String)> {
        let fetch = |name: &str, out: &mut dyn Write, max: u64| -> Result<()> {
            if let Some(dir) = local {
                let count = std::io::copy(&mut fs::File::open(dir.join(name))?.take(max + 1), out)?;
                ensure!(count <= max, "oversize file");
                return Ok(());
            }
            #[cfg(windows)]
            return crate::system::download(name, out, max);
            #[cfg(not(windows))]
            anyhow::bail!("network unavailable")
        };
        let mut data = Vec::new();
        fetch("updates.json", &mut data, 1 << 20)?;
        let feed: Value = serde_json::from_slice(&data)?;
        ensure!(feed["format"] == 1, "unknown update format");
        let app = feed["appVersion"]
            .as_str()
            .context("app version")?
            .to_owned();
        version(&app, 3)?;
        let target = feed["database"]["version"].as_str().context("DB version")?;
        let next = version(target, 4)?;
        if !self.version.is_empty() && next <= version(&self.version, 4)? {
            return Ok((false, app));
        }
        let patch = feed["patches"]
            .as_array()
            .context("patch list")?
            .iter()
            .find(|p| {
                !self.version.is_empty()
                    && p["from"] == self.version
                    && p["baseContent"] == self.content
            });
        let item = patch.unwrap_or(&feed["full"]);
        let name = item["file"].as_str().context("asset name")?;
        let size = item["size"].as_u64().context("asset size")?;
        ensure!(
            (1..=536870912).contains(&size)
                && name.len() <= 160
                && !name.starts_with('.')
                && name
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"_.-".contains(&b))
                && name.ends_with(if patch.is_some() {
                    ".poe2patch"
                } else {
                    ".sqlite"
                }),
            "invalid asset"
        );
        let temp = tempfile::tempdir_in(home)?;
        let input = temp.path().join("input");
        let mut file = fs::File::create(&input)?;
        fetch(name, &mut file, size)?;
        file.sync_all()?;
        drop(file);
        let mut sha = Sha256::new();
        ensure!(
            std::io::copy(&mut fs::File::open(&input)?, &mut sha)? == size
                && item["sha256"] == format!("{:x}", sha.finalize()),
            "checksum mismatch"
        );
        let ready = if patch.is_some() {
            let updated = temp.path().join("updated");
            self.apply(&input, &updated)?;
            updated
        } else {
            input
        };
        let mut guide = Self::verify(&ready)?;
        ensure!(
            guide.version == target && feed["database"]["content"] == guide.content,
            "not the requested DB"
        );
        guide.path = home.join(NAME);
        fs::rename(ready, &guide.path)?;
        *self = guide;
        Ok((true, app))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn install_patch_and_reject_corruption() -> Result<()> {
        let Some(folder) = std::env::var_os("POB_TEST_DB") else {
            return Ok(());
        };
        let release = PathBuf::from(folder);
        let tmp = tempfile::tempdir()?;
        let home = tmp.path();
        let mut guide = Guide::default();
        assert!(guide.update(home, Some(&release))?.0);
        assert!(!guide.update(home, Some(&release))?.0);
        assert!(serde_json::from_slice::<Value>(&guide.read("/api/guide/campaign")?)?.is_array());
        let db = home.join(NAME);
        fs::copy(release.join("old.sqlite"), &db)?;
        let mut guide = Guide::find(home, home);
        assert_eq!(guide.version, "2025.1.1.1");
        let corrupt = home.join("bad");
        fs::create_dir(&corrupt)?;
        let mut feed: Value = serde_json::from_slice(&fs::read(release.join("updates.json"))?)?;
        let record = &mut feed["patches"][0];
        let broken = fs::read(release.join("broken.poe2patch"))?;
        fs::write(corrupt.join(record["file"].as_str().unwrap()), &broken)?;
        record["sha256"] = Value::String(format!("{:x}", Sha256::digest(&broken)));
        record["size"] = Value::from(broken.len());
        fs::write(corrupt.join("updates.json"), feed.to_string())?;
        assert!(guide.update(home, Some(&corrupt)).is_err());
        assert_eq!(Guide::verify(&db)?.version, "2025.1.1.1");
        assert!(guide.update(home, Some(&release))?.0);
        assert_eq!(guide.version, "2099.1.1.1");
        assert!(guide.read("/removed").is_err());
        guide.read("/assets/crest.svg")?;
        Ok(())
    }
}
