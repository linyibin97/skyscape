# SkyScape

面向风光摄影与户外出行者的**自然景观气象预测 Web 应用**，基于 **Open-Meteo** 多模式气压层与太阳光路数据，实时预测指定地点的四大自然景观概率：

- **朝霞**（Sunrise Glow）
- **晚霞**（Sunset Glow）
- **云海**（Sea of Clouds）
- **雾凇**（Rime Ice）

支持地图选点、观景台海拔校准、多地点订阅（纯浏览器本地存储，无需登录），并集成 **Windy** 云图内嵌预览与 Premium 会员深链。

---

## 核心功能

- **观测看板（`/`）**
  - 一览所有已订阅地点的 4 类景观今日/明日最佳窗口与概率评分。
  - 默认内置黄山光明顶、牛背山观景台、吉林雾凇岛、武功山金顶、大理洱海 5 个经典观景点，可自由增删。
  - 支持多地点订阅 **JSON 导出 / 导入（合并备份）**，数据保存在浏览器 `localStorage`，零账号门槛。
- **地图选点（`/map`）**
  - 基于 Leaflet 的交互式地图选点与地名搜索/逆地理编码。
  - 内置 4 套免 Key 底图：Esri 地形地貌、暗夜底图、卫星影像、OpenStreetMap 标准地图。
  - 实时预览任意坐标的四大景观预测，并支持一键订阅或跳转详情。
- **7 日景观详情页（`/location`）**
  - 顶部整合地点信息、**观景台海拔手动校准**（修正 DEM 网格误差）与实时气象快照。
  - 未来 7 日速览（桌面端 7 列网格，移动端横向吸附滑动）与 4 类景观因子拆解。
  - 交互式 **Recharts** 图表：未来 72 小时云海/雾凇概率、三层云量分布、气温/露点与冰点线、925–500hPa 垂直大气剖面（对比观景台海拔）。
  - **Windy 云图协同**：内嵌免费图层（云层 / 卫星 / 降水 / 温度 / 风场）快速核验，并提供 `lclouds`、`fog`、`ctops`、`clouds` 会员深链直达 Windy 官网复用你的 Premium 权限。
  - 适配桌面与窄屏移动端（`375px`），采用自然有机风（Natural Organic）暖色调层级界面。
- **多气象模式切换**
  - 顶栏可随时切换 Open-Meteo `Best Match`（智能融合）、`ECMWF IFS 0.25°`（缺失字段自动物理推算）、`NOAA GFS`（气压层与能见度完整）。

---

## 预测算法与数据来源

所有预测逻辑均在 `src/lib/prediction/` 中实现，并通过 `Vitest` 单元测试覆盖：

