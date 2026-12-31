import { notFound } from "next/navigation";

export default async function InspectionPage() {
  if (process.env.NODE_ENV !== "development" || process.env.DEV_INSPECTION !== "1") {
    notFound();
  }

  // Only load the inspection client after the development opt-in passes.
  const { RoseOrganInspection } =
    await import("../../../components/RoseOrganInspection");
  return <RoseOrganInspection />;
}
