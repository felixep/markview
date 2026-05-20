const express = require('express');
const fs = require('fs');
const path = require('path');
const { marked } = require('marked');
const hljs = require('highlight.js');

const app = express();
const PORT = process.env.PORT || 3000;
const MARKDOWN_DIR = path.join(__dirname, 'data');

// Store base path for images globally per request
let currentFileDir = '';

// Custom renderer for images to handle relative paths
const renderer = new marked.Renderer();
const originalImageRenderer = renderer.image.bind(renderer);

renderer.image = function(href, title, text) {
  // Handle relative image paths
  if (href && !href.startsWith('http://') && !href.startsWith('https://') && !href.startsWith('/')) {
    // Remove leading ./ if present
    const cleanHref = href.startsWith('./') ? href.substring(2) : href;

    // Convert relative path to use /images/ route
    const normalizedPath = path.normalize(path.join(currentFileDir, cleanHref));
    href = `/images/${normalizedPath}`;
  }

  return originalImageRenderer(href, title, text);
};

renderer.code = function(code, infostring, escaped) {
  const lang = (infostring || '').match(/^\S*/)?.[0];
  if (lang === 'mermaid') {
    return `<div class="mermaid">${code}</div>\n`;
  }
  if (lang && hljs.getLanguage(lang)) {
    const highlighted = hljs.highlight(code, { language: lang }).value;
    return `<pre><code class="hljs language-${lang}">${highlighted}</code></pre>\n`;
  }
  const highlighted = hljs.highlightAuto(code).value;
  return `<pre><code class="hljs">${highlighted}</code></pre>\n`;
};

marked.setOptions({
  renderer: renderer,
  breaks: true,
  gfm: true
});

if (!fs.existsSync(MARKDOWN_DIR)) {
  fs.mkdirSync(MARKDOWN_DIR, { recursive: true });
}

app.use('/static', express.static(path.join(__dirname, 'public')));

// Serve images and other assets from markdown directory
app.get('/images/*', (req, res) => {
  try {
    const imagePath = decodeURIComponent(req.params[0]);
    const fullPath = path.join(MARKDOWN_DIR, imagePath);

    // Security check: ensure the path is within MARKDOWN_DIR
    const resolvedPath = path.resolve(fullPath);
    const resolvedMarkdownDir = path.resolve(MARKDOWN_DIR);

    if (!resolvedPath.startsWith(resolvedMarkdownDir)) {
      return res.status(403).send('Access denied');
    }

    // Check if file exists
    if (!fs.existsSync(fullPath)) {
      return res.status(404).send('Image not found');
    }

    // Check if it's a file
    const stat = fs.statSync(fullPath);
    if (!stat.isFile()) {
      return res.status(404).send('Not a file');
    }

    // Serve the image
    res.sendFile(resolvedPath);
  } catch (error) {
    res.status(500).send(`Error: ${error.message}`);
  }
});

function getAllMarkdownFiles(dir, baseDir = dir, fileList = [], visitedPaths = new Set()) {
  // Resolve the real path to handle symlinks and detect cycles
  let realDir;
  try {
    realDir = fs.realpathSync(dir);
  } catch (error) {
    console.warn(`Warning: Could not resolve path ${dir}: ${error.message}`);
    return fileList;
  }

  // Prevent infinite loops from circular symlinks
  if (visitedPaths.has(realDir)) {
    return fileList;
  }
  visitedPaths.add(realDir);

  const files = fs.readdirSync(dir);

  files.forEach(file => {
    const filePath = path.join(dir, file);
    let stat;

    try {
      // Use lstat first to check if it's a symlink
      const lstat = fs.lstatSync(filePath);

      // If it's a symlink, follow it with stat
      if (lstat.isSymbolicLink()) {
        try {
          stat = fs.statSync(filePath);
        } catch (error) {
          console.warn(`Warning: Broken symlink at ${filePath}: ${error.message}`);
          return; // Skip broken symlinks
        }
      } else {
        stat = lstat;
      }
    } catch (error) {
      console.warn(`Warning: Could not stat ${filePath}: ${error.message}`);
      return; // Skip files we can't access
    }

    if (stat.isDirectory()) {
      getAllMarkdownFiles(filePath, baseDir, fileList, visitedPaths);
    } else if (file.endsWith('.md')) {
      const relativePath = path.relative(baseDir, filePath);
      fileList.push(relativePath);
    }
  });

  return fileList.sort();
}

