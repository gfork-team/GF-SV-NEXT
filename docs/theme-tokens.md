# 主题 token 对照表（生成文件）

> 由 `scripts/gen-theme-table.mjs` 从 `src/lib/color-schemes.ts` 生成，**不要手改**。
> 带 † 的角色是 DSH 按 OKLCH 明度结构推导的；其余来自 Claude 的 MD3 调色锚点。
> 设计说明见 [theme-palettes.md](theme-palettes.md)。

## 亮色（light）

| 角色                                   | Teal      | 桜 Sakura | 柿 Kaki   | 墨 Sumi   | 苔 Koke   |
| -------------------------------------- | --------- | --------- | --------- | --------- | --------- |
| `primary` 主色                         | `#006A6A` | `#984259` | `#A63B00` | `#595E6C` | `#4E6620` |
| `onPrimary` 主色上的文字               | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` |
| `primaryContainer` 主色容器            | `#9CF1F1` | `#FFD9DF` | `#FFDBCE` | `#DEE2F2` | `#CFED97` |
| `onPrimaryContainer` 容器上的文字      | `#002020` | `#7A2A42` | `#7F2B00` | `#424753` | `#374E08` |
| `secondary` 次色                       | `#4A6363` | `#715856` | `#7E5540` | `#675D4F` | `#5A614F` |
| `onSecondary` 次色上的文字 †           | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` |
| `secondaryContainer` 次色容器          | `#CCE8E7` | `#FCDBD8` | `#FFDBCB` | `#EEE0CF` | `#DEE5CE` |
| `onSecondaryContainer` 次色容器文字 †  | `#051F1F` | `#281413` | `#27160D` | `#231808` | `#171D0C` |
| `tertiary` 第三色                      | `#4B607C` | `#50653D` | `#3F627A` | `#A33D29` | `#98453C` |
| `onTertiary` 第三色上的文字 †          | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` |
| `tertiaryContainer` 第三色容器         | `#D3E4FF` | `#D2EBB8` | `#C8E6FF` | `#FFDAD3` | `#FFDAD6` |
| `onTertiaryContainer` 第三色容器文字 † | `#041C35` | `#112002` | `#001E30` | `#310F08` | `#310F0B` |
| `error` 错误色 †                       | `#BA1A1A` | `#BA1A1A` | `#BA1A1A` | `#BA1A1A` | `#BA1A1A` |
| `onError` 错误色文字 †                 | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` |
| `errorContainer` 错误容器 †            | `#FFDAD6` | `#FFDAD6` | `#FFDAD6` | `#FFDAD6` | `#FFDAD6` |
| `onErrorContainer` 错误容器文字 †      | `#410002` | `#410002` | `#410002` | `#410002` | `#410002` |
| `surface` 表面                         | `#F5FBFA` | `#FFF8F8` | `#FFF8F5` | `#FBF8FD` | `#F8FAF1` |
| `onSurface` 表面文字                   | `#171D1D` | `#22191D` | `#241912` | `#1B1B1F` | `#191D17` |
| `surfaceVariant` 表面变体 †            | `#DAE5E4` | `#EBDFDF` | `#ECDFDA` | `#E5E0E9` | `#E1E5D4` |
| `onSurfaceVariant` 表面变体文字 †      | `#3F4948` | `#4F4444` | `#4F443F` | `#49444C` | `#46483A` |
| `surfaceDim` 表面暗 †                  | `#D5DBDA` | `#DFD8D8` | `#DFD8D5` | `#DBD8DD` | `#D9DBD2` |
| `surfaceBright` 表面亮 †               | `#F5FBFA` | `#FFF8F8` | `#FFF8F5` | `#FBF8FD` | `#F9FBF2` |
| `surfaceContainerLowest` 容器最低 †    | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` |
| `surfaceContainerLow` 容器低           | `#EFF5F4` | `#FFF0F4` | `#FFF1E9` | `#F5F3F7` | `#F3F5EB` |
| `surfaceContainer` 容器 †              | `#E9EFEF` | `#F3ECEC` | `#F3ECE9` | `#EFECF1` | `#EDEFE6` |
| `surfaceContainerHigh` 容器高          | `#E3EAE9` | `#F4E4E9` | `#F9E4D7` | `#E9E7EC` | `#E7E9E0` |
| `surfaceContainerHighest` 容器最高 †   | `#DEE4E3` | `#E8E1E1` | `#E8E1DE` | `#E4E1E6` | `#E2E4DB` |
| `background` 背景 †                    | `#F5FBFA` | `#FFF8F8` | `#FFF8F5` | `#FBF8FD` | `#F8FAF1` |
| `onBackground` 背景文字 †              | `#171D1D` | `#22191D` | `#241912` | `#1B1B1F` | `#191D17` |
| `outline` 描边 †                       | `#6F7979` | `#7F7474` | `#7F746F` | `#79757D` | `#76796A` |
| `outlineVariant` 描边变体 †            | `#BEC9C8` | `#CFC3C3` | `#D0C3BE` | `#C9C4CD` | `#C5C9B8` |
| `inverseSurface` 反色表面 †            | `#2B3231` | `#362E2E` | `#362E2B` | `#322F34` | `#303227` |
| `inverseOnSurface` 反色表面文字 †      | `#ECF2F1` | `#F6EFEF` | `#F6EFEC` | `#F2EFF4` | `#F0F2E9` |
| `inversePrimary` 反色主色 †            | `#80D5D5` | `#FFB1C2` | `#FFB599` | `#C2C6D6` | `#B4D17E` |
| `scrim` 遮罩 †                         | `#000000` | `#000000` | `#000000` | `#000000` | `#000000` |
| `shadow` 阴影 †                        | `#000000` | `#000000` | `#000000` | `#000000` | `#000000` |
| `surfaceTint` 表面着色 †               | `#006A6A` | `#984259` | `#A63B00` | `#595E6C` | `#4E6620` |

