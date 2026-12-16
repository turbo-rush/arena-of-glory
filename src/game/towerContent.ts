export type HeroId = 'mage' | 'knight' | 'archer' | 'swordsman' | 'barbarian' | 'mercenary';
export type Rarity = 'Обычный' | 'Необычный' | 'Редкий' | 'Эпический' | 'Легендарный' | 'Мифический';
export type ItemKind = 'weapon' | 'armor' | 'artifact' | 'potion';

export interface HeroClass {
  id: HeroId;
  name: string;
  title: string;
  description: string;
  role: string;
  color: string;
  accent: string;
  hp: number;
  damage: number;
  speed: number;
  range: number;
  ability: string;
  abilityText: string;
  symbol: string;
}

export const HERO_CLASSES: HeroClass[] = [
  { id:'mage', name:'Маг', title:'ПОВЕЛИТЕЛЬ ПЛАМЕНИ', description:'Сокрушает толпы врагов магией стихий. Хрупок, но смертельно опасен на расстоянии.', role:'Магический урон', color:'#7659e8', accent:'#bba8ff', hp:82, damage:22, speed:178, range:250, ability:'ВЗРЫВ БЕЗДНЫ', abilityText:'Взрывная волна наносит урон всем врагам вокруг.', symbol:'✦' },
  { id:'knight', name:'Рыцарь', title:'ПОСЛЕДНИЙ СТРАЖ', description:'Тяжёлая броня, стойкость и точные удары. Может пережить то, что убьёт остальных.', role:'Защита и контратаки', color:'#648aa8', accent:'#c3e6f4', hp:142, damage:17, speed:142, range:66, ability:'КЛЯТВА СТРАЖА', abilityText:'На несколько секунд получает мощный щит.', symbol:'♜' },
  { id:'archer', name:'Лучник', title:'ТЕНЬ ОХОТНИКА', description:'Держит дистанцию, поражает цели точными выстрелами и не даёт врагам приблизиться.', role:'Дальний бой', color:'#4b9975', accent:'#a8efbd', hp:94, damage:18, speed:190, range:300, ability:'ЗАЛП ОХОТНИКА', abilityText:'Выпускает град стрел по ближайшим противникам.', symbol:'➶' },
  { id:'swordsman', name:'Мечник', title:'КЛИНОК БЕЗ ИМЕНИ', description:'Молниеносные выпады и серии ударов. Награждает агрессивную и точную игру.', role:'Комбо и мобильность', color:'#c26a45', accent:'#ffd0a1', hp:108, damage:20, speed:205, range:82, ability:'ПРИЗРАЧНЫЙ РЫВОК', abilityText:'Мгновенно сближается с целью и наносит сокрушительный удар.', symbol:'⚔' },
  { id:'barbarian', name:'Варвар', title:'ЯРОСТЬ СЕВЕРА', description:'Медленный и беспощадный. Чем ближе враги, тем опаснее становится его ярость.', role:'Тяжёлый ближний бой', color:'#b34d4d', accent:'#ffb2a1', hp:158, damage:27, speed:132, range:76, ability:'КРОВАВАЯ ВРАЖДА', abilityText:'Круговая атака с повышенным уроном.', symbol:'✹' },
  { id:'mercenary', name:'Наёмник', title:'ДОЛГ ЗА КРОВЬ', description:'Яды, грязные приёмы и быстрые клинки. Побеждает изматывая противника.', role:'Яд и критические удары', color:'#a58a4e', accent:'#f1d78d', hp:100, damage:19, speed:198, range:78, ability:'ЯДОВИТОЕ ОБЛАКО', abilityText:'Отравляет всех врагов в области вокруг героя.', symbol:'☠' }
];

export interface MonsterDef {
  id: string;
  name: string;
  hp: number;
  damage: number;
  speed: number;
  range: number;
  xp: number;
  color: string;
  ranged?: boolean;
  boss?: boolean;
  elite?: boolean;
  affix?: string;
}

