"use client"

import * as React from "react"
import {
    MessageSquarePlus,
    MessageSquare,
    Trash2,
    Loader2,
    Search,
    MoreHorizontal,
    Edit2,
    User,
    Settings,
    LogOut,
    Sparkles,
    Network
} from "lucide-react"
import { usePersistedChat, PersistedChat } from "@/hooks/use-persisted-chat"
import { Id } from "../../convex/_generated/dataModel"
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupContent,
    SidebarGroupLabel,
    SidebarHeader,
    SidebarMenu,
    SidebarMenuAction,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarRail,
    SidebarInput,
    useSidebar,
} from "@/components/ui/sidebar"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"

interface AppSidebarProps extends React.ComponentProps<typeof Sidebar> {
    currentChatId: Id<"chats"> | null
    onChatSelect: (chatId: Id<"chats"> | null) => void
    onNewChat: () => void
}

export function AppSidebar({
    currentChatId,
    onChatSelect,
    onNewChat,
    ...props
}: AppSidebarProps) {
    const { chats, isInitialized, deleteChat } = usePersistedChat()
    const [deletingId, setDeletingId] = React.useState<Id<"chats"> | null>(null)
    const [searchQuery, setSearchQuery] = React.useState("")

    const handleDelete = React.useCallback(
        async (e: React.MouseEvent, chatId: Id<"chats">) => {
            e.stopPropagation()
            e.preventDefault()
            setDeletingId(chatId)
            try {
                await deleteChat(chatId)
                if (chatId === currentChatId) {
                    onChatSelect(null)
                }
            } finally {
                setDeletingId(null)
            }
        },
        [deleteChat, currentChatId, onChatSelect]
    )

    const filteredChats = React.useMemo(() => {
        if (!searchQuery) return chats
        return chats.filter((chat: PersistedChat) =>
            (chat.title || "New Chat").toLowerCase().includes(searchQuery.toLowerCase())
        )
    }, [chats, searchQuery])

    const formatDate = (timestamp: number) => {
        const date = new Date(timestamp)
        const now = new Date()
        const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24))

        if (diffDays === 0) return "Today"
        if (diffDays === 1) return "Yesterday"
        if (diffDays < 7) return `${diffDays} days ago`
        return date.toLocaleDateString()
    }

    return (
        <Sidebar {...props}>
            <SidebarHeader className="gap-3 p-3">
                <SidebarMenu>
                    <SidebarMenuItem>
                        <SidebarMenuButton size="lg" onClick={onNewChat} className="md:h-12 bg-gradient-to-r from-indigo-500/10 to-purple-500/10 hover:from-indigo-500/20 hover:to-purple-500/20 transition-all border border-indigo-500/20 text-indigo-700 dark:text-indigo-300">
                            <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-purple-600 text-white shadow-md shadow-indigo-500/20">
                                <MessageSquarePlus className="size-4" />
                            </div>
                            <div className="grid flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
                                <span className="truncate font-semibold">New Chat</span>
                                <span className="truncate text-xs opacity-80">Start a fresh conversation</span>
                            </div>
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                </SidebarMenu>

                <div className="relative group-data-[collapsible=icon]:hidden">
                    <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground pointer-events-none" />
                    <SidebarInput
                        placeholder="Search history..."
                        className="pl-8 bg-secondary/50 border-transparent focus-visible:bg-background focus-visible:border-input transition-colors rounded-lg h-9"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                </div>
            </SidebarHeader>

            <SidebarContent>
                <SidebarGroup>
                    <SidebarGroupLabel>History</SidebarGroupLabel>
                    <SidebarGroupContent>
                        <SidebarMenu>
                            {!isInitialized ? (
                                <div className="space-y-2 p-2">
                                    {[1, 2, 3].map((i) => (
                                        <div key={i} className="flex items-center gap-2">
                                            <Skeleton className="h-8 w-full rounded-md" />
                                        </div>
                                    ))}
                                </div>
                            ) : filteredChats.length === 0 ? (
                                <div className="p-8 text-xs text-muted-foreground text-center flex flex-col items-center gap-2">
                                    <Search className="size-8 opacity-20" />
                                    {searchQuery ? "No chats found." : "No history yet."}
                                </div>
                            ) : (
                                filteredChats.map((chat: PersistedChat) => (
                                    <SidebarMenuItem key={chat._id}>
                                        <SidebarMenuButton
                                            onClick={() => onChatSelect(chat._id)}
                                            isActive={currentChatId === chat._id}
                                            className="group/item h-auto py-2 px-3"
                                        >
                                            <MessageSquare className="size-4 text-muted-foreground/70 shrink-0 mt-0.5" />
                                            <div className="flex flex-col gap-0.5 overflow-hidden flex-1">
                                                <span className="truncate font-medium">{chat.title || "New Chat"}</span>
                                                <span className="truncate text-[10px] text-muted-foreground">{formatDate(chat.updatedAt)}</span>
                                            </div>
                                        </SidebarMenuButton>
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <SidebarMenuAction showOnHover>
                                                    <MoreHorizontal className="size-4" />
                                                    <span className="sr-only">More</span>
                                                </SidebarMenuAction>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent className="w-48" align="start">
                                                <DropdownMenuItem onClick={(e) => { e.stopPropagation(); /* Rename logic placeholder */ }}>
                                                    <Edit2 className="mr-2 size-4" />
                                                    <span>Rename</span>
                                                </DropdownMenuItem>
                                                <DropdownMenuSeparator />
                                                <DropdownMenuItem
                                                    onClick={(e) => handleDelete(e, chat._id)}
                                                    className="text-red-600 dark:text-red-400 focus:bg-red-50 dark:focus:bg-red-950/50"
                                                >
                                                    {deletingId === chat._id ? (
                                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                    ) : (
                                                        <Trash2 className="mr-2 h-4 w-4" />
                                                    )}
                                                    <span>Delete</span>
                                                </DropdownMenuItem>
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    </SidebarMenuItem>
                                ))
                            )}
                        </SidebarMenu>
                    </SidebarGroupContent>
                </SidebarGroup>
            </SidebarContent>

            <SidebarFooter>
                <SidebarMenu>
                    <SidebarMenuItem>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <SidebarMenuButton
                                    size="lg"
                                    className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                                >
                                    <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                                        <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-purple-600 text-white">
                                            <User className="size-4" />
                                        </div>
                                    </div>
                                    <div className="grid flex-1 text-left text-sm leading-tight">
                                        <span className="truncate font-semibold">Guest User</span>
                                        <span className="truncate text-xs">guest@freelance.ai</span>
                                    </div>
                                    <MoreHorizontal className="ml-auto size-4" />
                                </SidebarMenuButton>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                                className="w-[--radix-dropdown-menu-trigger-width] min-w-56 rounded-lg"
                                side="bottom"
                                align="end"
                                sideOffset={4}
                            >
                                <DropdownMenuItem>
                                    <Sparkles className="mr-2 size-4 text-indigo-500" />
                                    Upgrade to Pro
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem>
                                    <Settings className="mr-2 size-4" />
                                    Settings
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem>
                                    <LogOut className="mr-2 size-4" />
                                    Log out
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarFooter>
            <SidebarRail />
        </Sidebar>
    )
}