function buildFileTree(files) {
  const tree = {};

  files.forEach(file => {
    const parts = file.split(path.sep);
    let current = tree;

    parts.forEach((part, index) => {
      if (index === parts.length - 1) {
        if (!current._files) current._files = [];
        current._files.push(file);
      } else {
        if (!current[part]) current[part] = {};
        current = current[part];
      }
    });
  });

  return tree;
}

app.get('/', (req, res) => {
  try {
    const files = getAllMarkdownFiles(MARKDOWN_DIR);

    if (files.length === 0) {
      const welcomeHTML = `
        <div style="text-align: center; padding: 60px 20px;">
          <h1 style="font-size: 3em; margin-bottom: 20px;">📖 MarkView</h1>
          <p style="font-size: 1.3em; color: #666; margin-bottom: 40px;">
            Simple, elegant markdown viewer
          </p>
          <div style="background: #f8f9fa; padding: 30px; border-radius: 8px; max-width: 600px; margin: 0 auto; text-align: left;">
            <h2 style="margin-top: 0;">🚀 Getting Started</h2>
            <ol style="line-height: 2;">
              <li>Add <code>.md</code> files to the <code>markdown/</code> folder</li>
              <li>Organize with folders and subfolders</li>
              <li>Create symlinks to external documentation</li>
              <li>Refresh this page to see your content</li>
            </ol>
          </div>
          <div style="margin-top: 40px;">
            <p style="color: #999;">
              <strong>Version 2.1.0</strong> •
              <a href="https://github.com/yourusername/markview" style="color: #3498db;">Documentation</a>
            </p>
          </div>
        </div>
      `;
      return res.send(renderPage('Welcome', welcomeHTML, []));
    }

    res.redirect(`/view/${encodeURIComponent(files[0])}`);
  } catch (error) {
    res.status(500).send(`Error: ${error.message}`);
  }
});

app.get('/view/*', (req, res) => {
  try {
    const filename = decodeURIComponent(req.params[0]);
    const filePath = path.join(MARKDOWN_DIR, filename);

    if (!filename.endsWith('.md')) {
      return res.status(404).send('File not found');
    }

    // Check if file exists (follows symlinks by default)
    if (!fs.existsSync(filePath)) {
      return res.status(404).send('File not found');
    }

    // Use lstat to check if it's a symlink
    const lstat = fs.lstatSync(filePath);
    let stat;

    if (lstat.isSymbolicLink()) {
      try {
        stat = fs.statSync(filePath);
        if (!stat.isFile()) {
          return res.status(404).send('Invalid symlink target (not a file)');
        }
      } catch (error) {
        return res.status(404).send('Broken symlink');
      }
    }

    const content = fs.readFileSync(filePath, 'utf-8');

    // Set the base path for images relative to the current markdown file
    currentFileDir = path.dirname(filename);

    const html = marked(content);

    const files = getAllMarkdownFiles(MARKDOWN_DIR);
    const fileTree = buildFileTree(files);

    const title = path.basename(filename, '.md');
    res.send(renderPage(title, html, fileTree, filename));
  } catch (error) {
    res.status(500).send(`Error: ${error.message}`);
  }
});

