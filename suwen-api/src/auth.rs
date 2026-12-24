use anyhow::{Result, ensure};
use axum_extra::extract::CookieJar;
use axum_extra::extract::cookie::{Cookie, SameSite};
use jsonwebtoken::{DecodingKey, EncodingKey, Header, Validation};
use reqwest::Url;
use sea_orm::{ActiveModelTrait, DatabaseConnection, Set};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use suwen_config::Config;
use suwen_entity::{identity, user};
use uuid::Uuid;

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

#[derive(Clone)]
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

    pub async fn ensure_identity(&mut self, db: &DatabaseConnection) -> Result<&identity::Model> {
        let (identity, uuid, user_id) = match self {
            Self::None => anyhow::bail!("No identity available"),
            Self::Anonymous { uuid, identity } => (identity, Some(*uuid), None),
            Self::Authenticated { me, identity } | Self::Admin { me, identity } => (identity, None, Some(me.id)),
        };
        if let Some(existing) = identity {
            return Ok(existing);
        }
        let new = identity::ActiveModel {
            uuid: Set(uuid),
            user_id: Set(user_id),
            ..Default::default()
        }
        .insert(db)
        .await?;
        Ok(identity.insert(new))
    }
}
