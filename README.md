# 聆音谱坊 · Lingyin Score Studio

> 把一段声音，写成可以演奏的谱子。

[网页版](https://lingyin.formatforge.asia) · [下载最新版](https://github.com/Alinyu330/lingyin-score-studio/releases/latest) · [历史版本](#历史版本)

![聆音谱坊界面](docs/screenshot.png)

聆音谱坊是一款单旋律音频转谱工具：上传或录制一段旋律，自动识别音高与节奏，同时生成五线谱和简谱，并支持 12 个调、移调乐器、乐谱库、试听与导出。提供 **Windows 桌面版、安卓版、网页版 / PWA**。

## 下载

| 平台 | 安装包 | 说明 |
| --- | --- | --- |
| Windows 10/11 x64 | [安装版 v1.1.0](https://github.com/Alinyu330/lingyin-score-studio/releases/download/v1.1.0/Lingyin-Score-Studio-Setup-1.1.0.exe) | 推荐，支持软件内自动更新 |
| Windows 10/11 x64 | [便携版 v1.1.0](https://github.com/Alinyu330/lingyin-score-studio/releases/download/v1.1.0/Lingyin-Score-Studio-Portable-1.1.0.exe) | 免安装，直接运行 |
| Windows 10/11 x64 | [ZIP v1.1.0](https://github.com/Alinyu330/lingyin-score-studio/releases/download/v1.1.0/Lingyin-Score-Studio-1.1.0-win-x64.zip) | 解压后运行目录内 exe |
| Linux x64 | [AppImage v1.1.0](https://github.com/Alinyu330/lingyin-score-studio/releases/download/v1.1.0/Lingyin-Score-Studio-1.1.0-x86_64.AppImage) · [deb v1.1.0](https://github.com/Alinyu330/lingyin-score-studio/releases/download/v1.1.0/Lingyin-Score-Studio-1.1.0-amd64.deb) | 未签名构建 |
| macOS 12+（Apple Silicon） | [DMG v1.1.0](https://github.com/Alinyu330/lingyin-score-studio/releases/download/v1.1.0/Lingyin-Score-Studio-1.1.0-arm64.dmg) · [ZIP v1.1.0](https://github.com/Alinyu330/lingyin-score-studio/releases/download/v1.1.0/Lingyin-Score-Studio-1.1.0-arm64.zip) | 未签名，首次打开需右键「打开」 |
| Android 7.0+ | [APK v1.1.0](https://lingyin.formatforge.asia/downloads/Lingyin-Score-Studio-Android.apk) | 需要在系统中允许安装未知应用 |
| iPhone / iPad | [网页版](https://lingyin.formatforge.asia) | Safari「添加到主屏幕」即可像 App 一样使用 |
| 桌面浏览器 / PWA | [网页版](https://lingyin.formatforge.asia) | Chrome/Edge 可点「安装应用」 |

> 安装包目前未购买商业代码签名证书，Windows SmartScreen 或 macOS Gatekeeper 可能提示未知发布者；请只从本仓库 Releases 或上表的 Cloudflare 地址下载。
> 当前提供 Windows / macOS（Apple Silicon）/ Linux / Android / 网页端；macOS 与 Linux 为未签名构建，Intel Mac 可自行从源码构建或等待后续 x64 包。

## 网页端

**https://lingyin.formatforge.asia**

网页端由 Cloudflare Worker 代理 GitHub Pages 静态站点，提供全球加速与统一的下载入口。支持上传音频、示例、五线谱/简谱、乐谱库（浏览器存储）和导出；录音功能需要 https 或 localhost。

- 代理源码：`deploy/worker.js`；部署配置：`deploy/wrangler.toml`
- 当前自定义域名：`lingyin.formatforge.asia`（在 Cloudflare 控制台将 Worker 绑定到该域名）
- 安卓下载入口：`https://lingyin.formatforge.asia/downloads/Lingyin-Score-Studio-Android.apk`，由 Worker 代理到 GitHub 最新 Release
- 部署：`cd deploy && npx wrangler deploy`（需要 Cloudflare 登录或 API Token）

## 功能

- **音频输入**：上传/拖拽 MP3、WAV、M4A、OGG，麦克风录制，内置《小星星》示例。
- **自动识别**：YIN 基频检测、音符切分、节拍量化、原调（大调/小调）识别；灵敏度、最短音符、BPM、量化精度、音域均可调。
- **五线谱**：高音谱号、调号、拍号、临时升降号、加线、附点、休止、跨小节连音、终止线；每行 3 小节。
- **简谱**：首调数字、高低八度点、减时线、延音线、休止 `0`、临时升降号、小节线。
- **调性转换**：C、G、D、A、E、B、F♯、D♭、A♭、E♭、B♭、F、G♭ 等目标调自由转写。
- **移调乐器**：B♭ 单簧管/小号、E♭ 中音萨克斯、F 圆号、低音提琴等记谱；钢琴/小提琴使用 C 调。
- **乐谱库**：自动保存每份识别结果，可再次打开、修改调性、删除；桌面版保存为 JSON + 五线谱 SVG + 简谱 SVG。
- **试听与可视化**：波形、旋律轮廓、合成旋律试听。
- **导出**：SVG、PNG、打印 / PDF、音符表。
- **自动更新**：Windows 软件内静默下载安装；安卓软件内下载后打开系统安装界面；网页提示刷新。
- **全尺寸适配**：桌面、平板、手机；PWA 可安装到桌面/主屏幕。

## 乐谱库与数据安全

### Windows
- 乐谱目录：`文档\聆音谱坊\乐谱`
- 每份乐谱包含 `.json`（可再次打开）、`_五线谱.svg`、`_简谱.svg` 和一份 `说明.txt`。
- 目录位于用户文档，不在安装目录；**覆盖安装 / 自动更新 / 卸载（默认）都不会删除**。
- 软件内「我的乐谱」可打开或删除乐谱，也可一键打开该文件夹。

### Android
- 乐谱保存在应用内存储（WebView localStorage），覆盖安装不会丢失。
- 自动更新使用同一个签名证书覆盖安装；**请勿先卸载旧版**，卸载会清除应用数据。
- 应用内「我的乐谱」可查看、打开、删除；可导出浏览器备份。

### 网页端
- 乐谱保存在浏览器 localStorage；清除浏览器站点数据会删除，建议使用「导出浏览器备份」。

## 自动更新

### Windows
- 启动约 9 秒后自动检查 GitHub Releases，之后每 6 小时检查一次；点击右上角版本号可手动检查。
- 发现新版本会弹出小窗，点击「立即更新」后在软件内下载；下载完成自动静默安装并重启，不跳转浏览器。
- 更新源为仓库 Releases 中的 `latest.yml` 与安装包；更新不会触碰「文档/聆音谱坊/乐谱」。
- 卸载时默认保留应用数据；如手动勾选删除数据，请先备份乐谱文件夹。

### Android
- 启动后检查 Cloudflare 上的 `version.json`；点击版本号可手动检查。
- 新版本在应用内下载 APK，下载完成后打开 Android 系统安装界面（受系统限制，无法完全静默）。
- 首次更新需在系统设置中允许「安装未知应用」；更新使用同一签名，应用内乐谱会保留。

### 网页端
- 定期读取 `version.json`；有新版本时提示刷新。
- PWA 通过 Service Worker 缓存资源；刷新后获取新版本。

## 版本信息

| 版本 | 日期 | 主要更新 |
| --- | --- | --- |
| v1.1.0 | 2026-12-09 | 首个多端版本：Windows 客户端、Android 客户端、PWA/网页端、乐谱库、自动更新、全分辨率适配 |

## 历史版本

| 版本 | Windows | Linux | macOS（ARM） | Android | 更新说明 |
| --- | --- | --- | --- | --- | --- |
| v1.1.0 | [安装版](https://github.com/Alinyu330/lingyin-score-studio/releases/download/v1.1.0/Lingyin-Score-Studio-Setup-1.1.0.exe) · [便携版](https://github.com/Alinyu330/lingyin-score-studio/releases/download/v1.1.0/Lingyin-Score-Studio-Portable-1.1.0.exe) · [ZIP](https://github.com/Alinyu330/lingyin-score-studio/releases/download/v1.1.0/Lingyin-Score-Studio-1.1.0-win-x64.zip) | [AppImage](https://github.com/Alinyu330/lingyin-score-studio/releases/download/v1.1.0/Lingyin-Score-Studio-1.1.0-x86_64.AppImage) · [deb](https://github.com/Alinyu330/lingyin-score-studio/releases/download/v1.1.0/Lingyin-Score-Studio-1.1.0-amd64.deb) | [DMG](https://github.com/Alinyu330/lingyin-score-studio/releases/download/v1.1.0/Lingyin-Score-Studio-1.1.0-arm64.dmg) · [ZIP](https://github.com/Alinyu330/lingyin-score-studio/releases/download/v1.1.0/Lingyin-Score-Studio-1.1.0-arm64.zip) | [APK](https://lingyin.formatforge.asia/downloads/Lingyin-Score-Studio-Android.apk) | 首个版本 |

后续版本发布时，会在 GitHub Releases 创建对应 tag，并在上表追加该版本的安装包链接。

## 技术栈

- 前端：原生 HTML / CSS / JavaScript，无框架运行时；自绘 SVG 五线谱与简谱。
- 音频：Web Audio API、自实现重采样、YIN 基频检测、音符切分与节奏量化。
- 桌面：Electron 33 + electron-builder + electron-updater。
- 安卓：Capacitor 7 + 自定义原生插件（应用内下载 APK / 调起系统安装）。
- 网页托管：GitHub Pages + Cloudflare Worker 代理与下载入口。
- 自动更新：GitHub Releases（Windows）、Cloudflare `version.json`（Android / Web）。

## 本地开发与构建

环境：Node.js 20+、npm、Windows 构建桌面版；Android 另需 JDK 21、Android SDK 35、Build Tools 34+。

```bash
npm install
npm start                 # 运行 Electron 开发版
npm run build:web         # 生成 dist-web
npm run dist              # 构建 Windows 安装版 / 便携版 / ZIP，输出至 release/desktop
```

Android：

```bash
npm run android:sync      # 复制网页资源并同步 Capacitor
# JDK 21 + ANDROID_HOME 指向 Android SDK
android\gradlew.bat assembleRelease
```

- Android 发布签名配置位于 `.secrets/keystore.properties` 与 `.secrets/lingyin-release.jks`，**不提交到仓库**。请妥善备份：后续版本必须使用同一证书覆盖安装，否则无法升级。
- 国内网络构建可参考 `android/init-aliyun.gradle` 与 `npm run build:web` 的镜像设置。
- `.github/workflows/release.yml` 会在推送 `v*` 标签时构建 Windows / macOS（Apple Silicon）/ Linux 桌面安装包并附加到 Release；macOS 为未签名构建。

## 发布新版本

1. 更新版本号：`package.json`、`js/config.js`、`version.json`、`sw.js` 的缓存名、Android 的 `versionName` 与 `versionCode`。
2. 构建桌面端（`npm run dist`，或推送 tag 由 GitHub Actions 构建 Windows / macOS ARM / Linux）与 Android（`npm run android:sync` + Gradle `assembleRelease`，必须使用同一签名证书）。
3. 提交代码并推送 `vX.Y.Z` 标签；Actions 会把桌面安装包附加到对应 Release。
4. 创建/编辑 Release，上传 Android APK（稳定名 `Lingyin-Score-Studio-Android.apk`，供 Cloudflare 更新地址使用）及 `latest.yml` 等桌面更新文件。
5. 更新 `version.json` 的 Android 版本、安装包大小和下载地址，重新构建 `docs` 并推送；Cloudflare Worker 会自动代理新页面。
6. 在下方「历史版本」表追加新版本与对应安装包链接。

## 已知限制

- 仅针对**单旋律**（同一时刻一个音）；钢琴和弦、合奏请先分轨或单独录制旋律。
- 音高识别对噪声、混响、强伴奏较敏感；可调低灵敏度门槛或使用更干净的音源。
- Android 的「应用内更新」最终需用户在系统安装界面确认；这是 Android 的安全限制。
- iOS 暂未提供签名 IPA；请使用 Safari 添加到主屏幕的 PWA 方式。
- Windows 安装包未签名，可能出现 SmartScreen 提示。
- 乐谱为自动识别结果，复杂节奏/装饰音建议在专业制谱软件中微调。

## 隐私

音频只在本机内存中分析，不上传服务器；版本检查仅访问 GitHub Releases 与 Cloudflare 的版本信息。乐谱默认保存在本机。

## 相关链接

- 仓库：https://github.com/Alinyu330/lingyin-score-studio
- 网页版：https://lingyin.formatforge.asia
- 最新版本：https://github.com/Alinyu330/lingyin-score-studio/releases/latest
- 问题反馈：https://github.com/Alinyu330/lingyin-score-studio/issues

