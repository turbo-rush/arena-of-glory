import React, { useEffect, useRef, useState } from 'react';
import type Phaser from 'phaser';
import type { TowerHud } from './game/TowerScene';
import { loadCloudSave, queueCloudSave, subscribeCloudSaveStatus, isLocalCloudSaveNewer, type CloudSaveStatus } from './game/cloudSave';
import { HERO_CLASSES, MONSTERS, BOSSES, type HeroClass, type HeroId, type LootItem } from './game/towerContent';

const initialHud: TowerHud = {
  floor:1,floorName:'ЗАБЫТЫЕ КАТАКОМБЫ',floorSub:'Там, где кости помнят имена',
  hp:100,maxHp:100,xp:0,xpNext:100,level:1,gold:0,kills:0,remaining:4,continueAvailable:false,continueDungeonAvailable:false,
  heroId:'knight',inventory:[],equipped:[],cleared:false,gameOver:false,boss:false,abilityReady:true,souls:0,metaDamage:0,metaVitality:0,dungeonMode:false,dungeonRoom:0,dungeonRooms:0,dungeonTier:'green',dungeonComplete:false
};

function HeroSprite({hero,className=''}:{hero:HeroClass;className?:string}) {
  const c=hero.color, a=hero.accent;
  return <svg className={'hero-sprite '+className} viewBox="0 0 64 80" role="img" aria-label={hero.name} shapeRendering="crispEdges">
    <rect x="22" y="8" width="20" height="18" fill="#080b12"/>
    <rect x="19" y="25" width="26" height="29" fill="#080b12"/>
    <rect x="20" y="53" width="10" height="19" fill="#080b12"/><rect x="35" y="53" width="10" height="19" fill="#080b12"/>
    <rect x="11" y="29" width="10" height="23" fill="#080b12"/><rect x="43" y="29" width="10" height="23" fill="#080b12"/>
    <rect x="23" y="10" width="18" height="15" fill={c}/><rect x="20" y="27" width="24" height="25" fill={c}/>
    <rect x="22" y="54" width="7" height="15" fill={c}/><rect x="36" y="54" width="7" height="15" fill={c}/>
    <rect x="13" y="31" width="6" height="17" fill={c}/><rect x="45" y="31" width="6" height="17" fill={c}/>
    <rect x="23" y="15" width="5" height="3" fill={a}/><rect x="36" y="15" width="5" height="3" fill={a}/>
    <rect x="21" y="70" width="10" height="5" fill="#171c26"/><rect x="35" y="70" width="10" height="5" fill="#171c26"/>
    <rect x="23" y="29" width="18" height="3" fill={a}/>
    {hero.id==='mage'&&<><path d="M15 13 L31 0 L49 13 L44 17 L20 17 Z" fill="#34295f"/><rect x="28" y="3" width="7" height="4" fill={a}/><rect x="53" y="15" width="3" height="52" fill="#6b4c39"/><rect x="49" y="11" width="11" height="8" fill={a}/><rect x="52" y="8" width="5" height="14" fill="#d9c4ff"/></>}
    {hero.id==='knight'&&<><rect x="20" y="7" width="25" height="8" fill="#b9c6d0"/><rect x="24" y="4" width="17" height="4" fill="#e0e5e8"/><rect x="29" y="14" width="5" height="3" fill="#101620"/><rect x="7" y="33" width="12" height="19" fill="#8fa9bb"/><rect x="9" y="36" width="8" height="12" fill={a}/><rect x="52" y="22" width="3" height="43" fill="#c6d3db"/><rect x="48" y="32" width="11" height="3" fill="#c6d3db"/></>}
    {hero.id==='archer'&&<><path d="M10 24 Q-1 40 10 57" fill="none" stroke={a} strokeWidth="3"/><path d="M10 24 L10 57" stroke="#d7c6a2" strokeWidth="1"/><rect x="49" y="31" width="3" height="28" fill="#6b4c39"/><path d="M50 30 L57 24" stroke={a} strokeWidth="2"/><rect x="23" y="28" width="18" height="3" fill="#314b3f"/></>}
    {hero.id==='swordsman'&&<><rect x="53" y="8" width="3" height="60" fill="#dfe7ed"/><rect x="49" y="22" width="11" height="3" fill="#c2a16f"/><rect x="49" y="24" width="3" height="7" fill="#6c4735"/><rect x="19" y="5" width="25" height="4" fill="#302b32"/></>}
    {hero.id==='barbarian'&&<><path d="M16 13 L19 2 L27 9 L36 3 L47 13 Z" fill="#713b31"/><rect x="24" y="5" width="4" height="6" fill={a}/><rect x="37" y="5" width="4" height="6" fill={a}/><rect x="53" y="24" width="4" height="34" fill="#79533b"/><path d="M55 20 L45 14 L47 32 L61 32 L63 17 Z" fill="#aeb4b9"/></>}
    {hero.id==='mercenary'&&<><path d="M18 15 L22 4 L42 4 L47 15 L42 18 L22 18 Z" fill="#252c31"/><rect x="7" y="31" width="3" height="27" fill="#c5c8c4"/><rect x="5" y="29" width="7" height="4" fill={a}/><rect x="55" y="31" width="3" height="27" fill="#c5c8c4"/><rect x="53" y="29" width="7" height="4" fill={a}/><rect x="27" y="34" width="10" height="5" fill="#282d30"/></>}
  </svg>;
}

type AppScreen = 'profile' | 'mode' | 'game';
interface TelegramUser { id:number; first_name:string; last_name?:string; username?:string; photo_url?:string; language_code?:string; is_premium?:boolean; }

declare global { interface Window { Telegram?: { WebApp?: { initData:string; ready:()=>void; expand:()=>void; platform?:string; version?:string; } } } }

