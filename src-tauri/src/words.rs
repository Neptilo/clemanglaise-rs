use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use crate::{auth, local_field, DATABASE_FILE};

/// The most word rows one search answers. The other endpoint caps its query at
/// the same number, since a screen renders every row it receives.
const SEARCH_RESULTS_LIMIT: u32 = 16;

#[derive(Debug, Serialize, Deserialize)]
pub struct Word {
    pub id: i32,
    pub list_id: i32,
    pub word: String,
    pub meaning: String,
    pub nature: String,
    pub pronunciation: String,
    pub comment: String,
    pub example: String,
    pub hint: String,
    pub tag_ids: Vec<i32>,
    /// The same tags by name, so a result row can print them without a lookup
    /// per word. Absent from the single-word reads, which show ids only.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tags: Vec<WordTag>,
}
#[derive(Debug, Serialize, Deserialize)]
pub struct WordTag {
    pub id: i32,
    pub name: String,
}
#[derive(Debug, Deserialize)]
pub struct WordInput {
    pub id: Option<i32>,
    pub list_id: i32,
    pub remote: bool,
    pub word: String,
    pub meaning: String,
    pub nature: String,
    pub pronunciation: String,
    pub comment: String,
    pub example: String,
    pub hint: String,
    pub tag_ids: Vec<i32>,
}

#[tauri::command]
pub async fn fetch_word(list_id: i32, word_id: i32, remote: bool) -> Result<Word, String> {
    if remote {
        let body = remote_get(
            "get_word.php",
            &[
                ("list_id", list_id.to_string()),
                ("word_id", word_id.to_string()),
            ],
        )
        .await?;
        return parse_remote_word(&body, list_id, word_id);
    }

    let conn = Connection::open(DATABASE_FILE).map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT id, list_id, word, meaning, nature, pronunciation, comment, example, hint \
             FROM words WHERE id=?1 AND list_id=?2",
        )
        .map_err(|e| e.to_string())?;
    let mut rows = stmt
        .query(params![word_id, list_id])
        .map_err(|e| e.to_string())?;
    let row = rows
        .next()
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Word not found in this vocabulary list.".to_string())?;
    let mut word = Word {
        id: row.get(0).map_err(|e| e.to_string())?,
        list_id: row.get(1).map_err(|e| e.to_string())?,
        word: row
            .get::<_, Option<String>>(2)
            .map_err(|e| e.to_string())?
            .unwrap_or_default(),
        meaning: row
            .get::<_, Option<String>>(3)
            .map_err(|e| e.to_string())?
            .unwrap_or_default(),
        nature: row
            .get::<_, Option<String>>(4)
            .map_err(|e| e.to_string())?
            .unwrap_or_default(),
        pronunciation: row
            .get::<_, Option<String>>(5)
            .map_err(|e| e.to_string())?
            .unwrap_or_default(),
        comment: row
            .get::<_, Option<String>>(6)
            .map_err(|e| e.to_string())?
            .unwrap_or_default(),
        example: row
            .get::<_, Option<String>>(7)
            .map_err(|e| e.to_string())?
            .unwrap_or_default(),
        hint: row
            .get::<_, Option<String>>(8)
            .map_err(|e| e.to_string())?
            .unwrap_or_default(),
        tag_ids: Vec::new(),
        tags: Vec::new(),
    };
    word.tag_ids = local_tag_ids(&conn, word_id)?;
    Ok(word)
}

/// The tag ids of one word, read from a local database in a single query. The
/// single-word read and the search decode the same rows, so they read them the
/// same way.
fn local_tag_ids(conn: &Connection, word_id: i32) -> Result<Vec<i32>, String> {
    conn.prepare("SELECT tag_id FROM words_tags WHERE word_id=?1")
        .map_err(|e| e.to_string())?
        .query_map([word_id], |r| r.get(0))
        .map_err(|e| e.to_string())?
        .collect::<rusqlite::Result<Vec<i32>>>()
        .map_err(|e| e.to_string())
}

