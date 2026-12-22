import CreationPage from "@/components/creation/CreationPage";
import { routeMetadata } from "@/lib/seo/metadata";

export async function generateMetadata({ params }) { return routeMetadata(params, "/creation"); }

export default function Page() { return <CreationPage />; }
