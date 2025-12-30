import { KnowledgeGraphDashboard } from "@/components/knowledge-graph-dashboard";
import { AppSidebar } from "@/components/app-sidebar";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";

export const dynamic = 'force-dynamic';

export default function KnowledgePage() {
    return (
        <SidebarProvider>
            <AppSidebar currentChatId={null} onChatSelect={() => { }} onNewChat={() => { }} />
            <SidebarInset>
                <KnowledgeGraphDashboard />
            </SidebarInset>
        </SidebarProvider>
    );
}