/// The words of one list whose word, meaning or pronunciation contains `text`,
/// optionally narrowed to a tag selection. An empty `text` lists every word.
#[tauri::command]
pub async fn search_words(
    list_id: i32,
    text: String,
    tag_ids: Vec<i32>,
    untagged: bool,
    remote: bool,
) -> Result<Vec<Word>, String> {
    if remote {
        let body = remote_get(
            "search_words.php",
            &[
                ("list_id", list_id.to_string()),
                ("string", text),
                ("tag_ids", joined_tag_ids(&tag_ids)),
                ("untagged", untagged.to_string()),
            ],
        )
        .await?;
        return parse_remote_words(&body, list_id);
    }

    let conn = Connection::open(DATABASE_FILE).map_err(|e| e.to_string())?;
    search_local(&conn, list_id, &text, &tag_ids, untagged)
}

/// Read the matching words of one list from a local database. Separated from the
/// command so it can run against any connection, including a throwaway one.
fn search_local(
    conn: &Connection,
    list_id: i32,
    text: &str,
    tag_ids: &[i32],
    untagged: bool,
) -> Result<Vec<Word>, String> {
    let untagged_cond = "NOT EXISTS (SELECT 1 FROM words_tags WHERE word_id = words.id)";
    let selected = tag_ids.iter().copied().filter(|id| *id > 0).collect::<Vec<_>>();
    let tags_cond = if selected.is_empty() {
        if untagged { untagged_cond.to_string() } else { "1".to_string() }
    } else {
        let placeholders = selected.iter().map(|_| "?").collect::<Vec<_>>().join(",");
        let tagged = format!(
            "EXISTS (SELECT 1 FROM words_tags WHERE word_id = words.id AND tag_id IN ({placeholders}))"
        );
        // The tag rows of a word are many, so each condition is an EXISTS
        // rather than a join: a join answers the word once per matching tag.
        if untagged { format!("({tagged} OR {untagged_cond})") } else { tagged }
    };
    // A list can hold far more words than a screen renders, so the answer is
    // capped by the shared cap every screen carries rather than merely ordered.
    let sql = format!(
        "SELECT id, word, meaning, nature, pronunciation, comment, example, hint \
         FROM words WHERE list_id = ?1 AND (word LIKE ?2 OR meaning LIKE ?2 OR pronunciation LIKE ?2) \
         AND {tags_cond} ORDER BY word LIMIT {SEARCH_RESULTS_LIMIT}"
    );
    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let pattern = format!("%{text}%");
    let mut query_params = vec![
        rusqlite::types::Value::Integer(list_id.into()),
        rusqlite::types::Value::Text(pattern),
    ];
    query_params.extend(
        selected
            .iter()
            .map(|id| rusqlite::types::Value::Integer((*id).into())),
    );
    let mut rows = stmt
        .query(rusqlite::params_from_iter(query_params))
        .map_err(|e| e.to_string())?;

    let mut words = Vec::new();
    while let Some(row) = rows.next().map_err(|e| e.to_string())? {
        let id = row.get::<_, i32>(0).map_err(|e| e.to_string())?;
        words.push(Word {
            id,
            list_id,
            word: local_field(&row, 1)?,
            meaning: local_field(&row, 2)?,
            nature: local_field(&row, 3)?,
            pronunciation: local_field(&row, 4)?,
            comment: local_field(&row, 5)?,
            example: local_field(&row, 6)?,
            hint: local_field(&row, 7)?,
            tag_ids: Vec::new(),
            tags: Vec::new(),
        });
    }
    drop(rows);
    drop(stmt);

    for word in &mut words {
        word.tag_ids = local_tag_ids(conn, word.id)?;
        word.tags = local_tag_names(conn, &word.tag_ids)?;
    }
    Ok(words)
}

/// The tags of one word as `{id, name}` pairs, for a screen that prints them
/// rather than only editing them.
fn local_tag_names(conn: &Connection, tag_ids: &[i32]) -> Result<Vec<WordTag>, String> {
    let mut tags = Vec::new();
    for id in tag_ids {
        if let Ok(name) = conn.query_row("SELECT name FROM tags WHERE id=?1", [id], |r| r.get(0)) {
            tags.push(WordTag { id: *id, name });
        }
    }
    tags.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(tags)
}

