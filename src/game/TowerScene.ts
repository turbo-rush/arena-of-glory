import Phaser from 'phaser';
import { HERO_CLASSES, BOSSES, monsterForFloor, bossForFloor, rollLoot, type HeroId, type HeroClass, type MonsterDef, type LootItem } from './towerContent';
import { loadCloudSave, queueCloudSave, isLocalCloudSaveNewer } from './cloudSave';

interface EnemyState {
  sprite: Phaser.Physics.Arcade.Sprite;
  def: MonsterDef;
  hp: number;
  maxHp: number;
  nextAttack: number;
  nextPoison: number;
  phase: number;
  specialReadyAt: number;
  eliteReadyAt: number;
  healthBg: Phaser.GameObjects.Rectangle;
  healthFill: Phaser.GameObjects.Rectangle;
  healthBarWidth: number;
}

interface Projectile {
  shape: Phaser.GameObjects.Arc;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  damage: number;
}

interface TreasureCache {
  x: number;
  y: number;
  opened: boolean;
  glow: Phaser.GameObjects.Arc;
  base: Phaser.GameObjects.Rectangle;
  lid: Phaser.GameObjects.Rectangle;
}

interface FloorTrap {
  x: number;
  y: number;
  ring: Phaser.GameObjects.Arc;
  nextTrigger: number;
}

interface SecretGate {
  x: number;
  y: number;
  ring: Phaser.GameObjects.Arc;
  core: Phaser.GameObjects.Arc;
  opened: boolean;
}

interface SavedRun {
  version: 1;
  heroId: HeroId;
  floor: number;
  hp: number;
  maxHp: number;
  xp: number;
  xpNext: number;
  level: number;
  gold: number;
  kills: number;
  damageBonus: number;
  hpBonus: number;
  critBonus: number;
  attackCount: number;
  lastVowReady: boolean;
  inventory: LootItem[];
  equipped: string[];
  setBonusTiers: Record<string,number>;
  metaDamage: number;
  metaVitality: number;
}

interface DungeonCheckpoint {
  version: 1;
  tier: 'green'|'yellow'|'orange'|'red'|'blue'|'purple';
  room: number;
  rooms: number;
  run: SavedRun;
}

export interface TowerHud {
  floor: number;
  floorName: string;
  floorSub: string;
  hp: number;
  maxHp: number;
  xp: number;
  xpNext: number;
  level: number;
  gold: number;
  kills: number;
  remaining: number;
  heroId: HeroId;
  inventory: LootItem[];
  equipped: string[];
  cleared: boolean;
  gameOver: boolean;
  boss: boolean;
  abilityReady: boolean;
  souls: number;
  metaDamage: number;
  metaVitality: number;
  continueAvailable: boolean;
  continueDungeonAvailable: boolean;
  dungeonMode: boolean;
  dungeonRoom: number;
  dungeonRooms: number;
  dungeonTier: 'green'|'yellow'|'orange'|'red'|'blue'|'purple';
  dungeonComplete: boolean;
}

export default class TowerScene extends Phaser.Scene {
  private heroDef!: HeroClass;
  private heroId: HeroId = 'knight';
  private player!: Phaser.Physics.Arcade.Sprite;
  private wallGroup!: Phaser.Physics.Arcade.StaticGroup;
  private obstaclePoints: {x:number;y:number}[] = [];
  private enemies: EnemyState[] = [];
  private projectiles: Projectile[] = [];
  private caches: TreasureCache[] = [];
  private traps: FloorTrap[] = [];
  private secretGate: SecretGate | null = null;
  private secretTrialActive = false;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private moveVector = { x: 0, y: 0 };
  private floor = 1;
  private hp = 100;
  private maxHp = 100;
  private xp = 0;
  private xpNext = 100;
  private level = 1;
  private gold = 0;
  private kills = 0;
  private meta = { souls:0, damage:0, vitality:0 };
  private deathRewarded = false;
  private damageBonus = 0;
  private hpBonus = 0;
  private critBonus = 0;
  private attackCount = 0;
  private lastVowReady = true;
  private inventory: LootItem[] = [];
  private equipped: string[] = [];
  private setBonusTiers: Record<string,number> = {};
  private attackReadyAt = 0;
  private abilityReadyAt = 0;
  private dodgeReadyAt = 0;
  private invulnerableUntil = 0;
  private shieldUntil = 0;
  private cleared = false;
  private gameOver = false;
  private bossFloor = false;
  private dungeonMode = false;
  private dungeonTier: 'green'|'yellow'|'orange'|'red'|'blue'|'purple' = 'green';
  private dungeonRoom = 0;
  private dungeonRooms = 0;
  private dungeonComplete = false;
  private dungeonArtifactClaims = new Set<string>();
  private lastHud = 0;
  private cloudReady: Promise<void> = Promise.resolve();

  constructor() { super('TowerScene'); }

  create() {
    this.physics.world.setBounds(0, 0, 960, 600);
    this.cameras.main.setBounds(0, 0, 960, 600);
    this.createTextures();
    this.wallGroup = this.physics.add.staticGroup();
    this.cursors = this.input.keyboard!.createCursorKeys();
    this.keys = this.input.keyboard!.addKeys('W,A,S,D,SPACE,SHIFT,ONE,TWO,THREE') as Record<string, Phaser.Input.Keyboard.Key>;
    this.game.events.on('tower:start', this.handleStart, this);
    this.game.events.on('dungeon:start', this.startDungeon, this);
    this.game.events.on('dungeon:continue', this.continueDungeon, this);
    this.game.events.on('dungeon:exit', this.exitDungeon, this);
    this.game.events.on('tower:continue', this.continueRun, this);
    this.game.events.on('tower:move', this.handleMove, this);
    this.game.events.on('tower:attack', this.performAttack, this);
    this.game.events.on('tower:ability', this.useAbility, this);
    this.game.events.on('tower:dodge', this.dodge, this);
    this.game.events.on('tower:potion', this.usePotion, this);
    this.game.events.on('tower:equip', this.equipItem, this);
    this.game.events.on('tower:upgrade-item', this.upgradeItem, this);
    this.game.events.on('tower:meta-upgrade', this.upgradeMeta, this);
    this.game.events.on('tower:next-floor', this.nextFloor, this);
    this.game.events.on('tower:restart', this.restartRun, this);
    this.meta=this.loadMeta();
    this.cloudReady=this.restoreCloudSave();
    this.drawArena();
    this.emitHud(true);
    this.add.text(480, 275, 'ВЫБЕРИ ГЕРОЯ', { fontFamily:'monospace', fontSize:'22px', color:'#e9e1d1', fontStyle:'bold' }).setOrigin(0.5).setDepth(50);
    this.add.text(480, 310, 'Башня ждёт твоего решения', { fontFamily:'monospace', fontSize:'12px', color:'#8e98a9' }).setOrigin(0.5).setDepth(50);
  }

  private async handleStart(id: HeroId) { await this.cloudReady; this.dungeonMode=false; this.startRun(id); }
  private async startDungeon(payload:{heroId:HeroId;tier:'green'|'yellow'|'orange'|'red'|'blue'|'purple'}){
    await this.cloudReady;
    const tiers={green:{floor:5,rooms:4},yellow:{floor:10,rooms:5},orange:{floor:15,rooms:5},red:{floor:20,rooms:6},blue:{floor:25,rooms:6},purple:{floor:30,rooms:7}};
    const config=tiers[payload.tier]??tiers.green;
    this.clearDungeonCheckpoint();
    this.dungeonMode=true;this.dungeonTier=payload.tier;this.dungeonRoom=1;this.dungeonRooms=config.rooms;this.dungeonComplete=false;
    this.startRun(payload.heroId,true);
    this.dungeonMode=true;this.floor=config.floor;this.spawnFloor();this.emitHud(true);
  }
  private exitDungeon(){
    this.clearDungeonCheckpoint();
    this.dungeonMode=false;this.dungeonComplete=false;this.dungeonRoom=0;this.dungeonRooms=0;
    this.cleared=false;this.gameOver=false;this.emitHud(true);
  }
  private handleMove(value: {x:number;y:number}) { this.moveVector = value; }

