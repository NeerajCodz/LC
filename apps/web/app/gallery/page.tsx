import { AuthoredCollection } from "../../components/AuthoredCollection";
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
    />
  );
}
