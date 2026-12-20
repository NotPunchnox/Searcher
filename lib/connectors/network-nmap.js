import { execFile } from "node:child_process";
import { promisify } from "node:util";
import dns from "node:dns/promises";
import { makeResult } from "../utils.js";

const run_ = promisify(execFile);

export const name = "Scan réseau (nmap)";
export const kinds = ["ip", "domain"];
// ACTIVE connector: it sends packets to the target. runAll excludes it unless an
// explicit `scan` opt is set, so the tool never port-scans a third party on its
// own. Only scan hosts you are authorised to test.
export const active = true;

const NMAP_BIN = process.env.NMAP_BIN || "nmap";
const TOP_PORTS = Number(process.env.NMAP_TOP_PORTS || 50);

const IPV4_RE =
  /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const IPV6_RE = /^(([0-9a-f]{1,4}:){2,7}[0-9a-f]{0,4}|::([0-9a-f]{1,4}:){0,6}[0-9a-f]{1,4})$/i;

const isIp = (s) => IPV4_RE.test(s) || IPV6_RE.test(s);

async function resolveTarget(parts) {
  if (parts.ip) return { ip: parts.ip, via: null };
  if (parts.domain) {
    const addrs = await dns.resolve4(parts.domain).catch(() => []);
    if (addrs[0]) return { ip: addrs[0], via: parts.domain };
    const v6 = await dns.resolve6(parts.domain).catch(() => []);
    if (v6[0]) return { ip: v6[0], via: parts.domain };
  }
  return null;
}

function parsePorts(stdout) {
  const ports = [];
  for (const line of stdout.split("\n")) {
    // e.g. "22/tcp   open   ssh     OpenSSH 8.9p1"
    const m = line.match(/^(\d+)\/(tcp|udp)\s+(open|open\|filtered)\s+(\S+)(?:\s+(.*\S))?/i);
    if (m) {
      ports.push({
        port: m[1],
        proto: m[2],
        state: m[3],
        service: m[4],
        version: (m[5] || "").trim(),
      });
    }
  }
  return ports;
}

export async function run(parts) {
  const target = await resolveTarget(parts);
  if (!target || !isIp(target.ip)) return [];

  const args = [
    "-Pn", // skip host discovery (many hosts drop ping)
    "-sT", // TCP connect scan — works without root
    "-sV", // service/version detection
    "-T4",
    "--top-ports",
    String(TOP_PORTS),
    "--host-timeout",
    "25s",
  ];
  if (target.ip.includes(":")) args.push("-6");
  args.push(target.ip); // validated IP — never raw user input

  let stdout = "";
  try {
    const res = await run_(NMAP_BIN, args, {
      timeout: 35000,
      maxBuffer: 8 * 1024 * 1024,
    });
    stdout = res.stdout || "";
  } catch (e) {
    // nmap exits non-zero on host-timeout etc.; keep whatever it printed.
    stdout = e.stdout || "";
    if (!stdout) return [];
  }

  const ports = parsePorts(stdout);
  const header = makeResult({
    source: name,
    title: `${target.ip}${target.via ? ` (${target.via})` : ""}`,
    subtitle: ports.length
      ? `${ports.length} port(s) ouvert(s) · top ${TOP_PORTS}`
      : `Aucun port ouvert dans le top ${TOP_PORTS}`,
    confidence: "high",
    fields: {
      cible: target.ip,
      ...(target.via ? { "résolu depuis": target.via } : {}),
      méthode: `nmap -sT -sV --top-ports ${TOP_PORTS}`,
    },
  });

  const portResults = ports.map((p) =>
    makeResult({
      source: name,
      title: `${p.port}/${p.proto} · ${p.service}`,
      subtitle: p.version || p.state,
      confidence: p.state === "open" ? "high" : "medium",
      fields: {
        port: `${p.port}/${p.proto}`,
        service: p.service,
        version: p.version || "—",
        état: p.state,
      },
    })
  );

  return [header, ...portResults];
}