  private createTextures() {
    const make = (key:string, w:number, h:number, draw:(g:Phaser.GameObjects.Graphics)=>void) => {
      const g = this.make.graphics({ x:0, y:0 }, false);
      draw(g); g.generateTexture(key,w,h); g.destroy();
    };
    make('wall',32,32,g=>{g.fillStyle(0x272d38);g.fillRect(0,0,32,32);g.fillStyle(0x3c4653);g.fillRect(2,2,28,5);g.fillStyle(0x171c26);g.fillRect(2,9,28,21);g.lineStyle(1,0x59606a,0.5);g.strokeRect(1,1,30,30);});
    HERO_CLASSES.forEach(hero=>{
      const c = Phaser.Display.Color.HexStringToColor(hero.color).color;
      const a = Phaser.Display.Color.HexStringToColor(hero.accent).color;
      make('hero-'+hero.id,32,42,g=>{
        g.fillStyle(0x0a0c12);g.fillRect(9,3,14,10);g.fillRect(6,13,20,15);g.fillRect(8,27,7,12);g.fillRect(18,27,7,12);g.fillRect(3,15,5,12);g.fillRect(24,15,5,12);
        g.fillStyle(c);g.fillRect(10,4,12,8);g.fillRect(8,14,16,12);g.fillRect(9,28,5,9);g.fillRect(18,28,5,9);g.fillRect(4,16,4,9);g.fillRect(24,16,4,9);
        g.fillStyle(a);g.fillRect(12,7,2,2);g.fillRect(18,7,2,2);g.fillRect(11,16,10,2);
        if(hero.id==='mage'){g.fillStyle(0x2d2454);g.fillTriangle(7,12,16,0,25,12);g.fillStyle(a);g.fillRect(27,8,2,24);g.fillCircle(28,7,4);}
        if(hero.id==='knight'){g.fillStyle(0xced8df);g.fillRect(8,3,16,4);g.fillRect(5,16,5,12);g.fillStyle(a);g.fillRect(25,18,5,9);}
        if(hero.id==='archer'){g.lineStyle(2,a);g.beginPath();g.arc(5,20,9,-1.2,1.2);g.strokePath();g.fillStyle(0x513b2b);g.fillRect(22,16,3,13);}
        if(hero.id==='swordsman'){g.fillStyle(0xe4e1d7);g.fillRect(26,9,3,24);g.fillRect(24,14,7,2);}
        if(hero.id==='barbarian'){g.fillStyle(0x5c2525);g.fillRect(7,2,18,5);g.fillStyle(a);g.fillRect(25,13,4,18);}
        if(hero.id==='mercenary'){g.fillStyle(0x242b2b);g.fillRect(9,2,14,5);g.fillStyle(a);g.fillRect(2,17,4,14);g.fillRect(26,17,4,14);}
      });
    });
    ['skeleton','goblin','cultist','spider','wraith','brute','shaman','mimic','boss'].forEach((type,index)=>{
      const colors=[0xc9c1ad,0x83a35b,0x9b6bb7,0x80536e,0x61aab3,0x9d6651,0x6d9d91,0x9b7550,0xb96b80];
      make('enemy-'+type, type==='boss'?52:28, type==='boss'?52:28,g=>{
        const w=type==='boss'?52:28, h=w;
        g.fillStyle(0x090b10);g.fillRect(w*0.2,h*0.18,w*0.6,h*0.65);
        g.fillStyle(colors[index]);g.fillRect(w*0.25,h*0.16,w*0.5,h*0.58);
        g.fillStyle(0x261d25);g.fillRect(w*0.3,h*0.35,w*0.12,h*0.1);g.fillRect(w*0.58,h*0.35,w*0.12,h*0.1);
        g.fillStyle(0xf5c36a);g.fillRect(w*0.32,h*0.36,w*0.08,h*0.06);g.fillRect(w*0.6,h*0.36,w*0.08,h*0.06);
        g.fillStyle(colors[index]);g.fillRect(w*0.12,h*0.68,w*0.2,h*0.2);g.fillRect(w*0.68,h*0.68,w*0.2,h*0.2);
        if(type==='boss'){g.fillStyle(0x5b2638);g.fillTriangle(7,17,13,0,20,17);g.fillTriangle(32,17,39,0,45,17);}
      });
    });
  }

  private drawArena() {
    const g=this.add.graphics().setDepth(-10);
    g.fillStyle(0x111722);g.fillRect(0,0,960,600);
    for(let y=0;y<600;y+=32){for(let x=0;x<960;x+=32){
      const shade=Phaser.Math.Between(0,4);
      g.fillStyle(0x171e2a,0.42+shade*0.025);g.fillRect(x+1,y+1,30,30);
      if(Phaser.Math.Between(0,8)===0){g.lineStyle(1,0x424957,0.35);g.lineBetween(x+7,y+20,x+17,y+14);}
    }}
    g.lineStyle(2,0x596170,0.55);g.strokeRect(16,16,928,568);
    g.fillStyle(0x292f3b);g.fillRect(0,0,960,16);g.fillRect(0,584,960,16);g.fillRect(0,0,16,600);g.fillRect(944,0,16,600);
    this.wallGroup.clear(true,true);
    for(let x=16;x<960;x+=32){this.wallGroup.create(x+16,8,'wall');this.wallGroup.create(x+16,592,'wall');}
    for(let y=16;y<584;y+=32){this.wallGroup.create(8,y+16,'wall');this.wallGroup.create(952,y+16,'wall');}
    const layout=this.floor%5;
    if(layout===1){
      // Twin vertical lanes with a broad central crossing.
      for(const dividerX of [320,640])for(let y=48;y<560;y+=32){if(y<256||y>336)this.wallGroup.create(dividerX,y,'wall');}
    } else if(layout===2){
      // Two horizontal barriers create upper and lower combat lanes.
      for(const dividerY of [200,400])for(let x=64;x<896;x+=32){if(x<416||x>544)this.wallGroup.create(x,dividerY,'wall');}
    } else if(layout===3){
      // Broken cross: four approach lanes converge on an open center.
      for(let y=48;y<224;y+=32)this.wallGroup.create(480,y,'wall');
      for(let y=384;y<560;y+=32)this.wallGroup.create(480,y,'wall');
      for(let x=48;x<352;x+=32)this.wallGroup.create(x,304,'wall');
      for(let x=608;x<912;x+=32)this.wallGroup.create(x,304,'wall');
    } else if(layout===4){
      // Central vault ring with four deliberate entrances.
      for(let x=384;x<=576;x+=32){if(x<448||x>512){this.wallGroup.create(x,208,'wall');this.wallGroup.create(x,400,'wall');}}
      for(let y=240;y<384;y+=32){if(y<272||y>336){this.wallGroup.create(384,y,'wall');this.wallGroup.create(576,y,'wall');}}
    } else {
      // Side chambers with staggered short partitions.
      for(const dividerX of [288,672])for(let y=64;y<560;y+=32){if(y<256||y>320)this.wallGroup.create(dividerX,y,'wall');}
      for(const dividerY of [176,432]){
        for(let x=64;x<256;x+=32)this.wallGroup.create(x,dividerY,'wall');
        for(let x=704;x<896;x+=32)this.wallGroup.create(x,dividerY,'wall');
      }
    }
    let placed=0;
    for(let attempt=0;attempt<42&&placed<7;attempt++){
      const x=Phaser.Math.Between(150,810), y=Phaser.Math.Between(90,510);
      if(Phaser.Math.Distance.Between(x,y,480,300)<170) continue;
      // Keep random cover away from existing walls and other cover so corridors stay connected.
      const overlaps=this.wallGroup.getChildren().some(child=>{
        const object=child as Phaser.GameObjects.GameObject & {x:number;y:number};
        return Phaser.Math.Distance.Between(x,y,object.x,object.y)<68;
      });
      if(overlaps)continue;
      g.fillStyle(0x090d14,0.65);g.fillRoundedRect(x-18,y-13,38,34,4);
      g.fillStyle(0x303b49);g.fillRoundedRect(x-16,y-16,32,30,4);
      g.fillStyle(0x46515f,0.65);g.fillRect(x-12,y-13,24,4);
      const block=this.wallGroup.create(x,y,'wall');block.setScale(1.05,1).refreshBody();
      placed++;
    }
    for(const [x,y] of [[70,70],[890,70],[70,530],[890,530]]){
      const flame=this.add.circle(x,y,5,0xff9a52,0.9).setDepth(2);
      this.add.circle(x,y,12,0xff8a42,0.09).setDepth(1);
      this.tweens.add({targets:flame,scale:1.45,alpha:0.45,duration:450,yoyo:true,repeat:-1});
    }
  }

  startRun(id: HeroId,preserveSavedRun=false) {
    if(!preserveSavedRun){
      try { window.localStorage.removeItem('tod-run'); } catch { /* Storage may be unavailable. */ }
      // Clear the previous cloud checkpoint immediately; otherwise it can resurrect
      // if the player closes the app before clearing the first floor of this run.
      queueCloudSave();
    }
    this.heroId=id;
    this.heroDef=HERO_CLASSES.find(h=>h.id===id) ?? HERO_CLASSES[1];
    this.meta=this.loadMeta();this.deathRewarded=false;
    this.floor=1;this.level=1;this.xp=0;this.xpNext=100;this.gold=0;this.kills=0;
    this.damageBonus=this.meta.damage;this.hpBonus=this.meta.vitality*12;this.critBonus=0;this.attackCount=0;this.lastVowReady=true;this.inventory=[];this.equipped=[];this.setBonusTiers={};
    this.maxHp=this.heroDef.hp+this.hpBonus;this.hp=this.maxHp;this.cleared=false;this.gameOver=false;
    this.abilityReadyAt=0;this.dodgeReadyAt=0;this.shieldUntil=0;
    this.spawnFloor();this.emitHud(true);
  }

  private spawnFloor() {
    this.cleared=false;this.gameOver=false;this.bossFloor=this.dungeonMode?this.dungeonRoom===this.dungeonRooms:this.floor%5===0;this.secretTrialActive=false;this.secretGate=null;
    this.projectiles.forEach(p=>p.shape.destroy());this.projectiles=[];
    this.enemies.forEach(e=>e.sprite.destroy());this.enemies=[];
    if(this.player){this.player.destroy();}
    this.wallGroup.clear(true,true);
    this.children.removeAll(true);
    this.wallGroup=this.physics.add.staticGroup();
    this.drawArena();
    this.obstaclePoints=this.wallGroup.getChildren().map(child=>{const object=child as Phaser.GameObjects.GameObject & {x:number;y:number};return {x:object.x,y:object.y};});
    this.player=this.physics.add.sprite(480,300,'hero-'+this.heroId);
    this.player.setDepth(10).setCollideWorldBounds(true);
    this.player.setScale(1.35);
    (this.player.body as Phaser.Physics.Arcade.Body).setSize(20,26).setOffset(6,13);
    this.physics.add.collider(this.player,this.wallGroup);
    this.spawnFloorObjects();
    const count=this.bossFloor?1:Math.min(14,4+Math.floor((this.floor-1)/2)+Math.floor(this.floor/6));
    for(let i=0;i<count;i++){
      const def=this.bossFloor?bossForFloor(this.floor):monsterForFloor(this.floor,i);
      this.spawnEnemy(def,i);
    }
    if(this.bossFloor){
      const minionCount=Math.min(2+Math.floor(this.floor/20),4);
      for(let i=0;i<minionCount;i++) this.spawnEnemy(monsterForFloor(this.floor,i+2),i+count);
    }
    this.add.text(480,28,this.dungeonMode?'ПОДЗЕМЕЛЬЕ · КОМНАТА '+this.dungeonRoom+'/'+this.dungeonRooms:'ЭТАЖ '+this.floor,{fontFamily:'monospace',fontSize:'14px',color:'#d5c9b2',fontStyle:'bold'}).setOrigin(0.5).setDepth(20);
    this.emitHud(true);
  }

