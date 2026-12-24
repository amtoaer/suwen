use std::collections::HashMap;
use std::sync::atomic::{AtomicUsize, Ordering};

use axum::http::StatusCode;
use axum::{Form, Json};
use reqwest::cookie::CookieStore;
use reqwest::{Client, RequestBuilder, redirect};
use sea_orm::{ConnectionTrait, Database, EntityTrait, PaginatorTrait};
use serde_json::{Value, json};
use suwen_config::{Config, GitHubOAuth};
use suwen_entity::{content_metadata, identity, like, user};
use suwen_migration::{Migrator, MigratorTrait};
use tokio::net::TcpListener;

use super::*;
use crate::{db, routes};

struct Site {
    base: String,
    client: Client,
    db: DatabaseConnection,
    cookies: Arc<reqwest::cookie::Jar>,
    expired: String,
    queries: Arc<AtomicUsize>,
}

async fn token(Form(form): Form<HashMap<String, String>>) -> Json<Value> {
    assert_eq!(form["client_id"], "client");
    assert_eq!(form["client_secret"], "secret");
    assert!(form["redirect_uri"].ends_with("/api/auth/github/callback"));
    // The mock provider uses the PKCE challenge itself as the authorization code.
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(form["code_verifier"].as_bytes()));
    if form["code"] != challenge {
        return Json(json!({"error":"bad_verification_code"}));
    }
    Json(json!({"access_token":"mock-token"}))
}

async fn profile(headers: HeaderMap) -> Json<Value> {
    assert_eq!(headers[header::AUTHORIZATION], "Bearer mock-token");
    Json(json!({"id": 123456789, "login": "amtoaer", "avatar_url": "https://example.org/avatar"}))
}

impl Site {
    async fn new(admin_id: Option<i64>) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let mut auth = Auth::new(&Config {
            host_url: base.clone(),
            github_oauth: Some(GitHubOAuth {
                client_id: "client".into(),
                client_secret: "secret".into(),
                admin_id,
            }),
            ..Default::default()
        })
        .unwrap();
        let expired = auth
            .sign(&Claims {
                id: 1,
                exp: Utc::now().timestamp() - 1,
            })
            .unwrap();
        let github = auth.github.as_mut().unwrap();
        github.token_url = format!("{base}/token");
        github.user_url = format!("{base}/user");
        let mut db = Database::connect("sqlite::memory:").await.unwrap();
        Migrator::up(&db, None).await.unwrap();
        db::init(&db).await.unwrap();
        db.execute_unprepared(
            "INSERT INTO content_metadata (slug, content_hash, cover_images, tags, content_type)
             VALUES ('oauth-test', 'hash', '[]', '[]', 'article');",
        )
        .await
        .unwrap();
        let queries = Arc::new(AtomicUsize::new(0));
        let counter = queries.clone();
        db.set_metric_callback(move |_| {
            counter.fetch_add(1, Ordering::Relaxed);
        });
        let app = Router::new()
            .nest("/api", routes::router(auth))
            .layer(Extension(db.clone()))
            .route("/token", post(token))
            .route("/user", get(profile));
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        let cookies = Arc::new(reqwest::cookie::Jar::default());
        let client = Client::builder()
            .cookie_provider(cookies.clone())
            .redirect(redirect::Policy::none())
            .build()
            .unwrap();
        Self {
            base,
            client,
            db,
            cookies,
            expired,
            queries,
        }
    }

    fn get(&self, path: &str) -> RequestBuilder {
        self.client.get(format!("{}/api{path}", self.base))
    }

    fn post(&self, path: &str) -> RequestBuilder {
        self.client.post(format!("{}/api{path}", self.base))
    }

    async fn start(&self) -> String {
        let response = self
            .get("/auth/github?return_to=%2Farticles%2Foauth-test%23comments")
            .send()
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::SEE_OTHER);
        assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
        let url = Url::parse(response.headers()[header::LOCATION].to_str().unwrap()).unwrap();
        assert_eq!(url.host_str(), Some("github.com"));
        let query: HashMap<_, _> = url.query_pairs().collect();
        assert_eq!(query["code_challenge_method"], "S256");
        assert_eq!(query["redirect_uri"], format!("{}/api/auth/github/callback", self.base));
        assert!(!query.contains_key("scope"));
        format!(
            "/auth/github/callback?state={}&code={}",
            query["state"], query["code_challenge"]
        )
    }

    async fn login(&self) {
        let callback = self.start().await;
        let before = Utc::now().timestamp();
        let response = self.get(&callback).send().await.unwrap();
        assert_eq!(
            response.status(),
            StatusCode::SEE_OTHER,
            "{}",
            response.text().await.unwrap()
        );
        assert_eq!(
            response.headers()[header::LOCATION],
            format!("{}/articles/oauth-test#comments", self.base)
        );
        let cookie = response.cookies().find(|cookie| cookie.name() == "jwt").unwrap();
        assert!(cookie.http_only() && cookie.same_site_lax());
        let ttl = Duration::days(30);
        assert_eq!(cookie.max_age().unwrap().as_secs(), ttl.whole_seconds() as u64);
        let payload = URL_SAFE_NO_PAD
            .decode(cookie.value().split('.').nth(1).unwrap())
            .unwrap();
        let claims: Claims = serde_json::from_slice(&payload).unwrap();
        assert!((before..=Utc::now().timestamp()).contains(&(claims.exp - ttl.whole_seconds())));
    }
}

