use std::time::Duration;

use anyhow::{Context, Result, ensure};
use reqwest::{Client, Url, header, redirect};
use sea_orm::sea_query::OnConflict;
use sea_orm::{ColumnTrait, DatabaseConnection, EntityTrait, QueryFilter, Set, TransactionTrait, TryInsertResult};
use serde::Deserialize;
use suwen_config::GitHubOAuth;
use suwen_entity::{identity, user};
use uuid::Uuid;

pub(crate) struct GitHub {
    client: Client,
    pub client_id: String,
    client_secret: String,
    pub callback: Url,
    pub token_url: String,
    pub user_url: String,
}

#[derive(Deserialize)]
struct AccessToken {
    access_token: String,
}

#[derive(Deserialize)]
pub(crate) struct Profile {
    id: i64,
    login: String,
    avatar_url: String,
}

impl GitHub {
    pub fn new(config: &GitHubOAuth, host_url: &str) -> Result<Self> {
        ensure!(
            !config.client_id.trim().is_empty() && !config.client_secret.trim().is_empty(),
            "Missing GitHub OAuth credentials"
        );
        let origin = Url::parse(host_url).context("Invalid host_url for GitHub OAuth")?;
        ensure!(
            (origin.scheme() == "https"
                || (origin.scheme() == "http"
                    && matches!(origin.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"))))
                && origin.path() == "/"
                && origin.query().is_none()
                && origin.fragment().is_none()
                && origin.username().is_empty()
                && origin.password().is_none(),
            "GitHub OAuth requires an HTTPS origin in host_url (HTTP allowed on localhost)"
        );
        Ok(Self {
            client: Client::builder()
                .redirect(redirect::Policy::none())
                .timeout(Duration::from_secs(10))
                .user_agent("Suwen")
                .build()?,
            client_id: config.client_id.clone(),
            client_secret: config.client_secret.clone(),
            callback: origin.join("/api/auth/github/callback")?,
            token_url: "https://github.com/login/oauth/access_token".into(),
            user_url: "https://api.github.com/user".into(),
        })
    }

    pub async fn profile(&self, code: &str, verifier: &str) -> Result<Profile> {
        let token = self
            .client
            .post(&self.token_url)
            .header(header::ACCEPT, "application/json")
            .form(&[
                ("client_id", self.client_id.as_str()),
                ("client_secret", self.client_secret.as_str()),
                ("redirect_uri", self.callback.as_str()),
                ("code", code),
                ("code_verifier", verifier),
            ])
            .send()
            .await?
            .error_for_status()?
            .json::<AccessToken>()
            .await?;
        let profile = self
            .client
            .get(&self.user_url)
            .header(header::ACCEPT, "application/vnd.github+json")
            .bearer_auth(token.access_token)
            .send()
            .await?
            .error_for_status()?
            .json::<Profile>()
            .await?;
        ensure!(profile.id > 0 && !profile.login.is_empty(), "Invalid GitHub profile");
        Ok(profile)
    }
}

pub(crate) struct Login {
    pub user_id: i32,
    pub registered: bool,
}

impl Profile {
    pub async fn login(self, conn: &DatabaseConnection, anonymous: Option<Uuid>) -> Result<Login> {
        let txn = conn.begin().await?;
        // The unique GitHub ID decides which callback may upgrade an anonymous
        // identity, even when two devices register the same account concurrently.
        let inserted = user::Entity::insert(user::ActiveModel {
            github_id: Set(Some(self.id)),
            username: Set(format!("github:{}", self.id)),
            display_name: Set(self.login.clone()),
            avatar_url: Set(self.avatar_url.clone()),
            ..Default::default()
        })
        .on_conflict(OnConflict::column(user::Column::GithubId).do_nothing().to_owned())
        .do_nothing()
        .exec(&txn)
        .await?;

        let login = if let TryInsertResult::Inserted(result) = inserted {
            let user_id = result.last_insert_id;
            let upgraded = if let Some(uuid) = anonymous {
                identity::Entity::update_many()
                    .filter(identity::Column::Uuid.eq(uuid))
                    .filter(identity::Column::UserId.is_null())
                    .set(identity::ActiveModel {
                        user_id: Set(Some(user_id)),
                        uuid: Set(None),
                        ..Default::default()
                    })
                    .exec(&txn)
                    .await?
                    .rows_affected
                    > 0
            } else {
                false
            };
            if !upgraded {
                identity::Entity::insert(identity::ActiveModel {
                    user_id: Set(Some(user_id)),
                    ..Default::default()
                })
                .exec(&txn)
                .await?;
            }
            Login {
                user_id,
                registered: true,
            }
        } else {
            let account = user::Entity::find()
                .filter(user::Column::GithubId.eq(self.id))
                .one(&txn)
                .await?
                .context("GitHub account not found")?;
            if account.display_name != self.login || account.avatar_url != self.avatar_url {
                user::Entity::update(user::ActiveModel {
                    id: Set(account.id),
                    display_name: Set(self.login),
                    avatar_url: Set(self.avatar_url),
                    updated_at: Set(chrono::Local::now()),
                    ..Default::default()
                })
                .exec(&txn)
                .await?;
            }
            Login {
                user_id: account.id,
                registered: false,
            }
        };
        txn.commit().await?;
        Ok(login)
    }
}
