use sea_orm::TransactionTrait;
use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        // Replace just the NOT NULL columns. Dropping the user table would cascade
        // to the site, identities and interactions in existing SQLite databases.
        let txn = manager.get_connection().begin().await?;
        txn.execute_unprepared(
            "ALTER TABLE user ADD COLUMN github_id INTEGER;
             CREATE UNIQUE INDEX idx_user_github_id ON user (github_id);
             CREATE UNIQUE INDEX idx_identity_user_id ON identity (user_id);
             ALTER TABLE user RENAME COLUMN email TO old_email;
             ALTER TABLE user RENAME COLUMN password_hash TO old_hash;
             ALTER TABLE user ADD COLUMN email TEXT;
             ALTER TABLE user ADD COLUMN password_hash VARCHAR(256);
             UPDATE user SET email = old_email, password_hash = old_hash;
             ALTER TABLE user DROP COLUMN old_email;
             ALTER TABLE user DROP COLUMN old_hash;",
        )
        .await?;
        txn.commit().await
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let txn = manager.get_connection().begin().await?;
        if txn
            .query_one(sea_orm::Statement::from_string(
                sea_orm::DbBackend::Sqlite,
                "SELECT 1 FROM user WHERE github_id IS NOT NULL LIMIT 1",
            ))
            .await?
            .is_some()
        {
            return Err(DbErr::Migration(
                "Cannot remove GitHub IDs while GitHub users exist".into(),
            ));
        }
        txn.execute_unprepared(
            "DROP INDEX idx_identity_user_id;
             DROP INDEX idx_user_github_id;
             ALTER TABLE user DROP COLUMN github_id;
             ALTER TABLE user RENAME COLUMN email TO old_email;
             ALTER TABLE user RENAME COLUMN password_hash TO old_hash;
             ALTER TABLE user ADD COLUMN email TEXT NOT NULL DEFAULT '';
             ALTER TABLE user ADD COLUMN password_hash VARCHAR(256) NOT NULL DEFAULT '';
             UPDATE user SET email = coalesce(old_email, ''), password_hash = coalesce(old_hash, '');
             ALTER TABLE user DROP COLUMN old_email;
             ALTER TABLE user DROP COLUMN old_hash;",
        )
        .await?;
        txn.commit().await
    }
}