  private findOpenSpot(minPlayerDistance=150, minObjectDistance=64) {
    for(let attempt=0;attempt<90;attempt++){
      const x=Phaser.Math.Between(105,855),y=Phaser.Math.Between(75,525);
      if(Phaser.Math.Distance.Between(x,y,this.player.x,this.player.y)<minPlayerDistance)continue;
      const blocked=this.wallGroup.getChildren().some(child=>{
        const object=child as Phaser.GameObjects.GameObject & {x:number;y:number};
        return Phaser.Math.Distance.Between(x,y,object.x,object.y)<34;
      });
      if(blocked)continue;
      const occupied=[...this.caches,...this.traps].some(item=>Phaser.Math.Distance.Between(x,y,item.x,item.y)<minObjectDistance);
      if(!occupied)return {x,y};
    }
    return {x:820,y:500};
  }

  private spawnFloorObjects(){
    this.caches=[];
    this.traps=[];
    this.secretGate=null;
    if(this.floor%3===0||this.bossFloor){
      const spot=this.findOpenSpot(175,90);
      const glow=this.add.circle(spot.x,spot.y,28,0xe7b765,0.12).setDepth(3);
      const base=this.add.rectangle(spot.x,spot.y+3,28,19,0x68472e).setStrokeStyle(2,0xd4a15e).setDepth(5);
      const lid=this.add.rectangle(spot.x,spot.y-8,31,9,0xa87543).setStrokeStyle(1,0xe3bd7b).setDepth(6);
      this.add.rectangle(spot.x,spot.y+2,5,8,0xe9c56e).setDepth(7);
      this.tweens.add({targets:glow,alpha:0.28,scale:1.28,duration:900,yoyo:true,repeat:-1});
      this.caches.push({...spot,opened:false,glow,base,lid});
    }
    const trapCount=this.bossFloor?0:Math.min(2+Math.floor(this.floor/12),4);
    for(let i=0;i<trapCount;i++){
      const spot=this.findOpenSpot(175,78);
      const ring=this.add.circle(spot.x,spot.y,20,0xc45d57,0.07).setStrokeStyle(2,0xa95857,0.48).setDepth(2);
      this.add.circle(spot.x,spot.y,7,0x9c514f,0.16).setStrokeStyle(1,0xc97b6c,0.45).setDepth(2);
      this.traps.push({...spot,ring,nextTrigger:0});
    }
    if(!this.bossFloor&&this.floor%4===0){
      const spot=this.findOpenSpot(205,105);
      const ring=this.add.circle(spot.x,spot.y,25,0x7d55d8,0.13).setStrokeStyle(3,0xb69aff,0.78).setDepth(3);
      const core=this.add.circle(spot.x,spot.y,10,0xc7a8ff,0.85).setStrokeStyle(2,0xf0dcff,0.95).setDepth(4);
      this.tweens.add({targets:ring,scale:1.28,alpha:0.28,duration:820,yoyo:true,repeat:-1});
      this.tweens.add({targets:core,scale:0.72,alpha:0.55,duration:620,yoyo:true,repeat:-1});
      this.secretGate={...spot,ring,core,opened:false};
      this.add.text(spot.x,spot.y+39,'РАЗЛОМ',{fontFamily:'monospace',fontSize:'9px',color:'#cbb7ff',fontStyle:'bold'}).setOrigin(0.5).setDepth(8);
    }
  }

  private updateFloorObjects(now:number){
    if(this.secretGate&&!this.secretGate.opened&&Phaser.Math.Distance.Between(this.player.x,this.player.y,this.secretGate.x,this.secretGate.y)<43){
      const gate=this.secretGate;
      gate.opened=true;
      this.secretTrialActive=true;
      gate.ring.setStrokeStyle(4,0xe0caff,1);
      this.tweens.add({targets:[gate.ring,gate.core],scale:2.5,alpha:0,duration:360,onComplete:()=>{gate.ring.destroy();gate.core.destroy();}});
      this.add.text(gate.x,gate.y-34,'ТАЙНАЯ КОМНАТА',{fontFamily:'monospace',fontSize:'10px',color:'#e4d2ff',fontStyle:'bold',backgroundColor:'#241b35'}).setOrigin(0.5).setDepth(35);
      const first=monsterForFloor(this.floor,1),second=monsterForFloor(this.floor,2),third=monsterForFloor(this.floor,3);
      const guards:MonsterDef[]=[
        {...first,id:'brute',name:'Страж разлома',hp:first.hp*1.65,damage:first.damage*1.25,color:'#bd8065'},
        {...second,id:'shaman',name:'Жрец тайника',hp:second.hp*1.25,damage:second.damage*1.2,ranged:true,color:'#8b77c7'},
        {...third,id:'mimic',name:'Мимик-хранитель',hp:third.hp*2,damage:third.damage*1.35,color:'#d0a15e'}
      ];
      guards.forEach((guard,index)=>this.spawnEnemy(guard,index+this.enemies.length));
      this.emitHud(true);
    }
    for(const cache of this.caches){
      if(cache.opened||Phaser.Math.Distance.Between(this.player.x,this.player.y,cache.x,cache.y)>35)continue;
      cache.opened=true;
      cache.glow.destroy();
      cache.base.setFillStyle(0x3e3029);
      cache.lid.setAngle(-28).setPosition(cache.x+10,cache.y-17);
      const reward=rollLoot(this.floor);
      this.inventory.push(reward);
      const bonusGold=25+this.floor*6;
      this.gold+=bonusGold;
      this.hp=Math.min(this.maxHp,this.hp+Math.ceil(this.maxHp*0.1));
      const burst=this.add.circle(cache.x,cache.y,10,0xffd77d,0.8).setDepth(30);
      this.tweens.add({targets:burst,scale:4,alpha:0,duration:360,onComplete:()=>burst.destroy()});
      this.emitHud(true,{reward});
      this.game.events.emit('tower:cache-opened',{gold:bonusGold});
    }
    for(const trap of this.traps){
      if(now<trap.nextTrigger||Phaser.Math.Distance.Between(this.player.x,this.player.y,trap.x,trap.y)>24)continue;
      trap.nextTrigger=now+2800;
      trap.ring.setFillStyle(0xd85e58,0.28).setStrokeStyle(3,0xff9a78,0.9);
      this.tweens.add({targets:trap.ring,scale:1.75,alpha:0.12,duration:360,yoyo:true,onComplete:()=>trap.ring.setFillStyle(0xc45d57,0.07).setStrokeStyle(2,0xa95857,0.48)});
      this.takeDamage(9+this.floor*1.25);
      const sparks=this.add.circle(trap.x,trap.y,7,0xff9b78,0.85).setDepth(25);
      this.tweens.add({targets:sparks,scale:3.2,alpha:0,duration:240,onComplete:()=>sparks.destroy()});
    }
  }

  private enemySteering(x:number,y:number,targetX:number,targetY:number){
    const dx=targetX-x,dy=targetY-y,length=Math.hypot(dx,dy)||1;
    const desiredX=dx/length,desiredY=dy/length;
    const candidates=[0,Math.PI/4,-Math.PI/4,Math.PI/2,-Math.PI/2,Math.PI*3/4,-Math.PI*3/4,Math.PI];
    let bestX=desiredX,bestY=desiredY,bestScore=-Infinity;
    for(const offset of candidates){
      const angle=Math.atan2(desiredY,desiredX)+offset;
      const vx=Math.cos(angle),vy=Math.sin(angle);
      let minClearance=90,blocked=false,progress=0;
      // Sample the whole short path, not just its endpoint, to avoid choosing a direction into a wall.
      for(const step of [22,44,68]){
        const probeX=x+vx*step,probeY=y+vy*step;
        let clearance=90;
        for(const wall of this.obstaclePoints){
          const distance=Phaser.Math.Distance.Between(probeX,probeY,wall.x,wall.y);
          if(distance<clearance)clearance=distance;
        }
        minClearance=Math.min(minClearance,clearance);
        if(clearance<25)blocked=true;
        const before=Phaser.Math.Distance.Between(x,y,targetX,targetY);
        const after=Phaser.Math.Distance.Between(probeX,probeY,targetX,targetY);
        progress+=(before-after)/step;
      }
      const alignment=vx*desiredX+vy*desiredY;
      const clearanceScore=Phaser.Math.Clamp((minClearance-24)/54,0,1);
      const score=(blocked?-2.4:0)+alignment*1.35+progress*0.85+clearanceScore*1.25;
      if(score>bestScore){bestScore=score;bestX=vx;bestY=vy;}
    }
    return {x:bestX,y:bestY};
  }

  private spawnEnemy(def:MonsterDef,index:number) {
    if(!def.boss&&this.floor>=6&&Math.random()<Math.min(0.28,0.12+this.floor*0.004)){
      const affixes=[
        {name:'Закалённый',hp:1.75,damage:1.12,speed:0.9,color:0xffc66d},
        {name:'Свирепый',hp:1.22,damage:1.55,speed:1.18,color:0xff756d},
        {name:'Осквернённый',hp:1.35,damage:1.28,speed:1.05,color:0xb78cff}
      ];
      const affix=affixes[Phaser.Math.Between(0,affixes.length-1)];
      def={...def,elite:true,affix:affix.name,name:affix.name+' '+def.name,hp:Math.round(def.hp*affix.hp),damage:Math.round(def.damage*affix.damage),speed:Math.round(def.speed*affix.speed)};
    }
    const scale=1+(this.floor-1)*0.13+Math.floor((this.floor-1)/5)*0.08;
    let x=480,y=100,attempts=0,valid=false;
    do{
      x=Phaser.Math.Between(100,860);y=Phaser.Math.Between(80,520);attempts++;
      const blockedByWall=this.wallGroup.getChildren().some(child=>{
        const object=child as Phaser.GameObjects.GameObject & {x:number;y:number};
        return Phaser.Math.Distance.Between(x,y,object.x,object.y)<42;
      });
      const tooCloseToPlayer=Phaser.Math.Distance.Between(x,y,this.player.x,this.player.y)<220;
      const overlapsEnemy=this.enemies.some(enemy=>Phaser.Math.Distance.Between(x,y,enemy.sprite.x,enemy.sprite.y)<58);
      valid=!blockedByWall&&!tooCloseToPlayer&&!overlapsEnemy;
    }while(!valid&&attempts<80);
    if(!valid){
      const fallback=this.findOpenSpot(185,58);
      x=fallback.x;y=fallback.y;
    }
    const sprite=this.physics.add.sprite(x,y,def.boss?'enemy-boss':'enemy-'+def.id);
    sprite.setDepth(8).setCollideWorldBounds(true);
    sprite.setScale(def.boss?1.55:def.elite?1.3:1.12);
    if(def.elite)sprite.setTint(def.affix==='Свирепый'?0xff8a78:def.affix==='Осквернённый'?0xc5a0ff:0xffd58a);
    (sprite.body as Phaser.Physics.Arcade.Body).setSize(def.boss?38:22,def.boss?38:22);
    this.physics.add.collider(sprite,this.wallGroup);
    const hp=def.hp*scale;
    const healthBarWidth=def.boss?72:def.elite?42:34;
    const healthBg=this.add.rectangle(x,y-(def.boss?43:def.elite?29:25),healthBarWidth,5,0x171b23,0.95).setDepth(14);
    const healthFill=this.add.rectangle(x-healthBarWidth/2+1,y-(def.boss?43:def.elite?29:25),healthBarWidth-2,3,def.boss?0xe36b78:def.elite?0xe8b85d:0xc96b68).setOrigin(0,0.5).setDepth(15);
    this.enemies.push({sprite,def,hp,maxHp:hp,nextAttack:this.time.now+900+index*160,nextPoison:0,phase:1,specialReadyAt:this.time.now+5200,eliteReadyAt:this.time.now+6200,healthBg,healthFill,healthBarWidth});
    if(def.boss||def.elite){
      this.add.text(x,y-(def.boss?58:42),def.name,{fontFamily:'monospace',fontSize:def.boss?'12px':'9px',color:def.boss?'#ff9d9d':def.affix==='Свирепый'?'#ff9a8f':def.affix==='Осквернённый'?'#d1b4ff':'#ffdf9a',fontStyle:'bold',backgroundColor:'#1a1017'}).setOrigin(0.5).setDepth(30);
    }
  }

