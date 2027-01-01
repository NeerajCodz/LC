import { AuthoredCollection } from "../../components/AuthoredCollection";
import { GalleryRosePreview } from "../../components/GalleryRosePreview";
import {
  readAuthoredCollection,
  type AuthoredCollectionQuery,
} from "../../lib/authored-collection";

export default async function Gallery({
  searchParams,
}: {
  searchParams: Promise<AuthoredCollectionQuery>;
}) {
  return (
    <AuthoredCollection
      path="/gallery/"
      collection={readAuthoredCollection(await searchParams)}
      rosePreview={<GalleryRosePreview />}
    />
  );
}