app.get('/list', (req, res) => {
  try {
    const files = getAllMarkdownFiles(MARKDOWN_DIR);
    const fileTree = buildFileTree(files);

    res.json({ files, tree: fileTree });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

function renderTree(tree, currentFile = null, level = 0) {
  let html = '';

  const folders = Object.keys(tree).filter(key => key !== '_files').sort();
  const files = tree._files || [];

  folders.forEach(folder => {
    const folderId = `folder-${folder.replace(/[^a-zA-Z0-9]/g, '-')}-${level}`;
    html += `
      <li class="folder">
        <div class="folder-header" onclick="toggleFolder('${folderId}')">
          <span class="folder-icon" style="transform: rotate(-90deg)">📁</span>
          <span class="folder-name">${folder}</span>
        </div>
        <ul id="${folderId}" class="folder-content collapsed">
          ${renderTree(tree[folder], currentFile, level + 1)}
        </ul>
      </li>
    `;
  });

  files.forEach(file => {
    const liClass = file === currentFile ? 'file active' : 'file';
    const displayName = path.basename(file, '.md');
    const encodedPath = file.split(path.sep).map(encodeURIComponent).join('/');
    html += `<li class="${liClass}"><a href="/view/${encodedPath}">📄 ${displayName}</a></li>`;
  });

  return html;
}

function renderPage(title, content, fileTree, currentFile = null) {
  const nav = renderTree(fileTree, currentFile);

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title} - MarkView</title>
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/github-dark.min.css">
  <script src="https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js"></script>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }

    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      display: flex;
      min-height: 100vh;
      background: #f5f5f5;
    }

    .sidebar {
      width: 250px;
      min-width: 150px;
      max-width: 600px;
      background: #2c3e50;
      color: white;
      padding: 20px;
      overflow-y: auto;
      position: fixed;
      height: 100vh;
      display: flex;
      flex-direction: column;
    }

    .resize-handle {
      position: absolute;
      right: 0;
      top: 0;
      width: 5px;
      height: 100%;
      background: transparent;
      cursor: ew-resize;
      z-index: 10;
      transition: background 0.2s;
    }

    .resize-handle:hover {
      background: #3498db;
    }

    .resize-handle.resizing {
      background: #3498db;
    }

    .sidebar h2 {
      margin-bottom: 20px;
      font-size: 1.2em;
      border-bottom: 2px solid #34495e;
      padding-bottom: 10px;
    }

    .sidebar ul {
      list-style: none;
    }

    .sidebar li {
      margin-bottom: 4px;
    }

    .sidebar li.folder {
      margin-bottom: 8px;
    }

    .sidebar li.file {
      margin-left: 12px;
    }

    .folder-header {
      cursor: pointer;
      padding: 8px 12px;
      border-radius: 4px;
      display: flex;
      align-items: center;
      gap: 8px;
      user-select: none;
      transition: background 0.2s;
    }

    .folder-header:hover {
      background: #34495e;
    }

    .folder-icon {
      font-size: 1em;
      transition: transform 0.2s;
    }

    .folder-name {
      font-weight: 500;
      color: #ecf0f1;
    }

    .folder-content {
      margin-left: 12px;
      margin-top: 4px;
      overflow: hidden;
      transition: max-height 0.3s ease;
    }

    .folder-content.collapsed {
      max-height: 0 !important;
    }

    .sidebar a {
      color: #ecf0f1;
      text-decoration: none;
      display: block;
      padding: 8px 12px;
      border-radius: 4px;
      transition: background 0.2s;
    }

    .sidebar a:hover {
      background: #34495e;
    }

    .sidebar li.active a {
      background: #3498db;
      font-weight: 600;
    }

    .content {
      margin-left: 250px;
      flex: 1;
      padding: 40px;
      transition: margin-left 0.1s ease;
    }

    .markdown-content {
      max-width: 900px;
      margin: 0 auto;
      background: white;
      padding: 40px;
      border-radius: 8px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.1);
    }

    .zoom-controls {
      position: fixed;
      top: 12px;
      right: 16px;
      display: flex;
      align-items: center;
      background: white;
      border: 1px solid #ddd;
      border-radius: 4px;
      box-shadow: 0 1px 4px rgba(0,0,0,0.1);
      z-index: 100;
      user-select: none;
      overflow: hidden;
    }

    .zoom-btn {
      background: none;
      border: none;
      padding: 5px 11px;
      cursor: pointer;
      font-size: 1rem;
      color: #555;
      line-height: 1;
    }

    .zoom-btn:hover {
      background: #f0f0f0;
      color: #222;
    }

    .zoom-label {
      font-size: 0.78rem;
      color: #666;
      min-width: 38px;
      text-align: center;
      border-left: 1px solid #eee;
      border-right: 1px solid #eee;
      padding: 0 2px;
      cursor: default;
    }

    .markdown-content h1 {
      margin-top: 0;
      margin-bottom: 24px;
      color: #2c3e50;
      border-bottom: 2px solid #3498db;
      padding-bottom: 10px;
    }

    .markdown-content h2 {
      margin-top: 32px;
      margin-bottom: 16px;
      color: #2c3e50;
    }

    .markdown-content h3 {
      margin-top: 24px;
      margin-bottom: 12px;
      color: #34495e;
    }

    .markdown-content p {
      line-height: 1.6;
      margin-bottom: 16px;
      color: #333;
    }

    .markdown-content code {
      background: #f4f4f4;
      padding: 2px 6px;
      border-radius: 3px;
      font-family: 'Courier New', monospace;
      font-size: 0.9em;
    }

    .markdown-content pre {
      background: #282c34;
      padding: 16px;
      border-radius: 6px;
      overflow-x: auto;
      margin-bottom: 16px;
    }

    .markdown-content pre code {
      background: none;
      padding: 0;
      color: #abb2bf;
    }

    .markdown-content ul, .markdown-content ol {
      margin-bottom: 16px;
      padding-left: 24px;
    }

    .markdown-content li {
      margin-bottom: 8px;
      line-height: 1.6;
    }

    .markdown-content blockquote {
      border-left: 4px solid #3498db;
      padding-left: 16px;
      margin: 16px 0;
      color: #666;
      font-style: italic;
    }

    .markdown-content table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 16px;
    }

    .markdown-content table th,
    .markdown-content table td {
      border: 1px solid #ddd;
      padding: 12px;
      text-align: left;
    }

    .markdown-content table th {
      background: #f8f9fa;
      font-weight: 600;
    }

    .markdown-content a {
      color: #3498db;
      text-decoration: none;
    }

    .markdown-content a:hover {
      text-decoration: underline;
    }

    .markdown-content img {
      max-width: 100%;
      height: auto;
      margin: 16px 0;
      border-radius: 4px;
      cursor: pointer;
      transition: transform 0.2s, box-shadow 0.2s;
    }

    .markdown-content img:hover {
      transform: scale(1.02);
      box-shadow: 0 4px 12px rgba(0,0,0,0.15);
    }

    /* Image modal for full-screen view */
    .image-modal {
      display: none;
      position: fixed;
      z-index: 1000;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: rgba(0, 0, 0, 0.9);
      justify-content: center;
      align-items: center;
      cursor: pointer;
    }

    .image-modal.active {
      display: flex;
    }

    .image-modal img {
      max-width: 95%;
      max-height: 95%;
      object-fit: contain;
      border-radius: 4px;
      cursor: default;
    }

    .image-modal-close {
      position: absolute;
      top: 20px;
      right: 30px;
      color: white;
      font-size: 40px;
      font-weight: bold;
      cursor: pointer;
      z-index: 1001;
    }

    .image-modal-close:hover {
      color: #3498db;
    }

    /* Mermaid diagram pan/zoom modal */
    .mermaid {
      cursor: zoom-in;
      transition: opacity 0.15s;
    }

    .mermaid:hover {
      opacity: 0.85;
    }

    .diagram-modal {
      display: none;
      position: fixed;
      z-index: 1002;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: #f5f5f5;
    }

    .diagram-modal.active {
      display: block;
    }

    .diagram-container {
      width: 100%;
      height: 100%;
      overflow: hidden;
      position: relative;
      cursor: grab;
      user-select: none;
    }

    .diagram-container.dragging {
      cursor: grabbing;
    }

    .diagram-inner {
      position: absolute;
      top: 50%;
      left: 50%;
      transform-origin: center center;
    }

    .diagram-inner svg {
      display: block;
    }

    .diagram-close {
      position: fixed;
      top: 16px;
      right: 24px;
      color: #555;
      font-size: 2.5rem;
      font-weight: bold;
      cursor: pointer;
      z-index: 1003;
      line-height: 1;
      user-select: none;
    }

    .diagram-close:hover {
      color: #3498db;
    }

    .diagram-reset {
      position: fixed;
      bottom: 20px;
      right: 24px;
      background: white;
      color: #333;
      border: 1px solid #ccc;
      border-radius: 4px;
      padding: 6px 14px;
      cursor: pointer;
      z-index: 1003;
      font-size: 0.85rem;
    }

    .diagram-reset:hover {
      background: #f0f0f0;
      border-color: #aaa;
    }

    .diagram-hint {
      position: fixed;
      bottom: 20px;
      left: 50%;
      transform: translateX(-50%);
      color: #999;
      font-size: 0.8rem;
      pointer-events: none;
      z-index: 1003;
      white-space: nowrap;
    }

    .sidebar-content {
      flex: 1;
      overflow-y: auto;
    }

    @media (max-width: 768px) {
      .sidebar {
        width: 200px;
      }

      .content {
        margin-left: 200px;
        padding: 20px;
      }

      .markdown-content {
        padding: 20px;
      }

      .resize-handle {
        display: none;
      }
    }
  </style>
