//! Les réglages qu'une extension déclare, et leurs valeurs.
//!
//! Le bureau et le démon lisent le même fichier et le même formulaire : deux
//! lectures séparées finiraient par ne plus montrer la même chose.

use std::path::{Path, PathBuf};

use crate::manifest;

/// Where an extension's settings live: inside its own directory, so removing
/// the extension removes them with it. Nothing is written to the app's own
/// database or config.
pub fn config_file(root: &Path) -> PathBuf {
    root.join(".data").join("config.json")
}

pub fn read_values(root: &Path, schema: &serde_json::Value) -> serde_json::Value {
    let mut values = serde_json::Map::new();

    // Defaults come from the schema, so a field added in a plugin update shows
    // its declared default rather than a blank.
    if let Some(fields) = schema.as_object() {
        for (key, field) in fields {
            let default = field
                .get("default")
                .cloned()
                .unwrap_or(serde_json::Value::Null);
            values.insert(key.clone(), default);
        }
    }

    if let Ok(raw) = std::fs::read_to_string(config_file(root)) {
        if let Ok(serde_json::Value::Object(stored)) = serde_json::from_str(&raw) {
            for (key, value) in stored {
                values.insert(key, value);
            }
        }
    }

    serde_json::Value::Object(values)
}

/// Le formulaire d'une extension, tel qu'elle le déclare dans
/// `ui_contributions.settings_sections` — le mécanisme unique de réglages,
/// sur l'ordinateur comme sur le téléphone.
///
/// Une section devient un groupe du formulaire ; un champ y est converti au
/// vocabulaire canonique (`boolean`, `select`, `model`, `string`, `number`,
/// `prompt`). L'ancien `config.schema` reste lu en secours, pour ne pas
/// casser une extension qui ne connaît que lui.
pub fn manifest_schema(root: &Path) -> serde_json::Value {
    let Ok(m) = manifest::load(root) else {
        return serde_json::Value::Null;
    };

    let mut schema = serde_json::Map::new();
    for section in &m.ui.settings_sections {
        for field in &section.fields {
            let kind = match field.kind.as_str() {
                "boolean" | "toggle" => "boolean",
                "select" | "choice" => "select",
                "model" => "model",
                "number" => "number",
                "prompt" => "prompt",
                "action" => "action",
                _ => "string",
            };
            let mut f = serde_json::Map::new();
            f.insert("type".into(), serde_json::Value::String(kind.into()));
            f.insert(
                "title".into(),
                serde_json::Value::String(field.label.clone()),
            );
            if let Some(hint) = &field.hint {
                f.insert(
                    "description".into(),
                    serde_json::Value::String(hint.clone()),
                );
            }
            if !field.options.is_empty() {
                f.insert("options".into(), serde_json::json!(field.options));
            }
            if let Some(default) = &field.default {
                f.insert("default".into(), serde_json::Value::String(default.clone()));
            }
            if let (Some(tool), "action") = (&field.tool, kind) {
                f.insert("tool".into(), serde_json::Value::String(tool.clone()));
            }
            // Le groupe du formulaire, c'est la section.
            f.insert(
                "group".into(),
                serde_json::Value::String(section.title.clone()),
            );
            schema.insert(field.key.clone(), serde_json::Value::Object(f));
        }
    }

    if schema.is_empty() {
        // Aucune section déclarée : secours sur l'ancien `config.schema`.
        if let Some(c) = m.config {
            return c.schema;
        }
        return serde_json::Value::Null;
    }
    serde_json::Value::Object(schema)
}
