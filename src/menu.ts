import './menu.css';
import { analyticsConfigured, getAnalyticsConsent, setAnalyticsConsent } from './game/analytics';
import { economy, THEMES, type MapTheme } from './game/economy';
import { SKINS, skinPreviewSvg, type ShipSkin } from './game/skins';

type Mode = 'normal' | 'training';
type Page = 'home' | 'shop' | 'rules' | 'journal';
type ShopPage = 'skins' | 'themes' | 'supplies';
type Options = { onPlay: (mode: Mode) => void; onResume?: () => void };
const fmt = (n: number) => new Intl.NumberFormat('ru-RU').format(n);
const titles: Record<Page,string> = { home: 'Терминал', shop: 'Магазин', rules: 'Инструктаж', journal: 'Журнал смен' };
const tabs = Object.keys(titles) as Page[];
const emblem = `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><rect x="1" y="1" width="46" height="46" rx="11" stroke="currentColor" stroke-opacity=".45"/><path d="M8 32q4 3 8 0 4 3 8 0 4 3 8 0 4 3 8 0M11 28h26l-5-8h-5v-6h-6v6h-5l-5 8zm7-8 1-3m11 3-1-3m-9 7h8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const chart = `<svg class="hq-chart" viewBox="0 0 540 400" aria-hidden="true"><defs><pattern id="hq-grid" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0V32" fill="none" stroke="#83b9ac" stroke-opacity=".12"/></pattern><radialGradient id="hq-water"><stop stop-color="#284f59"/><stop offset="1" stop-color="#122b33"/></radialGradient></defs><rect width="540" height="400" fill="url(#hq-water)"/><rect width="540" height="400" fill="url(#hq-grid)"/><g fill="none" stroke="#89b7b4" stroke-opacity=".14"><ellipse cx="270" cy="220" rx="226" ry="102"/><ellipse cx="270" cy="220" rx="185" ry="77"/><ellipse cx="270" cy="220" rx="145" ry="53"/><ellipse cx="270" cy="220" rx="106" ry="31"/></g><path d="M0 0h540v69l-77 4-41-21-35 22-88-3-58-24-58 19-93 18-54 24L0 88zM0 315l58-26 75 30 55 81H0zM540 304l-54 13-58 52-64 31h176z" fill="#314e43" stroke="#84a89b" stroke-width="1.3"/><g fill="none" stroke-linecap="round"><path d="M167 327l35-100Q122 169 118 100M367 327l-42-100q93-58 96-127" stroke="#77ddc0" stroke-width="5" stroke-opacity=".12"/><path d="M167 327l35-100Q122 169 118 100" stroke="#8adac0" stroke-width="2.4" stroke-dasharray="8 9"/><path d="M367 327l-42-100q93-58 96-127" stroke="#efb586" stroke-width="2.4" stroke-dasharray="8 9"/><path d="M202 227 421 100M325 227 118 100" stroke="#b3c7b9" stroke-opacity=".35" stroke-dasharray="2 8"/><path d="M97 100h42m261 0h42" stroke="#eae8d5" stroke-width="3"/></g><g font-family="system-ui" font-size="11" font-weight="700" letter-spacing="1"><text x="80" y="88" fill="#8adac0">▲ РУССКИЙ</text><text x="395" y="88" fill="#efb586">◆ ЗОЛОТОЙ</text><text x="135" y="351" fill="#8adac0">ВХОД А</text><text x="340" y="351" fill="#efb586">ВХОД Б</text><circle cx="202" cy="227" r="16" fill="#19353a" stroke="#8adac0"/><text x="198" y="231" fill="#8adac0">А</text><circle cx="325" cy="227" r="16" fill="#19353a" stroke="#efb586"/><text x="321" y="231" fill="#efb586">Б</text></g><g transform="translate(185 278) rotate(17)"><path d="M-7 13V-2L0-16 7-2V13Z" stroke="#eae8d5" fill="#898c71" stroke-width="2"/><rect x="-4" y="-4" width="8" height="10" fill="#284f59"/></g><g transform="translate(352 284) rotate(-20)"><path d="M-7 13V-2L0-16 7-2V13Z" stroke="#eae8d5" fill="#a36544" stroke-width="2"/><rect x="-4" y="-4" width="8" height="10" fill="#284f59"/></g></svg>`;

