use std::sync::Arc;

use axum::extract::Query;
use axum::extract::rejection::QueryRejection;
use axum::http::{HeaderMap, HeaderValue, header};
use axum::response::{IntoResponse, Redirect, Response};
use axum::routing::{get, post};
use axum::{Extension, Router};
use axum_extra::extract::CookieJar;
use axum_extra::extract::cookie::Cookie;
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use chrono::Utc;
use reqwest::Url;
use sea_orm::DatabaseConnection;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use time::Duration;
use uuid::Uuid;

use crate::auth::github::GitHub;
use crate::auth::{Auth, Claims, Identity};
use crate::wrapper::{ApiError, ApiResponse};

const LOGIN_TTL: Duration = Duration::minutes(10);
const SESSION_TTL: Duration = Duration::days(30);
const PENDING: &str = "github_oauth";
const PENDING_PATH: &str = "/api/auth";

#[derive(Serialize, Deserialize)]
struct PendingLogin {
    state: String,
    verifier: String,
    anonymous: Option<Uuid>,
    return_to: String,
    exp: i64,
}

#[derive(Deserialize)]
struct Start {
    return_to: Option<String>,
}

#[derive(Deserialize)]
struct Callback {
    state: String,
    code: Option<String>,
    error: Option<String>,
}

fn login_error(mut target: Url, reason: &str) -> Redirect {
    target.query_pairs_mut().append_pair("login_error", reason);
    Redirect::to(target.as_str())
}

fn check_origin(headers: &HeaderMap, auth: &Auth) -> Result<(), ApiError> {
    let foreign = matches!((headers.get(header::ORIGIN), &auth.github),
        (Some(origin), Some(github)) if origin != github.callback.origin().ascii_serialization().as_str());
    if foreign
        || headers
            .get("sec-fetch-site")
            .is_some_and(|site| site != "same-origin" && site != "none")
    {
        return Err(ApiError::forbidden("Cross-origin request"));
    }
    Ok(())
}

async fn start(
    Extension(auth): Extension<Arc<Auth>>,
    Extension(identity): Extension<Identity>,
    jar: CookieJar,
    headers: HeaderMap,
    Query(query): Query<Start>,
) -> Result<impl IntoResponse, ApiError> {
    check_origin(&headers, &auth)?;
    let Some(github) = &auth.github else {
        return Ok((jar, Redirect::to("/?login_error=failed")));
    };
    let path = query.return_to.as_deref().unwrap_or("/");
    let target = github
        .callback
        .join(path)
        .ok()
        .filter(|url| {
            path.starts_with('/')
                && !path.starts_with("//")
                && !path.contains('\\')
                && url.origin() == github.callback.origin()
                && url.as_str().len() <= 1024
        })
        .ok_or_else(|| ApiError::bad_request("Invalid return_to"))?;

    let anonymous = match identity {
        Identity::Anonymous { uuid, .. } => Some(uuid),
        Identity::None => None,
        _ => return Ok((jar, Redirect::to(target.as_str()))),
    };
    let pending = PendingLogin {
        state: URL_SAFE_NO_PAD.encode(rand::random::<[u8; 32]>()),
        verifier: URL_SAFE_NO_PAD.encode(rand::random::<[u8; 32]>()),
        anonymous,
        return_to: target.into(),
        exp: Utc::now().timestamp() + LOGIN_TTL.whole_seconds(),
    };
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(pending.verifier.as_bytes()));
    let mut url = Url::parse("https://github.com/login/oauth/authorize")?;
    url.query_pairs_mut()
        .append_pair("client_id", &github.client_id)
        .append_pair("redirect_uri", github.callback.as_str())
        .append_pair("state", &pending.state)
        .append_pair("code_challenge", &challenge)
        .append_pair("code_challenge_method", "S256");

    let mut cookie = auth.cookie(PENDING, auth.sign(&pending)?);
    cookie.set_path(PENDING_PATH);
    cookie.set_max_age(LOGIN_TTL);
    Ok((jar.add(cookie), Redirect::to(url.as_str())))
}

async fn finish_login(
    auth: &Auth,
    github: &GitHub,
    conn: &DatabaseConnection,
    pending: &PendingLogin,
    code: &str,
    mut jar: CookieJar,
) -> anyhow::Result<CookieJar> {
    let profile = github.profile(code, &pending.verifier).await?;
    let login = profile.login(conn, pending.anonymous).await?;
    let token = auth.sign(&Claims {
        id: login.user_id,
        exp: Utc::now().timestamp() + SESSION_TTL.whole_seconds(),
    })?;
    let mut cookie = auth.cookie("jwt", token);
    cookie.set_max_age(SESSION_TTL);
    jar = jar.add(cookie);
    if login.registered {
        jar = jar.remove(Cookie::build("anonymous").path("/"));
    }
    Ok(jar)
}

async fn callback(
    Extension(auth): Extension<Arc<Auth>>,
    Extension(conn): Extension<DatabaseConnection>,
    Extension(identity): Extension<Identity>,
    jar: CookieJar,
    query: Result<Query<Callback>, QueryRejection>,
) -> Result<(CookieJar, Redirect), ApiError> {
    let Some(github) = &auth.github else {
        return Ok((jar, Redirect::to("/?login_error=failed")));
    };
    let anonymous = match identity {
        Identity::Anonymous { uuid, .. } => Some(uuid),
        Identity::None => None,
        // Another tab has already completed login. Keep that session.
        _ => return Ok((jar, Redirect::to("/"))),
    };
    // An old callback must neither use nor clear another tab's pending login.
    let (query, pending) = match (query, auth.verify::<PendingLogin>(&jar, PENDING)) {
        (Ok(Query(query)), Some(pending)) if pending.state == query.state => (query, pending),
        _ => return Ok((jar, Redirect::to("/?login_error=expired"))),
    };
    let jar = jar.remove(Cookie::build(PENDING).path(PENDING_PATH));
    let target = Url::parse(&pending.return_to)?;
    if pending.anonymous != anonymous {
        return Ok((jar, login_error(target, "expired")));
    }
    if query.error.as_deref() == Some("access_denied") {
        return Ok((jar, Redirect::to(target.as_str())));
    }
    let Some(code) = query.code.filter(|code| !code.is_empty() && query.error.is_none()) else {
        return Ok((jar, login_error(target, "failed")));
    };
    match finish_login(&auth, github, &conn, &pending, &code, jar.clone()).await {
        Ok(jar) => Ok((jar, Redirect::to(target.as_str()))),
        Err(err) => {
            error!("Failed to complete GitHub login: {err}");
            Ok((jar, login_error(target, "failed")))
        }
    }
}

async fn logout(
    Extension(auth): Extension<Arc<Auth>>,
    jar: CookieJar,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiError> {
    check_origin(&headers, &auth)?;
    let jar = jar
        .remove(Cookie::build("jwt").path("/"))
        .remove(Cookie::build(PENDING).path(PENDING_PATH));
    Ok((jar, ApiResponse::ok(())))
}

pub(super) fn router() -> Router {
    Router::new()
        .route("/auth/github", get(start))
        .route("/auth/github/callback", get(callback))
        .route("/auth/logout", post(logout))
        .layer(axum::middleware::map_response(|mut response: Response| async move {
            response
                .headers_mut()
                .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
            response
                .headers_mut()
                .insert(header::REFERRER_POLICY, HeaderValue::from_static("no-referrer"));
            response
        }))
}

#[cfg(test)]
mod tests;
