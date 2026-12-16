# 掼蛋记分板

红蓝两队掼蛋升级记分板，支持庄家、尖刀次数、胜利与归零动画、手动横竖屏、设置持久化。Android 使用 Capacitor 原生壳，iPhone 使用可离线运行的 PWA；两端共用 `web/` 中的界面与规则。

## Release 文件

向 GitHub Release 上传以下两个文件：

- `Guandan-Scoreboard-Android-v<versionName>.apk`：带版本号的 Android 安装包，例如当前 `Guandan-Scoreboard-Android-v1.0.0.apk`。
- `Guandan-Scoreboard-iOS-PWA.zip`：iPhone 网页应用部署包。

## 版本号约定

正式发布时可以把 GitHub Release 标签、Android `versionName` 和 npm 版本统一改为 `1.0.0`。Android 的 `versionCode` 是系统判断升级顺序的整数，后续每次发布都必须递增，不能随 `versionName` 回退；若用户先卸载全部旧测试版，则允许在全新发布时重新从 1 开始。iPhone PWA 没有原生安装版本号，以 Release 标签和 Service Worker 缓存版本管理更新。

## Android 安装

要求 Android 8.0 或更高版本。

1. 将带当前版本号的 Android APK 下载到手机。
2. 点击 APK，按系统提示允许当前文件管理器或浏览器“安装未知应用”。
3. 安装后打开“掼蛋记分板”。已有同签名旧版时可直接覆盖安装。
4. 应用默认横屏。点击重置按钮左侧的手机图标可切换竖屏或横屏，方向由应用自身保持，不依赖系统自动旋转开关。

应用保持全屏和屏幕常亮。所有操作仅使用视觉动画反馈，不启用震动或声音。

## Android 更新

1. 开发者保持包名和签名不变，递增 `versionCode` 后构建新 APK，并上传一个新的 GitHub Release。
2. 用户在手机上下载新 APK，点击安装并选择覆盖更新。
3. 更新后直接打开即可，无需先卸载；同签名覆盖安装会保留应用数据。

当前采用手动下载 APK 的更新方式。`versionName` 可以按发布需要调整，系统升级判断主要依赖持续递增的 `versionCode`。

## iPhone 安装

iOS 版本是 PWA 网页应用，不需要 App Store、开发者证书或公开上架。需要先把部署包放到一个 HTTPS 静态网站，再从 Safari 添加到主屏幕。

