import {it,expect} from 'vitest';
import {dispatchLabel,videoTrace} from '../../src/lib/video/operation-trace.js';

it('orders cross-system records without billing for a reservation or submission',()=>{
  const time=n=>new Date(1000*n).toISOString();
  const trace=videoTrace({events:[{stage:'visual',step:0,shots:[1,3],id:'op',submittedAt:time(1),respondedAt:time(4),endedAt:time(7),status:'succeeded',credits:3,requestId:'req',source:'private'}],
    jobs:[{tool:'tts',id:'job',createTime:time(2),reservedAt:time(3),holdAmount:5,holdChannel:'credits'}],
    charges:[{id:'charge',createdAt:time(6),creditsCharged:3,idempotencyKey:'run:0'}],
    transactions:[{id:'credit',amount:-3,createdAt:time(5),type:'consume',channel:'credits',reason:'secret'}]});
  expect(trace.map(e=>e.kind)).toEqual(['dispatch','job','reserve','response','ledger','settlement','operation']);
  expect(trace[0].shots).toEqual([1,3]);
  expect(trace.filter(e=>e.kind==='ledger').reduce((sum,e)=>sum+e.amount,0)).toBe(-3);
  expect(JSON.stringify(trace)).not.toMatch(/private|secret/);
  expect(dispatchLabel({kind:'html',calls:3,dispatched:0})).toBeNull();
  expect(dispatchLabel({kind:'html',dispatched:2,untimed:1})).toBe('2+');
  expect(dispatchLabel({kind:'video'})).toBeNull();
});