  update(_time:number,delta:number) {
    if(!this.player||this.cleared||this.gameOver) return;
    const body=this.player.body as Phaser.Physics.Arcade.Body;
    const keyboardX=(this.keys.D.isDown||this.cursors.right.isDown?1:0)-(this.keys.A.isDown||this.cursors.left.isDown?1:0);
    const keyboardY=(this.keys.S.isDown||this.cursors.down.isDown?1:0)-(this.keys.W.isDown||this.cursors.up.isDown?1:0);
    const mx=keyboardX||this.moveVector.x, my=keyboardY||this.moveVector.y;
    const length=Math.hypot(mx,my)||1;
    body.setVelocity(mx/length*this.heroDef.speed,my/length*this.heroDef.speed);
    this.player.setFlipX(mx<0);
    this.player.setScale(1.35,1.35+(Math.abs(mx)+Math.abs(my)>0.1?Math.sin(this.time.now/72)*0.065:Math.sin(this.time.now/420)*0.025));
    if(Phaser.Input.Keyboard.JustDown(this.keys.SPACE)) this.performAttack();
    if(Phaser.Input.Keyboard.JustDown(this.keys.SHIFT)) this.dodge();
    if(Phaser.Input.Keyboard.JustDown(this.keys.ONE)) this.useAbility();
    if(Phaser.Input.Keyboard.JustDown(this.keys.TWO)) this.usePotion();
    const now=this.time.now;
    this.updateFloorObjects(now);
    for(const enemy of [...this.enemies]){
      if(!enemy.sprite.active) continue;
      const dx=this.player.x-enemy.sprite.x,dy=this.player.y-enemy.sprite.y;
      const dist=Math.hypot(dx,dy)||1;
      const eb=enemy.sprite.body as Phaser.Physics.Arcade.Body;
      const ranged=Boolean(enemy.def.ranged);
      if(enemy.def.boss&&enemy.phase===1&&enemy.hp<=enemy.maxHp*0.55){enemy.phase=2;enemy.sprite.setTint(0xff6680);enemy.nextAttack=now+350;enemy.specialReadyAt=now+900;}
      const phaseSpeed=enemy.phase===2?1.48:1;
      const phaseDamage=enemy.phase===2?1.35:1;
      if(ranged&&dist<210){eb.setVelocity(0,0);} else if(dist>enemy.def.range+8){const steer=this.enemySteering(enemy.sprite.x,enemy.sprite.y,this.player.x,this.player.y);let separationX=0,separationY=0;for(const other of this.enemies){if(other===enemy||!other.sprite.active)continue;const sx=enemy.sprite.x-other.sprite.x,sy=enemy.sprite.y-other.sprite.y,spacing=Math.hypot(sx,sy)||1;if(spacing<54){const force=(54-spacing)/54;separationX+=sx/spacing*force;separationY+=sy/spacing*force;}}const moveX=steer.x+separationX*0.95,moveY=steer.y+separationY*0.95,moveLength=Math.hypot(moveX,moveY)||1;const speed=enemy.def.speed*phaseSpeed*(1+(this.floor-1)*0.018+Math.floor((this.floor-1)/5)*0.025);eb.setVelocity(moveX/moveLength*speed,moveY/moveLength*speed);} else eb.setVelocity(0,0);
      const barY=enemy.sprite.y-(enemy.def.boss?43:enemy.def.elite?29:25);
      enemy.healthBg.setPosition(enemy.sprite.x,barY);
      enemy.healthFill.setPosition(enemy.sprite.x-enemy.healthBarWidth/2+1,barY);
      enemy.healthFill.setDisplaySize(Math.max(1,(enemy.healthBarWidth-2)*Math.max(0,enemy.hp/enemy.maxHp)),3);
      if(now>=enemy.nextAttack&&dist<=(ranged?270:enemy.def.range+16)){
        enemy.nextAttack=now+(ranged?1700:1450)/(enemy.phase===2?1.25:1);
        if(ranged){this.fireProjectile(enemy.sprite.x,enemy.sprite.y,this.player.x,this.player.y,enemy.def.damage*phaseDamage*(1+(this.floor-1)*0.085+Math.floor((this.floor-1)/5)*0.04));}
        else {
          const markX=this.player.x,markY=this.player.y;
          const warning=this.add.circle(markX,markY,30,0xd66b63,0.12).setStrokeStyle(2,0xe68c78,0.7).setDepth(6);
          this.tweens.add({targets:warning,scale:1.35,alpha:0.3,duration:440});
          this.time.delayedCall(480,()=>{if(enemy.sprite.active&&this.player?.active&&Phaser.Math.Distance.Between(this.player.x,this.player.y,markX,markY)<38)this.takeDamage(enemy.def.damage*phaseDamage*(1+(this.floor-1)*0.085+Math.floor((this.floor-1)/5)*0.04));warning.destroy();});
        }
      }
      if(enemy.def.elite&&enemy.def.affix==='Закалённый'&&now>=enemy.eliteReadyAt){
        enemy.eliteReadyAt=now+8200;
        enemy.hp=Math.min(enemy.maxHp,enemy.hp+enemy.maxHp*0.16);
        const ward=this.add.circle(enemy.sprite.x,enemy.sprite.y,30,0xffd27a,0.2).setStrokeStyle(2,0xffe2a1,0.85).setDepth(16);
        this.tweens.add({targets:ward,scale:1.8,alpha:0,duration:520,onComplete:()=>ward.destroy()});
        enemy.sprite.setTint(0xffe1a0);
        this.time.delayedCall(280,()=>{if(enemy.sprite.active)enemy.sprite.setTint(0xffd58a);});
      }
      if(enemy.def.elite&&enemy.def.affix==='Свирепый'&&now>=enemy.eliteReadyAt&&dist<300){
        enemy.eliteReadyAt=now+6800;
        const markX=this.player.x,markY=this.player.y;
        const warning=this.add.circle(markX,markY,38,0xff675e,0.17).setStrokeStyle(2,0xff9a86,0.9).setDepth(7);
        this.tweens.add({targets:warning,scale:1.4,alpha:0.35,duration:430,yoyo:true});
        this.time.delayedCall(470,()=>{
          warning.destroy();
          if(!enemy.sprite.active||!this.player?.active)return;
          const angle=Math.atan2(markY-enemy.sprite.y,markX-enemy.sprite.x);
          const dash=enemy.sprite.body as Phaser.Physics.Arcade.Body;
          dash.setVelocity(Math.cos(angle)*390,Math.sin(angle)*390);
          this.time.delayedCall(320,()=>{if(enemy.sprite.active)(enemy.sprite.body as Phaser.Physics.Arcade.Body).setVelocity(0,0);});
          if(Phaser.Math.Distance.Between(this.player.x,this.player.y,markX,markY)<54)this.takeDamage(enemy.def.damage*1.35);
        });
      }
      if(enemy.def.elite&&enemy.def.affix==='Осквернённый'&&now>=enemy.eliteReadyAt&&dist<340){
        enemy.eliteReadyAt=now+7600;
        const markX=this.player.x,markY=this.player.y;
        const warning=this.add.circle(markX,markY,66,0x9b70df,0.18).setStrokeStyle(2,0xc5a5ff,0.9).setDepth(7);
        this.tweens.add({targets:warning,scale:1.24,alpha:0.42,duration:700});
        this.time.delayedCall(740,()=>{
          if(this.player?.active&&Phaser.Math.Distance.Between(this.player.x,this.player.y,markX,markY)<76)this.takeDamage(enemy.def.damage*1.28);
          warning.destroy();
        });
      }
      if(enemy.def.boss&&now>=enemy.specialReadyAt&&dist<330){
        enemy.specialReadyAt=now+(enemy.phase===2?4700:6500);
        const markX=this.player.x,markY=this.player.y;
        const warning=this.add.circle(markX,markY,74,0xd74e69,0.16).setStrokeStyle(2,0xe87583,0.75).setDepth(5);
        this.tweens.add({targets:warning,scale:1.25,alpha:0.35,duration:650});
        this.time.delayedCall(720,()=>{if(enemy.sprite.active&&this.player?.active&&Phaser.Math.Distance.Between(this.player.x,this.player.y,markX,markY)<86)this.takeDamage(enemy.def.damage*(enemy.phase===2?1.8:1.35));warning.destroy();});
      }
      if(!enemy.def.boss&&enemy.def.id==='brute'&&now>=enemy.specialReadyAt&&dist<310){
        enemy.specialReadyAt=now+6900;
        const angle=Math.atan2(dy,dx),markX=this.player.x,markY=this.player.y;
        const warning=this.add.rectangle(enemy.sprite.x+Math.cos(angle)*48,enemy.sprite.y+Math.sin(angle)*48,112,22,0xe77b58,0.2).setRotation(angle).setStrokeStyle(2,0xffa17b,0.8).setDepth(7);
        this.tweens.add({targets:warning,alpha:0.48,duration:420,yoyo:true});
        this.time.delayedCall(460,()=>{
          warning.destroy();
          if(!enemy.sprite.active||!this.player?.active)return;
          const dashAngle=Math.atan2(markY-enemy.sprite.y,markX-enemy.sprite.x);
          const dashBody=enemy.sprite.body as Phaser.Physics.Arcade.Body;
          dashBody.setVelocity(Math.cos(dashAngle)*440,Math.sin(dashAngle)*440);
          this.time.delayedCall(360,()=>{if(enemy.sprite.active)(enemy.sprite.body as Phaser.Physics.Arcade.Body).setVelocity(0,0);});
          if(Phaser.Math.Distance.Between(this.player.x,this.player.y,markX,markY)<58)this.takeDamage(enemy.def.damage*1.65);
        });
      }
      if(!enemy.def.boss&&enemy.def.id==='shaman'&&now>=enemy.specialReadyAt&&dist<360){
        enemy.specialReadyAt=now+7600;
        const markX=this.player.x,markY=this.player.y;
        const warning=this.add.circle(markX,markY,58,0x8c73d8,0.16).setStrokeStyle(2,0xc3aaff,0.9).setDepth(6);
        this.tweens.add({targets:warning,scale:1.22,alpha:0.42,duration:760});
        this.time.delayedCall(820,()=>{
          if(this.player?.active&&Phaser.Math.Distance.Between(this.player.x,this.player.y,markX,markY)<68)this.takeDamage(enemy.def.damage*1.5);
          warning.destroy();
        });
      }
      if(!enemy.def.boss&&enemy.def.id==='mimic'&&now>=enemy.specialReadyAt&&dist<260){
        enemy.specialReadyAt=now+6100;
        const markX=this.player.x,markY=this.player.y;
        const warning=this.add.circle(markX,markY,44,0xe5bd67,0.16).setStrokeStyle(2,0xffdf8d,0.9).setDepth(6);
        this.tweens.add({targets:warning,scale:1.35,alpha:0.38,duration:500});
        this.time.delayedCall(540,()=>{
          warning.destroy();
          if(!enemy.sprite.active||!this.player?.active)return;
          const angle=Math.atan2(this.player.y-enemy.sprite.y,this.player.x-enemy.sprite.x);
          enemy.sprite.setPosition(Phaser.Math.Clamp(markX-Math.cos(angle)*34,35,925),Phaser.Math.Clamp(markY-Math.sin(angle)*34,35,565));
          if(Phaser.Math.Distance.Between(this.player.x,this.player.y,enemy.sprite.x,enemy.sprite.y)<62)this.takeDamage(enemy.def.damage*1.45);
          this.showSlash(enemy.sprite.x,enemy.sprite.y,0xffd27a);
        });
      }
      if(now<enemy.nextPoison){enemy.hp-=delta*0.012;if(enemy.hp<=0)this.killEnemy(enemy);}
    }
    this.updateProjectiles(delta);
    if(now-this.lastHud>180){this.lastHud=now;this.emitHud();}
  }