async fn data(request: RequestBuilder) -> Value {
    let response = request.send().await.unwrap();
    let status = response.status();
    let result = response.json::<Value>().await.unwrap();
    assert_eq!(status, StatusCode::OK, "{result}");
    result["data"].clone()
}

async fn expect_redirect(request: RequestBuilder, location: &str) {
    let response = request.send().await.unwrap();
    assert_eq!(response.status(), StatusCode::SEE_OTHER);
    assert_eq!(response.headers()[header::LOCATION], location);
    assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
    assert_eq!(response.headers()[header::REFERRER_POLICY], "no-referrer");
}

const COMMENTS: &str = "/articles/oauth-test/comments";
const LIKES: &str = "/articles/oauth-test/likes";

#[tokio::test]
async fn public_routes_do_not_query_the_current_visitor() {
    let site = Site::new(None).await;
    site.db
        .execute_unprepared(
            "INSERT INTO content_metadata (slug, content_hash, cover_images, tags, content_type)
             VALUES ('photo', 'photo', '[]', '[]', 'gallery');
             UPDATE content_metadata SET published_at = CURRENT_TIMESTAMP;
             INSERT INTO content (content_metadata_id, title, original_text, rendered_html, toc)
             SELECT id, slug, 'text', '<p>text</p>', '[]' FROM content_metadata;",
        )
        .await
        .unwrap();
    site.login().await;
    data(site.post(COMMENTS).json(&json!({"content": "visible to everyone"}))).await;
    let guest = Client::new();
    let anonymous = Client::builder().cookie_store(true).build().unwrap();
    data(anonymous.get(format!("{}/api/me", site.base))).await;
    let count = async |request: RequestBuilder| {
        site.queries.store(0, Ordering::Relaxed);
        data(request).await;
        site.queries.load(Ordering::Relaxed)
    };
    // Public routes may still query the site owner or comment authors.
    for path in [
        "/site",
        "/articles",
        "/articles/oauth-test",
        "/shorts",
        "/shorts/photo",
        "/tags",
        "/tags/blog/articles",
        "/archives",
        COMMENTS,
    ] {
        let url = format!("{}/api{path}", site.base);
        let public = count(guest.get(&url)).await;
        assert_eq!(count(anonymous.get(&url)).await, public, "{path}");
        assert_eq!(count(site.get(path)).await, public, "{path}");
    }
    let views = "/articles/oauth-test/views";
    assert_eq!(count(site.post(views)).await, 1);
    assert_eq!(count(site.get("/me")).await, 1);
    assert_eq!(count(site.post("/auth/logout")).await, 0);
}

