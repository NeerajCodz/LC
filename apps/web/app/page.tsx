import { permanentRedirect } from "next/navigation";
import { AuthoredCollection } from "../components/AuthoredCollection";
import {
  readAuthoredCollection,
  type AuthoredCollectionQuery,
} from "../lib/authored-collection";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<
    AuthoredCollectionQuery & { flower?: string | string[] }
  >;
}) {
  const query = await searchParams;
  if (query.flower === "rose") permanentRedirect("/flower/rose/");

  return (
    <AuthoredCollection path="/" collection={readAuthoredCollection(query)} />
  );
}