</head>
<body>
  <div class="sidebar" id="sidebar">
    <div class="resize-handle" id="resizeHandle"></div>
    <div class="sidebar-content">
      <h2>📄 Documents</h2>
      <ul>
        ${nav}
      </ul>
    </div>
  </div>
  <div class="content">
    <div class="zoom-controls">
      <button class="zoom-btn" id="zoomOut" title="Zoom out">−</button>
      <span class="zoom-label" id="zoomLabel">100%</span>
      <button class="zoom-btn" id="zoomIn" title="Zoom in">+</button>
    </div>
    <div class="markdown-content" id="markdownContent">
      ${content}
    </div>
  </div>
  <div class="image-modal" id="imageModal">
    <span class="image-modal-close" id="modalClose">&times;</span>
    <img id="modalImage" src="" alt="">
  </div>
  <div class="diagram-modal" id="diagramModal">
    <span class="diagram-close" id="diagramClose">&times;</span>
    <div class="diagram-container" id="diagramContainer">
      <div class="diagram-inner" id="diagramInner"></div>
    </div>
    <button class="diagram-reset" id="diagramReset">Reset zoom</button>
    <div class="diagram-hint">Scroll to zoom &nbsp;·&nbsp; Drag to pan &nbsp;·&nbsp; ESC to close</div>
  </div>
  <script>
    function toggleFolder(folderId) {
      const folder = document.getElementById(folderId);
      const icon = folder.previousElementSibling.querySelector('.folder-icon');

      if (folder.classList.contains('collapsed')) {
        folder.classList.remove('collapsed');
        folder.style.maxHeight = folder.scrollHeight + 'px';
        folder.addEventListener('transitionend', () => {
          if (!folder.classList.contains('collapsed')) folder.style.maxHeight = 'none';
        }, { once: true });
        icon.style.transform = 'rotate(0deg)';
      } else {
        folder.style.maxHeight = folder.scrollHeight + 'px';
        requestAnimationFrame(() => requestAnimationFrame(() => {
          folder.classList.add('collapsed');
          folder.style.maxHeight = '0';
        }));
        icon.style.transform = 'rotate(-90deg)';
      }
    }

    // Resizable sidebar
    const resizeHandle = document.getElementById('resizeHandle');
    const sidebar = document.getElementById('sidebar');
    const content = document.querySelector('.content');
    let isResizing = false;
    let lastX = 0;

    resizeHandle.addEventListener('mousedown', (e) => {
      isResizing = true;
      lastX = e.clientX;
      resizeHandle.classList.add('resizing');
      document.body.style.cursor = 'ew-resize';
      document.body.style.userSelect = 'none';
    });

    document.addEventListener('mousemove', (e) => {
      if (!isResizing) return;

      const delta = e.clientX - lastX;
      const newWidth = sidebar.offsetWidth + delta;

      const minWidth = parseInt(getComputedStyle(sidebar).minWidth);
      const maxWidth = parseInt(getComputedStyle(sidebar).maxWidth);

      if (newWidth >= minWidth && newWidth <= maxWidth) {
        sidebar.style.width = newWidth + 'px';
        content.style.marginLeft = newWidth + 'px';
        lastX = e.clientX;
      }
    });

    document.addEventListener('mouseup', () => {
      if (isResizing) {
        isResizing = false;
        resizeHandle.classList.remove('resizing');
        document.body.style.cursor = '';
        document.body.style.userSelect = '';

        // Save width to localStorage
        localStorage.setItem('sidebarWidth', sidebar.offsetWidth);
      }
    });

    // Image modal functionality
    const imageModal = document.getElementById('imageModal');
    const modalImage = document.getElementById('modalImage');
    const modalClose = document.getElementById('modalClose');

    document.addEventListener('click', (e) => {
      if (e.target.tagName === 'IMG' && e.target.parentElement.className === 'markdown-content' ||
          e.target.closest('.markdown-content') && e.target.tagName === 'IMG') {
        imageModal.classList.add('active');
        modalImage.src = e.target.src;
        modalImage.alt = e.target.alt;
      }
    });

    modalClose.addEventListener('click', () => {
      imageModal.classList.remove('active');
    });

    imageModal.addEventListener('click', (e) => {
      if (e.target === imageModal) {
        imageModal.classList.remove('active');
      }
    });

    // Close modal with Escape key
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && imageModal.classList.contains('active')) {
        imageModal.classList.remove('active');
      }
    });

    // Reading zoom controls
    const markdownContent = document.getElementById('markdownContent');
    const zoomLabel = document.getElementById('zoomLabel');
    const ZOOM_STEPS = [70, 80, 90, 100, 110, 125, 150, 175, 200];
    let zoomIdx = ZOOM_STEPS.indexOf(100);

    function applyZoom(idx) {
      zoomIdx = Math.max(0, Math.min(ZOOM_STEPS.length - 1, idx));
      const pct = ZOOM_STEPS[zoomIdx];
      markdownContent.style.zoom = pct / 100;
      zoomLabel.textContent = pct + '%';
      document.getElementById('zoomOut').disabled = zoomIdx === 0;
      document.getElementById('zoomIn').disabled = zoomIdx === ZOOM_STEPS.length - 1;
      localStorage.setItem('readingZoom', zoomIdx);
    }

    document.getElementById('zoomIn').addEventListener('click', () => applyZoom(zoomIdx + 1));
    document.getElementById('zoomOut').addEventListener('click', () => applyZoom(zoomIdx - 1));

    const savedZoom = parseInt(localStorage.getItem('readingZoom'));
    if (!isNaN(savedZoom)) applyZoom(savedZoom); else applyZoom(zoomIdx);

    // Diagram modal — pan & zoom
    const diagramModal = document.getElementById('diagramModal');
    const diagramContainer = document.getElementById('diagramContainer');
    const diagramInner = document.getElementById('diagramInner');
    const diagramClose = document.getElementById('diagramClose');
    const diagramReset = document.getElementById('diagramReset');

    let dmScale = 1, dmX = 0, dmY = 0;
    let dmDragging = false, dmMoved = false;
    let dmStartX, dmStartY, dmStartTX, dmStartTY;

    function applyDiagramTransform() {
      diagramInner.style.transform =
        'translate(calc(-50% + ' + dmX + 'px), calc(-50% + ' + dmY + 'px)) scale(' + dmScale + ')';
    }

    function fitDiagram() {
      const svg = diagramInner.querySelector('svg');
      if (!svg) return;
      const sw = parseFloat(svg.getAttribute('width')) || 600;
      const sh = parseFloat(svg.getAttribute('height')) || 400;
      const cw = window.innerWidth;
      const ch = window.innerHeight;
      dmScale = Math.min((cw * 0.85) / sw, (ch * 0.85) / sh, 2);
      dmX = 0;
      dmY = 0;
      applyDiagramTransform();
    }

    function openDiagramModal(sourceSvg) {
      const svg = sourceSvg.cloneNode(true);
      const vb = svg.viewBox && svg.viewBox.baseVal;
      if (vb && vb.width > 0) {
        svg.setAttribute('width', vb.width);
        svg.setAttribute('height', vb.height);
      }
      svg.style.maxWidth = 'none';
      diagramInner.innerHTML = '';
      diagramInner.appendChild(svg);
      fitDiagram();
      diagramModal.classList.add('active');
    }

    function closeDiagramModal() {
      diagramModal.classList.remove('active');
    }

    // Open on click of any mermaid div
    document.addEventListener('click', (e) => {
      const mermaidDiv = e.target.closest('.mermaid');
      if (mermaidDiv && !diagramModal.classList.contains('active')) {
        const svg = mermaidDiv.querySelector('svg');
        if (svg) openDiagramModal(svg);
      }
    });

    // Scroll to zoom (towards cursor)
    diagramContainer.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = diagramContainer.getBoundingClientRect();
      const cx = e.clientX - rect.left - rect.width / 2;
      const cy = e.clientY - rect.top - rect.height / 2;
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      const newScale = Math.min(Math.max(dmScale * factor, 0.05), 40);
      const ratio = newScale / dmScale;
      dmX = cx + (dmX - cx) * ratio;
      dmY = cy + (dmY - cy) * ratio;
      dmScale = newScale;
      applyDiagramTransform();
    }, { passive: false });

    // Drag to pan
    diagramContainer.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      dmDragging = true;
      dmMoved = false;
      dmStartX = e.clientX;
      dmStartY = e.clientY;
      dmStartTX = dmX;
      dmStartTY = dmY;
      diagramContainer.classList.add('dragging');
      e.preventDefault();
    });

    document.addEventListener('mousemove', (e) => {
      if (!dmDragging) return;
      const dx = e.clientX - dmStartX;
      const dy = e.clientY - dmStartY;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) dmMoved = true;
      dmX = dmStartTX + dx;
      dmY = dmStartTY + dy;
      applyDiagramTransform();
    });

    document.addEventListener('mouseup', (e) => {
      if (!dmDragging) return;
      dmDragging = false;
      diagramContainer.classList.remove('dragging');
      if (!dmMoved && e.target === diagramContainer) closeDiagramModal();
    });

    diagramClose.addEventListener('click', closeDiagramModal);
    diagramReset.addEventListener('click', fitDiagram);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && diagramModal.classList.contains('active')) closeDiagramModal();
    });

    // Restore saved width
    document.addEventListener('DOMContentLoaded', () => {
      const savedWidth = localStorage.getItem('sidebarWidth');
      if (savedWidth) {
        sidebar.style.width = savedWidth + 'px';
        content.style.marginLeft = savedWidth + 'px';
      }

      // Expand only the folders that contain the active file, no animation
      const activeFile = document.querySelector('.sidebar li.file.active');
      if (activeFile) {
        let el = activeFile.parentElement;
        while (el && !el.classList.contains('sidebar-content')) {
          if (el.classList.contains('folder-content')) {
            el.style.transition = 'none';
            el.classList.remove('collapsed');
            el.style.maxHeight = 'none';
            const icon = el.previousElementSibling && el.previousElementSibling.querySelector('.folder-icon');
            if (icon) icon.style.transform = 'rotate(0deg)';
            requestAnimationFrame(() => el.style.transition = '');
          }
          el = el.parentElement;
        }
      }

      mermaid.initialize({ startOnLoad: true, theme: 'default' });
    });
  </script>
</body>
</html>
  `;
}

app.listen(PORT, () => {
  console.log(`🚀 MarkView running on http://localhost:${PORT}`);
  console.log(`📁 Place your .md files in: ${MARKDOWN_DIR}`);
});
