Deno.serve(async (req: Request) => {
 const origin=req.headers.get("origin");
 const allowed="https://devcontrol-smart-system.vercel.app";
 const headers={"Content-Type":"application/json","Cache-Control":"no-store","Access-Control-Allow-Origin":allowed,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"content-type, apikey, authorization","Vary":"Origin","X-Content-Type-Options":"nosniff"};
 const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
 if(origin&&origin!==allowed)return reply({error:"forbidden"},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method==="GET")return reply({status:"online",service:"devcontrol"});
 if(req.method!=="POST")return reply({error:"method_not_allowed"},405);
 try{
  if(Number(req.headers.get("content-length")||0)>5100000)return reply({error:"invalid_data"},413);
  const raw=await req.text(); if(raw.length>5100000)return reply({error:"invalid_data"},413);
  const {op,payload,token}=JSON.parse(raw);
  if(!["activate","login","load","save","logout"].includes(op))return reply({error:"invalid_operation"},400);
  const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"); const url=Deno.env.get("SUPABASE_URL");
  if(!key||!url)return reply({error:"unavailable"},503);
  const rpc=op==="activate"?"devcontrol_activate":"devcontrol_private_api";
  const body=op==="activate"?{payload:payload||{}}:{op,payload:payload||{},token:op==="login"?null:token||null};
  const response=await fetch(url+"/rest/v1/rpc/"+rpc,{method:"POST",headers:{"Content-Type":"application/json",apikey:key,Authorization:"Bearer "+key},body:JSON.stringify(body)});
  if(!response.ok)return reply({error:"database_error"},500);
  const result=await response.json();
  if(result?.error)return reply(result,result.error==="rate_limited"?429:["unauthorized","invalid_credentials","invalid_activation"].includes(result.error)?401:400);
  return reply(result);
 }catch{return reply({error:"request_error"},400)}
});