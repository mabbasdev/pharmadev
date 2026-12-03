import "server-only";
import { createCipheriv,createDecipheriv,createHash,randomBytes } from "node:crypto";

function key() {
  const secret=process.env.STATEMENT_LINK_SECRET||process.env.DATABASE_URL;
  if(!secret)throw new Error("Statement link encryption is unavailable.");
  return createHash("sha256").update("pharmadev:statement-link:v1:").update(secret).digest();
}

export function sealStatementToken(token:string) {
  const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key(),iv);
  const body=Buffer.concat([cipher.update(token,"utf8"),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),body]).toString("base64url");
}

export function statementLinkPath(sealed:string|null|undefined) {
  if(!sealed)return "";
  try{
    const raw=Buffer.from(sealed,"base64url"),cipher=createDecipheriv("aes-256-gcm",key(),raw.subarray(0,12));
    cipher.setAuthTag(raw.subarray(12,28));
    const token=Buffer.concat([cipher.update(raw.subarray(28)),cipher.final()]).toString("utf8");
    return /^[\w-]{43}$/.test(token)?`/statement/${token}`:"";
  }catch{return "";}
}
