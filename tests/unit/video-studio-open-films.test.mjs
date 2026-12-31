import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {describe,expect,it,vi} from 'vitest';
import {checkScene,checkSvg} from '../../src/lib/domain/studio/animation-checks.js';
import {publicFilmCatalog,defaultListing} from '../../src/lib/domain/studio/film-catalog.js';
import {filmNotices,NOTICE_FILE,attributedSvg} from '../../src/lib/domain/studio/film-notices.js';
import {openFilms,openFilmById} from '../../src/lib/video/open-films.js';
import {creatorFilms,creatorTopics} from '../../src/lib/video/creator-films.js';
import {creatorSymbols} from '../../src/lib/video/creator-symbols.js';
import {baseEdition,filmRecipe,recipeDraft} from '../../src/lib/video/film-templates.js';
import {baseCover,compileFilm,filmPreview} from '../../src/lib/video/film-art.js';
import {remixDefaults,remixProblem} from '../../src/lib/video/film-remix.js';
import {metricIds,variableDefaults} from '../../src/lib/video/film-variables.js';
import {narrationFits} from '../../src/lib/video/animation-director.js';

vi.mock('../../src/lib/prisma.js',()=>({prisma:{}}));
const html=openFilms.filter(f=>f.kind==='html');
const loops=openFilms.filter(f=>f.kind==='svg');

describe('Open film adaptations',()=>{
  it('mixes both formats into the first page and never revives a managed draft',async()=>{
    expect(html).toHaveLength(57);
    expect(loops).toHaveLength(12);
    expect(new Set(openFilms.map(item=>item.adaptation.repo)).size).toBe(7);
    const rows=await publicFilmCatalog(null,[]);
    const first=rows.slice(0,12).map(row=>filmRecipe(row.id,row.version));
    expect(first.some(f=>!f.adaptation)).toBe(true);
    for(const kind of ['html','svg']) expect(first.some(f=>f.kind===kind && f.adaptation)).toBe(true);
    const hidden=await publicFilmCatalog(null,openFilms.map(defaultListing));
    expect(hidden.some(row=>openFilmById.has(row.id))).toBe(false);
  });
  it('surfaces every creator topic in the first gallery batch',async()=>{
    const items=await publicFilmCatalog(null,[]);
    const first=items.slice(0,24).map(row=>filmRecipe(row.id,row.version));
    expect(new Set(first.map(item=>item.topic).filter(Boolean))).toEqual(new Set(creatorTopics.map(([key])=>key)));
  });
  it('offers distinct bilingual scripts with pinned, locally bundled symbols',()=>{
    expect(creatorFilms).toHaveLength(45);
    for (const [topic] of creatorTopics) expect(creatorFilms.filter(item=>item.topic===topic).length).toBeGreaterThanOrEqual(5);
    expect(new Set(creatorFilms.map(item=>item.symbol)).size).toBe(creatorFilms.length);
    for (const item of creatorFilms) {
      expect(item.id).toMatch(/^[a-z-]{1,40}$/);
      for(const rows of [item.beats,item.beatsEn,item.narration,item.narrationEn]) {
        expect(rows).toHaveLength(3);
        expect(rows.every(value=>value.trim())).toBe(true);
      }
      expect(item.adaptation.source).toContain(`/icons/${item.symbol}.svg`);
      expect(baseCover(item,true)).toContain(creatorSymbols[item.symbol]);
      const edit=remixDefaults(item,false);
      edit.shots[0].title='A & <B>';
      for (const ratio of ['16:9','9:16','1:1','4:3']) {
        const film=compileFilm(item,false,{...edit,ratio});
        expect(film.parts[0].html).toContain('A &amp; &lt;B&gt;');
        film.parts.forEach((part,i)=>checkScene(part,film.scenes[i].duration,true));
      }
    }
  });
  it.each(openFilms)('preserves the pinned source and original license for $id',async item=>{
    const {licensePath,source,author,license}=item.adaptation;
    expect(source).toMatch(/^https:\/\/github\.com\/[\w-]+\/[\w-]+\/blob\/[a-f0-9]{40}\//);
    expect(defaultListing(item,0)).toMatchObject({author,source,license,approved:false,published:false});
    const full=readFileSync(join(process.cwd(),'public',licensePath),'utf8').trim();
    expect(full.length).toBeGreaterThan(900);
    const files=new Map([[NOTICE_FILE,JSON.stringify({id:item.id,version:item.version,attribution:'Local edit'})]]);
    const notices=await filmNotices(files,{});
    expect(notices).toContain(source);
    expect(notices).toContain(full);
    if(item.kind==='svg') expect(attributedSvg(compileFilm(item).svg,notices)).toContain('<desc>');
  });
  it.each(html)('uses the same visible scene for the poster, editable copy and preview of $id',item=>{
    for(const zh of [true,false]) {
      const draft=remixDefaults(item,zh);
      expect(draft.shots).toHaveLength(3);
      const film=compileFilm(baseEdition(item),zh,draft);
      const preview=filmPreview(item,zh,{},draft);
      const poster=baseCover(item,zh);
      checkSvg(poster,false);
      expect(film.parts[0].html).toContain(poster);
      expect(new Set(film.parts.map(p=>p.html)).size).toBe(3);
      film.parts.forEach((p,i)=>{
        expect(narrationFits(draft.shots[i].narration,film.scenes[i].duration)).toBe(true);
        expect(JSON.parse(preview.sources[`scenes/${i+1}.json`])).toEqual(p);
        expect(p.html).not.toMatch(/<script|<animate|<image|data-film=/i);
        // Broken numbers print as exactly NaN / Infinity. Matching them without
        // case also caught the class name "pennant" in the summit film.
        expect(p.html).not.toMatch(/NaN|Infinity/);
        checkScene(p,film.scenes[i].duration,true);
      });
      expect(recipeDraft(item,zh,true).direction).not.toContain(item.title);
    }
  });
  it.each(loops)('supports recolouring and retiming a single self-contained $id loop',item=>{
    const draft=remixDefaults(item,true);
    const variant={...variableDefaults(item.id,true),cycles:3,color:'#123456'};
    const svg=compileFilm(item,true,{...draft,variant,duration:7}).svg;
    checkSvg(svg);
    expect(svg).toContain('#123456');
    expect(svg).not.toMatch(/<script|<image|<foreignObject|NaN|Infinity/i);
    expect(remixProblem(item,{...draft,variant:{...variant,cycles:5}})).toBe('variant');
    expect(remixProblem(item,{...draft,variant:{...variant,color:'url(#wrong)'}})).toBe('variant');
    expect(baseCover(item,true)).not.toContain('<animate');
  });
  it('uses the edited title as escaped SVG wordmark text',()=>{
    const item=openFilmById.get('reveal');
    const svg=compileFilm(item,true,{...remixDefaults(item,true),title:'A & B <em>'}).svg;
    expect(svg).toContain('A &amp; B &lt;em&gt;');
    checkSvg(svg);
  });
  it.each(metricIds)('keeps %s valid with missing arcs, extremes and escaped data labels',id=>{
    const item=openFilmById.get(id),draft=remixDefaults(item,true);
    for(const values of [[0,0,0],[100,0,37]]) {
      const variant={type:id,values,source:'A & B <C>'};
      const {parts,scenes}=compileFilm(item,true,{...draft,variant});
      for(const [i,part] of parts.entries()) {
        expect(part.html).toContain('A &amp; B &lt;C&gt;');
        checkScene(part,scenes[i].duration,true);
      }
      expect(remixProblem(item,{...draft,variant:{...variant,values:[99,101,0]}})).toBe('variant');
    }
  });
});
