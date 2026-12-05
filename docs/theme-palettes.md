# GFork 配色方案对照表（主题扩展）

目标：在现有「水鸭青 Teal」之外，新增 **粉（桜）／橙（柿）／灰（墨）／绿（苔）** 四套可切换主题，
全部沿用 MD3 token 体系（`--md-sys-color-*`），亮/暗双模式，日式美学立意。

- 第一轮：Claude 按 Material Color Utilities 的色调映射生成四套色板（种子色 + 主要角色）。
- 第二轮：DSH 整理本表 → 交回 Claude 复核，补全 35 个角色的亮/暗完整 CSS 变量块。
- 实现：`src/lib/colors.ts → SCHEMES`；切换入口在顶栏主题菜单（色卡）。

## 一、立意

| 方案      | 日文名 | 汉字 | 概念                                           |
| --------- | ------ | ---- | ---------------------------------------------- |
| 粉 Pink   | 桜     | 樱   | 薄紅花瓣、桜鼠树皮、桜餅盐渍叶；暗色是「夜桜」 |
| 橙 Orange | 柿     | 柿   | 柿色果实、柿渋单宁染、秋空；暗色像煤竹的暖褐黑 |
| 灰 Gray   | 墨     | 墨   | 水墨画：藍墨、茶墨、落款朱印；表面是霞的冷灰   |
| 绿 Green  | 苔     | 苔   | 京都西芳寺苔庭：苔、利休鼠、落在苔上的紅葉     |

## 二、主要角色对照（亮色 / 暗色）

### 粉 · 桜 Sakura

| 角色                | Light     | Dark      |
| ------------------- | --------- | --------- |
| primary             | `#984259` | `#FFB1C2` |
| on-primary          | `#FFFFFF` | `#5D132C` |
| primary-container   | `#FFD9DF` | `#7A2A42` |
| on-primary-cont.    | `#7A2A42` | `#FFD9DF` |
| secondary           | `#715856` | `#DFBFBC` |
| secondary-container | `#FCDBD8` | `#58413F` |
| tertiary            | `#50653D` | `#B6CE9E` |
| tertiary-container  | `#D2EBB8` | `#384C27` |
| surface             | `#FFF8F8` | `#191114` |
| surface-cont.-low   | `#FFF0F4` | `#22191D` |
| surface-cont.-high  | `#F4E4E9` | `#31272B` |
| on-surface          | `#22191D` | `#EFDEE3` |

### 橙 · 柿 Kaki

| 角色                | Light     | Dark      |
| ------------------- | --------- | --------- |
| primary             | `#A63B00` | `#FFB599` |
| on-primary          | `#FFFFFF` | `#5A1C00` |
| primary-container   | `#FFDBCE` | `#7F2B00` |
| on-primary-cont.    | `#7F2B00` | `#FFDBCE` |
| secondary           | `#7E5540` | `#F1BBA2` |
| secondary-container | `#FFDBCB` | `#633E2B` |
| tertiary            | `#3F627A` | `#A7CBE7` |
| tertiary-container  | `#C8E6FF` | `#264A62` |
| surface             | `#FFF8F5` | `#1B110A` |
| surface-cont.-low   | `#FFF1E9` | `#241912` |
| surface-cont.-high  | `#F9E4D7` | `#33281F` |
| on-surface          | `#241912` | `#F3DFD2` |

### 灰 · 墨 Sumi

| 角色                | Light     | Dark      |
| ------------------- | --------- | --------- |
| primary             | `#595E6C` | `#C2C6D6` |
| on-primary          | `#FFFFFF` | `#2B303C` |
| primary-container   | `#DEE2F2` | `#424753` |
| on-primary-cont.    | `#424753` | `#DEE2F2` |
| secondary           | `#675D4F` | `#D2C5B4` |
| secondary-container | `#EEE0CF` | `#4E4539` |
| tertiary            | `#A33D29` | `#FFB4A5` |
| tertiary-container  | `#FFDAD3` | `#832614` |
| surface             | `#FBF8FD` | `#121316` |
| surface-cont.-low   | `#F5F3F7` | `#1B1B1F` |
| surface-cont.-high  | `#E9E7EC` | `#292A2D` |
| on-surface          | `#1B1B1F` | `#E3E2E6` |

### 绿 · 苔 Koke

| 角色                | Light     | Dark      |
| ------------------- | --------- | --------- |
| primary             | `#4E6620` | `#B4D17E` |
| on-primary          | `#FFFFFF` | `#243600` |
| primary-container   | `#CFED97` | `#374E08` |
| on-primary-cont.    | `#374E08` | `#CFED97` |
| secondary           | `#5A614F` | `#C2C9B3` |
| secondary-container | `#DEE5CE` | `#424938` |
| tertiary            | `#98453C` | `#FFB4AB` |
| tertiary-container  | `#FFDAD6` | `#7A2E27` |
| surface             | `#F8FAF1` | `#11140F` |
| surface-cont.-low   | `#F3F5EB` | `#191D17` |
| surface-cont.-high  | `#E7E9E0` | `#282B25` |
| on-surface          | `#191D17` | `#E1E3DA` |

