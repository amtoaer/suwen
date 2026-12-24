use std::sync::Arc;

use axum::Extension;
use axum::extract::Request;
use axum::middleware::Next;
use axum::response::IntoResponse;
use axum_extra::extract::CookieJar;
use sea_orm::{ColumnTrait, DatabaseConnection, EntityTrait, QueryFilter};
use suwen_entity::{identity, user};
use uuid::Uuid;

use crate::auth::{Auth, Claims, Identity};
use crate::wrapper::ApiError;

pub(crate) async fn auth(
    jar: CookieJar,
    Extension(auth): Extension<Arc<Auth>>,
    Extension(conn): Extension<DatabaseConnection>,
    mut req: Request,
    next: Next,
) -> Result<impl IntoResponse, ApiError> {
    let current = if let Some(claims) = auth.verify::<Claims>(&jar, "jwt")
        && let Some((user, identity)) = user::Entity::find_by_id(claims.id)
            .find_also_related(identity::Entity)
            .one(&conn)
            .await?
    {
        Identity::for_user(user, identity, auth.admin_id)
    } else if let Some(uuid) = jar
        .get("anonymous")
        .and_then(|cookie| Uuid::parse_str(cookie.value()).ok())
    {
        let identity = identity::Entity::find()
            .filter(identity::Column::Uuid.eq(uuid))
            .filter(identity::Column::UserId.is_null())
            .one(&conn)
            .await?;
        Identity::Anonymous { uuid, identity }
    } else {
        Identity::None
    };
    req.extensions_mut().insert(current);
    Ok(next.run(req).await)
}