fn joined_tag_ids(tag_ids: &[i32]) -> String {
    tag_ids
        .iter()
        .map(i32::to_string)
        .collect::<Vec<_>>()
        .join(",")
}

/// Decode the search endpoint's array of word records, which omits `list_id`
/// for the same reason `get_word.php` does: the request already scoped them.
fn parse_remote_words(body: &str, list_id: i32) -> Result<Vec<Word>, String> {
    let mut values: Vec<serde_json::Value> =
        serde_json::from_str(body).map_err(|e| format!("Invalid search response: {e}"))?;
    for value in &mut values {
        if let Some(object) = value.as_object_mut() {
            object.insert("list_id".into(), serde_json::Value::from(list_id));
        }
    }
    serde_json::from_value(serde_json::Value::Array(values))
        .map_err(|e| format!("Invalid search response: {e}"))
}

#[tauri::command]
pub async fn fetch_word_tags(list_id: i32, remote: bool) -> Result<Vec<WordTag>, String> {
    if remote {
        let body = remote_get("find_used_tags.php", &[("list_id", list_id.to_string())]).await?;
        return parse_tags(&body);
    }
    let conn = Connection::open(DATABASE_FILE).map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT DISTINCT t.id, t.name FROM tags t \
             LEFT JOIN words_tags wt ON wt.tag_id=t.id \
             LEFT JOIN words w ON w.id=wt.word_id \
             WHERE w.list_id=?1 OR w.id IS NULL ORDER BY t.name",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([list_id], |r| {
            Ok(WordTag {
                id: r.get(0)?,
                name: r.get(1)?,
            })
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<rusqlite::Result<Vec<_>>>()
        .map_err(|e| e.to_string())
}
#[tauri::command]
pub async fn save_word(word: WordInput) -> Result<(), String> {
    if word.remote {
        let mut fields = vec![
            ("list_id", word.list_id.to_string()),
            ("word", word.word),
            ("meaning", word.meaning),
            ("nature", word.nature),
            ("pronunciation", word.pronunciation),
            ("comment", word.comment),
            ("example", word.example),
            ("hint", word.hint),
        ];
        let endpoint = if let Some(id) = word.id {
            fields.push(("id", id.to_string()));
            "update_word.php"
        } else {
            "add_word.php"
        };
        for id in word.tag_ids {
            fields.push(("tag_ids[]", id.to_string()));
        }
        let client = auth::get_http_client().clone();
        let response = client
            .post(auth::api_url() + endpoint)
            .form(&fields)
            .send()
            .await
            .map_err(|e| e.to_string())?;
        let status = response.status();
        let text = response.text().await.map_err(|e| e.to_string())?;
        if !status.is_success() {
            // The endpoint answers {error} with the status that carries the
            // meaning, so surface that message rather than the raw body.
            return Err(match serde_json::from_str::<serde_json::Value>(&text) {
                Ok(value) => value
                    .get("error")
                    .and_then(|e| e.as_str())
                    .map(str::to_string)
                    .unwrap_or_else(|| format!("Server returned {status}.")),
                Err(_) if text.trim().is_empty() => format!("Server returned {status}."),
                Err(_) => text,
            });
        }
        return Ok(());
    }
    let mut conn = Connection::open(DATABASE_FILE).map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    if let Some(id) = word.id {
        let count = tx
            .execute(
                "UPDATE words SET word=?1, meaning=?2, nature=?3, pronunciation=?4, \
                 comment=?5, example=?6, hint=?7 WHERE id=?8 AND list_id=?9",
                params![
                    word.word.trim(),
                    word.meaning.trim(),
                    word.nature,
                    word.pronunciation.trim(),
                    word.comment.trim(),
                    word.example.trim(),
                    word.hint.trim(),
                    id,
                    word.list_id
                ],
            )
            .map_err(|e| e.to_string())?;
        if count != 1 {
            return Err("Word not found in this list.".into());
        }
        tx.execute("DELETE FROM words_tags WHERE word_id=?1", [id])
            .map_err(|e| e.to_string())?;
        for tag in word.tag_ids {
            tx.execute(
                "INSERT INTO words_tags(word_id,tag_id) VALUES(?1,?2)",
                params![id, tag],
            )
            .map_err(|e| e.to_string())?;
        }
    } else {
        tx.execute(
            "INSERT INTO words(list_id, word, meaning, nature, pronunciation, comment, example, hint) \
             VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                word.list_id,
                word.word.trim(),
                word.meaning.trim(),
                word.nature,
                word.pronunciation.trim(),
                word.comment.trim(),
                word.example.trim(),
                word.hint.trim()
            ],
        )
        .map_err(|e| e.to_string())?;
        let id = tx.last_insert_rowid();
        for tag in word.tag_ids {
            tx.execute(
                "INSERT INTO words_tags(word_id,tag_id) VALUES(?1,?2)",
                params![id, tag],
            )
            .map_err(|e| e.to_string())?;
        }
    }
    tx.commit().map_err(|e| e.to_string())
}

