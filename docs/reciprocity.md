# 长曝光计算依据

本工具用于估算单次长曝光。输入未计入所选 ND 和皮腔光损的测光时间，单位为秒。如果相机已经透过 ND 测光，或已自动计入皮腔伸长，请将相应选项留空，以免重复补偿。

## 手机相机测光

手机测光只提供计算的起点。应用用后置相机同一帧的曝光时间 `t`（秒）、光圈 `N`、感光度 `S` 和额外增益 `G` 估算 `EV100 = log₂(N² × 100 / (t × S × G)) + D`。其中 `G` 为相机报告的增益百分数除以 100，缺省为 1。`D` 是手机镜头内置滤镜的减光档数，缺省为 0。光圈缺失时只允许使用相机声明的唯一固定光圈。缺少关键数据时不生成读数。

用户校准量记为 `C`，正值增加曝光。目标胶片的曝光时间为 `t₂ = N₂² × 100 / (ISO₂ × 2^(EV100 − C))`。固定快门时反求 `N₂`。界面显示原始 EV100，校准量单列。锁定只冻结读数，取景仍然实时更新。

**辅助校准**。在普通测光、固定光圈时锁定 EV100。按上式令 `C = 0` 得到未校准时间 `t₀`。使用同 ISO、同光圈、未加滤镜和皮腔补偿的参考快门 `tᵣ`，建议值为 `log₂(tᵣ / t₀)`。超出 ±3 EV 时提示复核，范围内按滑块步长取到 0.1 EV。预览从当前校准后的时间变为 `t₀ × 2^建议值`，确认后替换旧校准量。比如从 1/125 秒比对 1/60 秒，建议 +1.1 EV，应用后约 1/58 秒。重复输入同一参考值不会叠加。

**装卷参数**。关联胶卷后以整卷 ISO 初始化测光，临时修改仅随本次读数带入拍摄记录。胶片曲线由预设标识确定，改变拍摄 ISO 不替换曲线。手动选择其他胶片时暂停联动。换卷保留旧读数的来源和实际 ISO。

