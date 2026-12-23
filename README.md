# FilmTools 3.0 · 胶片摄影工具箱

[中文](#中文) · [English](#english) · [计算方法与原始资料](docs/reciprocity.md)

## 中文

FilmTools 是离线 Android 摄影工具。界面和计算由本地 WebView 运行，Android 前台服务负责计时和通知。

### 设计原则

1. **计算要准确。** 保留计算精度，计时和记录沿用显示取整前的结果。明确标注估算值和数据适用范围。
2. **显示要直观。** 优先使用摄影师熟悉的单位和读数。长曝光以分、秒显示，需要核对时可展开「计算明细」。
3. **操作要简单。** 常用操作直接可达，已有参数尽量复用，减少现场重复输入。
4. **功能按需展开。** 让用户一眼看到当前任务所需的操作和结果。包围曝光、曲线对比等功能在需要时再展开。

**设计底线：可以隐藏低频功能，但不能隐藏影响拍摄结果的参数。** 例如，皮腔设置可以折叠，但启用后应在折叠状态下显示补偿档数，让用户在拍摄前就能核对。

### 功能概览

| 入口 | 能做什么 |
| --- | --- |
| 曝光补偿 | 可手动输入曝光时间，或用手机后置相机测光、锁定读数、调整 ISO、快门和光圈。内置 58 个胶片预设，支持搜索、收藏、自定义 P 值和曲线对比。 |
| 工具 | 等效曝光、景深与超焦距、闪光灯指数、大画幅皮腔与移轴、近远点求焦。光圈拨盘可切换常用值、半档、三分之一档，也可直接输入数值。 |
| 胶卷 | 选填总张数后，按已记录的照片估算剩余张数。可沿用上一张的拍摄参数，时间重新生成，地点和备注留空。支持导出所有照片的 CSV。 |
| 暗房 | 自定义冲洗阶段、时长、搅动间隔和配方。切换配方或语言时保留本机草稿，温度只作记录。暗红界面仍会发光，请遵守感光材料的避光要求。 |
| 设置 | 曝光预备时间、液面／OLED／暗红显示、提示音、振动、最后 10 秒和持续提醒。支持 JSON 备份和恢复。 |

### 第一次使用

1. 在「曝光补偿」页手动输入测得的曝光时间，或点「相机测光」使用手机后置相机。已有数码相机的测光参数时，也可以在「工具 → 等效曝光」换算 ISO 和光圈，再点「带入曝光补偿页」。
2. 选胶片，再填尚未计入测光的 ND 和皮腔补偿。「清除补偿」会清空 ND、叠加滤镜和皮腔参数，保留胶片和测光时间。点胶片旁的等级可查看来源、适用范围和对比曲线。A 为厂商数据，B 为换算，C 为试拍参考，D 为待核验，U 为自定义。
3. 计算后可启动计时或记录到胶卷。展开「包围曝光」，选择 ±1/3、±1/2 或 ±1 EV，可分别计时或记录三张照片。计时中长按一秒停止，完成后点按结束。通知栏也提供停止操作。计时总长含预备时间，范围为 1 秒至 100 小时。强制停止应用或设备重启会中断计时。
4. 暗房时长可填整数秒或 `分:秒`，例如 `270` 与 `4:30` 等长。全角数字和冒号会自动转为半角，冒号后须填两位秒数（00 至 59）。空白或 0 跳过，搅动间隔按整数秒填写且应小于该阶段时长。最多 30 个有效阶段，保存配方后可重复使用。

### 相机测光（试用）

1. 打开「相机测光」后按需授权。取景时让被测区域对准画面中心。支持指定测光区域的后摄可以切换「中央重点」和「点测光」，其余机型显示「相机自动」。
2. 填写胶片实际使用的 ISO 和光圈，读出快门。也可以切换到计算光圈，输入快门（如 `1/125`）。请自行核对 ISO，胶片名称不会自动改变 ISO。
3. 等待读数稳定后点「锁定」，可重新构图、修改拍摄参数或展开「曝光校准」。按「带入曝光补偿页」填入测光时间，核对已有的 ND 和皮腔设置后再计算。关闭或切到后台会释放相机，回到取景时需重新测光。
4. 首次使用建议在均匀光线下对准同一块灰卡，与可信的测光表按相同 ISO 和光圈对比。若手机给出 1/125 秒而参考值约 1/60 秒，将校准调到 +1 EV。校准仅保存在本机，不随备份迁移。

手机自动曝光会受场景、暗光和设备处理影响。重要拍摄请先比对测光表或包围曝光。相机不可用、权限被拒绝或缺少关键曝光数据时，仍可手动输入。

### 数据与迁移

数据保存在应用本地。切换设备或卸载前，请先保存需要保留的暗房配方，再在「设置」导出 JSON，并保管好含备注和手填地点的文件。恢复前先校验文件并请求确认，确认后会替换当前记录、配方、自定义胶片、收藏及设置，并清除本机草稿。备份格式为 `FilmTools/3`，文件上限为 16 MiB，不包括暗房草稿和运行中的计时器。单条曲线 JSON 与整机备份不可混用。CSV 用于查看记录，不用于恢复。

## English

FilmTools is an offline Android toolkit for film photographers. In **Exposure**, enter a time manually or choose **Camera meter** to estimate exposure from the rear camera. Check film ISO, choose an aperture or shutter speed, lock the reading and transfer it. Center and spot modes require camera support. Compare with a reference meter before important shots, especially in low light. Positive calibration adds exposure and stays on this device.

Apply only filters and bellows extension that the reading does not already include. Tap the source badge to inspect the curve. Grades A–D indicate manufacturer data, derived results, field estimates and unverified legacy estimates. U means a custom preset.

Open **Calculation details** to see the exposure time to the nearest millisecond. Use **Bracket exposures** to time and log individual frames at ±1/3, ±1/2 or ±1 EV. Each frame gets its own reciprocity correction. Set an optional roll capacity to track remaining frames.

Tools include exposure conversion, depth of field, flash guide numbers and large-format calculations. Log frames by roll and export CSV. The darkroom timer runs saved stages with optional agitation reminders. Enter seconds or `mm:ss` and hold the stop button for one second to cancel. Save any recipe drafts before exporting a JSON backup (up to 16 MiB). Restoring a backup replaces local data and clears local drafts.

## 开发环境

使用 JDK 17、Android SDK 36 和仓库中的 Gradle Wrapper。最低 Android API 24，使用支持 ES 模块和原生 dialog 元素的 Android System WebView。

- `app/src/main/assets/app_data.json` 保存胶片模型和来源。`equipment.json` 负责器材选项，`translations.json` 保存计算文案。
- `assets/js/reciprocity.js`、`optics.js`、`schedule.js` 和 `records.js` 分别负责倒易律、光学、阶段计算和数据校验。
- `MainActivity.kt` 连接 WebView 与文件选择器。`TimerPlan.kt` 校验计时计划，`TimerService.kt` 推进计时并更新通知。

## 验证与发布

在项目根目录执行以下命令。网页测试使用 Node.js 24、Python 3 和 Playwright 的 Chromium。

```powershell
node --test tests/*.test.mjs
python -m pip install playwright
python -m playwright install chromium
python tests/webview_smoke.py
.\gradlew.bat assembleDebug lintDebug testDebugUnitTest assembleRelease
```

在测试模拟器运行 `.\gradlew.bat connectedDebugAndroidTest` 可验证计时期间重建 Activity、从通知停止计时、毫秒计时到期、暗房阶段后台切换和持续提醒。测试会授予测试安装的应用通知权限。

相机集成测试默认跳过。仅在使用虚拟后摄场景且测试包已获得相机和通知权限的模拟器上，向 AndroidJUnitRunner 传入 `-e virtualCamera true`，可验证预览尺寸、读数锁定、后台释放、恢复和带入。

本地 `assembleRelease` 生成未签名的 APK。GitHub Actions 在 `v*` 标签上运行测试，构建 Release APK，使用 Android SDK 的 apksigner 签名并验证，通过后再发布。普通分支手动运行只测试和构建。仓库 Actions secrets 需配置 `ANDROID_KEYSTORE_BASE64`（正式签名库的 Base64 内容）、`ANDROID_STORE_PASSWORD`、`ANDROID_KEY_ALIAS`、`ANDROID_KEY_PASSWORD`。请沿用原发行版本的签名身份。安装旧版 Debug 包的设备无法直接覆盖安装不同签名的正式包，卸载前请导出备份。旧版没有备份按钮时请先另存自定义胶片参数。
