import createNextIntlPlugin from "next-intl/plugin";
import { deploymentAssetConfig } from "./src/lib/deployment-assets.mjs";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.js");

/** @type {import('next').NextConfig} */
const nextConfig = {
  ...deploymentAssetConfig(),
  // 自动记忆化组件与 hooks；项目已开启 react-hooks 的编译器规则（refs / purity /
  // immutability 等）并通过 lint，代码满足编译器前提。
  reactCompiler: true,

  experimental: {
    optimizePackageImports: ["lucide-react"],
    // Reuse recently visited page shells on this browser. User data is still
    // loaded through authenticated APIs; this is not shared server caching.
    staleTimes: { dynamic: 30, static: 300 },
  },
};

export default withNextIntl(nextConfig);
