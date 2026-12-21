# 介绍

> [!CAUTION]
> 项目处于早期开发阶段，暂不推荐使用，可前往 [https://amto.cc/](https://amto.cc/) 查看 DEMO 展示。

Suwen（素文）是一个类 xLog 风格的个人博客系统，旨在提供一个简单、轻量、高性能的博客平台。

# 开发原因

我很喜欢 xLog 的设计，但不太满意它的访问速度（防火墙 + 区块链双重 DeBuff 慢出天际），再加上 xLog 发了新文章但主页长期不刷新、社区精选文章部分被币圈内容淹没等问题，促使我决定自己动手实现一个类似的博客系统。

目前想法是将数据全部存储在本地，不依赖任何第三方服务，尽可能做到简单、轻量和高性能。

缺点是不像 xLog 那样多用户可用，也不像 SSG 的静态博客可以直接托管在 GitHub Pages 上，需要自己有服务器才可以部署。

# 技术栈

+ 前端使用 SolidJS 2、TypeScript、Vite 8 和 Tailwind CSS 4，使用 Bun 运行 SSR 服务。
+ 后端使用 Rust、Axum、SeaORM 和 SQLite。

# 项目设计

Axum 是统一的 HTTP 入口。它直接处理 `/api/*`、`/uploads/*`、`/feed` 和 `/sitemap.xml`，将其他请求转发到前端服务。

Solid 使用 `@solidjs/vite-plugin` 的原生编译器和 SSR 模式。首次访问时，前端服务调用 Rust API，返回包含正文和页面元数据的完整 HTML。浏览器接管页面后，站内导航会预加载页面代码和数据。阅读量只在进入文章后上报，点赞和评论直接请求同源 API。

```text
浏览器 ──→ Axum :4545 ──→ Bun + Solid SSR :5545
             ↑                    │
             └────── Rust API ────┘
```

## 本地运行

在仓库根目录启动后端。首次运行会创建站点和 SQLite 数据库。

```sh
cargo run --locked -- serve
```

在另一个终端启动前端，使用与 Docker 构建一致的 Bun 1.3.14。

```sh
cd suwen-ui
bun install --frozen-lockfile
bun --bun run dev
```

浏览器访问 [本地站点](http://localhost:4545)。开发时也可以直连 [Vite](http://localhost:5545) 使用热更新，Vite 会代理 Rust 处理的路径。

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| `BACKEND_PORT` | `4545` | Axum 的监听端口 |
| `FRONTEND_ORIGIN` | `http://localhost:5545` | Axum 反向代理的目标 |
| `ORIGIN` | `http://localhost:4545` | SSR 请求和开发代理访问 Rust 的内部地址 |
| `PORT` | `5545` | `bun run start` 的监听端口 |
| `VITE_IMAGE_CDN` | `https://amto.cc` | 构建时设置远程缩略图的 CDN 前缀，设为空字符串使用原图。本地上传图片直接访问原地址 |

SSR 查询当前访客和点赞状态时会将 Cookie 转发给 `ORIGIN`，请将它配置为可信的 Rust 服务地址。公开内容请求不携带 Cookie。渲染后的页面包含访客信息，响应使用 `private, no-store`。带内容哈希的脚本和样式可长期缓存。

## 构建和验证

在 `suwen-ui` 目录中运行以下命令。生产环境由 Bun 运行 `dist/server/node.js`，它会同时提供 `dist/client` 静态资源。部署时保留整个 `dist` 目录，并让浏览器通过 Axum 入口访问。

```sh
bun run lint
bun --bun run build
bun run start
```

端到端测试需要 Node.js 22.12+ 和 Chromium。在仓库根目录运行以下命令。测试会启动真实的 Rust 服务和生产版前端，使用临时配置、SQLite 数据库和上传目录，占用端口 14545 和 15545。也可以用 `SUWEN_BIN` 指向已经编译好的后端。

```sh
cargo build --locked --bin suwen
cd suwen-ui
bunx playwright install chromium
bun run test:e2e
```

若本机使用 GCC 16，编译 `arborium-perl` 的 C 代码遇到兼容性错误，可以在运行 Cargo 命令前执行 `export CFLAGS=-std=gnu17`。

在仓库根目录执行 `docker build -f local.Dockerfile -t suwen .` 可以构建包含前后端的镜像。容器对外提供 4545 端口。

# 截图

![首页](./images/1.webp)
![文章](./images/2.webp)

# 当前进度

## 已完成（~~刚跑通~~）

+ [x] 前端实现主要页面组件，采用 SSR 渲染以方便 SEO
+ [x] 后端建表并实现基础信息、文章、图文的读取，和前端联调通过
+ [x] 一键导入 xLog 的文章和图文
+ [x] Rust 侧驱动的 Markdown 预渲染、目录生成与语法高亮，最小化前端工作
+ [x] Axum 作为统一入口，反向代理至 Solid SSR 服务
+ [x] 匿名访客点赞、评论、回复、删除自己的评论和阅读量统计
+ [x] 支持为文章生成 AI 摘要，支持 RSS 订阅
+ [x] 构建 Docker 镜像

## 待完成

+ [ ] GitHub 风格的拓展 blockquote 支持
+ [ ] 自动翻译文章到多语言，并在 Sitemap、Html 头添加相应信息
+ [ ] 完善用户注册与登录
+ [ ] 添加交互通知提醒，用户可以自行配置提示方式，例如邮箱、WebHook 等
+ [ ] 实现管理后台，支持所有者在线管理文章、用户等信息
