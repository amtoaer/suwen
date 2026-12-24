use sea_orm::TransactionTrait;
use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let txn = manager.get_connection().begin().await?;
        txn.execute_unprepared(
            r#"DELETE FROM "like"
               WHERE content_metadata_id IS NOT NULL AND id NOT IN (
                   SELECT MIN(id) FROM "like"
                   GROUP BY identity_id, content_metadata_id
               );
               CREATE UNIQUE INDEX idx_like_identity_content ON "like" (identity_id, content_metadata_id);
               UPDATE content_metadata SET like_count = (
                   SELECT COUNT(*) FROM "like" WHERE content_metadata_id = content_metadata.id
               );"#,
        )
        .await?;
        txn.commit().await
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        manager
            .get_connection()
            .execute_unprepared("DROP INDEX idx_like_identity_content")
            .await?;
        Ok(())
    }
}
