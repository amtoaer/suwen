use std::sync::Arc;

use anyhow::{Context, Result, ensure};
use axum::extract::FromRequestParts;
use axum::http::request::Parts;
use axum_extra::extract::CookieJar;
use axum_extra::extract::cookie::{Cookie, SameSite};
use jsonwebtoken::{DecodingKey, EncodingKey, Header, Validation};
use reqwest::Url;
use sea_orm::sea_query::OnConflict;
use sea_orm::{ColumnTrait, DatabaseConnection, DatabaseTransaction, EntityTrait, QueryFilter, Set, TryInsertResult};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use suwen_config::Config;
use suwen_entity::{identity, user};
use uuid::Uuid;

use crate::wrapper::ApiError;

pub(crate) mod github;

pub(crate) struct Auth {
    encoding_key: EncodingKey,
    decoding_key: DecodingKey,
    secure: bool,
    pub github: Option<github::GitHub>,
    pub admin_id: Option<i64>,
}

impl Auth {
    pub fn new(config: &Config) -> Result<Self> {
        let github = config.github_oauth.as_ref();
        ensure!(
            github.is_none() || !config.jwt_secret.trim().is_empty(),
            "Missing jwt_secret"
        );
        let key = config.jwt_secret.as_bytes();
        Ok(Self {
            encoding_key: EncodingKey::from_secret(key),
            decoding_key: DecodingKey::from_secret(key),
            secure: Url::parse(&config.host_url).is_ok_and(|url| url.scheme() == "https"),
            github: github.map(|gh| github::GitHub::new(gh, &config.host_url)).transpose()?,
            admin_id: github.and_then(|gh| gh.admin_id),
        })
    }

    pub fn cookie(&self, name: &'static str, value: String) -> Cookie<'static> {
        Cookie::build((name, value))
            .path("/")
            .http_only(true)
            .same_site(SameSite::Lax)
            .secure(self.secure)
            .build()
    }

    pub fn sign(&self, claims: &impl Serialize) -> Result<String> {
        Ok(jsonwebtoken::encode(&Header::default(), claims, &self.encoding_key)?)
    }

    pub fn verify<T: DeserializeOwned>(&self, jar: &CookieJar, name: &str) -> Option<T> {
        let token = jar.get(name)?.value();
        self.github.as_ref()?;
        let mut validation = Validation::default();
        validation.leeway = 0;
        jsonwebtoken::decode::<T>(token, &self.decoding_key, &validation)
            .ok()
            .map(|token| token.claims)
    }
}

#[derive(Serialize, Deserialize)]
pub(crate) struct Claims {
    pub id: i32,
    pub exp: i64,
}

pub(super) enum Identity {
    Admin {
        me: user::Model,
        identity: Option<identity::Model>,
    },
    Authenticated {
        me: user::Model,
        identity: Option<identity::Model>,
    },
    Anonymous {
        uuid: Uuid,
        identity: Option<identity::Model>,
    },
    None,
}

// Only handlers that ask for an Identity resolve the visitor's cookies.
impl FromRequestParts<()> for Identity {
    type Rejection = ApiError;

    async fn from_request_parts(parts: &mut Parts, _: &()) -> Result<Self, Self::Rejection> {
        let auth = parts
            .extensions
            .get::<Arc<Auth>>()
            .context("Missing auth configuration")?;
        let conn = parts
            .extensions
            .get::<DatabaseConnection>()
            .context("Missing database connection")?;
        let jar = CookieJar::from_headers(&parts.headers);
        if let Some(claims) = auth.verify::<Claims>(&jar, "jwt")
            && let Some((user, identity)) = user::Entity::find_by_id(claims.id)
                .find_also_related(identity::Entity)
                .one(conn)
                .await?
        {
            return Ok(Self::for_user(user, identity, auth.admin_id));
        }
        let Some(uuid) = jar
            .get("anonymous")
            .and_then(|cookie| Uuid::parse_str(cookie.value()).ok())
        else {
            return Ok(Self::None);
        };
        let identity = identity::Entity::find()
            .filter(identity::Column::Uuid.eq(uuid))
            .filter(identity::Column::UserId.is_null())
            .one(conn)
            .await?;
        Ok(Self::Anonymous { uuid, identity })
    }
}

impl Identity {
    pub fn for_user(me: user::Model, identity: Option<identity::Model>, admin_id: Option<i64>) -> Self {
        if me.github_id.is_some() && me.github_id == admin_id {
            Self::Admin { me, identity }
        } else {
            Self::Authenticated { me, identity }
        }
    }

    pub fn identity(&self) -> Option<&identity::Model> {
        match self {
            Self::None => None,
            Self::Anonymous { identity, .. } | Self::Authenticated { identity, .. } | Self::Admin { identity, .. } => {
                identity.as_ref()
            }
        }
    }

    pub async fn ensure_identity_id(&self, txn: &DatabaseTransaction) -> Result<i32, ApiError> {
        if let Some(existing) = self.identity() {
            return Ok(existing.id);
        }
        let (key, uuid, user_id) = match self {
            Self::None => return Err(ApiError::unauthorized("No identity available")),
            Self::Anonymous { uuid, .. } => (identity::Column::Uuid, Some(*uuid), None),
            Self::Authenticated { me, .. } | Self::Admin { me, .. } => (identity::Column::UserId, None, Some(me.id)),
        };
        let result = identity::Entity::insert(identity::ActiveModel {
            uuid: Set(uuid),
            user_id: Set(user_id),
            ..Default::default()
        })
        .on_conflict(OnConflict::column(key).do_nothing().to_owned())
        .do_nothing()
        .exec(txn)
        .await?;
        if let TryInsertResult::Inserted(insert) = result {
            return Ok(insert.last_insert_id);
        }

        // A concurrent first interaction created this identity after middleware ran.
        let query = identity::Entity::find();
        let existing = if let Some(uuid) = uuid {
            query
                .filter(identity::Column::Uuid.eq(uuid))
                .filter(identity::Column::UserId.is_null())
        } else {
            query.filter(identity::Column::UserId.eq(user_id))
        };
        existing
            .one(txn)
            .await?
            .map(|row| row.id)
            .ok_or_else(|| ApiError::unauthorized("No identity available"))
    }
}