  private fireProjectile(x:number,y:number,tx:number,ty:number,damage:number){
    const angle=Math.atan2(ty-y,tx-x),speed=230;
    const shape=this.add.circle(x,y,5,0xc17be0).setDepth(12);
    this.projectiles.push({shape,x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,life:2600,damage});
  }

  private updateProjectiles(delta:number){
    for(const p of [...this.projectiles]){
      p.x+=p.vx*delta/1000;p.y+=p.vy*delta/1000;p.life-=delta;p.shape.setPosition(p.x,p.y);
      const hitWall=this.wallGroup.getChildren().some(child=>{
        const wall=child as Phaser.GameObjects.GameObject & {x:number;y:number};
        return Math.abs(p.x-wall.x)<23&&Math.abs(p.y-wall.y)<23;
      });
      const outsideArena=p.x<28||p.x>932||p.y<28||p.y>572;
      if(hitWall||outsideArena){
        p.life=0;
      }else if(Phaser.Math.Distance.Between(p.x,p.y,this.player.x,this.player.y)<18){
        this.takeDamage(p.damage);p.life=0;
      }
      if(p.life<=0){
        if(hitWall){
          const spark=this.add.circle(p.x,p.y,4,0xd7b7ef,0.7).setDepth(18);
          this.tweens.add({targets:spark,scale:2.1,alpha:0,duration:150,onComplete:()=>spark.destroy()});
        }
        p.shape.destroy();this.projectiles=this.projectiles.filter(item=>item!==p);
      }
    }
  }

  private performAttack(){
    if(!this.player||this.cleared||this.gameOver||this.time.now<this.attackReadyAt)return;
    this.attackReadyAt=this.time.now+(this.heroId==='swordsman'||this.heroId==='mercenary'?330:520);
    const range=this.heroDef.range+25;
    const target=this.enemies.filter(e=>e.sprite.active).sort((a,b)=>Phaser.Math.Distance.Between(this.player.x,this.player.y,a.sprite.x,a.sprite.y)-Phaser.Math.Distance.Between(this.player.x,this.player.y,b.sprite.x,b.sprite.y))[0];
    if(!target||Phaser.Math.Distance.Between(this.player.x,this.player.y,target.sprite.x,target.sprite.y)>range){
      this.showSlash(this.player.x+18,this.player.y,0x8994a6);return;
    }
    const angle=Math.atan2(target.sprite.y-this.player.y,target.sprite.x-this.player.x);
    const crit=Math.random()<Math.min(0.55,(this.heroId==='mercenary'?0.18:0.08)+this.critBonus);
    const damage=(this.heroDef.damage+this.damageBonus)*(crit?1.8:1);
    this.showClassAttack(target,angle,crit);
    this.hitEnemy(target,damage,crit);
  }

  private showClassAttack(target:EnemyState,angle:number,crit:boolean){
    const px=this.player.x,py=this.player.y;
    const color=crit?0xffd36b:Phaser.Display.Color.HexStringToColor(this.heroDef.accent).color;
    if(this.heroId==='archer'){
      const arrow=this.add.graphics().setDepth(19);
      arrow.lineStyle(3,color,1);arrow.lineBetween(-17,0,14,0);
      arrow.lineBetween(14,0,5,-7);arrow.lineBetween(14,0,5,7);
      arrow.setPosition(px,py).setRotation(angle);
      this.tweens.add({targets:arrow,x:target.sprite.x,y:target.sprite.y,duration:170,ease:'Quad.easeOut',onComplete:()=>arrow.destroy()});
      return;
    }
    if(this.heroId==='mage'){
      const glow=this.add.circle(px,py,12,0x9b75ff,0.22).setDepth(17);
      const orb=this.add.circle(px,py,6,0xe0caff,1).setStrokeStyle(2,0xa98bff,1).setDepth(18);
      this.tweens.add({targets:[orb,glow],x:target.sprite.x,y:target.sprite.y,duration:210,ease:'Quad.easeIn',onComplete:()=>{
        orb.destroy();glow.destroy();
        const burst=this.add.circle(target.sprite.x,target.sprite.y,9,0xc3a5ff,0.7).setDepth(23);
        this.tweens.add({targets:burst,scale:2.8,alpha:0,duration:190,onComplete:()=>burst.destroy()});
      }});
      return;
    }
    const degrees=Phaser.Math.RadToDeg(angle);
    const radius=this.heroId==='barbarian'?65:this.heroId==='knight'?43:48;
    const spread=this.heroId==='barbarian'?92:this.heroId==='knight'?55:65;
    const slash=this.add.arc(px,py,radius,degrees-spread,degrees+spread,false,color,0.14).setStrokeStyle(this.heroId==='barbarian'?8:5,color,0.95).setDepth(21);
    this.tweens.add({targets:slash,alpha:0,scaleX:1.28,scaleY:1.18,duration:this.heroId==='mercenary'?120:185,onComplete:()=>slash.destroy()});
    if(this.heroId==='swordsman'||this.heroId==='mercenary'){
      const second=this.add.arc(px,py,radius-10,degrees-spread+18,degrees+spread+18,false,color,0.08).setStrokeStyle(2,color,0.8).setDepth(20);
      this.tweens.add({targets:second,alpha:0,scaleX:1.4,duration:150,onComplete:()=>second.destroy()});
    }
    if(this.heroId==='knight'){
      const guard=this.add.circle(px+Math.cos(angle)*18,py+Math.sin(angle)*18,18,0x9fdcff,0.12).setStrokeStyle(3,0xc3e6f4,0.85).setDepth(19);
      this.tweens.add({targets:guard,alpha:0,scale:1.5,duration:180,onComplete:()=>guard.destroy()});
    }
    if(this.heroId==='barbarian'){
      const impact=this.add.circle(target.sprite.x,target.sprite.y,12,0xff9b68,0.45).setDepth(22);
      this.tweens.add({targets:impact,scale:2.5,alpha:0,duration:230,onComplete:()=>impact.destroy()});
    }
  }

  private hitEnemy(enemy:EnemyState,damage:number,crit=false){
    enemy.hp-=damage;
    enemy.sprite.setTint(crit?0xffd36b:0xffffff);
    this.time.delayedCall(100,()=>{if(enemy.sprite.active){if(enemy.def.elite)enemy.sprite.setTint(enemy.def.affix==='Свирепый'?0xff8a78:enemy.def.affix==='Осквернённый'?0xc5a0ff:0xffd58a);else enemy.sprite.clearTint();}});
    this.showSlash(enemy.sprite.x,enemy.sprite.y,crit?0xffd36b:0xf0b77a);
    if(this.heroId==='mercenary'&&Math.random()<0.22)enemy.nextPoison=this.time.now+2600;
    if(this.equipped.some(id=>id.startsWith('ember-edge')||id.startsWith('dragon-blood')))enemy.nextPoison=Math.max(enemy.nextPoison,this.time.now+3200);
    if(this.equipped.some(id=>id.startsWith('king-sword'))){this.attackCount++;if(this.attackCount%3===0)enemy.nextPoison=Math.max(enemy.nextPoison,this.time.now+4800);}
    if(crit&&this.equipped.some(id=>id.startsWith('soul-needle')))this.hp=Math.min(this.maxHp,this.hp+Math.max(1,Math.round(damage*0.18)));
    if(enemy.hp<=0)this.killEnemy(enemy);
    this.emitHud();
  }

