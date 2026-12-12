import "server-only";

import { Pool,type QueryConfig } from "pg";

export function localPostgresEnabled(){
  return process.env.PHARMADEV_LOCAL_POSTGRES==="1";
}

export function localDatabaseUrl(){
  const url=new URL(process.env.DATABASE_URL??"");
  if(!["postgres:","postgresql:"].includes(url.protocol)||!["127.0.0.1","localhost","[::1]"].includes(url.hostname))
    throw new Error("The offline service requires a loopback PostgreSQL connection.");
  if(process.env.BETTER_AUTH_URL&&
    !["127.0.0.1","localhost","[::1]"].includes(new URL(process.env.BETTER_AUTH_URL).hostname))
    throw new Error("The offline service must bind to a loopback app origin.");
  return url.href;
}

let pool:Pool|undefined;

function connection(){
  return pool??=new Pool({connectionString:localDatabaseUrl(),max:6,connectionTimeoutMillis:5000});
}

function operationalWrite(query:QueryConfig){
  return /^\s*SELECT pharmadev_checkout_local\(/.test(query.text);
}

function localOnlyWrite(query:QueryConfig){
  return /^\s*(?:SELECT pharmadev_bind_browser\(|DELETE FROM pharmadev_auth_session WHERE)/.test(query.text);
}

async function localTransaction(queries:QueryConfig[],writable:boolean){
  const client=await connection().connect();
  try{
    await client.query(writable?"BEGIN":"BEGIN READ ONLY");
    const results=[];
    for(const query of queries)results.push((await client.query(query)).rows);
    await client.query("COMMIT");
    return results;
  }catch(error){
    await client.query("ROLLBACK").catch(()=>{});
    if(error&&typeof error==="object"&&"code" in error&&error.code==="25006")
      throw Object.assign(new Error("This workflow requires the hosted workspace."),{code:"P0001"});
    throw error;
  }finally{client.release();}
}

function localQuery(strings:TemplateStringsArray,...params:unknown[]){
  const text=strings.reduce((query,part,index)=>query+(index?"$"+index:"")+part,"");
  const query={text,values:params.map(value=>value===undefined?null:value)};
  return {
    query,
    then<T>(resolve:(rows:Record<string,unknown>[])=>T,reject?: (error:unknown)=>never){
      return localTransaction([query],localOnlyWrite(query)).then(([rows])=>resolve(rows),reject);
    },
  };
}

export const localSql=Object.assign(localQuery,{
  transaction(queries:ReturnType<typeof localQuery>[]){
    const statements=queries.map(entry=>entry.query);
    return localTransaction(statements,statements.some(operationalWrite));
  },
});
