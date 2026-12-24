# 💗 恋爱课表（Couple Timetable）

<p align="center">
  <strong>跨校通用的情侣实时共享课表 Android App</strong><br/>
  支持拍照 / 截图 AI 智能识课表、多高校教务一键导入、双人合并周课表、共同空闲高亮、自定义壁纸与桌面小组件
</p>

<p align="center">
  <a href="https://github.com/ChenZRui/couple-timetable/releases/latest">
    <img src="https://img.shields.io/github/v/release/ChenZRui/couple-timetable?label=Latest%20APK&color=ff6b93&style=flat-square" alt="Latest Release" />
  </a>
  <img src="https://img.shields.io/badge/Platform-Android%207.0%2B-3DDC84?style=flat-square&logo=android&logoColor=white" alt="Android" />
  <img src="https://img.shields.io/badge/Vue%203-TypeScript-4FC08D?style=flat-square&logo=vuedotjs&logoColor=white" alt="Vue 3 + TypeScript" />
  <img src="https://img.shields.io/badge/Capacitor-8-119EFF?style=flat-square&logo=capacitor&logoColor=white" alt="Capacitor 8" />
  <img src="https://img.shields.io/badge/Backend-Supabase-3ECF8E?style=flat-square&logo=supabase&logoColor=white" alt="Supabase" />
</p>

---

## 📥 直接下载安装（Android）

