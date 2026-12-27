// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import FrameParameters from "../../src/components/video/FrameParameters.jsx";

vi.mock("@/components/ui/ImageSizePicker",()=>({RatioGrid:()=>null}));
vi.mock("@/components/ui/useAnchoredPanel",()=>({default:({width})=>({
  expanded:width===338,host:document.body,position:{},toggle:vi.fn(),close:vi.fn()
})}));
afterEach(cleanup);

it("offers half-hour video presets in minutes, preserves the ten-minute choice and rejects a longer duration",()=>{
  const edit=vi.fn();
  render(<FrameParameters ratio="16:9" seconds={60} automatic zh edit={edit}/>);
  expect(screen.getByRole("slider").max).toBe("1800");
  for (const n of [10,15,20,30]) {
    fireEvent.click(screen.getByRole("button",{name:n+" 分钟"}));
    expect(edit).toHaveBeenLastCalledWith({duration:n*60,manualDuration:true});
  }
  fireEvent.change(screen.getByRole("spinbutton"),{target:{value:"1801"}});
  expect(screen.getByRole("alert").textContent).toContain("1800");
  expect(screen.getByRole("button",{name:"完成"}).disabled).toBe(true);
});

it("leaves the SVG duration controls at 120 seconds",()=>{
  render(<FrameParameters ratio="16:9" seconds={12} svg zh edit={vi.fn()}/>);
  expect(screen.getByRole("slider").max).toBe("120");
  expect(screen.queryByRole("button",{name:"30 分钟"})).toBeNull();
});
