import CreativeProjects from "@/components/discover/CreativeProjects";
import { routeMetadata } from "@/lib/seo/metadata";

export async function generateMetadata({ params }) { return routeMetadata(params, "/projects"); }

export default function ProjectsPage() { return <CreativeProjects />; }
