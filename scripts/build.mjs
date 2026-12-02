import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');

// ---------- Minimal Zero-Dep PNG Icon Generator ----------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function generateBubbleIconPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const cx = size / 2;
  const cy = size / 2;
  const outerR = size * 0.44;
  const innerR = size * 0.28;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter type 0
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const dist = Math.hypot(dx, dy);

      // Rounded dark slate badge + luminous broken bubble ring
      let r = 15, g = 23, b = 42, a = 0;
      if (dist <= outerR) {
        a = dist > outerR - 1.2 ? Math.round(Math.max(0, (outerR - dist) / 1.2) * 255) : 255;
        // Subtle gradient inside badge
        const grad = (x + y) / (2 * size);
        r = Math.round(15 + grad * 12);
        g = Math.round(23 + grad * 22);
        b = Math.round(42 + grad * 30);

        // Cyan-emerald open ring (symbolizing breaking the bubble)
        const angle = Math.atan2(dy, dx);
        const isGap = angle > -0.75 && angle < 0.25;
        if (!isGap && Math.abs(dist - innerR) <= size * 0.075) {
          r = 56;
          g = 189;
          b = 248;
        }
        // Bright escape spark at the gap
        const sparkX = cx + Math.cos(-0.25) * innerR * 1.05;
        const sparkY = cy + Math.sin(-0.25) * innerR * 1.05;
        if (Math.hypot(x + 0.5 - sparkX, y + 0.5 - sparkY) <= size * 0.085) {
          r = 52;
          g = 211;
          b = 153;
        }
      }
      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

// ---------- Content Script IIFE Bundler ----------
function stripEsmSyntax(source) {
  return source
    .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '')
    .replace(/^\s*export\s+(?=(?:async\s+)?(?:function|const|let|var|class)\b)/gm, '');
}

function buildContentBundle() {
  const orderedFiles = [
    'shared/browser-api.js',
    'shared/defaults.js',
    'core/dedup.js',
    'core/diet.js',
    'core/quota.js',
    'core/rss.js',
    'core/books.js',
    'content/content.js'
  ];

  const parts = orderedFiles.map((relPath) => {
    const absPath = path.join(SRC, relPath);
    const code = fs.readFileSync(absPath, 'utf8');
    return `// === ${relPath} ===\n${stripEsmSyntax(code).trim()}\n`;
  });

  return `(function () {\n'use strict';\n\n${parts.join('\n')}\n})();\n`;
}

// ---------- Manifest Generation ----------
function createManifest(target) {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const base = {
    manifest_version: 3,
    name: 'Unbubble · 反信息茧房与防沉迷 (X / 知乎)',
    version: pkg.version,
    description: '屏蔽 X 与知乎的算法推荐和热榜、自动折叠重复/热点复读内容、信息饮食监测与防无限刷配额守护。',
    icons: {
      16: 'icons/icon16.png',
      48: 'icons/icon48.png',
      128: 'icons/icon128.png'
    },
    action: {
      default_title: 'Unbubble · 破茧助手 (X / 知乎)',
      default_popup: 'popup/popup.html',
      default_icon: {
        16: 'icons/icon16.png',
        48: 'icons/icon48.png'
      }
    },
    options_ui: {
      page: 'options/options.html',
      open_in_tab: true
    },
    permissions: ['storage', 'alarms'],
    host_permissions: [
      'https://x.com/*',
      'https://twitter.com/*',
      'https://www.zhihu.com/*',
      'https://zhihu.com/*',
      'https://*/*',
      'http://localhost/*',
      'http://127.0.0.1/*'
    ],
    content_scripts: [
      {
        matches: [
          'https://x.com/*',
          'https://twitter.com/*',
          'https://www.zhihu.com/*',
          'https://zhihu.com/*'
        ],
        css: ['content/content.css'],
        js: ['content/content.bundle.js'],
        run_at: 'document_start'
      }
    ]
  };

  if (target === 'firefox') {
    base.background = {
      scripts: ['background/background.js'],
      type: 'module'
    };
    base.browser_specific_settings = {
      gecko: {
        id: 'unbubble-x@local.dev',
        strict_min_version: '115.0'
      }
    };
  } else {
    base.background = {
      service_worker: 'background/background.js',
      type: 'module'
    };
  }

  return base;
}

function copyDir(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function buildTarget(target) {
  const outDir = path.join(DIST, target);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  // Copy shared, core, background, popup, options, and content CSS
  for (const sub of ['shared', 'core', 'background', 'popup', 'options']) {
    copyDir(path.join(SRC, sub), path.join(outDir, sub));
  }

  // Content folder: CSS + bundled classic JS
  const contentOut = path.join(outDir, 'content');
  fs.mkdirSync(contentOut, { recursive: true });
  fs.copyFileSync(path.join(SRC, 'content', 'content.css'), path.join(contentOut, 'content.css'));
  const bundlePath = path.join(contentOut, 'content.bundle.js');
  fs.writeFileSync(bundlePath, buildContentBundle(), 'utf8');

  // Verify syntax of generated bundle
  execFileSync(process.execPath, ['--check', bundlePath], { stdio: 'inherit' });

  // Generate icons
  const iconsDir = path.join(outDir, 'icons');
  fs.mkdirSync(iconsDir, { recursive: true });
  for (const size of [16, 48, 128]) {
    fs.writeFileSync(path.join(iconsDir, `icon${size}.png`), generateBubbleIconPng(size));
  }

  // Write manifest.json
  const manifest = createManifest(target);
  fs.writeFileSync(path.join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`Built ${target} extension -> ${outDir}`);
}

buildTarget('chrome');
buildTarget('firefox');
