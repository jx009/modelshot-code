export const CREATION_LAUNCHER_ITEMS = [
  { key: "image", label: "图片创作" },
  { key: "motion", label: "分镜成片" },
  { key: "video", label: "单镜头视频" },
  { key: "slides", label: "演示文稿" },
];

// 仅隐藏创作入口，已有项目仍可从「全部视频」打开。恢复时将对应开关改为 true。
export const SINGLE_SHOT_ENTRY_ENABLED = false;
export const STORYBOARD_ENTRY_ENABLED = false;