  private showSlash(x:number,y:number,color:number){
    const fx=this.add.circle(x,y,18,color,0.24).setDepth(25);
    this.tweens.add({targets:fx,scale:1.9,alpha:0,duration:190,onComplete:()=>fx.destroy()});
  }

  private useAbility(){
    if(!this.player||this.cleared||this.gameOver||this.time.now<this.abilityReadyAt)return;
    this.abilityReadyAt=this.time.now+8500;
    const px=this.player.x,py=this.player.y;
    const damage=this.heroDef.damage*2.15+this.damageBonus;
    if(this.heroId==='knight'){
      this.shieldUntil=this.time.now+4200;
      this.hp=Math.min(this.maxHp,this.hp+14);
      this.showSlash(px,py,0x9fdcff);
    } else if(this.heroId==='swordsman'){
      const target=this.enemies.sort((a,b)=>Phaser.Math.Distance.Between(px,py,a.sprite.x,a.sprite.y)-Phaser.Math.Distance.Between(px,py,b.sprite.x,b.sprite.y))[0];
      if(target){const angle=Math.atan2(target.sprite.y-py,target.sprite.x-px);this.player.setPosition(Phaser.Math.Clamp(target.sprite.x-Math.cos(angle)*38,35,925),Phaser.Math.Clamp(target.sprite.y-Math.sin(angle)*38,35,565));this.hitEnemy(target,damage*1.7,true);}
    } else {
      const radius=this.heroId==='barbarian'?145:this.heroId==='archer'?340:155;
      this.enemies.filter(e=>Phaser.Math.Distance.Between(px,py,e.sprite.x,e.sprite.y)<radius).forEach(e=>{
        this.hitEnemy(e,damage*(this.heroId==='archer'?0.9:1),this.heroId==='barbarian');
        if(this.heroId==='mercenary')e.nextPoison=this.time.now+4200;
      });
      this.showSlash(px,py,this.heroId==='mage'?0x9b7aff:this.heroId==='archer'?0x8fe6ae:this.heroId==='barbarian'?0xff8b65:0x9bc1a3);
    }
    this.emitHud();
  }

  private dodge(){
    if(!this.player||this.cleared||this.gameOver||this.time.now<this.dodgeReadyAt)return;
    this.dodgeReadyAt=this.time.now+(this.equipped.some(id=>id.startsWith('veil-cloak'))?1250:1850);this.invulnerableUntil=this.time.now+560;
    const body=this.player.body as Phaser.Physics.Arcade.Body;
    let x=this.moveVector.x,y=this.moveVector.y;
    if(Math.hypot(x,y)<0.1){const nearest=this.enemies[0];if(nearest){x=this.player.x-nearest.sprite.x;y=this.player.y-nearest.sprite.y;}}
    const len=Math.hypot(x,y)||1;body.setVelocity(x/len*430,y/len*430);
    this.player.setTint(0x8ddde8);this.time.delayedCall(560,()=>{if(this.player?.active)this.player.clearTint();});
  }

  private usePotion(){
    if(this.hp>=this.maxHp||this.gameOver||this.cleared)return;
    const potion=this.inventory.find(i=>i.kind==='potion');
    if(!potion)return;
    this.hp=Math.min(this.maxHp,this.hp+potion.power);
    this.inventory=this.inventory.filter(i=>i.id!==potion.id);
    this.emitHud(true);
  }

  private applyItemPower(item:LootItem,nextPower:number,previousPower=0,applyFixedEffects=false){
    const delta=nextPower-previousPower;
    if(item.kind==='weapon'){this.damageBonus+=delta;return;}
    if(item.kind==='armor'){
      this.maxHp+=delta;this.hp=Math.min(this.maxHp,this.hp+delta);return;
    }
    if(item.kind!=='artifact')return;
    if(item.id.startsWith('bone-crown')||item.id.startsWith('iron-heart')){
      this.maxHp+=delta;this.hp=Math.min(this.maxHp,this.hp+delta);
    }else if(item.id.startsWith('soul-phylactery')){
      this.critBonus+=delta/100;
      if(applyFixedEffects)this.damageBonus+=8;
    }else if(item.id.startsWith('abyss-sigil')){
      this.damageBonus+=delta;
      if(applyFixedEffects){this.maxHp=Math.round(this.maxHp*1.18);this.hp=Math.min(this.maxHp,this.hp+18);}
    }else if(item.id.startsWith('hunter-mark')){
      this.critBonus+=delta/100;
    }else if(item.id.startsWith('abyss-heart')){
      this.damageBonus+=Math.round(nextPower*0.7)-Math.round(previousPower*0.7);
      if(applyFixedEffects){this.maxHp=Math.max(40,this.maxHp-15);this.hp=Math.min(this.hp,this.maxHp);}
    }else if(item.id.startsWith('dragon-blood')){
      this.damageBonus+=Math.round(nextPower*0.8)-Math.round(previousPower*0.8);
    }else{
      const nextBonus=Math.max(1,Math.round(nextPower*0.35));
      const previousBonus=applyFixedEffects?0:Math.max(1,Math.round(previousPower*0.35));
      this.damageBonus+=nextBonus-previousBonus;
    }
  }

  private equipItem(id:string){
    const item=this.inventory.find(i=>i.id===id);
    if(!item||item.kind==='potion'||this.equipped.includes(id))return;
    this.equipped.push(id);
    this.applyItemPower(item,item.power,0,true);
    if(item.id.startsWith('last-vow'))this.lastVowReady=true;
    if(item.setId)this.applySetBonuses(item.setId);
    if(this.cleared)this.saveRun();
    this.emitHud(true);
  }

  private upgradeItem(id:string){
    if(!this.cleared||this.gameOver)return;
    const item=this.inventory.find(entry=>entry.id===id);
    if(!item||item.kind==='potion')return;
    const level=item.upgradeLevel??0;
    if(level>=5)return;
    const cost=100+level*80;
    if(this.gold<cost)return;
    const previousPower=item.power;
    item.power+=1;
    item.upgradeLevel=level+1;
    this.gold-=cost;
    if(this.equipped.includes(id))this.applyItemPower(item,item.power,previousPower,false);
    if(item.upgradeLevel===3||item.upgradeLevel===5){
      const rarityOrder:LootItem['rarity'][]=['Обычный','Необычный','Редкий','Эпический','Легендарный','Мифический'];
      const rarityIndex=rarityOrder.indexOf(item.rarity);
      if(rarityIndex>=0&&rarityIndex<rarityOrder.length-1){
        item.rarity=rarityOrder[rarityIndex+1];
        item.color=['#aaa79b','#79b987','#6aa7d9','#a779d5','#e0a84c','#ec6a87'][rarityIndex+1];
      }
    }
    this.saveRun();
    this.emitHud(true);
  }

  private applySetBonuses(setId:string){
    const equippedItems=this.inventory.filter(item=>this.equipped.includes(item.id)&&item.setId===setId);
    const count=new Set(equippedItems.map(item=>item.setPieceId??item.id)).size;
    const previous=this.setBonusTiers[setId]??0;
    const next=count>=3?3:count>=2?2:0;
    if(next<=previous)return;
    const tiers:Record<string,{two:()=>void;three:()=>void}>={
      graveguard:{
        two:()=>{this.maxHp+=30;this.hp=Math.min(this.maxHp,this.hp+30);},
        three:()=>{this.maxHp+=18;this.hp=Math.min(this.maxHp,this.hp+18);}
      },
      stormhunt:{
        two:()=>{this.damageBonus+=10;},
        three:()=>{this.critBonus+=0.10;}
      },
      voidfang:{
        two:()=>{this.critBonus+=0.08;},
        three:()=>{this.damageBonus+=15;}
      }
    };
    const bonus=tiers[setId];
    if(!bonus)return;
    if(previous<2&&next>=2)bonus.two();
    if(previous<3&&next>=3)bonus.three();
    this.setBonusTiers[setId]=next;
    const setName=equippedItems[0]?.setName??'Комплект';
    const message=next===3?'КОМПЛЕКТ СОБРАН: ':'БОНУС КОМПЛЕКТА: ';
    const toast=this.add.text(480,210,message+setName,{fontFamily:'monospace',fontSize:'12px',color:'#f0d18a',fontStyle:'bold',backgroundColor:'#171b26',padding:{x:10,y:7}}).setOrigin(0.5).setDepth(65);
    this.tweens.add({targets:toast,y:toast.y-28,alpha:0,duration:1500,onComplete:()=>toast.destroy()});
  }

  private takeDamage(amount:number){
    if(this.time.now<this.invulnerableUntil||this.gameOver)return;
    if(this.time.now<this.shieldUntil)amount*=0.28;
    if(amount>=this.hp&&this.lastVowReady&&this.equipped.some(id=>id.startsWith('last-vow'))){
      this.hp=1;this.lastVowReady=false;this.shieldUntil=this.time.now+1500;
      const vow=this.add.text(this.player.x,this.player.y-42,'ПОСЛЕДНЯЯ КЛЯТВА',{fontFamily:'monospace',fontSize:'10px',color:'#e4c28e',fontStyle:'bold'}).setOrigin(0.5).setDepth(40);
      this.tweens.add({targets:vow,y:vow.y-28,alpha:0,duration:1100,onComplete:()=>vow.destroy()});
    } else this.hp=Math.max(0,this.hp-amount);
    this.player.setTint(0xff7777);this.time.delayedCall(130,()=>{if(this.player?.active)this.player.clearTint();});
    if(this.hp<=0){this.gameOver=true;this.moveVector={x:0,y:0};(this.player.body as Phaser.Physics.Arcade.Body).setVelocity(0,0);try{window.localStorage.removeItem('tod-run');}catch{/* Storage may be unavailable. */}if(this.dungeonMode)this.clearDungeonCheckpoint();if(!this.deathRewarded){this.deathRewarded=true;this.meta.souls+=Math.max(5,this.floor*3+this.kills);this.saveMeta();}}
    this.emitHud(true);
  }