export const MONSTERS: MonsterDef[] = [
  { id:'skeleton', name:'Костяной страж', hp:42, damage:12, speed:76, range:34, xp:24, color:'#c8c2ad' },
  { id:'goblin', name:'Пещерный гоблин', hp:30, damage:10, speed:126, range:32, xp:22, color:'#83a35b' },
  { id:'cultist', name:'Культист пепла', hp:35, damage:11, speed:68, range:230, xp:28, color:'#a06bc2', ranged:true },
  { id:'spider', name:'Чёрная вдова', hp:28, damage:9, speed:145, range:30, xp:20, color:'#7b536d' },
  { id:'wraith', name:'Проклятый дух', hp:48, damage:15, speed:88, range:38, xp:34, color:'#5eafba' },
  { id:'brute', name:'Пепельный громила', hp:82, damage:21, speed:54, range:42, xp:42, color:'#9d6651' },
  { id:'shaman', name:'Болотный шаман', hp:44, damage:17, speed:62, range:260, xp:38, color:'#6d9d91', ranged:true },
  { id:'mimic', name:'Живой сундук', hp:68, damage:19, speed:104, range:35, xp:46, color:'#9b7550' }
];

export const BOSSES: MonsterDef[] = [
  { id:'bone-king', name:'Повелитель костей', hp:420, damage:23, speed:76, range:52, xp:180, color:'#e4d8b8', boss:true },
  { id:'soul-eater', name:'Пожиратель душ', hp:510, damage:27, speed:86, range:210, xp:220, color:'#9a64bd', ranged:true, boss:true },
  { id:'abyss-king', name:'Король Бездны', hp:680, damage:32, speed:104, range:64, xp:300, color:'#d05d75', boss:true }
];

export interface LootItem {
  id: string;
  name: string;
  kind: ItemKind;
  rarity: Rarity;
  description: string;
  power: number;
  icon: string;
  color: string;
  setId?: string;
  setName?: string;
  setPieceId?: string;
  upgradeLevel?: number;
}

