# AI Pulse · 自动 AI 资讯与羊毛推送站

每天北京时间 **08:00（早报）** 与 **17:00（晚报）** 由 GitHub Actions 自动运行：
- 采集 **AI 工具与模型更新**、**限时 AI 羊毛/免费额度**、**大模型/AI/计算机视觉前沿论文 Idea**、**GitHub 热门开源项目**、**实战工作流技巧**。
- 默认调用 **Google Gemini API**（兼容 OpenAI 格式接口）自动筛选、去重、提炼中文摘要与论文核心 Idea。
- **双端触达**：自动发送排版精美的 HTML 日报到你的 **Gmail**，同时自动更新静态归档网站到 **GitHub Pages**（支持搜索、分类筛选、RSS 订阅与本地收藏）。

---

## 快速上线步骤（5 分钟配置）

### 1. 准备两项免费凭证

1. **Gmail 应用专用密码（App Password）**
   - 登录 Google 账号并确保已开启「两步验证」。
   - 打开 [Google 应用专用密码](https://myaccount.google.com/apppasswords)，创建一个新应用名称（如 `AI Pulse`），记录生成的 **16 位密码**（去掉空格）。
2. **Google Gemini API Key**
   - 打开 [Google AI Studio](https://aistudio.google.com/) 免费创建一个 API Key（支持 `gemini-3.6-flash` 等免费额度模型）。
   - 如果想改用 DeepSeek 等其他接口，后续可在仓库 Variables 里修改 `LLM_BASE_URL` 和 `LLM_MODEL`。

### 2. 推送到 GitHub 仓库

建议创建 **Public（公开）仓库**（GitHub Pages 与 GitHub Actions 对公开仓库完全免费；敏感密码均存在 Encrypted Secrets 中不会泄露）。

```bash
git init
git add .
git commit -m "init: AI Pulse"
git branch -M main
git remote add origin https://github.com/<你的用户名>/ai-pulse.git
git push -u origin main
```

### 3. 配置 GitHub Secrets 与 Pages

进入 GitHub 仓库页面 -> **Settings**：

1. **Secrets and variables -> Actions -> Secrets -> New repository secret**，添加：
   - `GMAIL_USER`：你的发信 Gmail 地址（例如 `you@gmail.com`）
   - `GMAIL_APP_PASSWORD`：第 1 步生成的 16 位应用专用密码
   - `MAIL_TO`：接收日报的邮箱地址（可以与 `GMAIL_USER` 相同）
   - `LLM_API_KEY`：你的 Gemini API Key
2. **Pages -> Build and deployment -> Source**：选择 **GitHub Actions**。

### 4. 一键测试运行

进入仓库 **Actions** 页面 -> 选择 **AI Pulse Digest & Pages Deploy** -> 点击 **Run workflow**，等待约 1 分钟即可在 Gmail 收到第一封 AI 日报，并看到 GitHub Pages 归档站上线！

---

## 本地调试命令

复制 `.env.example` 为 `.env` 后即可在本地运行：

```bash
# 本地试运行（仅生成 preview/latest-email.html，不发真实邮件也不改动 data/）
npm run digest:dry

# 运行单元测试与类型检查
npm test
npm run typecheck

# 本地启动个人网站预览
npm run web:dev
```

## 自定义信息源

编辑 `config/sources.json` 和 `config/keywords.json` 即可增删 RSS、Reddit 版块、arXiv 分类或羊毛加权词，无需修改代码。