  private killEnemy(enemy:EnemyState){
    if(!this.enemies.includes(enemy))return;
    this.enemies=this.enemies.filter(e=>e!==enemy);enemy.healthBg.destroy();enemy.healthFill.destroy();enemy.sprite.destroy();this.kills++;
    if(enemy.def.elite){
      const bonusGold=18+this.floor*4;
      this.gold+=bonusGold;
      if(Math.random()<0.42){
        const eliteReward=rollLoot(this.floor+5);
        this.inventory.push(eliteReward);
        this.game.events.emit('tower:reward',{reward:eliteReward,elite:true});
      }
      const burst=this.add.circle(enemy.sprite.x,enemy.sprite.y,12,0xffd27a,0.75).setDepth(28);
      this.tweens.add({targets:burst,scale:3.4,alpha:0,duration:320,onComplete:()=>burst.destroy()});
    }
    const earned=Math.round(enemy.def.xp*(1+(this.floor-1)*0.07));
    this.xp+=earned;
    while(this.xp>=this.xpNext){this.xp-=this.xpNext;this.level++;this.xpNext=Math.round(this.xpNext*1.28);this.maxHp+=8;this.hp=Math.min(this.maxHp,this.hp+28);this.damageBonus+=1;}
    if(this.enemies.length===0)this.clearFloor();
    this.emitHud(true);
  }

  private clearFloor(){
    this.cleared=true;this.moveVector={x:0,y:0};
    (this.player.body as Phaser.Physics.Arcade.Body).setVelocity(0,0);
    // Boss floors guarantee at least a rare reward, so milestone victories feel meaningful.
    const reward=rollLoot(this.floor,this.bossFloor?'Редкий':undefined);
    let shownReward=reward;
    this.inventory.push(reward);
    if(this.dungeonMode&&this.bossFloor){
      const artifacts:Record<typeof this.dungeonTier,LootItem>={
        green:{id:'dungeon-artifact-green',name:'Изумрудный оберег',kind:'artifact',rarity:'Необычный',description:'+10% к максимальному здоровью.',power:10,icon:'✧',color:'#79b987'},
        yellow:{id:'dungeon-artifact-yellow',name:'Солнечная печать',kind:'artifact',rarity:'Редкий',description:'+8 к урону и +5% к шансу критического удара.',power:8,icon:'☼',color:'#e4c75e'},
        orange:{id:'dungeon-artifact-orange',name:'Сердце кузни',kind:'artifact',rarity:'Эпический',description:'+16 к урону после уклонения.',power:16,icon:'◆',color:'#e89b60'},
        red:{id:'dungeon-artifact-red',name:'Кровавый кристалл',kind:'artifact',rarity:'Легендарный',description:'+18% к урону по боссам.',power:18,icon:'♦',color:'#e17b7b'},
        blue:{id:'dungeon-artifact-blue',name:'Ледяное ядро',kind:'artifact',rarity:'Легендарный',description:'Получаемый урон снижен на 8%.',power:8,icon:'❄',color:'#79bce8'},
        purple:{id:'dungeon-artifact-purple',name:'Око Бездны',kind:'artifact',rarity:'Мифический',description:'+20 к урону и +12% к здоровью.',power:20,icon:'◉',color:'#c09ae8'}
      };
      this.dungeonArtifactClaims=this.loadDungeonClaims();
      const artifact=artifacts[this.dungeonTier];
      if(!this.dungeonArtifactClaims.has(artifact.id)){
        this.inventory.push(artifact);this.dungeonArtifactClaims.add(artifact.id);this.saveDungeonClaims();shownReward=artifact;
      }else{
        this.gold+=100+this.floor*5;
        shownReward={...reward,name:'Повторная награда заменена золотом',description:'Уникальный артефакт этого подземелья уже получен. Начислено дополнительное золото.'};
      }
      this.dungeonComplete=true;
    }
    if(this.secretTrialActive){
      const secretReward=rollLoot(this.floor+8);
      this.inventory.push(secretReward);
      this.gold+=90+this.floor*5;
      this.add.text(480,315,'ТАЙНИК РАЗЛОМАН: '+secretReward.name,{fontFamily:'monospace',fontSize:'10px',color:'#d6b7ff'}).setOrigin(0.5).setDepth(60);
    }
    this.gold+=35+this.floor*9+(this.bossFloor?120:0);
    this.xp+=35+this.floor*12;
    while(this.xp>=this.xpNext){this.xp-=this.xpNext;this.level++;this.xpNext=Math.round(this.xpNext*1.28);this.maxHp+=8;this.hp=Math.min(this.maxHp,this.hp+28);this.damageBonus+=1;}
    if(this.dungeonMode){if(this.dungeonComplete)this.clearDungeonCheckpoint();else this.saveDungeonCheckpoint();}
    this.add.text(480,250,'ЭТАЖ ОЧИЩЕН',{fontFamily:'monospace',fontSize:'24px',color:'#f4d18c',fontStyle:'bold'}).setOrigin(0.5).setDepth(60);
    this.add.text(480,280,'НАГРАДА ПОЛУЧЕНА',{fontFamily:'monospace',fontSize:'12px',color:'#a9b5c6'}).setOrigin(0.5).setDepth(60);
    // Persist only completed-floor checkpoints; mid-floor chest saves could replay the same floor and rewards.
    if(!this.dungeonMode)this.saveRun();
    this.emitHud(true,{reward:shownReward});
  }

  private nextFloor(){
    if(this.dungeonMode){
      if(!this.cleared||this.gameOver||this.dungeonComplete||this.dungeonRoom>=this.dungeonRooms)return;
      this.dungeonRoom++;this.floor++;this.hp=Math.min(this.maxHp,this.hp+Math.ceil(this.maxHp*0.04));this.spawnFloor();this.saveDungeonCheckpoint();return;
    }
    if(!this.cleared||this.gameOver)return;
    this.floor++;this.hp=Math.min(this.maxHp,this.hp+Math.ceil(this.maxHp*0.08));this.spawnFloor();
  }

  private restartRun(){if(this.dungeonMode){this.startDungeon({heroId:this.heroId,tier:this.dungeonTier});return;}this.startRun(this.heroId);}

  private async restoreCloudSave(){
    try{
      const remote=await loadCloudSave();
      if(remote){
        const parseLocal=(key:string):any=>{
          try{const raw=window.localStorage.getItem(key);return raw?JSON.parse(raw):null;}catch{return null;}
        };
        const localRun=parseLocal('tod-run');
        const remoteRun=remote.tower_run;
        const localFloor=typeof localRun?.floor==='number'?localRun.floor:0;
        const remoteFloor=typeof remoteRun?.floor==='number'?remoteRun.floor:0;
        const preferLocal=isLocalCloudSaveNewer(remote.updated_at)||(!window.localStorage.getItem('tod-local-updated-at')&&localFloor>remoteFloor);
        if(!preferLocal){
          if(remoteRun)window.localStorage.setItem('tod-run',JSON.stringify(remoteRun));
          else window.localStorage.removeItem('tod-run');
        }

        const localMeta=parseLocal('tod-meta')||{};
        const remoteMeta=remote.meta||{};
        const selectedMeta=preferLocal?localMeta:remoteMeta;
        const mergedMeta={
          souls:Math.max(0,Number(selectedMeta.souls)||0),
          damage:Math.max(0,Number(selectedMeta.damage)||0),
          vitality:Math.max(0,Number(selectedMeta.vitality)||0)
        };
        window.localStorage.setItem('tod-meta',JSON.stringify(mergedMeta));

        if((!preferLocal||!window.localStorage.getItem('tod-selected-hero'))&&typeof remote.profile?.selectedHero==='string'&&HERO_CLASSES.some(hero=>hero.id===remote.profile?.selectedHero)){
          window.localStorage.setItem('tod-selected-hero',remote.profile.selectedHero);
        }
        if((!preferLocal||!window.localStorage.getItem('tod-profile-name')||window.localStorage.getItem('tod-profile-name')==='Путник')&&typeof remote.profile?.profileName==='string'){
          window.localStorage.setItem('tod-profile-name',remote.profile.profileName);
        }
        const localBest=Number(window.localStorage.getItem('tod-best')||0);
        const remoteBest=Number(remote.profile?.bestFloor)||0;
        window.localStorage.setItem('tod-best',String(Math.max(localBest,remoteBest)));

        const localClaims=this.loadDungeonClaims();
        const remoteClaims=Array.isArray(remote.dungeon_artifacts)?remote.dungeon_artifacts:[];
        remoteClaims.forEach(value=>{if(typeof value==='string')localClaims.add(value);});
        window.localStorage.setItem('tod-dungeon-artifacts',JSON.stringify([...localClaims]));

        if(!preferLocal){
          if(remote.dungeon_run&&typeof remote.dungeon_run==='object')window.localStorage.setItem('tod-dungeon-run',JSON.stringify(remote.dungeon_run));
          else window.localStorage.removeItem('tod-dungeon-run');
        }
      }
      this.meta=this.loadMeta();
      queueCloudSave();
      this.emitHud(true);
    }catch{/* Cloud sync is optional; local progress remains playable. */}
  }

  private isValidSavedRun(value:Partial<SavedRun>|null):value is SavedRun{
    if(!value)return false;
    const validHero=HERO_CLASSES.some(hero=>hero.id===value.heroId);
    const numeric=['floor','hp','maxHp','xp','xpNext','level','gold','kills','damageBonus','hpBonus','critBonus','attackCount','metaDamage','metaVitality'] as const;
    if(value.version!==1||!validHero||numeric.some(key=>typeof value[key]!=='number'||!Number.isFinite(value[key])||(value[key] as number)<0))return false;
    if(!Array.isArray(value.inventory)||!value.inventory.every(item=>item&&typeof item.id==='string'&&typeof item.name==='string'&&typeof item.power==='number'))return false;
    if(!Array.isArray(value.equipped)||!value.equipped.every(id=>typeof id==='string'))return false;
    if(typeof value.lastVowReady!=='boolean'||!value.setBonusTiers||typeof value.setBonusTiers!=='object')return false;
    return (value.floor??0)>=1&&(value.maxHp??0)>=1&&(value.xpNext??0)>=1;
  }

