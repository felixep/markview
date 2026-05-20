# MarkView

A lightweight self-hosted markdown viewer. Drop `.md` files in the `data/` folder and browse them instantly in the browser — with syntax highlighting, Mermaid diagrams, and a resizable sidebar.

## Features

- **Nested folder support** — sidebar mirrors your folder structure with collapsible navigation
- **Mermaid diagrams** — fenced ` ```mermaid ` blocks render as interactive SVG diagrams; click any diagram to open a pan/zoom viewer
- **Reading zoom** — `−`/`+` controls in the top-right scale the content for comfortable reading; preference is saved per browser
- **Syntax highlighting** — code blocks highlighted via highlight.js
- **Symbolic link support** — link files or folders from anywhere on your system; circular symlinks are detected and skipped
- **Resizable sidebar** — drag the right edge to adjust width; saved to localStorage
- **Image lightbox** — click any image to view it full screen

## Quick Start

### Docker (recommended)

```bash
npm install
docker compose up -d
```

> `npm install` is required once before the first build — the default `Dockerfile` copies `node_modules` from the host to avoid corporate SSL proxy issues during Docker builds.
>
> Outside a corporate network, use `Dockerfile.standalone` instead — it runs `npm install` directly inside the image:
> ```bash
> docker build -f Dockerfile.standalone -t markview .
> docker run -d -p 3000:3000 -v ./data:/app/data:ro markview
> ```

Place `.md` files in the `data/` folder — they appear immediately without a rebuild.

Open `http://localhost:3000`.

### Node.js

```bash
npm install
npm start
```

Open `http://localhost:3000`.

## Usage

```
data/
├── index.md
├── guides/
│   ├── getting-started.md
│   └── advanced.md
└── api/
    └── reference.md
```

All folders and files appear in the sidebar tree automatically.

**Mermaid diagrams** — write a fenced code block with `mermaid` as the language:

````markdown
```mermaid
graph TD
    A[Start] --> B{Decision}
    B -->|Yes| C[Done]
    B -->|No| D[Retry]
    D --> B
```
````

**Symlinks** — link external documentation without copying it:

```bash
cd data/
ln -s /path/to/other/project/docs project-docs
```

## Configuration

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `NODE_ENV` | `production` | Node environment |

## Tech stack

- [Express](https://expressjs.com/) — HTTP server
- [marked](https://marked.js.org/) — Markdown parsing
- [highlight.js](https://highlightjs.org/) — Syntax highlighting
- [Mermaid](https://mermaid.js.org/) — Diagram rendering
