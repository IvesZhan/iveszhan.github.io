const stops = [
  { name: "客厅", path: [[9.54, -0.42]], view: "living-to-dining" },
  { name: "洗晒区", path: [[6.92, -0.66]], target: [4.60, 1.10, -0.64] },
  { name: "卧室过道", path: [[7.3, -1.03], [8.45, -1.73], [8.45, -4.23], [7.15, -4.98], [6.54, -5.04]] },
  { name: "儿童房", door: "child-door", path: [[6.54, -4.20], [6.67, -2.95], [6.55, -1.78]], view: "child" },
  { name: "主卧", door: "master-door", path: [[6.67, -2.95], [6.54, -4.20], [6.54, -5.04], [3.8, -4.98], [3.65, -4.83], [2.94, -2.87]], view: "master" },
  { name: "主卫", door: "master-bath-door", path: [[2.17, -4.93]], target: [1.54, 1.17, -5.73] },
  { name: "次卧一", door: "guest-door", path: [[2.5, -4.33], [3.15, -4.38], [3.25, -4.53], [3.2, -6.63], [2.55, -7.28], [2.4, -7.8]], view: "room-guest" },
  { name: "公卫", door: "public-bath-door", path: [[2.6, -7.23], [2.7, -7.13], [3.15, -7.13], [3.55, -7.28], [3.57, -7.8]], target: [3.96, 1.17, -8.55] },
  { name: "卧室过道", path: [[3.55, -7.28], [3.8, -6.18]], view: "detail-mirror" },
  { name: "次卧二", door: "flex-door", path: [[4.55, -5.63], [5, -5.78], [5.43, -7.02]], view: "room-flex" },
  { name: "餐厅", path: [[5.35, -6.03], [5.35, -5.78], [5.5, -5.63], [7.25, -5.63], [7.95, -6.18], [8.65, -7.98]], view: "dining" },
  { name: "厨房", path: [[9.25, -8.58], [9.3, -8.83], [8.55, -9.66]], view: "room-kitchen" },
  { name: "玄关", path: [[9.3, -8.83], [9.25, -8.58], [10.5, -8.43], [11.03, -9.45]], target: [11.43, 1.27, -10.87] },
  { name: "返回客厅", path: [[10.65, -4.73], [10.14, -3.65], [9.54, -0.42]], view: "living-to-dining" },
];

const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));
const angleDifference = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const positionOnFloor = ({ position: [x, , z] }) => [x, z];

export async function runSharedSceneTour(walker, views, signal, onStop) {
  const { position, target } = walker.readPose();
  const dx = target[0] - position[0];
  const dz = target[2] - position[2];
  let yaw = Math.atan2(-dx, -dz);
  let pitch = Math.atan2(target[1] - position[1], Math.hypot(dx, dz));
  let previousTime = performance.now();
  let speed = 0;

  async function elapsed() {
    const time = await new Promise(requestAnimationFrame);
    const seconds = Math.max(0, Math.min(0.075, (time - previousTime) / 1000));
    previousTime = time;
    return seconds;
  }

  function steer(heading, tilt, seconds) {
    const difference = angleDifference(yaw, heading);
    yaw += clamp(difference, 1.19 * seconds);
    pitch += clamp(tilt - pitch, 0.58 * seconds);
    return Math.abs(difference);
  }

  for (const stop of stops) {
    if (signal.aborted) return;
    onStop(`前往${stop.name}`);
    if (stop.door && !walker.openTourDoor(stop.door)) return "门扇附近有遮挡，参观已停止";

    const route = [];
    let from = positionOnFloor(walker.readPose());
    for (const end of stop.path) {
      const leg = walker.planRoute(from, end);
      if (!leg) return `前往${stop.name}的通道受阻，参观已停止`;
      route.push(...leg);
      from = end;
    }

    let stalled = 0;
    for (const [index, [x, z]] of route.entries()) {
      while (!signal.aborted) {
        const current = positionOnFloor(walker.readPose());
        const forward = [x - current[0], z - current[1]];
        const gap = Math.hypot(...forward);
        if (gap < 0.004) break;
        const seconds = await elapsed();
        if (signal.aborted) return;
        const error = steer(Math.atan2(-forward[0], -forward[1]), -0.065, seconds);
        const ending = (stop.view || stop.target) && index === route.length - 1;
        const pacing = ending ? Math.min(0.72, Math.max(0.14, Math.sqrt(gap * 0.9))) : 0.72;
        const requestedSpeed = pacing * Math.max(0, Math.min(1, (0.65 - error) / 0.5));
        speed += clamp(requestedSpeed - speed, 1.5 * seconds);
        const step = error > 0.75 ? 0 : Math.min(gap, speed * seconds);
        const next = positionOnFloor(walker.advanceTour(forward.map(value => value * step / gap), yaw, pitch));
        stalled = step > 0.002 && Math.hypot(next[0] - current[0], next[1] - current[1]) < step / 3
          ? stalled + seconds : 0;
        if (stalled > 0.4) return `前往${stop.name}的通道受阻，参观已停止`;
      }
      if (signal.aborted) return;
    }

    const target = stop.target ?? views.get(stop.view)?.target;
    if (!target) continue;
    speed = 0;
    const { position: [x, height, z] } = walker.readPose();
    const [tx, ty, tz] = target;
    const heading = Math.atan2(x - tx, z - tz);
    const tilt = Math.atan2(ty - height, Math.hypot(tx - x, tz - z));
    while (Math.abs(angleDifference(yaw, heading)) > 0.012 || Math.abs(tilt - pitch) > 0.012) {
      const seconds = await elapsed();
      if (signal.aborted) return;
      steer(heading, tilt, seconds);
      walker.advanceTour([0, 0], yaw, pitch);
    }
    onStop(`正在参观${stop.name === "返回客厅" ? "客厅" : stop.name}`);
    let hold = 0;
    while (hold < 1.65 && !signal.aborted) hold += await elapsed();
  }
  return "路线已走完";
}
