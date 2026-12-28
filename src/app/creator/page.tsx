import { Dashboard } from "@/components/dashboard";

export default function Page({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  return <Dashboard requestedRole="CREATOR" searchParams={searchParams} />;
}
