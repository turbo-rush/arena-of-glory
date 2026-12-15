import React, { useEffect, useRef, useState } from 'react';
import Phaser from 'phaser';
import TowerScene, { type TowerHud } from './game/TowerScene';
import { HERO_CLASSES, type HeroId, type LootItem } from './game/towerContent';

const initialHud: TowerHud = {
  floor:1,floorName:'ЗАБЫТЫЕ КАТАКОМБЫ',floorSub:'Там, где кости помнят имена',
  hp:100,maxHp:100,xp:0,xpNext:100,level:1,gold:0,kills:0,remaining:4,
  heroId:'knight',inventory:[],equipped:[],cleared:false,gameOver:false,boss:false,abilityReady:true,souls:0,metaDamage:0,metaVitality:0
};

function App() {
  const mountRef=useRef<HTMLDivElement>(null);
  const gameRef=useRef<Phaser.Game|null>(null);
  const [hud,setHud]=useState<TowerHud>(initialHud);
  const [selectedHero,setSelectedHero]=useState<HeroId>('knight');
  const [started,setStarted]=useState(false);
  const [showClasses,setShowClasses]=useState(true);
  const [reward,setReward]=useState<LootItem|null>(null);
  const [joystick,setJoystick]=useState({x:0,y:0});
  const [menu,setMenu]=useState<'none'|'inventory'|'bestiary'|'leaderboard'|'forge'>('none');

  useEffect(()=>{
    if(!mountRef.current)return;
    const game=new Phaser.Game({
      type:Phaser.AUTO,parent:mountRef.current,width:960,height:600,
      backgroundColor:'#111722',pixelArt:true,antialias:false,
      scale:{mode:Phaser.Scale.FIT,autoCenter:Phaser.Scale.CENTER_BOTH},
      physics:{default:'arcade',arcade:{debug:false}},
      render:{roundPixels:true,antialias:false},
      scene:[TowerScene]
    });
    gameRef.current=game;
    const onHud=(next:TowerHud)=>{setHud(next);if(next.cleared){const best=Number(window.localStorage.getItem('tod-best')||0);if(next.floor>best)window.localStorage.setItem('tod-best',String(next.floor));}};
    const onReward=(payload:{reward?:LootItem})=>{if(payload.reward)setReward(payload.reward);};
    game.events.on('tower:hud',onHud);
    game.events.on('tower:reward',onReward);
    return ()=>{game.events.off('tower:hud',onHud);game.events.off('tower:reward',onReward);game.destroy(true);gameRef.current=null;};
  },[]);

  const emit=(event:string,payload?:unknown)=>gameRef.current?.events.emit(event,payload);
  const startRun=()=>{setStarted(true);setShowClasses(false);setReward(null);emit('tower:start',selectedHero);};
  const chooseHero=(id:HeroId)=>{setSelectedHero(id);};
  const hpPercent=Math.max(0,hud.hp/hud.maxHp*100);
  const xpPercent=Math.max(0,hud.xp/hud.xpNext*100);
  const hero=HERO_CLASSES.find(h=>h.id===hud.heroId)??HERO_CLASSES[1];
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

  return <main className="app-shell">
    <header className="topbar">
      <div className="brand-lockup"><div className="brand-mark">T</div><div><div className="brand-name">TOWER <span>OF DOOM</span></div><div className="brand-kicker">DESCEND INTO DARKNESS · CLIMB THROUGH BLOOD</div></div></div>
      <div className="top-status"><span className="status-dot"></span> СЕЗОН I <i></i><span>ПРОКЛЯТАЯ БАШНЯ</span></div>
      <button className="profile-chip" onClick={()=>setMenu(menu==='leaderboard'?'none':'leaderboard')}><span className="profile-avatar">✦</span><span>ПУТНИК</span><b>LVL {hud.level}</b></button>
    </header>

    <section className="hero-strip">
      <div className="floor-title"><span className="eyebrow">ТЕКУЩЕЕ ИСПЫТАНИЕ</span><h1>{started?'ЭТАЖ '+hud.floor:'ВОЙДИ В БАШНЮ'}</h1><p>{started?hud.floorName:'Шесть героев. Тысячи этажей. Ни одного безопасного шага.'}</p></div>
      <div className="tower-progress"><div className="tower-progress-head"><span>ВЫСОТА БАШНИ</span><strong>{started?String(hud.floor).padStart(2,'0'):'—'} <small>ЭТАЖ</small></strong></div><div className="tower-steps"><span className="active"></span><span></span><span></span><span></span><span className={hud.boss?'boss-step':''}></span></div><div className="tower-progress-foot">{started?hud.floorSub:'ПОДНИМИСЬ ВЫШЕ, ЧЕМ СМОГЛИ ОСТАЛЬНЫЕ'}</div></div>
    </section>

    <section className="game-layout">
      <aside className="left-rail">
        <div className="panel hero-card">
          <div className="panel-label">ТВОЙ ГЕРОЙ <span>✦</span></div>
          <div className="hero-portrait" style={{'--hero-color':hero.color} as React.CSSProperties}><div className={'portrait-silhouette '+hero.id}></div><span className="portrait-class">{hero.name.toUpperCase()}</span></div>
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
          <button className={menu==='forge'?'selected':''} onClick={()=>setMenu(menu==='forge'?'none':'forge')}><span>✧</span> КУЗНИЦА ДУШ</button><button className={menu==='leaderboard'?'selected':''} onClick={()=>setMenu(menu==='leaderboard'?'none':'leaderboard')}><span>♛</span> РЕЙТИНГ</button>
        </div>
      </aside>

      <section className="arena-column">
        <div className="arena-topline"><span><i className="live-dot"></i> {started?'ИСПЫТАНИЕ АКТИВНО':'АРЕНА ОЖИДАЕТ ГЕРОЯ'}</span><span>{hud.boss?'⚠ БОСС ЭТАЖА':(started?hud.remaining+' ПРОТИВНИКОВ':'ПЕРВЫЙ ЭТАЖ')}</span></div>
        <div className="arena-frame"><div ref={mountRef} className="game-mount"></div>
          {!started&&<div className="arena-overlay"><div className="rune">✦</div><div className="overlay-kicker">THE TOWER REMEMBERS</div><h2>ПРИМИ СВОЮ СУДЬБУ</h2><p>Выбери героя и начни восхождение.<br/>Башня не прощает ошибок.</p><button className="primary-button" onClick={()=>setShowClasses(true)}>ВЫБРАТЬ ГЕРОЯ <span>↗</span></button></div>}
          {hud.cleared&&<div className="battle-result"><div className="result-mark">✦</div><span>ЭТАЖ {hud.floor} ЗАЧИЩЕН</span><h2>ТЫ ВЫЖИЛ</h2><p>Награда добавлена в инвентарь. Следующий этаж будет опаснее.</p><button className="primary-button" onClick={()=>{setReward(null);emit('tower:next-floor');}}>ПОДНЯТЬСЯ ВЫШЕ <span>↗</span></button></div>}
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
        <div className="panel objective-panel"><div className="panel-label">ЗАДАНИЕ <span>01</span></div><div className="objective-icon">⚔</div><h3>ОЧИСТИТЬ ЭТАЖ</h3><p>Уничтожь всех существ, охраняющих проход наверх.</p><div className="objective-progress"><span style={{width:(hud.remaining===0?'100%':Math.min(92,hud.kills%5*18)+'%')}}></span></div><div className="objective-foot"><span>УБИЙСТВА</span><b>{hud.kills}</b></div></div>
        <div className="panel loot-panel"><div className="panel-label">ПОСЛЕДНЯЯ НАХОДКА <span>✧</span></div>{hud.inventory.length?<div className="loot-preview"><div className="loot-icon" style={{color:hud.inventory[hud.inventory.length-1].color}}>{hud.inventory[hud.inventory.length-1].icon}</div><div><b>{hud.inventory[hud.inventory.length-1].name}</b><small>{hud.inventory[hud.inventory.length-1].rarity}</small></div></div>:<div className="empty-loot"><span>◇</span><p>Сокровища ждут<br/>тех, кто выживет.</p></div>}<button className="text-button" onClick={()=>setMenu('inventory')}>ОТКРЫТЬ ИНВЕНТАРЬ ↗</button></div>
        <div className="panel tower-record"><div className="panel-label">ЛИЧНЫЙ РЕКОРД <span>♛</span></div><strong>{started?Math.max(hud.floor,Number(localStorage.getItem('tod-best')||0)):'—'}</strong><small>МАКСИМАЛЬНЫЙ ЭТАЖ</small><p>Рейтинг станет доступен после подключения серверного профиля.</p></div>
      </aside>
    </section>

    {showClasses&&<div className="modal-backdrop"><div className="class-modal"><div className="modal-eyebrow">ВЫБОР ПУТИ · ШЕСТЬ СУДЕБ</div><h2>КТО ВОЙДЁТ В БАШНЮ?</h2><p className="modal-copy">Выбери класс. Изменить решение во время восхождения нельзя.</p><div className="class-grid">{HERO_CLASSES.map(h=><button key={h.id} className={'class-card '+(selectedHero===h.id?'active':'')} onClick={()=>chooseHero(h.id)} style={{'--hero-color':h.color,'--hero-accent':h.accent} as React.CSSProperties}><div className={'class-art '+h.id}><span>{h.symbol}</span></div><div className="class-info"><b>{h.name}</b><small>{h.role}</small><p>{h.description}</p><div className="class-bars"><i><span style={{width:(h.hp/160*100)+'%'}}></span></i><i><span style={{width:(h.damage/30*100)+'%'}}></span></i><i><span style={{width:(h.speed/220*100)+'%'}}></span></i></div></div><div className="class-select-mark">{selectedHero===h.id?'✓':'+'}</div></button>)}</div><div className="modal-bottom"><span>✦ ТВОЙ ВЫБОР ОПРЕДЕЛИТ СТИЛЬ БОЯ</span><button className="primary-button" onClick={startRun}>ВОЙТИ В БАШНЮ <span>↗</span></button></div></div></div>}

    {menu!=='none'&&<div className="side-modal"><div className="side-modal-head"><div><span className="eyebrow">ХРАНИЛИЩЕ БАШНИ</span><h2>{menu==='inventory'?'ИНВЕНТАРЬ':menu==='bestiary'?'БЕСТИАРИЙ':menu==='forge'?'КУЗНИЦА ДУШ':'ТАБЛИЦА РЕКОРДОВ'}</h2></div><button onClick={()=>setMenu('none')}>×</button></div>{menu==='inventory'?<div className="inventory-list">{hud.inventory.length?hud.inventory.map(item=><div className="inventory-item" key={item.id}><span className="item-icon" style={{color:item.color}}>{item.icon}</span><div><b>{item.name}</b><small>{item.rarity} · {item.kind==='weapon'?'ОРУЖИЕ':item.kind==='armor'?'БРОНЯ':item.kind==='potion'?'ЗЕЛЬЕ':'АРТЕФАКТ'}</small><p>{item.description}</p></div><button onClick={()=>useItem(item)}>{item.kind==='potion'?'ИСПОЛЬЗОВАТЬ':hud.equipped.includes(item.id)?'ЭКИПИРОВАНО':'ЭКИПИРОВАТЬ'}</button></div>):<p className="empty-state">Пока пусто. Очисти первый этаж, чтобы получить первую награду.</p>}</div>:menu==='bestiary'?<div className="inventory-list">{['Костяной страж','Пещерный гоблин','Культист пепла','Чёрная вдова','Проклятый дух','Повелитель костей','Пожиратель душ','Король Бездны'].map((name,i)=><div className="inventory-item" key={name}><span className="item-icon monster-icon">{['☠','♟','✦','♧','◉','♜','◈','♛'][i]}</span><div><b>{name}</b><small>{i>4?'БОСС':'МОНСТР'} · {i<5?'ОБЫЧНЫЙ':'ЛЕГЕНДАРНЫЙ'}</small><p>{i<5?'Обитатель нижних ярусов Башни. Изучай дистанцию и момент атаки.':'Хранитель, чьи атаки меняют ход сражения.'}</p></div></div>)}</div>:menu==='forge'?<div className="forge-list"><div className="forge-balance"><span>✧</span><div><small>ДОСТУПНО ДУШ</small><b>{hud.souls}</b></div></div><div className="forge-upgrade"><div className="forge-icon">⚔</div><div><b>ЗАКАЛКА КЛИНКА</b><small>Постоянно увеличивает урон на +1.</small><em>УРОВЕНЬ {hud.metaDamage}</em></div><button disabled={hud.souls<30+hud.metaDamage*25} onClick={()=>emit('tower:meta-upgrade','damage')}>УЛУЧШИТЬ · {30+hud.metaDamage*25}</button></div><div className="forge-upgrade"><div className="forge-icon">♥</div><div><b>КРЕПОСТЬ ДУШИ</b><small>Постоянно увеличивает здоровье на +12.</small><em>УРОВЕНЬ {hud.metaVitality}</em></div><button disabled={hud.souls<30+hud.metaVitality*25} onClick={()=>emit('tower:meta-upgrade','vitality')}>УЛУЧШИТЬ · {30+hud.metaVitality*25}</button></div><p className="empty-state">Души сохраняются после поражения. Улучшения действуют во всех следующих восхождениях.</p></div>:<div className="leaderboard-list"><div className="leaderboard-row"><b>01</b><span>Ты — Путник</span><strong>{started?hud.floor:'—'} этаж</strong></div><p className="empty-state">Глобальный рейтинг появится после подключения серверных профилей. Локальный рекорд сохраняется на этом устройстве.</p></div>}</div>}

    {reward&&<div className="reward-toast"><span className="reward-icon" style={{color:reward.color}}>{reward.icon}</span><div><small>ПОЛУЧЕНА НАГРАДА · {reward.rarity.toUpperCase()}</small><b>{reward.name}</b><p>{reward.description}</p></div><button onClick={()=>setReward(null)}>×</button></div>}
    <footer className="footer-line"><span>© TOWER OF DOOM</span><span>НЕ ДОВЕРЯЙ ТИШИНЕ</span><span>ОДИНОЧНОЕ ВОСХОЖДЕНИЕ · BUILD 0.2</span></footer>
  </main>;
}

export default App;