1. 解压 `Guandan-Scoreboard-iOS-PWA.zip`，得到包含 `index.html` 的网站目录。
2. 打开 [Netlify Drop](https://app.netlify.com/drop)，按页面提示登录，将整个网站目录拖入部署区域。也可使用自己的 HTTPS 静态托管。
3. 部署完成后打开分配的网站地址，确认能看到记分板。
4. 在 iPhone 上用 **Safari** 打开同一地址。
5. 点击“分享” → “添加到主屏幕”，并启用“作为网页 App 打开”（不同 iOS 版本的文字可能略有差异）。
6. 从主屏幕图标启动。首次联网打开并加载完成后，后续可离线使用。

## iPhone 在线更新

PWA 的便捷之处是用户不需要重新安装，也不需要删除主屏幕图标。

1. 开发者解压新版 PWA 包，在 Netlify 中进入**原来的站点**，打开 `Deploys`，将整个新版目录拖到部署区域。也可在自己的静态托管中替换全部网站文件。保持原网站地址不变。
2. 每次发布递增 `ios/sw.js` 中的 `CACHE_NAME`，让已安装设备识别新资源。
3. 用户联网打开一次主屏幕应用，等待几秒让后台更新完成，再从应用切换器中彻底关闭并重新打开。若仍显示旧版，再重复一次打开和关闭即可。
4. 更新后继续使用原主屏幕图标。分数、庄家、设置和方向仍保存在原设备上。

不要通过删除网站数据来更新，这会清除本地记分。Netlify 部署和 Service Worker 缓存更新都不需要 App Store 审核。

### iPhone 与 Android 的差异

- iPhone 通过应用内旋转画布保持所选视觉方向；iOS 系统自身仍可能旋转，Android 使用原生方向锁。
- PWA 无法完全隐藏 iOS 状态栏，应用使用不透明黑色状态栏和 `viewport-fit=contain`，先由系统提供完整可见区域，再在其中旋转画布，避免标题遮挡和侧边空白。
- 两端均禁用双击放大和双指缩放，加减分及尖刀按钮统一使用居中的白色 SVG 线条符号。
- 两端均不启用震动或声音，视觉动画保持一致。
- iPhone 需要上述 HTTPS 部署和主屏幕安装步骤，Android 直接安装 APK。

### 已知缺陷

- Android 当前使用 `viewport-fit=cover` 和深色 WebView 背景来避免白色区域，但部分机型会因此失去摄像头、刘海或状态栏避让，标题和卡片可能靠近或被系统区域遮挡。该缺陷在 1.0.0 发布时保留，后续需要单独优化 Android 的原生安全区处理。

## 基本操作

- 普通“加分 / 减分”每次移动一级，牌级为 `2、3……10、J、Q、K、A`。三个操作按钮常驻且尺寸一致；未进入 A 时“获得胜利”禁用，横屏三按钮同排。
- 加分或增加尖刀次数会使操作队成为庄家；减分和“上一次尖刀”仅用于纠正，不改变庄家。
- 当前庄家显示“庄”和流动发光描边；另一队可点击“切换庄”。
- 到达 A 时自动进入“第 1 次尖刀”，可长按“获得胜利”、点击“下一次尖刀”或“上一次尖刀”。
- 到达尖刀次数上限后，按钮变为长按“回到原点”。默认上限为 3 次，可在设置中修改或设为无限。
- 达到上限的庄家准备切给另一队时，应用会要求确认；确定后原庄家回到 2。
- 长按“获得胜利”约 1 秒播放持续庆祝动画；点击“开始新一局”后，两队回到 2，红队成为庄家。所有长按操作均为 1 秒，按住时有按钮、文字和图标的多相位视觉抖动。
- 长按右上角“重置”约 1 秒，两队回到 2，红队成为庄家；设置和方向保留。
- 点击标题旁的齿轮设置尖刀允许次数。任何有效修改都需要点击“保存并重置记分”才会生效。

## 本地开发

要求 Node.js 22+、npm；Android 构建另需 JDK、Android SDK 和 Capacitor 所需环境。

```bash
npm ci
npm test
npx playwright install chromium
npm run test:ui
```

### iOS PWA

```bash
npm run build:ios
npm run serve
```

访问 `http://127.0.0.1:8765`。发布目录为 `dist/ios/`，直接修改 `web/` 或 `ios/` 后重新构建。

### Android

```bash
export ANDROID_HOME=/path/to/Android/Sdk
export ANDROID_SDK_ROOT="$ANDROID_HOME"
npm run build
cd android
./gradlew test lintRelease
```

APK 输出到 `android/app/build/outputs/apk/release/app-release.apk`。

Release 签名文件默认从 `~/.guandan-scoreboard/signing/keystore.properties` 读取，也可通过 `GUANDAN_SIGNING_DIR` 指定目录。配置需要 `storeFile`、`storePassword`、`keyAlias`、`keyPassword` 四项；密钥与密码不要提交到仓库。

## 源码结构

- `web/`：两版唯一的 HTML、CSS、规则状态机和交互逻辑。
- `android/`：Capacitor Android 原生壳，负责全屏、常亮和原生方向锁。
- `ios/`：PWA manifest、离线 Service Worker、图标和部署响应头。
- `tests/`：Node 规则测试及 Playwright 触屏、布局、持久化和离线测试。
- `docs/ACCEPTANCE.md`：手机验收清单和平台差异。
- `AGENTS.md`：后续开发与维护约定。

详细操作验收见 [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md)。

## License

MIT