  private loadRun():SavedRun|null{
    try{
      const raw=window.localStorage.getItem('tod-run');
      if(!raw)return null;
      const value=JSON.parse(raw) as Partial<SavedRun>;
      return this.isValidSavedRun(value)?value:null;
    }catch{return null;}
  }

  private loadDungeonRun():DungeonCheckpoint|null{
    try{
      const raw=window.localStorage.getItem('tod-dungeon-run');
      if(!raw)return null;
      const value=JSON.parse(raw) as Partial<DungeonCheckpoint>;
      const tiers=['green','yellow','orange','red','blue','purple'];
      if(value.version!==1||!tiers.includes(value.tier??'')||typeof value.room!=='number'||typeof value.rooms!=='number'||value.room<1||value.rooms<value.room||!this.isValidSavedRun(value.run??null))return null;
      return value as DungeonCheckpoint;
    }catch{return null;}
  }

  private createSavedRun(floor=this.cleared?this.floor+1:this.floor):SavedRun{
    return {
      version:1,heroId:this.heroId,floor,
      hp:this.hp,maxHp:this.maxHp,xp:this.xp,xpNext:this.xpNext,level:this.level,
      gold:this.gold,kills:this.kills,damageBonus:this.damageBonus,hpBonus:this.hpBonus,
      critBonus:this.critBonus,attackCount:this.attackCount,lastVowReady:this.lastVowReady,
      inventory:this.inventory,equipped:this.equipped,setBonusTiers:this.setBonusTiers,
      metaDamage:this.meta.damage,metaVitality:this.meta.vitality
    };
  }

  private saveRun(){
    if(!this.heroDef||this.gameOver)return;
    try{window.localStorage.setItem('tod-run',JSON.stringify(this.createSavedRun()));queueCloudSave();}catch{/* Keep the run playable if storage is full or blocked. */}
  }

  private saveDungeonCheckpoint(){
    if(!this.heroDef||this.gameOver||this.dungeonComplete||this.dungeonRoom>=this.dungeonRooms)return;
    const checkpoint:DungeonCheckpoint={version:1,tier:this.dungeonTier,room:this.dungeonRoom+1,rooms:this.dungeonRooms,run:this.createSavedRun(this.floor+1)};
    try{window.localStorage.setItem('tod-dungeon-run',JSON.stringify(checkpoint));queueCloudSave();}catch{/* Keep the expedition playable if storage is unavailable. */}
  }

  private clearDungeonCheckpoint(){
    try{window.localStorage.removeItem('tod-dungeon-run');queueCloudSave();}catch{/* Storage may be unavailable. */}
  }

  private async continueDungeon(){
    await this.cloudReady;
    const checkpoint=this.loadDungeonRun();
    if(!checkpoint){this.emitHud(true);return;}
    const saved=checkpoint.run;
    this.heroId=saved.heroId;
    this.heroDef=HERO_CLASSES.find(hero=>hero.id===saved.heroId)??HERO_CLASSES[1];
    this.meta=this.loadMeta();
    const extraDamage=Math.max(0,this.meta.damage-saved.metaDamage);
    const extraVitality=Math.max(0,this.meta.vitality-saved.metaVitality);
    this.dungeonMode=true;this.dungeonTier=checkpoint.tier;this.dungeonRoom=checkpoint.room;this.dungeonRooms=checkpoint.rooms;this.dungeonComplete=false;
    this.floor=saved.floor;this.maxHp=saved.maxHp+extraVitality*12;this.hp=Math.min(saved.hp+extraVitality*12,this.maxHp);
    this.xp=saved.xp;this.xpNext=saved.xpNext;this.level=saved.level;
    this.gold=saved.gold;this.kills=saved.kills;this.damageBonus=saved.damageBonus+extraDamage;
    this.hpBonus=saved.hpBonus+extraVitality*12;this.critBonus=saved.critBonus;this.attackCount=saved.attackCount;
    this.lastVowReady=saved.lastVowReady;this.inventory=[...saved.inventory];
    this.equipped=[...saved.equipped];this.setBonusTiers={...saved.setBonusTiers};
    this.deathRewarded=false;this.cleared=false;this.gameOver=false;
    this.abilityReadyAt=0;this.dodgeReadyAt=0;this.shieldUntil=0;
    this.spawnFloor();this.emitHud(true);
  }

  private async continueRun(){
    await this.cloudReady;
    const saved=this.loadRun();
    if(!saved){this.emitHud(true);return;}
    this.heroId=saved.heroId;
    this.heroDef=HERO_CLASSES.find(hero=>hero.id===saved.heroId)??HERO_CLASSES[1];
    this.meta=this.loadMeta();
    const extraDamage=Math.max(0,this.meta.damage-saved.metaDamage);
    const extraVitality=Math.max(0,this.meta.vitality-saved.metaVitality);
    this.floor=saved.floor;this.maxHp=saved.maxHp+extraVitality*12;this.hp=Math.min(saved.hp+extraVitality*12,this.maxHp);
    this.xp=saved.xp;this.xpNext=saved.xpNext;this.level=saved.level;
    this.gold=saved.gold;this.kills=saved.kills;this.damageBonus=saved.damageBonus+extraDamage;
    this.hpBonus=saved.hpBonus+extraVitality*12;this.critBonus=saved.critBonus;this.attackCount=saved.attackCount;
    this.lastVowReady=saved.lastVowReady;this.inventory=[...saved.inventory];
    this.equipped=[...saved.equipped];this.setBonusTiers={...saved.setBonusTiers};
    this.deathRewarded=false;this.cleared=false;this.gameOver=false;
    this.abilityReadyAt=0;this.dodgeReadyAt=0;this.shieldUntil=0;
    this.spawnFloor();this.emitHud(true);
  }

  private loadDungeonClaims():Set<string>{try{const raw=JSON.parse(window.localStorage.getItem('tod-dungeon-artifacts')||'[]');return new Set(Array.isArray(raw)?raw.filter((v):v is string=>typeof v==='string'):[]);}catch{return new Set();}}
  private saveDungeonClaims(){try{window.localStorage.setItem('tod-dungeon-artifacts',JSON.stringify([...this.dungeonArtifactClaims]));queueCloudSave();}catch{/* Optional local persistence. */}}

  private loadMeta(){
    try{
      const raw=window.localStorage.getItem('tod-meta');
      const value=raw?JSON.parse(raw):{};
      return {souls:Math.max(0,Number(value.souls)||0),damage:Math.max(0,Number(value.damage)||0),vitality:Math.max(0,Number(value.vitality)||0)};
    }catch{return {souls:0,damage:0,vitality:0};}
  }

  private saveMeta(){window.localStorage.setItem('tod-meta',JSON.stringify(this.meta));queueCloudSave();}

  private upgradeMeta(kind:string){
    const cost=kind==='damage'?30+this.meta.damage*25:30+this.meta.vitality*25;
    if(this.meta.souls<cost)return;
    this.meta.souls-=cost;
    if(kind==='damage'){this.meta.damage++;this.damageBonus++; }
    if(kind==='vitality'){this.meta.vitality++;this.hpBonus+=12;this.maxHp+=12;this.hp=Math.min(this.maxHp,this.hp+12);}
    this.saveMeta();if(this.cleared)this.saveRun();this.emitHud(true);
  }

  private emitHud(force=false,extra:Record<string,unknown>={}){
    const theme=this.floor?this.getTheme():{name:'ПРЕДДВЕРИЕ',sub:'Башня ждёт'};
    const data:TowerHud={continueAvailable:!this.dungeonMode&&this.loadRun()!==null,continueDungeonAvailable:this.loadDungeonRun()!==null,floor:this.floor,floorName:this.dungeonMode?'ПОДЗЕМЕЛЬЕ':theme.name,floorSub:this.dungeonMode?this.dungeonTier.toUpperCase()+' · КОМНАТА '+this.dungeonRoom+'/'+this.dungeonRooms:theme.sub,hp:this.hp,maxHp:this.maxHp,xp:this.xp,xpNext:this.xpNext,level:this.level,gold:this.gold,kills:this.kills,remaining:this.enemies.length,heroId:this.heroId,inventory:[...this.inventory],equipped:[...this.equipped],cleared:this.cleared,gameOver:this.gameOver,boss:this.bossFloor,abilityReady:this.time.now>=this.abilityReadyAt,souls:this.meta.souls,metaDamage:this.meta.damage,metaVitality:this.meta.vitality,dungeonMode:this.dungeonMode,dungeonRoom:this.dungeonRoom,dungeonRooms:this.dungeonRooms,dungeonTier:this.dungeonTier,dungeonComplete:this.dungeonComplete};
    this.game.events.emit('tower:hud',data);
    if(Object.keys(extra).length)this.game.events.emit('tower:reward',extra);
  }

  private getTheme(){return requireTheme(this.floor);}
}

function requireTheme(floor:number){ 
  const themes=[
    {name:'ЗАБЫТЫЕ КАТАКОМБЫ',sub:'Там, где кости помнят имена'},
    {name:'ПРОКЛЯТЫЙ ЛЕС',sub:'Корни питаются страхом'},
    {name:'ПОДЗЕМНАЯ ТЮРЬМА',sub:'Двери открываются только изнутри'},
    {name:'ЗАБРОШЕННЫЙ ХРАМ',sub:'Молитвы давно стали проклятиями'},
    {name:'ЛАВОВЫЕ ПЕЩЕРЫ',sub:'Камень дышит раскалённым воздухом'},
    {name:'ЦАРСТВО НЕЖИТИ',sub:'Каждая тень здесь принадлежит мёртвым'},
    {name:'СЕРДЦЕ БАШНИ',sub:'Здесь заканчиваются старые легенды'}
  ];
  return themes[Math.floor((floor-1)/5)%themes.length];
}