前往右侧 **[Releases 页面](https://github.com/ChenZRui/couple-timetable/releases/latest)** 下载最新版签名安装包 `couple-timetable-v3.02.apk`，发送至 Android 手机直接安装即可：

- **覆盖升级**：采用固定 Release 签名打包，旧版本可直接覆盖更新或在 App 内收到新版本弹窗一键更新，课程与配对数据不会丢失。
- **开箱即用**：内置云端同步与拍照识图服务，普通用户无需任何额外配置。

---

## ✨ 核心功能

### 1. 📅 情侣双人课表 & 实时状态
- **今日状态看板**：实时显示「我」与「TA」此刻的上课状态（上课中 / 课间等待 / 今日已结课）、下一节课程与倒计时提醒。
- **双人合并周课表**：支持「仅看我 / 仅看 TA / 双人合并」三种视图，自动高亮双方**共同空闲时段**；合并视图支持独立自定义「我」与「TA」两套专属配色，不干扰单人视图的每课独立配色。
- **底部动态日历图标**：底部「课表」导航图标随系统日期实时更新（英文月份缩写 `Jan`–`Dec` + 当日日期）。

### 2. 📥 全校通用课表导入
- **📸 拍照 / 截图 AI 智能识课表（全校通用 · 免配置）**：
  - 经由 Supabase Edge Function 调用云端 Gemini 视觉结构化接口，支持教务网页截图、微信小程序课表与纸质课表照片一键识别。
  - 支持一次上传 **1~3 张分段截图**（或识别后「＋ 补拍追加」）自动去重合并，精准提取单双周、分段周、节次、教室与教师。
  - 识别预览页**点击任意一门课即可直接微调修改**，并支持自由切换「覆盖现有课程」或「合并追加到现有课程」。
- **🏫 多高校教务系统直连**：内置金智 EMAP（如南京信息工程大学等）、新版正方、强智及通用网页表格适配器，支持自定义教务网址；登录全程在手机本地 WebView 完成，账号密码不经过本 App。
- **✍️ 手动管理与数据互通**：支持手动添加/编辑课程、同名课程一键同步换色、JSON 数据导入与导出备份。

### 3. 🎨 个性化视觉与暖光磨砂 UI
- **自定义课表背景图**：课表右上角 `🖼️` 支持相册上传自定义壁纸与 `12%–100%` 浓度滑动调节。
- **「透」透明自适应课程配色**：自动采样壁纸各节次区域明暗度，智能切换深色墨水字或纯白亮字，壁纸好看与课表清晰兼得。
- **暖光磨砂课程详情弹窗**：顶部 3/5 暖光插画融合 + 自适应背景的透明磨砂玻璃课程信息板与快捷换色面板。
- **恋爱小巧思**：卡通动物头像与自定义相册头像上传、**情侣配对后底部「我的」图标自动显示对方头像**、常驻与自定义纪念日、多套主题配色切换。

### 4. 📲 原生安卓体验与云端更新
- **安卓桌面小组件**：将双人今日课表与下节倒计时直接摆上手机桌面。
- **应用内云端更新**：发布新版本后，旧版 App 自动弹窗提示「立即更新 / 稍后更新」。
- **应用内问题反馈**：支持分类提交问题或建议，自动云端入库并邮件通知开发者。

---

## 🚀 快速上手

1. **导入课表**：进入底部「课程」，优先使用 **「📸 拍照 / 截图智能导入」**（任意高校截图皆可用），或选择对应学校通过教务网直连导入。
2. **注册登录 & 情侣配对**：在「我的」注册账号登录（换机不丢数据）→ 一方点击「生成配对码」→ 另一方输入 6 位配对码绑定，双方课表即刻实时同步。
3. **核对当前教学周与作息**：在「我的 → 学期设置」校准当前是第几周及本校每节课起止时间。
4. **装扮你的课表**：在「课表」右上角 `🖼️` 上传合照或喜欢的壁纸，将课程颜色设为「透」体验自适应磨砂效果。

---

## 🛠️ 技术栈与目录结构

- **前端框架**：Vue 3 + TypeScript + Vue Router + Vite 8
- **移动端封装**：Capacitor 8（Android 原生项目 + 桌面小组件 `TimetableWidgetProvider` + `WidgetBridgePlugin`）
- **后端与云服务**：Supabase（Auth、Postgres Realtime、Storage、Edge Functions）
- **AI 识图**：Gemini Interactions API（Structured Outputs JSON Schema + 多模型免费池自动容灾）
- **自动化测试与打包**：Vitest + GitHub Actions

```text
couple-timetable/
├── src/
│   ├── views/           # 今日(Today)、周课表(Week)、课程导入(Courses)、我的(Me)
│   ├── components/      # 课程编辑器(CourseEditor)等复用组件
│   ├── lib/             # 课表算法、教务适配器、AI 识图标准化、头像/壁纸处理、更新检测
│   └── store.ts         # 全局状态与 Supabase 云端同步
├── android/             # Capacitor Android 工程与原生桌面小组件代码
├── supabase/
│   ├── schema.sql       # 数据库表结构、RLS 策略与情侣配对 RPC
│   └── functions/
│       ├── ocr-timetable/   # AI 课表拍照/截图识别 Edge Function
│       └── send-feedback/   # 用户问题反馈邮件推送 Edge Function
├── tests/               # Vitest 单元测试
└── .github/workflows/   # GitHub Actions 签名 Release APK 自动构建
```

---

## ⚙️ 本地开发与自部署指南

### 1. 本地开发与测试

```bash
npm install
npm test          # 运行 Vitest 单元测试
npm run dev       # 启动本地开发预览（支持局域网手机访问）
npm run build     # TypeScript 类型检查 + 生产构建
```

### 2. 配置 Supabase 后端

1. 在 [Supabase](https://supabase.com) 新建项目，开启 **Authentication → Providers → Anonymous Sign-Ins**（以及 Email 登录）。
2. 在 **SQL Editor** 执行 [supabase/schema.sql](./supabase/schema.sql) 初始化数据表、RLS 策略与配对函数。
3. 部署 Edge Functions 并在 **Edge Functions → Secrets** 配置环境变量：
   - `ocr-timetable`（[源码](./supabase/functions/ocr-timetable/index.ts)）：配置 `GEMINI_API_KEY`（关闭 `Verify JWT` 以支持首次打开免登录体验，函数内置每日限流）。
   - `send-feedback`（[源码](./supabase/functions/send-feedback/index.ts)）：配置 `QQ_SMTP_PASS`（QQ 邮箱 SMTP 授权码）或 `RESEND_API_KEY`。
4. 本地开发复制 `.env.example` 为 `.env.local` 并填入 `VITE_SUPABASE_URL` 与 `VITE_SUPABASE_ANON_KEY`。

### 3. GitHub Actions 自动签名打包 APK

在仓库 **Settings → Secrets and variables → Actions** 配置以下 Secrets 后，推送至 `main` 分支即可自动运行 `.github/workflows/build-apk.yml` 输出已签名 Release APK：

| Secret 名称 | 说明 |
| :--- | :--- |
| `VITE_SUPABASE_URL` | Supabase Project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase anon public key |
| `ANDROID_KEYSTORE_BASE64` | Release `.jks` 签名文件的 Base64 编码 |
| `ANDROID_STORE_PASSWORD` | Keystore 密码 |
| `ANDROID_KEY_ALIAS` | 签名密钥别名 |
| `ANDROID_KEY_PASSWORD` | 密钥密码 |

---

## 📋 版本更新记录

- **v3.02** — 新增「📸 拍照 / 截图 AI 智能识课表」（全校通用免配置、多图分段拼接、预览逐门微调、覆盖/追加双模式）
- **v3.01** — 新增自定义课表背景图、「透」透明自适应背景配色、暖光抱橘磨砂玻璃课程弹窗、底部英文动态日历图标
- **v2.0.8** — 修复并开放双人合并视图「我 / TA」独立自定义双色，新增底部实时日期图标
- **v2.0.7** — 新增应用内云端版本检测与「立即更新 / 稍后更新」弹窗、安卓桌面小组件升级、问题反馈通道
- **v1.0** — 首个可用版本：南信大教务直连导入、情侣配对同步、双人合并周课表与共同空闲高亮
