import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const shareKinds=["order","invoice","credit","purchase-return"] as const;
export type ShareKind=(typeof shareKinds)[number];

function documentSignature(kind:ShareKind,id:string) {
  const secret=process.env.DOCUMENT_SHARE_SECRET;
  return secret?createHmac("sha256",secret).update(`pharmadev:document:v1:${kind}:${id}`).digest("base64url"):null;
}

export function readShareKind(value:string) {
  return shareKinds.find(kind=>kind===value);
}

export function validDocumentShare(kind:ShareKind,id:string,token:string) {
  if(!z.uuid().safeParse(id).success||!/^[\w-]{43}$/.test(token))return false;
  const expected=documentSignature(kind,id);
  return !!expected&&timingSafeEqual(Buffer.from(expected),Buffer.from(token));
}

export function documentShareUrl(kind:ShareKind,id:string) {
  const signature=documentSignature(kind,id);
  const configured=process.env.APP_PUBLIC_URL;
  if(!signature||!configured)return undefined;
  try {
    const origin=new URL(configured);
    if(!["http:","https:"].includes(origin.protocol)||origin.username||origin.password)return undefined;
    return new URL(`/documents/${kind}/${id}/${signature}`,origin).href;
  } catch {
    return undefined;
  }
}
