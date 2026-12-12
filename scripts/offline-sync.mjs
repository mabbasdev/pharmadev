import { Pool } from "pg";

const local=new URL(process.env.DATABASE_URL??"");
const endpoint=new URL("/api/offline/checkout",process.env.PHARMADEV_OFFLINE_CLOUD_URL??"");
const key=process.env.PHARMADEV_OFFLINE_IMPORT_KEY??"";
if(process.env.PHARMADEV_LOCAL_POSTGRES!=="1"||!["postgres:","postgresql:"].includes(local.protocol)||
   !["127.0.0.1","localhost","[::1]"].includes(local.hostname)||endpoint.protocol!=="https:"||
   endpoint.username||endpoint.password||!/^[-_\w]{43,128}$/.test(key)){
  throw new Error("Configure the loopback PostgreSQL database, HTTPS cloud URL and workstation import key.");
}
const pool=new Pool({connectionString:local.href,max:1,connectionTimeoutMillis:5000});
const code=process.env.PHARMADEV_DISTRIBUTOR_CODE?.trim()||"primary-distributor";
const watch=process.argv.includes("--watch");
let running=true;
process.once("SIGINT",()=>{running=false;});
process.once("SIGTERM",()=>{running=false;});

async function sync(){
  const {rows}=await pool.query(`SELECT q.sale_id AS "saleId",q.actor_id AS actor,q.payload,q.currency,
      to_char(q.recorded_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS recorded
    FROM pharmadev_offline_checkout q JOIN distributors d ON d.id=q.distributor_id
    WHERE d.code=$1 AND (q.state='local' OR (q.state='review' AND q.updated_at<now()-interval '5 minutes'))
    ORDER BY q.recorded_at,q.sale_id LIMIT 50`,[code]);
  for(const sale of rows){
    let response;
    try{
      response=await fetch(endpoint,{method:"POST",redirect:"error",signal:AbortSignal.timeout(12000),
        headers:{authorization:`Bearer ${key}`,"content-type":"application/json"},body:JSON.stringify(sale)});
    }catch{console.log("Cloud unavailable. Local sales remain queued.");return;}
    if(!response.ok){
      console.warn(`Checkout ${sale.saleId} returned HTTP ${response.status}. Its local record is retained.`);
      if(response.status===400||response.status===409){
        await pool.query("UPDATE pharmadev_offline_checkout SET state='review', detail=$2,updated_at=now() WHERE sale_id=$1 AND state<>'posted'",
          [sale.saleId,`Hosted checkout response ${response.status}`]);
        continue;
      }
      return;
    }
    const reply=await response.json();
    if(reply.saleId!==sale.saleId||!["posted","review"].includes(reply.state))throw new Error("Invalid checkout acknowledgment.");
    await pool.query(`UPDATE pharmadev_offline_checkout SET state=$2,
      detail=CASE WHEN $2='review' THEN 'See the hosted Offline sync review.' ELSE NULL END,
      updated_at=now() WHERE sale_id=$1 AND state<>'posted'`,[sale.saleId,reply.state]);
    console.log(`Checkout ${sale.saleId}: ${reply.state}`);
  }
}

try{
  do{
    try{await sync();}catch(error){console.error(error instanceof Error?error.message:"Sync failed.");if(!watch)process.exitCode=1;}
    if(watch&&running)await new Promise(resolve=>setTimeout(resolve,15000));
  }while(watch&&running);
}finally{await pool.end();}