#[tokio::test]
async fn expired_session_without_a_visitor_cookie_rejects_writes_until_me_renews_it() {
    let site = Site::new(None).await;
    site.cookies.add_cookie_str(
        &format!("jwt={}; Path=/", site.expired),
        &Url::parse(&site.base).unwrap(),
    );
    let comment = || site.post(COMMENTS).json(&json!({"content": "after expiry"}));
    let like = || site.post(LIKES).json(&json!({"like": true}));
    for request in [comment(), like()] {
        assert_eq!(request.send().await.unwrap().status(), StatusCode::UNAUTHORIZED);
    }
    assert_eq!(identity::Entity::find().count(&site.db).await.unwrap(), 0);
    assert_eq!(data(site.get("/me")).await["isAnonymous"], true);
    assert_eq!(data(comment()).await, 1);
    assert_eq!(data(like()).await, 1);
}

#[tokio::test]
async fn simultaneous_first_like_and_comment_share_one_identity() {
    let site = Site::new(None).await;
    let visitor = data(site.get("/me")).await;
    let (likes, comments) = tokio::join!(
        data(site.post(LIKES).json(&json!({"like": true}))),
        data(site.post(COMMENTS).json(&json!({"content": "first"})))
    );
    assert_eq!((likes, comments), (json!(1), json!(1)));
    let me = data(site.get("/me")).await;
    assert_eq!(me["displayName"], visitor["displayName"]);
    assert_eq!(data(site.get(COMMENTS)).await[0]["commenter"], me);
    assert_eq!(data(site.get(LIKES)).await, true);
    assert_eq!(identity::Entity::find().count(&site.db).await.unwrap(), 1);
}

#[tokio::test]
async fn repeated_likes_and_unlikes_are_idempotent() {
    let site = Site::new(None).await;
    site.login().await;
    let like = |value| data(site.post(LIKES).json(&json!({"like": value})));
    let (first, second) = tokio::join!(like(true), like(true));
    assert_eq!((first, second), (json!(1), json!(1)));
    assert_eq!(like(true).await, 1);
    assert_eq!(like::Entity::find().count(&site.db).await.unwrap(), 1);
    assert_eq!(like(false).await, 0);
    assert_eq!(like(false).await, 0);
    assert_eq!(data(site.get(LIKES)).await, false);
}

#[tokio::test]
async fn registration_upgrades_comments_and_likes_in_place() {
    let site = Site::new(Some(123456789)).await;
    assert_eq!(data(site.get("/me")).await["isAnonymous"], true);
    data(site.post(COMMENTS).json(&json!({"content":"before"}))).await;
    data(site.post(LIKES).json(&json!({"like":true}))).await;
    let before = data(site.get("/me")).await;
    site.login().await;
    let me = data(site.get("/me")).await;
    assert_eq!(me["id"], before["id"]);
    assert_eq!(me["isAnonymous"], false);
    assert_eq!(me["isAdmin"], true);
    assert_eq!(me["displayName"], "amtoaer");
    assert_eq!(data(site.get(COMMENTS)).await[0]["commenter"], me);
    assert_eq!(data(site.get(LIKES)).await, true);
    let rows = identity::Entity::find().all(&site.db).await.unwrap();
    assert_eq!(rows.len(), 1);
    assert!(rows[0].uuid.is_none());
    // A matching login name must never claim the seeded site owner.
    assert_eq!(user::Entity::find().count(&site.db).await.unwrap(), 2);
    data(site.post("/auth/logout")).await;
    assert!(site.cookies.cookies(&Url::parse(&site.base).unwrap()).is_none());
    let logged_out = data(site.get("/me")).await;
    assert_eq!(logged_out["isAnonymous"], true);
    assert_eq!(data(site.get(LIKES)).await, false);
}

