import { createHmac, timingSafeEqual } from 'node:crypto';

interface RequestLike { method?: string; body?: { initData?: unknown }; }
interface ResponseLike { status(code:number): ResponseLike; json(body:unknown): void; }

export default function handler(req:RequestLike,res:ResponseLike) {
  if(req.method!=='POST')return res.status(405).json({authenticated:false,reason:'method_not_allowed'});
  const botToken=process.env.BOT_TOKEN;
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
    const checkString=[...params.entries()].filter(([key])=>key!=='hash'&&key!=='signature').sort(([a],[b])=>a<b?-1:a>b?1:0).map(([key,value])=>key+'='+value).join('\\n');
    const secret=createHmac('sha256','WebAppData').update(botToken).digest();
    const calculated=createHmac('sha256',secret).update(checkString).digest();
    const supplied=Buffer.from(receivedHash,'hex');
    if(supplied.length!==calculated.length||!timingSafeEqual(supplied,calculated))return res.status(401).json({authenticated:false,reason:'invalid_signature'});
    const rawUser=params.get('user');
    if(!rawUser)return res.status(401).json({authenticated:false,reason:'telegram_user_missing'});
    const user=JSON.parse(rawUser) as Record<string,unknown>;
    if(typeof user.id!=='number'||typeof user.first_name!=='string')return res.status(401).json({authenticated:false,reason:'invalid_telegram_user'});
    return res.status(200).json({authenticated:true,user:{id:user.id,first_name:user.first_name,last_name:typeof user.last_name==='string'?user.last_name:undefined,username:typeof user.username==='string'?user.username:undefined,photo_url:typeof user.photo_url==='string'?user.photo_url:undefined,language_code:typeof user.language_code==='string'?user.language_code:undefined,is_premium:user.is_premium===true}});
  } catch { return res.status(400).json({authenticated:false,reason:'malformed_init_data'}); }
}
