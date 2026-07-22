import { METADATA_CATEGORIES } from "@/lib/metadata";
import { MetadataEditor } from "@/components/metadata-editor";

export const dynamic = "force-dynamic";

export default function MetadataAdminPage() {
  return <MetadataEditor categories={[...METADATA_CATEGORIES]} />;
}
