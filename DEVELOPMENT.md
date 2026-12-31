# SkyScape 开发与部署指南

[返回项目首页](README.md) · [在线体验](https://skyscape-yb.netlify.app/)

## 本地运行

推荐使用 **Node.js 22.12 及以上的 22.x 版本**或 **Node.js 24.x**，配合 [package.json](package.json) 指定的 **pnpm 10.33.0**。Next.js 16.5.3 的最低要求是 Node.js 20.9，当前 Vitest 5 的运行要求更高。

```bash
git clone https://github.com/linyibin97/skyscape.git
cd skyscape
pnpm install --frozen-lockfile
pnpm dev
```

访问 [本地看板](http://localhost:3000/)。默认配置无需数据库、账号、API Key 或环境变量。构建时需要访问 Google Fonts，运行时需要访问外部气象和地图服务。

日常开发、构建和部署无需安装 Python 或运行地形脚本。维护雪山和机位数据时，请参阅[日照金山地形预计算](#日照金山地形预计算)。

## 检查与测试

在项目根目录执行以下命令。

| 命令 | 用途 |
| --- | --- |
| `pnpm lint` | 运行 ESLint |
| `pnpm exec tsc --noEmit` | 检查 TypeScript 类型 |
| `pnpm test` | 用 Vitest 运行全部单元测试 |
| `pnpm test src/lib/prediction/prediction.test.ts` | 只运行景观预测测试 |
| `pnpm build` | 创建生产构建 |
| `pnpm start` | 启动已构建的生产服务 |

修改预测逻辑时，在 [预测测试](src/lib/prediction/prediction.test.ts) 中补充气象输入和预期结果。日出日落和方位角计算的用例在 [天文测试](src/lib/astronomy/solar.test.ts)。

## 代码导航

项目使用 Next.js App Router、React 19、TypeScript 和 Tailwind CSS 4。[Next.js 配置](next.config.ts) 启用了 Turbopack 的 Tailwind 加载器、`cacheComponents` 和 `partialPrefetching`。涉及框架行为时，先查阅当前安装版本的 `node_modules/next/dist/docs/app/`。

| 功能 | 入口与实现 |
| --- | --- |
| 全局布局和主题 | [layout.tsx](src/app/layout.tsx) 挂载导航栏和订阅状态，主题变量与基础样式在 [globals.css](src/app/globals.css) |
| 观测看板 `/` | [DashboardView](src/components/DashboardView.tsx) 批量请求预测，[LocationSummaryCard](src/components/LocationSummaryCard.tsx) 展示各地点摘要 |
| 日照金山 `/?tab=golden-mountain` | [GoldenBoardView](src/components/GoldenBoardView.tsx) 展示固定机位，[GoldenDetail](src/components/GoldenDetail.tsx) 展示晨昏窗口、条件通过率与七日趋势 |
| 地图选点 `/map` | [MapExplorer](src/components/MapExplorer.tsx) 处理搜索与选点，[LeafletMapClient](src/components/LeafletMapClient.tsx) 渲染地图 |
| 地点详情 `/location` | [LocationDetailView](src/components/LocationDetailView.tsx) 管理日期、景观和海拔，[ForecastCharts](src/components/ForecastCharts.tsx) 使用 Recharts 绘图，[WindyPanel](src/components/WindyPanel.tsx) 嵌入云图 |
| 订阅和偏好 | [useSubscriptions](src/hooks/useSubscriptions.tsx) 管理共享状态，[subscriptions.ts](src/lib/storage/subscriptions.ts) 读写 localStorage 并用 Zod 校验备份 |
| 预设和数据结构 | [presets.ts](src/lib/presets.ts) 定义默认地点、模型、底图和 Windy 链接，[weather.ts](src/types/weather.ts) 定义共享类型 |

## 服务端接口

所有端点都在 [src/app/api](src/app/api) 下。经纬度用十进制度数，`elevation` 单位为米，允许范围为 −500 至 9000。预测模式 `model` 支持 `best_match`（默认）、`ecmwf_ifs025` 和 `gfs_seamless`。

| 方法与路径 | 参数 | 返回内容 |
| --- | --- | --- |
| [GET /api/forecast](src/app/api/forecast/route.ts) | `lat`、`lon`，可选 `model`、`elevation` | 地形、当前天气、7 日评分、72 小时序列和数据说明 |
| [POST /api/forecast/batch](src/app/api/forecast/batch/route.ts) | JSON 请求体包含 `locations` 数组和可选的 `model`。每个地点包含 `id`、`lat`、`lon` 和可选的 `elevation` | 按地点 ID 分组的 `summaries` 与 `errors` |
| [GET /api/geocode/search](src/app/api/geocode/search/route.ts) | `q` 地名关键词 | Open-Meteo 地名搜索结果列表 |
| [GET /api/geocode/reverse](src/app/api/geocode/reverse/route.ts) | `lat`、`lon` | Nominatim 返回的地点名称与地区，失败时使用坐标作为后备名称 |

本地服务启动后，可以用黄山光明顶的坐标和校准海拔检查单点与批量接口。

```bash
curl 'http://localhost:3000/api/forecast?lat=30.1328&lon=118.1695&elevation=1860'

curl 'http://localhost:3000/api/forecast/batch' \
  -H 'Content-Type: application/json' \
  -d '{"locations":[{"id":"huangshan","lat":30.1328,"lon":118.1695,"elevation":1860}]}'
```

批量请求一次最多接受 20 个地点，同时处理最多 4 个。即使 HTTP 状态码为 200，部分地点仍可能请求失败，调用方需要检查 `errors`。

## 从气象数据到景观评分

1. [Open-Meteo 客户端](src/lib/open-meteo/client.ts) 调用 [太阳方位计算模块](src/lib/astronomy/solar.ts) 确定采样方向，并发获取本地预报、沿途云量、CAMS 气溶胶光学厚度和周边 8 km 地形高程。
2. [buildLocationForecast](src/lib/prediction/index.ts) 整理逐小时气象数据和 925–500 hPa 气压层剖面，按地点当地日期汇总评分、观测窗口和影响因子。
3. 单点接口返回完整预测。批量接口调用同一模块的 `summarizeForecast`，提取今日、明日和未来 3 天峰值供看板排序。

| 算法 | 主要计算 |
| --- | --- |
| [朝霞与晚霞](src/lib/prediction/glow.ts) | 按日出前 10 分钟、日落后 10 分钟插值，结合 0–400 km 的 8 个光路采样点，评估中高云、低云遮挡、气溶胶和降水。移植自 [twilit](https://github.com/kirklin/twilit)（MIT）。 |
| [云海](src/lib/prediction/cloud-sea.ts) | 根据逆温层、云底与云顶高度、观景台落差和可用的前 48 小时降水数据判断成云条件，并区分贴地雾。移植自 [yunhai](https://github.com/TIMtechnology/yunhai)（MIT）。 |
| [雾凇](src/lib/prediction/rime.ts) | 根据零下温度、气温与露点之差、湿度、连续结凇条件、风速和降水逐小时评分。 |

## 部署与排查

部署到 [Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs) 或 [Netlify](https://docs.netlify.com/frameworks/next-js/overview/) 时，选择 Next.js 集成，使用与本地一致的 Node.js 版本和 `pnpm build` 构建命令。自托管时在构建完成后运行 `pnpm start`。预测和地理编码依赖服务端路由，请勿启用静态导出 `output: 'export'`。

- **预报没有立即更新**。气象数据在服务进程中缓存 15 分钟，逆地理编码缓存 1 小时。单点预测响应设置 `s-maxage=600`，两个地理编码接口设置 `s-maxage=3600`。批量 POST 接口没有设置共享缓存。Serverless 实例之间的内存缓存相互独立。
- **个别数据缺失**。主预报拉取失败时，单点接口返回 502。远端云量、空气质量或地形采样失败时，查看单点响应的 `dataNotes` 了解降级情况。ECMWF IFS 缺失的能见度和零度层高度由程序估算。
- **看板加载超时**。先用单点请求检查上游响应和限流情况，再检查部署平台的函数执行时限。批量请求按并发上限分批处理，地点较多时可能需要拆分请求。

## 日照金山看板

访问 [本地金山看板](http://localhost:3000/?tab=golden-mountain) 或 [飞来寺详情](http://localhost:3000/location?site=meili-feilaisi)。首页用 `horizon=today|tomorrow|peak3d` 和 `period=all|sunrise|sunset` 保存筛选，详情链接另带 `date=YYYY-MM-DD` 和可选的 `phase=sunrise|sunset`。所有日期均按北京时间计算。

- [GET /api/golden-mountain](src/app/api/golden-mountain/route.ts) 返回按山峰分组的 `mountains`。每组包含山峰配置 `mountain` 和机位结果 `forecasts`。看板与详情共享同一份七日计算结果。
- [GET /api/golden-mountain/{siteId}](src/app/api/golden-mountain/%5BsiteId%5D/route.ts) 返回单个机位的 `site`、`fetchedAt`、`rateLimited` 和 `days`。未知 ID 返回 404。常规四类预报使用同一机位坐标、固定海拔及 Best Match，独立获取。
- 每天的 `sunrise`、`sunset` 分别给出当地水平地平线时刻、峰顶受光窗口、建议到达时间、分模型统计和各因子通过率。`available` 包括有效的 0%，`missing` 为缺报，`backlit` 为背光，`blocked` 为地形遮挡。后三种状态的概率均为 `null`。已结束的窗口不参与推荐。
- 普通看板和地图不加载集合预报。机位只由固定 ID 决定，地址中的自定义坐标、海拔和 localStorage 订阅不会覆盖标准机位。

### 机位和地形

[机位配置](src/lib/golden-mountain/mountains.json) 使用 WGS84 经纬度与米制海拔。坐标表示景区附近的参考机位，无法保证具体栈道或拍摄位置可通行。地形采样未计入建筑、树木和临时封闭。

| 主峰 | 机位与坐标参考 |
| --- | --- |
| [卡瓦格博](https://www.peakbagger.com/peak.aspx?pid=6530) | [飞来寺](https://www.openstreetmap.org/node/3154070663)、[雾浓顶](https://www.openstreetmap.org/node/551208116) |
| [扇子陡 5590.2 m](https://gi.mnr.gov.cn/202506/t20250606_2885264.html) | [甘海子](https://www.openstreetmap.org/node/9192132954)、[黑龙潭](https://www.openstreetmap.org/node/551241157) |
| [贡嘎山](https://www.openstreetmap.org/node/710005654) | [牛背山](https://www.openstreetmap.org/node/4714514185)、[子梅垭口](https://www.openstreetmap.org/node/710090121) |
| [南迦巴瓦峰](https://zh.wikipedia.org/wiki/南迦巴瓦峰) | 索松村参考点、[色季拉山口观景台](https://www.openstreetmap.org/node/8795758950) |

### 日照金山地形预计算

[golden-terrain.py](scripts/golden-terrain.py) 是离线预处理脚本。它读取 [mountains.json](src/lib/golden-mountain/mountains.json) 和地形高程瓦片，将峰顶各方向的山脊遮挡角、机位到主峰的距离、方位和视线最小净空写入 [terrain.json](src/lib/golden-mountain/terrain.json)。预报服务直接读取这些结果，判断阳光何时越过山脊，以及从机位能否看到峰顶。

#### 何时重跑

增删山峰或机位、修改其 ID、坐标或海拔，或调整地形计算算法后，需要重新生成 `terrain.json`。天气预报更新或调整气象阈值时无需重跑。

在装有 Python 3 和 NumPy 的环境中，从项目根目录执行以下命令。首次运行需要联网下载瓦片，后续运行会复用缓存。

```bash
python3 scripts/golden-terrain.py /tmp/skyscape-skadi
pnpm test src/lib/golden-mountain/golden.test.ts
```

脚本会覆盖整个 `terrain.json`。检查生成结果并通过测试后，将它与对应的配置或脚本改动一起提交。命令中的 `/tmp/skyscape-skadi` 是原始瓦片缓存目录，请保留在仓库外。

#### 地形数据与采样范围

脚本使用 [Mapzen Skadi](https://registry.opendata.aws/terrain-tiles/) 一角秒高程瓦片，来源及许可见 [Mapzen 数据署名](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) 与 [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)。脚本针对当前北纬、东经区域。在方位角 50°–130° 和 230°–310° 内，每隔 1° 沿射线以 50 m 步长采样至 120 km，计算峰顶的地形视界角，保留负角度。每 25 m 检查一次机位到峰顶的视线。两项均计入地球曲率。

### 从机位到峰顶受光窗口

以 **2026 年 12 月 31 日，飞来寺看卡瓦格博** 为例。按当前机位和地形数据计算，飞来寺距主峰 18.7 km，朝向 269°，接近正西。当天当地日出为 **08:16**，峰顶低角度受光窗口为 **08:09–08:41**，建议 **07:39** 到达。日落时面向飞来寺的山坡背光。这些时间来自天文和地形计算，未使用当天的气象实况。

1. [受光计算](src/lib/golden-mountain/solar.ts) 先检查机位到峰顶的视线。沿途最小净空小于或等于零时，返回「地形遮挡」。
2. 以机位水平地平线的日出、日落为中心，分别前后搜索 50 分钟。每分钟用 [SunCalc](https://github.com/mourner/suncalc) 计算峰顶的太阳方位和经折射修正的中心高度。中心高度加 0.266° 得到太阳上缘高度。上缘达到该方向的地形视界，且中心高度不超过 4°，才进入低角度受光判断。高峰的地形视界角可能为负，因此峰顶可以先于当地日出受光。
3. 用朝向机位的 45° 坡面近似可见山体。太阳方向与坡面法线的点积为正时，记录该分钟。若低角度阳光能到达峰顶，但始终照不到该坡面，返回「背光」。若未找到低角度直射光，返回「地形遮挡」。
4. 首个和末个符合条件的分钟界定窗口，建议到达时间取窗口开始前 30 分钟。晨间选首照后 5 分钟，傍晚选末照前 5 分钟作为气象判断时刻，限制在窗口内。上述飞来寺示例只在 **08:14** 评估天气，窗口内其他分钟的云量可能不同。

### 从集合预报到参考概率

[气象采样](src/lib/golden-mountain/service.ts) 通过 [Open-Meteo Ensemble API](https://open-meteo.com/en/docs/ensemble-api) 获取 ECMWF ENS 和 NOAA GEFS 的七天逐小时预报。每个成员代表一种可能的天气演变。每座山分别计算晨、昏来光方向，使用该山各机位一周内有效窗口代表时刻的平均太阳方位。

[成员判定](src/lib/golden-mountain/ensemble.ts) 对每个成员逐项检查。下表中的「通透」要求目标高度的相对湿度低于 90%，且相关云量低于 60%。

| 条件 | 通过规则 |
| --- | --- |
| 峰顶晴朗 | 主峰海拔处通透。 |
| 阳光路径通透 | 从主峰朝太阳方向取 35 km、80 km 两点，按当时太阳高度角和地球曲率估算光线高度，两处均通透。 |
| 机位视线通畅 | 机位与峰顶的视线中点通透，机位附近云量低于 60%。GEFS 还要求机位能见度至少 5 km。 |
| 降水较少 | 机位与峰顶的小时降水量都低于 0.2 mm。 |

云量、湿度等按时间插值，降水取覆盖该时刻的小时累计值。湿度按 700、600、500、400、300 hPa 的位势高度插值，低于最低层时沿用最低层湿度。ECMWF 在机位取低云量，其他采样点按高度取中云量或高云量（≥ 6000 m）。GEFS 取总云量，可能低估低云上方的受光机会。

**只有同一成员同时通过四项，才计入达标数。** 缺失必需字段的成员不计入分母。每个模型至少需有 80% 的成员有效，含控制成员在内，ECMWF 至少 41/51，GEFS 至少 25/31。

- 每个模型的通过率为达标成员数除以有效成员数。取可用模型通过率的算术平均，转成百分比后四舍五入。界面上的四项条件通过率也按模型等权计算，分别统计单项达标数。
- 假设 ECMWF 的 50 个有效成员中有 40 个达标，GEFS 的 30 个有效成员中有 15 个达标，页面就显示 **65%**，即 (80% + 50%) ÷ 2。看板将 ≥ 65% 标为高概率。
- 只有一个模型可用时显示单模式结果。两个均不可用时显示「数据不足」，保留受光窗口。有效预报中没有成员同时达标才会得到 0%。

### 算法参考与局限

- [mythouyang666/meili-light](https://github.com/mythouyang666/meili-light) 提供了梅里雪山固定机位、地形视界、峰顶首照与来光路径分析的参考。该项目用博主的次日预报作为近期概率的拟合参照，SkyScape 没有使用该拟合结果。
- [miniosk-wk/golden-peak](https://github.com/miniosk-wk/golden-peak) 提供了多雪山观景台、七日预报和集合概率对比的参考。
- SkyScape 独立实现受光和气象判定。45° 坡面、光路采样距离、天气阈值及模型权重均为当前实现的近似或经验选择。相邻机位可能落在同一气象网格，局部峰顶云和山谷雾可能无法分辨。参考概率尚未经长期实拍校准，无法据此判断积雪覆盖、金色浓度或实际持续时长。

### 服务负载与排查

每座雪山每个模型一次多坐标请求，进程内最多并发 4 个请求，每次超时 15 秒。进程内复用进行中的请求和计算结果，正常缓存 1 小时，缺报缩短至 5 分钟。遇到上游小时或每日限额时暂停请求至对应时间边界。响应的共享缓存时间不超过进程缓存剩余时间和北京时间当天剩余时间。浏览器短时复用看板结果，减少进入详情时重复取数。

集合接口按地点和变量等加权计费或限流，部署前应检查 [Open-Meteo 套餐](https://open-meteo.com/en/pricing) 和平台函数时限。不同 Serverless 实例间不共享进程缓存。HTTP 429 时先检查服务日志、共享缓存是否生效，以及是否有多个实例同时拉取。
