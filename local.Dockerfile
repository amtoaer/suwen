FROM lukemathwalker/cargo-chef:latest-rust-1.97-slim-trixie AS chef
WORKDIR /app

FROM chef AS rust-planner
COPY . .
RUN cargo chef prepare --recipe-path recipe.json

FROM chef AS rust-builder
COPY --from=rust-planner /app/recipe.json recipe.json
RUN cargo chef cook --release --recipe-path recipe.json
COPY . .
RUN cargo build --release && \
    cp target/release/suwen suwen-backend

FROM oven/bun:1.5.0-slim AS bun-builder
WORKDIR /app
COPY suwen-ui/package.json suwen-ui/bun.lock ./
RUN bun install --frozen-lockfile
COPY suwen-ui/ ./
RUN bun --bun run build && \
    bun compile ./dist/server/node.js --asset dist/client --trim --outfile suwen-frontend

FROM debian:trixie-slim
WORKDIR /app
RUN apt update && apt install -y wget webp && \
    wget -c https://github.com/nicolas-van/multirun/releases/download/1.1.3/multirun-x86_64-linux-gnu-1.1.3.tar.gz -O - | tar -xz && \
    mv multirun /bin && \
    apt remove -y wget && apt autoremove -y && apt clean && rm -rf /var/lib/apt/lists/*
ENV LANG=zh_CN.UTF-8 \
    TZ=Asia/Shanghai \
    ORIGIN=http://localhost:4545 \
    FRONTEND_ORIGIN=http://localhost:5545 \
    PORT=5545 \
    BACKEND_PORT=4545 \
    HOME=/app
COPY --from=rust-builder /app/suwen-backend suwen-backend
COPY --from=bun-builder /app/suwen-frontend suwen-frontend
RUN chmod -R 777 /app
EXPOSE 4545
CMD ["/usr/bin/multirun", "--", "/app/suwen-frontend", "/app/suwen-backend"]