## 三、设计约束（Claude 第一轮）

| 方案 | Do                                                                     | Don't                                                                         |
| ---- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| 桜   | 粉色只用在唯一主按钮、激活 chip、链接、焦点环；大面积用 container 淡粉 | 不用粉色表达错误/危险；不要用 primary 填满 hero，夜樱模式只留边缘点缀         |
| 柿   | 一屏只出现一个「熟柿」：主按钮用 primary，其余用柿渋棕做 tonal 按钮    | 不要再让琥珀/黄色承担警告，会与主色撞色；秋空蓝只做信息高亮                   |
| 墨   | 用墨的浓淡做层级；朱印（vermilion）一屏最多一次，做「精选/计数」标记   | 朱印不用于危险操作（归 error）；链接不要只靠颜色，要加下划线                  |
| 苔   | 苔要像纹理：大面积用淡苔绿 wash，深苔绿只给链接/按钮/焦点环            | 绿色品牌下不要用绿色表达「成功」，成功要加图标和文字；红葉只做「新/更新」徽标 |

## 四、第二轮复核：受阻与 DSH 实测结论

Claude 网页端在第二轮请求时触发账号用量限制（提示 “You’ve hit your limit for Claude messages.
Resets at 12:20 AM”），无法在本次会话内继续给建议。以下结论由 DSH 用可测量的方式补齐，
待额度恢复后可把本表再交给 Claude 复核。

### 4.1 缺的角色怎么补

其余 23 个 MD3 角色没有让 Claude 重出，而是按「**保持 teal 的明度结构、移植本方案的色相/彩度**」
在 OKLCH 空间推导：明度沿用现有主题（因此对比度不退化），只用新方案的 surface 色相与彩度替换。
完整 35 个角色 × 5 套方案 × 亮/暗的取值见 [theme-tokens.md](theme-tokens.md)（由
`scripts/gen-theme-table.mjs` 生成）。

### 4.2 对比度实测（WCAG，文字 4.5 / UI 3.0）

| 方案      | primary/surface（亮） | on-primary/primary（亮） | outline/surface（亮） | primary/surface（暗） |
| --------- | --------------------- | ------------------------ | --------------------- | --------------------- |
| Teal      | 6.14                  | 6.42                     | 4.28                  | 10.98                 |
| 桜 Sakura | 6.15                  | 6.44                     | 4.31                  | 10.89                 |
| 柿 Kaki   | 6.16                  | 6.47                     | 4.32                  | 10.89                 |
| 墨 Sumi   | 6.15                  | 6.48                     | 4.29                  | 10.92                 |
| 苔 Koke   | 6.14                  | 6.47                     | 4.23                  | 10.93                 |

- 12–13px 中文正文/链接：四套品牌的 primary 在各自 surface 上都 ≥6.1:1，**可以**直接作为链接色；
  链接仍统一加下划线，不单靠颜色区分。
- `outline` 4.23–4.32 只用于描边/分隔线（UI 3:1 达标），不要拿来写小字。

### 4.3 墨 / 苔的 tertiary 与 error 红撞色

实测（OKLab ΔE，越小越像）：

| 方案 | tertiary（亮） | 与 error 的 ΔE | tertiary（暗） | 与 error 的 ΔE |
| ---- | -------------- | -------------- | -------------- | -------------- |
| 墨   | `#A33D29`      | 0.056          | `#FFB4A5`      | 0.008          |
| 苔   | `#98453C`      | 0.080          | `#FFB4AB`      | 0.000          |

两套方案的 tertiary 与标准 error 红几乎同色，尤其是暗色模式。**不改 Claude 的色值**，
改用使用规则来隔离：

1. 错误/危险一律走 `error` 角色，并且**必须带图标或文字说明**，不做纯色提示；
2. `tertiary` 只用于装饰性标记（推荐徽标、精选计数），一屏最多一处；
3. 警告条不再复用 `tertiary`，改用与主题解耦的固定 amber（`--gf-warning*`），
   已在本轮修改 `.announce--warning`；
4. 同一屏出现错误提示时，隐藏该屏的 tertiary 装饰徽标。

### 4.4 默认主题

继续用 **Teal** 作为默认：它是站点现有品牌色、已有完整 token 与回归验证；四套新主题是用户可选项，
不改站点首屏印象。`config.json → site.defaultColorScheme` 可随时切换默认，不用改代码。

### 4.5 仍待 Claude 复核

- 上述「tertiary 只做装饰、错误必须带图标」的规则是否足够；
- 墨/苔是否要换一个彻底离开红色相的 tertiary（如金茶/桔梗）；
- 中文小字号下的字重建议（当前 link 使用常规字重 + 下划线）。

---

_第一轮数据来源：Claude 网页端（Material Color Utilities 色调映射），2026-12-05。_
_第二轮因 Claude 账号用量限制未能执行；4.1–4.4 为 DSH 实测与推导。_
