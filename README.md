# SkyScape 天景｜日照金山、朝霞、晚霞、云海与雾凇预报

**[在线体验](https://skyscape-yb.netlify.app/) · [地图选点](https://skyscape-yb.netlify.app/map) · [查看黄山光明顶预报](https://skyscape-yb.netlify.app/location?lat=30.1328&lon=118.1695&elevation=1860&name=%E9%BB%84%E5%B1%B1%E5%85%89%E6%98%8E%E9%A1%B6)** · [开发与部署](DEVELOPMENT.md)

SkyScape 是一款面向风光摄影和户外出行的景观天气预报工具。你可以比较多个观景点的天气条件，查看未来 **7 天**的景观评分、日出日落方位和最佳观测时段，决定去哪儿拍、哪天去、几点到。

*SkyScape offers 7-day forecasts for landscape photography, covering golden light on mountain peaks, sunrise glow, sunset glow, sea of clouds and rime ice at your chosen viewpoint.*

## 去哪里看日照金山？

在顶部导航选择「日照金山」，无需订阅就能比较 **4 座雪山、8 个固定机位**。选「明日」或「未来 3 天峰值」，再按日出或日落筛选。点击机位，查看未来 7 天的峰顶首照、末照、建议到达时间和晨昏趋势。

| 雪山 | 固定机位 | 拍摄提示 |
| --- | --- | --- |
| 梅里雪山 · 卡瓦格博 | 飞来寺、雾浓顶 | 峰顶可能先于当地日出受光，按首照时间提前到达。 |
| 玉龙雪山 · 扇子陡 | 甘海子、黑龙潭 | 甘海子适合晨拍，黑龙潭远眺的受光方向随季节变化。 |
| 贡嘎雪山 · 贡嘎主峰 | 牛背山、子梅垭口 | 站在山体两侧，分别关注牛背山的晨光和子梅垭口的夕照。 |
| 南迦巴瓦峰 | 索松村、色季拉山口 | 两处都适合看夕照，出发前比较山前云雾和沿途透光条件。 |

**先看受光时间，再看天气。** 以梅里雪山飞来寺为例，峰顶可能在当地日出前就被照亮。若页面显示「背光」，说明从这个机位看到的山坡在该时段缺少直射光。若显示「数据不足」，仍可参考峰顶受光时间。

**百分比怎么读？** 系统检查峰顶有没有被云遮住、阳光能不能照到峰顶、从机位能不能看清山峰，以及两地降水是否足够少。先统计每个气象模型中同时满足四项条件的预报成员比例，再对可用模型等权平均。这个比例适合比较机位和时段，尚未经长期实拍校准。出发前请核实景区开放时间。

## 如何在「观测看板」选择地点和拍摄时间？

1. **比较观景点。** 打开观测看板，切换「今日」「明日」或「未来3天峰值」，按想拍的景观排序。首次访问可直接比较黄山光明顶、牛背山观景台、吉林雾凇岛、武功山金顶和大理洱海。
2. **找到实际机位。** 在地图上搜索地名，或切换地形图、卫星影像后点选坐标。如果地图给出的海拔与山顶观景台有偏差，可以输入实际海拔重新计算云海预报。
3. **确定到达时间。** 在地点详情页选一天，再点选朝霞、晚霞、云海或雾凇，查看观测窗口、峰值时间和影响评分的天气条件。

## 拍朝霞，应该几点到？

先看当天的朝霞观测窗口。例如，假设黄山光明顶某天 **07:03** 日出，朝霞窗口为 **06:38–07:18**，预计峰值在 **06:53**。想拍完整个过程，可以在 06:38 前架好相机。

## 如何判断云海、雾凇和火烧云的观赏条件？

| 想拍的景观 | 预报里值得看的信息 |
| --- | --- |
| 朝霞、晚霞（火烧云） | 看日出或日落方向有没有中高云反射阳光，再看沿途的厚云会不会挡住光线。 |
| 云海 | 对比观景台海拔与预估云顶高度，再看山谷湿度和逆温层，判断机位更可能在云上还是云中。 |
| 雾凇 | 查看未来 72 小时的气温、露点和雾凇评分。气温低于零度且接近露点时，留意这种条件能持续多久。 |

出发前，可以切换 **Best Match、ECMWF IFS、NOAA GFS** 比较不同气象模型的预报，再用详情页的 **Windy 云图** 查看周边云层、降水和风场。

> 朝霞、晚霞、云海和雾凇的百分比是根据气象条件计算的参考评分。山区天气变化快，出行前请同时查看当地气象预警和景区开放信息。

## 如何保存常去的观景点？

在地图上点击「订阅此地点」，即可加入观测看板，无需注册。订阅保存在当前浏览器中。换设备或清理浏览器数据前，可从右上角导出 JSON 备份，再在新设备上导入合并。

## 数据来源与致谢

- 气象、空气质量、海拔和地名搜索数据来自 [Open-Meteo](https://open-meteo.com/)，坐标反查使用 [OpenStreetMap Nominatim](https://nominatim.openstreetmap.org/)，云图由 [Windy](https://www.windy.com/) 提供。
- 朝晚霞与云海预测算法分别移植自 [kirklin/twilit](https://github.com/kirklin/twilit) 和 [TIMtechnology/yunhai](https://github.com/TIMtechnology/yunhai)，两者均采用 MIT 许可。界面设计参考 [StyleKit 自然有机风](https://www.stylekit.top/styles/natural-organic/showcase)。
- 日照金山预报使用 [SunCalc](https://github.com/mourner/suncalc)、[Open-Meteo Ensemble](https://open-meteo.com/en/docs/ensemble-api)、[Mapzen 地形数据](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) 和 [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)。[开发指南](DEVELOPMENT.md#日照金山看板) 记录了算法参考、计算示例和局限。
