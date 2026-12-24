# FilmTools 3.0 · 胶片摄影工具箱

[中文](#中文) · [English](#english) · [计算方法与原始资料](docs/reciprocity.md) · [开发路线与验收标准](docs/roadmap.md) · [界面设计规范](docs/design.md)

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

1. 在「曝光补偿」页选胶片，填入尚未计入测光的 ND 和皮腔补偿。「清除补偿」会清空 ND、叠加滤镜和皮腔参数，保留胶片和测光时间。点胶片旁的等级可查看来源、适用范围和对比曲线。A 为厂商数据，B 为换算，C 为试拍参考，D 为待核验，U 为自定义。
2. 手动输入测得的曝光时间，或点「相机测光」使用手机后置相机。已有数码相机的测光参数时，也可以在「工具 → 等效曝光」换算 ISO 和光圈，再点「带入曝光补偿页」。
3. 计算后可启动计时或记录到胶卷。展开「包围曝光」，选择 ±1/3、±1/2 或 ±1 EV，可分别计时或记录三张照片。计时中长按一秒停止，完成后点按结束。通知栏也提供停止操作。计时总长含预备时间，范围为 1 秒至 100 小时。强制停止应用或设备重启会中断计时。
4. 暗房时长可填整数秒或 `分:秒`，例如 `270` 与 `4:30` 等长。全角数字和冒号会自动转为半角，冒号后须填两位秒数（00 至 59）。空白或 0 跳过，搅动间隔按整数秒填写且应小于该阶段时长。最多 30 个有效阶段，保存配方后可重复使用。

### 装卷与换卷

「胶卷 → 新建胶卷」默认手填。选择胶片预设后，可以把 HP5 Plus 的实际拍摄 ISO 改成 800，曝光补偿仍使用 HP5 Plus 曲线。曝光页顶部显示卷号、胶片、整卷 ISO 和下一张编号。点这一行可以切换已关联的胶卷。手动选用其他胶片会暂停联动，重新选择胶卷即可恢复。原有手填胶卷无需修改。

### 相机测光（试用）

1. 打开「相机测光」后按需授权。取景时让被测区域对准画面中心。支持指定测光区域的后摄可以切换「中央重点」和「点测光」，其余机型显示「相机自动」。
2. 核对胶片 ISO。已关联胶卷时，每次打开都从整卷 ISO 开始。临时修改只用于本次测光，保存照片会记录本次 ISO。未关联时，同一胶片可沿用上次未关联胶卷时带入的相机测光 ISO，缺省时采用预设建议值。ISO 留空时请手填。换卷或换片后原测光时间保留，标为「上次读数」，请重新测光。
3. 在「算快门」下调光圈，在「算光圈」下调快门。点 − / + 逐档调整，或直接输入光圈数值、快门秒数或分数（如 `1/125`）。有读数时切换模式会选用邻近的常用档。点「锁定」后仍可调参数。关闭或切到后台会释放相机，回到取景时需重新测光。
4. 大字显示基础读数，底部预览已有 ND、皮腔和倒易律补偿的效果。点「带入并计算」查看完整结果。若参数无效或超出胶片数据范围，可点「仅带入测光时间」，回到曝光页检查设置。
5. 在普通测光下选择「算快门」，对准均匀照明的灰卡并锁定。展开「曝光校准」，输入独立测光表在相同 ISO 和光圈下的快门，如 `1/60`。查看应用前后的时间和建议 EV，确认后点「应用建议」。也可手动调整或归零。校准仅保存在本机，不随备份迁移。

手机自动曝光会受场景、暗光和设备处理影响。重要拍摄请先比对测光表或包围曝光。相机不可用、权限被拒绝或缺少关键曝光数据时，仍可手动输入。

#### 进阶测光

默认使用「普通」。展开「进阶测光」可选以下一种模式。收起面板会保留当前模式，摘要仍显示分区或平均值。切回「普通」可取消进阶计算。

- **分区测光**。用点测光对准要保留细节的区域，锁定后选择目标分区。比如想把树荫下的深色树皮放在 III 区，就选「III · 暗部有纹理」，比该处的 V 区读数少两档。解锁后回到 V 区。若手机只支持相机自动，请让目标尽量占满画面。
- **多点平均**。依次对准不同位置，等待读数稳定后点「＋ 采样」。可取 2 至 8 点。上方 EV₁₀₀ 显示当前取景读数，大字按已采样的平均值计算。点单个数值移除该点，点「清空」重新开始。带感叹号的是暗光采样。已有锁定读数时，首次采样会采用它并解锁。

分区放置和多点平均不会叠加。带入后，曝光结果和记卷备注会显示分区或多点摘要。关闭相机或切到后台会清除临时采样，下次从普通模式开始。

### 选择快门与记卷

补偿后的读数短于 1 秒时，如果读数落在两个常用快门之间，结果页会给出更接近的一档。相机测光在「算快门」模式下也会显示这条提示。例如算出 1/64 秒，拨到 1/60 秒会多曝光约 0.09 EV。请以相机实际支持的档位为准。

点「记录到胶卷」后，默认保留原始计算值。若拍摄时用了建议档位，点「用 1/60 秒」即可更新实际曝光和总补偿，保存前可点「恢复原值」。也可以直接输入其他秒数或分数。点进时间框可查看完整数值。记录里的调整只影响这一张照片。

### 开发路线

辅助校准和胶卷联动已实现。下一步按[真机记录表](docs/meter-validation.md)比对独立测光表，并完善胶卷状态、底片编号和快速记录。详见[分阶段计划与验收标准](docs/roadmap.md)。

#### 测光开发路线

| 功能 | 进度 | 使用说明或计划 |
| --- | --- | --- |
| 中央重点测光、点测光 | 首版已实现 | 需后摄支持指定自动曝光区域，否则使用「相机自动」。测光精度仍需真机验证。 |
| ISO、光圈、快门联动 | 首版已实现 | 设置 ISO，固定光圈求快门，或固定快门求光圈。 |
| 测光锁定、EV 偏差校准 | 已实现 | 支持手动调节和参考快门辅助校准，校准值保存在本机。 |
| 胶卷联动 | 已实现 | 按当前卷的拍摄 ISO 测光，曝光补偿使用关联的胶片曲线。 |
| 一键带入曝光补偿 | 首版已实现 | 带入基础读数并计算 ND、皮腔和倒易律补偿。 |
| 分区测光（Zone System） | 已实现 | 锁定后选择 0 至 X 区，显示相对 V 区的曝光变化。 |
| 多点测光平均 | 已实现 | 对 2 至 8 个 EV 读数取平均，显示明暗跨度，支持逐点移除。 |
| 实时直方图 | 暂缓 | 保留简洁的取景界面。 |

### 数据与迁移

数据保存在应用本地。切换设备或卸载前，请先保存需要保留的暗房配方，再在「设置」导出 JSON，并保管好含备注和手填地点的文件。恢复前先校验文件并请求确认，确认后会替换当前记录、配方、自定义胶片、收藏及设置，并清除本机草稿。备份格式为 `FilmTools/3`，文件上限为 16 MiB，不包括暗房草稿和运行中的计时器。单条曲线 JSON 与整机备份不可混用。CSV 用于查看记录，不用于恢复。

## English

FilmTools is an offline Android toolkit for film photographers. In **Exposure**, choose a film and enter a time manually or open **Camera meter**. Check the suggested ISO or enter your own. Lock the reading and use − / + to step through apertures or shutter speeds. Check the correction preview, then tap **Use and calculate**. Center and spot modes require camera support. Compare with a reference meter before important shots, especially in low light. Positive calibration adds exposure and stays on this device.

Apply only filters and bellows extension that the reading does not already include. Tap the source badge to inspect the curve. Grades A–D indicate manufacturer data, derived results, field estimates and unverified legacy estimates. U means a custom preset.

Under **Advanced**, choose **Zones** to place a locked reading relative to Zone V. Choose **Average** to sample 2–8 areas. The live EV remains visible while the exposure uses the mean of the captured EVs. Tap a sample to remove it. Collapse the panel to retain the mode or select **Single** to return to a single reading. Closing the camera or leaving the app clears the samples.

For short exposures, **Nearest shutter** shows a common dial setting and its EV difference from the corrected time. A positive value means more exposure. **Log frame** keeps the calculated time until you choose the suggested setting or enter the shutter speed you used. Tap **Restore original** to undo the suggestion before saving.

Choose a film preset and shooting ISO when creating a roll to link it to Exposure. Tap the roll summary to switch rolls. A temporary meter ISO applies to that reading only. To calibrate, lock a single reading in **Find shutter**, enter a reference time at the same ISO and aperture under **Calibration**, and review the change before applying it.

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

相机集成测试默认跳过。仅在使用虚拟后摄场景且测试包已获得相机和通知权限的模拟器上，向 AndroidJUnitRunner 传入 `-e virtualCamera true`，可验证预览尺寸、读数锁定、横竖屏切换、后台释放、恢复和带入。旋转屏幕应保留当前测光设置、锁定读数和多点采样，切入后台再返回时需重新测光。

本地 `assembleRelease` 生成未签名的 APK。GitHub Actions 在 `v*` 标签上运行测试，构建 Release APK，使用 Android SDK 的 apksigner 签名并验证，通过后再发布。普通分支手动运行只测试和构建。仓库 Actions secrets 需配置 `ANDROID_KEYSTORE_BASE64`（正式签名库的 Base64 内容）、`ANDROID_STORE_PASSWORD`、`ANDROID_KEY_ALIAS`、`ANDROID_KEY_PASSWORD`。请沿用原发行版本的签名身份。安装旧版 Debug 包的设备无法直接覆盖安装不同签名的正式包，卸载前请导出备份。旧版没有备份按钮时请先另存自定义胶片参数。