| 景观 | 模型 / 方法 | 关键气象因子 |
| --- | --- | --- |
| **朝霞 / 晚霞** | 移植自 [kirklin/twilit](https://github.com/kirklin/twilit)（MIT） | 基于 `suncalc` 计算日出/日落方位角，沿太阳光路采样 **0–400 km 8 点**；综合中高云画布、本地厚低云遮顶惩罚、远端云墙遮挡、CAMS 气溶胶 AOD 与降水衰减，按峰值时刻（日出前 10 分钟 / 日落后 10 分钟）线性插值计算 |
| **云海** | 移植自 [TIMtechnology/yunhai](https://github.com/TIMtechnology/yunhai)（MIT） | 925–850–700hPa 垂直场与逆温层、LCL 云底/云顶估算与观景台落差、贴地雾/饱和云形态剔除与限幅、近 48 小时累计降水等规则 |
| **雾凇** | 本地物理规则模型（`rime.ts`） | 零下过冷温度窗、温露差与相对湿度饱和度（含干空气门控）、持续结凇时长、适宜微风附着条件 |

### 外部数据接口（均无需 API Key）

- **Open-Meteo Forecast API**：地表气象、三层云量、气压层（925–500hPa）温湿云剖面
- **Open-Meteo Air Quality (CAMS)**：气溶胶光学厚度（AOD）
- **Open-Meteo Elevation API**：DEM 海拔与周边 8 km 地形落差采样
- **Open-Meteo Geocoding API**：关键词地点搜索
- **OpenStreetMap Nominatim**：点击地图坐标逆地理编码

---

## 技术栈

- **框架**：Next.js `16.5`（App Router、Turbopack、`cacheComponents`、`partialPrefetching`）
- **前端**：React `19`、TypeScript `5`、Tailwind CSS `v4`、`lucide-react`
- **地图 / 可视化**：Leaflet、`recharts` `v3`
- **天文 / 校验 / 测试**：`suncalc` `v2`、`zod` `v4`、`vitest` `v5`
- **视觉风格**：参考 StyleKit「自然有机风」（Natural Organic），暖米画布 `#faf6f1`、纯白外卡 `#ffffff`、`#e9e0d4` 亚麻细框与不规则有机圆角。

---

## 目录结构

```text
src/
├── app/
│   ├── api/
│   │   ├── forecast/          # 单点预测与批量预测（batch）Route Handler
│   │   └── geocode/           # 地点搜索（search）与逆地理编码（reverse）
│   ├── location/              # 7 日景观详情页
│   ├── map/                   # 地图选点页
│   ├── apple-icon.tsx         # iOS 主屏幕图标（180×180 PNG）
│   ├── icon.svg               # 站点矢量 Favicon（复用顶部 Logo 叶片图标）
│   ├── globals.css            # 自然有机风设计变量与基础样式
│   ├── layout.tsx             # 全局布局与字体（Fraunces / Inter）
│   └── page.tsx               # 观测看板首页
├── components/                # 看板、详情、地图、图表、Windy 面板、导航栏等
├── hooks/
│   └── useSubscriptions.tsx   # localStorage 订阅状态与 JSON 导入导出
├── lib/
│   ├── astronomy/             # 日出日落时间与方位角（suncalc）
│   ├── open-meteo/            # Open-Meteo 并发采集、光路采样与超时降级
│   ├── prediction/            # 朝晚霞 / 云海 / 雾凇预测引擎与单元测试
│   └── presets.ts             # 默认地点、气象模式、底图与 Windy 深链配置
└── types/                     # 共享 TypeScript 类型定义
```

---

## 本地开发

环境要求：Node.js `20+`（推荐 `22`）、`pnpm` `10+`。

```bash
# 安装依赖
pnpm install

# 启动开发服务器（http://localhost:3000）
pnpm dev

# 运行单元测试
pnpm test

# 类型检查
pnpm tsc --noEmit

# 生产构建与启动
pnpm build
pnpm start
```

---

## 部署说明

项目**无数据库、无登录、无必需环境变量**，可直接部署到 **Vercel** 或 **Netlify**：

- **构建命令**：`pnpm build`（请使用默认 Next.js 服务端运行时，**不要**开启 `output: 'export'`，否则 `/api/*` 路由无法工作）。
- **Netlify 注意事项**：
  - 已原生通过 OpenNext 支持 Next.js 16（含 `cacheComponents` 与 `partialPrefetching`），请在控制台将 `NODE_VERSION` 设为 `22`（或 `20`）。
  - 免费版 Serverless 函数默认超时约 `10s`，订阅地点较多且 Open-Meteo 较慢时，`/api/forecast/batch` 可能触发超时。
  - Serverless 无常驻内存缓存，主要依赖 API 路由设置的 `Cache-Control: s-maxage=...` CDN 缓存（预测 `600s`、地理编码 `3600s`）；共享出口 IP 偶发 Open-Meteo 限流时会自动降级并在页面底部提示。

---

## 致谢

- 朝晚霞算法移植自 [kirklin/twilit](https://github.com/kirklin/twilit)（MIT License）
- 云海算法移植自 [TIMtechnology/yunhai](https://github.com/TIMtechnology/yunhai)（MIT License）
- 气象数据由 [Open-Meteo](https://open-meteo.com/) 提供
- 界面风格参考 [StyleKit · 自然有机风](https://www.stylekit.top/styles/natural-organic/showcase)
