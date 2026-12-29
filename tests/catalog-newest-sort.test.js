import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createIndexPage} from '../tools/build-operator-pages.js';
import {createEnemyIndex} from '../tools/build-enemy-pages.js';

for (const [kind, render] of [['operator',createIndexPage],['enemy',createEnemyIndex]]) {
  test(`${kind} catalog defaults to creation order in HTML and browser, including reset`, () => {
    const rows = [
      {name:'Alpha',created_at:'2026-01-01',updated_at:'2026-12-31'},
      {name:'Zulu',created_at:'2026-10-19'},
      {name:'Beta',created_at:'2026-10-19'},
      {name:'Unknown',created_at:'invalid'}
    ].map((row,i)=>({...row,id:String(i+1),slug:row.name.toLowerCase(),star:6,skills:[],resistances:{},category:'normal'}));
    const html = render(rows);
    assert.match(html, /<select name="sort">\s*<option value="newest">Newest first/);
    const names = [...html.matchAll(/class="operator-tile"[^>]+data-name="([^"]+)"/g)].map(m=>m[1]);
    assert.deepEqual(names,['beta','zulu','alpha','unknown']);
    assert.equal(rows[0].name,'Alpha');
    const cards = rows.map(row=>({dataset:{name:row.name.toLowerCase(),search:row.name.toLowerCase(),added:String(Date.parse(row.created_at)||0)}}));
    const elements = Object.fromEntries(['search','sort','category','class','element','rarity'].map(k=>[k,{value:k==='sort'?'newest':''}]));
    const handlers={};
    const grid={children:[...cards],querySelectorAll:()=>cards,append(c){this.children=this.children.filter(x=>x!==c).concat(c);}};
    const form={elements,querySelector:s=>elements[s.match(/name='([^']+)'/)[1]],addEventListener:(e,f)=>handlers[e]=f};
    const count={},empty={};
    const nodes={'.operator-grid':grid,'.operator-toolbar':form,'.empty-state':empty,['#'+kind+'-count']:count};
    const script=kind==='enemy'?fs.readFileSync('endfield/js/ui/enemyCatalog.js','utf8'):[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].find(m=>m[1].includes('const sortedCards'))[1];
    vm.runInNewContext(script,{document:{querySelector:s=>nodes[s],getElementById:id=>nodes['#'+id]},setTimeout:f=>f(),requestAnimationFrame:f=>f()});
    const order=()=>grid.children.map(c=>c.dataset.name);
    assert.deepEqual(order(),names);
    elements.sort.value='name';handlers.change();assert.deepEqual(order(),['alpha','beta','unknown','zulu']);
    elements.search.value='zulu';handlers.input();assert.equal(cards.filter(c=>!c.hidden).length,1);
    elements.search.value='';elements.sort.value='newest';handlers.reset();assert.deepEqual(order(),names);
  });
}

test('announced Warfarin and Namtch previews lead the default catalog without changing other sort modes', () => {
  const ordinary = [
    { id: 1, slug: 'mimino', name: 'Mimino', created_at: '2026-12-16', star: 5, sort_order: 2 },
    { id: 2, slug: 'kay', name: 'Kay', created_at: '2026-12-01', star: 6, sort_order: 1 },
    { id: 3, slug: 'alpha', name: 'Alpha', created_at: '2026-01-01', star: 6, sort_order: 0 }
  ];
  const preview = (slug, name, order, klass, element) => ({
    id: 'preview:' + slug, slug, name, star: 6, created_at: '2026-11-21',
    sort_order: order, operator_class: klass, element_type: element,
    raw_data: { dataStatus: 'teaser_preview', announced: { release: '2027' } }
  });
  const rows = [...ordinary, preview('signal-prelink-02', 'Namtch', 10001, 'Vanguard', 'Electric'), preview('warfarin', 'Warfarin', 10000, 'Striker', 'Heat')];
  const html = createIndexPage(rows);
  const tags = [...html.matchAll(/<a class="operator-tile(?: upcoming-tile)?"[^>]+>/g)].map(m=>m[0]);
  const cards = tags.map(tag => {
    const dataset = {};
    for (const [,key,value] of tag.matchAll(/data-([a-z-]+)="([^"]*)"/g)) {
      dataset[key.replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase())] = value;
    }
    return {dataset};
  });
  const expected = ['warfarin','namtch','mimino','kay','alpha'];
  assert.deepEqual(cards.map(c=>c.dataset.name), expected);
  assert.deepEqual(cards.map(c=>c.dataset.featuredRank || ''), ['1','2','','','']);
  assert.equal(cards[0].dataset.added, String(Date.parse('2026-11-21')));
  const elements = Object.fromEntries(['search','sort','class','element','rarity'].map(k=>[k,{value:k==='sort'?'newest':''}]));
  const handlers={};
  const grid={children:[...cards],querySelectorAll:()=>cards,append(c){this.children=this.children.filter(x=>x!==c).concat(c);}};
  const form={elements,querySelector:s=>elements[s.match(/name='([^']+)'/)[1]],addEventListener:(e,f)=>handlers[e]=f};
  const count={},empty={};
  const nodes={'.operator-grid':grid,'.operator-toolbar':form,'.empty-state':empty,'#operator-count':count};
  const script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].find(m=>m[1].includes('const sortedCards'))[1];
  vm.runInNewContext(script,{document:{querySelector:s=>nodes[s]},requestAnimationFrame:f=>f()});
  const order=()=>grid.children.map(c=>c.dataset.name);
  assert.deepEqual(order(),expected);
  elements.sort.value='name';handlers.change();assert.deepEqual(order(),['alpha','kay','mimino','namtch','warfarin']);
  elements.sort.value='name-desc';handlers.change();assert.deepEqual(order(),['warfarin','namtch','mimino','kay','alpha']);
  elements.sort.value='database';handlers.change();assert.deepEqual(order(),['alpha','kay','mimino','warfarin','namtch']);
  elements.sort.value='rarity-desc';handlers.change();assert.deepEqual(order(),['alpha','kay','namtch','warfarin','mimino']);
  elements.sort.value='newest';elements.element.value='electric';handlers.change();
  assert.deepEqual(grid.children.filter(c=>!c.hidden).map(c=>c.dataset.name),['namtch']);
  elements.element.value='';handlers.reset();assert.deepEqual(order(),expected);
  assert.equal(count.textContent,'5 Operators');
  const released = createIndexPage([...ordinary,{id:5,slug:'warfarin',name:'Warfarin',created_at:'2026-01-02',star:6}]);
  assert.doesNotMatch(released,/data-featured-rank=/);
});
