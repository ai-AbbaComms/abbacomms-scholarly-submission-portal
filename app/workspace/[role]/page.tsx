import { notFound } from "next/navigation";
import { roles, type Role } from "../../../lib/workspace-data";
import Workspace from "../Workspace";

export default async function WorkspacePage({ params }: { params: Promise<{ role: string }> }) {
 const { role } = await params;
 if (!roles.some(r => r.id === role)) notFound();
 return <Workspace key={role} role={role as Role} />;
}