function App() {
  const mountRef=useRef<HTMLDivElement>(null);
  const gameRef=useRef<Phaser.Game|null>(null);
  const [hud,setHud]=useState<TowerHud>(initialHud);
  const [selectedHero,setSelectedHero]=useState<HeroId>(()=>{const saved=window.localStorage.getItem('tod-selected-hero');return HERO_CLASSES.some(hero=>hero.id===saved)?saved as HeroId:'knight';});
  const [started,setStarted]=useState(false);
  const [showClasses,setShowClasses]=useState(false);
  const [screen,setScreen]=useState<AppScreen>('profile');
  const [gameMode,setGameMode]=useState<'tower'|'dungeon'>('tower');
  const [telegramUser,setTelegramUser]=useState<TelegramUser|null>(null);
  const [telegramStatus,setTelegramStatus]=useState<'checking'|'connected'|'outside'|'setup-required'|'error'>('checking');
  const [telegramError,setTelegramError]=useState('');
  const [cloudSaveStatus,setCloudSaveStatus]=useState<CloudSaveStatus>('idle');
  const [reward,setReward]=useState<LootItem|null>(null);
  const [joystick,setJoystick]=useState({x:0,y:0});
  const [menu,setMenu]=useState<'none'|'inventory'|'bestiary'|'leaderboard'|'forge'|'dungeons'|'profile'>('none');
  const [profileName,setProfileName]=useState(()=>window.localStorage.getItem('tod-profile-name')||'Путник');
  const [bestFloor,setBestFloor]=useState(()=>Number(window.localStorage.getItem('tod-best')||0));
  const [dungeonTier,setDungeonTier]=useState<'green'|'yellow'|'orange'|'red'|'blue'|'purple'>('green');
  const [gameReady,setGameReady]=useState(false);
  const [gameLoadError,setGameLoadError]=useState(false);

  useEffect(()=>{window.localStorage.setItem('tod-profile-name',profileName.trim().slice(0,20)||'Путник');},[profileName]);
  useEffect(()=>subscribeCloudSaveStatus(setCloudSaveStatus),[]);

  useEffect(()=>{
    const webApp=window.Telegram?.WebApp;
    if(!webApp){setTelegramStatus('outside');return;}
    webApp.ready();webApp.expand();
    if(!webApp.initData){setTelegramStatus('outside');return;}
    let cancelled=false;
    fetch('/api/telegram-auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:webApp.initData})})
      .then(async response=>({response,data:await response.json()}))
      .then(({response,data})=>{
        if(cancelled)return;
        if(response.ok&&data.authenticated&&data.user){
          setTelegramUser(data.user as TelegramUser);setTelegramStatus('connected');
          if(!window.localStorage.getItem('tod-profile-name'))setProfileName(data.user.first_name||'Путник');
          void loadCloudSave().then(remote=>{
            if(!remote){
              // Seed a cloud profile for a newly linked Telegram account.
              queueCloudSave();
              return;
            }
            const profile=remote.profile;
            if(!profile)return;
            const preferLocal=isLocalCloudSaveNewer(remote.updated_at);
            if(preferLocal)queueCloudSave();
            if((!preferLocal||!window.localStorage.getItem('tod-selected-hero'))&&typeof profile.selectedHero==='string'&&HERO_CLASSES.some(item=>item.id===profile.selectedHero)){
              window.localStorage.setItem('tod-selected-hero',profile.selectedHero);setSelectedHero(profile.selectedHero as HeroId);
            }
            if((!preferLocal||!window.localStorage.getItem('tod-profile-name')||window.localStorage.getItem('tod-profile-name')==='Путник')&&typeof profile.profileName==='string'){
              window.localStorage.setItem('tod-profile-name',profile.profileName);setProfileName(profile.profileName);
            }
            const localBest=Number(window.localStorage.getItem('tod-best')||0);
            if(typeof profile.bestFloor==='number'&&profile.bestFloor>localBest){
              window.localStorage.setItem('tod-best',String(profile.bestFloor));setBestFloor(profile.bestFloor);
            }
          }).catch(()=>{});
        }else if(data.reason==='telegram_bot_token_not_configured')setTelegramStatus('setup-required');
        else {const detail=typeof data.reason==='string'?data.reason:`http_${response.status}`;setTelegramError(data.bot_username?`${detail} (@${data.bot_username})`:detail);setTelegramStatus('error');}
      }).catch(error=>{if(!cancelled){setTelegramError(error instanceof Error?error.message:'network_or_invalid_response');setTelegramStatus('error');}});
    return ()=>{cancelled=true;};
  },[]);

  useEffect(()=>{
    if(screen!=='game'||!mountRef.current)return;
    let disposed=false;
    let game:Phaser.Game|null=null;
    const onHud=(next:TowerHud)=>{setHud(next);if(next.cleared){const best=Number(window.localStorage.getItem('tod-best')||0);if(next.floor>best){window.localStorage.setItem('tod-best',String(next.floor));setBestFloor(next.floor);queueCloudSave();}}};
    const onReward=(payload:{reward?:LootItem})=>{if(payload.reward)setReward(payload.reward);};
    void Promise.all([import('phaser'),import('./game/TowerScene')]).then(([phaserModule,sceneModule])=>{
      if(disposed||!mountRef.current)return;
      const PhaserRuntime=phaserModule.default;
      game=new PhaserRuntime.Game({
        type:PhaserRuntime.AUTO,parent:mountRef.current,width:960,height:600,
        backgroundColor:'#111722',pixelArt:true,antialias:false,
        scale:{mode:PhaserRuntime.Scale.FIT,autoCenter:PhaserRuntime.Scale.CENTER_BOTH},
        physics:{default:'arcade',arcade:{debug:false}},
        render:{roundPixels:true,antialias:false},
        scene:[sceneModule.default]
      });
      gameRef.current=game;
      game.events.on('tower:hud',onHud);
      game.events.on('tower:reward',onReward);
      setGameReady(true);
    }).catch(()=>{if(!disposed)setGameLoadError(true);});
    return ()=>{disposed=true;if(game){game.events.off('tower:hud',onHud);game.events.off('tower:reward',onReward);game.destroy(true);}gameRef.current=null;setGameReady(false);};
  },[screen]);

  const emit=(event:string,payload?:unknown)=>gameRef.current?.events.emit(event,payload);
  const startRun=()=>{if(!gameReady)return;setStarted(true);setShowClasses(false);setReward(null);emit('tower:start',selectedHero);};
  const startDungeon=()=>{if(!gameReady)return;setStarted(true);setShowClasses(false);setMenu('none');setReward(null);emit('dungeon:start',{heroId:selectedHero,tier:dungeonTier});};
  const continueDungeon=()=>{if(!gameReady)return;setStarted(true);setShowClasses(false);setMenu('none');setReward(null);emit('dungeon:continue');};
  const chooseHero=(id:HeroId)=>{setSelectedHero(id);};
  const hpPercent=Math.max(0,hud.hp/hud.maxHp*100);
  const xpPercent=Math.max(0,hud.xp/hud.xpNext*100);
  const hero=HERO_CLASSES.find(h=>h.id===(started?hud.heroId:selectedHero))??HERO_CLASSES[1];
  const equippedItems=hud.inventory.filter(item=>hud.equipped.includes(item.id));
  const moveStart=(event:React.PointerEvent<HTMLDivElement>)=>{
    event.currentTarget.setPointerCapture(event.pointerId);
    updateStick(event);
  };
  const updateStick=(event:React.PointerEvent<HTMLDivElement>)=>{
    const rect=event.currentTarget.getBoundingClientRect();
    const dx=event.clientX-(rect.left+rect.width/2),dy=event.clientY-(rect.top+rect.height/2);
    const max=rect.width*0.32,len=Math.hypot(dx,dy)||1,scale=Math.min(1,max/len);
    const x=dx/max*scale,y=dy/max*scale;
    setJoystick({x,y});emit('tower:move',{x,y});
  };
  const moveEnd=()=>{setJoystick({x:0,y:0});emit('tower:move',{x:0,y:0});};
  const useItem=(item:LootItem)=>{
    if(item.kind==='potion'){emit('tower:potion');return;}
    emit('tower:equip',item.id);setReward(null);
  };
  const enterGame=(mode:'tower'|'dungeon')=>{setGameMode(mode);setStarted(false);setMenu('none');setReward(null);setGameReady(false);setScreen('game');};
  const telegramLabel=telegramStatus==='connected'?'TELEGRAM ПОДКЛЮЧЁН':telegramStatus==='setup-required'?'НУЖЕН BOT_TOKEN':telegramStatus==='outside'?'ОТКРОЙ В TELEGRAM':telegramStatus==='checking'?'ПРОВЕРКА TELEGRAM':'ОШИБКА АВТОРИЗАЦИИ';

  if(screen==='profile')return <main className="app-shell entry-shell">
    <header className="topbar"><div className="brand-lockup"><div className="brand-mark">T</div><div><div className="brand-name">TOWER <span>OF DOOM</span></div><div className="brand-kicker">ТВОЯ ЛЕГЕНДА НАЧИНАЕТСЯ ЗДЕСЬ</div></div></div><div className={'telegram-pill '+(telegramStatus==='connected'?'connected':'')}>{telegramStatus==='connected'?'●':'○'} {telegramLabel}</div></header>
    <section className="profile-home">
      <div className="profile-home-heading"><span className="eyebrow">ЛИЧНОЕ ДЕЛО · СЕЗОН I</span><h1>ТВОЙ ПУТЬ<br/><em>НАЧИНАЕТСЯ ЗДЕСЬ</em></h1><p>Выбери героя, сохрани своё имя и отправляйся навстречу испытаниям.</p></div>
      <div className="profile-main-card">
        <div className="profile-avatar-stage">{telegramUser?.photo_url?<img className="telegram-avatar" src={telegramUser.photo_url} alt="Аватар Telegram"/>:<HeroSprite hero={hero} className="profile-home-sprite"/>}<span className="profile-level">LVL {hud.level}</span></div>
        <div className="profile-main-info"><span className="eyebrow">ПЕРСОНАЖ ИГРОКА</span><label className="profile-field">ИМЯ ПУТНИКА<input value={profileName} maxLength={20} onChange={event=>setProfileName(event.target.value)} onBlur={()=>queueCloudSave()} placeholder={telegramUser?.first_name||'Путник'}/></label><h2>{hero.name}</h2><p>{hero.title} · {hero.role}</p><div className="profile-quick-stats"><div><b>{bestFloor||'—'}</b><small>РЕКОРД ЭТАЖА</small></div><div><b>{hud.level}</b><small>УРОВЕНЬ</small></div><div><b>{hud.souls}</b><small>ДУШИ</small></div></div></div>
      </div>
      <div className="profile-class-picker"><div className="profile-section-head"><div><span className="eyebrow">КОЛЛЕКЦИЯ ГЕРОЕВ</span><h2>ВЫБЕРИ СВОЕГО БОЙЦА</h2></div><span>6 КЛАССОВ</span></div><div className="profile-class-grid">{HERO_CLASSES.map(item=><button key={item.id} className={'profile-class-card '+(selectedHero===item.id?'selected':'')} onClick={()=>{setSelectedHero(item.id);window.localStorage.setItem('tod-selected-hero',item.id);queueCloudSave();}} style={{'--hero-color':item.color} as React.CSSProperties}><HeroSprite hero={item}/><span><b>{item.name}</b><small>{item.role}</small></span><i>{selectedHero===item.id?'✓':'+'}</i></button>)}</div></div>
      <div className="profile-home-footer"><div><b>{telegramUser?`Привет, ${telegramUser.first_name}!`:'ПРОФИЛЬ ИГРОКА'}</b><small>{telegramStatus==='connected'?'Аккаунт Telegram подтверждён сервером.':telegramStatus==='setup-required'?'Добавьте BOT_TOKEN в Vercel, чтобы включить проверку аккаунта.':telegramStatus==='error'?`Ошибка проверки: ${telegramError||'unknown_error'}.`:'Локальный профиль сохранён на этом устройстве.'}</small>{telegramStatus==='connected'&&<small role="status" aria-live="polite" style={{display:'block',marginTop:'6px',color:cloudSaveStatus==='error'?'#ff8b82':cloudSaveStatus==='saved'?'#9ed9b0':'#b9c5d4'}}>{cloudSaveStatus==='queued'?'Облачное сохранение в очереди…':cloudSaveStatus==='saving'?'Сохраняем прогресс в облако…':cloudSaveStatus==='saved'?'✓ Прогресс сохранён в облаке':cloudSaveStatus==='error'?'Нет связи с облаком — локальный прогресс сохранён':'Облачная синхронизация подключена'}</small>}</div><button className="primary-button" onClick={()=>setScreen('mode')}>ПЕРЕЙТИ К ВЫБОРУ РЕЖИМА <span>↗</span></button></div>
    </section><footer className="footer-line"><span>© TOWER OF DOOM</span><span>ТВОЯ ИСТОРИЯ · ТВОЙ ВЫБОР</span><span>SEASON I</span></footer>
  </main>;

  if(screen==='mode')return <main className="app-shell entry-shell">
    <header className="topbar"><button className="home-chip" onClick={()=>setScreen('profile')}>← ПРОФИЛЬ</button><div className="brand-lockup"><div className="brand-mark">T</div><div><div className="brand-name">TOWER <span>OF DOOM</span></div><div className="brand-kicker">ВЫБЕРИ СВОЁ ИСПЫТАНИЕ</div></div></div><div className="telegram-pill">{telegramUser?`@${telegramUser.username||telegramUser.first_name}`:'ГОСТЕВОЙ РЕЖИМ'}</div></header>
    <section className="mode-home"><span className="eyebrow">ПУТЬ ПЕРЕД ТОБОЙ</span><h1>КУДА ОТПРАВИМСЯ?</h1><p>Выбери испытание. Каждое путешествие начинается с первого шага.</p><div className="mode-hero-preview"><HeroSprite hero={hero}/><div><b>{profileName||'Путник'}</b><small>{hero.name} · УРОВЕНЬ {hud.level}</small></div></div><div className="mode-grid"><button className="mode-card tower-mode" onClick={()=>enterGame('tower')}><span className="mode-icon">♜</span><b>БАШНЯ</b><small>Бесконечное восхождение, этажи, боссы и добыча.</small><i>НАЧАТЬ ВОСХОЖДЕНИЕ ↗</i></button><button className="mode-card dungeon-mode" onClick={()=>enterGame('dungeon')}><span className="mode-icon">⚿</span><b>ПОДЗЕМЕЛЬЕ</b><small>Экспедиция из нескольких комнат и уникальный артефакт хранителя.</small><label onClick={event=>event.stopPropagation()}>УРОВЕНЬ: <select value={dungeonTier} onChange={event=>setDungeonTier(event.target.value as typeof dungeonTier)}><option value="green">ЗЕЛЁНОЕ</option><option value="yellow">ЖЁЛТОЕ</option><option value="orange">ОРАНЖЕВОЕ</option><option value="red">КРАСНОЕ</option><option value="blue">СИНЕЕ</option><option value="purple">ФИОЛЕТОВОЕ</option></select></label><i>НАЧАТЬ ЭКСПЕДИЦИЮ ↗</i></button></div></section><footer className="footer-line"><span>© TOWER OF DOOM</span><span>ВЫБЕРИ СВОЮ СУДЬБУ</span><span>SEASON I</span></footer>
  </main>;

  return <main className="app-shell">
    <header className="topbar">
      <div className="brand-lockup"><div className="brand-mark">T</div><div><div className="brand-name">TOWER <span>OF DOOM</span></div><div className="brand-kicker">DESCEND INTO DARKNESS · CLIMB THROUGH BLOOD</div></div></div>
      <div className="top-status"><span className="status-dot"></span> СЕЗОН I <i></i><span>ПРОКЛЯТАЯ БАШНЯ</span></div>
      <button className="home-chip" onClick={()=>{setStarted(false);setScreen('profile');setMenu('none');}}>← ПРОФИЛЬ</button><button className="profile-chip" onClick={()=>setMenu(menu==='profile'?'none':'profile')}><span className="profile-avatar">✦</span><span>{profileName.toUpperCase()}</span><b>LVL {hud.level}</b></button>
    </header>

    <section className="hero-strip">
      <div className="floor-title"><span className="eyebrow">ТЕКУЩЕЕ ИСПЫТАНИЕ</span><h1>{started?'ЭТАЖ '+hud.floor:'ВОЙДИ В БАШНЮ'}</h1><p>{started?hud.floorName:'Шесть героев. Тысячи этажей. Ни одного безопасного шага.'}</p></div>
      <div className="tower-progress"><div className="tower-progress-head"><span>ВЫСОТА БАШНИ</span><strong>{started?String(hud.floor).padStart(2,'0'):'—'} <small>ЭТАЖ</small></strong></div><div className="tower-steps"><span className="active"></span><span></span><span></span><span></span><span className={hud.boss?'boss-step':''}></span></div><div className="tower-progress-foot">{started?hud.floorSub:'ПОДНИМИСЬ ВЫШЕ, ЧЕМ СМОГЛИ ОСТАЛЬНЫЕ'}</div></div>
    </section>

    <section className="game-layout">
      <aside className="left-rail">
        <div className="panel hero-card">
          <div className="panel-label">ТВОЙ ГЕРОЙ <span>✦</span></div>
          <div className="hero-portrait" style={{'--hero-color':hero.color} as React.CSSProperties}><HeroSprite hero={hero} className="portrait-sprite"/><span className="portrait-class">{hero.name.toUpperCase()}</span></div>
          <h2>{hero.title}</h2><p className="hero-description">{hero.description}</p>
          <div className="stat-line"><span>ЗДОРОВЬЕ</span><strong>{Math.ceil(hud.hp)} / {hud.maxHp}</strong></div>
          <div className="bar health"><span style={{width:hpPercent+'%'}}></span></div>
          <div className="stat-line"><span>ОПЫТ</span><strong>{hud.xp} / {hud.xpNext}</strong></div>
          <div className="bar experience"><span style={{width:xpPercent+'%'}}></span></div>
          <div className="hero-stats"><div><b>{hero.damage+(hud.level-1)}</b><small>УРОН</small></div><div><b>{hero.speed}</b><small>СКОРОСТЬ</small></div><div><b>{hud.level}</b><small>УРОВЕНЬ</small></div></div>
        </div>
        <div className="panel resources"><div><span className="resource-icon gold">◈</span><span>ЗОЛОТО</span><b>{hud.gold}</b></div><div><span className="resource-icon soul">✧</span><span>ДУШИ</span><b>{hud.souls}</b></div></div>
        <div className="panel nav-panel">
          <button className={menu==='inventory'?'selected':''} onClick={()=>setMenu(menu==='inventory'?'none':'inventory')}><span>▤</span> ИНВЕНТАРЬ <b>{hud.inventory.length}</b></button>
          <button className={menu==='bestiary'?'selected':''} onClick={()=>setMenu(menu==='bestiary'?'none':'bestiary')}><span>♜</span> БЕСТИАРИЙ</button>
          <button className={menu==='forge'?'selected':''} onClick={()=>setMenu(menu==='forge'?'none':'forge')}><span>✧</span> КУЗНИЦА ДУШ</button><button className={menu==='profile'?'selected':''} onClick={()=>setMenu(menu==='profile'?'none':'profile')}><span>♛</span> ПРОФИЛЬ И ДОСТИЖЕНИЯ</button>
        </div>
      </aside>

      <section className="arena-column">
        <div className="arena-topline"><span><i className="live-dot"></i> {started?'ИСПЫТАНИЕ АКТИВНО':'АРЕНА ОЖИДАЕТ ГЕРОЯ'}</span><span>{hud.boss?'⚠ БОСС ЭТАЖА':(started?hud.remaining+' ПРОТИВНИКОВ':'ПЕРВЫЙ ЭТАЖ')}</span></div>
        <div className="arena-frame"><div ref={mountRef} className="game-mount"></div>
          {!started&&<div className="arena-overlay"><div className="rune">✦</div><div className="overlay-kicker">THE TOWER REMEMBERS</div><h2>ПРИМИ СВОЮ СУДЬБУ</h2><p>Выбери героя и начни восхождение.<br/>Башня не прощает ошибок.</p><button className="primary-button" disabled={!gameReady} onClick={gameMode==='tower'?startRun:startDungeon}>{!gameReady?'ЗАГРУЗКА…':gameMode==='tower'?'НАЧАТЬ ВОСХОЖДЕНИЕ':'НАЧАТЬ ЭКСПЕДИЦИЮ'} <span>↗</span></button><button className="text-button" onClick={()=>setScreen('mode')}>← ВЫБРАТЬ ДРУГОЙ РЕЖИМ</button></div>}
          {hud.cleared&&<div className="battle-result"><div className="result-mark">✦</div><span>{hud.dungeonMode?'ЭКСПЕДИЦИЯ · '+hud.dungeonTier.toUpperCase()+' · КОМНАТА '+hud.dungeonRoom+'/'+hud.dungeonRooms:'ЭТАЖ '+hud.floor+' ЗАЧИЩЕН'}</span><h2>{hud.dungeonComplete?'ХРАНИТЕЛЬ ПОВЕРЖЕН':'ПЕРЕДЫШКА ПЕРЕД СЛЕДУЮЩИМ ИСПЫТАНИЕМ'}</h2><div className="floor-breakdown"><div className="floor-hero"><HeroSprite hero={hero}/><div><b>{hero.name}</b><small>{hero.title}</small><small>УРОВЕНЬ {hud.level} · HP {Math.ceil(hud.hp)}/{hud.maxHp}</small></div></div><div className="floor-gear"><b>ЭКИПИРОВКА</b>{equippedItems.length?equippedItems.map(item=><span key={item.id} style={{color:item.color}}>{item.icon} {item.name}</span>):<small>Пока ничего не надето</small>}</div></div><p>{hud.dungeonComplete?'Подземелье завершено. Уникальная награда добавлена в инвентарь, если она ещё не была получена.':'Мир остановлен. Изучи добычу и подготовь героя к следующей комнате.'}</p><div className="floor-actions"><button className="secondary-button" onClick={()=>setMenu('inventory')}>ПЕРСОНАЖ И ИНВЕНТАРЬ</button>{hud.dungeonComplete?<button className="primary-button" onClick={()=>{emit('dungeon:exit');setStarted(false);setReward(null);}}>ЗАВЕРШИТЬ ЭКСПЕДИЦИЮ <span>↗</span></button>:<button className="primary-button" onClick={()=>{setMenu('none');setReward(null);emit('tower:next-floor');}}>{hud.dungeonMode?'ОТКРЫТЬ ДВЕРЬ':'ПОДНЯТЬСЯ ВЫШЕ'} <span>↗</span></button>}</div></div>}
          {hud.gameOver&&<div className="battle-result defeat"><div className="result-mark">☠</div><span>ВОСХОЖДЕНИЕ ОКОНЧЕНО</span><h2>ТЫ ПАЛ</h2><p>Башня забрала ещё одну душу. Попробуй другую тактику.</p><button className="primary-button" onClick={()=>{emit('tower:restart');setReward(null);}}>ПОПРОБОВАТЬ СНОВА <span>↻</span></button></div>}
          {hud.boss&&!hud.cleared&&started&&<div className="boss-warning">⚠ ПРИСУТСТВУЕТ ХРАНИТЕЛЬ ЭТАЖА</div>}
        </div>
        <div className="arena-controls">
          <div className="control-hint"><span>WASD / ↑↓←→</span> ДВИЖЕНИЕ <i></i><span>SPACE</span> АТАКА <i></i><span>SHIFT</span> УКЛОНЕНИЕ</div>
          <div className="mobile-controls">
            <div className="joystick" onPointerDown={moveStart} onPointerMove={e=>{if(e.buttons)updateStick(e);}} onPointerUp={moveEnd} onPointerCancel={moveEnd}><div className="stick-base"><div className="stick-knob" style={{transform:'translate('+joystick.x*25+'px,'+joystick.y*25+'px)'}}></div></div></div>
            <div className="action-buttons"><button className="action-button attack" onPointerDown={e=>{e.preventDefault();emit('tower:attack');}}><b>⚔</b><small>АТАКА</small></button><button className="action-button ability" onPointerDown={e=>{e.preventDefault();emit('tower:ability');}}><b>✦</b><small>НАВЫК</small></button><button className="action-button dodge" onPointerDown={e=>{e.preventDefault();emit('tower:dodge');}}><b>➤</b><small>РЫВОК</small></button><button className="action-button potion" onPointerDown={e=>{e.preventDefault();emit('tower:potion');}}><b>♧</b><small>ЗЕЛЬЕ</small></button></div>
          </div>
        </div>
      </section>

      <aside className="right-rail">
        <button className="dungeon-entry" onClick={()=>setMenu('dungeons')}>⚿ ПОДЗЕМЕЛЬЯ <span>ЭКСПЕДИЦИИ</span></button>
        <div className="panel objective-panel"><div className="panel-label">ЗАДАНИЕ <span>01</span></div><div className="objective-icon">⚔</div><h3>ОЧИСТИТЬ ЭТАЖ</h3><p>Уничтожь всех существ, охраняющих проход наверх.</p><div className="objective-progress"><span style={{width:(hud.remaining===0?'100%':Math.min(92,hud.kills%5*18)+'%')}}></span></div><div className="objective-foot"><span>УБИЙСТВА</span><b>{hud.kills}</b></div></div>
        <div className="panel loot-panel"><div className="panel-label">ПОСЛЕДНЯЯ НАХОДКА <span>✧</span></div>{hud.inventory.length?<div className="loot-preview"><div className="loot-icon" style={{color:hud.inventory[hud.inventory.length-1].color}}>{hud.inventory[hud.inventory.length-1].icon}</div><div><b>{hud.inventory[hud.inventory.length-1].name}</b><small>{hud.inventory[hud.inventory.length-1].rarity}</small></div></div>:<div className="empty-loot"><span>◇</span><p>Сокровища ждут<br/>тех, кто выживет.</p></div>}<button className="text-button" onClick={()=>setMenu('inventory')}>ОТКРЫТЬ ИНВЕНТАРЬ ↗</button></div>
        <div className="panel tower-record"><div className="panel-label">ЛИЧНЫЙ РЕКОРД <span>♛</span></div><strong>{Math.max(bestFloor,started?hud.floor:0)||'—'}</strong><small>МАКСИМАЛЬНЫЙ ЭТАЖ</small><p>Рейтинг станет доступен после подключения серверного профиля.</p></div>
      </aside>
    </section>

    {showClasses&&<div className="modal-backdrop"><div className="class-modal"><div className="modal-eyebrow">ВЫБОР ПУТИ · ШЕСТЬ СУДЕБ</div><h2>КТО ВОЙДЁТ В БАШНЮ?</h2><p className="modal-copy">Выбери класс. Изменить решение во время восхождения нельзя.</p>{gameLoadError&&<p className="modal-copy">Не удалось загрузить игровой движок. Обнови страницу и попробуй снова.</p>}<div className="class-grid">{HERO_CLASSES.map(h=><button key={h.id} className={'class-card '+(selectedHero===h.id?'active':'')} onClick={()=>chooseHero(h.id)} style={{'--hero-color':h.color,'--hero-accent':h.accent} as React.CSSProperties}><div className={'class-art '+h.id}><HeroSprite hero={h}/></div><div className="class-info"><b>{h.name}</b><small>{h.role}</small><p>{h.description}</p><div className="class-bars"><i><span style={{width:(h.hp/160*100)+'%'}}></span></i><i><span style={{width:(h.damage/30*100)+'%'}}></span></i><i><span style={{width:(h.speed/220*100)+'%'}}></span></i></div></div><div className="class-select-mark">{selectedHero===h.id?'✓':'+'}</div></button>)}</div><div className="modal-bottom"><span>✦ ТВОЙ ВЫБОР ОПРЕДЕЛИТ СТИЛЬ БОЯ</span>{hud.continueAvailable&&<button className="text-button" disabled={!gameReady} onClick={()=>{setStarted(true);setShowClasses(false);setReward(null);emit('tower:continue');}}>ПРОДОЛЖИТЬ ВОСХОЖДЕНИЕ ↗</button>}<button className="primary-button" disabled={!gameReady} onClick={startRun}>{gameReady?'НОВОЕ ВОСХОЖДЕНИЕ':gameLoadError?'ОШИБКА ЗАГРУЗКИ':'ЗАГРУЗКА АРЕНЫ…'} <span>{gameReady?'↗':'·'}</span></button></div></div></div>}

    {menu!=='none'&&<div className="side-modal"><div className="side-modal-head"><div><span className="eyebrow">{menu==='profile'?'ЛИЧНОЕ ДЕЛО · ЛОКАЛЬНЫЙ ПРОФИЛЬ':'ХРАНИЛИЩЕ БАШНИ'}</span><h2>{menu==='inventory'?'ИНВЕНТАРЬ':menu==='bestiary'?'БЕСТИАРИЙ':menu==='forge'?'КУЗНИЦА ДУШ':menu==='dungeons'?'ПОДЗЕМЕЛЬЯ':menu==='profile'?'ПРОФИЛЬ И ДОСТИЖЕНИЯ':'ТАБЛИЦА РЕКОРДОВ'}</h2></div><button onClick={()=>setMenu('none')}>×</button></div>{menu==='inventory'?<div className="inventory-list">{(['graveguard','stormhunt','voidfang'] as const).map(setId=>{const pieces=hud.inventory.filter(item=>item.setId===setId);if(!pieces.length)return null;const equippedCount=new Set(pieces.filter(item=>hud.equipped.includes(item.id)).map(item=>item.setPieceId??item.id)).size;const setName=pieces[0].setName??'Комплект';const bonus=setId==='graveguard'?'+30 HP за 2 предмета · +18 HP за 3':setId==='stormhunt'?'+10 урона за 2 · +10% крит. за 3':'+8% крит. за 2 · +15 урона за 3';return <div className="inventory-item set-progress" key={setId}><span className="item-icon">✧</span><div><b>{setName} · {equippedCount}/3</b><small>ПРОГРЕСС КОМПЛЕКТА</small><p>{bonus}</p><div className="set-pieces">{[0,1,2].map(n=><i key={n} className={n<equippedCount?'filled':''}></i>)}</div></div></div>;})}{hud.inventory.length?hud.inventory.map(item=><div className="inventory-item" key={item.id}><span className="item-icon" style={{color:item.color}}>{item.icon}</span><div><b>{item.name}{(item.upgradeLevel??0)>0?' +'+item.upgradeLevel:''}</b><small>{item.rarity} · {item.kind==='weapon'?'ОРУЖИЕ':item.kind==='armor'?'БРОНЯ':item.kind==='potion'?'ЗЕЛЬЕ':'АРТЕФАКТ'} · СИЛА {item.power}</small><p>{item.description}</p></div><div className="item-actions"><button onClick={()=>useItem(item)}>{item.kind==='potion'?'ИСПОЛЬЗОВАТЬ':hud.equipped.includes(item.id)?'ЭКИПИРОВАНО':'ЭКИПИРОВАТЬ'}</button>{item.kind!=='potion'&&<button disabled={!hud.cleared||(item.upgradeLevel??0)>=5||hud.gold<100+(item.upgradeLevel??0)*80} onClick={()=>emit('tower:upgrade-item',item.id)}>УСИЛИТЬ · {100+(item.upgradeLevel??0)*80}</button>}</div></div>):<p className="empty-state">Пока пусто. Очисти первый этаж, чтобы получить первую награду.</p>}</div>:menu==='bestiary'?<div className="inventory-list">{[...MONSTERS,...BOSSES].map(enemy=><div className="inventory-item" key={enemy.id}><span className="item-icon monster-icon">{enemy.boss?'♛':enemy.ranged?'✦':'☠'}</span><div><b>{enemy.name}</b><small>{enemy.boss?'БОСС':enemy.ranged?'ДАЛЬНИЙ БОЙ':'МОНСТР'} · {enemy.hp} HP</small><p>Урон: {enemy.damage} · Скорость: {enemy.speed} · Опыт: {enemy.xp}{enemy.ranged?' · Атакует на расстоянии.':''}</p></div></div>)}</div>:menu==='forge'?<div className="forge-list"><div className="forge-balance"><span>✧</span><div><small>ДОСТУПНО ДУШ</small><b>{hud.souls}</b></div></div><div className="forge-upgrade"><div className="forge-icon">⚔</div><div><b>ЗАКАЛКА КЛИНКА</b><small>Постоянно увеличивает урон на +1.</small><em>УРОВЕНЬ {hud.metaDamage}</em></div><button disabled={hud.souls<30+hud.metaDamage*25} onClick={()=>emit('tower:meta-upgrade','damage')}>УЛУЧШИТЬ · {30+hud.metaDamage*25}</button></div><div className="forge-upgrade"><div className="forge-icon">♥</div><div><b>КРЕПОСТЬ ДУШИ</b><small>Постоянно увеличивает здоровье на +12.</small><em>УРОВЕНЬ {hud.metaVitality}</em></div><button disabled={hud.souls<30+hud.metaVitality*25} onClick={()=>emit('tower:meta-upgrade','vitality')}>УЛУЧШИТЬ · {30+hud.metaVitality*25}</button></div><p className="empty-state">Души сохраняются после поражения. Улучшения действуют во всех следующих восхождениях.</p></div>:menu==='dungeons'?<div className="dungeon-panel">
  <p>Выбери экспедицию. Каждая состоит из нескольких боевых комнат; последняя заканчивается битвой с хранителем.</p>
  <div className="dungeon-tier-list">
    {([{id:'green',name:'ЗЕЛЁНОЕ',desc:'4 комнаты · стартовая сложность'},{id:'yellow',name:'ЖЁЛТОЕ',desc:'5 комнат · усиленные враги'},{id:'orange',name:'ОРАНЖЕВОЕ',desc:'5 комнат · элитные враги'},{id:'red',name:'КРАСНОЕ',desc:'6 комнат · опасный хранитель'},{id:'blue',name:'СИНЕЕ',desc:'6 комнат · особая экспедиция'},{id:'purple',name:'ФИОЛЕТОВОЕ',desc:'7 комнат · высшая сложность'}] as const).map(tier=><button key={tier.id} className={'dungeon-tier '+tier.id+(dungeonTier===tier.id?' selected':'')} onClick={()=>setDungeonTier(tier.id)}><b>{tier.name}</b><small>{tier.desc}</small></button>)}
  </div>
  {hud.continueDungeonAvailable&&<button className="secondary-button dungeon-start" onClick={continueDungeon}>ПРОДОЛЖИТЬ ЭКСПЕДИЦИЮ · КОМНАТА СОХРАНЕНА <span>↗</span></button>}
  <button className="primary-button dungeon-start" onClick={startDungeon}>НАЧАТЬ НОВУЮ ЭКСПЕДИЦИЮ <span>↗</span></button>
  <small className="dungeon-note">Прогресс фиксируется после каждой комнаты и синхронизируется с Telegram-аккаунтом.</small>
</div>:menu==='profile'?<div className="profile-panel"><label className="profile-field">ИМЯ ПУТНИКА<input value={profileName} maxLength={20} onChange={event=>setProfileName(event.target.value)} onBlur={()=>queueCloudSave()} placeholder="Путник" /></label><div className="profile-stats"><div><b>{Math.max(bestFloor,started?hud.floor:0)}</b><small>РЕКОРД ЭТАЖА</small></div><div><b>{hud.level}</b><small>УРОВЕНЬ</small></div><div><b>{hud.kills}</b><small>УБИЙСТВА В ЗАБЕГЕ</small></div><div><b>{hud.gold}</b><small>ЗОЛОТО СЕЙЧАС</small></div></div><h3>ДОСТИЖЕНИЯ</h3><div className="achievement-list">{[{id:'first-five',name:'Первые шаги',desc:'Достичь 5-го этажа',ok:bestFloor>=5},{id:'tower-ten',name:'Выше страха',desc:'Достичь 10-го этажа',ok:bestFloor>=10},{id:'level-ten',name:'Закалённый',desc:'Получить 10-й уровень',ok:hud.level>=10},{id:'artifact-one',name:'След хранителя',desc:'Получить артефакт подземелья',ok:hud.inventory.some(item=>item.kind==='artifact')},{id:'artifact-six',name:'Собиратель реликвий',desc:'Собрать все 6 уникальных артефактов',ok:new Set(hud.inventory.filter(item=>item.kind==='artifact').map(item=>item.id)).size>=6}] .map(item=><div className={'achievement '+(item.ok?'unlocked':'')} key={item.id}><span>{item.ok?'✦':'◇'}</span><div><b>{item.name}</b><small>{item.desc}</small></div><strong>{item.ok?'ОТКРЫТО':'ЗАКРЫТО'}</strong></div>)}</div><h3>КОЛЛЕКЦИЯ ГЕРОЕВ</h3><div className="profile-heroes">{HERO_CLASSES.map(item=><div className={'profile-hero '+(item.id===hud.heroId?'current':'')} key={item.id} style={{'--hero-color':item.color} as React.CSSProperties}><HeroSprite hero={item}/><span><b>{item.name}</b><small>{item.id===hud.heroId?'ТЕКУЩИЙ ГЕРОЙ':'КЛАСС ДОСТУПЕН'}</small></span></div>)}</div><div className="telegram-status"><b>TELEGRAM</b><span>{telegramStatus==='connected'?'АККАУНТ ПОДТВЕРЖДЁН':telegramStatus==='checking'?'ПРОВЕРКА…':telegramStatus==='outside'?'ГОСТЕВОЙ РЕЖИМ':telegramStatus==='setup-required'?'ТРЕБУЕТСЯ НАСТРОЙКА':'ОШИБКА ПОДКЛЮЧЕНИЯ'}</span><p>{telegramStatus==='connected'?`Подключён: ${telegramUser?.username?'@'+telegramUser.username:telegramUser?.first_name||'игрок'}. Фото профиля получено из Telegram. Облачные сохранения синхронизируются с вашим Telegram-аккаунтом. Покупки за Stars подключим отдельным этапом.`:telegramStatus==='error'?`Не удалось подтвердить Telegram: ${telegramError||'неизвестная ошибка'}.`:'Открой игру через Telegram Mini App, чтобы подключить аккаунт.'}</p></div></div>:<div className="leaderboard-list"><div className="leaderboard-row"><b>01</b><span>Локальный рекорд</span><strong>{bestFloor||'—'} этаж</strong></div><p className="empty-state">Глобальный рейтинг появится после подключения серверных профилей.</p></div>}</div>}

    {reward&&<div className="reward-toast"><span className="reward-icon" style={{color:reward.color}}>{reward.icon}</span><div><small>ПОЛУЧЕНА НАГРАДА · {reward.rarity.toUpperCase()}</small><b>{reward.name}</b><p>{reward.description}</p></div><button onClick={()=>setReward(null)}>×</button></div>}
    <footer className="footer-line"><span>© TOWER OF DOOM</span><span>НЕ ДОВЕРЯЙ ТИШИНЕ</span><span>ОДИНОЧНОЕ ВОСХОЖДЕНИЕ · BUILD 0.2</span></footer>
  </main>;
}

export default App;