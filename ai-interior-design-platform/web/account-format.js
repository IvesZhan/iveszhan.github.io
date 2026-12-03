const mainlandMobile = /^(?:\+86)?(1[3-9]\d{9})$/;
const emailLocalPart = /^[a-z0-9!#$%&'*+\/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+\/=?^_`{|}~-]+)*$/i;
const domainLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

export function normalizeAccount(value) {
  if (typeof value !== "string") return "";
  const account = value.trim();
  const phone = mainlandMobile.exec(account);
  if (phone) return phone[1];
  const [local, domain, extra] = account.split("@");
  if (!domain || extra !== undefined || account.length > 254 || local.length > 64 || !emailLocalPart.test(local)) return "";
  const labels = domain.split(".");
  if (labels.length < 2 || !labels.every(label => domainLabel.test(label)) || /^\d+$/.test(labels.at(-1))) return "";
  return account.toLowerCase();
}

export function registrationError(account, password, confirmation) {
  if (!normalizeAccount(account)) return "请输入有效的中国大陆手机号或邮箱地址。";
  if (typeof password !== "string" || password.length < 8 || password.length > 256) return "请设置 8 至 256 位密码。";
  if (!confirmation) return "请再次输入密码。";
  if (confirmation !== password) return "两次输入的密码不一致。";
  return "";
}
