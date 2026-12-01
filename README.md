# 恋爱课表（南信大情侣互看课表 App）

专为南京信息工程大学（NUIST）情侣打造的安卓课表 App：内置浏览器直连南信大教务系统导入课表，支持双人实时同步、合并视图高亮共同空闲、上课/下课倒计时与提醒、纪念日与主题色定制。

## 一、配置云同步（Supabase 免费版）

1. 打开 [Supabase](https://supabase.com) 注册并新建一个 Project（区域选离自己近的，如 Singapore / Tokyo）。
2. 在左侧菜单进入 **Authentication → Providers → Anonymous Sign-Ins**，将其打开并保存。
3. 进入 **SQL Editor → New query**，把本仓库 [supabase/schema.sql](./supabase/schema.sql) 的全部内容粘贴进去，点击 **Run** 执行。
4. 进入 **Project Settings → API**，复制以下两项：
   - **Project URL**（形如 `https://xxxx.supabase.co`）
   - **anon public** key

> 你可以把这两项填到 GitHub Secrets 里（打包出的 APK 直接内置，两人装上就能用），也可以装好 APK 后在 App 的「我的 → 云同步」里手动填入。

## 二、云端打包安卓 APK（GitHub Actions）

无需在本地安装 Android Studio 或 JDK：

1. 在 GitHub 新建一个仓库（公开或私有均可）。
2. （推荐）在仓库 **Settings → Secrets and variables → Actions** 添加两个 Repository secrets：
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. 在本地项目目录推送代码到 GitHub：
   ```bash
   git init
   git add .
   git commit -m "init couple timetable"
   git branch -M main
   git remote add origin <你的仓库地址>
   git push -u origin main
   ```
4. 打开仓库的 **Actions** 页面，等待 **Build Android APK** 运行完成（约 3–5 分钟），在底部的 **Artifacts** 下载 `couple-timetable-apk`，解压后把 `app-debug.apk` 发到两人的安卓手机安装即可。

## 三、导入南信大课表 & 情侣配对

1. **导入课表**：在 App 底部点「课程 → 从南信大教务系统导入」，在弹出的页面里正常登录南信大统一身份认证，进入教务系统首页后点击右下角 **「💗 导入课表」** 悬浮按钮即可。
   - 若因教务系统升级导致解析失败，App 会显示调试信息，可一键复制反馈，或使用「手动添加 / 粘贴数据」作为兜底。
2. **情侣配对**：
   - 其中一人在「我的 → 情侣配对」点击「生成我的配对码」，把 6 位数字发给另一半；
   - 另一半输入配对码点击「绑定」，双方课表即刻实时同步。
3. **核对作息与开学日期**：在「我的 → 学期设置」里设置当前是第几周，并核对南信大作息时间表。

## 四、本地开发与预览

```bash
npm install
npm test          # 运行单元测试
npm run dev       # 启动本地预览（手机同 Wi-Fi 也可访问）
npm run build     # 类型检查并构建前端
```
