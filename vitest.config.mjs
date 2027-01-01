import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import { transformWithOxc } from "vite";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  plugins: [{
    name: "jsx-in-source-js",
    enforce: "pre",
    async transform(code, id) {
      if (!/[/\\]src[/\\].*\.js$/.test(id)) return null;
      const result = await transformWithOxc(code, id, { lang: "jsx", jsx: { runtime: "automatic" } });
      return { code: result.code, map: result.map };
    },
  }, {
    // 对比窗口在等待新稿时没有 result。用与 Next.js 相同的 React Compiler
    // 跑这个组件的单测，才能覆盖编译器提前读取回调依赖的情况。
    name: "manuscript-react-compiler",
    enforce: "pre",
    async transform(code, id) {
      if (!id.endsWith("/src/components/video/ManuscriptTools.jsx")) return null;
      const { default: babel } = await import("next/dist/compiled/babel/core.js");
      const result = await babel.transformAsync(code, {
        filename: id, babelrc: false, configFile: false, sourceMaps: true,
        parserOpts: { plugins: ["jsx"] }, plugins: ["babel-plugin-react-compiler"],
      });
      return { code: result.code, map: result.map };
    },
  }],
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          environment: "node",
          include: ["tests/unit/**/*.test.{js,jsx,mjs}"],
          clearMocks: true,
          restoreMocks: true,
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          environment: "node",
          include: ["tests/integration/**/*.test.mjs"],
          globalSetup: ["./tests/support/migrate.mjs"],
          fileParallelism: false,
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
