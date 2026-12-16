# 项目维护约定

## 源码边界

- 两端的界面、文字、动画和游戏规则只修改 `web/`，不要在 Android 或 iOS 中另建界面副本。
- `android/` 只保存原生壳、资源和平台桥接；`ios/` 只保存 PWA 资源和离线策略。
- `dist/`、`android/app/src/main/assets/public/`、`node_modules/` 和构建报告均为生成物，不纳入版本控制。
- 开发目录保持在 WSL。Windows 主系统仅用于接收最终 APK、PWA 压缩包和验收文档。

## 规则不变量

- 牌级固定为 13 级：`2…10、J、Q、K、A`。A 的尝试次数是独立状态，不能新增 `A1/A2/A3` 等级。
- 普通加分和增加尖刀次数自动切庄；普通减分和上一次尖刀不改变庄家。
- 第一次到达 A 时次数为 1；有限模式达到上限后只能长按回到原点或长按获得胜利。
- 切离达到上限的庄家必须先确认。确认切庄时归零原庄家；若 pending 操作是另一队加分，还要完成该次加分。
- 重置、胜利和设置保存都会让两队回到 2、红队坐庄；保留已保存设置和当前方向。
- 修改规则后同步更新 `tests/game.test.js`、相关 Playwright 测试和 `docs/ACCEPTANCE.md`。

## 构建与测试

```bash
npm ci
npm test
npx playwright install chromium
npm run test:ui
npm run build:ios
ANDROID_HOME=/path/to/sdk ANDROID_SDK_ROOT=/path/to/sdk npm run build
cd android && ./gradlew test lintRelease
```

- Android 使用现有包名和签名以支持覆盖升级，新版本递增 `versionCode` 和 `versionName`；每次测试构建也必须同时递增，不能复用旧版本号。仅在用户明确卸载全部旧测试版并重新安装时，才允许全新版本从 `versionCode 1` 重新开始。
- 签名材料放在仓库外，默认目录为 `~/.guandan-scoreboard/signing`。不得提交、打印或传输密码和私钥。
- 修改任何 iOS 部署资源后递增 `ios/sw.js` 的 `CACHE_NAME`，并验证在线更新、断网刷新和本地状态恢复。
- 布局至少覆盖 `390×844、844×390、430×932、932×430、375×667、667×375、320×568、568×320`，同时检查 A 级完整按钮组。
- 不使用系统 `alert`、toast 或浏览器确认框；切庄风险确认使用应用内模态框。
- 所有操作只使用视觉反馈，不添加震动、声音或相关原生权限。
- 持续动画优先使用 `transform` 和 `opacity`；不得对整队卡片做 `filter` 过渡，也不得逐帧修改渐变角度或大面积遮罩。
- iOS 状态栏使用不透明黑色，视口使用 `viewport-fit=contain`，由系统先提供完整可见区域；PWA 内部不得重复应用安全区内边距或按机型写死偏移。
- Android 当前使用 `viewport-fit=cover` 和深色 WebView 背景。已知部分机型会失去摄像头、刘海或状态栏避让，发布文档必须保留此缺陷说明，后续通过原生安全区方案修复。
- iOS 不支持的能力直接省略并写入交付说明，不增加原生绕过方案。

## 文档与交付

- 用户安装步骤维护在 `README.md`，真机验收步骤维护在 `docs/ACCEPTANCE.md`。
- Release 交付 `Guandan-Scoreboard-Android-v<versionName>.apk` 和 `Guandan-Scoreboard-iOS-PWA.zip`。
- 最终检查 Git 状态、APK V2 签名、zipalign、PWA ZIP 完整性和交付文件 SHA-256。
