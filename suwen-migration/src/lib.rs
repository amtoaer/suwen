pub use sea_orm_migration::prelude::*;

mod m20250802_051117_init;
mod m20261223_000001_github_oauth;

pub struct Migrator;

#[async_trait::async_trait]
impl MigratorTrait for Migrator {
    fn migrations() -> Vec<Box<dyn MigrationTrait>> {
        vec![
            Box::new(m20250802_051117_init::Migration),
            Box::new(m20261223_000001_github_oauth::Migration),
        ]
    }
}