const LOOT: LootItem[] = [
  { id:'rustfang', name:'Клык ржавчины', kind:'weapon', rarity:'Обычный', description:'+4 к урону оружия.', power:4, icon:'⚔', color:'#aaa79b' },
  { id:'ashguard', name:'Пепельный наруч', kind:'armor', rarity:'Обычный', description:'+12 к максимальному здоровью.', power:12, icon:'◈', color:'#aaa79b' },
  { id:'hunter-mark', name:'Знак охотника', kind:'artifact', rarity:'Необычный', description:'+6% к шансу критического удара.', power:6, icon:'✧', color:'#79b987' },
  { id:'ember-edge', name:'Кромка углей', kind:'weapon', rarity:'Редкий', description:'+9 к урону. Удары поджигают цель.', power:9, icon:'⚔', color:'#6aa7d9' },
  { id:'iron-heart', name:'Железное сердце', kind:'artifact', rarity:'Редкий', description:'+28 к здоровью и сопротивление яду.', power:28, icon:'♥', color:'#6aa7d9' },
  { id:'veil-cloak', name:'Плащ сумрачной тени', kind:'armor', rarity:'Эпический', description:'+42 к здоровью. Уклонение перезаряжается быстрее.', power:42, icon:'◈', color:'#a779d5' },
  { id:'king-sword', name:'Меч павшего короля', kind:'weapon', rarity:'Легендарный', description:'+20 к урону. Каждый третий удар вызывает кровотечение.', power:20, icon:'⚔', color:'#e0a84c' },
  { id:'abyss-heart', name:'Сердце Бездны', kind:'artifact', rarity:'Мифический', description:'+30% к магическому урону, но -15% к максимальному здоровью.', power:30, icon:'✦', color:'#ec6a87' },
  { id:'dragon-blood', name:'Кровь дракона', kind:'artifact', rarity:'Легендарный', description:'+18 к урону огнём и сопротивление огню.', power:18, icon:'♨', color:'#e0a84c' },
  { id:'last-vow', name:'Последняя клятва', kind:'armor', rarity:'Эпический', description:'+35 к здоровью. Один раз спасает от смертельного удара.', power:35, icon:'♜', color:'#a779d5' },
  { id:'soul-needle', name:'Игла душ', kind:'weapon', rarity:'Мифический', description:'+25 к урону. Восстанавливает здоровье при критическом ударе.', power:25, icon:'⚔', color:'#ec6a87' },
  { id:'golden-flask', name:'Флакон жизненной эссенции', kind:'potion', rarity:'Необычный', description:'Восстанавливает 35 здоровья.', power:35, icon:'♧', color:'#79b987' },
  { id:'graveguard-helm', name:'Шлем последнего дозора', kind:'armor', rarity:'Редкий', description:'+18 к здоровью. Часть комплекта Стража могил.', power:18, icon:'♜', color:'#6aa7d9', setId:'graveguard', setName:'Страж могил', setPieceId:'graveguard-helm' },
  { id:'graveguard-heart', name:'Сердце каменного стража', kind:'artifact', rarity:'Эпический', description:'+12 к здоровью. Часть комплекта Стража могил.', power:12, icon:'♥', color:'#a779d5', setId:'graveguard', setName:'Страж могил', setPieceId:'graveguard-heart' },
  { id:'graveguard-plate', name:'Поножи вечной стражи', kind:'armor', rarity:'Легендарный', description:'+26 к здоровью. Часть комплекта Стража могил.', power:26, icon:'◈', color:'#e0a84c', setId:'graveguard', setName:'Страж могил', setPieceId:'graveguard-plate' },
  { id:'stormblade-edge', name:'Клинок грозового зова', kind:'weapon', rarity:'Редкий', description:'+8 к урону. Часть комплекта Грозовой охоты.', power:8, icon:'⚔', color:'#6aa7d9', setId:'stormhunt', setName:'Грозовая охота', setPieceId:'stormblade-edge' },
  { id:'stormhunt-charm', name:'Талисман молнии', kind:'artifact', rarity:'Эпический', description:'+5% к критическому удару. Часть комплекта Грозовой охоты.', power:5, icon:'ϟ', color:'#a779d5', setId:'stormhunt', setName:'Грозовая охота', setPieceId:'stormhunt-charm' },
  { id:'stormhunt-boots', name:'Сапоги раскатного грома', kind:'armor', rarity:'Легендарный', description:'+22 к здоровью. Часть комплекта Грозовой охоты.', power:22, icon:'◈', color:'#e0a84c', setId:'stormhunt', setName:'Грозовая охота', setPieceId:'stormhunt-boots' },
  { id:'voidfang-dagger', name:'Кинжал пустотного жала', kind:'weapon', rarity:'Эпический', description:'+12 к урону. Часть комплекта Пустотного жала.', power:12, icon:'†', color:'#a779d5', setId:'voidfang', setName:'Пустотное жало', setPieceId:'voidfang-dagger' },
  { id:'voidfang-eye', name:'Око бездны', kind:'artifact', rarity:'Легендарный', description:'+7% к критическому удару. Часть комплекта Пустотного жала.', power:7, icon:'◉', color:'#e0a84c', setId:'voidfang', setName:'Пустотное жало', setPieceId:'voidfang-eye' },
  { id:'voidfang-mantle', name:'Мантия беззвёздной ночи', kind:'armor', rarity:'Мифический', description:'+28 к здоровью. Часть комплекта Пустотного жала.', power:28, icon:'◈', color:'#ec6a87', setId:'voidfang', setName:'Пустотное жало', setPieceId:'voidfang-mantle' }
];

const rarityWeight: Record<Rarity, number> = {
  'Обычный': 48, 'Необычный': 25, 'Редкий': 15, 'Эпический': 8, 'Легендарный': 3, 'Мифический': 1
};

