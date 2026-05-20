# Welcome to MarkView 📖

**MarkView** is a simple, elegant markdown viewer that makes it easy to browse and read your documentation.

## ✨ Features

### 📁 Nested Folder Support
Organize your documentation in folders and subfolders. The sidebar automatically reflects your structure with collapsible navigation.

### 🔗 Symbolic Link Support
Link files and folders from anywhere on your system. Perfect for:
- Aggregating documentation from multiple projects
- Creating custom documentation collections
- Linking shared resources without duplication

### ↔️ Resizable Sidebar
Drag the sidebar edge to adjust the width. Your preference is automatically saved.

### 🎨 Beautiful Rendering
- Clean, professional styling
- Syntax highlighting for code blocks
- Responsive design
- GitHub Flavored Markdown support

## 🚀 Quick Start

### Adding Content

1. **Drop markdown files** into the `markdown/` folder
2. **Organize with folders** - create any structure you need
3. **Create symlinks** - link to external documentation
4. **Refresh your browser** - content appears automatically!

### Example Structure

```
markdown/
├── welcome.md              # This file
├── api/
│   ├── getting-started.md
│   └── endpoints.md
├── guides/
│   ├── basics.md
│   └── advanced.md
└── external_docs -> /path/to/other/docs
```

## 📖 Navigation Tips

- **Click folders** to expand/collapse them
- **Active file** is highlighted in blue
- **Drag sidebar edge** to resize
- **All files** maintain their folder hierarchy in URLs

## 🔗 Symbolic Links

MarkView supports symlinks for maximum flexibility:

**Internal symlinks** (recommended for Docker):
```bash
cd markdown/
ln -s api/guide.md quickstart.md
```

**External symlinks** (works with Node.js):
```bash
cd markdown/
ln -s ~/Documents/other-project/README.md external.md
```

For Docker deployments with external symlinks, see [DOCKER_SYMLINKS.md](../DOCKER_SYMLINKS.md).

## 📚 Documentation

- [Features Overview](../FEATURES.md)
- [Symbolic Link Support](../SYMLINK_SUPPORT.md)
- [Docker Guide](../DOCKER.md)
- [Changelog](../CHANGELOG.md)

## 🎯 Use Cases

**Personal Knowledge Base**
- Notes and documentation
- Technical references
- Project documentation

**Team Documentation**
- Internal wikis
- API documentation
- Onboarding guides

**Development**
- README previews
- Multi-project documentation
- Technical specifications

## 💡 Tips

1. Use **descriptive file names** - they appear in the sidebar
2. Create **folders by topic** for better organization
3. Use **symlinks** to aggregate related documentation
4. Keep **one main index file** as your starting point

## 🐳 Running MarkView

**With Docker:**
```bash
docker-compose up -d
```

**With Node.js:**
```bash
npm start
```

Visit **http://localhost:3000** to view your documentation.

---

**Enjoy using MarkView!** If you have questions, check the documentation links above.

*Version 2.1.0*
