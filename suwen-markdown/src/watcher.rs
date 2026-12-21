use std::path::{Path, PathBuf};
use std::time::Duration;

use anyhow::Result;
use dashmap::DashMap;
use notify::event::{CreateKind, ModifyKind, RenameMode};
use notify::{EventKind, RecursiveMode};
use notify_debouncer_full::{DebouncedEvent, new_debouncer};
use tokio::sync::mpsc;
use tokio::task::JoinHandle;
use tracing::{debug, info, warn};

use crate::markdown::slug_from_path;
use crate::{Markdown, MarkdownProcessor};

pub struct MarkdownWatcher {
    watch_path: PathBuf,
    db_sender: mpsc::UnboundedSender<MarkdownChange>,
}

#[derive(Debug)]
pub enum MarkdownChange {
    Upsert(Markdown),
    Deleted(String),
    Renamed(String, String),
    SyncExisting(Vec<String>),
}

impl MarkdownWatcher {
    pub fn new(watch_path: PathBuf, db_sender: mpsc::UnboundedSender<MarkdownChange>) -> Self {
        Self { watch_path, db_sender }
    }

    pub async fn start_watching(self) -> Result<()> {
        let (tx, mut rx) = mpsc::unbounded_channel();

        info!("Initial scan of markdown files in {:?}", self.watch_path);
        self.scan_existing_files().await?;

        let mut debouncer = new_debouncer(Duration::from_secs(2), None, move |result| {
            if let Ok(events) = result {
                for event in events {
                    let _ = tx.send(event);
                }
            }
        })?;
        debouncer.watch(&self.watch_path, RecursiveMode::NonRecursive)?;
        info!("Started watching markdown files in {:?}", self.watch_path);
        let pending_deletes = DashMap::new();
        while let Some(event) = rx.recv().await {
            debug!("Received file system event: {:?}", event);
            self.handle_event(event, &pending_deletes).await?;
        }
        Ok(())
    }

    async fn handle_event(
        &self,
        event: DebouncedEvent,
        pending_deletes: &DashMap<String, JoinHandle<()>>,
    ) -> Result<()> {
        let event = event.event;
        let Some((path, rest)) = event.paths.split_first() else {
            return Ok(());
        };
        let Some(slug) = slug_from_path(path) else {
            return Ok(());
        };
        match event.kind {
            EventKind::Modify(ModifyKind::Name(RenameMode::Both)) => {
                if let Some(new_path) = rest.first()
                    && let Some(new_slug) = slug_from_path(new_path)
                {
                    info!("Markdown file renamed from {:?} to {:?}", path, new_path);
                    let _ = self
                        .db_sender
                        .send(MarkdownChange::Renamed(slug.to_owned(), new_slug.to_owned()));
                }
            }
            EventKind::Create(CreateKind::File) | EventKind::Modify(ModifyKind::Data(_)) => {
                if let Some((_, handle)) = pending_deletes.remove(slug) {
                    info!("Cancel pending delete because of new modification: {}", slug);
                    handle.abort();
                }
                self.upsert_file(path).await;
            }
            EventKind::Remove(_) => {
                let deleted_slug = slug.to_owned();
                let sender = self.db_sender.clone();
                let handle = tokio::spawn(async move {
                    tokio::time::sleep(Duration::from_secs(10)).await;
                    let _ = sender.send(MarkdownChange::Deleted(deleted_slug));
                });
                pending_deletes.insert(slug.to_owned(), handle);
            }
            _ => {
                debug!("Unhandled file system event: {:?}", event.kind);
            }
        }
        Ok(())
    }

    async fn upsert_file(&self, path: &Path) {
        match MarkdownProcessor::get().await.process_file(path).await {
            Ok(markdown) => {
                let _ = self.db_sender.send(MarkdownChange::Upsert(markdown));
            }
            Err(e) => {
                warn!("Failed to process markdown file {:?}: {}", path, e);
            }
        }
    }

    async fn scan_existing_files(&self) -> Result<()> {
        let mut existing_slugs = Vec::new();
        let mut entries = tokio::fs::read_dir(&self.watch_path).await?;
        while let Some(entry) = entries.next_entry().await? {
            let path = entry.path();
            if let Some(slug) = slug_from_path(&path) {
                existing_slugs.push(slug.to_owned());
                self.upsert_file(&path).await;
            }
        }
        let _ = self.db_sender.send(MarkdownChange::SyncExisting(existing_slugs));
        Ok(())
    }
}
