# 🫧 Unbubble · 反信息茧房与防沉迷浏览器插件（X / 知乎）

支持 **Chrome** 与 **Firefox**（Manifest V3），覆盖 **X (`x.com`)** 与 **知乎 (`zhihu.com`)**，纯本地运行、零后端依赖，帮助你：

1. **切断算法投喂**：
   - **X**：自动跳过并隐藏「For You / 为你推荐」，锁死在 **Following（正在关注）** 或指定的 **X List**；移除右侧热搜趋势、推荐关注、Premium 推销与信息流广告。
   - **知乎**：自动跳过并隐藏首页「推荐」与「热榜」，切换至「关注」流；隐藏信息流广告、盐选/会员推广与右侧推荐模块；可选隐藏赞同/点赞/浏览量数字。
2. **折叠重复与热点复读（本地 + 可选 AI 混合引擎）**：
   - **默认纯本地零 API**：中英混合分词相似度检测、相同外链去重、相同引用推文去重、同一热点话题连续上限折叠、同作者刷屏折叠、自定义屏蔽词。
   - **可选 AI 语义增强**：支持接入 **OpenAI 兼容接口（含 DeepSeek / OpenRouter 等）**、**Google Gemini API** 或 **本地 Ollama**，自动识别“换皮洗稿”、一键总结已折叠内容，并在侧边栏补充反方视角与盲区提示。
3. **防无限刷配额 & 渐进降温**：
   - 仅在页面可见且有真实交互时统计活跃时长，精确统计真正滚入视口的推文条数。
   - 接近上限（默认 70%）时页面平滑进入**渐进灰度模式**降低刺激；到达上限或处于「专注免打扰时段」时弹出冷静休息页，保留带 10 秒呼吸倒计时的临时加时出口。
4. **信息饮食雷达、深度思考书单 & 跨领域破茧面板**：
   - 用香农熵计算每日信息多样性指数（0–100），当单一领域占比过高时发出茧房预警。
   - **常看类型 → 深度思考书单**：结合近 7 天阅读分布与高频话题，在右侧栏推荐「深挖本质」与「破茧跨界」深度书籍并附带思考题（开启 AI 时由大模型结合近期话题定制，未开启时使用内置分领域精选书单），直达豆瓣读书。
   - 替换右侧热搜栏为**跨领域 RSS 混排阅读**（内置 Aeon、Quanta Magazine、Hacker News Best、少数派、Nature News，可自由增删）以及你的**精选 X Lists 快捷入口**。

---

## 构建与安装

### 1. 构建 Chrome 与 Firefox 产物
```bash
npm run build
```
构建完成后会生成两个目录：
- `dist/chrome/` — Chrome / Edge / Arc / Brave 扩展包
- `dist/firefox/` — Firefox 扩展包

### 2. 在 Chrome / Edge / Arc 中加载
1. 打开 `chrome://extensions/`（Edge 为 `edge://extensions/`）。
2. 开启右上角 **开发者模式（Developer mode）**。
3. 点击 **加载已解压的扩展程序（Load unpacked）**，选择 `dist/chrome` 目录即可。

### 3. 在 Firefox 中加载
- **临时加载（调试/立即体验）**：
  1. 打开 `about:debugging#/runtime/this-firefox`。
  2. 点击 **临时载入附加组件（Load Temporary Add-on...）**。
  3. 选择 `dist/firefox/manifest.json` 即可。
- **长期使用**：可在 Firefox Developer Edition / Nightly 中关闭签名校验（`about:config` 中将 `xpinstall.signatures.required` 设为 `false`）后打包 `dist/firefox` 为 `.zip`/`.xpi` 安装，或提交至 AMO（addons.mozilla.org）选择“自主分发（Unlisted）”免费自动签名。

---

## 运行单元测试

```bash
npm test
```

## 隐私说明
- 所有浏览统计、屏蔽词、RSS 列表和 API Key 均仅存储在本地浏览器 `storage.local` 中。
- 声明的 `host_permissions` 仅用于在后台拉取你配置的 RSS/Atom 订阅源以及调用你主动开启的大模型接口，不包含任何统计上报或第三方追踪。