**分区放置**。采用[以 V 区为基准的分区曝光方法](https://www.normankoren.com/zonesystem.html)。对锁定读数选择目标区 `Z`（0 至 10），曝光变化量为 `Z − 5` 档。在上式中把指数改为 `EV100 − C − (Z − 5)`。固定光圈时，III 区时间为 V 区的 1/4，VII 区为 4 倍。分区只调整本次曝光，不修改设备校准，也不预测显影和相纸的最终影调。

**多点平均**。对 2 至 8 个未取整的原始 EV100 等权求算术平均，以该平均值代入上式，跨度为最大值减最小值。比如 EV 8 和 EV 12 的平均为 EV 10，跨度为 4 EV。在 ISO 100、f/8、零校准时得到 1/16 秒。重新构图只更新实时读数，点「采样」才会把新值纳入平均。两种进阶模式均先确定基础曝光，再依次计算 ND、皮腔和倒易律补偿。

胶片数据里的可选字段 `meterIso` 是测光起始值，允许按拍摄计划修改。例如 [ILFORD 的 HP5 Plus 和 FP4 Plus](https://www.ilfordphoto.com/back-to-school/) 分别预填 400 和 125。合并多个感光度的条目和自定义胶片首次使用时留空。上次带入的相机读数包含胶片 ID，只有 ID 相同才沿用该 ISO，通用的「自定义 P 值」每次手填。等效曝光工具的目标 ISO 独立保存。

光圈调档遵循设置里的光圈拨盘选项，快门调档范围为 1/8000 至 60 秒。切换求解方向时，按 EV 距离选取最接近的档位，超出拨盘范围时保留计算值。预览和曝光页使用同一套补偿算法。带入的时间取自未按显示精度舍入的基础读数，已包含校准，ND、皮腔和倒易律各应用一次。

常用快门提示以补偿后的时间 `T` 为基准，范围为 `1/8000 ≤ T < 1` 秒。取使 `|log₂(t / T)|` 最小的常用档位 `t`，偏差为 `log₂(t / T)` EV，正值表示多曝光。恰好落在常用档位时不重复提示。选择建议档位只更新照片记录，记录中的总补偿为 `log₂(实际曝光时间 / 原测光时间)` EV，包括滤镜、皮腔、倒易律和实际拨档造成的时间差。

中央重点和点测光分别请求画面短边约 56% 和 10% 的居中方形自动曝光区域。手机决定实际权重，不能保证与独立点测光表覆盖相同角度。没有区域控制能力时使用相机自动曝光。程序等待连续三帧读数接近后再显示，低于 EV100 3 或相机提示需要闪光时提醒复核。手机曝光时间受预览帧率等条件限制，极暗环境尤其需要交叉验证。

Android 接口参考 [CaptureResult](https://developer.android.com/reference/android/hardware/camera2/CaptureResult#CONTROL_POST_RAW_SENSITIVITY_BOOST) 和 [自动曝光区域](https://developer.android.com/reference/android/hardware/camera2/CaptureRequest#CONTROL_AE_REGIONS)。

## 算法

1. 把分钟和秒合并为测光秒数，乘以 ND 实际倍率和皮腔倍率 `(皮腔长度 / 焦距)²`，得到 `Tm`。界面中的 ND1000 按 10 档即 1024 倍计算。
2. 仅使用选中胶片的一个模型。幂函数使用以秒为单位的 `Tm ** p`，1 秒以内保持原值。表格优先采用厂家直接给出的校正时间。光圈表的档数用 `Tm × 2^档数` 估算保持光圈不变的时间。延长时间本身可能进一步改变倒易律表现，拍摄时优先按说明书调整光圈。
3. 表格节点间在两轴取对数后线性插值。两端分别为 `(t1,c1)` 和 `(t2,c2)` 时，`Tc = c1 × (c2/c1)^(log(Tm/t1)/log(t2/t1))`。这是一种近似，不能替代厂商曲线。阶梯规则单独处理。超过表格上限或厂商明确标出的可用范围，返回范围提示。
4. 主读数在 10 秒及以上取整秒，1 至 10 秒之间保留到十分之一秒，短于 1 秒时优先用快门分数。计算明细可查看更精确的时间。计时器从原始结果换算到毫秒，记录也使用显示取整前的结果。短于 1 秒建议由快门控制，超过 100 小时不启动手机计时器。
5. 包围曝光在校正前调整光量。每张照片先计算 `Tm × 2^EV`，再独立应用所选胶片模型。超出模型范围的档位不给出时间。例如 ACROS II 的 Tm 为 120 秒时，−1 EV 对应 60 秒，无需补偿，基准曝光和 +1 EV 则各需半档补偿。

比较适用范围、阶梯和表格节点时，程序仅在相对误差不超过 `8 × Number.EPSILON` 时将输入视作对应的边界值。例如测光 91.875 秒、焦距 210 mm、皮腔 240 mm 时，按 120 秒处理。显示取整不会改变模型分段。

`app_data.json` 中的 `points` 记录测光秒数及校正秒数，`stops` 记录测光秒数、补偿档数与可选色补偿滤镜，`step` 的上下界均包含在补偿区间内。内置表格首点之前默认采用原时间，最低适用时间由 `minSeconds` 控制。`estimate` 表示整条曲线是估算，`estimateAfter` 表示超过该秒数后使用经验数据。`estimateSource` 标明这些数据的出处。

## 如何看等级

等级取决于本次输入。选片时显示的数据来源适用于该型号，最终结果按加入 ND 和皮腔补偿后的 `Tm` 再判定。比如 Portra 400 测光 1 秒时使用 A 级数据，加一档 ND 后 `Tm` 变成 2 秒，结果改用 C 级数据。

| 标记 | 依据 | 解读 |
| --- | --- | --- |
| A | 厂家数据 | 使用说明书的时间、无补偿范围或适用公式。 |
| B | 厂家数据换算 | 由光圈补偿换算时间、在表内插值或取范围中点。 |
| C | 试拍参考 | 来自经验公式、公开测试或社区表。 |
| D | 待核验 | 沿用旧项目或工作簿，缺少可确认的原始数据。 |
| U | 用户自定义 | 输入或导入的指数和实测点。 |

**自定义曲线**每行输入一对秒数，如 `10,18`。至少两个点，第一列严格递增，第二列不减且不小于第一列。曲线只覆盖首末点之间，超出后给出提示。单条曲线支持 JSON 导入、编辑和导出，例如 `{"name":"试拍 01","points":[[1,1],[10,18],[30,75]]}`。曲线图以双对数坐标绘制，横轴为补偿前秒数，纵轴为补偿后秒数，虚线代表无补偿。自定义 P 值使用幂函数，随整机数据备份保存。

## 有厂商数据的预设

| 胶片与资料 | 应用中的处理 |
| --- | --- |
| [ILFORD / HARMAN 倒易律补偿表](https://www.ilfordphoto.com/wp/wp-content/uploads/2024/05/Reciprocity-Failure-Compensation-v2.pdf#page=1) | 严格按各型号 P 值计算。HP5 Plus 测光 10 秒约 20.42 秒。Kentmere 100 与 400 分别采用 1.26 和 1.30。旧 K100、K400 选择自动迁移。 |
| [ACROS](https://asset.fujifilm.com/www/us/files/2020-04/299395cd078366c7a2956af612ca9fdb/NeopanAcros100.pdf#page=1)、[ACROS II](https://asset.fujifilm.com/www/us/files/2020-08/ed6acf9a3aeefed477d0f169df7c8457/films_neopan100acros2_120_01.pdf#page=1) | 小于 120 秒不补偿，120 到 1000 秒加半档。 |
| [Velvia 50](https://asset.fujifilm.com/www/ec/files/2021-03/504bb3a73b6844059395515b32c49aa4/films_velvia-50_datasheet_01.pdf#page=2)、[Velvia 100](https://asset.fujifilm.com/master/emea/files/2020-10/2f3c7f90a0b0c6e605e84f98b7d489c2/films_velvia-100_datasheet_01.pdf#page=2)、[Velvia 100F](https://asset.fujifilm.com/www/jp/files/2024-04/c12ef31bad37e151f65612cac7f3d043/datasheet_velvia100f_01.pdf#page=2) | 分开使用三张表，分别止于 32、480、240 秒。旧的 100/100F 合并选项映射到 100F。50 的 64 秒档标为不推荐。 |
| [Provia 100F](https://asset.fujifilm.com/master/emea/files/2020-10/2c27854d5609945fbe7e48afc61f815d/films_provia-100f_datasheet_01.pdf#page=3)、[PRO 160 NS](https://asset.fujifilm.com/www/jp/files/2024-04/6b75b1c1cb4253623fb2cd7a56ff7443/datasheet_pro160ns_01.pdf#page=2) | 按厂商表格分别至 240 和 4 秒。富士彩色胶片的色补偿滤镜标注来自表格，表中包含的倍率不应再重复乘入，插值时显示邻近滤镜供参考。 |
| [Fomapan 100](https://www.fotoimpex.com/shop/images/products/media/3375_1_Fomapan%20100%20Datenblatt%20%28Englisch%29.pdf#page=1)、[200](https://fomaobchod.cz/inshop/files/11361/F_pan_200.pdf?timestamp=20241025082432#page=1)、[400](https://www.fomafoto.no/div/teknisk/film/F_pan_400_en.pdf#page=1) | 根据各自说明书 Schwarzschild effect 一栏的时间倍率计算，至 100 秒。例如 10 秒分别为 80、90、60 秒。 |
| [Kodak Tri-X 400](https://www.kodakprofessional.com/sites/default/files/wysiwyg/pro/resources/f4017_TriX.pdf#page=2)、[PLUS-X 125](https://125px.com/docs/film/kodak/f4018-125PX-2002.pdf#page=2) | 采用校正时间列。测光 1、10、100 秒时，校正为 2、50、1200 秒。显影时间也需要相应调整。 |
| [T-MAX 100](https://kodakprofessional.com/sites/default/files/wysiwyg/pro/resources/f4016_TMax_100.pdf#page=2)、[T-MAX 400](https://kodakprofessional.com/sites/default/files/wysiwyg/pro/resources/f4043_TMax_400.pdf#page=2) | 直接给出秒数的节点优先使用秒数。仅建议调整光圈的节点分别为 1 秒和 10 秒，标记为估算。 |
| [ADOX CHS 100 I](https://www.adox.de/discontinued-chs-100-type-i/)、[CHS 100 II](https://www.adox.de/Technical_Informations/TA_CHS100II_EN.pdf#page=1) | 第一代按厂家提供的近似时间倍数，第二代按新版表格。购买时需核对版本。 |
| [BERGGER Pancro 400](https://bergger.com/en/index.php?controller=attachment&id_attachment=4#page=2)、[Rollei RPX 25](https://www.rolleianalog.com/wp-content/uploads/2021/04/RPX25_Datenblatt_EN_R210401.pdf#page=3) | 前者按补偿档数到 60 秒，后者采用厂家给出的有效时间到 50 秒。 |
| [Provia 400F](https://125px.com/docs/film/fuji/PROVIA400FAF3-066E_1.pdf#page=3)、[400X](https://jonwitt.com/docs/Fuji_provia_400x_datasheet.pdf#page=2) | 两个版本的表格上限分别为 240 和 480 秒，色补偿分别使用 G 和 R 系列滤镜。 |
| [64T Type II](https://filmcolors.org/wp-content/uploads/2025/12/Fujichrome-64T-Type-II-Professional-RTP-II_AF3-024E.pdf#page=2)、[FP-100C](https://125px.com/docs/film/fuji/ProfessionalFilmDataGuide.pdf#page=35) | 64T 表格止于 256 秒。FP-100C 只使用至 1 秒的表格，0.1 和 1 秒处分别提示 5Y 和 20Y。 |
| [ASTIA 100F](https://www.fujifilm.com.hk/products/professional_films/pdf/astia_100f_datasheet.pdf#page=2)、[Superia X-TRA 400](https://asset.fujifilm.com/www/uk/files/2019-09/af234c58ab3d3b67b41cde22b1155309/films_superia-xtra400_datasheet_01.pdf#page=2) | 测光上限分别为 480 和 64 秒。旧 ASTIA 100 和旧 Superia 合并项保持独立，选片时注意后缀。 |
| [Kodak T400 CN，E-31](https://125px.com/docs/techpubs/kodak/e31-2002_07.pdf#page=3) | 在 1/10000 秒至 120 秒之间使用原时间，超过范围不推算。 |
| [Rollei Infrared](https://www.rolleianalog.com/wp-content/uploads/2021/02/INFRARED_Datenblatt_EN_R012101.pdf#page=3) | 在 1、2 秒处保留厂家建议的 1–2 秒和 3–4 秒范围，以中点启动计时。4、8、15、30 秒处直接使用 8、24、60、180 秒。 |

## 需包围曝光的估算

- [上海 GP3 100 实测，Vaughan Bromfield](https://vaughanbromfield.com.au/2022/04/17/shanghai-gp3-100-reciprocity-failure-correction-tests/amp/) 覆盖 0.5 到 30 秒，30 秒对应 167 秒。按个人试拍参考标记。

- [CineStill 说明](https://help.cinestillfilm.com/hc/en-us/articles/4407453578893-What-are-the-reciprocity-failure-details-for-CineStill-films)没有提供逐款曲线。50D 和 800T 采用厂商建议的通用试拍起点 `p=1.3`。
- [Portra 400](https://www.kodakprofessional.com/sites/default/files/2025-07/e4050.pdf#page=2) 和 [Portra 800](https://www.kodakprofessional.com/sites/default/files/2025-07/e4040.pdf#page=2) 的说明书明确到 1 秒。更长的时间采用 [F8t 社区表](https://f8t.app/reciprocity.html)，各自止于测光 120 和 60 秒。1 秒处优先使用 Kodak 无补偿的说明，再向下一节点插值。社区表与[不同拍摄环境下的实拍结果](https://emulsive.org/articles/long-exposure-film-tests-part-three-kodak-professional-ektar-100-portra-160-portra-400-portra-800-and-fujifilm-pro-400h-by-toni-skokovic)有差异，请按场景试拍，尤其注意彩色胶片的色偏。
- [Portra 160](https://kodakprofessional.com/sites/default/files/wysiwyg/pro/resources/e4051_Portra_160.pdf#page=2)、[Ektar 100](https://www.kodakprofessional.com/sites/default/files/wysiwyg/pro/resources/e4046_ektar_100.pdf#page=2)、[P3200](https://kodakprofessional.com/sites/default/files/wysiwyg/pro/resources/f4001_tmax_3200_0.pdf#page=3) 在 1 秒以内，[Ektachrome E100](https://business.kodakmoments.com/sites/default/files/files/products/e4000_ektachrome_100.pdf#page=1) 在 10 秒以内按厂家范围处理。更长时间沿用仓库工作簿的经验点。E100 采用工作簿的 Ektachrome 100 行，不能确认具体乳剂版本。
- [VISION3 50D](https://www.kodak.com/content/products-brochures/motion-picture/KODAK-VISION3-50D-5203-7203-technical-information.pdf#page=2)、[250D](https://www.kodak.com/content/products-brochures/motion-picture/KODAK-VISION3-250D-5207-7207-technical-information.pdf#page=2)、[500T](https://www.kodak.com/content/products-brochures/motion-picture/KODAK-VISION3-500T-5219-7219-brochure.pdf#page=3) 只确认 1/1000 秒至 1 秒。[EKTACHROME 100D 5294](https://www.kodak.com/content/products-brochures/motion-picture/KODAK-EKTACHROME-100D-5294-7294-technical-information.pdf#page=2) 的说明覆盖 1/10000 秒至 1 秒。更长时间仅保留项目原有估算。VISION3 原式 `t × 2^(k × log10(t))` 等价于 `t^(1 + k × log10(2))`，三个型号 k 依次为 1/3、1/2、1。该假设没有得到厂商验证。
- 其余标有“项目经验数据”的历史预设尚未获得可确认的厂商长曝光曲线。保留原始数据点，在首个补偿点之前按原时间估算，移除工作簿中形如 99:59:59 的截断值。用户保存的自定义 p 值由用户自行标定。

## 其他换算

- 等效曝光时间为 `t₂ = t₁ × ISO₁ / ISO₂ × (N₂ / N₁)²`。在工具页输入数码相机的测光值，将换算结果带入「曝光补偿」页。多片滤镜相乘，EV 档数取 `2^EV`，光密度取 `10^OD`，倍率直接使用输入值。
- 大画幅页采用对称薄透镜近似。皮腔长度为 b，焦距为 f，则放大倍率为 `b/f − 1`，有效光圈为 `N × b/f`。按片窗对角线换算 35 mm 等效焦距。成像圈直径为 C，片窗宽高为 w、h，单轴上升余量为 `(√(C² − w²) − h) / 2`，横移则交换宽高。两项极限不能同时用满。
- [蔡司景深技术资料](https://lenspire.zeiss.com/photo/app/uploads/2022/02/technical-article-depth-of-field-and-bokeh.pdf#page=15) 讨论了按近远点确定焦距平面的方法。应用采用调和平均 `2/(1/近点+1/远点)` 求对焦距离，再用景深公式反算光圈。远点留空视为无穷远。未模拟镜头俯仰、像差、衍射及非对称瞳孔。

## 回归验证

Node 测试覆盖各预设的所有节点、区间中点、超限行为及独立的说明书样例。验证通过说明实现符合录入的规则，不能证明每种乳剂在实际拍摄环境中的表现。维护时请同步更新数据、来源链接和独立的样例断言。
