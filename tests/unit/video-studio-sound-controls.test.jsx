// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import {api} from '../../src/lib/client-api.js';
import {useAuditions,AuditionChoices} from '../../src/components/animation/AuditionChoices.jsx';
import MusicBrowser from '../../src/components/animation/MusicBrowser.jsx';
import PersonalVoices from '../../src/components/animation/PersonalVoices.jsx';
import LoopPicker from '../../src/components/animation/LoopPicker.jsx';
import ShelfAudio from '../../src/components/animation/ShelfAudio.jsx';
import ReviewTakes from '../../src/components/animation/ReviewTakes.jsx';
import {speechWarnings} from '../../src/lib/video/clip-sources.js';

vi.mock('../../src/lib/client-api.js',()=>({api:vi.fn()}));
beforeEach(()=>{
  vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{});
});
afterEach(()=>{cleanup();vi.useRealTimers();});

it('keeps recommendations separate from applied music until the user applies one',()=>{
  const choose=vi.fn(),songs=[{id:"track",name:"Piano",duration:20,bpm:96}];
  render(<MusicBrowser expanded zh={false} songs={songs} context={{duration:15}} choose={choose}/>);
  expect(screen.queryByLabelText("In mix")).toBeNull();
  expect(choose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Use track"));
  expect(choose).toHaveBeenCalledWith("track",0,undefined);
});

it('does not present a record button before the voice service is enabled',async()=>{
  api.mockResolvedValueOnce({voices:[],reason:"disabled"});
  render(<PersonalVoices zh={false} library={[]} refresh={vi.fn()} onPick={vi.fn()}/>);
  fireEvent.click(screen.getByText("My voices"));
  await screen.findByText(/Voice cloning is not enabled/);
  expect(screen.queryByText("Record")).toBeNull();
});

const run={id:'r',steps:2,revision:100};
const targets=[{shotId:'s',duration:3,narration:'A sentence.'}];
function Review({quote='a'}) {
  const lookup=useAuditions({sessionId:'session',run,targets,enabled:true,voice:{mode:'library',id:'test',quote,cost:5}});
  return <><AuditionChoices {...lookup} zh={false}/><button type="button" onClick={lookup.refreshMatches}>Recheck</button>
    <button type="button" disabled={lookup.checking}>Confirm {lookup.amount}</button></>;
}
const tick=()=>act(async()=>{await vi.advanceTimersByTimeAsync(260);});
const response=id=>({items:[{id,shotId:'s',audioMs:2800}]});

it('requires explicit reuse and discards consent if refreshing yields a different recording',async()=>{
  vi.useFakeTimers();api.mockResolvedValueOnce(response('one')).mockResolvedValueOnce(response('two'));
  render(<Review/>);
  expect(screen.getByText('Confirm 5').disabled).toBe(true);
  await tick();
  const choice=screen.getByRole('checkbox');expect(choice.checked).toBe(false);
  fireEvent.click(choice);expect(screen.getByText('Confirm 0').disabled).toBe(false);
  fireEvent.click(screen.getByText('Recheck'));await tick();
  expect(screen.getByRole('checkbox').checked).toBe(false);
  expect(screen.getByText('Confirm 5').disabled).toBe(false);
  expect(api.mock.calls.every(([url])=>url.endsWith('action=auditionMatches'))).toBe(true);
});
it('discards late sample lookup responses after a voice offer changes',async()=>{
  vi.useFakeTimers();let release;
  api.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;})).mockResolvedValueOnce({items:[]});
  const view=render(<Review/>);await tick();view.rerender(<Review quote="b"/>);await tick();
  await act(async()=>{release(response('expired'));});
  expect(screen.queryByRole('checkbox')).toBeNull();expect(screen.getByText('Confirm 5').disabled).toBe(false);
});
it('keeps invalid music loops local and requires apply before committing a window',()=>{
  const apply=vi.fn();render(<LoopPicker duration={8} zh={false} src="/audio" apply={apply}/>);
  fireEvent.click(screen.getByText(/Select a repeating excerpt/));
  const end=screen.getByLabelText('Source out');
  fireEvent.change(end,{target:{value:'0.4'}});
  expect(screen.getByText('Use excerpt').disabled).toBe(true);
  fireEvent.change(end,{target:{value:'1.5'}});expect(apply).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Use excerpt'));expect(apply).toHaveBeenCalledWith({from:0,to:1.5});
});
it('seeks an inspected waveform without automatically playing or re-uploading',()=>{
  const play=vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue(undefined);
  render(<ShelfAudio item={{id:'owned',title:'Test',duration:2,peaks:Array(96).fill(20)}} zh={false}/>);
  fireEvent.change(screen.getByRole('slider'),{target:{value:'1.25'}});
  expect(screen.getByLabelText('Test').currentTime).toBe(1.25);
  expect(play).not.toHaveBeenCalled();
});
it('does not allow skipping to the end to confirm uploaded narration',()=>{
  const file={speechAsset:'take',speechReview:true,speechDuration:2,scenes:[{duration:2,narration:'Test.'}]};
  const confirm=vi.fn();
  render(<ReviewTakes reviews={speechWarnings(file,{})} file={file} zh={false} confirm={confirm} replace={vi.fn()}/>);
  fireEvent.change(screen.getByRole('slider'),{target:{value:'2'}});
  const accept=screen.getByText('Confirm complete take');expect(accept.disabled).toBe(true);
  fireEvent.click(accept);expect(confirm).not.toHaveBeenCalled();
  expect(screen.queryByText('Replace this take')).toBeNull();
});
