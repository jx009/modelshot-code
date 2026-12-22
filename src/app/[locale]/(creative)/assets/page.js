import AssetLibrary from "@/components/studio/AssetLibrary";
import { routeMetadata } from "@/lib/seo/metadata";

export async function generateMetadata({ params }) { return routeMetadata(params, "/assets"); }

export default function AssetsPage() { return <><AssetLibrary /></>; }
