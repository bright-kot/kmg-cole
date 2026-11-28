// Login identifiers: an email, or a phone number mapped to a stable internal address (parents often have no email).
export function toAuthEmail(identifier: string): string {
  const v = identifier.trim().toLowerCase();
  if (v.includes("@")) return v;
  const digits = v.replace(/\D/g, "");
  const normalized = digits.startsWith("243") ? digits : digits.replace(/^0/, "243");
  return `t${normalized}@tel.kmg-ecole.app`;
}
export function isPhoneLogin(identifier: string) {
  return !identifier.includes("@");
}