#[tokio::test]
async fn existing_account_does_not_claim_anonymous_activity() {
    let site = Site::new(None).await;
    site.login().await;
    let account = data(site.get("/me")).await;
    assert_eq!(account["isAdmin"], false);
    data(site.post("/auth/logout")).await;
    data(site.get("/me")).await;
    data(site.post(COMMENTS).json(&json!({"content":"private identity"}))).await;
    data(site.post(LIKES).json(&json!({"like":true}))).await;
    let anonymous = data(site.get("/me")).await;
    site.login().await;
    assert_eq!(data(site.get("/me")).await, account);
    let comments = data(site.get(COMMENTS)).await;
    assert_eq!(comments[0]["commenter"], anonymous);
    let delete = || {
        site.client
            .delete(format!("{}/api{COMMENTS}", site.base))
            .json(&json!({"id": comments[0]["id"]}))
    };
    assert_eq!(delete().send().await.unwrap().status(), StatusCode::FORBIDDEN);
    assert_eq!(data(site.get(LIKES)).await, false);
    data(site.post("/auth/logout")).await;
    assert_eq!(data(site.get("/me")).await, anonymous);
    assert_eq!(data(site.get(LIKES)).await, true);
    site.cookies.add_cookie_str(
        &format!("jwt={}; Path=/", site.expired),
        &Url::parse(&site.base).unwrap(),
    );
    assert_eq!(data(site.get("/me")).await, anonymous);
    data(delete()).await;
    assert_eq!(data(site.get(COMMENTS)).await[0]["isDeleted"], true);
}

#[tokio::test]
async fn cancelling_authorization_returns_to_the_page_as_the_same_visitor() {
    let site = Site::new(None).await;
    assert_eq!(data(site.get("/site")).await["githubLoginEnabled"], true);
    let anon = data(site.get("/me")).await;
    let callback = site.start().await;
    let (path, _) = callback.split_once("&code=").unwrap();
    let response = site.get(&format!("{path}&error=access_denied")).send().await.unwrap();
    assert_eq!(response.status(), StatusCode::SEE_OTHER);
    assert_eq!(
        response.headers()[header::LOCATION],
        format!("{}/articles/oauth-test#comments", site.base)
    );
    assert_eq!(data(site.get("/me")).await, anon);
    expect_redirect(site.get(&callback), "/?login_error=expired").await;
}

#[tokio::test]
async fn an_old_callback_does_not_consume_a_newer_login_or_replace_a_signed_in_session() {
    let site = Site::new(None).await;
    let first = site.start().await;
    let second = site.start().await;
    expect_redirect(site.get(&first), "/?login_error=expired").await;
    expect_redirect(
        site.get(&second),
        &format!("{}/articles/oauth-test#comments", site.base),
    )
    .await;
    let account = data(site.get("/me")).await;
    assert_eq!(account["isAnonymous"], false);
    expect_redirect(site.get(&first), "/").await;
    expect_redirect(
        site.get("/auth/github?return_to=/archives"),
        &format!("{}/archives", site.base),
    )
    .await;
    assert_eq!(data(site.get("/me")).await, account);
}

#[tokio::test]
async fn a_failed_registration_returns_to_the_page_and_keeps_the_visitor() {
    let site = Site::new(None).await;
    let visitor = data(site.get("/me")).await;
    site.db
        .execute_unprepared(
            "CREATE TRIGGER reject_registration BEFORE INSERT ON user
             BEGIN SELECT RAISE(ABORT, 'registration failed'); END;",
        )
        .await
        .unwrap();
    let callback = site.start().await;
    expect_redirect(
        site.get(&callback),
        &format!("{}/articles/oauth-test?login_error=failed#comments", site.base),
    )
    .await;
    assert_eq!(data(site.get("/me")).await, visitor);
    expect_redirect(site.get(&callback), "/?login_error=expired").await;
}

