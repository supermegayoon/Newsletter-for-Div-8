// Public, read-only daily publication health check.
// A cron HTTP 202 means accepted, NOT published; verify publication-current.json here.
const O=process.env.GITHUB_OWNER||"supermegayoon";
const R=process.env.GITHUB_REPO||"Newsletter-for-Div-8";
const B=process.env.GITHUB_BRANCH||"main";
async function g(path){
 const headers={Accept:"application/vnd.github+json"};
 if(process.env.GITHUB_TOKEN)headers.Authorization="Bearer "+process.env.GITHUB_TOKEN;
 const r=await fetch("https://api.github.com/repos/"+O+"/"+R+"/contents/"+path+"?ref="+encodeURIComponent(B),{headers});
 if(!r.ok)throw Error(path+": GitHub "+r.status);
 const j=await r.json();
 return JSON.parse(Buffer.from(String(j.content||"").replace(/\n/g,""),"base64").toString("utf8"));
}
function kstDate(){
 return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Seoul",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
}
function kstMeta(){
 const parts=new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Seoul",weekday:"short",hour:"2-digit",minute:"2-digit",hour12:false}).formatToParts(new Date());
 return Object.fromEntries(parts.map(x=>[x.type,x.value]));
}
module.exports=async function(req,res){
 res.setHeader("Cache-Control","no-store");
 if(req.method!=="GET")return res.status(405).json({ok:false,error:"Method not allowed"});
 try{
  const [p,m,n,a,c]=await Promise.all(["publication-current.json","market-current.json","news-current.json","ai-current.json","competitor-current.json"].map(g));
  const date=p?.issueDateKST;
  const checks={
   publication:p?.status==="PUBLISHED"&&p?.ok===true,
   market:m?.snapshotDateKST===date,
   news:n?.generatedDateKST===date,
   ai:a?.generatedDateKST===date,
   competitors:c?.generatedDateKST===date,
   aiUsesCompetitors:a?.usesCompetitorIntelligence===true,
   aiCompetitorDate:a?.competitorDateKST===date
  };
  const mKst=kstMeta();
  const nowMinutes=Number(mKst.hour)*60+Number(mKst.minute);
  const needsToday=mKst.weekday!=="Sat"&&mKst.weekday!=="Sun"&&nowMinutes>=8*60+15;
  const fresh=!needsToday||date===kstDate();
  const consistent=Object.values(checks).every(Boolean);
  const aiQuality=a?.refreshStatus==="VERIFIED"?"GEMINI_VERIFIED":a?.refreshStatus==="RULE_FALLBACK"?"RULE_FALLBACK":"UNKNOWN";
  return res.status(200).json({
   ok:consistent&&fresh,
   status:!consistent?"INCONSISTENT":!fresh?"STALE_PUBLICATION":aiQuality==="GEMINI_VERIFIED"?"HEALTHY":"PUBLISHED_WITH_AI_FALLBACK",
   issueDateKST:date,issueNumber:p?.issueNumber,publishedAt:p?.publishedAt,
   checkedDateKST:kstDate(),freshToday:date===kstDate(),checks,
   newsCount:n?.items?.length||0,
   aiQuality,aiFallbackReason:a?.fallbackReason||null,
   competitorBuyers:(c?.buyers||[]).map(b=>({buyer:b.buyer,signals:b.competitors?.length||0}))
  });
 }catch(e){
  console.error("[health]",e);
  return res.status(503).json({ok:false,status:"HEALTH_CHECK_FAILED",error:e?.message||"Health check failed"});
 }
};
