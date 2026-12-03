import "server-only";
import type SMTPTransport from "nodemailer/lib/smtp-transport";

export function alertMailSettings() {
  const sender=process.env.EXPIRY_EMAIL_FROM||process.env.SMTP_FROM||process.env.SMTP_USER;
  const common={connectionTimeout:15000,greetingTimeout:15000,socketTimeout:20000};
  let options:SMTPTransport.Options|undefined;
  if(process.env.SMTP_URL){
    try{
      const url=new URL(process.env.SMTP_URL);
      if(!["smtp:","smtps:"].includes(url.protocol))return null;
      return {sender,options: Object.keys(common).reduce((result,key)=>{
        if(!result.searchParams.has(key))result.searchParams.set(key,String(common[key as keyof typeof common]));
        return result;
      },url).toString()};
    }catch{return null;}
  }
  if(process.env.SMTP_HOST){
    const port=Number(process.env.SMTP_PORT??587);
    if(!Number.isInteger(port)||port<1||port>65535)return null;
    options={...common,host:process.env.SMTP_HOST,port,secure:process.env.SMTP_SECURE?process.env.SMTP_SECURE==="true":port===465,
      ...(process.env.SMTP_USER?{auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_PASS??process.env.SMTP_PASSWORD??""}}:{})};
  }
  return options&&sender?{sender,options}:null;
}