#[tokio::test]
async fn rejects_invalid_redirect_state_cookie_change_and_failed_authorization() {
    let site = Site::new(None).await;
    for path in ["//other.example", "https://other.example", "/\\other.example"] {
        let result = site
            .get("/auth/github")
            .query(&[("return_to", path)])
            .send()
            .await
            .unwrap();
        assert_eq!(result.status(), StatusCode::BAD_REQUEST);
    }
    let cross_site = site
        .post("/auth/logout")
        .header(header::ORIGIN, "https://other.example")
        .send()
        .await
        .unwrap();
    assert_eq!(cross_site.status(), StatusCode::FORBIDDEN);
    let callback = site.start().await;
    let bad_state = callback.replace("state=", "state=bad");
    expect_redirect(site.get(&bad_state), "/?login_error=expired").await;
    expect_redirect(
        site.get("/auth/github/callback?error=access_denied"),
        "/?login_error=expired",
    )
    .await;
    let anon = data(site.get("/me")).await;
    expect_redirect(
        site.get(&callback),
        &format!("{}/articles/oauth-test?login_error=expired#comments", site.base),
    )
    .await;
    let callback = site.start().await;
    let bad_code = callback.replace("code=", "code=bad");
    expect_redirect(
        site.get(&bad_code),
        &format!("{}/articles/oauth-test?login_error=failed#comments", site.base),
    )
    .await;
    expect_redirect(site.get(&callback), "/?login_error=expired").await;
    assert_eq!(data(site.get("/me")).await, anon);
    assert_eq!(user::Entity::find().count(&site.db).await.unwrap(), 1);
}

#[tokio::test]
async fn upgrade_preserves_existing_site_and_anonymous_comments() -> anyhow::Result<()> {
    let conn = Database::connect("sqlite::memory:").await?;
    Migrator::up(&conn, Some(1)).await?;
    conn.execute_unprepared(
        "INSERT INTO user (email, username, password_hash, display_name, avatar_url)
         VALUES ('owner@example.org', 'owner', 'old_hash', 'Owner', '/avatar');
         INSERT INTO site (owner_id, site_name, intro, tabs, related_links)
         VALUES (1, 'Existing', '', '[]', '[]');
         INSERT INTO content_metadata (slug, content_hash, cover_images, tags, content_type)
         VALUES ('legacy', 'legacy', '[]', '[]', 'article');
         INSERT INTO identity (uuid) VALUES (randomblob(16));
         INSERT INTO comment (identity_id, content_metadata_id, content) VALUES (1, 1, 'legacy comment');",
    )
    .await?;
    Migrator::up(&conn, None).await?;
    assert_eq!(db::get_site(&conn).await?.unwrap().site_name, "Existing");
    let owner = user::Entity::find_by_id(1).one(&conn).await?.unwrap();
    assert_eq!(owner.password_hash.as_deref(), Some("old_hash"));
    assert_eq!(owner.email.as_deref(), Some("owner@example.org"));
    assert_eq!(owner.github_id, None);
    let comments = db::get_comments_by_slug(&conn, "legacy", None).await?;
    assert_eq!(comments[0].content, "legacy comment");
    assert_eq!(json!(comments[0].commenter)["isAnonymous"], true);
    Ok(())
}

#[tokio::test]
async fn like_migration_keeps_the_first_like_per_visitor_and_article_and_repairs_counts() -> anyhow::Result<()> {
    let db = Database::connect("sqlite::memory:").await?;
    Migrator::up(&db, Some(2)).await?;
    db.execute_unprepared(
        r#"INSERT INTO content_metadata (slug, content_hash, cover_images, tags, content_type, like_count)
           VALUES ('a', 'a', '[]', '[]', 'article', 3),
                  ('b', 'b', '[]', '[]', 'article', 0),
                  ('c', 'c', '[]', '[]', 'article', 1);
           INSERT INTO identity (uuid) VALUES (randomblob(16)), (randomblob(16));
           INSERT INTO "like" (identity_id, content_metadata_id) VALUES (1,1), (1,1), (2,1), (1,2);"#,
    )
    .await?;
    Migrator::up(&db, None).await?;
    assert_eq!(like::Entity::find().count(&db).await?, 3);
    assert!(like::Entity::find_by_id(1).one(&db).await?.is_some());
    assert!(like::Entity::find_by_id(2).one(&db).await?.is_none());
    for (id, expected) in [(1, 2), (2, 1), (3, 0)] {
        assert_eq!(
            content_metadata::Entity::find_by_id(id)
                .one(&db)
                .await?
                .unwrap()
                .like_count,
            expected
        );
    }
    let duplicate = r#"INSERT INTO "like" (identity_id, content_metadata_id) VALUES (1,1)"#;
    assert!(db.execute_unprepared(duplicate).await.is_err());
    Migrator::down(&db, Some(1)).await?;
    db.execute_unprepared(duplicate).await?;
    Ok(())
}
