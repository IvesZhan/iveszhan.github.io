import { loadLayoutScene } from "./layout-review/scene.js?v=studio-version-save";
import { findWardrobeAccessRisks } from "./layout-review/realtime-scene.js?v=refinement-workflow";
import { analyzeLayout } from "./layout-review/pascal.js";

const reviewPrompt = `全屋精修与复核标准 · v1

以所选制作版本的户型、门窗、场景和已确认风格为基准。申请说明是设计输入。先读取全部房间、相邻开口、关键家具和已有机位，列出已提供、缺失或互相冲突的材料。图上无法判断的尺寸、安装做法和开向标为待核验，保留真实结构与版本关系。

按空间和相邻节点检查：
1. 硬装与收口：共面墙、阴阳角、圆弧切线、墙顶地交接、吊顶和灯带的起止、门窗洞口、窗框地轨、踢脚线、门槛和铺装切换。检查漏缝、尖角、错台、重面、亮边与材质突变，区分有意留缝和错误断开。
2. 家具与使用：核对数量、方向、比例、支撑和贴墙关系。床头板、床架与床垫要核对横向尺寸和对中，遇到突出或悬空的轮廓，从正视及斜侧视角复核真实边线和接触阴影。检查房门、移门、柜门、抽屉和家电的真实开合，椅子拉出、坐下、床边、柜前和工作区的使用净空。检查家具互穿、挡窗挡门、离地悬空和小件穿插。近似占位检测只作为线索。
3. 配色与照明：对照已确认的主辅色、木色和饰面。同一连续墙体用同一材料，房间差异在门洞或设计分界过渡。检查墙顶关系、灯光色温、日照方向、反射、阴影和贴图尺度。用同机位、同曝光看预览与漫游，判断实际材质和受光的区别。
4. 分空间使用：玄关核对入户门及门套、鞋柜与换鞋位。客餐厅核对沙发电视、茶几、地毯和餐椅通道。厨房核对灶具油烟机、台面转角、吊柜窗扇、龙头、冰箱及门扇。卧室核对床边、衣柜、窗帘和书桌。卫生间核对台盆、镜面、马桶、淋浴及干湿边界。洗晒区核对移门、窗轨、洗衣机开门和晾衣架。
5. 表现与一致性：同一版本的模型、碰撞、参考图和缩略图使用同一摆位和材质。局部出图沿用原机位和透视，保留家具数量、房间关系、窗外方向和图像比例。漫游检查进入、退出和转动时的穿帮与闪烁。

对每个房间记录结论和证据机位。每个问题记录「房间/相邻空间、对象 ID、机位与朝向、问题与证据、级别、修复源、影响机位、复验结果」。级别为阻断、明显瑕疵、优化建议。状态用通过、需修复、待核验、有意设计或不适用。缺少证据的项目保留待核验。相同根因合并处理。

先修主场景的几何、柜体尺寸、碰撞、材质或灯光，再更新受影响的图片。只在结构正确、缺陷仅存在于图片时做小范围遮罩修补。闭合墙角从相邻空间双向看，按平视、抬头、低头查整条接缝；开合与净距实际操作验证；配色和道具用同机位前后对照。最后遍历主要动线并检查版本、图片和缩略图是否一致。阻断和明显瑕疵关闭后再交付，影响结构或实际使用且暂时无法确认的问题要交由设计师处理。`;

export async function buildRefinementWorksheet(request, version) {
  const layout = loadLayoutScene(version.layout);
  const roomNames = new Map(layout.rooms.map(room => [room.id, room.name]));
  const openingNames = new Map(layout.openings.map(opening => [opening.id, opening.name]));
  const name = (names, id) => `${names.get(id) || id}（${id}）`;
  const width = value => Number.isFinite(value) ? `${Math.round(value * 1000)} mm` : "未知";
  const position = point => point ? `，位置 ${point.map(value => value.toFixed(2)).join(" / ")} m` : "";
  const obstacles = items => items.length ? `，相关物体 ${items.map(item => `${item.name}（${item.id}）`).join("、")}` : "";
  const metadata = JSON.stringify({
    案例: request.projectTitle, 范围: request.roomName || "全屋", 风格: request.styleName,
    来源版本: `V${request.versionNumber} 修订 ${request.revision}`,
    制作版本: `V${version.number} 修订 ${version.revision}（${version.id}）`,
    申请说明: request.brief,
  }, null, 2);

  const findings = [];
  try {
    const audit = await analyzeLayout(layout);
    for (const route of audit.routes.filter(route => route.status !== "clear")) {
      findings.push(`- 动线 ${name(roomNames, route.roomId)}，${route.reason || { narrow: "净距偏窄", unreachable: "平面动线未连通" }[route.status]}，净宽 ${width(route.widthM)}${position(route.point)}${obstacles(route.obstacles)}。`);
    }
    for (const opening of audit.openings.filter(opening => opening.status !== "clear")) {
      const clearance = { blocked: "洞口受阻", "partially-blocked": "洞口部分受阻", narrow: "净宽偏窄" }[opening.clearanceStatus];
      const swing = opening.swingStatus === "limited" ? `门扇开合受限，估算可开 ${opening.angleDeg}°` : null;
      findings.push(`- 门洞 ${name(openingNames, opening.id)}，${[clearance, swing, opening.reason].filter(Boolean).join("，")}，净宽 ${width(opening.widthM)}${position(opening.point)}${obstacles(opening.blockers)}。`);
    }
    findings.push(...audit.warnings.map(warning => `- 布局检查说明 ${warning}`));
  } catch {
    findings.push("- 门洞和动线自动检查未完成，需在工作台运行空间检查并复核。");
  }
  for (const { cabinet, blockers, depthM } of findWardrobeAccessRisks(layout)) {
    findings.push(`- ${name(roomNames, cabinet.roomId)}的${cabinet.name}（${cabinet.id}）正前方 ${width(depthM)} 筛查范围内有家具${obstacles(blockers)}。核对柜门、抽屉和取物空间。`);
  }
  const rooms = layout.rooms.filter(room => !room.excludeFromRoutes).map(room => name(roomNames, room.id)).join("、");
  return `${reviewPrompt}\n\n申请和版本资料\n${metadata}\n\n套内空间\n${rooms}\n\n本次平面初筛线索\n${findings.join("\n") || "当前平面初筛无待核验项，继续完成家具、材质、连接处和画面复核。"}\n`;
}
