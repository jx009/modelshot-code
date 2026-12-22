// 镜像构建时没有数据库：预渲染先用内置内容，上线后按各页的 revalidate 换成后台配置的内容。
export const buildingSite = () => process.env.NEXT_PHASE === "phase-production-build";