export function createMenu(options: Options) {
  const root = document.createElement('section');
  root.id = 'ferry-menu'; root.className = 'hq'; root.setAttribute('aria-label','Главное меню игры');
  root.innerHTML = `<div class="hq-frame">
    <header class="hq-header"><a href="#" class="hq-brand" data-page="home">${emblem}<span><small>ПОРТОВАЯ СЛУЖБА / VVO</small><b>Последний паром</b></span></a><div class="hq-bank"><span class="hq-wallet-symbol" aria-hidden="true">◈</span><span><small>КРЕДИТЫ</small><b id="menu-balance">0</b></span></div></header>
    <div class="hq-body"><nav class="hq-nav" aria-label="Разделы меню">${tabs.map((t,i)=>`<button class="hq-tab" data-page="${t}"><span class="hq-index">0${i+1}</span>${titles[t]}</button>`).join('')}</nav>
    <main class="hq-content" id="menu-content" aria-label="Раздел меню"></main></div>
    <footer class="hq-footer"><span><i></i> ДИСПЕТЧЕРСКАЯ ГОТОВА</span><span>43° 06′ N &nbsp; / &nbsp; 131° 52′ E</span><span>V1.4 · ЛОКАЛЬНЫЙ ПРОФИЛЬ</span></footer>
  </div>`;
  document.body.appendChild(root);
  const content = root.querySelector<HTMLElement>('#menu-content')!;
  const station = document.querySelector<HTMLElement>('.station');
  let current: Page = 'home';
  let shopPage: ShopPage = 'skins';
  let notice = '';

  const consentPanel = (compact=false): string => {
    if(!analyticsConfigured)return '';
    const consent=getAnalyticsConsent();
    if(compact&&consent!=='unset')return `<div class="hq-analytics-summary"><span>Аналитика: ${consent==='granted'?'разрешена':'отключена'}</span><button data-page="rules" class="hq-inline">Изменить выбор ›</button></div>`;
    return `<section class="hq-consent" aria-label="Согласие на аналитику">
      <div class="hq-consent-title"><strong>Игровая аналитика — по желанию</strong><span role="status" class="hq-consent-badge">${consent==='granted'?'РАЗРЕШЕНА':consent==='denied'?'ОТКЛЮЧЕНА':'НЕ ВЫБРАНО'}</span></div>
      <p>Яндекс Метрика помогает улучшать игру. Передаются технические данные браузера и устройства, IP, cookie/идентификаторы визита и события основной смены. Без разрешения статистика отключена; играть можно сразу, в том числе без аналитики.</p>
      <details><summary>Подробнее о данных</summary><p>События: старт, первое действие и доставка, достигнутые этапы, ошибки, завершение и повтор. Параметры: очки, игровое время, число рейсов и ошибок, тип ввода, исход, причина ошибки, номер этапа, версия игры и случайный ID отдельной попытки. Имя, локальный профиль, баланс и покупки не передаются; Вебвизор отключён. В тренировке игровых событий нет. См. <a href="https://yandex.ru/legal/confidential/" target="_blank" rel="noopener noreferrer">политику конфиденциальности Яндекса</a>. Выбор можно изменить здесь в любой момент.</p></details>
      <div class="hq-consent-actions"><button data-consent="granted" aria-pressed="${consent==='granted'}">Разрешить аналитику</button><button data-consent="denied" aria-pressed="${consent==='denied'}">Играть без аналитики</button></div></section>`;
  };

  const home = () => `${consentPanel(true)}<article class="hq-home">
    <div class="hq-intro"><small class="hq-kicker">ОПЕРАТИВНЫЙ ТЕРМИНАЛ · СМЕНА 03</small>
      <h1>Город ждёт.<br><span>Паромы идут.</span></h1>
      <p>Управляй буями и разводи рейсы между причалами. От каждого твоего решения зависит ночная переправа Владивостока.</p>
      <div class="hq-cta"><button id="menu-play" class="hq-primary" data-mode="normal"><span>Начать смену<small>Основной режим · кредиты и рекорд</small></span><span aria-hidden="true">›</span></button><button id="menu-training" class="hq-secondary" data-mode="training"><span>Тренировка<small>18 рейсов · пробный бюджет 1800</small></span><span aria-hidden="true">›</span></button></div>
    </div><div class="hq-visual">${chart}<div class="hq-vintage"><span>АКВАТОРИЯ № 03</span><span><i></i> СВЯЗЬ УСТОЙЧИВА</span></div><div class="hq-caption">КАРТА ПОРТА <span>УСЛОВНАЯ СХЕМА</span></div></div></article>
    <section class="hq-summary" aria-label="Личная статистика"><div><small>РЕКОРД</small><b>${fmt(economy.best)}</b><span>очков за смену</span></div><div><small>СМЕНЫ</small><b>${fmt(economy.shifts)}</b><span>завершено на устройстве</span></div><div><small>ТВОЙ ПАРОМ</small><b class="hq-theme-label">${SKINS[economy.skin].title}</b><button class="hq-inline" data-page="shop">Коллекция скинов ›</button></div></section>`;

  const shopTabs: Record<ShopPage,string> = { skins: 'Скины паромов', themes: 'Карты', supplies: 'Снабжение' };
  const skins = () => `<div class="hq-collection-head"><div><small class="hq-kicker">СУДОВЕРФЬ / 01</small><h3>Коллекция паромов</h3><p>Выбирай оформление для своего флота. Скин применяется ко всем паромам, но не меняет скорость, счёт и правила.</p></div><div class="hq-collection-count"><b id="skin-count">${Object.keys(SKINS).filter(id=>economy.ownsSkin(id as ShipSkin)).length} / ${Object.keys(SKINS).length}</b><small>В КОЛЛЕКЦИИ</small></div></div>
    <div class="hq-skin-grid">${(Object.keys(SKINS) as ShipSkin[]).map(id => {
      const item=SKINS[id], owned=economy.ownsSkin(id), selected=economy.skin===id, short=Math.max(0,item.cost-economy.balance);
      return `<article class="hq-item hq-skin-card${selected?' hq-skin-selected':''}" data-skin-card="${id}"><div class="hq-ship-preview"><div class="hq-ship-water" aria-hidden="true">${skinPreviewSvg(id)}</div><span class="hq-ship-tag">${selected?'ВЫБРАН':owned?'В КОЛЛЕКЦИИ':'НА СУДОВЕРФИ'}</span></div>
        <div class="hq-ship-details"><h4>${item.title}</h4><p>${item.description}</p><div class="hq-skin-state" tabindex="-1" id="skin-state-${id}">${selected?'Установлен':owned?'Куплен · выбор бесплатный':short?`Не хватает ◈ ${fmt(short)}`:'Доступно к покупке'}</div><button class="hq-shop-btn" data-skin="${id}" ${selected?'disabled':''} aria-label="${selected?'Выбранный скин':owned?'Применить скин':'Купить скин'}: ${item.title}${!selected&&!owned?', '+fmt(item.cost)+' кредитов':''}">${selected?'Выбран':owned?'Применить':`Купить · ◈ ${fmt(item.cost)}`}</button></div></article>`;
    }).join('')}</div>`;

  const themeShop = () => `<h3 class="hq-subtitle">Оформление акватории <span>ОСТАЁТСЯ НАВСЕГДА</span></h3>
    <div class="hq-shop-grid">${(Object.keys(THEMES) as MapTheme[]).map(id => {
      const item = THEMES[id], owned=economy.owns(id), selected=economy.theme===id;
      return `<article class="hq-item"><div class="hq-sample sample-${id}"><div class="hq-sample-shape" aria-hidden="true"><i></i><i></i><i></i></div><small>${selected?'АКТИВНА':id==='night'?'БАЗОВАЯ':'ОФОРМЛЕНИЕ'}</small></div><h4>${item.title}</h4><p>${item.description}</p><button class="hq-shop-btn" data-theme="${id}" ${selected ? 'disabled' : ''}>${selected?'Выбрана':owned?'Применить':`Купить · ◈ ${fmt(item.cost)}`}</button></article>`;
    }).join('')}</div>`;

  const supplyShop = () => `<h3 class="hq-subtitle">Тактическое оснащение <span>ПОКУПАЕТСЯ В СМЕНЕ</span></h3>
    <div class="hq-equipment"><div><span>✚</span><b>Ремонт</b><small>+1 запас ошибки при нехватке жизни · до 2 за смену</small><strong>◈ 850</strong></div><div><span>◴</span><b>Замедление</b><small>60% скорости, 8 с · до 3 за смену</small><strong>◈ 600</strong></div><div><span>◇</span><b>Страховка</b><small>1 следующий промах без потери жизни · до 2 за смену</small><strong>◈ 900</strong></div></div>
    <button class="hq-secondary hq-move" data-mode="normal">Начать смену и использовать оснащение <span aria-hidden="true">›</span></button>`;

  const shop = () => `<header class="hq-section-title"><small class="hq-kicker">02 / СНАБЖЕНИЕ</small><h2>Магазин порта</h2><p>За каждое очко основной смены получаешь 1 кредит. Коллекция паромов и темы карты остаются с тобой; тактическое оснащение действует только во время смены.</p></header>
    <nav class="hq-store-nav" aria-label="Категории магазина">${(Object.keys(shopTabs) as ShopPage[]).map(id=>`<button class="hq-store-tab" data-shop="${id}" aria-pressed="${shopPage===id}">${shopTabs[id]}</button>`).join('')}</nav>
    <p class="hq-notice" id="menu-shop-note" role="status" aria-live="polite">${notice || (shopPage==='skins'?'Купленные скины можно менять бесплатно.':shopPage==='themes'?'Темы меняют цвета карты, но не правила игры.':'Покупки не уменьшают счёт или рекорд.')}</p>
    ${({ skins, themes:themeShop, supplies:supplyShop })[shopPage]()}`;

  const rules = () => `<header class="hq-section-title"><small class="hq-kicker">03 / ДОПУСК К ВАХТЕ</small><h2>Инструктаж</h2><p>Каждый паром имеет знак назначения. Выставь нужный путь до буя. После буя выбранный маршрут закрепляется.</p></header>
    <div class="hq-rule-stages"><article><span>01</span><div><h3>Разгон</h3><p>Переключай вход А. ▲ Русский и ◆ Золотой. Не жди первого промаха: первый рейс уже требует решения.</p></div></article><article><span>02</span><div><h3>Два входа</h3><p>Откроется Б и собственный набор кнопок. Следи сразу за двумя независимыми заявками. Экспресс идёт быстрее и стоит на 60 очков больше.</p></div></article><article><span>03</span><div><h3>Час пик</h3><p>Скорость растёт, появляются буксиры и скрытые заявки: дождись, пока знак назначения сменит «?», затем выбери маршрут. При предупреждении уступи дорогу до буя.</p></div></article><article><span>04</span><div><h3>Штормовой поток</h3><p>Вход В тоже получает собственный буй. Управляй тремя независимыми направлениями одновременно (1–6). Скоростная волна предупреждает заранее — паромы «ТУРБО» проходят к бую намного быстрее. Следи за отсчётом каждого рейса и не путай входы.</p></div></article></div>
    <h3 class="hq-subtitle">Управление <span>КЛАВИАТУРА / КАСАНИЕ</span></h3><div class="hq-controls-guide"><div><kbd>1</kbd><kbd>2</kbd><span>Стрелка А</span></div><div><kbd>3</kbd><kbd>4</kbd><span>Стрелка Б</span></div><div><kbd>5</kbd><kbd>6</kbd><span>Стрелка В</span></div><div><kbd>H</kbd><span>Пропустить буксир</span></div><div><kbd>C</kbd><span>Оснащение (пауза)</span></div><div><kbd>P</kbd><kbd>Esc</kbd><span>Пауза</span></div></div>
    ${consentPanel()}<p class="hq-muted">На телефоне нажимай одноимённые кнопки. В тренировке отдельный пробный бюджет 1800, который пополняют доставки; реальные кредиты и рекорд не меняются. В основной смене накопления сохраняются на этом устройстве.</p>
    <button class="hq-secondary hq-move" data-mode="training">Попробовать тренировку <span aria-hidden="true">›</span></button>`;
  const journal = () => {
    const last = economy.last;
    return `<header class="hq-section-title"><small class="hq-kicker">04 / ОПЕРАТИВНАЯ СВОДКА</small><h2>Журнал смен</h2><p>Личный рекорд и последний результат основной смены. Все записи хранятся только в браузере на этом устройстве.</p></header>
      <div class="hq-summary hq-journal-stats"><div><small>ЛИЧНЫЙ РЕКОРД</small><b>${fmt(economy.best)}</b><span>очков</span></div><div><small>ЗАВЕРШЁННЫЕ СМЕНЫ</small><b>${fmt(economy.shifts)}</b><span>полных записей</span></div><div><small>ПОБЕДЫ</small><b>${fmt(economy.wins)}</b><span>успешных финалов</span></div></div>
      <h3 class="hq-subtitle">Последняя смена</h3>${last? `<div class="hq-last"><div class="hq-last-state"><b>${last.won?'СМЕНА ЗАВЕРШЕНА':'СМЕНА ПРЕРВАНА'}</b><small>${Math.floor(last.elapsed/60)}:${String(last.elapsed%60).padStart(2,'0')}</small></div><dl><div><dt>Доставлено</dt><dd>${fmt(last.delivered)}</dd></div><div><dt>Ошибки</dt><dd>${fmt(last.mistakes)}</dd></div><div><dt>Очки</dt><dd>${fmt(last.score)}</dd></div></dl></div>`:'<div class="hq-empty"><b>Первый отчёт ещё впереди</b><p>Заверши основную смену — её результат появится здесь.</p></div>'}
      <button class="hq-primary hq-move" data-mode="normal">Начать новую смену <span aria-hidden="true">›</span></button>`;
  };
  function refresh(resetScroll=true): void {
    const previousScroll = root.scrollTop;
    root.querySelector<HTMLElement>('#menu-balance')!.textContent = fmt(economy.balance);
    for (const tab of root.querySelectorAll<HTMLButtonElement>('.hq-tab')) {
      const on = tab.dataset.page === current;
      tab.setAttribute('aria-current', on ? 'page' : 'false');
    }
    content.innerHTML = ({ home, shop, rules, journal }[current])();
    root.scrollTop = resetScroll ? 0 : previousScroll;
  }
  function showHome(): void {
    current = 'home'; notice = '';
    root.hidden = false; document.body.classList.add('hq-open');
    if (station) station.inert = true;
    refresh(); root.querySelector<HTMLButtonElement>('#menu-play')?.focus({preventScroll:true});
  }
  function hide(): void {
    root.hidden = true; document.body.classList.remove('hq-open');
    if (station) station.inert = false;
  }
  root.addEventListener('click', e => {
    const target = (e.target as Element).closest<HTMLElement>('[data-page],[data-mode],[data-theme],[data-shop],[data-skin],[data-consent]');
    if (!target) return;
    e.preventDefault();
    const consent=target.dataset.consent;
    if(consent==='granted'||consent==='denied'){
      setAnalyticsConsent(consent);refresh(false);
      const focus=root.querySelector<HTMLButtonElement>(`[data-consent="${consent}"]`)??root.querySelector<HTMLButtonElement>('.hq-analytics-summary button');
      focus?.focus({preventScroll:true});return;
    }
    const page = target.dataset.page as Page | undefined;
    if (page && tabs.includes(page)) { current=page; notice=''; if(page==='shop') shopPage='skins'; refresh(); return; }
    const section=target.dataset.shop as ShopPage | undefined;
    if(section && Object.hasOwn(shopTabs,section)) {shopPage=section;notice='';refresh(false);root.querySelector<HTMLButtonElement>(`[data-shop="${section}"]`)?.focus({preventScroll:true});return;}
    const sku=target.dataset.skin as ShipSkin | undefined;
    if(sku && Object.hasOwn(SKINS,sku)) {
      if(economy.ownsSkin(sku) || economy.buySkin(sku)) {economy.selectSkin(sku);notice=`«${SKINS[sku].title}» выбран и сохранён.`;}
      else notice=`Не хватает ${fmt(SKINS[sku].cost-economy.balance)} кредитов. Заработай их в смене.`;
      refresh(false);const button=root.querySelector<HTMLButtonElement>(`[data-skin="${sku}"]`);if(button?.disabled)root.querySelector<HTMLElement>(`#skin-state-${sku}`)?.focus({preventScroll:true});else button?.focus({preventScroll:true});return;
    }
    const mode = target.dataset.mode;
    if (mode === 'normal' || mode === 'training') { hide(); options.onPlay(mode); return; }
    const theme = target.dataset.theme as MapTheme | undefined;
    if (theme && Object.hasOwn(THEMES,theme)) {
      if (economy.owns(theme) || economy.buyTheme(theme)) {
        economy.selectTheme(theme); notice = `«${THEMES[theme].title}» активна. Тема сохранена на этом устройстве.`;
      } else notice = `Не хватает ${fmt(THEMES[theme].cost-economy.balance)} кредитов. Заработай их в смене.`;
      refresh(false); root.querySelector<HTMLButtonElement>(`[data-theme="${theme}"]`)?.focus({preventScroll:true});
    }
  });
  root.addEventListener('keydown',e=> {
    if(e.code==='Escape' && current!=='home') { e.preventDefault();current='home';notice='';refresh(); }
  });
  showHome();
  return { show: showHome, showHome, hide };
}
