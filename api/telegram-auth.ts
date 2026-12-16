interface RequestLike { method?: string; body?: { initData?: unknown }; }
interface ResponseLike { status(code:number): ResponseLike; json(body:unknown): void; }
const runtimeProcess=(globalThis as typeof globalThis & {process?:{env?:Record<string,string|undefined>}}).process;

export default async function handler(req:RequestLike,res:ResponseLike) {
  if(req.method!=='POST')return res.status(405).json({authenticated:false,reason:'method_not_allowed'});
  const botToken=runtimeProcess?.env?.BOT_TOKEN?.trim();
  if(!botToken)return res.status(503).json({authenticated:false,reason:'telegram_bot_token_not_configured'});
  const initData=req.body?.initData;
  if(typeof initData!=='string'||initData.length===0||initData.length>8192)return res.status(400).json({authenticated:false,reason:'invalid_init_data'});
  try {
    const params=new URLSearchParams(initData);
    const receivedHash=params.get('hash')||'';
    if(!/^[a-f0-9]{64}$/i.test(receivedHash))return res.status(401).json({authenticated:false,reason:'invalid_signature'});
    const authDate=Number(params.get('auth_date'));
    const now=Math.floor(Date.now()/1000);
    if(!Number.isFinite(authDate)||authDate<=0||now-authDate>86400||authDate-now>60)return res.status(401).json({authenticated:false,reason:'expired_init_data'});
    const checkString=[...params.entries()].filter(([key])=>key!=='hash').sort(([a],[b])=>a<b?-1:a>b?1:0).map(([key,value])=>key+'='+value).join('\n');
    const encoder=new TextEncoder();
    // Telegram: secret_key = HMAC_SHA256(key="WebAppData", message=bot_token).
    const initialKey=await crypto.subtle.importKey('raw',encoder.encode('WebAppData'),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    const secret=await crypto.subtle.sign('HMAC',initialKey,encoder.encode(botToken));
    const signingKey=await crypto.subtle.importKey('raw',secret,{name:'HMAC',hash:'SHA-256'},false,['sign']);
    const digest=new Uint8Array(await crypto.subtle.sign('HMAC',signingKey,encoder.encode(checkString)));
    const calculated=[...digest].map(value=>value.toString(16).padStart(2,'0')).join('');
    let mismatch=0;for(let i=0;i<64;i++)mismatch|=calculated.charCodeAt(i)^receivedHash.toLowerCase().charCodeAt(i);
    if(mismatch!==0){
      try {
        const botCheck=await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
        const botData=await botCheck.json() as {ok?:boolean;result?:{username?:string}};
        if(!botCheck.ok||!botData.ok)return res.status(401).json({authenticated:false,reason:'bot_token_rejected_by_telegram'});
        return res.status(401).json({authenticated:false,reason:'invalid_signature_token_valid',bot_username:botData.result?.username||null});
      } catch { return res.status(401).json({authenticated:false,reason:'invalid_signature_token_check_unavailable'}); }
    }
    const rawUser=params.get('user');
    if(!rawUser)return res.status(401).json({authenticated:false,reason:'telegram_user_missing'});
    const user=JSON.parse(rawUser) as Record<string,unknown>;
    if(typeof user.id!=='number'||typeof user.first_name!=='string')return res.status(401).json({authenticated:false,reason:'invalid_telegram_user'});
    return res.status(200).json({authenticated:true,user:{id:user.id,first_name:user.first_name,last_name:typeof user.last_name==='string'?user.last_name:undefined,username:typeof user.username==='string'?user.username:undefined,photo_url:typeof user.photo_url==='string'?user.photo_url:undefined,language_code:typeof user.language_code==='string'?user.language_code:undefined,is_premium:user.is_premium===true}});
  } catch { return res.status(400).json({authenticated:false,reason:'malformed_init_data'}); }
}