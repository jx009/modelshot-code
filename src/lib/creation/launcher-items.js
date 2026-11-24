export const CREATION_LAUNCHER_ITEMS = [
  { key: "image", label: "图片创作" },
  { key: "motion", label: "分镜成片" },
  { key: "video", label: "单镜头视频" },
  { key: "slides", label: "演示文稿" },
];

// 分镜成片暂时下线：入口全部隐藏，已有分镜项目仍可通过项目列表打开。
// 恢复时把这里改成 true 即可，不需要再改任何组件。
export const STORYBOARD_ENTRY_ENABLED = false;
