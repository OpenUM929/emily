/**
 * npm run dev 직전(predev)에 실행됨.
 * 대상 포트(기본 3000)를 점유한 기존 dev 서버(node)를 찾아 종료하고 내역을 터미널에 남긴다.
 * node 프로세스가 아니면 오탐 방지를 위해 종료하지 않고 경고만 출력한다.
 */
const { execSync } = require("child_process");

const port = process.env.PORT || "3000";
const log = (msg) => console.log(`[predev] ${msg}`);

function run(cmd) {
  try {
    return execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return "";
  }
}

if (process.platform === "win32") {
  const pids = new Set();
  for (const line of run("netstat -ano -p tcp").split(/\r?\n/)) {
    const cols = line.trim().split(/\s+/);
    // [proto, local, remote, state, pid]
    if (cols[3] === "LISTENING" && cols[1]?.endsWith(`:${port}`)) pids.add(cols[4]);
  }
  pids.delete("0");
  pids.delete("4");

  if (pids.size === 0) {
    log(`포트 ${port} 비어 있음 — 바로 시작합니다.`);
  }
  for (const pid of pids) {
    const tasklist = run(`tasklist /FI "PID eq ${pid}" /FO CSV /NH`);
    const name = tasklist.match(/^"([^"]+)"/)?.[1] ?? "unknown";
    if (name.toLowerCase() !== "node.exe") {
      log(`경고: 포트 ${port}을(를) ${name}(PID ${pid})이 사용 중입니다. dev 서버가 아니므로 종료하지 않습니다.`);
      continue;
    }
    run(`taskkill /F /T /PID ${pid}`);
    log(`기존 dev 서버 종료: PID ${pid} (${name}, 포트 ${port})`);
  }
} else {
  const pids = run(`lsof -nP -iTCP:${port} -sTCP:LISTEN -t`).trim().split(/\s+/).filter(Boolean);
  if (pids.length === 0) {
    log(`포트 ${port} 비어 있음 — 바로 시작합니다.`);
  }
  for (const pid of pids) {
    const name = run(`ps -p ${pid} -o comm=`).trim();
    if (!/node/.test(name)) {
      log(`경고: 포트 ${port}을(를) ${name}(PID ${pid})이 사용 중입니다. dev 서버가 아니므로 종료하지 않습니다.`);
      continue;
    }
    run(`kill -9 ${pid}`);
    log(`기존 dev 서버 종료: PID ${pid} (${name}, 포트 ${port})`);
  }
}
