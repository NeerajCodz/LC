import { notFound } from "next/navigation";

export default async function SharedPreviewsPage() {
  if (process.env.NODE_ENV !== "development" || process.env.DEV_INSPECTION !== "1") {
    notFound();
  }

  // Keep the private preview client behind the development opt-in.
  const { RoseSharedPreview } =
    await import("../../../../components/RoseSharedPreview");
  return <RoseSharedPreview />;
}
