import { build } from 'esbuild';
import { writeFileSync } from 'node:fs';

const out = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, write: false, format: 'iife' });
const js = out.outputFiles[0].text.replaceAll('</script', '<\\/script');
const btn = (k, t) => `<button data-k="${k}">${t}</button>`;

const html = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes">
<title>Hessen Liner — симулятор автобуса</title>
<style>
html,body{margin:0;width:100%;height:100%;overflow:hidden;position:fixed;background:#000;font-family:system-ui,Arial,sans-serif;color:#fff;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;touch-action:none}
#app{position:absolute;left:0;top:0;overflow:hidden;transform-origin:0 0}
canvas{display:block}
.p{position:absolute;background:rgba(8,12,18,.6);border-radius:12px;padding:8px 12px;pointer-events:none}
#task{left:10px;top:10px;max-width:40%;font-size:14px;line-height:1.5}
#task .red{color:#ff6b5b}
#stats{left:50%;bottom:62px;transform:translateX(-50%);white-space:nowrap;font-size:14px}
#map{position:absolute;right:10px;top:10px;width:180px;height:180px;background:rgba(8,12,18,.6);border-radius:12px}
#speed{left:50%;bottom:10px;transform:translateX(-50%);white-space:nowrap;font-size:14px}
#speed b{font-size:24px}
#speed i{display:inline-block;font-style:normal;font-weight:700;color:#111;background:#fff;border:4px solid #c8102e;border-radius:50%;width:26px;height:26px;line-height:26px;text-align:center;margin-right:10px;font-size:13px}
#toast{position:absolute;left:50%;top:22%;transform:translateX(-50%);background:#14803c;padding:8px 16px;border-radius:10px;opacity:0;transition:opacity .3s;pointer-events:none;text-align:center;width:max-content;max-width:60%;font-size:14px}
#toast.show{opacity:1}#toast.bad{background:#b3261e}
#menu,#pause{position:absolute;inset:0;background:rgba(5,10,16,.78);display:flex;overflow:auto;z-index:5;touch-action:pan-y}
#menu[hidden],#pause[hidden]{display:none}
.card{max-width:620px;padding:8px 20px;margin:auto}
h1{margin:0 0 4px;font-size:22px}
table{width:100%;font-size:13px;border-collapse:collapse;margin:8px 0}
td{padding:2px 6px;border-bottom:1px solid #ffffff22}td b{color:#7fe0a0}
button{font:inherit}
#start{font-size:18px;font-weight:700;border:0;border-radius:10px;background:#17a34a;color:#fff;padding:12px 34px;cursor:pointer;margin-top:10px}
.q{display:flex;gap:8px;align-items:center;margin-top:5px;font-size:13px}
.q button{border:1px solid #ffffff55;background:none;color:#fff;border-radius:8px;padding:4px 12px}
.q button.sel{background:#17a34a;border-color:#17a34a}
#touch,.tonly{display:none}
#ticket{position:absolute;left:50%;top:40%;transform:translateX(-50%);background:#0b121cf2;border:1px solid #ffffff44;border-radius:14px;padding:10px 16px;text-align:center;font-size:14px;z-index:4;white-space:nowrap;line-height:1.7}
#ticket[hidden]{display:none}
#ticket .row{display:flex;gap:10px;justify-content:center;margin-top:4px}
#ticket button{min-width:74px;height:42px;border:0;border-radius:10px;background:#17a34a;color:#fff;font-weight:700}
.nav{margin-top:3px;color:#ffd24a;font-weight:700}
@media (pointer:coarse){
 #touch,.tonly{display:block}.donly{display:none}
 #touch button{border-radius:12px;border:1px solid #ffffff55;background:#0a0f1699;color:#fff;font-size:13px;touch-action:none;padding:0 8px;min-width:48px;height:40px}
 #touch button.on{background:#17a34acc}
 #task{font-size:11px;padding:6px 9px;max-width:27%}
 #task small{display:none}
 #map{width:92px;height:92px}
 #stats{bottom:auto;top:54px;font-size:12px;padding:4px 10px}
 #speed{bottom:6px;padding:3px 10px;font-size:11px}#speed b{font-size:19px}
 #speed i{width:18px;height:18px;line-height:18px;border-width:3px;font-size:10px}
 #toast{top:27%;font-size:12px}
 #top{position:absolute;top:8px;left:50%;transform:translateX(-50%);display:flex;gap:6px;white-space:nowrap}
 #extra{position:absolute;top:84px;left:50%;transform:translateX(-50%);display:none;grid-template-columns:repeat(4,78px);gap:6px;z-index:3}
 #extra.open{display:grid}
 #wheel{position:absolute;left:18px;bottom:14px;width:140px;height:140px;touch-action:none;opacity:.88}
 #blinkers{position:absolute;left:170px;bottom:14px;display:flex;flex-direction:column;gap:6px}
 #ped{position:absolute;right:14px;bottom:14px;display:flex;gap:12px;align-items:flex-end}
 #touch #ped button{width:66px;font-weight:700}
 #touch #ped .brake{height:84px;background:#8f1f1fbb}
 #touch #ped .gas{height:130px;background:#14803cbb}
 #touch #ped button.on{filter:brightness(1.7)}
 #park{position:absolute;right:176px;bottom:14px}
}
</style></head><body><div id="app">
<div id="task" class="p"></div><div id="stats" class="p"></div>
<canvas id="map" width="190" height="190"></canvas>
<div id="speed" class="p"></div><div id="toast"></div>
<div id="ticket" hidden></div>
<div id="touch">
 <div id="top">${btn('KeyF', 'Двери')}${btn('KeyV', 'Камера')}${btn('KeyL', 'Фары')}<button id="more">☰ Ещё</button></div>
 <div id="extra">${btn('KeyX', 'D / R')}${btn('KeyC', 'Круиз')}${btn('KeyB', 'Ретардер')}${btn('KeyK', 'Дворники')}${btn('KeyN', 'Время')}${btn('KeyM', 'Дождь')}${btn('KeyH', 'Гудок')}${btn('KeyR', 'На дорогу')}${btn('KeyO', 'Звук')}${btn('KeyP', 'Пауза')}</div>
 <svg id="wheel" viewBox="-60 -60 120 120"><circle r="52" fill="rgba(10,14,20,.35)" stroke="#111" stroke-width="13"/><circle r="52" fill="none" stroke="#cfd6de" stroke-width="3"/><path d="M-47 0H47M0 0V47" stroke="#cfd6de" stroke-width="7"/><circle r="15" fill="#17a34a"/><rect x="-3" y="-58" width="6" height="12" fill="#ffcc33"/></svg>
 <div id="blinkers">${btn('KeyQ', '⇦')}${btn('KeyE', '⇨')}</div>
 <div id="park">${btn('Space', 'Ⓟ Тормоз')}</div>
 <div id="ped"><button class="brake" data-k="KeyS">ТОРМОЗ</button><button class="gas" data-k="KeyW">ГАЗ</button></div>
</div>
<div id="menu"><div class="card">
<h1>🚌 Hessen Liner</h1>
<div>Франкфурт → Оффенбах → Дармштадт → Майнц → Висбаден. Возите пассажиров, соблюдайте расписание, скорость и светофоры. Теперь можно свернуть на боковые улицы и поехать напрямик через Рюссельсхайм.</div>
<table class="donly">
<tr><td><b>W / S</b></td><td>газ / тормоз</td><td><b>A / D</b></td><td>руль</td></tr>
<tr><td><b>Пробел</b></td><td>стояночный тормоз</td><td><b>F</b></td><td>двери</td></tr>
<tr><td><b>Q / E</b></td><td>поворотники</td><td><b>X</b></td><td>вперёд / задний ход</td></tr>
<tr><td><b>C / B</b></td><td>круиз / ретардер</td><td><b>L / K</b></td><td>фары / дворники</td></tr>
<tr><td><b>N / M</b></td><td>время суток / дождь</td><td><b>V / H</b></td><td>камера / гудок</td></tr>
<tr><td><b>R</b></td><td>вернуться на дорогу</td><td><b>P / O</b></td><td>пауза / звук</td></tr>
</table>
<p class="tonly" style="font-size:13px">Как начать: «Двери» → дождитесь посадки → «Двери» → «Ⓟ Тормоз» → ГАЗ. Крутите руль большим пальцем.</p>
<div class="q">Графика: <button data-q="ultra" class="sel">Ультра</button><button data-q="high">Высокая</button><button data-q="medium">Средняя</button></div>
<div class="q">Билеты: <button data-t="1" class="sel">Продаю сам</button><button data-t="0">Автоматически</button></div>
<div class="q">Погода и время: <button data-w="1" class="sel">Меняются сами</button><button data-w="0">Вручную</button></div>
<div class="q">Карьера: <b id="career"></b></div>
<button id="start">Начать смену</button>
</div></div>
<div id="pause" hidden><div class="card"><h1>Пауза</h1><button data-k="KeyP" id="resume">Продолжить</button></div></div>
</div>
<script>${js}</script>
</body></html>`;
writeFileSync('bus-simulator.html', html);
console.log((html.length / 1024) | 0, 'KB');