## 暗色（dark）

| 角色                                   | Teal      | 桜 Sakura | 柿 Kaki   | 墨 Sumi   | 苔 Koke   |
| -------------------------------------- | --------- | --------- | --------- | --------- | --------- |
| `primary` 主色                         | `#80D5D5` | `#FFB1C2` | `#FFB599` | `#C2C6D6` | `#B4D17E` |
| `onPrimary` 主色上的文字               | `#003737` | `#5D132C` | `#5A1C00` | `#2B303C` | `#243600` |
| `primaryContainer` 主色容器            | `#004F50` | `#7A2A42` | `#7F2B00` | `#424753` | `#374E08` |
| `onPrimaryContainer` 容器上的文字      | `#9CF1F1` | `#FFD9DF` | `#FFDBCE` | `#DEE2F2` | `#CFED97` |
| `secondary` 次色                       | `#B0CCCB` | `#DFBFBC` | `#F1BBA2` | `#D2C5B4` | `#C2C9B3` |
| `onSecondary` 次色上的文字 †           | `#1B3534` | `#3F2928` | `#3E2B22` | `#392D1D` | `#2D3220` |
| `secondaryContainer` 次色容器          | `#324B4B` | `#58413F` | `#633E2B` | `#4E4539` | `#424938` |
| `onSecondaryContainer` 次色容器文字 †  | `#CCE8E7` | `#F5DAD8` | `#F3DCD1` | `#EDDFCC` | `#DEE5CF` |
| `tertiary` 第三色                      | `#B3C8E8` | `#B6CE9E` | `#A7CBE7` | `#FFB4A5` | `#FFB4AB` |
| `onTertiary` 第三色上的文字 †          | `#1C314B` | `#273516` | `#133349` | `#48251E` | `#482521` |
| `tertiaryContainer` 第三色容器         | `#334863` | `#384C27` | `#264A62` | `#832614` | `#7A2E27` |
| `onTertiaryContainer` 第三色容器文字 † | `#D3E4FF` | `#DAE9CC` | `#CCE7FC` | `#FDD9D2` | `#FDD9D4` |
| `error` 错误色 †                       | `#FFB4AB` | `#FFB4AB` | `#FFB4AB` | `#FFB4AB` | `#FFB4AB` |
| `onError` 错误色文字 †                 | `#690005` | `#690005` | `#690005` | `#690005` | `#690005` |
| `errorContainer` 错误容器 †            | `#93000A` | `#93000A` | `#93000A` | `#93000A` | `#93000A` |
| `onErrorContainer` 错误容器文字 †      | `#FFDAD6` | `#FFDAD6` | `#FFDAD6` | `#FFDAD6` | `#FFDAD6` |
| `surface` 表面                         | `#0E1414` | `#191114` | `#1B110A` | `#121316` | `#11140F` |
| `onSurface` 表面文字                   | `#DDE4E3` | `#EFDEE3` | `#F3DFD2` | `#E3E2E6` | `#E1E3DA` |
| `surfaceVariant` 表面变体 †            | `#3F4948` | `#504247` | `#544337` | `#45464C` | `#434940` |
| `onSurfaceVariant` 表面变体文字 †      | `#BEC9C8` | `#D1C2C7` | `#D6C2B5` | `#C4C6CC` | `#C3C8BF` |
| `surfaceDim` 表面暗 †                  | `#0E1414` | `#181013` | `#1A1009` | `#121316` | `#11140F` |
| `surfaceBright` 表面亮 †               | `#343B3A` | `#40363A` | `#43372E` | `#38393D` | `#373B35` |
| `surfaceContainerLowest` 容器最低 †    | `#090F0F` | `#130B0E` | `#150B05` | `#0D0E11` | `#0C0F0A` |
| `surfaceContainerLow` 容器低           | `#171D1D` | `#22191D` | `#241912` | `#1B1B1F` | `#191D17` |
| `surfaceContainer` 容器 †              | `#1B2121` | `#251D20` | `#271D16` | `#1F2023` | `#1E211C` |
| `surfaceContainerHigh` 容器高          | `#252B2B` | `#31272B` | `#33281F` | `#292A2D` | `#282B25` |
| `surfaceContainerHighest` 容器最高 †   | `#303636` | `#3A3235` | `#3D322B` | `#333538` | `#333631` |
| `background` 背景 †                    | `#0E1414` | `#191114` | `#1B110A` | `#121316` | `#11140F` |
| `onBackground` 背景文字 †              | `#DDE4E3` | `#EFDEE3` | `#F3DFD2` | `#E3E2E6` | `#E1E3DA` |
| `outline` 描边 †                       | `#899393` | `#9A8C91` | `#9E8D81` | `#8F9096` | `#8D938A` |
| `outlineVariant` 描边变体 †            | `#3F4948` | `#504247` | `#544337` | `#45464C` | `#434940` |
| `inverseSurface` 反色表面 †            | `#DDE4E3` | `#E9DFE3` | `#ECE0D7` | `#E1E2E6` | `#E0E4DE` |
| `inverseOnSurface` 反色表面文字 †      | `#2B3231` | `#372D31` | `#3A2D25` | `#2F3034` | `#2E322C` |
| `inversePrimary` 反色主色 †            | `#006A6A` | `#984259` | `#A63B00` | `#595E6C` | `#4E6620` |
| `scrim` 遮罩 †                         | `#000000` | `#000000` | `#000000` | `#000000` | `#000000` |
| `shadow` 阴影 †                        | `#000000` | `#000000` | `#000000` | `#000000` | `#000000` |
| `surfaceTint` 表面着色 †               | `#80D5D5` | `#FFB1C2` | `#FFB599` | `#C2C6D6` | `#B4D17E` |