fn parse_remote_word(body: &str, list_id: i32, word_id: i32) -> Result<Word, String> {
    let mut value: serde_json::Value = serde_json::from_str(body).map_err(|e| e.to_string())?;
    let response_word_id = value
        .get("id")
        .and_then(serde_json::Value::as_i64)
        .ok_or_else(|| "Invalid word response: missing id.".to_string())?;
    if response_word_id != i64::from(word_id) {
        return Err("Word not found in this vocabulary list.".into());
    }
    if let Some(object) = value.as_object_mut() {
        object.insert("list_id".into(), serde_json::Value::from(list_id));
    }
    serde_json::from_value(value).map_err(|e| e.to_string())
}

async fn remote_get(endpoint: &str, params: &[(&str, String)]) -> Result<String, String> {
    let url = format!("{}{}", auth::api_url(), endpoint);
    let client = auth::get_http_client().clone();
    let response = client
        .get(url)
        .query(params)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err(format!("Server returned {}", response.status()));
    }
    response.text().await.map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::{
        parse_remote_word, parse_remote_words, parse_tags, search_local, SEARCH_RESULTS_LIMIT,
    };
    use rusqlite::Connection;

    /// The two tables the search reads, with the nullable text columns a legacy
    /// row can carry.
    fn search_fixture() -> Connection {
        let conn = Connection::open_in_memory().expect("in-memory database");
        conn.execute_batch(
            "CREATE TABLE words (id INTEGER PRIMARY KEY, list_id INTEGER NOT NULL,
                 word TEXT, meaning TEXT, nature TEXT, pronunciation TEXT,
                 comment TEXT, example TEXT, hint TEXT);
             CREATE TABLE words_tags (word_id INTEGER NOT NULL, tag_id INTEGER NOT NULL);
             INSERT INTO words VALUES (1, 4, 'chat', 'cat', 'n', 'sha', NULL, NULL, NULL);
             INSERT INTO words VALUES (2, 4, 'chien', 'dog', 'n', '', '', '', '');
             INSERT INTO words VALUES (3, 4, 'chatoyer', 'to shimmer', 'v', '', '', '', '');
             INSERT INTO words VALUES (5, 7, 'chat', 'cat', 'n', '', '', '', '');
             INSERT INTO words_tags VALUES (1, 2);
             INSERT INTO words_tags VALUES (1, 3);
             INSERT INTO words_tags VALUES (3, 3);",
        )
        .expect("fixture schema");
        conn
    }

    #[test]
    fn search_words_response_carries_every_record_with_the_requested_list() {
        let body = r#"[{"id":1,"word":"chat","meaning":"cat","nature":"n","pronunciation":"sha","comment":"","example":"","hint":"","tag_ids":[2]},
                       {"id":3,"word":"chatoyer","meaning":"to shimmer","nature":"v","pronunciation":"","comment":"","example":"","hint":"","tag_ids":[]}]"#;
        let words = parse_remote_words(body, 4).expect("valid search response");
        assert_eq!(words.len(), 2);
        assert_eq!(words[0].list_id, 4);
        assert_eq!(words[1].word, "chatoyer");
        assert_eq!(words[0].tag_ids, vec![2]);
    }

    #[test]
    fn a_text_found_only_in_the_translation_still_matches_the_word() {
        let conn = search_fixture();
        // "dog" appears in the meaning column alone: a search that only read the
        // word column would answer nothing.
        let words = search_local(&conn, 4, "dog", &[], false).expect("search runs");
        assert_eq!(words.len(), 1);
        assert_eq!(words[0].word, "chien");
    }

    #[test]
    fn a_search_answers_no_more_rows_than_the_screen_shows() {
        let conn = search_fixture();
        // A broad search of a real list matches thousands of words, and the
        // client renders every row it is sent: the answer is capped, so a
        // screen cannot be handed more than it can show.
        for id in 100..140 {
            conn.execute(
                "INSERT INTO words (id, list_id, word, meaning, nature, pronunciation, \
                 comment, example, hint) VALUES (?1, 4, ?2, '', 'n', '', '', '', '')",
                rusqlite::params![id, format!("chat{id}")],
            )
            .expect("fixture row");
        }
        let words = search_local(&conn, 4, "chat", &[], false).expect("search runs");
        assert_eq!(words.len(), SEARCH_RESULTS_LIMIT as usize);
    }

    #[test]
    fn a_search_stays_inside_the_list_it_names() {
        let conn = search_fixture();
        let words = search_local(&conn, 4, "chat", &[], false).expect("search runs");
        let words: Vec<_> = words.into_iter().map(|word| word.word).collect();
        assert_eq!(words, vec!["chat", "chatoyer"]);
    }

    #[test]
    fn a_word_carrying_several_selected_tags_is_answered_once() {
        let conn = search_fixture();
        // Word 1 carries tags 2 and 3, and word 3 carries tag 3. Both are
        // selected, so word 1 matches on two tag rows: a join would answer it
        // twice and the list would show the same word on two rows.
        let words = search_local(&conn, 4, "chat", &[2, 3], false).expect("search runs");
        assert_eq!(words.iter().filter(|word| word.id == 1).count(), 1);
        assert_eq!(words.len(), 2);
    }

    #[test]
    fn a_tag_selection_excludes_the_untagged_words_unless_asked_for_them() {
        let conn = search_fixture();
        let tagged_only = search_local(&conn, 4, "", &[2], false).expect("search runs");
        assert_eq!(tagged_only.len(), 1);

        // Word 2 is the only word of the list carrying no tag at all, so the
        // flag is the only way it comes back beside the tagged one.
        let with_untagged = search_local(&conn, 4, "", &[2], true).expect("search runs");
        assert_eq!(with_untagged.len(), 2);
    }

    #[test]
    fn remote_word_response_without_list_id_is_completed() {
        let body = r#"{"id":9,"word":"chat","meaning":"cat","nature":"n","pronunciation":"sha","comment":"","example":"","hint":"","tag_ids":[2]}"#;
        let word = parse_remote_word(body, 4, 9).expect("valid remote word");
        assert_eq!(word.id, 9);
        assert_eq!(word.list_id, 4);
        assert_eq!(word.tag_ids, vec![2]);
    }

    #[test]
    fn remote_word_response_for_another_id_is_rejected() {
        let body = r#"{"id":10,"word":"chat","meaning":"cat","nature":"n","pronunciation":"sha","comment":"","example":"","hint":"","tag_ids":[]}"#;
        assert!(parse_remote_word(body, 4, 9).is_err());
    }

    #[test]
    fn tag_list_response_is_read_as_json() {
        let tags = parse_tags(r#"[{"id":2,"name":"Nouns"},{"id":3,"name":"Verbs"}]"#)
            .expect("valid tag list");
        assert_eq!(tags.len(), 2);
        assert_eq!(tags[0].id, 2);
        assert_eq!(tags[0].name, "Nouns");
        assert_eq!(tags[1].id, 3);
        assert_eq!(tags[1].name, "Verbs");
    }

    #[test]
    fn tag_list_response_that_is_not_json_is_rejected() {
        assert!(parse_tags("2\nNouns\n3\n").is_err());
    }
}

fn parse_tags(body: &str) -> Result<Vec<WordTag>, String> {
    serde_json::from_str(body).map_err(|e| format!("Invalid tag list response: {}", e))
}