export function rollLoot(floor: number, minimumRarity?: Rarity): LootItem {
  const boost = Math.min(12, Math.floor(floor / 8));
  const rarityOrder: Rarity[] = ['Обычный','Необычный','Редкий','Эпический','Легендарный','Мифический'];
  const minimumIndex = minimumRarity ? rarityOrder.indexOf(minimumRarity) : 0;
  const eligibleLoot = LOOT.filter(item => item.kind !== 'artifact' && rarityOrder.indexOf(item.rarity) >= minimumIndex);
  const weighted = eligibleLoot.map(item => {
    const base = rarityWeight[item.rarity];
    const high = ['Эпический','Легендарный','Мифический'].includes(item.rarity);
    return { item, weight: Math.max(1, base + (high ? boost : -Math.floor(boost / 2))) };
  });
  const total = weighted.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = Math.random() * total;
  const picked = weighted.find(entry => (roll -= entry.weight) <= 0)?.item ?? LOOT[0];
  return { ...picked, id: picked.id + '-' + Date.now() + '-' + Math.floor(Math.random()*9999) };
}

const BOSS_RELICS: Record<string, LootItem> = {
  'bone-king': { id:'bone-crown', name:'Корона костяного владыки', kind:'artifact', rarity:'Легендарный', description:'+34 к максимальному здоровью и восстанавливает 8 здоровья после победы над боссом.', power:34, icon:'♛', color:'#e0c58c' },
  'soul-eater': { id:'soul-phylactery', name:'Филактерий пожирателя', kind:'artifact', rarity:'Легендарный', description:'+12% к шансу критического удара и +8 к урону.', power:12, icon:'✦', color:'#b68be8' },
  'abyss-king': { id:'abyss-sigil', name:'Печать короля Бездны', kind:'artifact', rarity:'Мифический', description:'+18 к урону и +18% к максимальному здоровью.', power:18, icon:'◉', color:'#ed718e' }
};

export function rollBossLoot(bossId: string): LootItem {
  const relic = BOSS_RELICS[bossId] ?? BOSS_RELICS['bone-king'];
  return { ...relic, id: relic.id + '-' + Date.now() + '-' + Math.floor(Math.random()*9999) };
}

export function floorTheme(floor: number) {
  const themes = [
    { name:'ЗАБЫТЫЕ КАТАКОМБЫ', sub:'Там, где кости помнят имена', color:'#9c8c78' },
    { name:'ПРОКЛЯТЫЙ ЛЕС', sub:'Корни питаются страхом', color:'#6d9871' },
    { name:'ПОДЗЕМНАЯ ТЮРЬМА', sub:'Двери открываются только изнутри', color:'#8294a8' },
    { name:'ЗАБРОШЕННЫЙ ХРАМ', sub:'Молитвы давно стали проклятиями', color:'#c1a06b' },
    { name:'ЛАВОВЫЕ ПЕЩЕРЫ', sub:'Камень дышит раскалённым воздухом', color:'#c46c4c' },
    { name:'ЦАРСТВО НЕЖИТИ', sub:'Каждая тень здесь принадлежит мёртвым', color:'#8772ad' },
    { name:'СЕРДЦЕ БАШНИ', sub:'Здесь заканчиваются старые легенды', color:'#bd637b' }
  ];
  return themes[Math.floor((floor - 1) / 5) % themes.length];
}

export function monsterForFloor(floor: number, index: number): MonsterDef {
  const pool = MONSTERS.slice(0, Math.min(MONSTERS.length, 3 + Math.floor(floor / 4)));
  return pool[(index + floor + Math.floor(Math.random() * pool.length)) % pool.length];
}

export function bossForFloor(floor: number): MonsterDef {
  const index = Math.min(BOSSES.length - 1, Math.floor((floor - 5) / 20));
  return BOSSES[index];
}