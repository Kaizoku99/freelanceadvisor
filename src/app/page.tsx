'use client';

import { useState, useCallback } from 'react';
import { ChatInterface } from '@/components/chat-interface';
import { AppSidebar } from '@/components/app-sidebar';
import { AppCommand } from '@/components/app-command';
import { Id } from '../../convex/_generated/dataModel';
import { Button } from '@/components/ui/button';
import {
    SidebarInset,
    SidebarProvider,
    SidebarTrigger
} from '@/components/ui/sidebar';
import { Separator } from '@/components/ui/separator';

export default function Home() {
    const [currentChatId, setCurrentChatId] = useState<Id<"chats"> | null>(null);
    // Key to force remount of ChatInterface when starting a new chat
    const [chatKey, setChatKey] = useState(0);

    const handleChatCreated = useCallback((chatId: Id<"chats">) => {
        setCurrentChatId(chatId);
    }, []);

    const handleNewChat = useCallback(() => {
        setCurrentChatId(null);
        // Increment key to force ChatInterface remount with fresh state
        setChatKey(k => k + 1);
    }, []);

    return (
        <SidebarProvider>
            <AppSidebar
                currentChatId={currentChatId}
                onChatSelect={setCurrentChatId}
                onNewChat={handleNewChat}
            />
            <AppCommand onNewChat={handleNewChat} />
            <SidebarInset className="flex flex-col overflow-hidden">
                {/* Header */}
                <header className="flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4">
                    <SidebarTrigger className="-ml-1" />
                    <Separator orientation="vertical" className="h-4" />
                    <span className="text-sm text-muted-foreground">Press ⌘K for commands</span>
                </header>

                {/* Main Chat Area */}
                <main className="flex-1 overflow-auto p-4">
                    <ChatInterface
                        key={`${chatKey}-${currentChatId ?? 'new'}`}
                        chatId={currentChatId}
                        onChatCreated={handleChatCreated}
                    />
                </main>
            </SidebarInset>
        </SidebarProvider>
    );
}

