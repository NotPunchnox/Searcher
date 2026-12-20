import dns from "node:dns/promises";
import { makeResult } from "../utils.js";

export const name = "Fournisseur email (MX)";
export const kinds = ["email"];

// Resolves the email domain's MX records to reveal which provider actually
// handles its mail (Google Workspace, Microsoft 365, Proton…). Public DNS only.

const PROVIDERS = [
  [/aspmx.l.google|googlemail|google\.com$/i, "Google Workspace / Gmail"],
  [/protection\.outlook|outlook\.com$|office365/i, "Microsoft 365 / Outlook"],
  [/protonmail|proton\.me/i, "Proton Mail"],
  [/zoho/i, "Zoho Mail"],
  [/icloud|apple\.com$|me\.com$/i, "Apple iCloud"],
  [/yahoodns|yahoo/i, "Yahoo"],
  [/\.ovh|ovh\.net/i, "OVHcloud"],
  [/pphosted|proofpoint/i, "Proofpoint"],
  [/mimecast/i, "Mimecast"],
  [/secureserver/i, "GoDaddy"],
  [/amazonaws|amazonses/i, "Amazon SES"],
  [/mailgun/i, "Mailgun"],
  [/sendgrid/i, "SendGrid"],
  [/gandi/i, "Gandi"],
  [/yandex/i, "Yandex"],
  [/mail\.ru/i, "Mail.ru"],
  [/infomaniak/i, "Infomaniak"],
  [/ionos|1und1|1and1/i, "IONOS"],
  [/one\.com/i, "One.com"],
  [/mxhichina|qiye\.aliyun/i, "Alibaba Mail"],
];

function providerOf(hosts) {
  for (const h of hosts) {
    for (const [re, label] of PROVIDERS) if (re.test(h)) return label;
  }
  return null;
}

export async function run(parts) {
  const domain = parts.emailDomain;
  if (!domain) return [];

  const mx = await dns.resolveMx(domain).catch(() => []);
  if (!mx.length) {
    return [
      makeResult({
        source: name,
        title: domain,
        subtitle: "Aucun enregistrement MX — ce domaine ne reçoit pas d'email",
        confidence: "high",
        fields: { domaine: domain, MX: "aucun" },
      }),
    ];
  }

  const sorted = mx.sort((a, b) => a.priority - b.priority);
  const hosts = sorted.map((m) => m.exchange.toLowerCase());
  const provider = providerOf(hosts);

  return [
    makeResult({
      source: name,
      title: provider || domain,
      subtitle: provider
        ? `Email géré par ${provider}`
        : "Serveur mail personnalisé",
      confidence: "high",
      fields: {
        ...(provider ? { fournisseur: provider } : {}),
        domaine: domain,
        "serveurs MX": hosts.slice(0, 4).join(", "),
      },
    }),
  ];
}
